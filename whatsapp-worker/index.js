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
let batchCounter = 0;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

async function sendHeartbeat() {
  try {
    await db.workerRpc('heartbeat', {
      worker_id: WORKER_ID,
      channel: 'baileys',
      connection_state: connectionState,
      phone_number: connectedPhone,
      qr_payload: currentQrPayload,
      last_error: lastError,
      sent_today: sentToday,
      sent_this_hour: sentThisHour
    });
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

async function flushInboundBatch(sockInstance, phone) {
  const entry = pendingInbound.get(phone);
  if (!entry) return;
  pendingInbound.delete(phone);

  const combinedText = entry.texts.join('\n').trim().slice(0, 1200);
  const { remoteJid, lastMsgKey, inbound } = entry;
  const settings = inbound?.settings || {};
  const contact = inbound?.contact || {};
  if (!combinedText || settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused) {
    return;
  }

  let reply;
  if (entry.texts.every(t => t === '[رسالة مرفقة]')) {
    reply = {
      text: 'أهلًا بيك يا فندم في *MASTER STORE* 👋\nمن فضلك اكتب استفسارك أو اسم الاشتراك اللي محتاجه في رسالة نصية وهأرد عليك حالًا بالتفاصيل والأسعار. ولو بعت صورة تحويل، الإدارة هتراجعها يدويًا في أقرب وقت.',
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
    intent: reply.intent,
    lead_product_id: reply.leadProductId || '',
    has_checkout_link: !!reply.hasCheckoutLink,
    set_opt_out: !!reply.setOptOut,
    set_handoff: !!reply.setHandoff
  });
}

async function handleInboundMessage(sockInstance, msg) {
  if (!msg?.message || msg.key?.fromMe) return;
  const remoteJid = String(msg.key?.remoteJid || '');
  if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast' || remoteJid.endsWith('@newsletter')) {
    return;
  }
  const msgId = String(msg.key?.id || '');
  if (msgId) {
    if (recentMessageIds.has(msgId)) return;
    recentMessageIds.set(msgId, Date.now());
    if (recentMessageIds.size > 1000) {
      const cutoff = Date.now() - 3600000;
      for (const [k, ts] of recentMessageIds) if (ts < cutoff) recentMessageIds.delete(k);
    }
  }

  const text = extractBaileysText(msg.message).trim();
  const phone = await resolveSenderPhone(sockInstance, msg);
  if (!phone || !text) return;

  const inbound = await db.workerRpc('inbound', {
    phone,
    display_name: String(msg.pushName || '').trim(),
    channel: 'baileys',
    external_id: msgId,
    body: text,
    metadata: { remote_jid: remoteJid }
  });

  if (inbound?.duplicate) return;

  const settings = inbound?.settings || {};
  const contact = inbound?.contact || {};
  if (settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused) {
    return;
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
        await sock.sendMessage(jid, { text: item.body });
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
      sentToday++;
      sentThisHour++;
      batchCounter++;
      await db.workerRpc('finish_campaign_recipient', {
        recipient_id: rec.id,
        ok: true,
        external_id: String(sent?.key?.id || '')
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
    syncFullHistory: false,
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false
  });
  sock = sockInstance;

  sockInstance.ev.on('creds.update', saveCreds);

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
  extractBaileysText
};
