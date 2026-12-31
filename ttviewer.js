/**
 * =========================================
 *  STALKER TIKTOK - SCRAPER
 * =========================================
 *  Creator : RafaXMods
 *  Channel : https://whatsapp.com/channel/0029Vb987Nk3mFYCqyms1e2b
 *  Note    : Hargain scraper bang, jangan hapus credit ini!
 * website : https://ttviewer.net
 * =========================================
 */ 

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SITE = 'https://www.tiktok.com';
const TIKWM = 'https://www.tikwm.com/api/';
const TIMEOUT = 15000;
const CACHE_MS = 5 * 60 * 1000;
const RATE_MS = 5 * 1000;
const JARAK = 1000;
const MAX_FILE = 50 * 1024 * 1024;

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const gagal = (pesan) => {
    const e = new Error(pesan);
    e.ramah = true;
    return e;
};

const cache = global.__ttvCache || (global.__ttvCache = new Map());
const rate = global.__ttvRate || (global.__ttvRate = new Map());
const pace = global.__ttvPace || (global.__ttvPace = { giliran: 0 });
const sibuk = new Set();

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => Number(n || 0).toLocaleString('id-ID');
const btn = (text, data) => ({ text, callback_data: data });

function tglGabung(detik) {
    if (!detik) return '';
    const d = new Date(Number(detik) * 1000);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

function cekRate(userId) {
    const now = Date.now();
    const last = rate.get(userId) || 0;
    if (now - last < RATE_MS) {
        throw gagal(`⏳ Tunggu ${Math.ceil((RATE_MS - (now - last)) / 1000)} detik sebelum mengirim request lagi.`);
    }
    rate.set(userId, now);
}

async function httpGet(url) {
    const mulai = Math.max(Date.now(), pace.giliran);
    pace.giliran = mulai + JARAK;
    await tidur(mulai - Date.now());
    let res;
    try {
        res = await axios.get(url, {
            timeout: TIMEOUT,
            headers: { 'User-Agent': UA, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' },
            validateStatus: () => true,
            maxContentLength: 8 * 1024 * 1024,
            maxBodyLength: 8 * 1024 * 1024
        });
    } catch (e) {
        if (/timeout|ECONNABORTED|ETIMEDOUT/i.test(e.code || e.message)) {
            throw gagal('⏳ Timeout: sumber terlalu lama merespons. Coba lagi sebentar.');
        }
        throw gagal('🌐 Tidak bisa terhubung ke sumber. Coba lagi nanti.');
    }
    if (res.status === 429) throw gagal('⚠️ Sumber sedang membatasi request (rate limit). Coba lagi beberapa saat.');
    if (res.status === 403 || String(res.headers['cf-mitigated'] || '').toLowerCase() === 'challenge') {
        throw gagal('⚠️ Sumber sedang membatasi akses sementara. Coba lagi nanti.');
    }
    if (res.status >= 500) throw gagal('⚠️ Sumber sedang gangguan. Coba lagi beberapa menit lagi.');
    return res;
}

function ambilJson(res) {
    try {
        return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    } catch (_) {
        throw gagal('⚠️ Sumber mengembalikan data yang tidak bisa dibaca. Coba lagi nanti.');
    }
}

async function ambilProfil(username) {
    const ada = cache.get(username);
    if (ada && Date.now() < ada.sampai) return ada.data;

    const res = await httpGet(`${SITE}/@${encodeURIComponent(username)}`);
    if (res.status !== 200) throw gagal('⚠️ Sumber profil sedang tidak tersedia. Coba lagi nanti.');
    const html = String(res.data || '');
    const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!m) throw gagal('⚠️ Data profil tidak ditemukan dari sumber. Coba lagi nanti.');

    let ud;
    try {
        ud = (JSON.parse(m[1])['__DEFAULT_SCOPE__'] || {})['webapp.user-detail'] || {};
    } catch (_) {
        throw gagal('⚠️ Data profil tidak bisa dibaca dari sumber. Coba lagi nanti.');
    }
    const u = ud.userInfo?.user;
    if (!u || !u.uniqueId) {
        const st = String(ud.statusMsg || '').toLowerCase();
        if (/private/.test(st)) throw gagal('🔒 Akun ini private. Hanya data publik yang bisa ditampilkan.');
        throw gagal('❌ Username tidak ditemukan atau akun tidak tersedia.');
    }
    if (u.privateAccount === true) throw gagal('🔒 Akun @' + u.uniqueId + ' bersifat private. Hanya data publik yang bisa ditampilkan.');

    const s = ud.userInfo.stats || {};
    const profil = {
        id: u.id || '',
        secUid: u.secUid || '',
        uniqueId: u.uniqueId,
        nickname: u.nickname || u.uniqueId,
        signature: u.signature || '',
        avatar: u.avatarLarger || u.avatarMedium || u.avatarThumb || '',
        verified: u.verified === true,
        privateAccount: u.privateAccount === true,
        createTime: u.createTime || 0,
        heartCount: s.heartCount ?? s.heart ?? 0,
        followerCount: s.followerCount || 0,
        followingCount: s.followingCount || 0,
        videoCount: s.videoCount || 0
    };
    cache.set(username, { data: profil, sampai: Date.now() + CACHE_MS });
    return profil;
}

function layarProfil(p) {
    const baris = [
        `👤 <b>PROFIL TIKTOK</b>`,
        '',
        `<b>${esc(p.nickname)}</b>${p.verified ? ' ✅' : ''}`,
        `@${esc(p.uniqueId)}`
    ];
    if (p.signature) baris.push('', `📝 ${esc(p.signature)}`);
    baris.push(
        '',
        `❤️ LIKE: ${fmt(p.heartCount)}`,
        `👥 FOLLOWER: ${fmt(p.followerCount)}`,
        `➕ FOLLOWING: ${fmt(p.followingCount)}`,
        `🎬 Videos: ${fmt(p.videoCount)}   Likes: ${fmt(p.heartCount)}`
    );
    if (p.createTime) baris.push(`📅 Bergabung: ${tglGabung(p.createTime)}`);
    baris.push(`🆔 id: ${esc(p.id)}`, `🔑 secUid: ${esc(p.secUid)}`);
    return {
        text: baris.join('\n'),
        keys: [
            [{ text: '🔗 Buka Profil', url: `${SITE}/@${encodeURIComponent(p.uniqueId)}` }],
            [btn('❌ Tutup', 'ttv_close')]
        ]
    };
}

async function kirimProfil(tgBot, chatId, replyTo, p) {
    const layar = layarProfil(p);
    const markup = { inline_keyboard: layar.keys };
    if (p.avatar) {
        try {
            return await tgBot.sendPhoto(chatId, p.avatar, {
                caption: layar.text,
                parse_mode: 'HTML',
                disable_web_page_preview: true,
                reply_to_message_id: replyTo,
                reply_markup: markup
            });
        } catch (_) {}
    }
    const isi = (p.avatar ? `🖼️ <a href="${esc(p.avatar)}">Foto profil</a>\n\n` : '') + layar.text;
    return tgBot.sendMessage(chatId, isi, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_to_message_id: replyTo,
        reply_markup: markup
    });
}

async function ambilVideo(url) {
    const res = await httpGet(`${TIKWM}?url=${encodeURIComponent(url)}&hd=1`);
    const json = ambilJson(res);
    if (json.code !== 0 || !json.data) {
        const msg = String(json.msg || '');
        if (/parsing|invalid|check url/i.test(msg)) {
            throw gagal('❌ Link video tidak valid. Kirim link video TikTok yang lengkap.');
        }
        throw gagal('⚠️ Gagal mengambil video dari sumber: ' + esc(msg.slice(0, 150) || 'coba lagi nanti'));
    }
    return json.data;
}

async function kirimVideo(tgBot, chatId, replyTo, url) {
    const v = await ambilVideo(url);
    const link = v.hdplay || v.play || v.wmplay;
    if (!link) throw gagal('⚠️ Link file video tidak tersedia dari sumber.');
    const ukuran = v.hd_size || v.size || v.wm_size || 0;
    const author = v.author?.unique_id ? `@${v.author.unique_id}` : '-';
    const caption = [
        `🎬 <b>${esc(String(v.title || 'Video TikTok').slice(0, 200))}</b>`,
        `👤 ${esc(author)}`,
        '',
        `👁️ ${fmt(v.play_count)}  ❤️ ${fmt(v.digg_count)}  💬 ${fmt(v.comment_count)}  🔁 ${fmt(v.share_count)}`
    ].join('\n');
    const keys = [
        [{ text: '🔗 Buka di TikTok', url: `${SITE}/@${encodeURIComponent(v.author?.unique_id || '')}/video/${encodeURIComponent(v.id || '')}` }],
        [btn('❌ Tutup', 'ttv_close')]
    ];
    const opts = {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_to_message_id: replyTo,
        reply_markup: { inline_keyboard: keys }
    };
    if (ukuran > MAX_FILE) {
        return tgBot.sendMessage(chatId, caption + `\n\n📦 File terlalu besar untuk Telegram (${(ukuran / 1048576).toFixed(1)} MB). Unduh lewat link:\n${esc(link)}`, opts);
    }
    try {
        return await tgBot.sendVideo(chatId, link, { caption, ...opts });
    } catch (_) {
        return tgBot.sendMessage(chatId, caption + `\n\n📥 <a href="${esc(link)}">Unduh Video</a>`, opts);
    }
}

function linkVideo(teks) {
    const m = teks.match(/https?:\/\/[^\s]+/i);
    if (m) {
        const u = m[0].replace(/[),.;]+$/, '');
        if (/video\/\d+|\/t\/|vm\.tiktok\.com|vt\.tiktok\.com/i.test(u)) return u;
    }
    if (/^\d{15,25}$/.test(teks)) return `${SITE}/@user/video/${teks}`;
    return '';
}

function usernameDari(teks) {
    let t = teks.trim();
    const m = teks.match(/https?:\/\/[^\s]+/i);
    if (m) {
        const u = m[0].replace(/[),.;]+$/, '');
        if (!/tiktok\.com/i.test(u)) return '';
        const mUser = u.match(/tiktok\.com\/@([A-Za-z0-9._]+)/i);
        t = mUser ? mUser[1] : '';
    }
    t = t.replace(/^@+/, '').split(/[/?#\s]/)[0];
    return /^[A-Za-z0-9._]{2,30}$/.test(t) ? t : '';
}

async function onCallback(tgBot, query) {
    const data = query.data || '';
    if (!data.startsWith('ttv_') || !query.message) return;
    const jawab = (text) => tgBot.answerCallbackQuery(query.id, text ? { text, show_alert: true } : {}).catch(() => {});
    const { chat, message_id } = query.message;
    if (chat.type !== 'private') return jawab('Hanya bisa di chat pribadi bot.');
    const userId = query.from.id;
    if (sibuk.has(userId)) return jawab('⏳ Tunggu sebentar...');
    sibuk.add(userId);
    await jawab();
    try {
        if (data === 'ttv_close') return await tgBot.deleteMessage(chat.id, message_id).catch(() => {});
    } finally {
        sibuk.delete(userId);
    }
}

async function handleTt(msg, args = [], ctx = {}) {
    const { tgBot } = ctx;
    if (!msg || !msg.chat || !tgBot) throw new Error('Parameter msg atau tgBot tidak valid dari handler bot.');

    const chatId = msg.chat.id;
    const opts = { parse_mode: 'HTML', reply_to_message_id: msg.message_id, disable_web_page_preview: true };
    if (msg.chat.type !== 'private') {
        return tgBot.sendMessage(chatId, '🔒 Perintah ini hanya bisa dipakai di chat pribadi bot.', opts);
    }
    const input = (Array.isArray(args) ? args.join(' ') : String(args || '')).trim();
    if (!input) return tgBot.sendMessage(chatId, '⚠️ Cara pakai:\n/tt <username|link profil|link video>', opts);

    try {
        cekRate(msg.from?.id || chatId);
        const video = linkVideo(input);
        if (video) return await kirimVideo(tgBot, chatId, msg.message_id, video);
        const user = usernameDari(input);
        if (!user) return tgBot.sendMessage(chatId, '❌ Username tidak valid. Contoh: /tt andre_skuter', opts);
        const profil = await ambilProfil(user);
        return await kirimProfil(tgBot, chatId, msg.message_id, profil);
    } catch (e) {
        return tgBot.sendMessage(chatId, e.ramah ? e.message : '⚠️ Terjadi kesalahan saat mengambil data. Coba lagi nanti.', opts);
    }
}

function init({ tgBot, commands }) {
    if (global.__ttvListener) tgBot.removeListener('callback_query', global.__ttvListener);
    global.__ttvListener = (query) => {
        if (commands && !commands.ttviewer) return;
        onCallback(tgBot, query).catch((e) => console.log('[ttviewer]', e.message));
    };
    tgBot.on('callback_query', global.__ttvListener);
}

module.exports = {
    name: 'ttviewer',
    category: '🔗 TOOLS',
    desc: 'Profil TikTok publik & download video',
    usage: '/tt <username|link>',
    init,
    handler: handleTt
};
