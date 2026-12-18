/**
 * =========================================
 *  TIKTOK DOWNLOADER - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 *   jual tanpa izin creator.
 * =========================================
 */

'use strict';

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE_URL = 'https://musicaldown.com';
const DOWNLOAD_PAGE = 'https://musicaldown.com/download';
const MAX_SIZE = 50 * 1024 * 1024;
const HOME_TIMEOUT = 20000;
const SCRAPE_TIMEOUT = 30000;
const DOWNLOAD_TIMEOUT = 120000;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

function getAttr(attrs, name) {
  const safeName = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?:^|\\s)${safeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i'
  );
  const match = String(attrs == null ? '' : attrs).match(pattern);
  if (!match) return '';
  return decodeEntities(match[1] != null ? match[1] : match[2] != null ? match[2] : match[3] || '');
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

  const barePattern = /(?:^|\s)((?:[a-z0-9-]+\.)*tiktok\.com\/[^\s<>"']+)/i;
  for (const group of groups) {
    for (const chunk of group) {
      if (typeof chunk !== 'string') continue;
      const match = chunk.match(barePattern);
      if (match && match[1]) return `https://${match[1].replace(/[)\].,;!?]+$/g, '')}`;
    }
  }

  return null;
}

function isTikTokUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'tiktok.com' || host.endsWith('.tiktok.com');
  } catch (_) {
    return false;
  }
}

function buildUsageText(headline) {
  const title = headline || '⚠️ <b>Link TikTok belum dimasukkan.</b>';
  return [
    title,
    '',
    'Cara pakai yang benar:',
    '<code>/tiktok https://vt.tiktok.com/ZSxxxxxxx/</code>',
    '',
    'Anda juga bisa:',
    '• Mengirim URL TikTok setelah perintah',
    '• Membalas (reply) pesan berisi URL TikTok dengan <code>/tiktok</code>',
    '',
    'Link yang didukung: vt.tiktok.com, vm.tiktok.com, dan tiktok.com/@user/video/...',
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
  const primaryOptions = {
    caption,
    parse_mode: 'HTML',
  };
  if (type === 'video') primaryOptions.supports_streaming = true;
  const documentOptions = {
    caption,
    parse_mode: 'HTML',
  };

  const fileInput = { source: buffer, filename };
  const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
  const errors = [];
  const primaryMethod = type === 'video' ? 'sendVideo' : 'sendAudio';

  if (!tgBot) throw new Error('tgBot tidak tersedia');

  if (typeof tgBot[primaryMethod] === 'function') {
    for (const target of targets) {
      for (const payload of [fileInput, buffer]) {
        try {
          return await tgBot[primaryMethod](target, payload, primaryOptions);
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  if (typeof tgBot.sendDocument === 'function') {
    for (const target of targets) {
      for (const payload of [fileInput, buffer]) {
        try {
          return await tgBot.sendDocument(target, payload, documentOptions);
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  throw errors[errors.length - 1] || new Error(`Fungsi pengiriman ${type} tidak tersedia`);
}

function createSession() {
  return { cookies: new Map() };
}

function storeCookies(session, setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const raw of list) {
    const first = String(raw).split(';')[0];
    const index = first.indexOf('=');
    if (index <= 0) continue;
    const name = first.slice(0, index).trim();
    const value = first.slice(index + 1).trim();
    if (name) session.cookies.set(name, value);
  }
}

function buildCookieHeader(session) {
  if (!session || !session.cookies || !session.cookies.size) return '';
  return Array.from(session.cookies.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function browserHeaders(extra = {}) {
  return {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': DOWNLOAD_PAGE,
    'Origin': BASE_URL,
    ...extra,
  };
}

function findHiddenValue(html, name) {
  const tags = String(html || '').match(/<input\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (getAttr(tag, 'name').toLowerCase() === String(name).toLowerCase()) {
      return getAttr(tag, 'value');
    }
  }
  return '';
}

function getVerifyErrorType(data) {
  if (!data || !data.error) return '';
  if (typeof data.error === 'object') return String(data.error.type || '');
  return '';
}

function getVerifyErrorText(data) {
  if (!data) return '';
  if (data.error) {
    if (typeof data.error === 'string') return data.error;
    if (typeof data.error === 'object') {
      return String(data.error.message || data.error.type || '');
    }
  }
  if (data.message) return String(data.message);
  return '';
}

async function postVerify(session, fields) {
  const headers = browserHeaders({
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'X-Requested-With': 'XMLHttpRequest',
  });
  const cookieHeader = buildCookieHeader(session);
  if (cookieHeader) headers.Cookie = cookieHeader;

  const body = new URLSearchParams(fields).toString();
  const res = await axios.post(`${BASE_URL}/verify`, body, {
    headers,
    timeout: SCRAPE_TIMEOUT,
    responseType: 'text',
    transformResponse: [(data) => data],
    validateStatus: () => true,
  });

  storeCookies(session, res.headers && res.headers['set-cookie']);

  let data = null;
  try {
    data = JSON.parse(String(res.data || ''));
  } catch (_) {
    data = null;
  }
  return { status: res.status, data };
}

function parseResultMeta(html) {
  const source = String(html || '');
  let author = '';
  let title = '';

  const authorBlock = source.match(
    /<div[^>]*class=["'][^"']*video-author-name[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
  );
  if (authorBlock) author = cleanHtmlText(authorBlock[1]);

  const captionBlock = source.match(
    /<div[^>]*class=["'][^"']*post-caption[^"']*["'][^>]*>[\s\S]*?<pre[^>]*>([\s\S]*?)<\/pre>/i
  );
  if (captionBlock) title = cleanHtmlText(captionBlock[1]);

  return { author, title };
}

function videoQualityScore(event, text) {
  const label = `${event} ${text}`.toLowerCase();
  let score = 0;
  if (/4k|2160p?/.test(label)) score += 1000;
  else if (/2k|1440p?/.test(label)) score += 800;
  else if (/1080p?|full\s*hd|fhd/.test(label)) score += 600;
  else if (/\bhd\b|720p?/.test(label)) score += 400;
  if (event.includes('hd_download')) score += 300;
  if (event.includes('mp4_download')) score += 100;
  if (event.includes('video_download')) score += 100;
  return score || 50;
}

function parseResultLinks(html) {
  const source = String(html || '');
  const anchors = [];
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = pattern.exec(source))) {
    const attrs = match[1];
    let href = getAttr(attrs, 'href');
    if (!href || !/^https?:\/\//i.test(href)) {
      if (href && href.startsWith('//')) href = `https:${href}`;
      else continue;
    }
    const event = getAttr(attrs, 'data-event').toLowerCase();
    const text = cleanHtmlText(match[2]);
    anchors.push({ href, event, text });
  }

  let videoUrl = '';
  let videoScore = -1;
  let audioUrl = '';
  let audioScore = -1;

  for (const anchor of anchors) {
    const label = `${anchor.event} ${anchor.text}`.toLowerCase();
    if (anchor.event.includes('watermark') || /\[watermark\]|with watermark|berwatermark/i.test(label)) {
      continue;
    }

    if (anchor.event.includes('mp3') || /\bmp3\b/i.test(anchor.text) || /audio_download/i.test(anchor.event)) {
      let score = 0;
      if (anchor.event.includes('mp3')) score += 100;
      if (/\bmp3\b/i.test(anchor.text)) score += 50;
      if (score > audioScore) {
        audioScore = score;
        audioUrl = anchor.href;
      }
      continue;
    }

    if (/thumbnail|cover|preview/i.test(label)) continue;
    const isVideoCandidate =
      anchor.event.includes('mp4') ||
      anchor.event.includes('hd_download') ||
      anchor.event.includes('video_download') ||
      /\bmp4\b/i.test(anchor.text);
    if (!isVideoCandidate) continue;

    const score = videoQualityScore(anchor.event, anchor.text);
    if (score > videoScore) {
      videoScore = score;
      videoUrl = anchor.href;
    }
  }

  return { videoUrl, audioUrl };
}

function wrapRequestError(err, action) {
  if (err && err.userMessage) return err;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return userError('⏱️ Waktu permintaan habis saat ' + action + '. Server terlalu lama merespons, silakan coba lagi.');
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return userError('🌐 Gagal terhubung ke MusicalDown saat ' + action + '. Periksa koneksi internet bot, lalu coba lagi.');
  }
  if (err && err.response) {
    const status = err.response.status;
    if (status === 429) {
      return userError('⏳ MusicalDown sedang membatasi permintaan. Silakan tunggu sebentar lalu coba lagi.');
    }
    return userError(`❌ MusicalDown mengembalikan HTTP ${status} saat ${action}. Silakan coba lagi nanti.`);
  }
  return new Error(`Gagal ${action}: ${message || 'kesalahan tidak diketahui'}`);
}

async function scrapeMusicalDown(url) {
  const session = createSession();
  let pageRes;

  try {
    pageRes = await axios.get(DOWNLOAD_PAGE, {
      headers: browserHeaders(),
      timeout: HOME_TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
  } catch (err) {
    throw wrapRequestError(err, 'membuka halaman download MusicalDown');
  }
  storeCookies(session, pageRes.headers && pageRes.headers['set-cookie']);

  const pageHtml = String(pageRes.data || '');
  let token = findHiddenValue(pageHtml, 'token');

  if (!token) {
    let tokenRes;
    try {
      tokenRes = await postVerify(session, { action: 'token', lang: 'en' });
    } catch (err) {
      throw wrapRequestError(err, 'meminta token MusicalDown');
    }
    if (
      tokenRes.status < 200 ||
      tokenRes.status >= 300 ||
      !tokenRes.data ||
      !tokenRes.data.token
    ) {
      const detail = getVerifyErrorText(tokenRes.data);
      throw userError(
        '❌ Gagal mendapatkan token dari MusicalDown.' +
          (detail ? `\n<code>${escapeHtml(truncateText(detail, 200))}</code>` : '')
      );
    }
    token = String(tokenRes.data.token);
  }

  let submitRes;
  try {
    submitRes = await postVerify(session, {
      action: 'submit',
      url,
      lang: 'en',
      token,
    });
  } catch (err) {
    throw wrapRequestError(err, 'mengirim link TikTok ke MusicalDown');
  }

  if (
    submitRes.status < 200 ||
    submitRes.status >= 300 ||
    !submitRes.data ||
    !submitRes.data.ticket
  ) {
    const errorType = getVerifyErrorType(submitRes.data);
    if (errorType === 'url_invalid') {
      throw userError('❌ Link TikTok tidak valid atau videonya tidak ditemukan di MusicalDown.');
    }

    if (submitRes.status === 403 || submitRes.status === 400) {
      try {
        const refreshRes = await postVerify(session, {
          action: 'token',
          lang: 'en',
          retry: 1,
        });
        if (refreshRes.status >= 200 && refreshRes.status < 300 && refreshRes.data && refreshRes.data.token) {
          token = String(refreshRes.data.token);
          submitRes = await postVerify(session, {
            action: 'submit',
            url,
            lang: 'en',
            token,
          });
        }
      } catch (err) {
        throw wrapRequestError(err, 'memperbarui token MusicalDown');
      }
    }
  }

  if (
    submitRes.status < 200 ||
    submitRes.status >= 300 ||
    !submitRes.data ||
    !submitRes.data.ticket
  ) {
    const errorType = getVerifyErrorType(submitRes.data);
    if (errorType === 'url_invalid') {
      throw userError('❌ Link TikTok tidak valid atau videonya tidak ditemukan di MusicalDown.');
    }
    const detail = getVerifyErrorText(submitRes.data);
    throw userError(
      '❌ MusicalDown gagal memproses link TikTok tersebut.' +
        (detail ? `\n<code>${escapeHtml(truncateText(detail, 200))}</code>` : ' Silakan coba lagi nanti.')
    );
  }

  const ticket = String(submitRes.data.ticket);
  const formHeaders = browserHeaders({
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Content-Type': 'application/x-www-form-urlencoded',
  });
  const cookieHeader = buildCookieHeader(session);
  if (cookieHeader) formHeaders.Cookie = cookieHeader;

  const form = new URLSearchParams({
    url,
    lang: 'en',
    ticket,
    token,
  }).toString();

  let resultRes;
  try {
    resultRes = await axios.post(`${BASE_URL}/download`, form, {
      headers: formHeaders,
      timeout: SCRAPE_TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
  } catch (err) {
    throw wrapRequestError(err, 'mengambil hasil dari MusicalDown');
  }

  const html = String(resultRes.data || '');
  const links = parseResultLinks(html);

  if (!links.videoUrl) {
    throw userError('❌ Link video TikTok tanpa watermark tidak ditemukan di halaman hasil MusicalDown.');
  }
  if (!links.audioUrl) {
    throw userError('❌ Link audio MP3 tidak ditemukan di halaman hasil MusicalDown.');
  }

  const meta = parseResultMeta(html);
  return {
    videoUrl: links.videoUrl,
    audioUrl: links.audioUrl,
    author: meta.author,
    title: meta.title,
  };
}

async function downloadBuffer(url, label) {
  const headers = {
    'User-Agent': UA,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': DOWNLOAD_PAGE,
    'Origin': BASE_URL,
  };

  let res;
  try {
    res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: DOWNLOAD_TIMEOUT,
      maxContentLength: MAX_SIZE,
      maxBodyLength: MAX_SIZE,
      headers,
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
  } catch (err) {
    const message = String((err && err.message) || '');
    if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
      throw userError(`⏱️ Waktu download ${label} habis. Silakan coba lagi nanti.`);
    }
    if (/maxContentLength|maxBodyLength|too large/i.test(message)) {
      throw userError(`❌ Ukuran ${label} melebihi batas maksimal 50MB.`);
    }
    if (err && err.response && (err.response.status === 401 || err.response.status === 403)) {
      throw new Error(`Akses link ${label} ditolak (HTTP ${err.response.status})`);
    }
    throw new Error(`Gagal mengunduh ${label}: ${message || 'kesalahan tidak diketahui'}`);
  }

  const responseHeaders = res.headers || {};
  const declaredSize = parseInt(responseHeaders['content-length'] || '', 10);
  if (Number.isFinite(declaredSize) && declaredSize > MAX_SIZE) {
    throw userError(`❌ Ukuran ${label} melebihi batas maksimal 50MB.`);
  }

  const contentType = String(responseHeaders['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(`Server ${label} mengembalikan halaman error, bukan file.`);
  }

  const buffer = Buffer.from(res.data);
  if (!buffer.length) throw new Error(`File ${label} kosong.`);
  if (buffer.length > MAX_SIZE) {
    throw userError(`❌ Ukuran ${label} melebihi batas maksimal 50MB.`);
  }

  return buffer;
}

function buildVideoCaption(info) {
  const lines = ['🎬 <b>Video TikTok Tanpa Watermark</b>'];
  if (info && info.author) {
    lines.push(`👤 <b>Pembuat:</b> ${escapeHtml(truncateText(info.author, 120))}`);
  }
  if (info && info.title) {
    lines.push(`📝 <b>Deskripsi:</b> ${escapeHtml(truncateText(info.title, 700))}`);
  }
  return lines.join('\n');
}

function formatError(err) {
  if (err && err.userMessage) return err.userMessage;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return '⏱️ Waktu permintaan habis. Server terlalu lama merespons, silakan coba lagi.';
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return '🌐 Gagal terhubung ke server. Periksa koneksi internet bot, lalu coba lagi.';
  }
  if (/maxContentLength|maxBodyLength|too large|melebihi/i.test(message)) {
    return '❌ Ukuran file melebihi batas maksimal 50MB.';
  }
  return `❌ Terjadi kesalahan saat memproses video TikTok.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function handleTiktok(msg, args = [], ctx = {}) {
  const { tgBot, reply, UI } = ctx || {};
  const ui = UI && typeof UI === 'object' ? UI : {};
  const chatId = getChatId(msg);
  let loadingSent = null;
  let loadingDeleted = false;

  const deleteLoading = async () => {
    if (loadingDeleted || !loadingSent) return;
    loadingDeleted = true;
    if (typeof loadingSent.delete === 'function') {
      try {
        await loadingSent.delete();
        return;
      } catch (_) {}
    }
    try {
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
      await sendText(ctx, msg, buildUsageText('⚠️ <b>Link TikTok belum dimasukkan.</b>'));
      return;
    }
    if (!isTikTokUrl(rawUrl)) {
      await sendText(
        ctx,
        msg,
        buildUsageText('⚠️ <b>URL harus berupa link TikTok (vt.tiktok.com, vm.tiktok.com, atau tiktok.com).</b>')
      );
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : '⏳ <b>Memproses video TikTok...</b>\nMohon tunggu, sedang mengunduh video dan audio MP3.';

    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {
      loadingSent = null;
    }

    const result = await scrapeMusicalDown(rawUrl);
    console.log('[tiktok] URL video:', result.videoUrl);
    console.log('[tiktok] URL audio:', result.audioUrl);

    const [videoDownload, audioDownload] = await Promise.allSettled([
      downloadBuffer(result.videoUrl, 'video'),
      downloadBuffer(result.audioUrl, 'audio'),
    ]);

    const videoOk = videoDownload.status === 'fulfilled';
    const audioOk = audioDownload.status === 'fulfilled';

    if (!videoOk && !audioOk) {
      const reason = (item) => {
        if (item && item.reason) return item.reason.userMessage || item.reason.message || String(item.reason);
        return 'kesalahan tidak diketahui';
      };
      const detail = [reason(videoDownload), reason(audioDownload)].join(' | ');
      throw userError(
        `❌ Gagal mengunduh video dan audio TikTok.\n<code>${escapeHtml(truncateText(detail, 300))}</code>`
      );
    }

    if (!videoOk) {
      console.error('[tiktok] Gagal download video:', (videoDownload.reason && videoDownload.reason.message) || videoDownload.reason);
    }
    if (!audioOk) {
      console.error('[tiktok] Gagal download audio:', (audioDownload.reason && audioDownload.reason.message) || audioDownload.reason);
    }

    await deleteLoading();

    const stamp = Date.now();
    const videoCaption = buildVideoCaption({ author: result.author, title: result.title });
    const audioCaption = '🎵 <b>Audio TikTok (MP3)</b>';
    const failures = [];

    if (videoOk) {
      try {
        await sendMedia(
          ctx,
          msg,
          'video',
          videoDownload.value,
          `tiktok_${stamp}.mp4`,
          videoCaption
        );
      } catch (err) {
        failures.push(`video: ${(err && err.message) || 'gagal dikirim'}`);
        console.error('[tiktok] Gagal mengirim video:', (err && err.message) || err);
      }
    } else {
      const reason = videoDownload.reason;
      failures.push(`video: ${(reason && (reason.userMessage || reason.message)) || 'gagal diunduh'}`);
    }

    if (audioOk) {
      try {
        await sendMedia(
          ctx,
          msg,
          'audio',
          audioDownload.value,
          `tiktok_${stamp}.mp3`,
          audioCaption
        );
      } catch (err) {
        failures.push(`audio: ${(err && err.message) || 'gagal dikirim'}`);
        console.error('[tiktok] Gagal mengirim audio:', (err && err.message) || err);
      }
    } else {
      const reason = audioDownload.reason;
      failures.push(`audio: ${(reason && (reason.userMessage || reason.message)) || 'gagal diunduh'}`);
    }

    if (failures.length) {
      const notice = [
        '⚠️ <b>Sebagian hasil TikTok gagal diproses.</b>',
        `<code>${escapeHtml(truncateText(failures.join(' | '), 300))}</code>`,
      ].join('\n');
      try {
        await sendText(ctx, msg, notice);
      } catch (_) {}
    }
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
  name: 'tiktok3',
  aliases: ['tt3'],
  category: 'downloader',
  desc: 'Download video TikTok tanpa watermark beserta audio MP3',
  usage: '/tiktok <link TikTok>',
  handler: handleTiktok,
};
