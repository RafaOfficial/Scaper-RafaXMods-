'use strict';

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const API_URL = 'https://ytplaylistlength.one/api/post-thumbnail';
const PAGE_URL = 'https://ytplaylistlength.one/id/tools/youtube-post-image-downloader/';
const TIMEOUT = 15000;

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
  const barePattern = /(?:^|\s)((?:[a-z0-9-]+\.)?youtube\.com\/[^\s<>"']+)/i;

  for (const group of groups) {
    for (const chunk of group) {
      if (typeof chunk !== 'string') continue;
      const match = chunk.match(urlPattern);
      if (match) return match[0].replace(/[)\].,;!?]+$/g, '');
    }
  }
  for (const group of groups) {
    for (const chunk of group) {
      if (typeof chunk !== 'string') continue;
      const match = chunk.match(barePattern);
      if (match && match[1]) return `https://${match[1].replace(/[)\].,;!?]+$/g, '')}`;
    }
  }
  return null;
}

function extractPostId(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'youtube.com' && host !== 'www.youtube.com' && host !== 'm.youtube.com') return null;
    const pathMatch = parsed.pathname.match(/\/post\/([A-Za-z0-9_-]+)/);
    if (pathMatch) return pathMatch[1];
    const lb = parsed.searchParams.get('lb');
    if (lb && /^Ug[A-Za-z0-9_-]+$/.test(lb)) return lb;
    return null;
  } catch (_) {
    const match = String(rawUrl || '').match(/(?:^|\s)youtu(?:be\.com\/post\/|be\.com\/post\/)(Ug[A-Za-z0-9_-]+)/i);
    if (match) return match[1];
    const lbMatch = String(rawUrl || '').match(/[?&]lb=(Ug[A-Za-z0-9_-]+)/);
    if (lbMatch) return lbMatch[1];
    return null;
  }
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

async function sendPhotoUrl(ctx, msg, url, caption) {
  const { tgBot } = ctx || {};
  const chatId = getChatId(msg);
  if (!tgBot || typeof tgBot.sendPhoto !== 'function') return false;
  const options = { caption, parse_mode: 'HTML' };
  const targets = chatId != null && chatId !== msg ? [chatId, msg] : [msg];
  let lastError = null;
  for (const target of targets) {
    try {
      await tgBot.sendPhoto(target, url, options);
      return true;
    } catch (err) {
      lastError = err;
    }
  }
  if (lastError) throw lastError;
  return false;
}

function buildUsageText(headline) {
  const title = headline || '⚠️ <b>Link postingan YouTube belum dimasukkan.</b>';
  return [
    title,
    '',
    'Cara pakai yang benar:',
    '<code>/ytpost https://www.youtube.com/post/Ugkx...</code>',
    '',
    'Anda juga bisa:',
    '• Mengirim URL postingan setelah perintah',
    '• Membalas (reply) pesan berisi URL postingan dengan <code>/ytpost</code>',
    '',
    'Link yang didukung: youtube.com/post/Ugkx... dan link channel .../community?lb=Ugkx...',
  ].join('\n');
}

async function fetchPost(postId) {
  let res;
  try {
    res = await axios.post(
      API_URL,
      { url: `https://www.youtube.com/post/${postId}` },
      {
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/json',
          'Accept': 'application/json, text/plain, */*',
          'Origin': 'https://ytplaylistlength.one',
          'Referer': PAGE_URL,
        },
        timeout: TIMEOUT,
        responseType: 'json',
        validateStatus: (status) => status >= 200 && status < 500,
      }
    );
  } catch (err) {
    const message = String((err && err.message) || '');
    if ((err && err.code === 'ECONNABORTED') || /timeout/i.test(message)) {
      throw userError('⏱️ Waktu permintaan habis. Server terlalu lama merespons, silakan coba lagi.');
    }
    if (/Network Error|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ECONNRESET/i.test(message)) {
      throw userError('🌐 Gagal terhubung ke ytplaylistlength.one. Periksa koneksi internet bot, lalu coba lagi.');
    }
    throw userError(`❌ Gagal menghubungi server pengambil gambar.\n<code>${escapeHtml(truncateText(message, 200))}</code>`);
  }

  const data = res.data || {};
  if (!data.success) {
    const code = String(data.errorCode || '');
    if (code === 'INVALID_URL' || code === 'POST_NOT_FOUND') {
      throw userError('❌ Link postingan YouTube tidak valid atau postingannya tidak ditemukan.');
    }
    if (code === 'POST_NO_IMAGE') {
      throw userError('❌ Postingan ini tidak punya gambar (kemungkinan hanya teks atau polling).');
    }
    const detail = String(data.error || `HTTP ${res.status}`);
    throw userError(`❌ Server gagal memproses postingan.\n<code>${escapeHtml(truncateText(detail, 200))}</code>`);
  }

  if (data.kind === 'video' && data.videoId) {
    return {
      kind: 'video',
      postId: data.postId || postId,
      author: data.author || '',
      title: data.title || '',
      images: [
        {
          jpgUrl: `https://i.ytimg.com/vi/${data.videoId}/maxresdefault.jpg`,
          webpUrl: `https://i.ytimg.com/vi_webp/${data.videoId}/maxresdefault.webp`,
          width: 1280,
          height: 720,
        },
      ],
    };
  }

  const images = (data.images || [])
    .map((item) => {
      const jpgUrl = item.jpgUrl || item.url || '';
      const webpUrl = item.webpUrl || (jpgUrl && jpgUrl.endsWith('=s0') ? `${jpgUrl}-rw` : jpgUrl);
      return {
        index: item.index || 0,
        jpgUrl,
        webpUrl,
        previewJpgUrl: item.previewJpgUrl || '',
        width: item.width || 0,
        height: item.height || 0,
      };
    })
    .filter((item) => !!item.jpgUrl);

  if (!images.length) {
    throw userError('❌ Postingan ini tidak punya gambar (kemungkinan hanya teks atau polling).');
  }

  return {
    kind: data.kind || 'post_images',
    postId: data.postId || postId,
    author: data.author || '',
    title: data.title || '',
    images,
  };
}

function buildHeaderCaption(result, index, total) {
  const lines = ['📷 <b>Gambar Postingan YouTube</b>'];
  if (result.author) lines.push(`👤 <b>Channel:</b> ${escapeHtml(truncateText(result.author, 80))}`);
  if (result.title) lines.push(`📝 <b>Teks:</b> ${escapeHtml(truncateText(result.title, 300))}`);
  if (total > 1) lines.push(`🖼 <b>Gambar ke-${index + 1} dari ${total}</b>`);
  lines.push(`📐 <b>Resolusi asli:</b> ${result.images[index].width || '?'}×${result.images[index].height || '?'} px (=s0)`);
  return lines.join('\n');
}

function buildLinksText(result) {
  const total = result.images.length;
  const lines = [];
  result.images.forEach((image, i) => {
    const label = total > 1 ? `Gambar ${i + 1}` : 'Gambar';
    const res = image.width && image.height ? ` · ${image.width}×${image.height}px` : '';
    lines.push(`🔗 <b>${label}</b>${res}`);
    lines.push(`JPG: <code>${escapeHtml(image.jpgUrl)}</code>`);
    lines.push(`WebP: <code>${escapeHtml(image.webpUrl)}</code>`);
    lines.push('');
  });
  return lines.join('\n').trim();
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
  return `❌ Terjadi kesalahan saat memproses postingan YouTube.\n<code>${escapeHtml(truncateText(message || 'Kesalahan tidak diketahui', 300))}</code>`;
}

async function handleYtpost(msg, args = [], ctx = {}) {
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
    const rawUrl = extractFirstUrl(msg, args);
    if (!rawUrl) {
      await sendText(ctx, msg, buildUsageText());
      return;
    }

    const postId = extractPostId(rawUrl);
    if (!postId) {
      await sendText(
        ctx,
        msg,
        buildUsageText('⚠️ <b>URL harus berupa link postingan komunitas YouTube (youtube.com/post/Ugkx...).</b>')
      );
      return;
    }

    const loadingText =
      typeof ui.loading === 'string'
        ? ui.loading
        : '⏳ <b>Mengambil gambar postingan YouTube...</b>\nMohon tunggu sebentar.';
    try {
      loadingSent = await sendText(ctx, msg, loadingText);
    } catch (_) {
      loadingSent = null;
    }

    const result = await fetchPost(postId);
    console.log('[ytpost] post:', result.postId, 'images:', result.images.length);

    await deleteLoading();

    const total = result.images.length;
    const failures = [];

    for (let i = 0; i < total; i++) {
      try {
        const sent = await sendPhotoUrl(
          ctx,
          msg,
          result.images[i].jpgUrl,
          buildHeaderCaption(result, i, total)
        );
        if (!sent) failures.push(`gambar ${i + 1}: pengiriman photo tidak tersedia`);
      } catch (err) {
        failures.push(`gambar ${i + 1}: ${(err && err.message) || 'gagal dikirim'}`);
        console.error('[ytpost] gagal kirim gambar:', (err && err.message) || err);
      }
    }

    const linksText = [
      `✅ <b>${total} gambar berhasil diambil (resolusi asli =s0, JPG + WebP)</b>`,
      '',
      buildLinksText(result),
      '',
      '💡 WebP = versi hemat ukuran. Ganti <code>=s0</code> jadi <code>=s1024</code> di URL untuk ukuran preview.',
    ].join('\n');

    try {
      await sendText(ctx, msg, linksText);
    } catch (_) {}

    if (failures.length) {
      try {
        await sendText(
          ctx,
          msg,
          `⚠️ <b>Sebagian gambar gagal dikirim.</b>\n<code>${escapeHtml(truncateText(failures.join(' | '), 300))}</code>`
        );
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
  name: 'ytpost',
  aliases: ['ypost', 'ytimg'],
  category: 'downloader',
  desc: 'Download gambar postingan komunitas YouTube (JPG & WebP, semua slide carousel)',
  usage: '/ytpost <link postingan YouTube>',
  handler: handleYtpost,
};
