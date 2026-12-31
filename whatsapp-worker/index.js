'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

function loadOptional(name) {
  try { return require(name); } catch { return null; }
}

function resolveShared(relPath) {
  const candidates = [
    path.resolve(__dirname, '..', relPath),
    path.resolve(__dirname, relPath)
  ];
  for (const full of candidates) {
    if (fs.existsSync(full)) return require(full);
  }
  throw new Error(`Shared module not found: ${relPath}`);
}

const coach = resolveShared('lib/whatsapp-coach.cjs');
const whatsappAi = resolveShared('lib/whatsapp-ai.cjs');
const db = resolveShared('lib/whatsapp-db.cjs');
const antiban = resolveShared('lib/whatsapp-antiban.cjs');

const WORKER_ID = String(process.env.WA_WORKER_ID || 'master-store-wa-1').slice(0, 80);
const AUTH_DIR = path.resolve(process.env.BAILEYS_AUTH_DIR || path.join(__dirname, 'auth_session'));
const PORT = Number(process.env.PORT || 3001);
const LOG_LEVEL = String(process.env.LOG_LEVEL || 'info');

const pinoMod = loadOptional('pino');
const logger = pinoMod
  ? pinoMod({ level: LOG_LEVEL })
  : { info: console.log, warn: console.warn, error: console.error };
const baileysLogger = pinoMod ? pinoMod({ level: 'silent' }) : logger;

const recentMessageIds = new Map();
const workerSentIds = new Set();
const historyFetchAttempted = new Map();
const contactNameCache = new Map();
const contactCooldowns = new Map();

let sock = null;
let connectionState = 'disconnected';
let connectedPhone = '';
let currentQrPayload = '';
let lastError = '';
let sentToday = 0;
let sentThisHour = 0;
let reconnectTimer = null;
let campaignBusy = false;
let queueBusy = false;
let historyImportBusy = false;
let relinkInProgress = false;
let batchCounter = 0;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function trackWorkerSentId(id) {
  const clean = String(id || '').trim();
  if (!clean) return;
  workerSentIds.add(clean);
  if (workerSentIds.size > 1500) {
    const first = workerSentIds.values().next().value;
    if (first) workerSentIds.delete(first);
  }
}

function extractMsgTimestampSec(msg) {
  const raw = msg?.messageTimestamp;
  if (!raw) return Math.floor(Date.now() / 1000);
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw?.toNumber === 'function') return Math.floor(raw.toNumber());
  if (typeof raw === 'object' && Number.isFinite(Number(raw.low))) return Math.floor(Number(raw.low));
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : Math.floor(Date.now() / 1000);
}

function isOwnerReportCommand(text) {
  const s = whatsappAi.normalizeArabic(text).replace(/[!.,؟?،/]+/g, ' ').trim();
  if (!s || s.length > 64) return false;
  return /^(?:تقرير|تقرير المنسيين|ملخص|ملخص اليوم|ملخص المنسيين|مين عليه فلوس|عليه فلوس|الناس المنسية|مين منسي|نسيت مين|المتأخرات|المتاخرات|تقرير المتجر|فواتير غير مدفوعه)$/.test(s);
}

function buildQrMatrixJson(qrText) {
  if (!qrText) return '';
  try {
    const QRCode = require('qrcode');
    const qr = QRCode.create(qrText, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    let bits = '';
    for (let i = 0; i < data.length; i++) bits += data[i] ? '1' : '0';
    return JSON.stringify({ v: 1, size, bits });
  } catch {
    return '';
  }
}

async function performRelinkResync() {
  if (relinkInProgress) return;
  relinkInProgress = true;
  try {
    await db.workerRpc('ack_worker_command', { command: 'relink_full_history' }).catch(() => {});
    logger.warn('Admin requested fresh QR relink for full WhatsApp chat history sync');
    if (sock && typeof sock.logout === 'function') {
      await sock.logout().catch(() => {});
    }
    try {
      for (const f of fs.readdirSync(AUTH_DIR)) {
        fs.rmSync(path.join(AUTH_DIR, f), { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup miss
    }
    connectionState = 'disconnected';
    connectedPhone = '';
    currentQrPayload = '';
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      relinkInProgress = false;
      startSocket().catch(err => logger.error({ err: err?.message }, 'relink_resync_start_failed'));
    }, 3000);
  } catch (err) {
    relinkInProgress = false;
    logger.warn({ err: err?.message }, 'relink_resync_error');
  }
}

async function sendHeartbeat() {
  try {
    const hb = await db.workerRpc('heartbeat', {
      worker_id: WORKER_ID,
      channel: 'baileys',
      connection_state: connectionState,
      phone_number: connectedPhone,
      qr_payload: currentQrPayload,
      last_error: lastError,
      sent_today: sentToday,
      sent_this_hour: sentThisHour
    });
    if (hb?.pending_command === 'relink_full_history' && !relinkInProgress) {
      await performRelinkResync();
    }
  } catch (err) {
    logger.warn({ err: err?.message }, 'heartbeat_failed');
  }
}

function extractBaileysText(message) {
  if (!message || typeof message !== 'object') return '';
  if (message.ephemeralMessage?.message) return extractBaileysText(message.ephemeralMessage.message);
  if (message.viewOnceMessage?.message) return extractBaileysText(message.viewOnceMessage.message);
  if (message.viewOnceMessageV2?.message) return extractBaileysText(message.viewOnceMessageV2.message);
  if (typeof message.conversation === 'string') return message.conversation;
  if (typeof message.extendedTextMessage?.text === 'string') return message.extendedTextMessage.text;
  if (typeof message.imageMessage?.caption === 'string') return message.imageMessage.caption;
  if (typeof message.videoMessage?.caption === 'string') return message.videoMessage.caption;
  if (typeof message.documentMessage?.caption === 'string') return message.documentMessage.caption;
  if (typeof message.buttonsResponseMessage?.selectedDisplayText === 'string') return message.buttonsResponseMessage.selectedDisplayText;
  if (typeof message.listResponseMessage?.title === 'string') return message.listResponseMessage.title;
  if (message.audioMessage || message.imageMessage || message.documentMessage || message.videoMessage) {
    return '[رسالة مرفقة]';
  }
  return '';
}

async function resolveSenderPhone(sockInstance, msg) {
  const candidates = [
    msg?.key?.senderPn,
    msg?.key?.remoteJidAlt,
    msg?.key?.participantAlt,
    msg?.key?.remoteJid
  ];
  for (const raw of candidates) {
    if (!raw || String(raw).endsWith('@lid') || String(raw).endsWith('@g.us')) continue;
    const phone = antiban.normalizePhone(String(raw).split('@')[0]);
    if (phone) return phone;
  }
  const jid = String(msg?.key?.remoteJid || '');
  if (jid.endsWith('@lid') && sockInstance?.signalRepository?.lidMapping?.getPNForLID) {
    try {
      const pn = await sockInstance.signalRepository.lidMapping.getPNForLID(jid);
      const phone = antiban.normalizePhone(String(pn || '').split('@')[0]);
      if (phone) return phone;
    } catch {
      // ignore mapping miss
    }
  }
  return null;
}

const pendingInbound = new Map();
const DEBOUNCE_MS = Math.max(500, Number(process.env.WA_REPLY_DEBOUNCE_MS || 3500));

function formatOwnerReport(radar) {
  const sum = radar?.summary || {};
  const dues = Array.isArray(radar?.unpaid_dues) ? radar.unpaid_dues : [];
  const forgotten = Array.isArray(radar?.forgotten_chats) ? radar.forgotten_chats : [];
  const pendingFulfill = Array.isArray(radar?.pending_fulfillment) ? radar.pending_fulfillment : [];
  const expiring = Array.isArray(radar?.expiring_soon) ? radar.expiring_soon : [];

  const lines = [
    '📊 *تقرير المتابعات والمتأخرات — MASTER STORE*',
    `• عملاء عليهم مستحقات: *${Number(sum.unpaid_customers || 0)}* (إجمالي *${Number(sum.total_owed_egp || 0)} جنيه*) 💰`,
    `• محادثات لم يُرد عليها / منسية: *${Number(sum.forgotten_chats_count || 0)}* 💬`,
    `• طلبات مدفوعة تنتظر التفعيل: *${Number(sum.pending_fulfillment_count || 0)}* ⏳`,
    `• اشتراكات تنتهي خلال 7 أيام: *${Number(sum.expiring_soon_count || 0)}* 🔔`
  ];

  if (dues.length) {
    lines.push('', '💰 *أبرز العملاء اللي عليهم مبالغ / طلبات غير مدفوعة:*');
    for (const d of dues.slice(0, 5)) {
      const prod = d.items?.[0]?.product || 'اشتراك';
      lines.push(`- ${d.customer_name || d.phone} (+${d.phone}): *${d.owed_egp} ج* — ${prod}`);
    }
  }
  if (forgotten.length) {
    lines.push('', '💬 *أبرز محادثات بدون رد (محتاجة متابعة):*');
    for (const f of forgotten.slice(0, 5)) {
      lines.push(`- ${f.customer_name || f.phone} (+${f.phone}) [منذ ${f.hours_waiting} س]: "${String(f.last_message || '').slice(0, 55)}"`);
    }
  }
  if (pendingFulfill.length) {
    lines.push('', '⏳ *مدفوع ولم يُفعّل بعد:*');
    for (const p of pendingFulfill.slice(0, 3)) {
      lines.push(`- ${p.customer_name || p.phone} (+${p.phone}): ${p.product}`);
    }
  }
  if (expiring.length) {
    lines.push('', '🔔 *تنتهي قريبًا:*');
    for (const e of expiring.slice(0, 3)) {
      lines.push(`- ${e.customer_name || e.phone}: ${e.product} (${e.ends_on})`);
    }
  }
  lines.push('', 'تقدر تتابع وترسل التذكيرات بضغطة زر من: https://master-pi-six.vercel.app/whatsapp-admin.html ✨');
  return lines.join('\n').slice(0, 3800);
}

async function handleSelfChatReport(sockInstance, remoteJid) {
  try {
    const radar = await db.workerRpc('followup_radar', { stale_hours: 2, limit: 8 });
    const text = formatOwnerReport(radar);
    const sent = await sockInstance.sendMessage(remoteJid, { text });
    trackWorkerSentId(sent?.key?.id);
  } catch (err) {
    logger.warn({ err: err?.message }, 'self_report_failed');
  }
}

async function importHistoryMessages(sockInstance, rawMessages = [], maxCount = 600) {
  if (!Array.isArray(rawMessages) || !rawMessages.length) return { inserted: 0 };
  if (historyImportBusy) return { skipped: true };
  historyImportBusy = true;
  let totalInserted = 0;
  try {
    const sorted = [...rawMessages]
      .filter(m => m?.message && m?.key?.remoteJid)
      .sort((a, b) => extractMsgTimestampSec(b) - extractMsgTimestampSec(a))
      .slice(0, maxCount);

    const prepared = [];
    for (const msg of sorted) {
      const remoteJid = String(msg.key?.remoteJid || '');
      if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) {
        continue;
      }
      const msgId = String(msg.key?.id || '');
      if (msgId && workerSentIds.has(msgId)) continue;

      const text = extractBaileysText(msg.message).trim();
      if (!text) continue;

      const phone = await resolveSenderPhone(sockInstance, msg);
      if (!phone || (connectedPhone && phone === connectedPhone)) continue;

      const cachedName = contactNameCache.get(remoteJid) || contactNameCache.get(phone) || '';
      const pushName = !msg.key?.fromMe ? String(msg.pushName || '').trim() : '';
      prepared.push({
        phone,
        display_name: (pushName || cachedName).slice(0, 120),
        channel: 'baileys',
        direction: msg.key?.fromMe ? 'outbound' : 'inbound',
        reply_mode: msg.key?.fromMe ? 'human' : null,
        external_id: msgId,
        body: text.slice(0, 4000),
        message_ts: extractMsgTimestampSec(msg),
        metadata: { remote_jid: remoteJid, imported: true }
      });
    }

    for (let i = 0; i < prepared.length; i += 100) {
      const chunk = prepared.slice(i, i + 100);
      const res = await db.workerRpc('import_history', { messages: chunk });
      totalInserted += Number(res?.inserted || 0);
    }
    if (totalInserted > 0) {
      logger.info({ totalInserted }, 'Imported historical WhatsApp messages into CRM');
    }
    return { inserted: totalInserted };
  } catch (err) {
    logger.warn({ err: err?.message }, 'history_import_error');
    return { inserted: totalInserted, error: err?.message };
  } finally {
    historyImportBusy = false;
  }
}

async function flushInboundBatch(sockInstance, phone) {
  const entry = pendingInbound.get(phone);
  if (!entry) return;
  pendingInbound.delete(phone);

  const combinedText = entry.texts.join('\n').trim().slice(0, 1200);
  const { remoteJid, lastMsgKey } = entry;
  let inbound = entry.inbound;
  try {
    const freshCtx = await db.workerRpc('inbound_context', { phone });
    if (freshCtx && freshCtx.settings) inbound = freshCtx;
  } catch {
    // keep initial inbound snapshot if refresh misses
  }
  const settings = inbound?.settings || {};
  const contact = inbound?.contact || {};
  if (!combinedText || settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused) {
    return;
  }

  let reply;
  if (entry.texts.every(t => t === '[رسالة مرفقة]')) {
    reply = {
      text: 'أهلًا بيك يا فندم في *MASTER STORE* 👋\nمن فضلك اكتب استفسارك أو اسم الاشتراك اللي محتاجه في رسالة نصية وهأرد عليك حالًا بالتفاصيل والأسعار ✨ ولو بعت صورة تحويل، الإدارة هتراجعها يدويًا في أقرب وقت ✅',
      replyMode: 'system',
      provider: 'local',
      model: 'media_notice',
      intent: 'media_notice',
      leadProductId: null,
      hasCheckoutLink: false,
      setOptOut: false,
      setHandoff: false,
      latencyMs: 1
    };
  } else {
    reply = await whatsappAi.generateWhatsAppReply({
      issueOffer: db.offerIssuer(phone),
      text: combinedText,
      history: inbound?.recent_messages || [],
      customerContext: inbound?.customer_context || null,
      settings
    });
  }

  let sentId = '';
  let deliveryStatus = 'sent';
  try {
    if (lastMsgKey && typeof sockInstance.readMessages === 'function') {
      await sockInstance.readMessages([lastMsgKey]).catch(() => {});
    }
    await sleep(600);
    await sockInstance.presenceSubscribe(remoteJid).catch(() => {});
    await sockInstance.sendPresenceUpdate('composing', remoteJid).catch(() => {});
    await sleep(antiban.typingDelayMs(reply.text));
    const sent = await sockInstance.sendMessage(remoteJid, { text: reply.text });
    await sockInstance.sendPresenceUpdate('paused', remoteJid).catch(() => {});
    sentId = String(sent?.key?.id || '');
    trackWorkerSentId(sentId);
  } catch (err) {
    deliveryStatus = 'failed';
    lastError = String(err?.message || 'send_failed').slice(0, 300);
  }

  await db.workerRpc('outbound', {
    phone,
    channel: 'baileys',
    reply_mode: reply.replyMode,
    provider: reply.provider,
    model: reply.model,
    external_id: sentId,
    body: reply.text,
    delivery_status: deliveryStatus,
    latency_ms: reply.latencyMs,
    metadata: {coach:coach.describe(combinedText,reply)},
    intent: reply.intent,
    lead_product_id: reply.leadProductId || '',
    has_checkout_link: !!reply.hasCheckoutLink,
    set_opt_out: !!reply.setOptOut,
    set_handoff: !!reply.setHandoff
  });
}

async function handleInboundMessage(sockInstance, msg) {
  if (!msg?.message) return;
  const remoteJid = String(msg.key?.remoteJid || '');
  if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) {
    return;
  }
  const msgId = String(msg.key?.id || '');
  if (msgId) {
    if (workerSentIds.has(msgId) || recentMessageIds.has(msgId)) return;
    recentMessageIds.set(msgId, Date.now());
    if (recentMessageIds.size > 1000) {
      const cutoff = Date.now() - 3600000;
      for (const [k, ts] of recentMessageIds) if (ts < cutoff) recentMessageIds.delete(k);
    }
  }

  let text = extractBaileysText(msg.message).trim();
  const attachment = msg.message?.audioMessage || msg.message?.imageMessage;
  if (attachment && !text) text='[رسالة مرفقة]';
  const phone = await resolveSenderPhone(sockInstance, msg);
  if (!phone || !text) return;

  if (msg.key?.fromMe) {
    if (connectedPhone && phone === connectedPhone) {
      if (isOwnerReportCommand(text)) {
        await handleSelfChatReport(sockInstance, remoteJid);
      }
      return;
    }
    await db.workerRpc('import_history', {
      messages: [{
        phone,
        display_name: contactNameCache.get(remoteJid) || contactNameCache.get(phone) || '',
        channel: 'baileys',
        direction: 'outbound',
        reply_mode: 'human',
        external_id: msgId,
        body: text.slice(0, 4000),
        message_ts: extractMsgTimestampSec(msg),
        metadata: { remote_jid: remoteJid, manual_from_phone: true }
      }]
    }).catch(() => {});
    return;
  }

  const inbound = await db.workerRpc('inbound', {
    phone,
    display_name: String(msg.pushName || '').trim(),
    channel: 'baileys',
    external_id: msgId,
    body: text,
    metadata: { remote_jid: remoteJid }
  });

  if (inbound?.duplicate) return;

  if (
    (inbound?.recent_messages?.length || 0) < 6 &&
    typeof sockInstance.fetchMessageHistory === 'function' &&
    (!historyFetchAttempted.has(phone) || Date.now() - historyFetchAttempted.get(phone) > 900000)
  ) {
    historyFetchAttempted.set(phone, Date.now());
    const oldestTsMs = extractMsgTimestampSec(msg) * 1000;
    sockInstance.fetchMessageHistory(30, msg.key, oldestTsMs).catch(() => {});
  }

  const settings = inbound?.settings || {};
  const contact = inbound?.contact || {};
  if (settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused) {
    return;
  }

  if (attachment && (text==="[رسالة مرفقة]" || msg.message.imageMessage) && !whatsappAi.isHandoffRequest(text) && !whatsappAi.isOptOutMessage(text) && Number(attachment.fileLength || 0)<=3145728 &&
      Number(attachment.seconds || 0)<=90 && !attachment.viewOnce && settings.ai_provider!=='catalog_only') {
    try {
      const {downloadMediaMessage} = await import('@whiskeysockets/baileys');
      const stream = await downloadMediaMessage(msg,'stream',{options:{timeout:8000}});
      const summary = await coach.recognize(msg.message.audioMessage?'audio':'image',await coach.bounded(stream));
      if (summary) text = text==='[رسالة مرفقة]' ? summary : summary+'\n'+text;
    } catch { /* Keep the manual fallback for unsupported attachments. */ }
  }
  const existing = pendingInbound.get(phone);
  if (existing) {
    clearTimeout(existing.timer);
    existing.texts.push(text);
    existing.remoteJid = remoteJid;
    existing.lastMsgKey = msg.key;
    existing.inbound = inbound;
    existing.timer = setTimeout(() => {
      flushInboundBatch(sockInstance, phone).catch(err => logger.warn({ err: err?.message }, 'debounce_flush_error'));
    }, DEBOUNCE_MS);
    return;
  }

  const cooldownSec = Math.max(0, Number(settings.auto_reply_cooldown_sec ?? 3));
  const lastAt = contactCooldowns.get(phone) || 0;
  const waitMs = Math.max(DEBOUNCE_MS, cooldownSec * 1000 - (Date.now() - lastAt));
  contactCooldowns.set(phone, Date.now());

  const timer = setTimeout(() => {
    flushInboundBatch(sockInstance, phone).catch(err => logger.warn({ err: err?.message }, 'debounce_flush_error'));
  }, waitMs);

  pendingInbound.set(phone, {
    texts: [text],
    remoteJid,
    lastMsgKey: msg.key,
    inbound,
    timer
  });
}

async function processHumanQueue() {
  if (queueBusy || connectionState !== 'connected' || !sock) return;
  queueBusy = true;
  try {
    for (let i = 0; i < 5; i++) {
      const claim = await db.workerRpc('claim_outbound_queue', { channel: 'baileys' });
      const item = claim?.item;
      if (!item) break;
      const phone = antiban.normalizePhone(item.phone);
      if (!phone) {
        await db.workerRpc('finish_outbound_queue', { id: item.id, ok: false, error: 'invalid_phone' });
        continue;
      }
      try {
        const jid = `${phone}@s.whatsapp.net`;
        await sock.sendPresenceUpdate('composing', jid).catch(() => {});
        await sleep(antiban.typingDelayMs(item.body));
        const sent = await sock.sendMessage(jid, { text: item.body });
        trackWorkerSentId(sent?.key?.id);
        await sock.sendPresenceUpdate('paused', jid).catch(() => {});
        await db.workerRpc('finish_outbound_queue', { id: item.id, ok: true });
      } catch (err) {
        await db.workerRpc('finish_outbound_queue', {
          id: item.id,
          ok: false,
          error: String(err?.message || 'human_send_failed').slice(0, 300)
        });
      }
    }
  } catch (err) {
    logger.warn({ err: err?.message }, 'human_queue_error');
  } finally {
    queueBusy = false;
  }
}

async function processCampaignStep() {
  if (campaignBusy || connectionState !== 'connected' || !sock) return;
  campaignBusy = true;
  try {
    const cfgRes = await db.workerRpc('get_config', {});
    const settings = cfgRes?.settings || {};
    if (settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud') return;

    const cairoHour = antiban.getCairoHour();
    if (antiban.isCairoQuietHour(cairoHour, settings.quiet_hours_start, settings.quiet_hours_end)) {
      return;
    }

    const claim = await db.workerRpc('claim_campaign_recipient', {});
    sentToday = Number(claim?.sent_today || sentToday);
    sentThisHour = Number(claim?.sent_this_hour || sentThisHour);

    if (claim?.status !== 'claimed' || !claim.recipient) return;

    const rec = claim.recipient;
    const camp = claim.campaign || {};
    const phone = antiban.normalizePhone(rec.phone);
    if (!phone) {
      await db.workerRpc('finish_campaign_recipient', { recipient_id: rec.id, ok: false, error: 'invalid_phone' });
      return;
    }

    const jid = `${phone}@s.whatsapp.net`;
    try {
      const [exists] = await sock.onWhatsApp(jid).catch(() => [{ exists: true }]);
      if (exists && exists.exists === false) {
        await db.workerRpc('finish_campaign_recipient', { recipient_id: rec.id, ok: false, error: 'not_on_whatsapp' });
        return;
      }
      await sock.presenceSubscribe(jid).catch(() => {});
      await sock.sendPresenceUpdate('composing', jid).catch(() => {});
      await sleep(antiban.typingDelayMs(rec.rendered_message));
      const sent = await sock.sendMessage(jid, { text: rec.rendered_message });
      await sock.sendPresenceUpdate('paused', jid).catch(() => {});
      const extId = String(sent?.key?.id || '');
      trackWorkerSentId(extId);
      sentToday++;
      sentThisHour++;
      batchCounter++;
      await db.workerRpc('finish_campaign_recipient', {
        recipient_id: rec.id,
        ok: true,
        external_id: extId
      });

      // Human-like pacing cooldown between broadcast recipients + micro-break every 10 sends
      const delayMs = antiban.randomDelayMs(
        camp.min_delay_sec || settings.min_delay_sec || 35,
        camp.max_delay_sec || settings.max_delay_sec || 95
      );
      const extraBreakMs = batchCounter % 10 === 0 ? 120000 : 0;
      await sleep(delayMs + extraBreakMs);
    } catch (err) {
      const errText = String(err?.message || 'campaign_send_error').slice(0, 300);
      lastError = errText;
      if (antiban.isBanWarningError(errText)) {
        connectionState = 'banned_warning';
        await sendHeartbeat();
      }
      await db.workerRpc('finish_campaign_recipient', {
        recipient_id: rec.id,
        ok: false,
        error: errText
      });
    }
  } catch (err) {
    logger.warn({ err: err?.message }, 'campaign_step_error');
  } finally {
    campaignBusy = false;
  }
}

async function startSocket() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const baileys = await import('@whiskeysockets/baileys');
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const {
    useMultiFileAuthState,
    DisconnectReason,
    Browsers,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
  } = baileys;

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  let version;
  try {
    const latest = await fetchLatestBaileysVersion();
    version = latest?.version;
  } catch {
    version = undefined;
  }

  connectionState = 'reconnecting';
  await sendHeartbeat();

  const sockInstance = makeWASocket({
    ...(version ? { version } : {}),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore ? makeCacheableSignalKeyStore(state.keys, baileysLogger) : state.keys
    },
    browser: Browsers?.macOS ? Browsers.macOS('Desktop') : ['Master Store', 'Chrome', '1.0.0'],
    logger: baileysLogger,
    syncFullHistory: true,
    shouldSyncHistoryMessage: () => true,
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false
  });
  sock = sockInstance;

  const cacheContacts = list => {
    for (const c of Array.isArray(list) ? list : []) {
      const label = String(c?.name || c?.notify || c?.verifiedName || '').trim();
      if (!label) continue;
      if (c?.id) contactNameCache.set(String(c.id), label);
      if (c?.lid) contactNameCache.set(String(c.lid), label);
      const pn = antiban.normalizePhone(String(c?.phoneNumber || c?.id || '').split('@')[0]);
      if (pn) contactNameCache.set(pn, label);
    }
    while (contactNameCache.size > 5000) {
      const firstKey = contactNameCache.keys().next().value;
      if (!firstKey) break;
      contactNameCache.delete(firstKey);
    }
  };

  sockInstance.ev.on('creds.update', saveCreds);
  sockInstance.ev.on('contacts.upsert', cacheContacts);
  sockInstance.ev.on('contacts.update', cacheContacts);
  sockInstance.ev.on('messaging-history.set', async payload => {
    try {
      cacheContacts(payload?.contacts);
      if (Array.isArray(payload?.messages) && payload.messages.length) {
        await importHistoryMessages(sockInstance, payload.messages, 600);
      }
    } catch (err) {
      logger.warn({ err: err?.message }, 'messaging_history_set_error');
    }
  });

  const pairingPhone = antiban.normalizePhone(process.env.WA_PAIRING_PHONE || '');
  if (pairingPhone && !state.creds?.registered && typeof sockInstance.requestPairingCode === 'function') {
    setTimeout(async () => {
      try {
        const code = await sockInstance.requestPairingCode(pairingPhone);
        logger.info({ code }, 'WhatsApp pairing code generated');
      } catch (err) {
        logger.warn({ err: err?.message }, 'pairing_code_failed');
      }
    }, 3000);
  }

  sockInstance.ev.on('connection.update', async update => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      connectionState = 'qr_pending';
      currentQrPayload = buildQrMatrixJson(qr);
      lastError = '';
      try {
        const QRCode = loadOptional('qrcode');
        if (QRCode) console.log(await QRCode.toString(qr, { type: 'terminal', small: true }));
      } catch {
        // ignore terminal render failure
      }
      await sendHeartbeat();
    }

    if (connection === 'open') {
      connectionState = 'connected';
      currentQrPayload = '';
      lastError = '';
      connectedPhone = antiban.normalizePhone(String(sockInstance.user?.id || '').split(':')[0]) || '';
      logger.info({ phone: connectedPhone }, 'WhatsApp connected');
      await sendHeartbeat();
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reasonText = String(lastDisconnect?.error?.message || `disconnect_${statusCode || 'unknown'}`);
      lastError = reasonText.slice(0, 300);
      currentQrPayload = '';

      if (antiban.isBanWarningError(reasonText) || statusCode === DisconnectReason?.forbidden) {
        connectionState = 'banned_warning';
        logger.error({ statusCode, reasonText }, 'WhatsApp security/ban warning; auto-reconnect paused');
        await sendHeartbeat();
        return;
      }

      if (statusCode === DisconnectReason?.loggedOut) {
        connectionState = 'disconnected';
        logger.warn({ statusCode, reasonText }, 'WhatsApp device unlinked; resetting auth state for fresh QR');
        try {
          for (const f of fs.readdirSync(AUTH_DIR)) {
            fs.rmSync(path.join(AUTH_DIR, f), { recursive: true, force: true });
          }
        } catch {
          // ignore cleanup failure
        }
        await sendHeartbeat();
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          startSocket().catch(err => logger.error({ err: err?.message }, 'relink_start_failed'));
        }, 8000);
        return;
      }

      connectionState = 'reconnecting';
      await sendHeartbeat();
      clearTimeout(reconnectTimer);
      const delay = statusCode === DisconnectReason?.restartRequired ? 2000 : 6000;
      reconnectTimer = setTimeout(() => {
        startSocket().catch(err => logger.error({ err: err?.message }, 'reconnect_failed'));
      }, delay);
    }
  });

  sockInstance.ev.on('messages.upsert', async event => {
    if (event?.type === 'append') {
      try {
        await importHistoryMessages(sockInstance, event?.messages || [], 250);
      } catch (err) {
        logger.warn({ err: err?.message }, 'append_history_error');
      }
      return;
    }
    if (event?.type && event.type !== 'notify') return;
    for (const msg of event?.messages || []) {
      try {
        await handleInboundMessage(sockInstance, msg);
      } catch (err) {
        logger.warn({ err: err?.message }, 'inbound_handler_error');
      }
    }
  });
}

function startHealthServer() {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/health' || req.url === '/') {
      const configured = Boolean(String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.WA_WORKER_SECRET || '').trim());
      res.writeHead(200);
      return res.end(JSON.stringify({
        ok: true,
        configured,
        standby: !configured,
        missingEnv: configured ? [] : ['SUPABASE_SERVICE_ROLE_KEY | WA_WORKER_SECRET'],
        workerId: WORKER_ID,
        connectionState,
        phone: connectedPhone ? connectedPhone.slice(0, 5) + '***' : '',
        sentToday,
        sentThisHour
      }));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'not_found' }));
  });
  server.listen(PORT, '0.0.0.0', () => {
    logger.info({ port: PORT }, 'Worker health server listening');
  });
  return server;
}

async function main() {
  startHealthServer();
  if (!String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.WA_WORKER_SECRET || '').trim()) {
    lastError = 'SUPABASE_SERVICE_ROLE_KEY/WA_WORKER_SECRET missing; standing by until configured.';
    logger.warn(lastError);
    return;
  }
  await startSocket();
  setInterval(sendHeartbeat, 25000);
  setInterval(processHumanQueue, 4000);
  setInterval(processCampaignStep, 12000);
}

if (require.main === module) {
  main().catch(err => {
    logger.error({ err: err?.message }, 'worker_fatal');
    process.exit(1);
  });
}

module.exports = {
  buildQrMatrixJson,
  extractBaileysText,
  extractMsgTimestampSec,
  isOwnerReportCommand,
  formatOwnerReport
};
