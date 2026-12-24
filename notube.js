/**
 * =========================================
 *  DOWNLOAD MP3/MP4 YOUTUBE - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : https://notube.net
 * =========================================
 */ 

const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');
const puppeteer = require('puppeteer');

const SUMBER = 'https://notube.net/en/youtube-app-486';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_IKLAN = 5;
const BATAS_TUNGGU = 120000;

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const sesi = global.__notubeSesi || (global.__notubeSesi = new Map());
const sibuk = new Set();

function cekUrlYouTube(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const u = new URL(url.trim());
        if (!['http:', 'https:'].includes(u.protocol)) return false;
        const host = u.hostname.replace(/^www\./, '');
        return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
    } catch (e) {
        return false;
    }
}

function diNotube(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        return host === 'notube.net' || host.endsWith('.notube.net');
    } catch (e) {
        return false;
    }
}

async function ambilJudulYouTube(url) {
    try {
        const res = await axios.get('https://www.youtube.com/oembed', {
            params: { url, format: 'json' },
            headers: { 'User-Agent': UA },
            timeout: 15000,
            validateStatus: () => true
        });
        if (res.status === 200 && res.data && res.data.title) return String(res.data.title).trim();
    } catch (e) {}
    return '';
}

function bersihkanNama(judul) {
    const bersih = String(judul || '')
        .replace(/[\/\\:*?"<>|\x00-\x1f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100);
    return bersih || 'YouTube';
}

async function isiUrl(page, url) {
    return await page.evaluate((nilai) => {
        const kolom = document.getElementById('keyword') || document.querySelector('input[type="search"]');
        if (!kolom) return false;
        if (kolom.value === nilai) return true;
        kolom.value = nilai;
        kolom.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }, url);
}

async function pilihFormat(page, format) {
    await page.evaluate(() => {
        const panel = document.getElementById('fmtPanel');
        if (panel && panel.style.display === 'block') return true;
        const pemilih = document.getElementById('fmtBtn') || document.querySelector('.fmt-btn');
        if (!pemilih) return false;
        pemilih.click();
        return true;
    });

    return await page.evaluate((target) => {
        const opsi = document.querySelectorAll('.fmt-opt');
        for (const el of opsi) {
            if (el.textContent.trim() === target) {
                el.click();
                const pilih = document.getElementById('myDropdown');
                if (pilih && pilih.options[pilih.selectedIndex]) {
                    return pilih.options[pilih.selectedIndex].text.trim() === target;
                }
                return true;
            }
        }
        const pilih = document.getElementById('myDropdown') || document.querySelector('select');
        if (pilih) {
            for (const o of pilih.options) {
                if (o.text.trim() === target) {
                    pilih.value = o.value;
                    if (window.jQuery) window.jQuery(pilih).trigger('change');
                    else pilih.dispatchEvent(new Event('change', { bubbles: true }));
                    return pilih.value === o.value;
                }
            }
        }
        return false;
    }, format);
}

async function klikOk(page) {
    for (let i = 0; i < 20; i++) {
        if (!diNotube(page.url())) return false;
        const siap = await page.evaluate(() => {
            const btn = document.getElementById('submit-button');
            return !!btn && !btn.disabled && !btn.hasAttribute('disabled');
        }).catch(() => false);
        if (siap) break;
        await tidur(1000);
    }
    return await page.evaluate(() => {
        const btn = document.getElementById('submit-button') ||
            document.querySelector('input[type="submit"][value="OK"]') ||
            document.querySelector('button[type="submit"]');
        if (!btn) return false;
        btn.disabled = false;
        btn.removeAttribute('disabled');
        btn.click();
        return true;
    });
}

async function klikDownload(page) {
    return await page.evaluate(() => {
        const btn = document.getElementById('downloadButton') ||
            document.querySelector('a[download][href*="download.php"]') ||
            document.querySelector('#blocLinkDownload a[download]');
        if (!btn) return false;
        btn.click();
        return true;
    });
}

async function jalaninLangkah(page, langkah, aksi) {
    for (let coba = 1; coba <= MAX_IKLAN; coba++) {
        const berhasil = await aksi();
        await tidur(3000);
        if (diNotube(page.url())) {
            if (!berhasil) throw new Error(`Gagal ${langkah}`);
            return;
        }
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await page.bringToFront().catch(() => {});
        await tidur(1000);
        if (coba >= MAX_IKLAN) {
            throw new Error(`Gagal ${langkah}, kelempar iklan terus`);
        }
    }
}

async function tungguHasil(page) {
    const mulai = Date.now();
    while (Date.now() - mulai < BATAS_TUNGGU) {
        if (!diNotube(page.url())) return { status: 'iklan' };
        const info = await page.evaluate(() => {
            const btn = document.getElementById('downloadButton') ||
                document.querySelector('a[download][href*="download.php"]');
            const judul = document.querySelector('#blocLinkDownload h2');
            return {
                siap: !!btn,
                judul: judul ? judul.textContent.trim() : ''
            };
        }).catch(() => ({ siap: false, judul: '' }));
        if (info.siap) return { status: 'siap', judul: info.judul };
        await tidur(1000);
    }
    return { status: 'batas' };
}

async function tungguFile(folder, ext) {
    const mulai = Date.now();
    let ukuranSebelumnya = -1;
    let stabil = 0;
    while (Date.now() - mulai < BATAS_TUNGGU) {
        const daftar = fs.readdirSync(folder).filter((f) =>
            !f.endsWith('.crdownload') &&
            !f.startsWith('.') &&
            f.toLowerCase().endsWith('.' + ext)
        );
        if (daftar.length > 0) {
            const berkas = path.join(folder, daftar[0]);
            const ukuran = fs.statSync(berkas).size;
            if (ukuran > 102400) {
                if (ukuran === ukuranSebelumnya) stabil++;
                else {
                    ukuranSebelumnya = ukuran;
                    stabil = 0;
                }
                if (stabil >= 1) return berkas;
            }
        }
        await tidur(1000);
    }
    throw new Error('File tidak selesai didownload');
}

async function jalankan(urlYoutube, format, folder) {
    let browser = null;
    let page = null;
    let judul = await ambilJudulYouTube(urlYoutube);

    try {
        browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
        });

        page = await browser.newPage();
        await page.setUserAgent(UA);
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            if (['image', 'font', 'media', 'stylesheet'].includes(req.resourceType())) req.abort();
            else req.continue();
        });

        browser.on('targetcreated', async (target) => {
            if (target.type() === 'page') {
                try {
                    const tab = await target.page();
                    if (tab && tab !== page) await tab.close().catch(() => {});
                } catch (e) {}
            }
        });

        const client = await page.createCDPSession();
        await client.send('Page.setDownloadBehavior', {
            behavior: 'allow',
            downloadPath: folder
        });

        await page.goto(SUMBER, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});

        let hasil = null;
        for (let siklus = 1; siklus <= MAX_IKLAN; siklus++) {
            await jalaninLangkah(page, 'isi URL', () => isiUrl(page, urlYoutube));
            await jalaninLangkah(page, `pilih format ${format}`, () => pilihFormat(page, format));
            await jalaninLangkah(page, 'klik OK', () => klikOk(page));

            hasil = await tungguHasil(page);
            if (hasil.status === 'siap') break;
            if (hasil.status === 'iklan') {
                await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
                await page.bringToFront().catch(() => {});
                await tidur(1000);
                if (siklus >= MAX_IKLAN) throw new Error('Gagal menunggu hasil download, kelempar iklan terus');
                continue;
            }
            throw new Error('Hasil download tidak muncul');
        }

        if (!hasil || hasil.status !== 'siap') throw new Error('Hasil download tidak muncul');
        if (hasil.judul) judul = hasil.judul;

        await jalaninLangkah(page, 'klik download', () => klikDownload(page));
        const berkas = await tungguFile(folder, format.toLowerCase());

        return { berkas, judul: judul || 'YouTube', format };
    } catch (err) {
        try {
            const isi = page ? await page.evaluate(() => document.body.innerText).catch(() => '') : '';
            fs.writeFileSync('/tmp/notube-debug.txt', isi);
        } catch (e) {}
        throw err;
    } finally {
        if (browser) await browser.close().catch(() => {});
    }
}

function kirimPesan(ctx, chatId, teks, ekstra = {}) {
    const bot = ctx && ctx.tgBot;
    const opsi = { parse_mode: 'HTML', disable_web_page_preview: true, ...ekstra };
    if (bot && typeof bot.sendMessage === 'function') return bot.sendMessage(chatId, teks, opsi);
    if (ctx && typeof ctx.sendMessage === 'function') return ctx.sendMessage(chatId, teks, opsi);
    return Promise.reject(new Error('Bot tidak tersedia'));
}

function kirimDokumen(ctx, chatId, berkas, nama, caption) {
    const bot = ctx && ctx.tgBot;
    const opsi = { filename: nama, caption, parse_mode: 'HTML' };
    if (bot && typeof bot.sendDocument === 'function') return bot.sendDocument(chatId, berkas, opsi);
    if (ctx && typeof ctx.sendDocument === 'function') return ctx.sendDocument(chatId, berkas, opsi);
    return Promise.reject(new Error('Bot tidak tersedia'));
}

async function prosesUnduhan(ctx, chatId, userId, url, format, replyTo) {
    if (sibuk.has(userId)) return kirimPesan(ctx, chatId, '⏳ Masih memproses permintaan sebelumnya.');
    sibuk.add(userId);
    sesi.delete(userId);

    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'notube-'));
    try {
        await kirimPesan(ctx, chatId, '⏳ Memproses...', replyTo ? { reply_to_message_id: replyTo } : {});
        const hasil = await jalankan(url, format, folder);
        const nama = `${bersihkanNama(hasil.judul)}.${format.toLowerCase()}`;
        const tujuan = path.join(folder, nama);
        if (hasil.berkas !== tujuan) fs.renameSync(hasil.berkas, tujuan);
        const caption = `🎵 <b>${esc(hasil.judul)}</b>\n\nFormat: ${format}\n👨‍💻 <b>Creator :</b> RafaXMods`;
        await kirimDokumen(ctx, chatId, tujuan, nama, caption);
    } catch (err) {
        await kirimPesan(ctx, chatId, `❌ Gagal: ${esc(String(err.message || err).slice(0, 220))}`).catch(() => {});
    } finally {
        try {
            fs.rmSync(folder, { recursive: true, force: true });
        } catch (e) {
            try { fs.rmdirSync(folder, { recursive: true }); } catch (e2) {}
        }
        sibuk.delete(userId);
    }
}

async function onCallback(bot, query) {
    const data = query.data || '';
    if (data !== 'notube_mp3' && data !== 'notube_mp4') return;
    const jawab = (teks) => bot.answerCallbackQuery(query.id, teks ? { text: teks, show_alert: true } : {}).catch(() => {});
    if (!query.message || !query.message.chat) return jawab();
    const chatId = query.message.chat.id;
    const userId = query.from ? query.from.id : chatId;
    const s = sesi.get(userId);
    if (!s || s.expire < Date.now()) return jawab('Kirim ulang /notube <url youtube>');
    await jawab();
    await prosesUnduhan({ tgBot: bot }, chatId, userId, s.url, data === 'notube_mp3' ? 'MP3' : 'MP4', null);
}

async function onMessage(ctx, msg) {
    if (!msg || !msg.text || !msg.chat) return;
    const teks = msg.text.trim();
    if (teks !== 'Audio MP3' && teks !== 'Video MP4') return;
    const chatId = msg.chat.id;
    const userId = msg.from ? msg.from.id : chatId;
    const s = sesi.get(userId);
    if (!s || s.expire < Date.now()) return;
    await prosesUnduhan(ctx, chatId, userId, s.url, teks === 'Audio MP3' ? 'MP3' : 'MP4', msg.message_id);
}

function init(ctx = {}) {
    if (ctx.tgBot) {
        if (global.__notubeListener) ctx.tgBot.removeListener('callback_query', global.__notubeListener);
        global.__notubeListener = (query) => {
            if (ctx.commands && !ctx.commands.notube) return;
            onCallback(ctx.tgBot, query).catch((e) => console.log('[notube]', e.message));
        };
        ctx.tgBot.on('callback_query', global.__notubeListener);
    }
    if (typeof ctx.onMessage === 'function') {
        global.__notubeMsgListener = (msg) => {
            onMessage(ctx, msg).catch((e) => console.log('[notube]', e.message));
        };
        ctx.onMessage(global.__notubeMsgListener);
    }
}

async function handler(msg, args = [], ctx = {}) {
    if (!msg || !msg.chat) throw new Error('Parameter msg tidak valid.');
    const chatId = msg.chat.id;
    const userId = msg.from ? msg.from.id : chatId;
    const raw = Array.isArray(args) ? args.join(' ') : (args ? String(args) : '');
    const teks = raw.trim() || (msg.text || '').replace(/^\/notube(?:@\S+)?\s*/i, '').trim();
    const opts = { reply_to_message_id: msg.message_id };

    if (!teks) {
        return kirimPesan(ctx, chatId, '🎵 <b>notube</b>\n\nKirim: /notube &lt;url youtube&gt;', opts);
    }
    if (!cekUrlYouTube(teks)) {
        return kirimPesan(ctx, chatId, '❌ Itu bukan link YouTube yang valid.', opts);
    }

    sesi.set(userId, { url: teks.trim(), expire: Date.now() + 5 * 60 * 1000 });
    return kirimPesan(ctx, chatId, 'Pilih format yang diinginkan:', {
        ...opts,
        reply_markup: {
            inline_keyboard: [[
                { text: 'Audio MP3', callback_data: 'notube_mp3' },
                { text: 'Video MP4', callback_data: 'notube_mp4' }
            ]]
        }
    });
}

module.exports = {
    name: 'notube',
    category: '🎵 DOWNLOADER',
    desc: 'Download YouTube MP3/MP4 lewat notube.net',
    usage: '/notube <url youtube>',
    init,
    handler
};
