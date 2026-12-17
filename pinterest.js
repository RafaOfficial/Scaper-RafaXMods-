/**
 * =========================================
 *  PINTEREST DOWNLOADER - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 *  Dilarang re-upload / jual tanpa izin creator.
 * =========================================
 */

'use strict';

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_SIZE = 50 * 1024 * 1024;
const SCRAPE_TIMEOUT = 30000;
const DOWNLOAD_TIMEOUT = 120000;
const MAX_REDIRECTS = 10;
const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'webm', 'mov'];

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeEntities(value) {
  return String(value == null ? '' : value)
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch (_) {
        return match;
      }
    })
    .replace(/&#(\d+);/g, (match, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch (_) {
        return match;
      }
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function cleanHtmlText(value) {
  const withoutTags = String(value == null ? '' : value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function truncateText(value, max) {
  const text = String(value == null ? '' : value);
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
}

function unique(list) {
  const seen = new Set();
  const result = [];
  for (const item of list) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

function getChatId(msg) {
  return (
    msg?.chat?.id ??
    msg?.chatId ??
    msg?.chat_id ??
    msg?.from?.id ??
    msg?.senderId ??
    msg?.peerId ??
    null
  );
}

function extractFirstUrl(msg, args = []) {
  const groups = [];
  if (Array.isArray(args)) groups.push(args);
  else if (typeof args === 'string') groups.push([args]);

  groups.push([msg?.text, msg?.caption, msg?.message?.text]);

  const replied =
    msg?.reply_to_message ||
    msg?.replyToMessage ||
    msg?.reply_to ||
    msg?.repliedMessage ||
    msg?.reply_message;
  if (replied) groups.push([replied.text, replied.caption, replied.message?.text]);

  const urlPattern = /https?:\/\/[^\s<>"']+/i;
  for (const group of groups) {
    for (const chunk of group) {
      if (typeof chunk !== 'string') continue;
      const match = chunk.match(urlPattern);
      if (match) return match[0].replace(/[)\].,;!?]+$/g, '');
    }
  }
  return null;
}

function isPinterestUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'pin.it') return parsed.pathname.replace(/\/+/g, '').length > 0;
    return host === 'pinterest.com' || host.endsWith('.pinterest.com') || /^pinterest\.[a-z.]+$/i.test(host);
  } catch (_) {
    return false;
  }
}

function buildUsageText(headline) {
  const title = headline || '<b>Link Pinterest belum dimasukkan.</b>';
  return [
    title,
    '',
    'Cara pakai yang benar:',
    '<code>/pinterestdown https://pin.it/1BTZqXcxG</code>',
    '',
    'Anda juga bisa:',
    '• Mengirim URL Pinterest setelah perintah',
    '• Membalas (reply) pesan berisi URL Pinterest dengan <code>/pinterest</code>',
  ].join('\n');
}

async function sendText(ctx, msg, text, extra = {}) {
  const { tgBot, reply } = ctx || {};
  const chatId = getChatId(msg);
  const options = {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...extra,
  };
  let lastError = null;

  if (tgBot && typeof tgBot.sendMessage === 'function') {
    const attempts = [];
    if (chatId != null) attempts.push(() => tgBot.sendMessage(chatId, text, options));
    attempts.push(() => tgBot.sendMessage(msg, text, options));

    for (const attempt of attempts) {
      try {
        const sent = await attempt();
        return sent === undefined ? null : sent;
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (typeof reply === 'function') {
    const attempts = [() => reply(msg, text, options)];
    if (chatId != null) attempts.push(() => reply(chatId, text, options));
    attempts.push(() => reply(text, options), () => reply(text));

    for (const attempt of attempts) {
      try {
        const sent = await attempt();
        return sent === undefined ? null : sent;
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (lastError) throw lastError;
  return null;
}

async function sendMedia(ctx, msg, type, buffer, filename, caption) {
  const { tgBot } = ctx || {};
  const chatId = getChatId(msg);
  const options = {
    caption,
    parse_mode: 'HTML',
  };
  if (type === 'video') options.supports_streaming = true;

  const fileInput = { source: buffer, filename };
  const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
  const errors = [];
  const primaryMethod =
    type === 'video' ? 'sendVideo' : type === 'gif' ? 'sendAnimation' : 'sendPhoto';
  const methods = [primaryMethod, 'sendDocument'];

  if (tgBot) {
    for (const method of methods) {
      if (typeof tgBot[method] !== 'function') continue;
      for (const target of targets) {
        for (const payload of [fileInput, buffer]) {
          try {
            return await tgBot[method](target, payload, options);
          } catch (err) {
            errors.push(err);
          }
        }
      }
    }
  }

  throw errors[errors.length - 1] || new Error('Fungsi pengiriman media tidak tersedia');
}

function getPathname(rawUrl) {
  const value = String(rawUrl == null ? '' : rawUrl);
  try {
    return new URL(value).pathname.toLowerCase();
  } catch (_) {
    return value.split(/[?#]/)[0].toLowerCase();
  }
}

function urlHasExtension(rawUrl, extensions) {
  const path = getPathname(rawUrl);
  return extensions.some((ext) => path.endsWith(`.${String(ext).toLowerCase()}`));
}

function isPinimgHost(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'pinimg.com' || host.endsWith('.pinimg.com');
  } catch (_) {
    return false;
  }
}

function isM3u8Url(rawUrl) {
  return urlHasExtension(rawUrl, ['m3u8']);
}

function isMp4Url(rawUrl) {
  return urlHasExtension(rawUrl, ['mp4']);
}

function isVideoUrl(rawUrl) {
  return urlHasExtension(rawUrl, VIDEO_EXTENSIONS) || isM3u8Url(rawUrl);
}

function toPositiveInt(value) {
  const num = parseInt(value, 10);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function parseResolutionScore(text) {
  const value = String(text == null ? '' : text);
  let score = 0;
  let match;
  const heightPattern = /(\d{3,4})\s*[pP]\b/g;
  while ((match = heightPattern.exec(value)) !== null) {
    score = Math.max(score, toPositiveInt(match[1]));
  }
  const widthPattern = /(?:^|[^0-9])(\d{3,4})[wW](?:[^0-9]|$)/g;
  while ((match = widthPattern.exec(value)) !== null) {
    score = Math.max(score, toPositiveInt(match[1]));
  }
  const dimensionPattern = /(\d{3,4})\s*[xX]\s*(\d{3,4})/g;
  while ((match = dimensionPattern.exec(value)) !== null) {
    score = Math.max(score, toPositiveInt(match[2]) || toPositiveInt(match[1]));
  }
  return score;
}

function collectVideoEntries(value, out, hints = {}, depth = 0) {
  if (depth > 15 || value == null || out.length > 2000) return;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!/^(?:https?:)?\/\//i.test(text) || !isVideoUrl(text)) return;
    out.push({
      url: text,
      width: hints.width || 0,
      height: hints.height || 0,
      resolution: hints.resolution || 0,
      keyPath: hints.keyPath || '',
    });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectVideoEntries(item, out, hints, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;

  const currentWidth = toPositiveInt(value.width) || hints.width || 0;
  const currentHeight = toPositiveInt(value.height) || hints.height || 0;
  for (const [key, child] of Object.entries(value)) {
    const keyPath = hints.keyPath ? `${hints.keyPath}.${key}` : key;
    collectVideoEntries(
      child,
      out,
      {
        width: currentWidth,
        height: currentHeight,
        resolution: parseResolutionScore(key) || hints.resolution || 0,
        keyPath,
      },
      depth + 1
    );
  }
}

function videoEntryScore(entry) {
  const url = entry && entry.url ? entry.url : '';
  let score;
  if (isMp4Url(url)) score = 100000000;
  else if (isM3u8Url(url)) score = 10000000;
  else score = 90000000;

  const resolution =
    toPositiveInt(entry && entry.height) ||
    toPositiveInt(entry && entry.width) ||
    toPositiveInt(entry && entry.resolution) ||
    parseResolutionScore(entry && entry.keyPath) ||
    0;
  return score + Math.min(resolution, 9999) * 100;
}

function cleanUrl(raw, base) {
  let value = decodeEntities(String(raw == null ? '' : raw)).trim();
  value = value.replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
  if (!value) return '';
  if (value.startsWith('//')) value = `https:${value}`;
  try {
    return new URL(value, base || 'https://www.pinterest.com').toString();
  } catch (_) {
    return value;
  }
}

function toOriginalImageUrl(rawUrl) {
  const raw = String(rawUrl || '');
  if (!raw) return raw;
  try {
    const parsed = new URL(raw);
    if (!isPinimgHost(raw)) return raw;
    if (/\/originals\//i.test(parsed.pathname)) return raw;
    const nextPath = parsed.pathname.replace(/\/(?:\d+x\d*)\//i, '/originals/');
    if (nextPath === parsed.pathname) return raw;
    parsed.pathname = nextPath;
    return parsed.toString();
  } catch (_) {
    return raw;
  }
}

function normalizeSourceForUrls(source) {
  return String(source || '')
    .replace(/\\u002[fF]/g, '/')
    .replace(/\\\//g, '/');
}

function extractMediaUrls(source, extensions) {
  const text = normalizeSourceForUrls(source);
  const extPattern = extensions.map((ext) => String(ext).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp(
    'https?:\\/\\/[^"\'\\s<>\\\\]+?\\.(?:' + extPattern + ')(?:\\?[^"\'\\s<>\\\\]*)?',
    'gi'
  );
  const urls = [];
  let match;
  while ((match = pattern.exec(text)) !== null) {
    let url = decodeEntities(match[0]).replace(/\\u0026/gi, '&');
    url = url.replace(/[)\].,;!?]+$/g, '');
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

function parseMetaTags(html) {
  const result = {};
  const source = String(html || '');
  const tagPattern = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  let match;
  while ((match = tagPattern.exec(source)) !== null) {
    const tag = match[0];
    const keyMatch = tag.match(/\b(?:property|name|itemprop)\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!keyMatch || !contentMatch) continue;
    const key = String(keyMatch[1] || keyMatch[2] || '').trim().toLowerCase();
    const content = decodeEntities(contentMatch[1] || contentMatch[2] || '').trim();
    if (key && content && result[key] == null) result[key] = content;
  }
  return result;
}

function parseTitleTag(html) {
  const match = String(html || '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? cleanHtmlText(match[1]) : '';
}

function extractJsonObjects(html) {
  const objects = [];
  const source = String(html || '');
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptPattern.exec(source)) !== null) {
    const attrs = match[1] || '';
    if (!/type\s*=\s*["']?application\/json["']?/i.test(attrs)) continue;
    const text = (match[2] || '').trim();
    if (!text) continue;
    try {
      objects.push(JSON.parse(text));
    } catch (_) {}
  }
  return objects;
}

function scorePinData(data) {
  if (!data || typeof data !== 'object') return -1;
  let score = 0;
  if (data.story_pin_data && Array.isArray(data.story_pin_data.pages) && data.story_pin_data.pages.length) {
    score += 8;
  }
  if (data.images && typeof data.images === 'object') score += 5;
  if (data.video && typeof data.video === 'object') score += 5;
  if (typeof data.title === 'string' && data.title.trim()) score += 2;
  if (typeof data.grid_title === 'string' && data.grid_title.trim()) score += 1;
  if (typeof data.id === 'string' && data.id.trim()) score += 1;
  return score;
}

function findBestPinData(jsonObjects, finalUrl) {
  const candidates = [];
  let budget = 50000;

  const visit = (value, depth) => {
    if (budget <= 0 || !value || typeof value !== 'object' || depth > 8) return;
    budget -= 1;

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object') visit(item, depth + 1);
      }
      return;
    }

    const resourceData = value.resource_response && value.resource_response.data;
    if (resourceData && typeof resourceData === 'object') candidates.push(resourceData);

    if (
      value.story_pin_data ||
      (value.images &&
        typeof value.images === 'object' &&
        (typeof value.id === 'string' ||
          typeof value.title === 'string' ||
          typeof value.grid_title === 'string'))
    ) {
      candidates.push(value);
    }

    for (const child of Object.values(value)) {
      if (child && typeof child === 'object') visit(child, depth + 1);
    }
  };

  for (const obj of jsonObjects) visit(obj, 0);
  if (!candidates.length) return null;

  const pinIdMatch = String(finalUrl || '').match(/\/pin\/(\d+)/i);
  const pinId = pinIdMatch ? pinIdMatch[1] : '';
  let best = null;
  let bestScore = -1;

  for (const candidate of candidates) {
    let score = scorePinData(candidate);
    if (pinId && String(candidate.id || '') === pinId) score += 20;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  return best && bestScore > 0 ? best : null;
}

function collectUrlsFromValue(value, out, depth = 0) {
  if (depth > 12 || value == null || out.length > 5000) return;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^(?:https?:)?\/\//i.test(text)) out.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrlsFromValue(item, out, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value)) collectUrlsFromValue(item, out, depth + 1);
  }
}

function imageEntryUrl(value) {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.url === 'string') return value.url.trim();
  return '';
}

function imageKeyScore(key) {
  const normalized = String(key || '').toLowerCase();
  if (normalized === 'orig' || normalized === 'originals' || normalized === 'original') return 100000;
  const match = normalized.match(/^(\d+)x(\d*)$/);
  if (match) return parseInt(match[1], 10) || 0;
  return 0;
}

function addImageMapUrls(images, out) {
  if (!images || typeof images !== 'object' || Array.isArray(images)) return;
  const entries = [];
  for (const [key, value] of Object.entries(images)) {
    const url = imageEntryUrl(value);
    if (url && /^https?:\/\//i.test(url)) entries.push({ key, url });
  }
  entries.sort((a, b) => imageKeyScore(b.key) - imageKeyScore(a.key));
  for (const entry of entries) out.push(entry.url);
}

function getStructuredImageUrls(data) {
  const urls = [];
  if (!data || typeof data !== 'object') return urls;

  addImageMapUrls(data.images, urls);
  if (data.image && data.image.images) addImageMapUrls(data.image.images, urls);
  if (data.image_adjusted && data.image_adjusted.images) {
    addImageMapUrls(data.image_adjusted.images, urls);
  }

  if (data.story_pin_data && Array.isArray(data.story_pin_data.pages)) {
    for (const page of data.story_pin_data.pages) {
      if (!page) continue;
      if (page.image && page.image.images) addImageMapUrls(page.image.images, urls);
      if (page.image_adjusted && page.image_adjusted.images) {
        addImageMapUrls(page.image_adjusted.images, urls);
      }
    }
  }

  return unique(urls);
}

function extractPinterestPage(html, finalUrl, rawUrl) {
  const source = String(html || '');
  const meta = parseMetaTags(source);
  const jsonObjects = extractJsonObjects(source);
  const pinData = findBestPinData(jsonObjects, finalUrl);

  const structuredUrls = [];
  if (pinData) collectUrlsFromValue(pinData, structuredUrls);

  const structuredGifs = [];
  for (const raw of structuredUrls) {
    const url = cleanUrl(raw, finalUrl);
    if (url && urlHasExtension(url, ['gif'])) structuredGifs.push(url);
  }

  const structuredVideoEntries = [];
  if (pinData) collectVideoEntries(pinData, structuredVideoEntries);
  if (!structuredVideoEntries.length) {
    for (const obj of jsonObjects) collectVideoEntries(obj, structuredVideoEntries);
  }
  const structuredVideoScored = structuredVideoEntries
    .map((entry) => {
      const url = cleanUrl(entry.url, finalUrl);
      return url ? { ...entry, url } : null;
    })
    .filter((entry) => entry && isVideoUrl(entry.url))
    .sort((a, b) => videoEntryScore(b) - videoEntryScore(a));

  const structuredVideos = unique(
    structuredVideoScored.filter((entry) => !isM3u8Url(entry.url)).map((entry) => entry.url)
  );
  const structuredHls = unique(
    structuredVideoScored.filter((entry) => isM3u8Url(entry.url)).map((entry) => entry.url)
  );

  const inlineVideosAll = unique(
    [
      ...extractMediaUrls(source, VIDEO_EXTENSIONS),
      ...extractMediaUrls(source, ['m3u8']),
    ]
      .map((url) => cleanUrl(url, finalUrl))
      .filter(Boolean)
  );
  const inlineVideosPinimg = inlineVideosAll.filter((url) => isPinimgHost(url));
  const inlineVideos = inlineVideosPinimg.length ? inlineVideosPinimg : inlineVideosAll;
  const inlineMp4 = unique(inlineVideos.filter((url) => !isM3u8Url(url)));
  const inlineHls = unique(inlineVideos.filter((url) => isM3u8Url(url)));

  const inlineGif = unique(
    extractMediaUrls(source, ['gif'])
      .map((url) => cleanUrl(url, finalUrl))
      .filter((url) => {
        if (!url || !isPinimgHost(url)) return false;
        const path = getPathname(url);
        return !/\/(?:webapp|rsrc)\//i.test(path);
      })
  );

  const ogVideoRaw =
    meta['og:video'] ||
    meta['og:video:url'] ||
    meta['og:video:secure_url'] ||
    meta['twitter:player:stream'] ||
    '';
  const ogVideo = ogVideoRaw ? cleanUrl(ogVideoRaw, finalUrl) : '';

  const ogImageRaw =
    meta['og:image:secure_url'] ||
    meta['og:image'] ||
    meta['og:image:url'] ||
    meta['twitter:image'] ||
    meta['twitter:image:src'] ||
    '';
  const ogImage = ogImageRaw ? cleanUrl(ogImageRaw, finalUrl) : '';

  const mainGifUrls = [];
  if (ogVideo && urlHasExtension(ogVideo, ['gif'])) mainGifUrls.push(ogVideo);
  if (ogImage && urlHasExtension(ogImage, ['gif'])) mainGifUrls.push(ogImage);
  mainGifUrls.push(...structuredGifs);
  const mainGif = unique(mainGifUrls);

  const mainVideoUrls = [];
  mainVideoUrls.push(...structuredVideos);
  mainVideoUrls.push(...inlineMp4);
  mainVideoUrls.push(...structuredHls);
  mainVideoUrls.push(...inlineHls);
  if (ogVideo && !urlHasExtension(ogVideo, ['gif'])) {
    if (isVideoUrl(ogVideo) || isPinimgHost(ogVideo)) mainVideoUrls.push(ogVideo);
  }
  const mainVideo = unique(mainVideoUrls);

  const imageUrls = [];
  if (pinData) imageUrls.push(...getStructuredImageUrls(pinData));
  if (ogImage) imageUrls.push(ogImage);

  const imageCandidates = [];
  for (const raw of unique(imageUrls)) {
    const abs = cleanUrl(raw, finalUrl);
    if (!abs) continue;
    const original = toOriginalImageUrl(abs);
    if (original && !imageCandidates.includes(original)) imageCandidates.push(original);
    if (abs && !imageCandidates.includes(abs)) imageCandidates.push(abs);
  }

  let kind = '';
  let candidates = [];

  if (mainVideo.length) {
    kind = 'video';
    candidates = mainVideo;
  } else if (mainGif.length) {
    kind = 'gif';
    candidates = unique([...mainGif, ...inlineGif]);
  } else if (inlineGif.length) {
    kind = 'gif';
    candidates = inlineGif;
  } else if (imageCandidates.length) {
    kind = 'photo';
    candidates = imageCandidates;
  }

  console.log(`[pinterest] Tipe terdeteksi: ${kind || 'tidak ada'}`);
  console.log(`[pinterest] URL media dipilih: ${candidates[0] || '-'}`);

  let title = '';
  if (pinData) {
    const titleFields = [pinData.title, pinData.grid_title, pinData.seo_title, pinData.description];
    for (const field of titleFields) {
      if (typeof field === 'string' && field.trim()) {
        title = cleanHtmlText(field);
        if (title) break;
      }
    }
  }
  if (!title) title = cleanHtmlText(meta['og:title'] || meta['twitter:title'] || '');
  if (!title) title = parseTitleTag(source);

  const canonicalRaw = meta['og:url'] || finalUrl || rawUrl || '';
  const sourceUrl = cleanUrl(canonicalRaw, finalUrl) || cleanUrl(rawUrl, finalUrl);

  return {
    pageUrl: finalUrl,
    kind,
    candidates,
    info: { title, sourceUrl },
  };
}

function getFinalUrl(res, fallback) {
  const req = res && res.request;
  const candidates = [
    req && req.res && req.res.responseUrl,
    req && req.responseUrl,
    req && req._redirectable && req._redirectable._currentUrl,
    req && req._options && req._options.href,
    res && res.config && res.config.url,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) return candidate;
  }
  return fallback;
}

async function scrapePinterest(rawUrl) {
  let res;
  try {
    res = await axios.get(rawUrl, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      timeout: SCRAPE_TIMEOUT,
      maxRedirects: MAX_REDIRECTS,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
    });
  } catch (err) {
    if (err && err.response) {
      const status = err.response.status;
      if (status === 404) {
        throw userError('Halaman pin Pinterest tidak ditemukan (HTTP 404). Pastikan link masih valid.');
      }
      if (status === 403) {
        throw userError('Akses ke halaman Pinterest ditolak (HTTP 403). Coba lagi beberapa saat lagi.');
      }
      if (status === 429) {
        throw userError('Terlalu banyak permintaan ke Pinterest (HTTP 429). Coba lagi beberapa saat lagi.');
      }
      throw new Error(`Pinterest membalas HTTP ${status}`);
    }
    throw err;
  }

  const finalUrl = getFinalUrl(res, rawUrl);
  const html = String((res && res.data) || '');
  if (!html.trim()) throw new Error('Halaman Pinterest kosong');

  const parsed = extractPinterestPage(html, finalUrl, rawUrl);
  if (!parsed.candidates || !parsed.candidates.length) {
    throw userError('Media tidak ditemukan di halaman pin Pinterest tersebut.');
  }

  return parsed;
}

function detectMediaType(mediaUrl, contentType) {
  const path = getPathname(mediaUrl);
  const ct = String(contentType || '').toLowerCase();

  if (path.endsWith('.gif')) return 'gif';
  if (VIDEO_EXTENSIONS.some((ext) => path.endsWith(`.${ext}`))) return 'video';
  if (ct.startsWith('image/gif')) return 'gif';
  if (ct.startsWith('video/')) return 'video';
  return 'photo';
}

function buildFilename(type, mediaUrl, contentType) {
  const path = getPathname(mediaUrl);
  const match = path.match(/\.([a-z0-9]{2,5})$/i);
  let ext = match ? match[1].toLowerCase() : '';

  if (type === 'video') {
    if (!VIDEO_EXTENSIONS.includes(ext)) ext = 'mp4';
  } else if (type === 'gif') {
    ext = 'gif';
  } else if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    const ct = String(contentType || '').toLowerCase();
    if (ct.includes('png')) ext = 'png';
    else if (ct.includes('webp')) ext = 'webp';
    else ext = 'jpg';
  }

  return `pinterest_${Date.now()}.${ext}`;
}

async function downloadMedia(mediaUrl, pageUrl) {
  let res;
  try {
    res = await axios.get(mediaUrl, {
      responseType: 'arraybuffer',
      timeout: DOWNLOAD_TIMEOUT,
      maxContentLength: MAX_SIZE,
      maxBodyLength: MAX_SIZE,
      headers: {
        'User-Agent': UA,
        'Accept': '*/*',
        'Referer': pageUrl || 'https://www.pinterest.com/',
      },
      validateStatus: (status) => status >= 200 && status < 400,
    });
  } catch (err) {
    const message = String((err && err.message) || '');
    if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
      throw userError('Waktu download media habis. Silakan coba lagi nanti.');
    }
    if (/maxContentLength|maxBodyLength|too large/i.test(message)) {
      throw userError('Ukuran media melebihi batas maksimal 50MB.');
    }
    if (err && err.response && err.response.status === 413) {
      throw userError('Ukuran media melebihi batas maksimal 50MB.');
    }
    if (err && err.response && (err.response.status === 401 || err.response.status === 403)) {
      throw new Error(`Akses link media ditolak (HTTP ${err.response.status})`);
    }
    if (err && err.response && err.response.status === 404) {
      throw new Error('Link media tidak ditemukan (HTTP 404)');
    }
    throw new Error(`Gagal mengunduh media: ${message || 'kesalahan tidak diketahui'}`);
  }

  const headers = res.headers || {};
  const declaredSize = parseInt(headers['content-length'] || '', 10);
  if (Number.isFinite(declaredSize) && declaredSize > MAX_SIZE) {
    throw userError('Ukuran media melebihi batas maksimal 50MB.');
  }

  const contentType = String(headers['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error('Server media mengembalikan halaman error, bukan file media');
  }

  const buffer = Buffer.from(res.data);
  if (!buffer.length) throw new Error('File media kosong');
  if (buffer.length > MAX_SIZE) throw userError('Ukuran media melebihi batas maksimal 50MB.');

  return {
    buffer,
    contentType,
    finalUrl: getFinalUrl(res, mediaUrl),
  };
}

function derivePinterestMp4FromHls(hlsUrl) {
  try {
    const parsed = new URL(hlsUrl);
    if (!/\/videos\/iht\/hls\//i.test(parsed.pathname)) return '';
    parsed.pathname = parsed.pathname
      .replace(/\/videos\/iht\/hls\//i, '/videos/iht/expMp4/')
      .replace(/\.m3u8$/i, '.mp4');
    return parsed.toString();
  } catch (_) {
    return '';
  }
}

async function resolveHlsHighestVariant(m3u8Url, pageUrl) {
  try {
    const res = await axios.get(m3u8Url, {
      headers: {
        'User-Agent': UA,
        'Accept': '*/*',
        'Referer': pageUrl || 'https://www.pinterest.com/',
      },
      timeout: SCRAPE_TIMEOUT,
      maxRedirects: MAX_REDIRECTS,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
    });

    const lines = String((res && res.data) || '')
      .split(/\r?\n/)
      .map((line) => line.trim());
    let best = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;

      let uri = '';
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j] || lines[j].startsWith('#')) continue;
        uri = lines[j];
        break;
      }
      if (!uri) continue;

      const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/i);
      const avgBandwidthMatch = line.match(/AVERAGE-BANDWIDTH=(\d+)/i);
      const resolutionMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      const bandwidth = toPositiveInt(
        (bandwidthMatch && bandwidthMatch[1]) || (avgBandwidthMatch && avgBandwidthMatch[1]) || 0
      );
      const width = resolutionMatch ? toPositiveInt(resolutionMatch[1]) : 0;
      const height = resolutionMatch ? toPositiveInt(resolutionMatch[2]) : 0;
      const score = height * 1000000000 + width * 1000000 + bandwidth;
      const url = cleanUrl(uri, m3u8Url);
      if (url && (!best || score > best.score)) best = { url, score };
    }

    if (best && best.url) return best.url;
  } catch (err) {
    console.log(`[pinterest] Gagal membaca playlist m3u8: ${(err && err.message) || err}`);
  }
  return m3u8Url;
}

async function prepareMediaCandidates(candidates, pageUrl) {
  const prepared = [];
  for (const candidate of candidates) {
    if (!isM3u8Url(candidate)) {
      prepared.push(candidate);
      continue;
    }

    const highestVariant = await resolveHlsHighestVariant(candidate, pageUrl);
    const variantMp4 = isM3u8Url(highestVariant) ? derivePinterestMp4FromHls(highestVariant) : '';
    const directMp4 = derivePinterestMp4FromHls(candidate);

    if (highestVariant && !isM3u8Url(highestVariant)) prepared.push(highestVariant);
    if (variantMp4) prepared.push(variantMp4);
    if (directMp4) prepared.push(directMp4);
  }
  return unique(prepared);
}

async function downloadBestMedia(candidates, pageUrl) {
  const failures = [];
  let lastUserError = null;

  for (const candidate of candidates) {
    if (isM3u8Url(candidate)) {
      failures.push(`${truncateText(candidate, 120)}: playlist m3u8 tidak bisa dikirim langsung`);
      continue;
    }
    try {
      const downloaded = await downloadMedia(candidate, pageUrl);
      const mediaUrl = downloaded.finalUrl || candidate;
      const detected = detectMediaType(mediaUrl, downloaded.contentType);
      const type =
        isVideoUrl(candidate) || isVideoUrl(mediaUrl)
          ? detected === 'gif'
            ? 'gif'
            : 'video'
          : detected;
      return {
        buffer: downloaded.buffer,
        contentType: downloaded.contentType,
        mediaUrl,
        type,
      };
    } catch (err) {
      if (err && err.userMessage) {
        if (/50MB/.test(err.userMessage)) throw err;
        lastUserError = err;
      }
      failures.push(`${truncateText(candidate, 120)}: ${(err && err.message) || 'gagal'}`);
    }
  }

  if (lastUserError) throw lastUserError;

  const detail = failures.slice(0, 3).join(' | ') || 'Tidak ada media yang dapat diunduh';
  throw userError(
    `Gagal mengunduh media Pinterest.\n<code>${escapeHtml(truncateText(detail, 300))}</code>`
  );
}

function buildCaption(type, info) {
  const labels = {
    video: 'Video Pinterest',
    gif: 'GIF Pinterest',
    photo: 'Foto Pinterest',
  };
  const typeLabels = {
    video: 'Video',
    gif: 'GIF',
    photo: 'Foto',
  };
  const lines = [
    `<b>${labels[type] || 'Media Pinterest'}</b>`,
    `Tipe: ${typeLabels[type] || 'Media'}`,
  ];
  if (info && info.title) {
    lines.push(`<b>Judul:</b> ${escapeHtml(truncateText(info.title, 300))}`);
  }
  if (info && info.sourceUrl) {
    lines.push(`<b>Link:</b> ${escapeHtml(truncateText(info.sourceUrl, 500))}`);
  }
  return lines.join('\n');
}

function formatError(err) {
  if (err && err.userMessage) return err.userMessage;
  const message = String((err && err.message) || '');

  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return 'Waktu permintaan habis. Server terlalu lama merespons, silakan coba lagi.';
  }
  if (/ERR_FR_TOO_MANY_REDIRECTS|Maximum number of redirects/i.test(message)) {
    return 'Link Pinterest terlalu banyak melakukan redirect.';
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN/i.test(message)) {
    return 'Gagal terhubung ke server Pinterest. Periksa koneksi internet bot, lalu coba lagi.';
  }
  if (/maxContentLength|maxBodyLength|too large|melebihi/i.test(message)) {
    return 'Ukuran media melebihi batas maksimal 50MB.';
  }
  return `Terjadi kesalahan saat memproses media Pinterest.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function handlePinterest(msg, args = [], ctx = {}) {
  const { tgBot, reply, UI } = ctx || {};
  const ui = UI && typeof UI === 'object' ? UI : {};
  const chatId = getChatId(msg);
  let loadingSent = null;
  let loadingDeleted = false;

  const deleteLoading = async () => {
    if (loadingDeleted || !loadingSent) return;
    loadingDeleted = true;
    try {
      if (typeof loadingSent.delete === 'function') {
        await loadingSent.delete();
        return;
      }
      const loadingId =
        loadingSent.message_id ??
        loadingSent.messageId ??
        loadingSent.id ??
        (loadingSent.result && loadingSent.result.message_id);
      if (loadingId != null && tgBot && typeof tgBot.deleteMessage === 'function' && chatId != null) {
        await tgBot.deleteMessage(chatId, loadingId);
      }
    } catch (_) {}
  };

  try {
    const rawUrl = extractFirstUrl(msg, args);
    if (!rawUrl) {
      await sendText(ctx, msg, buildUsageText('<b>Link Pinterest belum dimasukkan.</b>'));
      return;
    }
    if (!isPinterestUrl(rawUrl)) {
      await sendText(
        ctx,
        msg,
        buildUsageText('<b>URL harus berupa link Pinterest (pin.it atau pinterest.com).</b>')
      );
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : 'Sedang memproses media Pinterest...\nMohon tunggu, sedang mengambil dan mengunduh media.';

    loadingSent = await sendText(ctx, msg, loadingText);

    const scraped = await scrapePinterest(rawUrl);
    const candidates = await prepareMediaCandidates(scraped.candidates, scraped.pageUrl);
    const downloaded = await downloadBestMedia(candidates, scraped.pageUrl);
    const type = downloaded.type;
    console.log(`[pinterest] Tipe terdeteksi: ${type}`);
    console.log(`[pinterest] URL media dipilih: ${downloaded.mediaUrl}`);
    const filename = buildFilename(type, downloaded.mediaUrl, downloaded.contentType);
    const caption = buildCaption(type, scraped.info);

    await deleteLoading();
    await sendMedia(ctx, msg, type, downloaded.buffer, filename, caption);
  } catch (err) {
    await deleteLoading();
    try {
      await sendText(ctx, msg, formatError(err));
    } catch (_) {}
  } finally {
    await deleteLoading();
  }
}

module.exports = {
  name: 'pinterestdown',
  aliases: ['pindown2'],
  category: 'downloader',
  desc: 'Download foto, GIF, atau video dari Pinterest',
  usage: '/pinterest <link Pinterest>',
  handler: handlePinterest,
};
