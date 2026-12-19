/**
 * =========================================
 *  TEMP MAIL - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 *  jual tanpa izin creator.
 * =========================================
 */


'use strict';

const SITE_URL = 'https://tempmail.is/';
const DEFAULT_API_BASE = 'https://api.tempamail.com/v1';
const DEFAULT_APP_UUID = 'b7m-kt9d-ze4p';
const DEFAULT_TLD = 'com';
const DEFAULT_ROUTES = {
  GENERATE: '/generate',
  MANAGE: '/manage',
  MESSAGES: '/messages',
  DOMAINS: '/domains',
};
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const POLL_INTERVAL_MS = 10 * 1000;
const POLL_DURATION_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_BODY_LENGTH = 2200;

const sessions = new Map();
let listenersAttached = false;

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

function normalizeArgs(args) {
  if (Array.isArray(args)) return args.join(' ').replace(/\s+/g, ' ').trim();
  if (args == null) return '';
  return String(args).replace(/\s+/g, ' ').trim();
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function describeError(err) {
  if (!err) return 'Kesalahan tidak diketahui';
  if (err.userMessage) return String(err.userMessage);
  if (err.response && err.response.status) {
    let detail = `HTTP ${err.response.status}`;
    const data = err.response.data;
    if (data && typeof data === 'object') {
      const message = data.message || data.error;
      if (message && typeof message === 'string') detail += ` - ${message}`;
    }
    return detail;
  }
  const message = err.message || String(err);
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|timeout/i.test(message)) {
    return `Gagal terhubung ke tempmail.is (${message})`;
  }
  return message;
}

function updateCookies(session, headers) {
  if (!session || !headers) return;
  const raw = headers['set-cookie'] || headers['Set-Cookie'];
  if (!raw) return;
  const list = Array.isArray(raw) ? raw : [raw];
  for (const item of list) {
    if (typeof item !== 'string' || !item) continue;
    const parts = item.split(';');
    const pair = parts[0].trim();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!name) continue;
    let remove = false;
    for (const attr of parts.slice(1)) {
      const text = attr.trim().toLowerCase();
      if (text === 'max-age=0' || text.startsWith('max-age=-')) remove = true;
    }
    if (remove || value === '') {
      delete session.cookies[name];
    } else {
      session.cookies[name] = value;
    }
  }
}

function cookieHeader(session) {
  const entries = Object.entries(session?.cookies || {});
  if (!entries.length) return '';
  return entries.map(([name, value]) => `${name}=${value}`).join('; ');
}

function buildHeaders(session, extra) {
  const headers = {
    'User-Agent': USER_AGENT,
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    ...(extra || {}),
  };
  const cookie = cookieHeader(session);
  if (cookie) headers.Cookie = cookie;
  return headers;
}

function parseSiteConfig(html) {
  const text = String(html || '');
  const pick = (pattern, fallback) => {
    const match = text.match(pattern);
    return match && match[1] ? match[1] : fallback;
  };
  const route = (key) =>
    pick(new RegExp(`${key}\\s*:\\s*["']([^"']+)["']`), DEFAULT_ROUTES[key]);

  return {
    baseUrl: pick(/baseUrl\s*:\s*["']([^"']+)["']/, DEFAULT_API_BASE).replace(/\/+$/, ''),
    appUuid: pick(/appUuid\s*:\s*["']([^"']+)["']/, DEFAULT_APP_UUID),
    tld: pick(/\btld\s*:\s*["']([a-z0-9]+)["']/i, DEFAULT_TLD),
    routes: {
      GENERATE: route('GENERATE'),
      MANAGE: route('MANAGE'),
      MESSAGES: route('MESSAGES'),
      DOMAINS: route('DOMAINS'),
    },
  };
}

async function loadSiteConfig(session, ctx) {
  const response = await ctx.axios.get(SITE_URL, {
    headers: buildHeaders(session, {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }),
    timeout: REQUEST_TIMEOUT_MS,
    maxRedirects: 5,
    validateStatus: (status) => status >= 200 && status < 400,
  });
  updateCookies(session, response.headers);
  const config = parseSiteConfig(response.data);
  session.baseUrl = config.baseUrl;
  session.appUuid = config.appUuid;
  session.tld = config.tld || DEFAULT_TLD;
  session.routes = config.routes;
  session.homeVisited = true;
  return config;
}

async function apiPost(session, ctx, routeKey, params) {
  if (!session.baseUrl || !session.routes) {
    await loadSiteConfig(session, ctx);
  }
  const route = session.routes?.[routeKey] || DEFAULT_ROUTES[routeKey] || '';
  const url = `${session.baseUrl}${route}`;
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null) continue;
    body.append(key, String(value));
  }
  const response = await ctx.axios.post(url, body.toString(), {
    headers: buildHeaders(session, {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://tempmail.is',
      Referer: SITE_URL,
    }),
    timeout: REQUEST_TIMEOUT_MS,
    validateStatus: (status) => status >= 200 && status < 500,
  });
  updateCookies(session, response.headers);
  if (response.status < 200 || response.status >= 300) {
    const err = new Error(`HTTP ${response.status}`);
    err.response = response;
    throw err;
  }
  return response.data;
}

async function deleteRemoteEmail(session, ctx, email) {
  const target = email || session?.email;
  if (!session || !target || !target.uuid || !session.clientUuid) return;
  try {
    await apiPost(session, ctx, 'MANAGE', {
      action: 'remove',
      email_uuid: target.uuid,
      client_uuid: session.clientUuid,
      app_uuid: session.appUuid || DEFAULT_APP_UUID,
    });
  } catch (_) {}
}

async function generateAddress(session, ctx, avoidAddress) {
  if (!session.homeVisited) await loadSiteConfig(session, ctx);
  const attempts = avoidAddress ? 5 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const data = await apiPost(session, ctx, 'GENERATE', {
      client_uuid: session.clientUuid || 'unknown',
      app_uuid: session.appUuid || DEFAULT_APP_UUID,
      tld: session.tld || DEFAULT_TLD,
    });
    if (!data || Array.isArray(data) || !data.email || !data.email.address || !data.email.uuid) {
      throw new Error('Respons alamat email dari tempmail.is tidak valid');
    }
    if (data.client && data.client.uuid) {
      session.clientUuid = data.client.uuid;
    }
    const email = {
      id: data.email.id,
      uuid: data.email.uuid,
      address: String(data.email.address).trim(),
      tld: data.email.tld || session.tld || DEFAULT_TLD,
      created_at: data.email.created_at || null,
    };
    const same =
      avoidAddress && email.address.toLowerCase() === String(avoidAddress).toLowerCase();
    if (!same) {
      session.email = email;
      return email;
    }
    await deleteRemoteEmail(session, ctx, email);
  }
  throw new Error('Gagal mendapatkan alamat email yang berbeda dari sebelumnya');
}

async function createFreshSession(chatId, ctx, avoidAddress) {
  const session = {
    chatId,
    cookies: {},
    clientUuid: null,
    email: null,
    emailUuid: null,
    emailId: null,
    address: null,
    baseUrl: null,
    appUuid: DEFAULT_APP_UUID,
    tld: DEFAULT_TLD,
    routes: { ...DEFAULT_ROUTES },
    homeVisited: false,
    seen: new Set(),
    timer: null,
    polling: false,
    cancelled: false,
    checking: false,
    lastPollError: null,
    startedAt: 0,
    expiresAt: 0,
    tgBot: ctx.tgBot || null,
    reply: ctx.reply || null,
    axios: ctx.axios || null,
    cheerio: ctx.cheerio || null,
    msg: null,
    ownerUid: ctx.ownerUid != null ? ctx.ownerUid : null,
    menuMsgId: null,
  };
  await loadSiteConfig(session, ctx);
  const email = await generateAddress(session, ctx, avoidAddress);
  session.email = email;
  session.emailUuid = email.uuid;
  session.emailId = email.id;
  session.address = email.address;
  return session;
}

function rememberContext(session, ctx) {
  if (!session || !ctx) return;
  session.tgBot = ctx.tgBot || session.tgBot;
  session.reply = ctx.reply || session.reply;
  session.axios = ctx.axios || session.axios;
  session.cheerio = ctx.cheerio || session.cheerio;
}

function getApiContext(session) {
  return { axios: session.axios, cheerio: session.cheerio };
}

async function trySend(ctx, msg, text, extra) {
  const { tgBot, reply } = ctx || {};
  const chatId = getChatId(msg);
  const options = {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(extra || {}),
  };
  let lastError = null;

  if (tgBot && typeof tgBot.sendMessage === 'function') {
    const attempts = [];
    if (chatId != null) attempts.push(() => tgBot.sendMessage(chatId, text, options));
    if (msg) attempts.push(() => tgBot.sendMessage(msg, text, options));
    for (const attempt of attempts) {
      try {
        const sent = await attempt();
        return sent === undefined ? { ok: true } : sent;
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (typeof reply === 'function') {
    const attempts = [];
    if (msg) attempts.push(() => reply(msg, text, options));
    if (chatId != null) attempts.push(() => reply(chatId, text, options));
    attempts.push(() => reply(text, options), () => reply(text));
    for (const attempt of attempts) {
      try {
        const sent = await attempt();
        return sent === undefined ? { ok: true } : sent;
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError || new Error('Tidak dapat mengirim pesan ke Telegram');
}

async function safeSend(ctx, msg, text, extra) {
  try {
    return await trySend(ctx, msg, text, extra);
  } catch (err) {
    console.error('[tempmail] gagal kirim pesan:', err?.message || err);
    return null;
  }
}

async function sendToSession(session, text, extra) {
  const chatId = session.chatId;
  const ctx = { tgBot: session.tgBot, reply: session.reply };
  const target =
    session.msg && session.msg.chat && session.msg.chat.id === chatId
      ? session.msg
      : { chat: { id: chatId } };
  return trySend(ctx, target, text, extra);
}

async function editOrSend(ctx, chatId, messageId, text, markup) {
  const { tgBot } = ctx || {};
  const opts = { parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup };
  if (tgBot && messageId != null && typeof tgBot.editMessageText === 'function') {
    try {
      await tgBot.editMessageText(text, { chat_id: chatId, message_id: messageId, ...opts });
      return messageId;
    } catch (e) {
      if (String(e?.message || '').includes('not modified')) return messageId;
    }
  }
  const sent = await safeSend(ctx, { chat: { id: chatId } }, text, { reply_markup: markup });
  const newId = sent?.message_id ?? sent?.messageId ?? sent?.id ?? null;
  return newId ?? messageId;
}

function pollingLabel(session) {
  return session.polling ? '⏹️ Stop Auto-Cek' : '▶️ Mulai Auto-Cek';
}

function buildMenuKeyboard(session, uid) {
  return {
    inline_keyboard: [
      [{ text: '📋 Salin Email', copy_text: { text: session.address || '-' } }],
      [
        { text: '📥 Cek Inbox', callback_data: `tm:inbox:${uid}` },
        { text: '🔄 Ganti Email', callback_data: `tm:new:${uid}` },
      ],
      [{ text: pollingLabel(session), callback_data: `tm:toggle:${uid}` }],
      [{ text: '❌ Tutup', callback_data: `tm:close:${uid}` }],
    ],
  };
}

function codeCopyKeyboard(code) {
  if (!code) return undefined;
  return { inline_keyboard: [[{ text: '📋 Salin Kode', copy_text: { text: code } }]] };
}

function buildMenuText(session, extraTop) {
  const lines = [];
  if (extraTop) {
    lines.push(extraTop, '');
  }
  lines.push('📧 <b>TEMPMAIL PANEL</b>');
  lines.push('━━━━━━━━━━━━━━━━━━');
  lines.push(`Alamat: <code>${escapeHtml(session.address || '-')}</code>`);
  lines.push(
    session.polling
      ? '🟢 Auto-cek aktif (setiap 10 detik, maks. 10 menit)'
      : '🔴 Auto-cek tidak aktif'
  );
  lines.push('');
  lines.push('Pilih aksi di bawah.');
  return lines.join('\n');
}

async function showMenu(ctx, session, extraTop) {
  const uid = session.ownerUid;
  const text = buildMenuText(session, extraTop);
  const markup = buildMenuKeyboard(session, uid);
  session.menuMsgId = await editOrSend(ctx, session.chatId, session.menuMsgId, text, markup);
}

function clearTimer(session) {
  if (session && session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
}

function stopPolling(session) {
  if (!session) return;
  session.polling = false;
  clearTimer(session);
}

function scheduleNextPoll(session) {
  if (!session || !session.polling || session.cancelled) return;
  if (sessions.get(session.chatId) !== session) return;
  clearTimer(session);
  const remaining = session.expiresAt - Date.now();
  if (remaining <= 0) {
    session.timer = setTimeout(() => {
      session.timer = null;
      handlePollingExpired(session);
    }, 0);
    return;
  }
  const delay = Math.min(POLL_INTERVAL_MS, remaining);
  session.timer = setTimeout(async () => {
    session.timer = null;
    if (!session.polling || session.cancelled) return;
    if (sessions.get(session.chatId) !== session) return;
    if (Date.now() >= session.expiresAt) {
      await handlePollingExpired(session);
      return;
    }
    try {
      await checkInbox(session, { manual: false });
    } catch (_) {}
    if (session.polling && !session.cancelled && sessions.get(session.chatId) === session) {
      scheduleNextPoll(session);
    }
  }, delay);
}

function startPolling(session) {
  stopPolling(session);
  if (!session || session.cancelled) return;
  session.polling = true;
  session.startedAt = Date.now();
  session.expiresAt = session.startedAt + POLL_DURATION_MS;
  session.lastPollError = null;
  scheduleNextPoll(session);
}

async function handlePollingExpired(session) {
  stopPolling(session);
  if (!session || session.cancelled || sessions.get(session.chatId) !== session) return;
  try {
    await sendToSession(
      session,
      [
        '⏰ <b>Waktu pengecekan otomatis habis.</b>',
        `Email: <code>${escapeHtml(session.address)}</code>`,
        'Pengecekan otomatis selama 10 menit sudah berhenti.',
        'Ketik /inbox untuk cek manual atau /newmail untuk ganti email.',
      ].join('\n')
    );
  } catch (_) {}
}

function decodeBasicEntities(text) {
  return String(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch (_) {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(Number(dec));
      } catch (_) {
        return '';
      }
    })
    .replace(/&amp;/gi, '&');
}

function stripHtmlFallback(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
}

function normalizeWhitespace(text) {
  return String(text == null ? '' : text)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanBody(raw, cheerioLib) {
  if (raw == null) return '';
  let text = String(raw);
  if (!text) return '';
  if (/<[a-z!/][\s\S]*>/i.test(text)) {
    if (cheerioLib && typeof cheerioLib.load === 'function') {
      try {
        const $ = cheerioLib.load(text);
        $('script, style, noscript, iframe, svg, head, title, meta, link').remove();
        $('br').replaceWith('\n');
        $('td, th').each((_, el) => {
          $(el).append(' ');
        });
        $(
          'p, div, li, tr, h1, h2, h3, h4, h5, h6, blockquote, section, article, header, footer, table, ul, ol'
        ).each((_, el) => {
          $(el).append('\n');
        });
        text = $.root().text();
      } catch (_) {
        text = decodeBasicEntities(stripHtmlFallback(text));
      }
    } else {
      text = decodeBasicEntities(stripHtmlFallback(text));
    }
  } else {
    text = decodeBasicEntities(text);
  }
  return normalizeWhitespace(text);
}

function parseSender(from) {
  if (from == null) return '';
  let value = from;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return '';
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        value = JSON.parse(text);
      } catch (_) {
        return text;
      }
    } else {
      return text;
    }
  }
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') {
    const name = value.name || value.display_name || value.displayName || '';
    const address = value.address || value.email || value.mail || '';
    if (name && address) return `${name} <${address}>`;
    if (address) return String(address);
    if (name) return String(name);
    if (value.from) return parseSender(value.from);
  }
  return '';
}

function extractVerificationCode(subject, body) {
  const subjectText = String(subject || '');
  const bodyText = String(body || '');
  const combined = `${subjectText}\n${bodyText}`;
  const keyword =
    '(?:otp|kode(?:\\s+verifikasi)?|verification\\s*code|verify\\s*code|security\\s*code|login\\s*code|confirm(?:ation)?\\s*code|activation\\s*code|passcode|pin|token|code)';
  const patterns = [
    new RegExp(`${keyword}[^0-9]{0,40}(\\d{4,8})(?!\\d)`, 'i'),
    new RegExp(`(?:^|[^0-9])(\\d{4,8})(?!\\d)[^0-9]{0,25}${keyword}`, 'im'),
  ];
  for (const pattern of patterns) {
    const match =
      subjectText.match(pattern) || bodyText.match(pattern) || combined.match(pattern);
    if (match && match[1]) return match[1];
  }
  const standalone = [];
  const standalonePattern = /(?:^|[^\d])(\d{4,8})(?!\d)/gm;
  let match;
  while ((match = standalonePattern.exec(combined)) !== null) {
    standalone.push(match[1]);
  }
  const filtered = standalone.filter((value) => !/^(19|20)\d{2}$/.test(value));
  if (filtered.length) return filtered[0];
  if (standalone.length) return standalone[0];
  return null;
}

function messageKey(message) {
  if (message && message.id !== undefined && message.id !== null) {
    return `id:${message.id}`;
  }
  const subject = String(message?.subject || '').trim().toLowerCase();
  const created = String(message?.created_at || message?.date || '').trim();
  return `subject:${subject}|${created}`;
}

function formatMessage(message, session, cheerioLib) {
  const senderRaw = parseSender(message?.from ?? message?.sender) || 'Tidak diketahui';
  const subjectRaw = String(message?.subject || '').trim() || '(Tanpa Subjek)';
  const rawBody =
    message?.body ?? message?.html ?? message?.text ?? message?.content ?? '';
  const body = cleanBody(rawBody, cheerioLib);
  const code = extractVerificationCode(subjectRaw, body);
  const senderEsc = truncateEscaped(escapeHtml(truncateText(senderRaw, 180)), 240);
  const subjectEsc = truncateEscaped(escapeHtml(truncateText(subjectRaw, 300)), 380);
  const bodyEsc = body
    ? truncateEscaped(escapeHtml(body), MAX_BODY_LENGTH)
    : '(Isi email kosong)';
  const lines = [
    '📧 <b>Email Baru Masuk</b>',
    `👤 <b>Pengirim:</b> ${senderEsc}`,
    `📌 <b>Subjek:</b> ${subjectEsc}`,
    '',
    '📝 <b>Isi Email:</b>',
    bodyEsc,
  ];
  if (code) {
    lines.push('', '🔐 <b>Kode Verifikasi:</b>', `<b><code>${escapeHtml(code)}</code></b>`);
  }
  return { text: lines.join('\n'), code };
}

async function checkInbox(session, options) {
  const manual = Boolean(options && options.manual);
  if (!session || session.cancelled || sessions.get(session.chatId) !== session) {
    return { skipped: true, sent: 0 };
  }
  if (session.checking) {
    return { busy: true, skipped: true, sent: 0 };
  }
  session.checking = true;
  try {
    const data = await apiPost(session, getApiContext(session), 'MESSAGES', {
      client_uuid: session.clientUuid,
      email_uuid: session.emailUuid,
      last_message_id: 0,
    });
    if (session.cancelled || sessions.get(session.chatId) !== session) {
      return { skipped: true, sent: 0 };
    }
    const messages = data && Array.isArray(data.messages) ? data.messages : [];
    const sorted = messages
      .slice()
      .sort((a, b) => Number(a?.id ?? 0) - Number(b?.id ?? 0));
    let sent = 0;
    for (const message of sorted) {
      if (session.cancelled || sessions.get(session.chatId) !== session) break;
      const key = messageKey(message);
      if (session.seen.has(key)) continue;
      const { text, code } = formatMessage(message, session, session.cheerio);
      await sendToSession(session, text, { reply_markup: codeCopyKeyboard(code) });
      if (session.cancelled || sessions.get(session.chatId) !== session) break;
      session.seen.add(key);
      sent += 1;
    }
    session.lastPollError = null;
    return { sent, total: messages.length };
  } catch (err) {
    if (!manual && !session.cancelled && sessions.get(session.chatId) === session) {
      if (!session.lastPollError) {
        session.lastPollError = true;
        try {
          await sendToSession(
            session,
            [
              '⚠️ <b>Gagal mengecek inbox otomatis.</b>',
              `Penyebab: <code>${escapeHtml(truncateText(describeError(err), 250))}</code>`,
              'Bot akan mencoba lagi otomatis beberapa saat lagi.',
            ].join('\n')
          );
        } catch (_) {}
      }
    }
    throw err;
  } finally {
    session.checking = false;
  }
}

async function createOrReplaceEmail(msg, ctx) {
  const chatId = getChatId(msg);
  if (chatId == null) return;
  if (!ctx || typeof ctx.axios?.get !== 'function' || typeof ctx.axios?.post !== 'function') {
    await safeSend(
      ctx,
      msg,
      '❌ <b>Komponen axios tidak tersedia.</b>\nPlugin tidak bisa mengakses tempmail.is.'
    );
    return;
  }

  const oldSession = sessions.get(chatId);
  const oldAddress = oldSession?.address || null;
  const oldMenuMsgId = oldSession?.menuMsgId || null;
  const ownerUid = ctx.ownerUid != null ? ctx.ownerUid : (msg?.from?.id ?? chatId);

  if (oldSession) {
    stopPolling(oldSession);
    oldSession.cancelled = true;
    sessions.delete(chatId);
    oldSession.msg = null;
    if (oldSession.emailUuid && oldSession.clientUuid) {
      deleteRemoteEmail(oldSession, ctx).catch(() => {});
    }
  }

  let session;
  try {
    session = await createFreshSession(chatId, { ...ctx, ownerUid }, oldAddress);
  } catch (err) {
    await safeSend(
      ctx,
      msg,
      [
        '❌ <b>Gagal membuat email sementara dari tempmail.is.</b>',
        `Penyebab: <code>${escapeHtml(truncateText(describeError(err), 300))}</code>`,
        'Coba lagi beberapa saat dengan /tempmail.',
      ].join('\n')
    );
    return;
  }

  rememberContext(session, ctx);
  session.msg = msg;
  session.ownerUid = ownerUid;
  session.menuMsgId = oldMenuMsgId;
  sessions.set(chatId, session);
  startPolling(session);
  attachListeners(ctx.tgBot);

  const topLine = oldAddress
    ? `🔄 <b>Email sementara diganti</b>\nEmail lama: <code>${escapeHtml(oldAddress)}</code>`
    : null;
  await showMenu(ctx, session, topLine);
}

async function stopAutoCheck(msg, ctx) {
  const chatId = getChatId(msg);
  const session = sessions.get(chatId);
  if (!session) {
    await safeSend(
      ctx,
      msg,
      'ℹ️ Belum ada sesi email sementara.\nKetik /tempmail untuk membuat email baru.'
    );
    return;
  }
  rememberContext(session, ctx);
  attachListeners(ctx.tgBot);
  if (!session.polling) {
    await showMenu(ctx, session, 'ℹ️ <b>Pengecekan otomatis sudah berhenti.</b>');
    return;
  }
  stopPolling(session);
  session.expiresAt = 0;
  await showMenu(ctx, session, '⏹️ <b>Pengecekan otomatis dihentikan.</b>');
}

async function toggleAutoCheck(session, ctx) {
  if (session.polling) {
    stopPolling(session);
    session.expiresAt = 0;
    await showMenu(ctx, session, '⏹️ <b>Pengecekan otomatis dihentikan.</b>');
  } else {
    startPolling(session);
    await showMenu(ctx, session, '▶️ <b>Pengecekan otomatis diaktifkan kembali.</b>');
  }
}

async function handleManualInbox(msg, ctx) {
  const chatId = getChatId(msg);
  const session = sessions.get(chatId);
  if (!session) {
    await safeSend(
      ctx,
      msg,
      'ℹ️ Belum ada email sementara.\nKetik /tempmail untuk membuat email baru.'
    );
    return;
  }
  if (!ctx || typeof ctx.axios?.post !== 'function') {
    await safeSend(
      ctx,
      msg,
      '❌ <b>Komponen axios tidak tersedia.</b>\nPlugin tidak bisa mengakses tempmail.is.'
    );
    return;
  }

  rememberContext(session, ctx);
  session.msg = msg;
  attachListeners(ctx.tgBot);

  if (session.checking) {
    await safeSend(
      ctx,
      msg,
      '⏳ Inbox sedang dicek, tunggu sebentar lalu coba /inbox lagi.'
    );
    return;
  }

  try {
    const result = await checkInbox(session, { manual: true });
    if (result && result.busy) {
      await safeSend(
        ctx,
        msg,
        '⏳ Inbox sedang dicek, tunggu sebentar lalu coba /inbox lagi.'
      );
      return;
    }
    if (!result || !result.sent) {
      await showMenu(ctx, session, '📭 <b>Inbox kosong.</b> Belum ada email baru.');
    } else {
      await showMenu(ctx, session, `✅ <b>${result.sent} email baru ditampilkan di atas.</b>`);
    }
  } catch (err) {
    await safeSend(
      ctx,
      msg,
      [
        '❌ <b>Gagal mengecek inbox.</b>',
        `Penyebab: <code>${escapeHtml(truncateText(describeError(err), 300))}</code>`,
        'Coba lagi sebentar lagi dengan /inbox.',
      ].join('\n')
    );
  }
}

function attachListeners(tgBot) {
  if (listenersAttached || !tgBot || typeof tgBot.on !== 'function') return;
  listenersAttached = true;

  tgBot.on('callback_query', async (q) => {
    const data = q.data || '';
    if (!data.startsWith('tm:')) return;
    const [, action, ownerUidStr] = data.split(':');
    const uid = q.from.id;
    const chatId = q.message?.chat?.id;
    const messageId = q.message?.message_id;
    if (chatId == null) return;

    const session = sessions.get(chatId);
    if (!session || session.cancelled) {
      return tgBot
        .answerCallbackQuery(q.id, { text: 'Sesi tidak ditemukan. Ketik /tempmail untuk buat baru.', show_alert: true })
        .catch(() => {});
    }
    const ownerMatches =
      String(uid) === String(session.ownerUid) && String(uid) === String(ownerUidStr);
    if (!ownerMatches) {
      return tgBot
        .answerCallbackQuery(q.id, { text: '⛔ Ini bukan sesi email kamu.', show_alert: true })
        .catch(() => {});
    }
    await tgBot.answerCallbackQuery(q.id).catch(() => {});

    rememberContext(session, { tgBot });
    session.menuMsgId = messageId;
    const ctx = { tgBot, reply: session.reply, axios: session.axios, cheerio: session.cheerio, ownerUid: uid };
    const fakeMsg = { chat: { id: chatId }, from: { id: uid }, message_id: messageId };

    try {
      if (action === 'inbox') {
        if (session.checking) {
          return tgBot
            .answerCallbackQuery(q.id, { text: '⏳ Masih mengecek inbox...', show_alert: true })
            .catch(() => {});
        }
        try {
          const result = await checkInbox(session, { manual: true });
          if (!result || !result.sent) {
            await showMenu(ctx, session, '📭 <b>Inbox kosong.</b> Belum ada email baru.');
          } else {
            await showMenu(ctx, session, `✅ <b>${result.sent} email baru ditampilkan di atas.</b>`);
          }
        } catch (err) {
          await showMenu(ctx, session, `❌ <b>Gagal cek inbox:</b> <code>${escapeHtml(truncateText(describeError(err), 200))}</code>`);
        }
      } else if (action === 'new') {
        await createOrReplaceEmail(fakeMsg, ctx);
      } else if (action === 'toggle') {
        await toggleAutoCheck(session, ctx);
      } else if (action === 'close') {
        session.menuMsgId = null;
        await tgBot.deleteMessage(chatId, messageId).catch(() => {});
      }
    } catch (_) {}
  });
}

async function handleTempMail(msg, args, ctx) {
  const argument = normalizeArgs(args).toLowerCase();
  if (!argument) {
    await createOrReplaceEmail(msg, ctx);
    return;
  }
  if (argument === 'new') {
    await createOrReplaceEmail(msg, ctx);
    return;
  }
  if (argument === 'stop') {
    await stopAutoCheck(msg, ctx);
    return;
  }
  await safeSend(
    ctx,
    msg,
    [
      '⚠️ <b>Format perintah tidak dikenal.</b>',
      'Gunakan:',
      '<code>/tempmail</code> - buat email baru',
      '<code>/tempmail new</code> - ganti email',
      '<code>/tempmail stop</code> - berhenti cek otomatis',
    ].join('\n')
  );
}

async function handleNewMail(msg, args, ctx) {
  await createOrReplaceEmail(msg, ctx);
}

async function handleInbox(msg, args, ctx) {
  await handleManualInbox(msg, ctx);
}

module.exports = [
  {
    name: 'tempmail2',
    aliases: [],
    category: 'tools',
    desc: 'Buat email sementara dari tempmail.is, serba tombol (cek inbox, ganti email, toggle auto-cek)',
    usage: '/tempmail [new|stop]',
    handler: handleTempMail,
  },
  {
    name: 'newmail2',
    aliases: ['gantiemail'],
    category: 'tools',
    desc: 'Ganti alamat email sementara dari tempmail.is',
    usage: '/newmail',
    handler: handleNewMail,
  },
  {
    name: 'inbox2',
    aliases: [],
    category: 'tools',
    desc: 'Cek inbox email sementara sekarang',
    usage: '/inbox',
    handler: handleInbox,
  },
];
