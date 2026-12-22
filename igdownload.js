/**
 * =========================================
 *  INSTAGRAM DOWNLOAD - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 * =========================================
 */ 

'use strict';

const axios = require('axios');
const http2 = require('http2');
const vm = require('vm');
const crypto = require('crypto');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 15000;
const MAX_SIZE = 50 * 1024 * 1024;
const SIGNER_TTL = 30 * 60 * 1000;
const SIGNER_CACHE = new Map();

const PROVIDERS = [
  {
    name: 'instasave',
    base: 'https://api.instasave.website',
    host: 'api.instasave.website',
    page: 'https://instasave.website/',
    custom: 'instasave',
  },
  {
    name: 'instasupersave',
    base: 'https://instasupersave.com',
    host: 'instasupersave.com',
    page: 'https://instasupersave.com/',
  },
  {
    name: 'fastdl',
    base: 'https://fastdl.app',
    host: 'fastdl.app',
    page: 'https://fastdl.app/en3Zu/video',
  },
  {
    name: 'saveclips',
    base: 'https://saveclips-api.onrender.com',
    host: 'saveclips-api.onrender.com',
    page: 'https://saveclips.download/',
    custom: 'saveclips',
  },
];

const CONVERT_ATTEMPTS = 4;
const RETRY_DELAY = 400;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

  const barePattern = /(?:^|\s)((?:[a-z0-9-]+\.)*instagram\.com\/[^\s<>"']+)/i;
  for (const group of groups) {
    for (const chunk of group) {
      if (typeof chunk !== 'string') continue;
      const match = chunk.match(barePattern);
      if (match && match[1]) return `https://${match[1].replace(/[)\].,;!?]+$/g, '')}`;
    }
  }

  return null;
}

function stripQuery(rawUrl) {
  return String(rawUrl || '').split('?')[0];
}

function isInstagramUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'instagram.com' || host.endsWith('.instagram.com');
  } catch (_) {
    return false;
  }
}

function buildUsageText(headline) {
  const title = headline || '⚠️ <b>Link Instagram belum dimasukkan.</b>';
  return [
    title,
    '',
    'Cara pakai yang benar:',
    '<code>/igdownload https://www.instagram.com/reel/DgSywEEyqpc/</code>',
    '',
    'Anda juga bisa:',
    '• Mengirim URL Instagram setelah perintah',
    '• Membalas (reply) pesan berisi URL Instagram dengan <code>/igdownload</code>',
    '',
    'Link harus dari instagram.com (post, reel, atau tv).',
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

function getTargets(msg) {
  const chatId = getChatId(msg);
  if (chatId != null && chatId !== msg) return [chatId, msg];
  return [msg];
}

async function sendSingleMedia(ctx, msg, type, buffer, filename, caption) {
  const { tgBot } = ctx || {};
  if (!tgBot) throw new Error('tgBot tidak tersedia');

  const primaryMethod = type === 'video' ? 'sendVideo' : 'sendPhoto';
  const fileInput = { source: buffer, filename };
  const primaryOptions = { caption, parse_mode: 'HTML' };
  if (type === 'video') primaryOptions.supports_streaming = true;
  const documentOptions = { caption, parse_mode: 'HTML' };
  const errors = [];

  if (typeof tgBot[primaryMethod] === 'function') {
    for (const target of getTargets(msg)) {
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
    for (const target of getTargets(msg)) {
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

function buildAlbumPayload(items, caption, useFileObject) {
  return items.map((item, index) => {
    const entry = {
      type: item.type === 'video' ? 'video' : 'photo',
      media: useFileObject ? { source: item.buffer, filename: item.filename } : item.buffer,
    };
    if (index === 0 && caption) {
      entry.caption = caption;
      entry.parse_mode = 'HTML';
    }
    return entry;
  });
}

async function sendAlbum(ctx, msg, items, caption) {
  const { tgBot, reply } = ctx || {};
  const errors = [];
  const options = {};
  const payloads = [
    buildAlbumPayload(items, caption, true),
    buildAlbumPayload(items, caption, false),
  ];

  if (tgBot && typeof tgBot.sendMediaGroup === 'function') {
    for (const target of getTargets(msg)) {
      for (const media of payloads) {
        try {
          return await tgBot.sendMediaGroup(target, media, options);
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  if (typeof reply === 'function') {
    const target = getChatId(msg);
    for (const media of payloads) {
      if (target == null) break;
      try {
        return await reply(target, media, options);
      } catch (err) {
        errors.push(err);
      }
    }
  }

  throw errors[errors.length - 1] || new Error('Fungsi kirim album tidak tersedia');
}

function browserHeaders(extra = {}) {
  return {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
    'Accept-Language': 'en-US,en;q=0.9',
    ...extra,
  };
}

async function getText(url, referer) {
  const headers = browserHeaders(referer ? { Referer: referer } : {});
  const res = await axios.get(url, {
    headers,
    timeout: TIMEOUT,
    responseType: 'text',
    transformResponse: [(data) => data],
    validateStatus: (status) => status >= 200 && status < 400,
  });
  return String(res.data || '');
}

async function fetchSignerChunk(provider) {
  const pageHtml = await getText(provider.page);
  const appMatch = pageHtml.match(/src=["']([^"']*\/js\/app\.js\?[^"']*)["']/i);
  if (!appMatch) throw new Error('app.js tidak ditemukan');

  const appUrl = new URL(appMatch[1], provider.base).toString();
  const appJs = await getText(appUrl, provider.page);

  let chunkHash = '';
  const hashMapMatch = appJs.match(/54\s*:\s*"([a-f0-9]{16,})"/i);
  if (hashMapMatch) chunkHash = hashMapMatch[1];
  if (!chunkHash) {
    const directMatch = appJs.match(/link\.chunk\.js\?ch=([a-f0-9]+)/i);
    if (directMatch) chunkHash = directMatch[1];
  }
  if (!chunkHash) throw new Error('chunk penanda tangan tidak ditemukan');

  const chunkUrl = `${provider.base}/js/link.chunk.js?ch=${chunkHash}`;
  return getText(chunkUrl, provider.page);
}

function buildSandbox(hostname) {
  const noop = () => {};
  const fakeElement = {
    style: {},
    setAttribute: noop,
    appendChild: noop,
    remove: noop,
    addEventListener: noop,
  };
  const webcrypto = crypto.webcrypto || crypto;
  const sandbox = {
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    setTimeout: () => 1,
    clearTimeout: noop,
    setInterval: () => 1,
    clearInterval: noop,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    crypto: webcrypto,
    atob: (value) => Buffer.from(String(value), 'base64').toString('binary'),
    btoa: (value) => Buffer.from(String(value), 'binary').toString('base64'),
    navigator: {
      userAgent: UA,
      language: 'en-US',
      languages: ['en-US'],
      platform: 'Linux x86_64',
      onLine: true,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      maxTouchPoints: 0,
    },
    location: {
      href: `https://${hostname}/`,
      hostname,
      origin: `https://${hostname}`,
      protocol: 'https:',
      pathname: '/',
      search: '',
    },
    document: {
      createElement: () => ({ ...fakeElement }),
      getElementsByTagName: () => [],
      querySelector: () => null,
      cookie: '',
      addEventListener: noop,
      documentElement: { ...fakeElement },
      head: { ...fakeElement },
      body: { ...fakeElement },
      referrer: '',
      visibilityState: 'visible',
    },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    history: { length: 1, pushState: noop },
    screen: { width: 1920, height: 1080, colorDepth: 24 },
    performance: { now: () => Date.now(), timing: {} },
    fetch: async (input) => {
      if (String(input).includes('/msec')) {
        return { json: async () => ({ msec: Date.now() / 1000 }) };
      }
      throw new Error('fetch tidak diizinkan');
    },
    XMLHttpRequest: function () {},
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.global = sandbox;
  sandbox.top = sandbox;
  return sandbox;
}

function createChunkSigner(chunkCode, hostname) {
  const sandbox = buildSandbox(hostname);
  vm.createContext(sandbox);
  vm.runInContext(chunkCode, sandbox, { filename: 'fastdl-signer.js', timeout: 5000 });

  const chunks = sandbox.webpackChunk || [];
  if (!chunks.length || !chunks[0] || !chunks[0][1]) {
    throw new Error('chunk penanda tangan tidak valid');
  }
  const modules = chunks[0][1];
  const cache = {};

  function instantiate(id) {
    if (cache[id]) return cache[id];
    const module = { exports: {} };
    const req = (rid) => instantiate(rid).exports;
    req.n = (m) => {
      const getter = m && m.__esModule ? () => m.default : () => m;
      getter.a = getter;
      return getter;
    };
    req.d = (exp, def) => {
      for (const key of Object.keys(def)) {
        if (!(key in exp)) {
          Object.defineProperty(exp, key, { enumerable: true, get: def[key] });
        }
      }
    };
    req.r = (exp) => Object.defineProperty(exp, '__esModule', { value: true });
    req.o = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop);
    req.e = () => Promise.resolve();
    modules[id].call(module.exports, module, module.exports, req);
    cache[id] = module;
    return module;
  }

  const module = instantiate(7027);
  return Promise.resolve(module.exports.default).then((signer) => {
    if (typeof signer !== 'function') throw new Error('signer tidak tersedia');
    return async (payload) => signer(payload);
  });
}

async function getSigner(provider) {
  const cached = SIGNER_CACHE.get(provider.host);
  if (cached && Date.now() - cached.time < SIGNER_TTL) return cached.signer;

  const chunkCode = await fetchSignerChunk(provider);
  const signer = await createChunkSigner(chunkCode, provider.host);
  SIGNER_CACHE.set(provider.host, { signer, time: Date.now() });
  return signer;
}

function extractMediaArray(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === 'string') return [{ url: data }];
  if (Array.isArray(data.url)) return data.url;
  if (typeof data.url === 'string') return [{ url: data.url }];
  if (Array.isArray(data.urls)) return data.urls;
  if (Array.isArray(data.medias)) return data.medias;
  if (Array.isArray(data.media)) return data.media;
  if (data.data) return extractMediaArray(data.data);
  if (data.result) return extractMediaArray(data.result);
  return [];
}

function qualityScore(text, item) {
  const label = String(text || '').toLowerCase();
  let score = 0;
  if (/2160|4k/.test(label)) score += 1000;
  else if (/1440|2k/.test(label)) score += 800;
  else if (/1080|full\s*hd|fhd/.test(label)) score += 600;
  else if (/720|\bhd\b/.test(label)) score += 400;
  else if (/480|\bsd\b/.test(label)) score += 200;

  const height = parseInt(item.height || item.video_height || item.resolution || '', 10);
  if (Number.isFinite(height) && height > 0) score += Math.min(height, 5000) / 10;
  const width = parseInt(item.width || item.video_width || '', 10);
  if (Number.isFinite(width) && width > 0) score += Math.min(width, 5000) / 100;
  const bitrate = parseInt(item.bitrate || item.bit_rate || '', 10);
  if (Number.isFinite(bitrate) && bitrate > 0) score += Math.min(bitrate, 10000000) / 100000;
  const q = parseInt(item.quality, 10);
  if (Number.isFinite(q) && q > 0) score += Math.min(q, 100000) / 1000;
  return score;
}

function normalizeMedia(data) {
  const rawItems = extractMediaArray(data);
  const items = [];
  const byKey = new Map();

  for (const rawItem of rawItems) {
    const item = typeof rawItem === 'string' ? { url: rawItem } : rawItem;
    if (!item || typeof item !== 'object') continue;

    let mediaUrl = item.url || item.link || item.download_url || item.downloadUrl || item.src || item.href || '';
    if (typeof mediaUrl !== 'string' || !/^https?:\/\//i.test(mediaUrl)) continue;

    const typeStr = String(item.type || item.media_type || item.mime || item.mimetype || item.ext || item.format || '').toLowerCase();
    const filename = String(item.filename || item.file_name || item.name || item.title || '');
    const label = [filename, item.quality, item.label, item.resolution, item.format, item.ext].filter(Boolean).join(' ');
    const urlLooksVideo = /\.(mp4|mov|webm|m4v)(\?|&|%|$)/i.test(mediaUrl);
    const filenameLooksVideo = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(filename);
    const looksAudio = /^audio\b|audio only|mp3|m4a/i.test(typeStr) || /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(filename) || /\.(mp3|m4a|aac|ogg)(\?|&|%|$)/i.test(mediaUrl);
    const video = item.type === 'video' || item.is_video === true || /video|mp4|mov|webm|m4v/i.test(typeStr) || urlLooksVideo || filenameLooksVideo || /video/i.test(String(item.label || item.quality || ''));
    if (looksAudio && !video) continue;

    const type = video ? 'video' : 'photo';
    const score = qualityScore(label, item);
    const key = filename ? `${filename.toLowerCase()}` : mediaUrl;
    const existing = byKey.get(key);
    if (existing) {
      if (score > existing.score) {
        existing.mediaUrl = mediaUrl;
        existing.score = score;
      }
      continue;
    }

    const entry = {
      mediaUrl,
      type,
      filename,
      score,
      username: item.username || item.author || item.owner || item.user?.username || item.account || '',
      title: item.title || item.caption || '',
    };
    byKey.set(key, entry);
    items.push(entry);
  }

  let username = '';
  for (const item of items) {
    if (item.username) {
      username = String(item.username);
      break;
    }
  }
  if (!username && data && typeof data === 'object') {
    const meta = data.meta || data.result?.meta || {};
    username =
      data.username ||
      data.author ||
      data.owner ||
      data.user?.username ||
      meta.username ||
      meta.author ||
      meta.owner ||
      meta.user?.username ||
      '';
  }

  return { items, username: String(username || '').replace(/^@+/, '') };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function postJsonHttp2(url, payload, headers) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(url);
    } catch (err) {
      reject(err);
      return;
    }

    const client = http2.connect(`https://${target.host}`);
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        client.close();
      } catch (_) {}
      fn(value);
    };

    const timer = setTimeout(() => finish(reject, new Error('timeout')), TIMEOUT);
    client.on('error', (err) => finish(reject, err));

    let req;
    try {
      req = client.request({
        ':method': 'POST',
        ':path': `${target.pathname}${target.search}`,
        ':authority': target.host,
        ':scheme': 'https',
        'user-agent': UA,
        'accept': 'application/json, text/plain, */*',
        'accept-language': 'en-US,en;q=0.9',
        'content-type': 'application/json',
        ...headers,
      });
    } catch (err) {
      finish(reject, err);
      return;
    }

    let status = 0;
    let body = '';
    req.setEncoding('utf8');
    req.on('response', (responseHeaders) => {
      status = parseInt(responseHeaders[':status'], 10) || 0;
    });
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => finish(resolve, { status, data: body }));
    req.on('error', (err) => finish(reject, err));
    req.end(JSON.stringify(payload));
  });
}

async function postConvert(provider, payload) {
  const http2Headers = {
    origin: provider.base,
    referer: provider.page,
  };

  try {
    return await postJsonHttp2(`${provider.base}/api/convert`, payload, http2Headers);
  } catch (_) {
    const res = await axios.post(`${provider.base}/api/convert`, JSON.stringify(payload), {
      headers: browserHeaders({
        'Accept': 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        'Origin': provider.base,
        'Referer': provider.page,
      }),
      timeout: TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: () => true,
    });
    return { status: res.status, data: String(res.data || '') };
  }
}

function decodeInstasavePayload(raw) {
  return String(raw || '')
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");
}

function parseInstasaveLinks(raw) {
  const text = decodeInstasavePayload(raw);
  const defaultType = /icon-ivideo/.test(text) ? 'video' : 'photo';
  const items = [];
  const blocks = text.split(/class=["']download-items["']/).slice(1);

  for (const block of blocks) {
    const match = block.match(/href=["'](https:\/\/cdn\.instasave\.website\/[^"']+)["']/);
    if (!match) continue;
    const type = /icon-ivideo/.test(block) ? 'video' : /icon-iimage|icon-iphoto|icon-ipicture/.test(block) ? 'photo' : defaultType;
    items.push({ mediaUrl: match[1], type });
  }

  if (!items.length) {
    const fallback = text.match(/https:\/\/cdn\.instasave\.website\/[^"'\s\\]+/g) || [];
    for (const mediaUrl of fallback) items.push({ mediaUrl, type: defaultType });
  }

  return items;
}

async function convertInstasave(provider, url) {
  const res = await axios.post(`${provider.base}/media`, `url=${encodeURIComponent(url)}`, {
    headers: browserHeaders({
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Requested-With': 'XMLHttpRequest',
      'Origin': 'https://instasave.website',
      'Referer': 'https://instasave.website/',
    }),
    timeout: TIMEOUT,
    responseType: 'text',
    transformResponse: [(data) => data],
    validateStatus: () => true,
  });

  if (res.status === 404) throw new Error('link tidak didukung');
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);

  const items = parseInstasaveLinks(res.data);
  if (!items.length) throw new Error('media tidak ditemukan');

  return {
    items: items.map((item, index) => ({
      mediaUrl: item.mediaUrl,
      type: item.type,
      filename: '',
      score: 0,
      username: '',
      title: '',
      index,
    })),
    username: '',
    provider: provider.name,
  };
}

async function detectMediaType(url) {
  try {
    const res = await axios.head(url, {
      timeout: 8000,
      maxRedirects: 5,
      headers: { 'User-Agent': UA, 'Accept': '*/*' },
      validateStatus: (status) => status >= 200 && status < 400,
    });
    const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
    if (contentType.includes('video')) return 'video';
    if (contentType.includes('image')) return 'photo';
  } catch (_) {}
  return 'video';
}

async function convertSaveclips(provider, url) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await axios.post(`${provider.base}/instagram/download`, JSON.stringify({ url }), {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      timeout: TIMEOUT,
      responseType: 'json',
      validateStatus: () => true,
    });

    const data = res.data && typeof res.data === 'object' ? res.data : null;

    if (res.status < 200 || res.status >= 300) {
      const detail = data && (data.detail || data.message);
      lastError = new Error(detail ? String(detail).slice(0, 120) : `HTTP ${res.status}`);
      await delay(RETRY_DELAY + Math.floor(Math.random() * 600));
      continue;
    }

    const raw = data && typeof data.download_url === 'string' ? data.download_url.trim() : '';
    if (!raw) {
      lastError = new Error('media tidak ditemukan');
      continue;
    }

    const mediaUrl = /^https?:\/\//i.test(raw) ? raw : `${provider.base}${raw.startsWith('/') ? '' : '/'}${raw}`;
    const type = await detectMediaType(mediaUrl);
    const username = String(data.uploader || '').replace(/^@+/, '');

    return {
      items: [{ mediaUrl, type, filename: '', score: 0, username, title: String(data.title || '') }],
      username,
      provider: provider.name,
    };
  }

  throw lastError || new Error('gagal');
}

async function convertWithProvider(provider, url) {
  if (provider.custom === 'instasave') return convertInstasave(provider, url);
  if (provider.custom === 'saveclips') return convertSaveclips(provider, url);

  let lastError = null;

  for (let attempt = 0; attempt < CONVERT_ATTEMPTS; attempt += 1) {
    const signer = await getSigner(provider);
    const payload = await signer({ target_url: url });
    const res = await postConvert(provider, payload);

    let data = null;
    try {
      data = JSON.parse(String(res.data || ''));
    } catch (_) {
      data = null;
    }

    const code = data && typeof data === 'object' ? String(data.code || '') : '';
    const captcha = code === 'CAPTCHA_REQUIRED' || (res.status === 422 && /captcha/i.test(String(res.data || '')));

    if (captcha) {
      lastError = new Error('captcha');
      await delay(RETRY_DELAY + Math.floor(Math.random() * 600));
      continue;
    }

    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    if (!data) throw new Error('respons tidak valid');
    if (code && /URL_IS_EMPTY|INVALID_QUERY|LINK_NOT_FOUND|UNSUPPORTED/i.test(code)) {
      throw new Error('link tidak didukung');
    }

    const normalized = normalizeMedia(data);
    if (!normalized.items.length) throw new Error('media tidak ditemukan');
    return { ...normalized, provider: provider.name };
  }

  throw lastError || new Error('gagal');
}

async function scrapeInstagram(url) {
  const errors = [];
  for (const provider of PROVIDERS) {
    try {
      return await convertWithProvider(provider, url);
    } catch (err) {
      const message = String((err && err.message) || 'gagal');
      if (/link tidak didukung/i.test(message)) {
        throw userError(
          '⚠️ Link Instagram tidak ditemukan. Pastikan link benar dan postingan tidak private atau terhapus.'
        );
      }
      errors.push(`${provider.name}: ${message}`);
    }
  }
  if (process.env.IGDEBUG) console.error('[igdownload]', errors);
  throw userError(
    '❌ Gagal memproses link Instagram. Server downloader sedang menolak permintaan atau meminta verifikasi. Coba lagi beberapa saat.'
  );
}

async function downloadBuffer(url, referer) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: TIMEOUT,
    maxContentLength: MAX_SIZE,
    maxBodyLength: MAX_SIZE,
    headers: {
      'User-Agent': UA,
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': referer || 'https://www.instagram.com/',
    },
    validateStatus: (status) => status >= 200 && status < 400,
    maxRedirects: 5,
  });

  const contentLength = parseInt(res.headers?.['content-length'] || '', 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_SIZE) {
    throw new Error('ukuran terlalu besar');
  }
  const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error('bukan file media');
  }
  const buffer = Buffer.from(res.data);
  if (!buffer.length) throw new Error('file kosong');
  if (buffer.length > MAX_SIZE) throw new Error('ukuran terlalu besar');
  return { buffer, contentType };
}

function buildCaption(username, mediaType) {
  return [`👤 <b>${escapeHtml(username || 'Instagram')}</b>`, escapeHtml(mediaType)].join('\n');
}

function buildLinkMessage(links) {
  const rows = links.slice(0, 20).map((link, i) => `<a href="${escapeHtml(link)}">Link download ${i + 1}</a>`);
  return ['⚠️ <b>Media gagal dikirim langsung. Silakan unduh lewat link berikut:</b>', ...rows].join('\n');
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
  if (/maxContentLength|maxBodyLength|too large|terlalu besar/i.test(message)) {
    return '❌ Ukuran media melebihi batas maksimal 50MB.';
  }
  return '❌ Terjadi kesalahan saat memproses media Instagram. Silakan coba lagi.';
}

async function handleIgDownload(msg, args = [], ctx = {}) {
  const { tgBot, UI } = ctx || {};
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
      await sendText(ctx, msg, buildUsageText('⚠️ <b>Link Instagram belum dimasukkan.</b>'));
      return;
    }

    const url = stripQuery(rawUrl);
    if (!isInstagramUrl(url)) {
      await sendText(
        ctx,
        msg,
        buildUsageText('⚠️ <b>URL harus berupa link instagram.com.</b>')
      );
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : '⏳ <b>Memproses media Instagram...</b>\nMohon tunggu, sedang mengambil tautan media.';

    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {
      loadingSent = null;
    }

    const result = await scrapeInstagram(url);
    await deleteLoading();

    const stamp = Date.now();
    const total = result.items.length;
    const mediaType = total > 1 ? `Album (${total} media)` : result.items[0].type === 'video' ? 'Video' : 'Foto';
    const caption = buildCaption(result.username, mediaType);
    const referer = url;

    const downloads = await Promise.allSettled(
      result.items.map(async (item, index) => {
        const downloaded = await downloadBuffer(item.mediaUrl, referer);
        const contentType = String(downloaded.contentType || '').toLowerCase();
        const type = contentType.includes('video')
          ? 'video'
          : contentType.includes('image')
            ? 'photo'
            : item.type;
        const ext = type === 'video' ? 'mp4' : 'jpg';
        const filename = `instagram_${stamp}_${index + 1}.${ext}`;
        return { ...item, ...downloaded, type, filename };
      })
    );

    const ready = [];
    const links = [];
    downloads.forEach((settled, index) => {
      if (settled.status === 'fulfilled') ready.push(settled.value);
      else links.push(result.items[index].mediaUrl);
    });

    if (!ready.length) {
      await sendText(ctx, msg, buildLinkMessage(links.length ? links : result.items.map((item) => item.mediaUrl)));
      return;
    }

    if (ready.length === 1) {
      const item = ready[0];
      try {
        await sendSingleMedia(ctx, msg, item.type, item.buffer, item.filename, caption);
      } catch (err) {
        console.error('[igdownload] Gagal mengirim media:', (err && err.message) || err);
        links.push(item.mediaUrl);
      }
    } else {
      for (let i = 0; i < ready.length; i += 10) {
        const group = ready.slice(i, i + 10);
        try {
          await sendAlbum(ctx, msg, group, i === 0 ? caption : '');
        } catch (err) {
          console.error('[igdownload] Gagal mengirim album:', (err && err.message) || err);
          for (const item of group) links.push(item.mediaUrl);
        }
      }
    }

    if (links.length) {
      try {
        await sendText(ctx, msg, buildLinkMessage(links));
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
  name: 'igdownload',
  aliases: ['igdlwn'],
  category: 'downloader',
  desc: 'Download video, foto, dan album Instagram',
  usage: '/igdownload <url Instagram>',
  handler: handleIgDownload,
};
