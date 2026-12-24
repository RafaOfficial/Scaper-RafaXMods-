/**
 * =========================================
 *  TEMP MAIL DINO .COM - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
website : https://mail.dinonic.com
 * =========================================
 */ 

const crypto = require('crypto');
const axios = require('axios');

const BASE = 'https://mail.dinonic.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 15000;
const HEADER = {
    'User-Agent': UA,
    'x-dinonic-client': 'web',
    'Accept': 'application/json',
    'Referer': BASE + '/id',
    'Origin': BASE
};
const WORDS = ["nortwest", "ideoady", "omegalord", "dusunega", "egadyopilous", "loudofpeak", "isthatu", "adelagov", "nasagov", "edyagertas", "syloumpus", "olyviamega", "megatrust", "symphony", "andyus", "gaela", "nexorath", "dinonic", "saurus", "kucing", "senja", "kopi", "bintang", "awan", "ombak", "pelangi", "hujan", "angin", "bulan", "sungai", "gunung", "kristal", "langit", "pagi", "aurora", "zephyr", "velora", "kazuma", "ryujin", "sakura", "haruna", "mizuki", "takeshi", "yuki", "renji", "aiko", "sora", "hina", "kaiju", "ronin", "shogun", "valkyrie", "phoenix", "dragon", "tiger", "falcon", "cobra", "viper", "storm", "thunder", "blaze", "frost", "shadow", "ghost", "rogue", "hunter", "warrior", "knight", "samurai", "ninja", "pirate", "viking", "spartan", "titan", "atlas", "orion", "vega", "lyra", "nova", "comet", "meteor", "eclipse", "zenith", "onyx", "jade", "ruby", "topaz", "quartz", "cobalt", "indigo", "violet", "scarlet", "azure", "crimson", "golden", "silver", "bronze", "iron", "steel", "copper", "marble", "granite", "basalt", "obsidian", "amber", "coral", "pearl", "ivory", "ebony", "cedar", "maple", "willow", "birch", "aspen", "juniper", "magnolia", "jasmine", "lotus", "orchid", "tulip", "dahlia", "camellia", "azalea", "begonia", "freesia", "gardenia", "hibiscus", "lavender", "marigold", "petunia", "verbena", "wisteria", "zinnia"];

const sesi = global.__tempdinoSesi || (global.__tempdinoSesi = new Map());
const sibuk = new Set();
const giliran = global.__tempdinoGiliran || (global.__tempdinoGiliran = { sampai: 0 });

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

async function jeda() {
    const mulai = Math.max(Date.now(), giliran.sampai);
    giliran.sampai = mulai + 350;
    if (mulai > Date.now()) await tidur(mulai - Date.now());
}

function acakLocal() {
    const b = crypto.randomBytes(4);
    return WORDS[b.readUInt32BE(0) % WORDS.length] + (100 + b.readUInt16BE(2) % 9900);
}

function cookieHeader(s) {
    if (!s || !s.cookies || !s.cookies.size) return '';
    return [...s.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function simpanCookie(s, res) {
    const raw = res.headers && res.headers['set-cookie'];
    if (!s || !Array.isArray(raw)) return;
    for (const c of raw) {
        const pas = String(c).split(';')[0].split('=');
        const k = pas.shift();
        if (k) s.cookies.set(k.trim(), pas.join('=').trim());
    }
}

async function api(path, s) {
    await jeda();
    const headers = { ...HEADER };
    const ck = cookieHeader(s);
    if (ck) headers.Cookie = ck;
    let res;
    try {
        res = await axios.get(BASE + path, { headers, timeout: TIMEOUT, validateStatus: () => true });
    } catch (e) {
        throw new Error(`Gagal terhubung ke server (${e.code || e.message})`);
    }
    simpanCookie(s, res);
    let data;
    try {
        data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    } catch (_) {
        data = null;
    }
    if (res.status >= 400 || !data || !data.status) {
        throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    return data;
}

const waktu = (v) => {
    const d = new Date(Number(v) || 0);
    return isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB';
};

const dari = (v) => {
    if (!v) return '?';
    if (typeof v === 'string') return v.replace(/<[^>]*>/g, '').trim() || '?';
    return dari(v.name || v.address || v.value || v[0]);
};

function bersihHtml(html) {
    return String(html || '')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\s*br\s*\/?\s*>/gi, '\n')
        .replace(/<\/\s*(p|div|tr|li|h[1-6])\s*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&zwnj;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => (n < 0x110000 ? String.fromCodePoint(parseInt(n, 16)) : ' '))
        .replace(/&#(\d+);/g, (_, n) => (n < 0x110000 ? String.fromCodePoint(+n) : ' '))
        .replace(/&amp;/g, '&')
        .replace(/[\u200B-\u200D\u034F\u00AD]/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

function kodeOtp(subjek, isi) {
    const teks = `${subjek}\n${isi}`.replace(/https?:\/\/\S+/g, ' ');
    const kandidat = [...teks.matchAll(/\b\d{4,8}\b/g)].map((m) => m[0]);
    const dekat = [...teks.matchAll(/(?:otp|kode|verifikasi|verification|code|token|pin|2fa|one[- ]time)[^\n\d]{0,40}(\d{4,8})\b/gi)].map((m) => m[1]);
    return [...new Set([...dekat, ...kandidat])].slice(0, 3);
}

function linkVerifikasi(html, isi) {
    const dariHtml = [...String(html || '').matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["']/gi)].map((x) => x[1]);
    const dariTeks = isi.match(/https?:\/\/[^\s<>"']+/g) || [];
    const semua = [...new Set([...dariHtml, ...dariTeks].map((u) => u.replace(/&amp;/g, '&').replace(/[),.;]+$/, '')))];
    return semua.sort((a, b) => Number(/verify|verif|confirm|activate|otp|token|code/i.test(b)) - Number(/verify|verif|confirm|activate|otp|token|code/i.test(a))).slice(0, 3);
}

function identitas(msg, chatId) {
    const nomor = msg.from?.id || msg.from?.sender || msg.sender || msg.key?.remoteJid || chatId;
    return String(nomor || chatId);
}

function identitasChat(msg) {
    return msg.chat?.id || msg.key?.remoteJid || msg.from?.sender || msg.from?.id || msg.sender;
}

function kirim(ctx, chatId, teks, msg, ekstra = {}) {
    const bot = ctx && ctx.tgBot;
    const opsi = bot
        ? { reply_to_message_id: msg && msg.message_id, disable_web_page_preview: true, ...ekstra }
        : ekstra;
    if (bot && typeof bot.sendMessage === 'function') return bot.sendMessage(chatId, teks, opsi);
    if (ctx && typeof ctx.sendMessage === 'function') return ctx.sendMessage(chatId, teks, opsi);
    if (ctx && typeof ctx.reply === 'function') return ctx.reply(teks, opsi);
    if (msg && typeof msg.reply === 'function') return msg.reply(teks);
    return Promise.reject(new Error('Bot tidak tersedia'));
}

function pesanError(err) {
    const m = String(err.message || err);
    if (/forbidden/i.test(m)) return '❌ Server Dinonic menolak request. Coba lagi nanti atau ganti email.';
    if (/timeout|ECONN|ENOTFOUND|EAI_AGAIN|socket hang up/i.test(m)) return '❌ Tidak bisa terhubung ke server Dinonic Mail. Coba lagi sebentar.';
    if (/tidak ditemukan|kedaluwarsa/i.test(m)) return '❌ Email tidak ditemukan atau sudah kedaluwarsa. Ketik /tempdino ganti.';
    return `❌ Gagal menghubungi Dinonic Mail: ${m.slice(0, 160)}`;
}

function baruSession() {
    return { local: acakLocal(), email: '', cookies: new Map(), inbox: [], dibuat: Date.now() };
}

async function daftarEmail(s) {
    const d = await api('/api/inbox?address=' + encodeURIComponent(s.local), s);
    s.email = d.address || `${s.local}@dinonic.com`;
    s.inbox = Array.isArray(d.mails) ? d.mails : [];
    return s;
}

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kunci = (v) => crypto.createHash('sha1').update(String(v)).digest('hex').slice(0, 10);

// callback_data: td:<aksi>:<pemilik>[:<kunci email>]  (maksimal 64 byte)
const tombol = (text, aksi, id, extra) => ({ text, callback_data: `td:${aksi}:${id}${extra ? ':' + extra : ''}` });

function menuUtama(id, s) {
    return {
        teks: `📧 <b>TEMP DINO</b>\nEmail sementara kamu:\n<code>${esc(s.email)}</code>`,
        baris: [
            [{ text: '📋 Salin Email', copy_text: { text: s.email } }],
            [tombol('📥 Inbox', 'inbox', id)],
            [tombol('🔄 Ganti Email', 'ganti', id), tombol('🗑 Hapus', 'hapus', id)]
        ]
    };
}

function menuKosong(id, teks) {
    return { teks, baris: [[tombol('➕ Buat Email', 'buat', id)]] };
}

function menuInbox(id, s) {
    const tampil = s.inbox.slice(0, 10);
    const daftar = tampil.map((m, i) =>
        `${i + 1}. <b>${esc(dari(m.from).slice(0, 60))}</b>\n   📌 ${esc(String(m.subject || '(tanpa subjek)').slice(0, 100))}\n   🕒 ${esc(waktu(m.date))}`
    ).join('\n\n');
    const baris = tampil.map((m, i) =>
        [tombol(`📨 ${i + 1}. ${String(m.subject || '(tanpa subjek)').slice(0, 30)}`, 'baca', id, kunci(m.id))]);
    baris.push([tombol('🔃 Refresh', 'inbox', id), tombol('⬅️ Menu', 'menu', id)]);
    return {
        teks: tampil.length
            ? `📥 <b>INBOX</b>\n<code>${esc(s.email)}</code>\n\n${daftar}`
            : `📭 <b>INBOX KOSONG</b>\n<code>${esc(s.email)}</code>\n\nBelum ada email masuk. Tekan Refresh beberapa saat lagi.`,
        baris
    };
}

async function menuBaca(id, s, item) {
    const d = await api('/api/message?address=' + encodeURIComponent(s.local) + '&id=' + encodeURIComponent(item.id), s);
    const m = d.mail || {};
    const subjek = String(m.subject || item.subject || '(tanpa subjek)');
    const pengirim = dari(m.from || item.from);
    const isi = String(m.text || '').trim() || bersihHtml(m.html);
    const kode = kodeOtp(subjek, isi);
    const links = linkVerifikasi(m.html, isi).filter((u) => {
        try { return new URL(u).hostname.includes('.'); } catch (_) { return false; }
    });
    let teks = `📨 <b>ISI EMAIL</b>\nDari: ${esc(pengirim.slice(0, 100))}\nSubjek: ${esc(subjek.slice(0, 150))}\nWaktu: ${esc(waktu(m.date || item.date))}\n`;
    if (kode.length) teks += `\n🔢 <b>KODE OTP / VERIFIKASI:</b> ${kode.map((k) => `<code>${k}</code>`).join(' | ')}\n`;
    const potong = isi.length > 3000 ? isi.slice(0, 3000) + '\n\n...(dipotong)' : (isi || '(isi kosong)');
    teks += '\n──────────────\n' + esc(potong);
    const baris = kode.map((k) => [{ text: `📋 Salin ${k}`, copy_text: { text: k } }]);
    links.forEach((u, i) => baris.push([{ text: `🔗 Buka Link ${i + 1}`, url: u }]));
    baris.push([tombol('⬅️ Inbox', 'inbox', id), tombol('🏠 Menu', 'menu', id)]);
    return { teks, baris };
}

// Satu logika untuk perintah teks maupun tombol
async function proses(id, aksi, pilihan) {
    let s = sesi.get(id);
    if (aksi === 'ganti' || ((aksi === 'buat' || aksi === 'menu') && !s)) {
        s = baruSession();
        await daftarEmail(s);
        sesi.set(id, s);
        return menuUtama(id, s);
    }
    if (aksi === 'hapus') {
        sesi.delete(id);
        return menuKosong(id, '✅ Session email kamu sudah dihapus.');
    }
    if (!s) return menuKosong(id, '⚠️ Belum ada email aktif.');
    if (aksi === 'menu' || aksi === 'buat') return menuUtama(id, s);
    if (aksi === 'inbox') {
        await daftarEmail(s);
        return menuInbox(id, s);
    }
    if (aksi === 'baca') {
        const cocok = (m, i) => kunci(m.id) === pilihan || String(i + 1) === pilihan;
        let item = s.inbox.find(cocok);
        if (!item) {
            await daftarEmail(s);
            item = s.inbox.find(cocok);
        }
        return item ? menuBaca(id, s, item) : menuInbox(id, s);
    }
    return menuUtama(id, s);
}

const opsiPesan = (menu) => ({
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: menu.baris }
});

async function handler(msg, args = [], ctx = {}) {
    const chatId = identitasChat(msg);
    if (!msg || !chatId) return;
    const id = identitas(msg, chatId);
    if (sibuk.has(id)) return kirim(ctx, chatId, '⏳ Tunggu sebentar, permintaan sebelumnya masih diproses.', msg);
    sibuk.add(id);
    try {
        const aksi = String(args[0] || '').toLowerCase();
        const dikenal = ['inbox', 'baca', 'ganti', 'hapus'].includes(aksi);
        const menu = await proses(id, dikenal ? aksi : 'menu', String(args[1] || ''));
        return await kirim(ctx, chatId, menu.teks, msg, opsiPesan(menu));
    } catch (err) {
        return kirim(ctx, chatId, pesanError(err), msg).catch(() => {});
    } finally {
        sibuk.delete(id);
    }
}

async function saatTombol(ctx, query) {
    const [awalan, aksi, id, pilihan] = String(query.data || '').split(':');
    if (awalan !== 'td' || !query.message) return;
    const bot = ctx.tgBot;
    const jawab = (text, show_alert = false) =>
        bot.answerCallbackQuery(query.id, { text, show_alert }).catch(() => {});

    if (String(query.from.id) !== id) return jawab('❌ Tombol ini bukan untukmu. Ketik /tempdino.', true);
    if (sibuk.has(id)) return jawab('⏳ Masih diproses...');
    sibuk.add(id);
    const chat_id = query.message.chat.id;
    try {
        await jawab('⏳ Tunggu...');
        const menu = await proses(id, aksi, pilihan);
        const opsi = opsiPesan(menu);
        try {
            await bot.editMessageText(menu.teks, { chat_id, message_id: query.message.message_id, ...opsi });
        } catch (err) {
            // isi sama persis (Refresh tanpa email baru): biarkan saja
            if (!/not modified/i.test(err.message)) await bot.sendMessage(chat_id, menu.teks, opsi);
        }
    } catch (err) {
        await bot.sendMessage(chat_id, pesanError(err)).catch(() => {});
    } finally {
        sibuk.delete(id);
    }
}

// Pemuat plugin di index.js tidak meneruskan klik tombol, jadi didaftarkan di sini.
function init(ctx) {
    const bot = ctx.tgBot;
    if (bot.tempdinoListener) bot.removeListener('callback_query', bot.tempdinoListener);
    bot.tempdinoListener = (query) => {
        if (ctx.commands && !ctx.commands.tempdino) return; // plugin sudah dihapus
        saatTombol(ctx, query).catch((err) => console.error('[tempdino]', err.message));
    };
    bot.on('callback_query', bot.tempdinoListener);
}

module.exports = {
    name: 'tempdino',
    category: '🔗 TOOLS',
    desc: 'Email sementara Dinonic Mail',
    usage: '/tempdino',
    init,
    handler
};
