/**
 * =========================================
 *  CEK HASIL TKA - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : https://pengumumantka.kemendikdasmen.go.id
 * =========================================
 */ 


'use strict';

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE_URL = 'https://pengumumantka.kemendikdasmen.go.id';
const AUTH_URL = `${BASE_URL}/Auth`;
const LOGIN_URL = `${BASE_URL}/Auth/Login`;
const SOURCE = 'pengumumantka.kemendikdasmen.go.id';
const GET_TIMEOUT = 15000;
const QUERY_TIMEOUT = 20000;

const USAGE_TEXT = [
  '🎓 <b>Cek Hasil TKA</b>',
  'Format: <code>/tka Provinsi|NPSN|NISN|TanggalLahir</code>',
  'Contoh: <code>/tka Sumatera Utara|10200000|0012345678|2010-05-17</code>',
  'Tanggal lahir format YYYY-MM-DD.',
  '⚠️ Pakai di chat pribadi saja, jangan di grup, ini data pribadi.',
].join('\n');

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

function cleanMultilineText(value) {
  return decodeEntities(
    String(value == null ? '' : value)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
  )
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

function isGroupChat(msg) {
  const type = String(msg?.chat?.type || msg?.chatType || msg?.type || '').toLowerCase();
  return type === 'group' || type === 'supergroup';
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

function browserHeaders(session, extra = {}) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    'Referer': AUTH_URL,
    'Origin': BASE_URL,
    ...extra,
  };
  const cookieHeader = buildCookieHeader(session);
  if (cookieHeader) headers.Cookie = cookieHeader;
  return headers;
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

function absolutizeUrl(href) {
  const value = String(href || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `${BASE_URL}${value}`;
  return `${BASE_URL}/${value}`;
}

async function requestPage(session, url) {
  let res;
  try {
    res = await axios.get(url, {
      headers: browserHeaders(session),
      timeout: GET_TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: () => true,
      maxRedirects: 0,
    });
  } catch (err) {
    throw wrapRequestError(err, 'membuka halaman TKA');
  }

  storeCookies(session, res.headers && res.headers['set-cookie']);
  return { status: res.status, location: res.headers && res.headers.location, html: String(res.data || '') };
}

async function followGet(session, startUrl) {
  let url = startUrl;
  for (let hop = 0; hop <= 5; hop++) {
    const page = await requestPage(session, url);
    if (page.status >= 300 && page.status < 400 && page.location) {
      url = new URL(page.location, url).href;
      continue;
    }
    return { status: page.status, finalUrl: url, html: page.html };
  }
  throw userError('❌ Situs TKA memberikan terlalu banyak perpindahan halaman. Silakan coba lagi nanti.');
}

function wrapRequestError(err, action) {
  if (err && err.userMessage) return err;
  const message = String((err && err.message) || '');
  if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
    return userError('⏱️ Waktu permintaan habis saat ' + action + '. Server terlalu lama merespons, silakan coba lagi.');
  }
  if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return userError('🌐 Gagal terhubung ke situs ' + SOURCE + '. Periksa koneksi internet bot, lalu coba lagi.');
  }
  if (err && err.response) {
    return userError(`❌ Situs TKA mengembalikan HTTP ${err.response.status} saat ${action}. Silakan coba lagi nanti.`);
  }
  return new Error(`Gagal ${action}: ${message || 'kesalahan tidak diketahui'}`);
}

function extractProvinceList(html) {
  const source = String(html || '');
  const pattern = /<li\b([^>]*)>/gi;
  const provinces = [];
  let match;
  while ((match = pattern.exec(source))) {
    const attrs = match[1];
    if (!/auth-combobox-option/i.test(getAttr(attrs, 'class'))) continue;
    const value = getAttr(attrs, 'data-value').trim();
    if (value && provinces.indexOf(value) === -1) provinces.push(value);
  }
  return provinces;
}

function extractModalMessage(html) {
  const source = String(html || '');
  const index = source.search(/id\s*=\s*["']LoginFailed["']/i);
  if (index === -1) return '';
  const block = source.slice(Math.max(0, index - 600), Math.min(source.length, index + 4500));
  if (!/data-show-error\s*=\s*["']true["']/i.test(block)) return '';
  const label = block.match(
    /<label\b[^>]*style\s*=\s*["'][^"']*white-space:\s*pre-line[^"']*["'][^>]*>([\s\S]*?)<\/label>/i
  );
  if (!label) return '';
  return cleanMultilineText(label[1]);
}

function extractScheduleText(html) {
  const match = String(html || '').match(
    /<p\b[^>]*class\s*=\s*["'][^"']*auth-schedule-text[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
  );
  if (!match) return '';
  return cleanHtmlText(match[1]);
}

function extractSubtitle(html) {
  const match = String(html || '').match(
    /<p\b[^>]*class\s*=\s*["'][^"']*home-subtitle[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
  );
  if (!match) return '';
  return cleanMultilineText(match[1]);
}

function extractIdentity(html) {
  const source = String(html || '');
  const dl = source.match(
    /<dl\b[^>]*class\s*=\s*["'][^"']*home-identity-grid[^"']*["'][^>]*>([\s\S]*?)<\/dl>/i
  );
  const identity = {};
  if (!dl) return identity;
  const pair = /<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi;
  let match;
  while ((match = pair.exec(dl[1]))) {
    const key = cleanHtmlText(match[1]).replace(/[:：]\s*$/, '').toLowerCase();
    const value = cleanHtmlText(match[2]);
    if (key && value) identity[key] = value;
  }
  return identity;
}

function pickIdentityField(identity, kind) {
  const keys = Object.keys(identity);
  if (kind === 'nama') {
    const preferred = keys.find((k) => /^nama(?!.*(sekolah|nisn|npsn|tempat|tanggal))/i.test(k) && identity[k]);
    if (preferred) return identity[preferred];
    const fallback = keys.find((k) => /nama/i.test(k) && !/sekolah|nisn|npsn/i.test(k) && identity[k]);
    return fallback ? identity[fallback] : '';
  }
  if (kind === 'sekolah') {
    const hit = keys.find((k) => /sekolah/i.test(k) && identity[k]);
    return hit ? identity[hit] : '';
  }
  if (kind === 'provinsi') {
    const hit = keys.find((k) => /provinsi/i.test(k) && identity[k]);
    return hit ? identity[hit] : '';
  }
  return '';
}

function getRowCells(rowHtml) {
  const cells = [];
  const cellPattern = /<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = cellPattern.exec(rowHtml))) {
    cells.push(cleanHtmlText(match[2]));
  }
  return cells;
}

function extractSubjects(html) {
  const source = String(html || '');
  const table = source.match(
    /<table\b[^>]*class\s*=\s*["'][^"']*home-table[^"']*["'][^>]*>([\s\S]*?)<\/table>/i
  );
  const result = { rows: [], empty: '' };
  if (!table) return result;

  const body = table[1];
  const theadMatch = body.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  const tbodyMatch = body.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
  const theadHtml = theadMatch ? theadMatch[1] : '';
  let tbodyHtml = tbodyMatch ? tbodyMatch[1] : body;
  if (!tbodyMatch && theadMatch) {
    tbodyHtml = body.replace(theadMatch[0], '');
  }

  let headers = [];
  if (theadHtml) {
    const headRow = theadHtml.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
    if (headRow) headers = getRowCells(headRow[1]);
  }

  let mapelIdx = headers.findIndex((h) => /mata pelajaran|mapel|pelajaran|subjek|bidang/i.test(h));
  let nilaiIdx = headers.findIndex((h) => /nilai|predikat|capaian|skor|hasil|status|kategori/i.test(h));
  const noIdx = headers.findIndex((h) => /^(no|nomor|no\.|#)$/i.test(h.trim()));

  const rows = [];
  const trPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trPattern.exec(tbodyHtml))) {
    const cells = getRowCells(trMatch[1]);
    if (!cells.length) continue;

    let mapelAt = mapelIdx;
    let nilaiAt = nilaiIdx;

    if (mapelAt === -1 || mapelAt >= cells.length) {
      const firstIsNumber = /^\d+$/.test(cells[0].trim());
      mapelAt = firstIsNumber && cells.length > 1 ? 1 : 0;
    }
    if (nilaiAt === -1 || nilaiAt >= cells.length) {
      nilaiAt = -1;
    }

    const mapel = cells[mapelAt] || '';
    const nilaiParts = [];
    if (nilaiAt !== -1) {
      if (cells[nilaiAt]) nilaiParts.push(cells[nilaiAt]);
    } else {
      const numericNo = /^\d+$/.test(String(cells[0] || '').trim()) && mapelAt === 1;
      for (let i = 0; i < cells.length; i++) {
        if (i === noIdx) continue;
        if (noIdx === -1 && numericNo && i === 0) continue;
        if (i === mapelAt) continue;
        if (cells[i]) nilaiParts.push(cells[i]);
      }
    }

    if (!mapel && !nilaiParts.length) continue;
    if (!mapel && cells.length === 1) {
      if (!result.empty) result.empty = cells[0];
      continue;
    }
    rows.push({ mapel, nilai: nilaiParts.join(' ') });
  }

  if (!rows.length && !result.empty) {
    const emptyCell = tbodyHtml.match(/<td\b[^>]*class\s*=\s*["'][^"']*home-table-empty[^"']*["'][^>]*>([\s\S]*?)<\/td>/i);
    if (emptyCell) result.empty = cleanHtmlText(emptyCell[1]);
  }

  result.rows = rows;
  return result;
}

function extractCertUrl(html) {
  const source = String(html || '');
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorPattern.exec(source))) {
    const href = getAttr(match[1], 'href');
    if (!href) continue;
    const text = cleanHtmlText(match[2]);
    const haystack = `${href} ${text}`.toLowerCase();
    if (/sertifikat|certificate|\.pdf(\?|$)|unduh|download/i.test(haystack)) {
      const absolute = absolutizeUrl(href);
      if (/^https?:\/\//i.test(absolute)) return absolute;
    }
  }
  const pdf = source.match(/https?:\/\/[^\s"'<>\\]+\.pdf(\?[^\s"'<>\\]*)?/i);
  if (pdf) return pdf[0];
  return '';
}

function normalizeText(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const s = a;
  const t = b;
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[t.length];
}

function matchProvince(input, provinces) {
  const target = normalizeText(input);
  if (!target || !provinces.length) return { ok: false, value: '', similar: [] };

  const exact = provinces.find((p) => normalizeText(p) === target);
  if (exact) return { ok: true, value: exact, similar: [] };

  const scored = provinces.map((province) => {
    const normalized = normalizeText(province);
    let score = 1 - levenshtein(target, normalized) / Math.max(target.length, normalized.length);
    if (normalized.includes(target) || target.includes(normalized)) {
      score = Math.max(score, 0.85);
    }
    return { province, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const similar = scored.filter((item) => item.score >= 0.4).slice(0, 5).map((item) => item.province);
  if (!similar.length) return { ok: false, value: '', similar: scored.slice(0, 3).map((item) => item.province) };
  return { ok: false, value: '', similar };
}

function parseTanggalLahir(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return { ok: false, message: '❌ Tanggal lahir salah: format harus YYYY-MM-DD.' };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { ok: false, message: '❌ Tanggal lahir salah: tanggalnya tidak valid.' };
  }
  const pad = (n) => String(n).padStart(2, '0');
  return { ok: true, ddmmyyyy: `${pad(day)}${pad(month)}${year}` };
}

function extractInput(msg, args) {
  let raw = '';
  if (Array.isArray(args)) raw = args.join(' ');
  else if (typeof args === 'string') raw = args;

  if (!String(raw || '').trim()) {
    const texts = [msg?.text, msg?.caption, msg?.message?.text];
    for (const text of texts) {
      if (typeof text === 'string' && text.trim()) {
        raw = text;
        break;
      }
    }
  }

  raw = String(raw || '').trim();
  raw = raw.replace(/^\/[A-Za-z0-9_]+(\s+|$)/, '').trim();
  return raw;
}

function validateParts(parts) {
  if (parts.length !== 4) {
    return {
      ok: false,
      message:
        parts.length < 4
          ? `❌ Format kurang lengkap: butuh 4 bagian (Provinsi|NPSN|NISN|TanggalLahir), baru masuk ${parts.length}.`
          : `❌ Format terlalu banyak bagian: harus 4 (Provinsi|NPSN|NISN|TanggalLahir), masuk ${parts.length}.`,
    };
  }

  const [provinsi, npsn, nisn, tanggal] = parts;

  if (!/^\d{8}$/.test(npsn)) {
    return { ok: false, message: '❌ NPSN salah: harus terdiri dari 8 digit angka.' };
  }
  if (!/^\d{10}$/.test(nisn)) {
    return { ok: false, message: '❌ NISN salah: harus terdiri dari 10 digit angka.' };
  }

  const tanggalResult = parseTanggalLahir(tanggal);
  if (!tanggalResult.ok) return tanggalResult;

  if (!provinsi) {
    return { ok: false, message: '❌ Provinsi masih kosong.' };
  }

  return {
    ok: true,
    provinsi,
    npsn,
    nisn,
    tanggalDdmmyyyy: tanggalResult.ddmmyyyy,
  };
}

async function fetchAuthPage(session) {
  const page = await followGet(session, AUTH_URL);
  const token = findHiddenValue(page.html, '__RequestVerificationToken');
  const provinces = extractProvinceList(page.html);
  if (!token) {
    throw userError('❌ Gagal mengambil token keamanan dari situs TKA. Silakan coba lagi nanti.');
  }
  if (!provinces.length) {
    throw userError('❌ Gagal memuat daftar provinsi dari situs TKA. Silakan coba lagi nanti.');
  }
  return { token, provinces };
}

async function submitLogin(session, token, fields) {
  const body = new URLSearchParams({
    __RequestVerificationToken: token,
    provinsi: fields.provinsi,
    npsn: fields.npsn,
    nisn: fields.nisn,
    tanggalLahir: fields.tanggalDdmmyyyy,
    recaptchaToken: '',
    returnUrl: '',
  }).toString();

  let res;
  try {
    res = await axios.post(LOGIN_URL, body, {
      headers: browserHeaders(session, {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      }),
      timeout: QUERY_TIMEOUT,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: () => true,
      maxRedirects: 0,
    });
  } catch (err) {
    throw wrapRequestError(err, 'mengirim data cek hasil TKA');
  }

  storeCookies(session, res.headers && res.headers['set-cookie']);

  if (res.status >= 300 && res.status < 400 && res.headers.location) {
    const nextUrl = new URL(res.headers.location, LOGIN_URL).href;
    return followGet(session, nextUrl);
  }

  return { status: res.status, finalUrl: LOGIN_URL, html: String(res.data || '') };
}

function buildResultText(data) {
  const lines = ['🎓 <b>HASIL TKA</b>'];
  if (data.nama) lines.push(`👤 Nama: ${escapeHtml(data.nama)}`);
  if (data.sekolah) lines.push(`🏫 Sekolah: ${escapeHtml(data.sekolah)}`);
  if (data.provinsi) lines.push(`📍 Provinsi: ${escapeHtml(data.provinsi)}`);

  if (data.rows.length) {
    lines.push('━━━━━━━━━━━━━━');
    for (const row of data.rows) {
      lines.push(row.nilai ? `📚 ${escapeHtml(row.mapel)}: ${escapeHtml(row.nilai)}` : `📚 ${escapeHtml(row.mapel)}`);
    }
    lines.push('━━━━━━━━━━━━━━');
  } else if (data.empty) {
    lines.push('━━━━━━━━━━━━━━');
    lines.push(escapeHtml(data.empty));
    lines.push('━━━━━━━━━━━━━━');
  }

  lines.push(`Sumber: ${SOURCE}`);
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
  return `❌ Terjadi kesalahan saat mengecek hasil TKA.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function handleTka(msg, args = [], ctx = {}) {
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
    if (isGroupChat(msg)) {
      await sendText(ctx, msg, '⚠️ Fitur ini hanya untuk chat pribadi, karena menyangkut data pribadi siswa.');
      return;
    }

    const raw = extractInput(msg, args);
    if (!raw) {
      await sendText(ctx, msg, USAGE_TEXT);
      return;
    }

    const parts = raw.split('|').map((part) => part.trim());
    const validated = validateParts(parts);
    if (!validated.ok) {
      await sendText(ctx, msg, validated.message);
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : '⏳ <b>Memeriksa hasil TKA...</b>\nMohon tunggu, sedang menghubungi situs pengumuman.';
    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {
      loadingSent = null;
    }

    const session = createSession();
    const auth = await fetchAuthPage(session);

    const provinceMatch = matchProvince(validated.provinsi, auth.provinces);
    if (!provinceMatch.ok) {
      await deleteLoading();
      const list = provinceMatch.similar.map((name) => `• ${escapeHtml(name)}`).join('\n');
      await sendText(
        ctx,
        msg,
        `❌ Provinsi <b>${escapeHtml(truncateText(validated.provinsi, 60))}</b> tidak ditemukan di daftar situs.` +
          (list ? `\n\nProvinsi yang mirip:\n${list}` : '')
      );
      return;
    }

    const page = await submitLogin(session, auth.token, {
      provinsi: provinceMatch.value,
      npsn: validated.npsn,
      nisn: validated.nisn,
      tanggalDdmmyyyy: validated.tanggalDdmmyyyy,
    });

    await deleteLoading();

    const html = page.html || '';
    const siteMessage = extractModalMessage(html);
    if (siteMessage) {
      await sendText(ctx, msg, escapeHtml(siteMessage));
      return;
    }

    const identity = extractIdentity(html);
    const subjects = extractSubjects(html);
    const hasResultPage = /home-identity-grid|home-table|home-page/i.test(html);

    if (hasResultPage && (Object.keys(identity).length || subjects.rows.length || subjects.empty)) {
      const data = {
        nama: pickIdentityField(identity, 'nama'),
        sekolah: pickIdentityField(identity, 'sekolah'),
        provinsi: pickIdentityField(identity, 'provinsi'),
        rows: subjects.rows,
        empty: subjects.empty,
      };

      if (!data.nama) {
        const userName = String(html).match(
          /<p\b[^>]*class\s*=\s*["'][^"']*home-user-name[^"']*["'][^>]*>([\s\S]*?)<\/p>/i
        );
        if (userName) data.nama = cleanHtmlText(userName[1]);
      }

      if (!data.nama && !data.sekolah && !data.provinsi && !data.rows.length && !data.empty) {
        throw userError('❌ Halaman hasil TKA tidak berisi data yang bisa ditampilkan. Silakan coba lagi nanti.');
      }

      const certUrl = extractCertUrl(html);
      const extra = {};
      if (certUrl) {
        extra.reply_markup = {
          inline_keyboard: [[{ text: '📄 Lihat Sertifikat', url: certUrl }]],
        };
      }

      await sendText(ctx, msg, buildResultText(data), extra);
      return;
    }

    if (/login-form|auth-card/i.test(html)) {
      const schedule = extractScheduleText(html);
      if (schedule) {
        await sendText(ctx, msg, escapeHtml(schedule));
        return;
      }
      throw userError('❌ Data tidak ditemukan, cek lagi NPSN, NISN, dan tanggal lahirnya.');
    }

    const subtitle = extractSubtitle(html);
    if (subtitle) {
      await sendText(ctx, msg, escapeHtml(subtitle));
      return;
    }

    throw userError('❌ Situs TKA tidak memberikan hasil. Silakan coba lagi nanti.');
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
  name: 'tka',
  aliases: ['tkahasil'],
  category: 'edukasi',
  desc: 'Cek hasil TKA (Tes Kemampuan Akademik) per siswa via pengumumantka.kemendikdasmen.go.id',
  usage: '/tka Provinsi|NPSN|NISN|TanggalLahir',
  handler: handleTka,
};
