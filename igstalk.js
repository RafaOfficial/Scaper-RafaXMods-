/**
 * =========================================
 *  STALK INSTAGRAM - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 *   jual tanpa izin creator.
 * =========================================
 */

'use strict';

const axios = require('axios');
const crypto = require('crypto');

const BASE_URL = 'https://inviziogram.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_SIZE = 50 * 1024 * 1024;
const SCRAPE_TIMEOUT = 30000;
const POLL_TIMEOUT = 35000;
const JOB_TIMEOUT = 75000;
const DOWNLOAD_TIMEOUT = 120000;
const MAX_REDIRECTS = 10;
const MAX_POSTS = 5;
const MAX_GROUP_ITEMS = 10;
const PACKET_SEPARATOR = '\x1e';
const USERNAME_RE = /^[a-z0-9._]{1,30}$/;
const RESERVED_PATHS = new Set([
  'p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct',
  'about', 'developer', 'legal', 'privacy', 'terms', 'challenge', 'invites',
  'emails', 'session', 'web', 'instagram', 'api', 'graphql',
]);

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncateText(value, max) {
  const text = String(value == null ? '' : value);
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
}

function truncateEscaped(escaped, max) {
  const text = String(escaped == null ? '' : escaped);
  if (text.length <= max) return text;
  let cut = text.slice(0, Math.max(0, max - 1));
  cut = cut.replace(/&[a-zA-Z#0-9]*$/, '');
  return cut.trimEnd() + '…';
}

function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  try {
    return Math.round(num).toLocaleString('id-ID');
  } catch (_) {
    return String(Math.round(num));
  }
}

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomUuid() {
  try {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch (_) {}
  try {
    const bytes = crypto.randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch (_) {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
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

function createSession() {
  return {
    cookies: new Map(),
    clientId: randomUuid(),
    sessionId: randomUuid(),
  };
}

function storeCookies(session, setCookie) {
  if (!session || !session.cookies) return;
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

function recordCookies(session, response) {
  if (!session || !response || !response.headers) return;
  storeCookies(session, response.headers['set-cookie']);
}

function browserHeaders(session, extra = {}) {
  const headers = {
    'User-Agent': UA,
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': BASE_URL,
    'Referer': `${BASE_URL}/`,
    ...extra,
  };
  const cookie = buildCookieHeader(session);
  if (cookie) headers.Cookie = cookie;
  return headers;
}

function resolveUrl(rawUrl) {
  const raw = String(rawUrl == null ? '' : rawUrl).trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  if (raw.startsWith('/')) return `${BASE_URL}${raw}`;
  return raw;
}

async function warmUp(session) {
  try {
    const response = await axios.get(`${BASE_URL}/`, {
      headers: browserHeaders(session, {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      }),
      timeout: SCRAPE_TIMEOUT,
      maxRedirects: 5,
      validateStatus: () => true,
    });
    recordCookies(session, response);
  } catch (_) {}
}

function splitPackets(data) {
  if (data == null) return [];
  return String(data)
    .split(PACKET_SEPARATOR)
    .map((packet) => packet.trim())
    .filter(Boolean);
}

function makeJobError(errorLike) {
  const source = errorLike && typeof errorLike === 'object' ? errorLike : {};
  const nested = source.error && typeof source.error === 'object' ? source.error : {};
  const code = String(source.code || nested.code || '').toUpperCase();
  const message = String(source.message || nested.message || code || 'Job gagal');
  const err = new Error(message);
  err.isJobError = true;
  err.jobCode = code;
  err.jobMessage = message;
  return err;
}

function isNotFoundError(err) {
  if (!err) return false;
  const code = String(err.jobCode || err.code || '').toUpperCase();
  const message = String(err.jobMessage || err.message || '').toLowerCase();
  if (code === 'USER_NOT_FOUND' || code === 'NOT_FOUND' || code.includes('NOT_FOUND')) return true;
  if (message.includes('user not found') || message.includes('not found') || message.includes('tidak ditemukan')) return true;
  if (err.isJobError && code === 'TIMEOUT') return true;
  return false;
}

class PollingSocket {
  constructor(session) {
    this.session = session;
    this.sid = null;
    this.ackId = 1;
  }

  buildUrl(withSid = true) {
    const params = new URLSearchParams({
      EIO: '4',
      transport: 'polling',
      clientId: this.session.clientId,
      t: String(Date.now()),
    });
    if (withSid && this.sid) params.set('sid', this.sid);
    return `${BASE_URL}/socket.io/?${params.toString()}`;
  }

  async request(method, url, data, timeout) {
    const headers = browserHeaders(this.session, {
      Accept: '*/*',
    });
    if (data !== undefined) headers['Content-Type'] = 'text/plain;charset=UTF-8';
    const response = await axios.request({
      method,
      url,
      data,
      headers,
      timeout,
      maxRedirects: 5,
      responseType: 'text',
      transformResponse: [(value) => value],
      validateStatus: () => true,
    });
    recordCookies(this.session, response);
    if (response.status >= 400) {
      const err = new Error(`HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }
    return typeof response.data === 'string' ? response.data : String(response.data == null ? '' : response.data);
  }

  async connect() {
    const handshake = await this.request('GET', this.buildUrl(false), undefined, SCRAPE_TIMEOUT);
    const first = splitPackets(handshake)[0] || '';
    if (!first.startsWith('0')) throw new Error('Handshake Socket.IO gagal');
    let info;
    try {
      info = JSON.parse(first.slice(1));
    } catch (_) {
      throw new Error('Handshake Socket.IO tidak valid');
    }
    this.sid = info && info.sid;
    if (!this.sid) throw new Error('SID Socket.IO tidak ditemukan');

    const openResponse = await this.request('POST', this.buildUrl(true), '40', SCRAPE_TIMEOUT);
    if (openResponse && !openResponse.includes('ok') && !openResponse.startsWith('40')) {
      throw new Error('Koneksi Socket.IO gagal');
    }

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const data = await this.poll(Math.min(15000, Math.max(1000, deadline - Date.now())));
      for (const packet of splitPackets(data)) {
        if (packet === '2') {
          await this.pong();
          continue;
        }
        if (packet.startsWith('40')) return;
        if (packet === '1' || packet.startsWith('41') || packet.startsWith('44')) {
          throw new Error('Koneksi Socket.IO ditolak');
        }
      }
    }
    throw new Error('Koneksi Socket.IO timeout');
  }

  async poll(timeout = POLL_TIMEOUT) {
    return this.request('GET', this.buildUrl(true), undefined, timeout);
  }

  async pong() {
    try {
      await this.request('POST', this.buildUrl(true), '3', 10000);
    } catch (_) {}
  }

  async emitJob(jobPayload) {
    const ackId = this.ackId++;
    const packet = `42${ackId}${JSON.stringify(['job:view', jobPayload])}`;
    const response = await this.request('POST', this.buildUrl(true), packet, 20000);
    if (response && response.trim() !== 'ok') {
      throw new Error('Permintaan job ke Inviziogram gagal');
    }
    return ackId;
  }
}

async function runJob(session, type, username, resultEvent) {
  const socket = new PollingSocket(session);
  await socket.connect();

  const ackId = await socket.emitJob({
    type,
    username,
    clientId: session.clientId,
    traceId: randomUuid(),
    sessionId: session.sessionId,
  });

  const deadline = Date.now() + JOB_TIMEOUT;
  let publicJobId = null;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    let data;
    try {
      data = await socket.poll(Math.min(POLL_TIMEOUT, Math.max(1000, remaining)));
    } catch (err) {
      const message = String((err && err.message) || '');
      if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) continue;
      throw err;
    }

    for (const packet of splitPackets(data)) {
      if (!packet) continue;

      if (packet === '2') {
        await socket.pong();
        continue;
      }
      if (packet === '1' || packet === '41' || packet === '44') {
        throw new Error('Sesi Socket.IO terputus');
      }

      if (packet.startsWith('43')) {
        const match = packet.slice(2).match(/^(\d+)([\s\S]*)$/);
        if (!match) continue;
        if (Number(match[1]) !== ackId) continue;
        let ackData;
        try {
          ackData = JSON.parse(match[2]);
        } catch (_) {
          continue;
        }
        const ack = Array.isArray(ackData) ? ackData[0] : ackData;
        if (ack && ack.publicJobId) {
          publicJobId = ack.publicJobId;
        } else if (ack && (ack.error || ack.code)) {
          throw makeJobError(ack.error || ack);
        }
        continue;
      }

      if (packet.startsWith('42')) {
        let payloadText = packet.slice(2);
        payloadText = payloadText.replace(/^\d+/, '');
        let eventData;
        try {
          eventData = JSON.parse(payloadText);
        } catch (_) {
          continue;
        }
        if (!Array.isArray(eventData)) continue;
        const [eventName, payload] = eventData;
        const jobId = payload && typeof payload === 'object' ? payload.jobId : undefined;
        const matches = !publicJobId || !jobId || jobId === publicJobId;

        if (eventName === 'job:error' && matches) {
          throw makeJobError(payload && payload.error ? payload.error : payload);
        }
        if (eventName === 'job:status' && matches && payload && payload.status === 'failed') {
          throw makeJobError(payload.error || payload);
        }
        if (eventName === resultEvent && matches) {
          return payload;
        }
      }
    }
  }

  throw new Error('Waktu tunggu hasil scraping Inviziogram habis');
}

async function runJobWithRetry(session, type, username, resultEvent) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await runJob(session, type, username, resultEvent);
    } catch (err) {
      lastError = err;
      if (err && err.isJobError) throw err;
      if (attempt === 0) await sleep(500);
    }
  }
  throw lastError || new Error('Gagal mengambil data dari Inviziogram');
}

function parseProfile(payload, fallbackUsername) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const user = source.user && typeof source.user === 'object' ? source.user : source;
  if (!user || typeof user !== 'object') return null;

  const username = String(user.username || '').trim().toLowerCase();
  const pk = user.pk != null ? String(user.pk) : '';
  if (!username && !pk) return null;

  const stats = user.stats && typeof user.stats === 'object' ? user.stats : user;
  const posts = stats.posts ?? stats.postCount ?? stats.post_count ?? stats.mediaCount ?? stats.media_count ?? 0;
  const followers = stats.followers ?? stats.followerCount ?? stats.follower_count ?? stats.edge_followed_by?.count ?? 0;
  const following = stats.follows ?? stats.following ?? stats.followingCount ?? stats.following_count ?? stats.edge_follow?.count ?? 0;

  return {
    username: username || String(fallbackUsername || '').toLowerCase(),
    fullName: String(user.fullName ?? user.full_name ?? '').trim(),
    biography: String(user.biography ?? user.bio ?? '').trim(),
    avatarUrl: resolveUrl(user.avatarUrl || user.avatar_url || user.profilePicUrl || user.profile_pic_url || ''),
    isPrivate: Boolean(user.isPrivate ?? user.is_private),
    isVerified: Boolean(user.isVerified ?? user.is_verified),
    posts: Number(posts) || 0,
    followers: Number(followers) || 0,
    following: Number(following) || 0,
  };
}

function parsePosts(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.posts)) return payload.posts;
  if (Array.isArray(payload.items)) return payload.items;
  if (payload.data && Array.isArray(payload.data.posts)) return payload.data.posts;
  if (payload.data && Array.isArray(payload.data)) return payload.data;
  return [];
}

function buildSlides(post) {
  if (!post || typeof post !== 'object') return [];
  const slides = [];
  const mediaUrls = Array.isArray(post.mediaUrls) ? post.mediaUrls : [];
  const media = Array.isArray(post.media) ? post.media : [];
  const mediaType = String(post.mediaType || '').toLowerCase();

  if (media.length) {
    media.forEach((item, index) => {
      if (!item || typeof item !== 'object') return;
      const rawType = String(item.type || (mediaType === 'video' ? 'video' : 'image')).toLowerCase();
      const isVideo = rawType === 'video' || rawType === 'reel' || rawType === 'clip';
      const versionUrl =
        item.videoVersions && item.videoVersions[0]
          ? (item.videoVersions[0].url || item.videoVersions[0].src || '')
          : '';
      const candidate = isVideo
        ? (item.url || item.videoUrl || versionUrl || mediaUrls[index])
        : (item.url || mediaUrls[index] || item.thumbnailUrl);
      const url = resolveUrl(candidate);
      if (!url) return;
      slides.push({
        type: isVideo ? 'video' : 'photo',
        url,
        thumbnail: resolveUrl(item.thumbnailUrl || post.thumbnailUrl || ''),
      });
    });
  }

  if (!slides.length) {
    if (mediaUrls.length > 1) {
      mediaUrls.forEach((rawUrl) => {
        const url = resolveUrl(rawUrl);
        if (!url) return;
        const isVideo = mediaType === 'video' || /\.mp4(\?|$)/i.test(url);
        slides.push({
          type: isVideo ? 'video' : 'photo',
          url,
          thumbnail: resolveUrl(post.thumbnailUrl || ''),
        });
      });
    } else {
      const single = resolveUrl(
        mediaUrls[0] ||
        post.thumbnailUrl ||
        (media[0] && (media[0].url || media[0].thumbnailUrl)) ||
        ''
      );
      if (single) {
        const isVideo =
          mediaType === 'video' ||
          /\.mp4(\?|$)/i.test(single) ||
          (media[0] && String(media[0].type || '').toLowerCase() === 'video');
        slides.push({
          type: isVideo ? 'video' : 'photo',
          url: single,
          thumbnail: resolveUrl(post.thumbnailUrl || ''),
        });
      }
    }
  }

  return slides;
}

function buildUsageText(headline) {
  return [
    headline || '⚠️ <b>Username Instagram belum dimasukkan.</b>',
    '',
    'Cara pakai yang benar:',
    '<code>/igstalk greena_adara</code>',
    '',
    'Anda juga bisa mengirim link profil Instagram:',
    '<code>/igstlak https://www.instagram.com/greena_adara/</code>',
  ].join('\n');
}

function extractUsername(args, msg) {
  const chunks = [];
  if (Array.isArray(args)) chunks.push(args.join(' '));
  else if (typeof args === 'string') chunks.push(args);
  chunks.push(msg?.text, msg?.caption);

  let raw = '';
  for (const chunk of chunks) {
    if (typeof chunk !== 'string') continue;
    let text = chunk.trim();
    if (!text) continue;
    if (text.startsWith('/')) {
      const match = text.match(/^\/\S+\s+([\s\S]+)$/);
      if (match) text = match[1].trim();
      else continue;
    }
    if (text) {
      raw = text;
      break;
    }
  }
  if (!raw) return '';

  const urlMatch = raw.match(/(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:@?([A-Za-z0-9._]+))?/i);
  if (urlMatch && urlMatch[1]) {
    const candidate = urlMatch[1];
    if (!RESERVED_PATHS.has(candidate.toLowerCase())) {
      return candidate.replace(/^@+/, '').toLowerCase();
    }
  }

  let cleaned = raw.replace(/^@+/, '').trim();
  cleaned = cleaned.split(/\s+/)[0] || '';
  cleaned = cleaned.replace(/^@+/, '').replace(/\/+$/, '');
  cleaned = cleaned.split(/[?#]/)[0];
  if (!cleaned || /instagram\.com/i.test(cleaned)) return '';
  return cleaned.toLowerCase();
}

function buildProfileCaption(profile) {
  const name = profile.fullName ? escapeHtml(truncateText(profile.fullName, 120)) : '-';
  const bioRaw = profile.biography ? truncateText(profile.biography, 600) : '';
  const bio = bioRaw ? truncateEscaped(escapeHtml(bioRaw), 700) : '-';
  const lines = [
    '📸 <b>Profil Instagram</b>',
    '',
    `👤 <b>Username:</b> @${escapeHtml(profile.username)}`,
    `📛 <b>Nama:</b> ${name}`,
    `📝 <b>Bio:</b>\n${bio}`,
    '',
    `📊 <b>Postingan:</b> ${formatNumber(profile.posts)}`,
    `👥 <b>Followers:</b> ${formatNumber(profile.followers)}`,
    `➡️ <b>Following:</b> ${formatNumber(profile.following)}`,
  ];
  if (profile.isPrivate) lines.push('🔒 <b>Status:</b> Akun privat');
  return lines.join('\n');
}

function buildPostCaption(index, total, post) {
  const rawCaption = post && post.caption ? String(post.caption).trim() : '';
  const lines = [`📸 <b>Postingan ${index}/${total}</b>`];
  if (rawCaption) {
    lines.push('', truncateEscaped(escapeHtml(truncateText(rawCaption, 650)), 850));
  }
  return lines.join('\n');
}

function profileUrl(username) {
  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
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

function mediaTargets(msg) {
  const chatId = getChatId(msg);
  if (chatId != null && chatId !== msg) return [chatId, msg];
  return [msg];
}

async function sendPhoto(ctx, msg, buffer, filename, caption, extra = {}) {
  const { tgBot } = ctx || {};
  if (!tgBot || typeof tgBot.sendPhoto !== 'function') {
    throw new Error('Fungsi sendPhoto tidak tersedia');
  }
  const options = { ...extra, parse_mode: 'HTML' };
  if (caption) options.caption = caption;
  else delete options.caption;

  const errors = [];
  const targets = mediaTargets(msg);
  const payloads = [{ source: buffer, filename }, buffer];

  for (const target of targets) {
    for (const payload of payloads) {
      try {
        return await tgBot.sendPhoto(target, payload, options);
      } catch (err) {
        errors.push(err);
      }
    }
  }
  for (const target of targets) {
    try {
      return await tgBot.sendPhoto(target, buffer, { ...options, filename });
    } catch (err) {
      errors.push(err);
    }
  }
  throw errors[errors.length - 1] || new Error('Gagal mengirim foto');
}

async function sendVideo(ctx, msg, buffer, filename, caption, extra = {}) {
  const { tgBot } = ctx || {};
  if (!tgBot || typeof tgBot.sendVideo !== 'function') {
    throw new Error('Fungsi sendVideo tidak tersedia');
  }
  const options = { supports_streaming: true, ...extra, parse_mode: 'HTML' };
  if (caption) options.caption = caption;
  else delete options.caption;

  const errors = [];
  const targets = mediaTargets(msg);
  const payloads = [{ source: buffer, filename }, buffer];

  for (const target of targets) {
    for (const payload of payloads) {
      try {
        return await tgBot.sendVideo(target, payload, options);
      } catch (err) {
        errors.push(err);
      }
    }
  }
  for (const target of targets) {
    try {
      return await tgBot.sendVideo(target, buffer, { ...options, filename });
    } catch (err) {
      errors.push(err);
    }
  }
  throw errors[errors.length - 1] || new Error('Gagal mengirim video');
}

async function sendMediaGroup(ctx, msg, items, caption) {
  const { tgBot } = ctx || {};
  if (!tgBot || typeof tgBot.sendMediaGroup !== 'function') {
    throw new Error('Fungsi sendMediaGroup tidak tersedia');
  }
  const errors = [];
  const targets = mediaTargets(msg);

  const buildMedia = (style) => items.map((item, index) => {
    const entry = {
      type: item.type === 'video' ? 'video' : 'photo',
      media: style === 'input' ? { source: item.buffer, filename: item.filename } : item.buffer,
    };
    if (index === 0 && caption) {
      entry.caption = caption;
      entry.parse_mode = 'HTML';
    }
    return entry;
  });

  for (const target of targets) {
    for (const style of ['input', 'buffer']) {
      try {
        return await tgBot.sendMediaGroup(target, buildMedia(style), {});
      } catch (err) {
        errors.push(err);
      }
    }
  }
  throw errors[errors.length - 1] || new Error('Gagal mengirim album foto');
}

async function downloadBuffer(rawUrl) {
  const url = resolveUrl(rawUrl);
  if (!url) throw userError('❌ URL media tidak ditemukan.');

  let response;
  try {
    response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: DOWNLOAD_TIMEOUT,
      maxContentLength: MAX_SIZE,
      maxBodyLength: MAX_SIZE,
      maxRedirects: MAX_REDIRECTS,
      headers: {
        'User-Agent': UA,
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': `${BASE_URL}/`,
      },
      validateStatus: (status) => status >= 200 && status < 300,
    });
  } catch (err) {
    const message = String((err && err.message) || '');
    if (
      /maxContentLength|maxBodyLength|too large|exceeded/i.test(message) ||
      (err && err.response && err.response.status === 413) ||
      (err && err.code === 'ERR_BAD_RESPONSE' && /content length/i.test(message))
    ) {
      throw userError('❌ Ukuran media melebihi batas maksimal 50MB.');
    }
    throw err;
  }

  const headerLength = Number(response.headers && (response.headers['content-length'] || response.headers['Content-Length']));
  if (Number.isFinite(headerLength) && headerLength > MAX_SIZE) {
    throw userError('❌ Ukuran media melebihi batas maksimal 50MB.');
  }

  const buffer = Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data || []);
  if (!buffer.length) throw new Error('Media yang diunduh kosong');
  return buffer;
}

function safeFilenamePart(value) {
  return String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) || 'media';
}

async function sendSingleSlide(ctx, msg, slide, filenameBase, caption) {
  const buffer = await downloadBuffer(slide.url);
  if (slide.type === 'video') {
    await sendVideo(ctx, msg, buffer, `${filenameBase}.mp4`, caption);
  } else {
    await sendPhoto(ctx, msg, buffer, `${filenameBase}.jpg`, caption);
  }
}

async function sendPost(ctx, msg, post, index, total) {
  const slides = buildSlides(post);
  if (!slides.length) return { sent: false, reason: 'media tidak ditemukan' };

  const caption = buildPostCaption(index, total, post);
  const baseName = `ig_${safeFilenamePart(post.id || `${index}_${Date.now()}`)}`;

  try {
    if (slides.length > 1) {
      const allPhotos = slides.every((slide) => slide.type === 'photo');
      if (allPhotos) {
        const downloaded = await Promise.allSettled(
          slides.map(async (slide, slideIndex) => {
            const buffer = await downloadBuffer(slide.url);
            return {
              type: 'photo',
              buffer,
              filename: `${baseName}_${slideIndex + 1}.jpg`,
            };
          })
        );

        const okItems = [];
        const failures = [];
        downloaded.forEach((item, slideIndex) => {
          if (item.status === 'fulfilled') okItems.push({ ...item.value, slideIndex });
          else failures.push(item.reason);
        });

        if (okItems.length === slides.length) {
          for (let start = 0; start < okItems.length; start += MAX_GROUP_ITEMS) {
            const chunk = okItems.slice(start, start + MAX_GROUP_ITEMS).map((item) => ({
              type: 'photo',
              buffer: item.buffer,
              filename: item.filename,
            }));
            const chunkCaption = start === 0 ? caption : '';
            await sendMediaGroup(ctx, msg, chunk, chunkCaption);
          }
          return { sent: true };
        }

        if (!okItems.length) {
          throw failures[0] || new Error('Semua foto gagal diunduh');
        }

        let firstSent = false;
        for (const item of okItems) {
          const itemCaption = firstSent ? '' : caption;
          await sendPhoto(ctx, msg, item.buffer, item.filename, itemCaption);
          firstSent = true;
        }
        return { sent: true, partial: failures.length };
      }

      let firstSent = false;
      const failures = [];
      for (let slideIndex = 0; slideIndex < slides.length; slideIndex++) {
        const slide = slides[slideIndex];
        const slideCaption = firstSent ? '' : caption;
        try {
          await sendSingleSlide(ctx, msg, slide, `${baseName}_${slideIndex + 1}`, slideCaption);
          firstSent = true;
        } catch (err) {
          failures.push(err);
          console.error('[ig] Gagal mengirim slide carousel:', (err && err.message) || err);
        }
      }
      if (!firstSent && failures.length) throw failures[0];
      return { sent: firstSent, partial: failures.length };
    }

    await sendSingleSlide(ctx, msg, slides[0], baseName, caption);
    return { sent: true };
  } catch (err) {
    console.error('[ig] Gagal mengirim postingan:', (err && err.message) || err);
    return { sent: false, reason: (err && (err.userMessage || err.message)) || String(err) };
  }
}

function formatError(err) {
  if (err && err.userMessage) return err.userMessage;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return '⏱️ Waktu permintaan habis. Server terlalu lama merespons, silakan coba lagi.';
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET|socket hang up/i.test(message)) {
    return '🌐 Gagal terhubung ke Inviziogram. Periksa koneksi internet bot, lalu coba lagi.';
  }
  if (/maxContentLength|maxBodyLength|too large|melebihi/i.test(message)) {
    return '❌ Ukuran media melebihi batas maksimal 50MB.';
  }
  if (err && err.isJobError) {
    const detail = `${err.jobCode || 'ERROR'}: ${err.jobMessage || message}`;
    return `❌ Gagal mengambil data dari Inviziogram.\n<code>${escapeHtml(truncateText(detail, 300))}</code>`;
  }
  return `❌ Terjadi kesalahan saat memproses akun Instagram.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function handleIg(msg, args = [], ctx = {}) {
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
    const username = extractUsername(args, msg);
    if (!username) {
      await sendText(ctx, msg, buildUsageText('⚠️ <b>Username Instagram belum dimasukkan.</b>'));
      return;
    }
    if (!USERNAME_RE.test(username)) {
      await sendText(ctx, msg, buildUsageText('⚠️ <b>Username Instagram tidak valid.</b>'));
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : `⏳ <b>Mencari akun Instagram @${escapeHtml(username)}...</b>\nMohon tunggu, sedang mengambil profil dan postingan terbaru.`;

    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {
      loadingSent = null;
    }

    const session = createSession();
    await warmUp(session);

    let profilePayload;
    try {
      profilePayload = await runJobWithRetry(session, 'view-user', username, 'job:user');
    } catch (err) {
      if (isNotFoundError(err)) {
        throw userError(`❌ Akun Instagram <b>@${escapeHtml(username)}</b> tidak ditemukan.`);
      }
      throw err;
    }

    const profile = parseProfile(profilePayload, username);
    if (!profile) {
      throw userError(`❌ Akun Instagram <b>@${escapeHtml(username)}</b> tidak ditemukan.`);
    }

    console.log('[ig] Profil ditemukan:', profile.username, '| private:', profile.isPrivate, '| posts:', profile.posts);

    let posts = [];
    let postsFailed = false;
    if (!profile.isPrivate) {
      try {
        const postsPayload = await runJobWithRetry(session, 'view-posts', profile.username, 'job:posts');
        posts = parsePosts(postsPayload);
      } catch (err) {
        postsFailed = true;
        console.error('[ig] Gagal mengambil postingan:', (err && (err.jobMessage || err.message)) || err);
      }
    }

    await deleteLoading();

    const buttonUrl = profileUrl(profile.username);
    const profileCaption = buildProfileCaption(profile);
    const replyMarkup = {
      inline_keyboard: [[{ text: '📷 Buka di Instagram', url: buttonUrl }]],
    };

    let profileSent = false;
    if (profile.avatarUrl) {
      try {
        const avatarBuffer = await downloadBuffer(profile.avatarUrl);
        await sendPhoto(
          ctx,
          msg,
          avatarBuffer,
          `ig_profile_${safeFilenamePart(profile.username)}.jpg`,
          profileCaption,
          { reply_markup: replyMarkup }
        );
        profileSent = true;
      } catch (err) {
        console.error('[ig] Gagal mengirim foto profil:', (err && err.message) || err);
      }
    }

    if (!profileSent) {
      await sendText(ctx, msg, profileCaption, { reply_markup: replyMarkup });
    }

    if (profile.isPrivate) {
      await sendText(
        ctx,
        msg,
        `🔒 Akun <b>@${escapeHtml(profile.username)}</b> bersifat privat.\nPostingan tidak dapat diambil.`
      );
      return;
    }

    if (postsFailed) {
      await sendText(ctx, msg, '⚠️ Postingan terbaru tidak dapat diambil saat ini.');
      return;
    }
    if (!posts.length) {
      await sendText(ctx, msg, 'ℹ️ Tidak ada postingan terbaru yang dapat ditampilkan.');
      return;
    }

    const selected = posts.slice(0, MAX_POSTS);
    let sentCount = 0;
    let failedCount = 0;

    for (let index = 0; index < selected.length; index++) {
      const post = selected[index];
      const slides = buildSlides(post);
      console.log(
        `[ig] Postingan ${index + 1}/${selected.length}:`,
        post.id || '-',
        post.mediaType || '-',
        'slides:',
        slides.length
      );
      slides.forEach((slide, slideIndex) => {
        console.log(`[ig] media ${index + 1}.${slideIndex + 1} (${slide.type}):`, slide.url);
      });

      const result = await sendPost(ctx, msg, post, index + 1, selected.length);
      if (result && result.sent) sentCount++;
      else failedCount++;
    }

    if (sentCount === 0 && failedCount > 0) {
      await sendText(ctx, msg, '⚠️ Postingan ditemukan, tetapi media gagal diunduh atau dikirim.');
    } else if (failedCount > 0) {
      await sendText(ctx, msg, `⚠️ ${failedCount} dari ${selected.length} postingan gagal dikirim.`);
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
  name: 'igstalk',
  aliases: ['instagramstalk'],
  category: 'tools',
  desc: 'Cari akun Instagram dari Inviziogram beserta foto profil dan postingan terbaru',
  usage: '/igstalk <username atau link profil Instagram>',
  handler: handleIg,
};
