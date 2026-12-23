/**
 * =========================================
 *  KOMDIGI - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : https://www.komdigi.go.id
 * =========================================
 */ 


'use strict';

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SITE = 'https://www.komdigi.go.id';
const API_BASE = 'https://web.komdigi.go.id/api';
const TOPIC_ID = 17;
const TIMEOUT = 15000;
const PER_PAGE = 10;
const SEARCH_PER_PAGE = 50;
const BODY_MAX = 3500;
const PHOTO_MAX = 10 * 1024 * 1024;

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const states = Object.create(null);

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

function htmlToText(html) {
  const withBreaks = String(html == null ? '' : html)
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|h[1-6]|li|blockquote|tr)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(withBreaks)
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function cleanText(value) {
  return decodeEntities(String(value == null ? '' : value).replace(/\s+/g, ' ').trim());
}

function truncateText(value, max, suffix = '…') {
  const text = String(value == null ? '' : value);
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - suffix.length)).trimEnd() + suffix;
}

function formatDate(value) {
  const match = String(value == null ? '' : value).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const month = MONTHS[parseInt(match[2], 10) - 1];
  if (!month) return match[0];
  return `${parseInt(match[3], 10)} ${month} ${match[1]}`;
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

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

function browserHeaders(extra = {}) {
  return {
    'User-Agent': UA,
    'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    'Origin': SITE,
    'Referer': `${SITE}/`,
    'sec-fetch-site': 'same-site',
    'sec-fetch-mode': 'cors',
    'sec-fetch-dest': 'empty',
    ...extra,
  };
}

function wrapRequestError(err, action) {
  if (err && err.userMessage) return err;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return userError(`⏱️ Waktu permintaan habis saat ${action}. Server Komdigi terlalu lama merespons, coba lagi.`);
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return userError(`🌐 Gagal terhubung ke server Komdigi saat ${action}. Periksa koneksi internet bot, lalu coba lagi.`);
  }
  if (err && err.response) {
    return userError(`❌ Server Komdigi mengembalikan HTTP ${err.response.status} saat ${action}. Coba lagi nanti.`);
  }
  return userError(`❌ Gagal ${action}: ${escapeHtml(truncateText(message || 'kesalahan tidak diketahui', 200))}`);
}

async function apiGet(path, params = {}) {
  let res;
  try {
    res = await axios.get(`${API_BASE}${path}`, {
      params,
      headers: browserHeaders(),
      timeout: TIMEOUT,
      responseType: 'json',
      validateStatus: () => true,
      maxRedirects: 5,
    });
  } catch (err) {
    throw wrapRequestError(err, `mengambil data Komdigi (${path})`);
  }
  return { status: res.status, data: res.data };
}

async function fetchList(page) {
  let target = Math.max(1, parseInt(page, 10) || 1);
  let result = await apiGet(`/v1/contents/topic/${TOPIC_ID}`, {
    perPage: PER_PAGE,
    page: target,
  });
  if (result.status !== 200 || !result.data || !result.data.response) {
    throw userError(`❌ Daftar berita Komdigi gagal dimuat (HTTP ${result.status}). Coba lagi nanti.`);
  }

  let payload = result.data.response;
  let items = Array.isArray(payload.data) ? payload.data : [];
  let lastPage = parseInt(payload.last_page, 10) || 1;

  if (!items.length && target > lastPage) {
    target = lastPage;
    result = await apiGet(`/v1/contents/topic/${TOPIC_ID}`, {
      perPage: PER_PAGE,
      page: target,
    });
    if (result.status === 200 && result.data && result.data.response) {
      payload = result.data.response;
      items = Array.isArray(payload.data) ? payload.data : [];
      lastPage = parseInt(payload.last_page, 10) || lastPage;
    }
  }

  if (!items.length && target > 1) {
    throw userError('❌ Halaman berita tidak ditemukan di Komdigi.');
  }

  return {
    items,
    page: target,
    lastPage: Math.max(lastPage, target),
    total: parseInt(payload.total, 10) || items.length,
  };
}

async function fetchKeywordList(keyword) {
  const needle = String(keyword).toLowerCase();
  const result = await apiGet(`/v1/contents/topic/${TOPIC_ID}`, {
    perPage: SEARCH_PER_PAGE,
    page: 1,
  });
  if (result.status !== 200 || !result.data || !result.data.response) {
    throw userError(`❌ Daftar berita Komdigi gagal dimuat (HTTP ${result.status}). Coba lagi nanti.`);
  }
  const all = Array.isArray(result.data.response.data) ? result.data.response.data : [];
  return all.filter((item) => String(item && item.title ? item.title : '').toLowerCase().includes(needle));
}

async function fetchDetail(parsed) {
  const tries = [`/v1/content/detail/${encodeURIComponent(parsed.slug)}`];
  if (parsed.kategori) {
    tries.push(
      `/v1/content/detail/${encodeURIComponent(parsed.kategori)}/${encodeURIComponent(parsed.slug)}`
    );
  }

  let lastStatus = 0;
  for (const path of tries) {
    const result = await apiGet(path);
    lastStatus = result.status;
    if (result.status === 200 && result.data && result.data.data) {
      return result.data.data;
    }
  }

  if (lastStatus === 404) {
    throw userError('❌ Berita tidak ditemukan di Komdigi. Link mungkin sudah tidak berlaku.');
  }
  throw userError(`❌ Detail berita Komdigi gagal dimuat (HTTP ${lastStatus}). Coba lagi nanti.`);
}

function parseArticleUrl(raw) {
  const match = String(raw || '').match(/\/berita\/([^/?#]+)\/detail\/([^/?#]+)/i);
  if (!match) return null;
  return {
    kategori: decodeURIComponent(match[1]),
    slug: decodeURIComponent(match[2]),
  };
}

async function resolveArticleUrl(raw) {
  const direct = parseArticleUrl(raw);
  if (direct) return direct;

  let finalUrl = '';
  try {
    const res = await axios.get(raw, {
      headers: browserHeaders({ Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }),
      timeout: TIMEOUT,
      responseType: 'text',
      validateStatus: () => true,
      maxRedirects: 5,
    });
    finalUrl =
      (res.request && res.request.res && res.request.res.responseUrl) ||
      (res.request && res.request._currentUrl) ||
      '';
  } catch (err) {
    throw wrapRequestError(err, 'membuka link berita Komdigi');
  }

  const parsed = parseArticleUrl(finalUrl);
  if (parsed) return parsed;
  throw userError(
    '❌ Link berita Komdigi tidak dikenali.\nGunakan format: <code>/komdigi https://www.komdigi.go.id/berita/&lt;kategori&gt;/detail/&lt;slug&gt;</code>'
  );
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

async function downloadBuffer(url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: TIMEOUT,
    maxContentLength: PHOTO_MAX,
    maxBodyLength: PHOTO_MAX,
    headers: browserHeaders({
      'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      'sec-fetch-dest': 'image',
      'sec-fetch-mode': 'no-cors',
    }),
    validateStatus: (status) => status >= 200 && status < 400,
    maxRedirects: 5,
  });
  return Buffer.from(res.data);
}

async function sendPhoto(ctx, msg, imageUrl, caption) {
  const { tgBot } = ctx || {};
  const chatId = getChatId(msg);
  const options = { caption, parse_mode: 'HTML' };
  const errors = [];

  if (imageUrl) {
    try {
      const buffer = await downloadBuffer(imageUrl);
      if (buffer.length) {
        const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
        for (const target of targets) {
          try {
            return await tgBot.sendPhoto(target, { source: buffer }, options);
          } catch (err) {
            errors.push(err);
          }
        }
      }
    } catch (err) {
      errors.push(err);
    }

    if (tgBot && typeof tgBot.sendPhoto === 'function') {
      const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
      for (const target of targets) {
        try {
          return await tgBot.sendPhoto(target, imageUrl, options);
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  throw errors[errors.length - 1] || new Error('gambar tidak tersedia');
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

function slicePage(items, page) {
  const start = (page - 1) * PER_PAGE;
  return items.slice(start, start + PER_PAGE);
}

function buildListText(pageItems, meta) {
  const lines = ['🏛️ <b>Komdigi — Pemerintahan Digital</b>'];
  if (meta.keyword) {
    lines.push(`🔍 Kata kunci: <b>${escapeHtml(truncateText(meta.keyword, 60))}</b>`);
  }

  if (!pageItems.length) {
    lines.push('', 'Belum ada berita di halaman ini.');
  }

  pageItems.forEach((item, index) => {
    const title = cleanText(item && item.title) || '(Tanpa judul)';
    const date = formatDate(item && item.published_at);
    lines.push('', `${index + 1}. ${escapeHtml(truncateText(title, 300))}`);
    if (date) lines.push(`   📅 ${escapeHtml(date)}`);
  });

  const totalText = meta.total ? ` • Total ${meta.total} berita` : '';
  lines.push('', `<i>Halaman ${meta.page}/${meta.lastPage}${totalText}</i>`);
  return lines.join('\n');
}

function buildListButtons(pageItems, meta) {
  const rows = [];
  for (let i = 0; i < pageItems.length; i += 5) {
    rows.push(
      pageItems.slice(i, i + 5).map((_, offset) => ({
        text: String(i + offset + 1),
        callback_data: `komdigi_view_${i + offset}`,
      }))
    );
  }
  const nav = [];
  if (meta.page > 1) nav.push({ text: '⬅️ Sebelumnya', callback_data: `komdigi_list_${meta.page - 1}` });
  if (meta.lastPage > 1) nav.push({ text: `${meta.page}/${meta.lastPage}`, callback_data: 'komdigi_noop' });
  if (meta.page < meta.lastPage) nav.push({ text: 'Berikutnya ➡️', callback_data: `komdigi_list_${meta.page + 1}` });
  if (nav.length) rows.push(nav);
  return { inline_keyboard: rows };
}

function rememberState(msg, meta, pageItems) {
  const chatId = getChatId(msg);
  if (chatId == null) return;
  states[chatId] = {
    source: meta.source,
    keyword: meta.keyword || '',
    page: meta.page,
    lastPage: meta.lastPage,
    total: meta.total || 0,
    items: meta.items || null,
    pageItems,
  };
}

async function sendList(ctx, msg, meta, pageItems) {
  rememberState(msg, meta, pageItems);
  const buttons = buildListButtons(pageItems, meta);
  const extra = buttons.inline_keyboard.length ? { reply_markup: buttons } : {};
  const text = buildListText(pageItems, meta);
  if (msg && msg.__edit && msg.message_id != null) {
    const bot = ctx && (ctx.tgBot || ctx.bot);
    const chatId = getChatId(msg);
    if (bot && typeof bot.editMessageText === 'function' && chatId != null) {
      try {
        await bot.editMessageText(text, {
          chat_id: chatId,
          message_id: msg.message_id,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          ...extra,
        });
        return;
      } catch (err) {
        if (/not modified/i.test(String((err && err.message) || ''))) return;
      }
    }
  }
  await sendText(ctx, msg, text, extra);
}

async function showApiList(ctx, msg, page = 1) {
  const list = await fetchList(page);
  await sendList(
    ctx,
    msg,
    {
      source: 'api',
      page: list.page,
      lastPage: list.lastPage,
      total: list.total,
      items: null,
    },
    list.items
  );
}

async function showKeywordList(ctx, msg, keyword) {
  const matched = await fetchKeywordList(keyword);
  if (!matched.length) {
    await sendText(ctx, msg, 'Tidak ada berita dengan kata kunci itu di daftar terbaru.');
    return;
  }
  const lastPage = Math.max(1, Math.ceil(matched.length / PER_PAGE));
  const pageItems = slicePage(matched, 1);
  await sendList(
    ctx,
    msg,
    {
      source: 'keyword',
      keyword,
      page: 1,
      lastPage,
      total: matched.length,
      items: matched,
    },
    pageItems
  );
}

async function showArticle(ctx, msg, rawUrl) {
  const parsed = await resolveArticleUrl(rawUrl);
  const detail = await fetchDetail(parsed);

  const title = cleanText(detail.title) || 'Berita Komdigi';
  const date = formatDate(detail.published_at);
  const images = Array.isArray(detail.images) ? detail.images : [];
  const imageUrl = (images[0] && (images[0].medium || images[0].original)) || '';
  const categories = Array.isArray(detail.categories) ? detail.categories : [];
  const kategori =
    (categories[0] && categories[0].slug) || parsed.kategori || 'berita';
  const slug = detail.slug || parsed.slug;
  const link = `${SITE}/berita/${encodeURIComponent(kategori)}/detail/${encodeURIComponent(slug)}`;

  const rawBody = detail.body ? htmlToText(detail.body) : cleanText(detail.excerpt);
  const body = truncateText(rawBody, BODY_MAX, '...');

  const caption = [
    `<b>${escapeHtml(truncateText(title, 600))}</b>`,
    date ? `📅 ${escapeHtml(date)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const buttons = {
    inline_keyboard: [
      [{ text: '🌐 Baca di Komdigi', url: link }],
      [{ text: '⬅️ Kembali ke daftar', callback_data: `komdigi_list_${(states[getChatId(msg)] && states[getChatId(msg)].page) || 1}` }],
    ],
  };

  let photoSent = false;
  if (imageUrl) {
    try {
      await sendPhoto(ctx, msg, imageUrl, caption);
      photoSent = true;
    } catch (err) {
      console.error('[komdigi] foto gagal:', (err && err.message) || err);
    }
  }

  const lines = [];
  if (!photoSent) {
    lines.push(`<b>${escapeHtml(truncateText(title, 600))}</b>`);
    if (date) lines.push(`📅 ${escapeHtml(date)}`);
    lines.push('');
  }
  lines.push(body ? escapeHtml(body) : '(Isi berita tidak tersedia.)');

  await sendText(ctx, msg, lines.join('\n'), { reply_markup: buttons });
}

function formatError(err) {
  if (err && err.userMessage) return err.userMessage;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return '⏱️ Waktu permintaan habis. Server Komdigi terlalu lama merespons, coba lagi.';
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return '🌐 Gagal terhubung ke server Komdigi. Periksa koneksi internet bot, lalu coba lagi.';
  }
  return `❌ Terjadi kesalahan saat memproses berita Komdigi.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function showStoredListPage(ctx, msg, chatId, page) {
  const state = chatId != null ? states[chatId] : null;

  if (state && state.source === 'keyword' && Array.isArray(state.items)) {
    const lastPage = Math.max(1, Math.ceil(state.items.length / PER_PAGE));
    const target = Math.min(Math.max(1, page), lastPage);
    await sendList(
      ctx,
      msg,
      {
        source: 'keyword',
        keyword: state.keyword,
        page: target,
        lastPage,
        total: state.items.length,
        items: state.items,
      },
      slicePage(state.items, target)
    );
    return;
  }

  await showApiList(ctx, msg, page);
}

async function handleAnyCallback(payload, ctx) {
  const cb = payload && payload.callback_query ? payload.callback_query : payload;
  if (!cb) return false;
  const data = String(cb.data || cb.callback_data || '');

  if (data === 'komdigi_noop') {
    await answerCallback(ctx, cb);
    return true;
  }
  const viewMatch = data.match(/^komdigi_view_(\d+)$/);
  const listMatch = data.match(/^komdigi_list_(\d+)$/);
  if (!viewMatch && !listMatch) return false;

  await answerCallback(ctx, cb);
  const target = cb.message || null;
  const chatId = getChatId(target) ?? getChatId(cb.message) ?? (cb.from && cb.from.id) ?? null;
  const listMsg = target || null;
  const editMsg = target ? { ...target, __edit: true } : null;

  try {
    if (viewMatch) {
      const state = chatId != null ? states[chatId] : null;
      const index = parseInt(viewMatch[1], 10);
      const item = state && Array.isArray(state.pageItems) ? state.pageItems[index] : null;
      if (!item || !item.slug) {
        await sendText(
          ctx,
          listMsg || cb,
          '❌ Daftar berita sudah kedaluwarsa. Ketik <code>/komdigi</code> untuk memuat ulang.'
        );
        return true;
      }
      const categories = Array.isArray(item.categories) ? item.categories : [];
      const kategori = (categories[0] && categories[0].slug) || 'siaran-pers';
      const link = `${SITE}/berita/${encodeURIComponent(kategori)}/detail/${encodeURIComponent(item.slug)}`;
      await showArticle(ctx, listMsg || cb, link);
      return true;
    }

    await showStoredListPage(ctx, editMsg || cb, chatId, parseInt(listMatch[1], 10));
    return true;
  } catch (err) {
    try {
      await sendText(ctx, listMsg || cb, formatError(err));
    } catch (_) {}
    return true;
  }
}

function extractQuery(args, msg) {
  const chunks = [];
  if (Array.isArray(args)) chunks.push(args.join(' '));
  else if (typeof args === 'string') chunks.push(args);

  const rawText = String((msg && (msg.text || msg.caption)) || '').trim();
  if (rawText) {
    const withoutCommand = rawText.replace(/^\/[a-zA-Z0-9_]+(@[a-zA-Z0-9_]+)?\s*/i, '');
    chunks.push(withoutCommand);
  }

  for (const chunk of chunks) {
    const text = String(chunk || '').trim();
    if (text) return text;
  }
  return '';
}

function init(ctx) {
  if (!ctx) return;
  try {
    if (ctx.__komdigiInit) return;
    ctx.__komdigiInit = true;
  } catch (_) {}

  const onCallback = (payload) => {
    try {
      return handleAnyCallback(payload, ctx);
    } catch (err) {
      console.error('[komdigi] callback:', (err && err.message) || err);
    }
  };

  if (typeof ctx.onCallbackQuery === 'function') ctx.onCallbackQuery(onCallback);
  else if (typeof ctx.onCallback === 'function') ctx.onCallback(onCallback);
  else if (typeof ctx.on === 'function') ctx.on('callback_query', onCallback);
  else bindBotCallback(ctx);
}

// ctx plugin bot ini tidak punya onCallbackQuery/on, jadi tombol harus didengarkan langsung dari tgBot.
// Listener lama (sebelum reload plugin) dilepas dulu supaya tombol tidak diproses dua kali.
const CALLBACK_KEY = '__komdigiCallbackListener';
function bindBotCallback(ctx) {
  const bot = ctx && (ctx.tgBot || ctx.bot);
  if (!bot || typeof bot.on !== 'function') {
    console.error('[komdigi] tgBot tidak tersedia, tombol tidak akan berfungsi.');
    return;
  }
  const old = global[CALLBACK_KEY];
  if (old && old.bot && typeof old.bot.removeListener === 'function') {
    try {
      old.bot.removeListener('callback_query', old.fn);
    } catch (_) {}
  }
  const fn = async (query) => {
    if (!query || !/^komdigi_/.test(String(query.data || ''))) return;
    try {
      await handleAnyCallback(query, ctx);
    } catch (err) {
      console.error('[komdigi] callback:', (err && err.message) || err);
    }
  };
  bot.on('callback_query', fn);
  global[CALLBACK_KEY] = { bot, fn };
}

async function handleKomdigi(msg, args = [], ctx = {}) {
  const cb = msg && (msg.callback_query || msg.callbackQuery);
  if (cb) {
    try {
      await handleAnyCallback(cb, ctx);
    } catch (_) {}
    return;
  }

  const query = extractQuery(args, msg);

  try {
    if (!query) {
      await showApiList(ctx, msg, 1);
      return;
    }
    if (/^https?:\/\//i.test(query)) {
      await showArticle(ctx, msg, query);
      return;
    }
    await showKeywordList(ctx, msg, query);
  } catch (err) {
    try {
      await sendText(ctx, msg, formatError(err));
    } catch (_) {}
  }
}

module.exports = {
  name: 'komdigi',
  aliases: ['kd', 'pemerintahandigital'],
  category: 'news',
  desc: 'Berita terbaru Komdigi topik Pemerintahan Digital + baca isi beritanya',
  usage: '/komdigi — daftar berita | /komdigi <link berita> — baca berita | /komdigi <kata kunci> — cari di daftar terbaru',
  init,
  handler: handleKomdigi,
};
