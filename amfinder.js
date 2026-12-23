/**
 * =========================================
 *  AMFINDER - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : http://amfinder.web.id
 * =========================================
 */ 

'use strict';

const SITE_URL = 'https://amfinder.web.id';
const WAIT_TIMEOUT = 90000;
const LAUNCH_TIMEOUT = 30000;
const PAGE_TIMEOUT = 45000;
const MAX_BUTTONS = 10;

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

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

async function sendPhoto(ctx, msg, buffer, caption) {
  const { tgBot } = ctx || {};
  const chatId = getChatId(msg);
  const options = { caption, parse_mode: 'HTML' };
  const fileInput = { source: buffer, filename: 'amfinder_thumb.jpg' };
  const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
  const errors = [];

  if (tgBot && typeof tgBot.sendPhoto === 'function') {
    for (const target of targets) {
      for (const payload of [fileInput, buffer]) {
        try {
          return await tgBot.sendPhoto(target, payload, options);
        } catch (err) {
          errors.push(err);
        }
      }
    }
  }

  throw errors[errors.length - 1] || new Error('Fungsi pengiriman foto tidak tersedia');
}

async function fetchBuffer(url) {
  const { default: axios } = await import('axios');
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 15000,
    maxContentLength: 10 * 1024 * 1024,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    validateStatus: (status) => status >= 200 && status < 400,
    maxRedirects: 5,
  });
  return Buffer.from(res.data);
}

async function loadBrowser() {
  const errors = [];
  let puppeteer = null;
  let playwright = null;

  try {
    puppeteer = require('puppeteer');
  } catch (err) {
    errors.push(`puppeteer: ${err.message}`);
  }

  if (!puppeteer) {
    try {
      playwright = require('playwright');
    } catch (err) {
      errors.push(`playwright: ${err.message}`);
    }
  }

  if (puppeteer) {
    try {
      const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      return { engine: 'puppeteer', browser, opener: async () => browser.newPage() };
    } catch (err) {
      errors.push(`puppeteer launch: ${err.message}`);
    }
  }

  if (playwright) {
    for (const type of ['chromium']) {
      try {
        const browser = await playwright[type].launch({ headless: true });
        return { engine: 'playwright', browser, opener: async () => browser.newPage() };
      } catch (err) {
        errors.push(`playwright ${type} launch: ${err.message}`);
      }
    }
  }

  throw new Error(
    'Browser automation tidak tersedia di bot ini. Butuh puppeteer atau playwright dengan chromium yang bisa dijalankan. Detail: ' +
      errors.join(' | ')
  );
}

function extractUrl(msg, args = []) {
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

function isVideoUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com') ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be'
    );
  } catch (_) {
    return false;
  }
}

function classifyLinks(hrefs) {
  const presets = [];
  const xmls = [];
  const sounds = [];
  const seen = new Set();

  for (const raw of hrefs) {
    if (!raw || seen.has(raw)) continue;
    const lower = raw.toLowerCase();

    if (lower.includes('alightcreative.com') || lower.includes('alight.link')) {
      seen.add(raw);
      presets.push(raw);
      continue;
    }
    if (/\.xml(\?|#|$)/i.test(raw)) {
      seen.add(raw);
      xmls.push(raw);
      continue;
    }
    if (/\.mp3(\?|#|$)/i.test(raw)) {
      seen.add(raw);
      sounds.push({ type: 'mp3', url: raw });
      continue;
    }
    if (/\.mp4(\?|#|$)/i.test(raw)) {
      seen.add(raw);
      sounds.push({ type: 'mp4', url: raw });
    }
  }

  return { presets, xmls, sounds };
}

function parseMeta(text) {
  const meta = {};

  const userMatch = text.match(/@([A-Za-z0-9._]{2,40})/);
  if (userMatch) meta.user = '@' + userMatch[1];

  const grab = (label) => {
    const re = new RegExp(label + '\\s*[:：]?\\s*([\\d.,]+[KkMmBb]?)', 'i');
    const m = text.match(re);
    return m ? m[1] : null;
  };
  meta.comments = grab('Komentar');
  meta.views = grab('Ditonton');
  meta.likes = grab('Suka');

  const sizeMatch = text.match(/\b\d+(?:[.,]\d+)?\s*(?:MB|KB|GB|mb|kb|gb)\b/);
  if (sizeMatch) meta.size = sizeMatch[0].replace(/\s+/g, '');

  return meta;
}

function buildResultText(meta, result) {
  const lines = ['🔎 <b>HASIL AM FINDER</b>'];

  const info = [];
  if (meta.user) info.push(`👤 ${escapeHtml(meta.user)}`);
  if (meta.comments) info.push(`💬 Komentar: ${escapeHtml(meta.comments)}`);
  if (meta.views) info.push(`👁️ Ditonton: ${escapeHtml(meta.views)}`);
  if (meta.likes) info.push(`❤️ Suka: ${escapeHtml(meta.likes)}`);
  if (meta.size) info.push(`📦 Ukuran: ${escapeHtml(meta.size)}`);
  if (info.length) lines.push(info.join('\n'));

  lines.push('');
  lines.push(`🎬 <b>Link preset (${result.presets.length})</b>`);
  result.presets.forEach((url, i) => {
    lines.push(`${i + 1}. 🔗 ${escapeHtml(url)}`);
  });

  if (result.xmls.length) {
    lines.push('');
    lines.push(`📄 <b>XML (${result.xmls.length})</b>`);
    result.xmls.forEach((url, i) => {
      lines.push(`${i + 1}. ${escapeHtml(url)}`);
    });
  }

  if (result.sounds.length) {
    lines.push('');
    lines.push(`🎵 <b>Sound (${result.sounds.length})</b>`);
    result.sounds.forEach((item, i) => {
      lines.push(`${i + 1}. ${item.type.toUpperCase()} ${escapeHtml(item.url)}`);
    });
  }

  lines.push('');
  lines.push('Sumber: amfinder.web.id');
  return lines.join('\n');
}

function buildKeyboard(result) {
  const rows = [];
  result.presets.slice(0, MAX_BUTTONS).forEach((url, i) => {
    rows.push([{ text: `🎬 Buka Preset ${i + 1}`, url }]);
  });

  let used = result.presets.slice(0, MAX_BUTTONS).length;
  const mp3 = result.sounds.find((s) => s.type === 'mp3');
  const mp4 = result.sounds.find((s) => s.type === 'mp4');

  if (used < MAX_BUTTONS && mp3) {
    rows.push([{ text: '🎵 MP3', url: mp3.url }]);
    used += 1;
  }
  if (used < MAX_BUTTONS && mp4) {
    rows.push([{ text: '🎬 MP4', url: mp4.url }]);
    used += 1;
  }

  return rows.length ? { inline_keyboard: rows } : undefined;
}

function findLogoImg(src) {
  const lower = String(src || '').toLowerCase();
  return (
    lower.includes('logo') ||
    lower.includes('favicon') ||
    lower.includes('icon') ||
    lower.includes('avatar') ||
    lower.includes('brand')
  );
}

async function collectPage(page) {
  return page.evaluate(() => {
    const text = (document.body && document.body.innerText) || '';
    const hrefs = Array.from(document.querySelectorAll('a[href]'))
      .map((a) => a.href)
      .filter((h) => typeof h === 'string' && /^https?:\/\//i.test(h));
    const imgs = Array.from(document.querySelectorAll('img[src]'))
      .map((img) => img.src)
      .filter((s) => typeof s === 'string' && /^https?:\/\//i.test(s));
    return { text, hrefs, imgs };
  });
}

async function closePopup(page) {
  try {
    return await page.evaluate(() => {
      const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();

      const els = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"], span, div'));
      const maybeLater = els.find((el) => {
        const t = norm(el.textContent || el.value);
        return t === 'maybe later' || t === 'maybe later.' || (t.includes('maybe later') && t.length <= 30);
      });
      if (maybeLater) {
        maybeLater.click();
        return 'maybe-later';
      }

      const popupish = els.filter((el) => {
        const t = norm(el.textContent || el.value);
        return t.includes('enjoying am finder') || t.includes('support am finder');
      });
      const closeBtn = popupish
        .flatMap((el) => {
          const scope = el.closest('dialog, [role="dialog"], .modal, .popup, .overlay, [class*="modal"], [class*="popup"], [class*="dialog"]') || el.parentElement || document;
          return Array.from(scope.querySelectorAll('button, a, [role="button"], [aria-label*="close" i], [title*="close" i]'));
        })
        .find((el) => {
          const t = norm(el.textContent || el.value);
          const label = norm(el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title')));
          if (t.includes('support am finder')) return false;
          if (t === 'x' || t === '×' || t === 'close' || t === '✕' || t === '✖') return true;
          if (label === 'close' || label === 'tutup') return true;
          return false;
        });
      if (closeBtn) {
        closeBtn.click();
        return 'popup-x';
      }
      return null;
    });
  } catch (_) {
    return null;
  }
}

async function readState(page) {
  return page.evaluate(() => {
    const text = (document.body && document.body.innerText) || '';
    const hrefs = Array.from(document.querySelectorAll('a[href]'))
      .map((a) => a.href)
      .filter((h) => typeof h === 'string' && /^https?:\/\//i.test(h));
    const imgs = Array.from(document.querySelectorAll('img[src]'))
      .map((img) => img.src)
      .filter((s) => typeof s === 'string' && /^https?:\/\//i.test(s));

    const hasPreset = hrefs.some(
      (h) => h.toLowerCase().includes('alightcreative.com') || h.toLowerCase().includes('alight.link')
    );

    const lower = text.toLowerCase();
    const notFound =
      lower.includes('tidak ditemukan') ||
      lower.includes('tidak ada preset') ||
      lower.includes('tidak ada link preset') ||
      lower.includes('not found') ||
      lower.includes('no preset') ||
      lower.includes('tidak menemukan');

    const popupOpen = !!(
      document.querySelector('[role="dialog"], dialog, .modal.show, .modal[style*="display: block"], [class*="popup"].show') &&
      (lower.includes('enjoying am finder') || lower.includes('maybe later') || lower.includes('support am finder'))
    ) || (lower.includes('enjoying am finder') && lower.includes('maybe later'));

    const loadingEls = Array.from(
      document.querySelectorAll(
        '[class*="loading" i], [id*="loading" i], [class*="spinner" i], [class*="progress" i], [aria-busy="true"]'
      )
    ).filter((el) => {
      const s = window.getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden' && el.offsetParent !== null;
    });
    const loading = loadingEls.length > 0;

    return { text, hrefs, imgs, hasPreset, notFound, popupOpen, loading };
  });
}

async function waitForResult(page) {
  const started = Date.now();
  const deadline = started + WAIT_TIMEOUT;
  let sawLoading = false;
  let sawPopup = false;
  let last = null;

  while (Date.now() < deadline) {
    await closePopup(page);

    let state = null;
    try {
      state = await readState(page);
    } catch (_) {
      state = null;
    }
    if (state) last = state;

    if (state) {
      if (state.loading) sawLoading = true;
      if (state.popupOpen) sawPopup = true;
      if (state.popupOpen) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }

      if (state.hasPreset) return state;
      if (state.notFound) return state;

      const loadingDone = sawLoading && !state.loading;
      const popupDone = sawPopup && !state.popupOpen;
      const noIndicatorGrace = Date.now() - started > 15000 && !sawLoading && !sawPopup;
      const settled = loadingDone || popupDone || noIndicatorGrace;

      if (settled && !state.loading && !state.popupOpen) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await closePopup(page);
        try {
          const again = await readState(page);
          if (again) {
            if (again.popupOpen || again.loading) {
              last = again;
              continue;
            }
            if (again.hasPreset || again.notFound || again.hrefs.length > 0) return again;
          }
        } catch (_) {}
        if (last) return last;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  await closePopup(page);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  try {
    return await readState(page);
  } catch (err) {
    throw new Error(`Timeout 90 detik menunggu hasil halaman (${err.message})`);
  }
}

async function sendScreenshot(ctx, msg, buffer, step) {
  const caption = `❌ Gagal di langkah: ${escapeHtml(step)}`;
  try {
    await sendPhoto(ctx, msg, buffer, caption);
    return;
  } catch (_) {}
  try {
    await sendText(ctx, msg, `❌ Gagal di langkah: ${escapeHtml(step)}\nScreenshot gagal dikirim.`);
  } catch (_) {}
}

async function handleAmfinder(msg, args = [], ctx = {}) {
  const loadingText = '⏳ Lagi nyari preset-nya, tunggu ya...';
  let loadingSent = null;
  let browser = null;
  let page = null;
  let step = 'menyiapkan';

  try {
    const rawUrl = extractUrl(msg, args);
    if (!rawUrl || !isVideoUrl(rawUrl)) {
      await sendText(
        ctx,
        msg,
        '⚠️ <b>Link TikTok/YouTube belum dimasukkan.</b>\nContoh: <code>/amfinder https://vt.tiktok.com/xxxx/</code>'
      );
      return;
    }

    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {}

    step = 'memuat browser (puppeteer/playwright)';
    const session = await loadBrowser();
    browser = session.browser;

    step = 'membuka halaman amfinder.web.id';
    page = await session.opener();
    if (typeof page.setDefaultTimeout === 'function') {
      page.setDefaultTimeout(PAGE_TIMEOUT);
      if (typeof page.setDefaultNavigationTimeout === 'function') {
        page.setDefaultNavigationTimeout(PAGE_TIMEOUT);
      }
    }

    await page.goto(SITE_URL, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT });

    step = 'mengisi input url';
    if (typeof page.waitForSelector === 'function') {
      await page.waitForSelector('input[name="url"]', { timeout: 20000 });
    }
    if (typeof page.type === 'function') {
      await page.click('input[name="url"]', { clickCount: 3 }).catch(() => {});
      await page.type('input[name="url"]', rawUrl, { delay: 10 });
    } else {
      await page.fill('input[name="url"]', rawUrl);
    }

    step = 'menekan tombol cari';
    const clicked = await page.evaluate(() => {
      const input = document.querySelector('input[name="url"]');
      const form = input && input.closest ? input.closest('form') : null;
      let btn = null;
      if (form) {
        btn =
          form.querySelector('button[type="submit"]') ||
          form.querySelector('button') ||
          form.querySelector('input[type="submit"]');
      }
      if (!btn) {
        const candidates = Array.from(document.querySelectorAll('button, input[type="submit"], a.btn'));
        btn = candidates.find((el) => {
          const t = (el.textContent || el.value || '').toLowerCase();
          return t.includes('cari') || t.includes('find') || t.includes('search') || t.includes('submit');
        });
      }
      if (!btn) return false;
      btn.click();
      return true;
    });

    if (!clicked) {
      if (typeof page.click === 'function') {
        await page
          .click('form button[type="submit"], button[type="submit"], button')
          .catch(() => {});
      }
    }

    step = 'menunggu hasil pencarian (maks 90 detik)';
    await waitForResult(page);

    step = 'menutup popup dan membaca hasil';
    await closePopup(page);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await closePopup(page);

    const data = await collectPage(page);

    if (loadingSent && typeof loadingSent.delete === 'function') {
      try {
        await loadingSent.delete();
      } catch (_) {}
    }
    loadingSent = null;

    const { presets, xmls, sounds } = classifyLinks(data.hrefs);

    if (!presets.length) {
      await sendText(
        ctx,
        msg,
        '❌ Tidak ada link preset di deskripsi, bio, komentar, dan balasannya.'
      );
      return;
    }

    const meta = parseMeta(data.text);
    const result = { presets, xmls, sounds };
    const caption = buildResultText(meta, result);
    const keyboard = buildKeyboard(result);

    const thumbUrl = data.imgs.find((src) => !findLogoImg(src)) || null;
    let sent = false;

    if (thumbUrl) {
      try {
        const buffer = await fetchBuffer(thumbUrl);
        await sendPhoto(ctx, msg, buffer, caption);
        sent = true;
      } catch (_) {
        sent = false;
      }
    }

    if (!sent) {
      await sendText(ctx, msg, caption, keyboard ? { reply_markup: keyboard } : {});
    } else if (keyboard) {
      try {
        await sendText(ctx, msg, '👇 Link cepat:', { reply_markup: keyboard });
      } catch (_) {}
    }
  } catch (err) {
    const message = String((err && err.message) || err);

    if (page) {
      let shot = null;
      try {
        shot = await page.screenshot({ fullPage: false, type: 'jpeg', quality: 70 });
      } catch (_) {}
      if (shot) {
        await sendScreenshot(ctx, msg, Buffer.from(shot), step);
      } else {
        try {
          await sendText(ctx, msg, `❌ Gagal di langkah: ${escapeHtml(step)}\n<code>${escapeHtml(message.slice(0, 300))}</code>`);
        } catch (_) {}
      }
    } else {
      try {
        await sendText(ctx, msg, `❌ Gagal di langkah: ${escapeHtml(step)}\n<code>${escapeHtml(message.slice(0, 300))}</code>`);
      } catch (_) {}
    }
  } finally {
    if (loadingSent && typeof loadingSent.delete === 'function') {
      try {
        await loadingSent.delete();
      } catch (_) {}
    }
    if (page) {
      try {
        await page.close();
      } catch (_) {}
    }
    if (browser) {
      try {
        await browser.close();
      } catch (_) {}
    }
  }
}

module.exports = {
  name: 'amfinder',
  aliases: ['amf'],
  category: 'tools',
  desc: 'Cari link preset Alight Motion dari deskripsi, bio, komentar, dan balasan video TikTok/YouTube',
  usage: '/amfinder <link TikTok atau YouTube>',
  handler: handleAmfinder,
};
