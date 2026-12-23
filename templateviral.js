/**
 * =========================================
 *  TEMPLATEVIRAL - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : https://templateviral.wev.id
 * =========================================
 */ 

'use strict';

const axios = require('axios');
const os = require('os');
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SITE = 'https://templateviral.web.id';
const TIMEOUT = 15000;
const MAX_SIZE = 50 * 1024 * 1024;

const SESSION_MS = 5 * 60 * 1000;
const LOAD_TIMEOUT_MS = 3 * 60 * 1000;
const EXPORT_TIMEOUT_MS = 3 * 60 * 1000;
const MAX_PHOTOS = 30;

const sessions = Object.create(null);
const lastPreset = Object.create(null);   // chatId -> id preset terakhir yang dipakai
let browserEnv = null;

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

function cleanText(value) {
  return decodeEntities(String(value == null ? '' : value).replace(/\s+/g, ' ').trim());
}

function truncateText(value, max) {
  const text = String(value == null ? '' : value);
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)) + '…';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function usageText() {
  return [
    '⚠️ <b>ID/link template belum dimasukkan.</b>',
    '',
    'Cara pakai:',
    '<code>/templateviral 208</code>',
    '<code>/templateviral https://templateviral.web.id/t/208</code>',
    'Atau balas pesan yang berisi ID/link preset, lalu ketik <code>/templateviral</code>.',
    '',
    'Di preview ada tombol:',
    '• 📸 Pakai Preset Ini — kirim foto, bot ekspor otomatis',
    '• 🌐 Edit di Web — buka editornya sendiri',
  ].join('\n');
}

const NOT_FOUND = 'Template tidak ditemukan, cek lagi ID/link-nya.';
const BATAL_TEXT = 'Dibatalkan.';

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

async function sendMedia(ctx, msg, type, buffer, filename, caption, extra = {}) {
  const { tgBot } = ctx || {};
  const chatId = getChatId(msg);
  if (!tgBot) throw new Error('tgBot tidak tersedia');

  const mediaOptions = { caption, parse_mode: 'HTML', ...extra };
  if (type === 'video') mediaOptions.supports_streaming = true;

  const fileInput = { source: buffer, filename };
  const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
  const errors = [];

  const primaryMethod = type === 'video' ? 'sendVideo' : 'sendPhoto';
  if (typeof tgBot[primaryMethod] === 'function') {
    for (const target of targets) {
      for (const payload of [fileInput, buffer]) {
        try {
          return await tgBot[primaryMethod](target, payload, mediaOptions);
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
          return await tgBot.sendDocument(target, payload, { caption, parse_mode: 'HTML', ...extra });
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  throw errors[errors.length - 1] || new Error(`Fungsi pengiriman ${type} tidak tersedia`);
}

function extractId(args, msg) {
  const chunks = [];
  if (Array.isArray(args)) chunks.push(args.join(' '));
  else if (typeof args === 'string') chunks.push(args);
  chunks.push(msg?.text || '', msg?.caption || '');

  for (const chunk of chunks) {
    const urlMatch = String(chunk || '').match(/templateviral\.web\.id\/t\/(\d+)/i);
    if (urlMatch) return urlMatch[1];
  }
  for (const chunk of chunks) {
    const idMatch = String(chunk || '').match(/(?:^|\s|\/)(\d+)(?=\s|$)/);
    if (idMatch) return idMatch[1];
  }
  return '';
}

function findMeta(html, key) {
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const name = (getAttr(tag, 'property') || getAttr(tag, 'name')).toLowerCase();
    if (name === key) return cleanText(getAttr(tag, 'content'));
  }
  return '';
}

function parseDetail(html) {
  const title = findMeta(html, 'og:title');
  const description = findMeta(html, 'og:description') || findMeta(html, 'description');

  const slotsMatch = description.match(/(\d+)\s*photo\s*slots?/i);
  const durationMatch = description.match(/(\d+)\s*s\b/i);
  const ratioMatch = description.match(/(\d{1,2}\s*:\s*\d{1,2})/);

  let creator = '';
  const creatorMatch = description.match(/(?:creator|by|oleh)\s*[:\-]?\s*([^\n(,|]+)/i);
  if (creatorMatch) creator = cleanText(creatorMatch[1]).replace(/\.$/, '');

  let jenis = '';
  const jenisMatch =
    description.match(/(?:jenis|type)\s*[:\-]?\s*([^\n(,|]+)/i) ||
    description.match(/([A-Za-z][A-Za-z0-9 &'-]{1,40}?)\s+template/i);
  if (jenisMatch) jenis = cleanText(jenisMatch[1]).replace(/\.$/, '');

  return {
    title,
    description,
    jenis,
    creator,
    slots: slotsMatch ? slotsMatch[1] : '',
    duration: durationMatch ? `${durationMatch[1]}s` : '',
    ratio: ratioMatch ? ratioMatch[1].replace(/\s+/g, '') : '',
  };
}

function buildCaption(id, info) {
  const lines = [];
  lines.push(`ID Preset: <code>${escapeHtml(id)}</code>`);
  lines.push(`Judul: ${escapeHtml(info.title || '-')}`);
  lines.push(`Jenis: ${escapeHtml(info.jenis || '-')}`);
  const parts = [];
  parts.push(`Rasio: ${escapeHtml(info.ratio || '-')}`);
  parts.push(`Foto: ${escapeHtml(info.slots || '-')} slot`);
  parts.push(`Durasi: ${escapeHtml(info.duration || '-')}`);
  lines.push(parts.join(' | '));
  if (info.creator) lines.push(`Creator: ${escapeHtml(info.creator)}`);
  lines.push(`Edit &amp; ekspor: ${SITE}/t/${id}`);
  return lines.join('\n');
}

function buildButtons(id, info) {
  const jumlahFoto = parseInt(info.slots, 10) || 0;
  return {
    inline_keyboard: [
      [{ text: '📸 Pakai Preset Ini', callback_data: `tv_use_${id}_${jumlahFoto}` }],
      [{ text: '🌐 Edit di Web', url: `${SITE}/t/${id}` }],
    ],
  };
}

async function downloadBuffer(url, label) {
  let res;
  try {
    res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: TIMEOUT,
      maxContentLength: MAX_SIZE,
      maxBodyLength: MAX_SIZE,
      headers: {
        'User-Agent': UA,
        'Accept': '*/*',
        'Referer': `${SITE}/`,
      },
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
  } catch (err) {
    const message = String((err && err.message) || '');
    if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
      throw new Error(`Waktu download ${label} habis.`);
    }
    if (err && err.response) {
      throw new Error(`HTTP ${err.response.status} saat download ${label}.`);
    }
    throw new Error(`Gagal download ${label}: ${message || 'kesalahan tidak diketahui'}`);
  }

  const buffer = Buffer.from(res.data);
  if (!buffer.length) throw new Error(`File ${label} kosong.`);
  if (buffer.length > MAX_SIZE) throw new Error(`Ukuran ${label} melebihi batas 50MB.`);
  const contentType = String((res.headers && res.headers['content-type']) || '').toLowerCase();
  if (contentType.includes('text/html')) throw new Error(`Server ${label} mengembalikan halaman error.`);
  return buffer;
}

// ==================== EKSPOR OTOMATIS ====================

function softError(userMessage, reason) {
  const err = new Error(reason || userMessage);
  err.userMessage = userMessage;
  return err;
}

// Cari Chrome yang sudah terpasang, supaya tidak bergantung pada lokasi cache puppeteer / folder kerja bot.
function findChromeExecutable() {
  const fromEnv = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const roots = [
    process.env.PUPPETEER_CACHE_DIR,
    '/opt/puppeteer',
    path.join(process.cwd(), '.cache', 'puppeteer'),
    path.join(__dirname, '.cache', 'puppeteer'),
    path.join(os.homedir(), '.cache', 'puppeteer'),
  ].filter(Boolean);
  for (const root of roots) {
    for (const sub of ['chrome', 'chrome-headless-shell']) {
      try {
        const base = path.join(root, sub);
        for (const ver of fs.readdirSync(base).sort().reverse()) {
          for (const rel of [
            'chrome-linux64/chrome',
            'chrome-headless-shell-linux64/chrome-headless-shell',
          ]) {
            const candidate = path.join(base, ver, rel);
            if (fs.existsSync(candidate)) return candidate;
          }
        }
      } catch (_) {}
    }
  }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function launchBrowser(env) {
  const args = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'];
  if (env.type === 'puppeteer') {
    const executablePath = findChromeExecutable();
    if (executablePath) return env.lib.launch({ headless: true, args, executablePath });
  }
  if (env.type === 'playwright') {
    if (env.lib && env.lib.chromium) return env.lib.chromium.launch({ headless: true, args });
    return env.lib.launch({ headless: true, args });
  }
  return env.lib.launch({ headless: true, args });
}

async function ensureBrowser() {
  if (browserEnv) return browserEnv;

  const candidates = [];
  for (const name of ['puppeteer', 'playwright']) {
    try {
      candidates.push({ type: name, lib: require(name) });
    } catch (_) {}
  }

  if (!candidates.length) {
    throw softError(
      '❌ Ekspor otomatis belum bisa: puppeteer tidak terpasang',
      'puppeteer/playwright tidak terpasang'
    );
  }

  let lastReason = '';
  for (const candidate of candidates) {
    try {
      const probe = await launchBrowser(candidate);
      try {
        await probe.close();
      } catch (_) {}
      browserEnv = { type: candidate.type, lib: candidate.lib };
      return browserEnv;
    } catch (err) {
      lastReason = String((err && err.message) || 'chromium gagal diluncurkan');
    }
  }

  const reason = lastReason || 'chromium gagal diluncurkan';
  throw softError(
    `❌ Ekspor otomatis belum bisa: ${escapeHtml(truncateText(reason, 200))}`,
    reason
  );
}

function cleanupSession(chatId) {
  const session = sessions[chatId];
  if (!session) return;
  if (session.timer) {
    try {
      clearTimeout(session.timer);
    } catch (_) {}
  }
  try {
    if (session.dir) fs.rmSync(session.dir, { recursive: true, force: true });
  } catch (_) {}
  delete sessions[chatId];
}

async function answerCallback(ctx, cb) {
  const id = cb && (cb.id || cb.callbackQueryId);
  if (!id) return;
  const tg = ctx && ctx.tgBot;
  if (!tg) return;
  try {
    if (typeof tg.answerCallbackQuery === 'function') await tg.answerCallbackQuery(id, { text: '' });
    else if (typeof tg.answerCbQuery === 'function') await tg.answerCbQuery(id, { text: '' });
  } catch (_) {}
}

async function fetchTemplateInfo(id) {
  try {
    const res = await axios.get(`${SITE}/t/${id}`, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      timeout: TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
    return parseDetail(String(res.data || ''));
  } catch (_) {
    return { title: '', slots: '' };
  }
}

async function startPresetSession(msg, id, jumlahFoto, ctx) {
  const chatId = getChatId(msg);
  if (chatId == null) return;

  try {
    await ensureBrowser();
  } catch (err) {
    const text =
      err && err.userMessage
        ? err.userMessage
        : `❌ Ekspor otomatis belum bisa: ${escapeHtml(truncateText(String((err && err.message) || 'kesalahan tidak diketahui'), 200))}`;
    try {
      await sendText(ctx, msg, text);
    } catch (_) {}
    return;
  }

  cleanupSession(chatId);
  lastPreset[chatId] = id;

  const total = Math.min(Math.max(jumlahFoto, 0), MAX_PHOTOS);
  const info = await fetchTemplateInfo(id);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tvexp_'));
  const session = {
    id,
    total,
    photos: [],
    dir,
    title: info.title || '',
    stage: total > 0 ? 'photos' : 'count',
    started: Date.now(),
    timer: null,
    _lastMsgId: null,
  };
  sessions[chatId] = session;

  session.timer = setTimeout(async () => {
    if (sessions[chatId] !== session) return;
    cleanupSession(chatId);
    try {
      await sendText(ctx, msg, '⏱️ Sesi foto dibatalkan (lewat 5 menit). Kirim <code>/templateviral ' + escapeHtml(id) + '</code> untuk mulai ulang.');
    } catch (_) {}
  }, SESSION_MS);
  if (session.timer.unref) session.timer.unref();

  if (total > 0) {
    try {
      await sendText(ctx, msg, `Kirim ${total} foto. Kurang ${total} lagi.`);
    } catch (_) {}
  } else {
    try {
      await sendText(
        ctx,
        msg,
        'Jumlah slot template tidak diketahui. Kirim jumlah foto yang mau dipakai (angka), misal: 4'
      );
    } catch (_) {}
  }
}

function extractPhoto(msg) {
  const photo = msg && msg.photo;
  if (Array.isArray(photo) && photo.length) {
    const best = photo.reduce((a, b) => ((b.width || 0) > (a.width || 0) ? b : a));
    if (best && best.file_id) return { fileId: best.file_id, mime: 'image/jpeg' };
  }
  const doc = msg && msg.document;
  if (doc && doc.file_id && String(doc.mime_type || '').toLowerCase().startsWith('image/')) {
    return { fileId: doc.file_id, mime: doc.mime_type };
  }
  return null;
}

function extFromMime(mime) {
  const map = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  return map[String(mime || '').toLowerCase()] || 'jpg';
}

async function downloadTelegramFile(ctx, fileId) {
  const tg = ctx && ctx.tgBot;
  if (!tg) throw new Error('tgBot tidak tersedia');

  if (typeof tg.getFile === 'function') {
    try {
      const info = await tg.getFile(fileId);
      const filePath = info && (info.file_path || (info.result && info.result.file_path));
      const token =
        (tg.options && tg.options.token) ||
        tg.token ||
        process.env.BOT_TOKEN ||
        process.env.TELEGRAM_BOT_TOKEN ||
        process.env.TELEGRAM_TOKEN;
      if (filePath && token) {
        const url = `https://api.telegram.org/file/bot${token}/${filePath}`;
        const res = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 60000,
          maxContentLength: MAX_SIZE,
          maxBodyLength: MAX_SIZE,
          validateStatus: (status) => status >= 200 && status < 400,
        });
        const buf = Buffer.from(res.data);
        if (buf.length) return buf;
      }
    } catch (_) {}
  }

  if (typeof tg.downloadFile === 'function') {
    try {
      const out = await tg.downloadFile(fileId);
      if (Buffer.isBuffer(out) && out.length) return out;
      if (out && typeof out.length === 'number' && out.length) return Buffer.from(out);
    } catch (_) {}
  }

  if (tg.telegram && typeof tg.telegram.getFileLink === 'function') {
    try {
      const link = await tg.telegram.getFileLink(fileId);
      const url = typeof link === 'string' ? link : link && link.href;
      if (url) {
        const res = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 60000,
          maxContentLength: MAX_SIZE,
          maxBodyLength: MAX_SIZE,
          validateStatus: (status) => status >= 200 && status < 400,
        });
        const buf = Buffer.from(res.data);
        if (buf.length) return buf;
      }
    } catch (_) {}
  }

  throw new Error('gagal mengunduh foto dari Telegram');
}

async function handleSessionMessage(msg, ctx) {
  const chatId = getChatId(msg);
  if (chatId == null) return;
  const session = sessions[chatId];
  if (!session) return;

  const mid = msg.message_id ?? msg.messageId ?? null;
  if (mid != null) {
    if (session._lastMsgId === mid) return;
    session._lastMsgId = mid;
  }

  const text = String(msg.text || msg.caption || '').trim();
  if (/^\/batal$/i.test(text) || /^batal$/i.test(text)) {
    cleanupSession(chatId);
    try {
      await sendText(ctx, msg, BATAL_TEXT);
    } catch (_) {}
    return;
  }

  if (Date.now() - session.started > SESSION_MS) {
    cleanupSession(chatId);
    try {
      await sendText(ctx, msg, '⏱️ Sesi foto dibatalkan (lewat 5 menit).');
    } catch (_) {}
    return;
  }

  if (session.stage === 'exporting') return;

  if (session.stage === 'count') {
    if (/^\d+$/.test(text)) {
      const n = Math.min(Math.max(parseInt(text, 10), 1), MAX_PHOTOS);
      session.total = n;
      session.stage = 'photos';
      try {
        await sendText(ctx, msg, `Kirim ${n} foto. Kurang ${n} lagi.`);
      } catch (_) {}
    }
    return;
  }

  if (session.stage !== 'photos') return;

  const photo = extractPhoto(msg);
  if (!photo) return;

  let buffer;
  try {
    buffer = await downloadTelegramFile(ctx, photo.fileId);
  } catch (err) {
    try {
      await sendText(
        ctx,
        msg,
        `❌ Gagal mengunduh foto: ${escapeHtml(truncateText(String((err && err.message) || 'tidak diketahui'), 200))}`
      );
    } catch (_) {}
    return;
  }

  const index = session.photos.length + 1;
  const filePath = path.join(session.dir, `photo_${index}.${extFromMime(photo.mime)}`);
  try {
    fs.writeFileSync(filePath, buffer);
  } catch (err) {
    try {
      await sendText(
        ctx,
        msg,
        `❌ Gagal menyimpan foto: ${escapeHtml(truncateText(String((err && err.message) || 'tidak diketahui'), 200))}`
      );
    } catch (_) {}
    return;
  }
  session.photos.push(filePath);

  const left = session.total - session.photos.length;
  if (left > 0) {
    try {
      await sendText(ctx, msg, `Kurang ${left} lagi.`);
    } catch (_) {}
    return;
  }

  session.stage = 'exporting';
  if (session.timer) {
    try {
      clearTimeout(session.timer);
    } catch (_) {}
    session.timer = null;
  }

  try {
    await sendText(ctx, msg, '⏳ Lagi diedit &amp; di-ekspor di web-nya, bisa 1-3 menit, tunggu ya...');
  } catch (_) {}

  runExport(ctx, msg, session).catch((err) => {
    console.error('[templateviral] ekspor:', (err && err.message) || err);
  });
}

async function clickByText(page, patterns, deadline) {
  while (Date.now() < deadline) {
    let clicked = false;
    try {
      clicked = await page.evaluate((pats) => {
        const isCandidate = (el) => {
          const tag = (el.tagName || '').toLowerCase();
          return tag === 'button' || tag === 'a' || el.getAttribute('role') === 'button';
        };
        const all = Array.from(document.querySelectorAll('button, a, [role="button"], div, span'));
        const textOf = (el) => (el.innerText || el.textContent || '').trim().toLowerCase();
        const match = (el) => {
          const t = textOf(el);
          if (!t || t.length > 60) return false;
          return pats.some((p) => t.includes(p));
        };
        const primary = all.filter((el) => isCandidate(el) && match(el));
        const fallback = all.filter((el) => !isCandidate(el) && match(el));
        const target = primary[0] || fallback[0];
        if (!target) return false;
        target.click();
        return true;
      }, patterns);
    } catch (_) {
      clicked = false;
    }
    if (clicked) return;
    await sleep(700);
  }
  throw new Error(`tombol "${patterns[0]}" tidak ditemukan`);
}

async function clickEnabledByText(page, patterns, deadline) {
  while (Date.now() < deadline) {
    let clicked = false;
    try {
      clicked = await page.evaluate((pats) => {
        const els = Array.from(document.querySelectorAll('button, a, [role="button"]'));
        for (const el of els) {
          const t = (el.innerText || el.textContent || '').trim().toLowerCase();
          if (!t || t.length > 60) continue;
          if (!pats.some((p) => t.includes(p))) continue;
          if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
          el.click();
          return true;
        }
        return false;
      }, patterns);
    } catch (_) {
      clicked = false;
    }
    if (clicked) return;
    await sleep(800);
  }
  throw new Error(`tombol "${patterns[0]}" tidak ditemukan atau selalu nonaktif`);
}

async function waitEditorReady(page, deadline) {
  while (Date.now() < deadline) {
    let state = null;
    try {
      state = await page.evaluate(() => {
        const text = ((document.body && document.body.innerText) || '').toLowerCase();
        const busy = /downloading|memuat|loading|mengunduh|please wait|harap tunggu/.test(text);
        const hasExport = /\bexport\b|ekspor/.test(text);
        const hasInput = !!document.querySelector('input[type="file"]');
        const slots = document.querySelectorAll(
          '[data-slot], [data-slot-index], [class*="slot" i], [id*="slot" i]'
        ).length;
        const hasEditor = !!document.querySelector('canvas, video');
        return { busy, hasExport, hasInput, slots, hasEditor };
      });
    } catch (_) {
      state = null;
    }
    if (state && !state.busy && (state.hasExport || state.hasInput || state.slots > 0 || state.hasEditor)) {
      return;
    }
    await sleep(1000);
  }
  throw new Error('editor tidak selesai loading dalam 3 menit (Downloading aset belum selesai)');
}

function waitForFileChooser(page, env, timeout) {
  if (env.type === 'playwright') {
    return page
      .waitForEvent('filechooser', { timeout })
      .then((chooser) => chooser)
      .catch(() => null);
  }
  if (typeof page.waitForFileChooser === 'function') {
    return page
      .waitForFileChooser({ timeout })
      .then((chooser) => chooser)
      .catch(() => null);
  }
  return Promise.resolve(null);
}

async function acceptFileChooser(chooser, filePath) {
  if (typeof chooser.setFiles === 'function') await chooser.setFiles([filePath]);
  else if (typeof chooser.accept === 'function') await chooser.accept([filePath]);
  else throw new Error('file chooser tidak didukung');
}

async function uploadToInput(handle, filePath) {
  if (typeof handle.setInputFiles === 'function') await handle.setInputFiles(filePath);
  else if (typeof handle.uploadFile === 'function') await handle.uploadFile(filePath);
  else throw new Error('input file tidak didukung');
}

async function clickSlotAt(page, index) {
  try {
    return await page.evaluate((idx) => {
      const sel = '[data-slot], [data-slot-index], [class*="slot" i], [id*="slot" i]';
      const visible = Array.from(document.querySelectorAll(sel)).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.height > 10;
      });
      const leaves = visible.filter((el) => !visible.some((o) => o !== el && el.contains(o)));
      const list = leaves.length ? leaves : visible;
      if (!list.length) return false;
      const target = list[Math.min(idx, list.length - 1)];
      target.click();
      return true;
    }, index);
  } catch (_) {
    return false;
  }
}

async function injectFiles(page, filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    const payload = {
      name: path.basename(filePath),
      type: 'image/jpeg',
      data: buf.toString('base64'),
    };
    return await page.evaluate(async (file) => {
      const input = document.querySelector('input[type="file"]');
      if (!input) return false;
      const bin = atob(file.data);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const dt = new DataTransfer();
      dt.items.add(new File([arr], file.name, { type: file.type }));
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, payload);
  } catch (_) {
    return false;
  }
}

async function fillSlots(page, env, photos, deadline) {
  for (let i = 0; i < photos.length; i++) {
    if (Date.now() >= deadline) throw new Error('waktu mengisi slot foto habis (batas 3 menit)');
    const filePath = photos[i];
    let handled = false;

    let inputs = [];
    try {
      inputs = await page.$$('input[type="file"]');
    } catch (_) {
      inputs = [];
    }

    if (inputs.length > 1) {
      const idx = Math.min(i, inputs.length - 1);
      try {
        await uploadToInput(inputs[idx], filePath);
        handled = true;
      } catch (_) {
        handled = false;
      }
    }

    if (!handled) {
      const chooserPromise = waitForFileChooser(page, env, 2500);
      await clickSlotAt(page, i);
      const chooser = await chooserPromise;
      if (chooser) {
        try {
          await acceptFileChooser(chooser, filePath);
          handled = true;
        } catch (_) {
          handled = false;
        }
      }
    }

    if (!handled && inputs.length === 1) {
      try {
        await uploadToInput(inputs[0], filePath);
        handled = true;
      } catch (_) {
        handled = false;
      }
    }

    if (!handled) {
      handled = await injectFiles(page, filePath);
    }

    if (!handled) throw new Error(`gagal mengisi foto ke slot ${i + 1}`);
    await sleep(700);
  }
  await sleep(1000);
}

async function pollDownloadDir(dir, deadline) {
  const sizes = new Map();
  const stable = new Map();
  while (Date.now() < deadline) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (_) {
      names = [];
    }
    const finals = names.filter((n) => !/\.(crdownload|tmp|part|download)$/i.test(n));
    for (const name of finals) {
      const p = path.join(dir, name);
      let st;
      try {
        st = fs.statSync(p);
      } catch (_) {
        continue;
      }
      if (!st.isFile() || st.size <= 0) continue;
      const prev = sizes.get(name);
      if (prev === st.size) {
        const count = (stable.get(name) || 0) + 1;
        stable.set(name, count);
        if (count >= 2) {
          if (/\.(mp4|webm|mov|mkv)$/i.test(name)) return p;
          if (finals.length === 1 && st.size > 100000) return p;
        }
      } else {
        sizes.set(name, st.size);
        stable.set(name, 0);
      }
    }
    await sleep(1000);
  }
  return null;
}

async function fetchResultFromPage(page, downloadDir) {
  let b64 = '';
  try {
    b64 = await page.evaluate(async () => {
      const cands = [];
      document.querySelectorAll('a').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const dl = (a.getAttribute('download') || '').toLowerCase();
        if (/\.mp4/i.test(href) || /\.mp4/i.test(dl) || /^blob:/.test(href)) cands.push(href);
      });
      document.querySelectorAll('video').forEach((v) => {
        const src = v.currentSrc || v.src || '';
        if (src) cands.push(src);
      });
      for (const url of cands) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          if (buf.byteLength < 1000) continue;
          const v = new Uint8Array(buf);
          const isMp4 = v.length > 12 && v[4] === 0x66 && v[5] === 0x74 && v[6] === 0x79 && v[7] === 0x70;
          const isWebm = v[0] === 0x1a && v[1] === 0x45 && v[2] === 0xdf && v[3] === 0xa3;
          if (!isMp4 && !isWebm) continue;
          let s = '';
          const chunk = 0x8000;
          for (let i = 0; i < v.length; i += chunk) {
            s += String.fromCharCode.apply(null, v.subarray(i, i + chunk));
          }
          return btoa(s);
        } catch (_) {}
      }
      return '';
    });
  } catch (_) {
    b64 = '';
  }
  if (!b64) return null;
  const out = path.join(downloadDir, 'hasil.mp4');
  try {
    fs.writeFileSync(out, Buffer.from(b64, 'base64'));
    if (fs.statSync(out).size > 0) return out;
  } catch (_) {}
  return null;
}

async function runExport(ctx, msg, session) {
  const id = session.id;
  const chatId = getChatId(msg);
  let browser = null;
  let page = null;
  let step = 'menyiapkan browser';

  try {
    const env = await ensureBrowser();

    step = 'menjalankan browser';
    browser = await launchBrowser(env);

    const downloadDir = path.join(session.dir, 'dl');
    fs.mkdirSync(downloadDir, { recursive: true });

    page = await browser.newPage();
    try {
      await page.setUserAgent(UA);
    } catch (_) {}

    if (env.type === 'playwright') {
      try {
        await page.context().setDefaultAcceptDownloads(true);
      } catch (_) {}
    } else {
      try {
        const client =
          typeof page.createCDPSession === 'function'
            ? await page.createCDPSession()
            : page._client && (typeof page._client.send === 'function' ? page._client : await page._client);
        if (client && typeof client.send === 'function') {
          await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
        }
      } catch (_) {}
    }

    const loadDeadline = Date.now() + LOAD_TIMEOUT_MS;

    step = 'membuka halaman template';
    await page.goto(`${SITE}/t/${id}`, {
      waitUntil: 'domcontentloaded',
      timeout: Math.max(10000, loadDeadline - Date.now()),
    });

    step = 'masuk ke editor';
    await clickByText(page, ['edit', 'pakai template', 'gunakan template', 'use template'], loadDeadline);

    step = 'memuat editor (proses Downloading aset)';
    await waitEditorReady(page, loadDeadline);

    step = 'mengisi slot foto';
    await fillSlots(page, env, session.photos, loadDeadline);

    const exportDeadline = Date.now() + EXPORT_TIMEOUT_MS;

    step = 'klik tombol Export';
    const downloadPromise =
      env.type === 'playwright'
        ? page.waitForEvent('download', { timeout: EXPORT_TIMEOUT_MS }).catch(() => null)
        : null;
    await clickEnabledByText(page, ['export', 'ekspor'], exportDeadline);

    step = 'menunggu file MP4 hasil ekspor';
    let mp4Path = null;

    if (downloadPromise) {
      const dl = await downloadPromise;
      if (dl) {
        try {
          const raw = typeof dl.suggestedFilename === 'function' ? dl.suggestedFilename() : 'hasil.mp4';
          const safe = String(raw).replace(/[^\w.-]+/g, '_') || 'hasil.mp4';
          const out = path.join(downloadDir, safe);
          await dl.saveAs(out);
          if (fs.existsSync(out) && fs.statSync(out).size > 0) mp4Path = out;
        } catch (_) {}
      }
    }

    if (!mp4Path) mp4Path = await pollDownloadDir(downloadDir, exportDeadline);
    if (!mp4Path) mp4Path = await fetchResultFromPage(page, downloadDir);
    if (!mp4Path) throw new Error('file MP4 hasil ekspor tidak ditemukan di browser');

    step = 'mengirim hasil MP4';
    const buffer = fs.readFileSync(mp4Path);
    if (!buffer.length) throw new Error('file MP4 hasil ekspor kosong');
    const caption = `${session.title ? escapeHtml(session.title) : 'Hasil template'}\nDibuat pakai /templateviral ${id}`;
    await sendMedia(ctx, msg, 'video', buffer, `templateviral_${id}_hasil.mp4`, caption);
  } catch (err) {
    const reason = String((err && (err.userMessage || err.message)) || 'kesalahan tidak diketahui');
    const text = `❌ Ekspor otomatis gagal di langkah: ${step}.\n<code>${escapeHtml(truncateText(reason, 300))}</code>`;

    let shot = null;
    try {
      if (page) shot = await page.screenshot({ type: 'png' });
    } catch (_) {}

    let sent = false;
    if (shot && Buffer.isBuffer(shot) && shot.length) {
      try {
        await sendMedia(ctx, msg, 'photo', shot, 'templateviral_error.png', text);
        sent = true;
      } catch (_) {}
    }
    if (!sent) {
      try {
        await sendText(ctx, msg, text);
      } catch (_) {}
    }
  } finally {
    try {
      if (browser) await browser.close();
    } catch (_) {}
    if (chatId != null) cleanupSession(chatId);
  }
}

async function handleAnyCallback(payload, ctx) {
  const cb = payload && payload.callback_query ? payload.callback_query : payload;
  if (!cb) return false;
  const data = String(cb.data || cb.callback_data || '');
  const match = data.match(/^tv_use_(\d+)_(\d+)$/);
  if (!match) return false;

  await answerCallback(ctx, cb);
  const target = cb.message || cb.message?.reply_to_message || null;
  if (!target) return true;
  await startPresetSession(target, match[1], parseInt(match[2], 10) || 0, ctx);
  return true;
}

function init(ctx) {
  if (!ctx) return;
  try {
    if (ctx.__templateviralInit) return;
    ctx.__templateviralInit = true;
  } catch (_) {}

  if (typeof ctx.onMessage === 'function') {
    ctx.onMessage((msg) => {
      try {
        return handleSessionMessage(msg, ctx);
      } catch (err) {
        console.error('[templateviral] sesi:', (err && err.message) || err);
      }
    });
  }

  const onCallback = (payload) => {
    try {
      return handleAnyCallback(payload, ctx);
    } catch (err) {
      console.error('[templateviral] callback:', (err && err.message) || err);
    }
  };

  if (typeof ctx.onCallbackQuery === 'function') ctx.onCallbackQuery(onCallback);
  else if (typeof ctx.onCallback === 'function') ctx.onCallback(onCallback);
  else if (typeof ctx.on === 'function') ctx.on('callback_query', onCallback);
  else bindBotCallback(ctx);
}

// ctx plugin bot ini tidak punya onCallbackQuery/on, jadi tombol harus didengarkan langsung dari tgBot.
// Listener lama (sebelum reload plugin) dilepas dulu supaya tombol tidak diproses dua kali.
const CALLBACK_KEY = '__templateviralCallbackListener';
function bindBotCallback(ctx) {
  const bot = ctx && (ctx.tgBot || ctx.bot);
  if (!bot || typeof bot.on !== 'function') {
    console.error('[templateviral] tgBot tidak tersedia, tombol Pakai Preset tidak akan berfungsi.');
    return;
  }
  const old = global[CALLBACK_KEY];
  if (old && old.bot && typeof old.bot.removeListener === 'function') {
    try { old.bot.removeListener('callback_query', old.fn); } catch (_) {}
  }
  const fn = async (query) => {
    if (!query || !/^tv_use_\d+_\d+$/.test(String(query.data || ''))) return;
    try {
      await handleAnyCallback(query, ctx);
    } catch (err) {
      console.error('[templateviral] callback:', (err && err.message) || err);
    }
  };
  bot.on('callback_query', fn);
  global[CALLBACK_KEY] = { bot, fn };
}

async function handleTemplateviral(msg, args = [], ctx = {}) {
  const cb = msg && (msg.callback_query || msg.callbackQuery);
  if (cb) {
    try {
      await handleAnyCallback(cb, ctx);
    } catch (_) {}
    return;
  }

  const text = String((msg && (msg.text || msg.caption)) || '').trim();
  if (/^\/batal$/i.test(text) || /^batal$/i.test(text)) {
    const chatId = getChatId(msg);
    if (chatId != null && sessions[chatId]) {
      cleanupSession(chatId);
      try {
        await sendText(ctx, msg, BATAL_TEXT);
      } catch (_) {}
      return;
    }
  }

  let id = extractId(args, msg);
  const chatKey = getChatId(msg);
  if (!id && msg && msg.reply_to_message) id = extractId([], msg.reply_to_message);
  if (!id && chatKey != null && lastPreset[chatKey]) id = lastPreset[chatKey];
  if (id && chatKey != null) lastPreset[chatKey] = id;
  if (!id) {
    try {
      await sendText(ctx, msg, usageText());
    } catch (_) {}
    return;
  }

  let html = '';
  try {
    const res = await axios.get(`${SITE}/t/${id}`, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      timeout: TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 400,
      maxRedirects: 5,
    });
    html = String(res.data || '');
  } catch (_) {
    try {
      await sendText(ctx, msg, NOT_FOUND);
    } catch (_) {}
    return;
  }

  const info = parseDetail(html);
  if (!info.title && !info.description) {
    try {
      await sendText(ctx, msg, NOT_FOUND);
    } catch (_) {}
    return;
  }

  const caption = buildCaption(id, info);
  const replyMarkup = buildButtons(id, info);

  try {
    const video = await downloadBuffer(`${SITE}/api/t/${id}/preview`, 'preview video');
    await sendMedia(ctx, msg, 'video', video, `templateviral_${id}.mp4`, caption, {
      reply_markup: replyMarkup,
    });
    return;
  } catch (videoErr) {
    console.error('[templateviral] preview gagal:', (videoErr && videoErr.message) || videoErr);
  }

  try {
    const cover = await downloadBuffer(`${SITE}/api/t/${id}/cover`, 'thumbnail');
    await sendMedia(ctx, msg, 'photo', cover, `templateviral_${id}.jpg`, caption, {
      reply_markup: replyMarkup,
    });
  } catch (coverErr) {
    console.error('[templateviral] cover gagal:', (coverErr && coverErr.message) || coverErr);
    try {
      await sendText(ctx, msg, NOT_FOUND);
    } catch (_) {}
  }
}

module.exports = {
  name: 'templateviral',
  aliases: ['tv'],
  category: 'downloader',
  desc: 'Preview template templateviral.web.id + ekspor otomatis pakai foto',
  usage: '/templateviral <id atau link> — lalu tekan tombol 📸 Pakai Preset Ini',
  init,
  handler: handleTemplateviral,
};
