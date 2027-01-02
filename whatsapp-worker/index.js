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
const channelCommands = resolveShared('lib/whatsapp-channel.cjs');
const offersChannel = channelCommands.offersChannel();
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

const historySyncWaiters = new Map();
const lidToPhoneMap = new Map();
const contactNameCache = new Map();
const contactCooldowns = new Map();

let sock = null;
let activeAuthStore = null;
let connectionState = 'disconnected';
let connectedPhone = '';
let currentQrPayload = '';
let lastError = '';
let sentToday = 0;
let sentThisHour = 0;
let proactiveSentToday = 0;
let lastProactiveStatus = 'idle';
let lastProactiveAt = '';
let historyImportedTotal = 0;
let lastHistorySyncAt = '';
let reconnectTimer = null;
let campaignBusy = false;
let proactiveBusy = false;
let queueBusy = false;
let historyImportBusy = false;
const historyImportQueue = [];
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

function getOwnerCommandKind(text) {
  if (isOwnerReportCommand(text)) return 'report';
  const s = whatsappAi.normalizeArabic(text).replace(/[!.,؟?،/]+/g, ' ').trim();
  if (!s || s.length > 48) return null;
  if (/^(?:تنبيهات|التنبيهات|اشعارات|الاشعارات|alerts?)$/.test(s)) return 'alerts';
  if (/^(?:خصومات|الخصومات|تخفيضات|التخفيضات|discounts?)$/.test(s)) return 'discounts';
  if (/^(?:حاله|حالة|الحاله|الحالة|حاله البوت|حالة البوت|status)$/.test(s)) return 'status';
  if (/^(?:مبادره تشغيل|تشغيل المبادره|شغل المبادره|تفعيل المبادره|autopilot on)$/.test(s)) return 'proactive_on';
  if (/^(?:مبادره ايقاف|ايقاف المبادره|وقف المبادره|تعطيل المبادره|autopilot off)$/.test(s)) return 'proactive_off';
  if (/^(?:مبادره|المبادره|تقرير المبادره|حاله المبادره|autopilot)$/.test(s)) return 'proactive_status';
  if (/^(?:معلومات|المعلومات|تعليمات|التعليمات|قواعد|القواعد|notes?)$/.test(s)) return 'teach_list';
  if (/^(?:اوامر|أوامر|الاوامر|الأوامر|مساعده|مساعدة|help)$/.test(s)) return 'help';
  return null;
}

function normalizeDigits(str) {
  return String(str || '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
}

function parseOwnerCommand(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;

  // Delete taught note: "مسح معلومة 5" / "حذف قاعدة 5" / "امسح معلومه ٥" / "delete note 5"
  const rawAscii = normalizeDigits(raw);
  const delMatch = rawAscii.match(/^(?:مسح|امسح|حذف|احذف|الغي|إلغاء|الغاء|delete|remove)\s+(?:معلوم[ةه]|قاعد[ةه]|تعليم[ةه]|ملاحظ[ةه]|note)\s*#?(\d{1,9})\s*$/i);
  if (delMatch) {
    return { kind: 'teach_delete', payload: Number(delMatch[1]) };
  }

  // Teach new note: "علّم: ..." / "علم البوت: ..." / "معلومة: ..." / "احفظ: ..." / "قاعدة: ..." / "teach: ..."
  const teachMatch = raw.match(/^(?:علّ?م(?:\s+البوت)?|معلوم[ةه]|احفظ|قاعد[ةه]|تعليم|ملاحظ[ةه]|teach)\s*(?:[:\-–—]\s*|\s+)([\s\S]{3,500})$/i);
  if (teachMatch) {
    const note = String(teachMatch[1] || '').trim();
    if (note.length >= 3) {
      return { kind: 'teach_add', payload: note.slice(0, 500) };
    }
  }

  const channel = channelCommands.parseCommand(raw);
  if (channel) return channel;
  const campaign = whatsappAi.normalizeArabic(raw).match(/^(?:(?:ممكن|عايز|عاوز)\s+)?(?:(?:اعمل(?:لي|ي)?|انشئ|انشي|جهز(?:لي)?|اكتب(?:لي)?|حضّر|حضر|نجهز|نعمل)\s+)?(?:لي\s+)?(?:حمله|حملات|اعلان)(?:\s+(?:اعلانيه|تسويقيه|واتساب))?(?:[\s:،-]+(.{1,180}))?[؟?!]*$/u);
  if (campaign) return {kind:'campaign_draft',payload:campaign[1] || ''};

  const kind = getOwnerCommandKind(raw);
  return kind ? { kind, payload: null } : null;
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
    try { activeAuthStore?.close(); activeAuthStore = null; } catch {}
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

const operations=require('./operations.cjs');
let lastHeartbeat=Date.now(),lastHealthy=Date.now(),opsBusy=false;
function checkWorkerHealth(){
  const now=Date.now();
  if(connectionState!=='reconnecting')lastHealthy=now;
  const reason=operations.restartReason(connectionState,now-lastHealthy,now-lastHeartbeat,relinkInProgress);
  if(!reason)return;
  const marker=path.join(AUTH_DIR,'.last-watchdog-restart');
  try{
    if(fs.existsSync(marker)&&now-fs.statSync(marker).mtimeMs<1800000)return;
    fs.writeFileSync(marker,reason);
  }catch{logger.warn('watchdog_marker_unavailable');return;}
  logger.error({reason},'watchdog_restart');
  process.exit(1);
}
async function scheduledOperations(){
  if(opsBusy||!sock||connectionState!=='connected'||relinkInProgress)return;
  const client=sock;
  opsBusy=true;
  try{
    await operations.processJob({
      rpc:db.workerRpc,normalize:antiban.normalizePhone,sign:whatsappAi.signedReply,
      busy:phone=>phone===connectedPhone||pendingInbound.has(phone)||inFlightPhones.has(phone),
      send:async(phone,text)=>{
        if(client!==sock||connectionState!=='connected')throw Error('socket_changed');
        const sent=await client.sendMessage(phone+'@s.whatsapp.net',{text});
        trackWorkerSentId(sent?.key?.id);
        sentToday++;sentThisHour++;
        return sent?.key?.id||'';
      }
    });
  }catch{logger.warn('scheduled_operation_failed');}
  finally{opsBusy=false;}
}
// A stale product page silently selects a different plan when the requested tier is hidden.
// Keep checkout on a single origin until the primary page advertises the same offer.
let capcutOrigin='',capcutCheckUntil=0;
async function capcutCheckoutLinks(text,fetcher=fetch){
  const primary='https://master-pi-six.vercel.app',path='/products/capcut-pro.html';
  if(!text.includes(primary+path+'?plan=1'))return text;
  if(Date.now()>=capcutCheckUntil){
    let current=false;
    try{
      const res=await fetcher(primary+path,{signal:AbortSignal.timeout(2200),redirect:'error'});
      current=res.ok&&(await res.text()).includes('شهر — حوالي 500 كريدت (جهازين)');
    }catch{}
    capcutOrigin=current?primary:'https://ahmedbro0852-dot.github.io/master';
    capcutCheckUntil=Date.now()+300000;
  }
  return text.replaceAll(primary+path,capcutOrigin+path).replaceAll(primary+'/cart.html',capcutOrigin+'/cart.html');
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
    lastHeartbeat=Date.now();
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
  if (message.documentWithCaptionMessage?.message) return extractBaileysText(message.documentWithCaptionMessage.message);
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

function extractMediaAttachment(message) {
  if (!message || typeof message !== 'object') return null;
  if (message.ephemeralMessage?.message) return extractMediaAttachment(message.ephemeralMessage.message);
  if (message.documentWithCaptionMessage?.message) return extractMediaAttachment(message.documentWithCaptionMessage.message);
  if (message.viewOnceMessage || message.viewOnceMessageV2) return null;
  if (message.audioMessage) return { kind: 'audio', media: message.audioMessage };
  if (message.imageMessage) return { kind: 'image', media: message.imageMessage };
  if (message.documentMessage && /^image\/(?:jpeg|jpg|png|webp|gif|heic|heif)/i.test(String(message.documentMessage.mimetype || ''))) {
    return { kind: 'image', media: message.documentMessage };
  }
  return null;
}

function registerLidMapping(lid, rawPhoneOrJid) {
  const cleanLid = String(lid || '').trim();
  if (!cleanLid || !cleanLid.endsWith('@lid')) return null;
  const raw = String(rawPhoneOrJid || '').trim();
  if (!raw || raw.endsWith('@lid') || raw.endsWith('@g.us')) return null;
  const phone = antiban.normalizePhone(raw.split('@')[0].split(':')[0]);
  if (!phone) return null;
  lidToPhoneMap.set(cleanLid, phone);
  if (lidToPhoneMap.size > 10000) {
    const first = lidToPhoneMap.keys().next().value;
    if (first) lidToPhoneMap.delete(first);
  }
  return phone;
}

async function resolveSenderPhone(sockInstance, msg) {
  const candidates = [
    msg?.key?.senderPn,
    msg?.key?.remoteJidAlt,
    msg?.key?.participantAlt,
    msg?.key?.remoteJid
  ];
  const jid = String(msg?.key?.remoteJid || '');
  for (const raw of candidates) {
    if (!raw || String(raw).endsWith('@lid') || String(raw).endsWith('@g.us')) continue;
    const phone = antiban.normalizePhone(String(raw).split('@')[0].split(':')[0]);
    if (phone) {
      if (jid.endsWith('@lid')) registerLidMapping(jid, phone);
      return phone;
    }
  }
  if (jid.endsWith('@lid')) {
    const cached = lidToPhoneMap.get(jid);
    if (cached) return cached;
    if (sockInstance?.signalRepository?.lidMapping?.getPNForLID) {
      try {
        const pn = await sockInstance.signalRepository.lidMapping.getPNForLID(jid);
        const phone = antiban.normalizePhone(String(pn || '').split('@')[0].split(':')[0]);
        if (phone) {
          registerLidMapping(jid, phone);
          return phone;
        }
      } catch {
        // ignore mapping miss
      }
    }
  }
  return null;
}

const pendingInbound = new Map();
const inFlightPhones = new Set();
const recentMediaSummaries = new Map();
const activeMediaJobs = new Map();
const MEDIA_CONTEXT_TTL_MS = 180000;
const DEBOUNCE_MS = Math.max(500, Number(process.env.WA_REPLY_DEBOUNCE_MS || 5000));

function trackMediaJob(phone, promise) {
  if (!phone || !promise) return;
  let set = activeMediaJobs.get(phone);
  if (!set) {
    set = new Set();
    activeMediaJobs.set(phone, set);
  }
  set.add(promise);
  Promise.resolve(promise).finally(() => {
    const cur = activeMediaJobs.get(phone);
    if (!cur) return;
    cur.delete(promise);
    if (!cur.size) activeMediaJobs.delete(phone);
  });
}

async function awaitActiveMediaJobs(phone, timeoutMs = 12000) {
  const set = activeMediaJobs.get(phone);
  if (!set || !set.size) return;
  await Promise.race([
    Promise.allSettled([...set]),
    sleep(timeoutMs)
  ]);
}

function rememberMediaSummary(phone, { summary, externalId = '', kind = 'image' } = {}) {
  const clean = String(summary || '').trim();
  if (!phone || !clean) return;
  recentMediaSummaries.set(phone, {
    summary: clean,
    externalId: String(externalId || ''),
    kind,
    at: Date.now(),
    replied: false
  });
  if (recentMediaSummaries.size > 500) {
    const cutoff = Date.now() - MEDIA_CONTEXT_TTL_MS * 2;
    for (const [k, v] of recentMediaSummaries) {
      if (!v || v.at < cutoff) recentMediaSummaries.delete(k);
    }
  }
}

function shouldAttachRecentMedia(combinedText, recent, now = Date.now()) {
  if (!recent?.summary || !combinedText) return false;
  if (now - Number(recent.at || 0) > MEDIA_CONTEXT_TTL_MS) return false;
  const probe = recent.summary.slice(0, 40);
  if (probe && combinedText.includes(probe)) return false;
  if (!recent.replied) return true;
  return /(?:العرض|الصور[ةه]|الاسكرين|سكرين|بكام ده|بكام دي|سعره|سعرها|محتاج ده|محتاج دي|محتاج العرض|عايز العرض|عايز ده|عايز دي|التفاصيل|متاح\??|الايصال|الإيصال|التحويل|الفاتور[ةه])/i.test(combinedText);
}

function mergeRecentMediaContext(combinedText, recent, now = Date.now()) {
  if (!shouldAttachRecentMedia(combinedText, recent, now)) {
    return { text: combinedText, attached: false };
  }
  return {
    text: `${recent.summary}\n${combinedText}`,
    attached: true
  };
}
const turns = new Map();
function advanceTurn(phone, human=false) {
  const token=Symbol();
  turns.set(phone,token);
  if (human) {
    clearTimeout(pendingInbound.get(phone)?.timer);
    pendingInbound.delete(phone);
  }
  setTimeout(()=>{if (turns.get(phone)===token) turns.delete(phone);},180000).unref();
  return token;
}
function stillCurrent(phone,token,context) {
  return turns.get(phone)===token && context?.settings?.bot_enabled!==false &&
    !['assisted','meta_cloud'].includes(context?.settings?.channel_mode) && !context?.contact?.ai_paused &&
    !context?.customer_context?.credit_control?.block_bot_reply &&
    context?.recent_messages?.at(-1)?.role==='user';
}

function formatOwnerReport(radar, alertsSummary = null) {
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
  if (alertsSummary && Number.isFinite(Number(alertsSummary.open_count))) {
    lines.push(`• تنبيهات مفتوحة من البوت: *${Number(alertsSummary.open_count)}* 🚨`);
  }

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
  lines.push('', 'أوامر سريعة هنا: *تقرير* · *تنبيهات* · *خصومات* · *حالة*', 'لوحة التحكم: https://master-pi-six.vercel.app/whatsapp-admin.html ✨');
  return lines.join('\n').slice(0, 3800);
}

function formatOwnerAlertsList(data) {
  const alerts = Array.isArray(data?.alerts) ? data.alerts : [];
  if (!alerts.length) return '✅ مفيش تنبيهات مفتوحة حاليًا — كل المحادثات تحت السيطرة.';
  const lines = [`🚨 *آخر تنبيهات الموظف الآلي* (مفتوح: ${Number(data?.open_count || alerts.length)})`, ''];
  for (const a of alerts.slice(0, 8)) {
    const meta = whatsappAi.salesPolicy.ALERT_META[a.kind] || { emoji: '🔔', label: a.kind };
    const statusMark = a.resolved ? '✅' : '🔴';
    lines.push(`${statusMark} ${meta.emoji} *${meta.label}* — ${a.display_name || a.phone} (+${a.phone})`);
    if (a.summary) lines.push(`   ${String(a.summary).slice(0, 140)}`);
  }
  return lines.join('\n').slice(0, 3600);
}

function formatDiscountOffersList(data) {
  const offers = Array.isArray(data?.offers) ? data.offers : [];
  if (!offers.length) return '🏷️ البوت لسه مأصدرش أي خصومات خاصة (الحد الأقصى 10% وبشروط ذكية).';
  const lines = ['🏷️ *آخر الخصومات الخاصة اللي أصدرها البوت* (حد أقصى 10%)', ''];
  for (const o of offers.slice(0, 8)) {
    lines.push(`• +${o.phone} — *${o.pct}%* على ${o.plan_label || o.product_id}`);
  }
  return lines.join('\n').slice(0, 3600);
}

function formatProactiveSummary(summary) {
  const s = summary || {};
  const modeLabels = {
    forgotten_chat: 'شات قديم منسي',
    renewal: 'تذكير تجديد',
    unpaid_or_lead: 'متابعة طلب/عميل',
    smart_offer: 'عرض مخصص'
  };
  const lines = [
    '🚀 *حالة نظام المبادرة التلقائية — MASTER STORE*',
    '• المبادرة للي بعتوا رسالة خلال آخر ٧ أيام بس.',
    `• الحالة: *${s.enabled ? 'شغّال تلقائي ✅' : 'متوقف ⏸️'}*${s.pause_reason ? ` (${s.pause_reason})` : ''}`,
    `• المرسَل اليوم: *${Number(s.sent_today || 0)}* من *${Number(s.daily_cap || 4)}* رسائل`,
    `• المرسَل آخر 7 أيام: *${Number(s.sent_last_7d || 0)}*`,
    `• مواعيد الإرسال: من *${Number(s.window_start ?? 11)}:00* إلى *${Number(s.window_end ?? 21)}:00* بتوقيت القاهرة`,
    `• فاصل الأمان: *${Number(s.min_gap_min || 25)} دقيقة* بين كل رسالة · وتهدئة *${Number(s.cooldown_days || 7)} أيام* لنفس العميل`
  ];
  const recent = Array.isArray(s.recent) ? s.recent.slice(0, 5) : [];
  if (recent.length) {
    lines.push('', '📋 *آخر مبادرات البوت:*');
    for (const r of recent) {
      const icon = r.status === 'sent' ? '✅' : r.status === 'skipped' ? '⏭️' : r.status === 'claimed' ? '⏳' : '⚠️';
      lines.push(`${icon} ${modeLabels[r.mode] || r.mode} — ${r.customer_name || r.phone} (+${r.phone})${r.product_name ? ` · ${r.product_name}` : ''}`);
    }
  }
  lines.push('', 'أوامر التحكم: *مبادرة تشغيل* · *مبادرة إيقاف* · *مبادرة*');
  return lines.join('\n').slice(0, 3600);
}

function formatOwnerNotesList(data) {
  const notes = Array.isArray(data?.notes) ? data.notes : [];
  if (!notes.length) {
    return [
      '🧠 *قائمة تعليمات البوت فارغة حاليًا.*',
      '',
      'لتعليم البوت أي معلومة أو قاعدة جديدة ابعت هنا:',
      '*علّم: اكتب المعلومة هنا*',
      'مثال: *علّم: اشتراك كلود غير متوفر حاليًا ونرشح مكانه ChatGPT Plus أو Cursor*'
    ].join('\n');
  }
  const lines = [`🧠 *تعليمات ومعلومات البوت المحفوظة (${notes.length}):*`, ''];
  for (const n of notes.slice(0, 20)) {
    lines.push(`*#${n.id}* — ${String(n.note || '').slice(0, 180)}`);
  }
  lines.push('', '• لإضافة معلومة: *علّم: النص*', '• لحذف معلومة: *مسح معلومة الرقم* (مثال: مسح معلومة ' + notes[0].id + ')');
  return lines.join('\n').slice(0, 3800);
}

function formatOwnerHelpMenu() {
  return [
    '⚡ *أوامر التحكم وتعليم بوت MASTER STORE*',
    '',
    '🧠 *تعليم البوت مباشرة من واتساب:*',
    '• *علّم: [النص]* ← يحفظ المعلومة ويلتزم بيها مع كل العملاء',
    '• *معلومات* ← يعرض كل المعلومات والقواعد اللي علمتهاله',
    '• *مسح معلومة [رقم]* ← يحذف معلومة برقمها',
    '',
    '• *اعمل حملة لكاب كات* ← مسودة إعلان بالسعر الحالي ورابط لمراجعة الجمهور قبل الإرسال',
    '• *حالة القناة* ← فحص صلاحية النشر في قناة العروض',
    '• *عرض القناة كاب كات* ← معاينة منشور قبل تأكيد النشر أو إلغائه',
    '📊 *المتابعة والتحكم:*',
    '• *حالة* ← حالة الاتصال والذكاء الاصطناعي والأرشيف',
    '• *تقرير* ← العملاء اللي عليهم فلوس والمحادثات المنسية',
    '• *تنبيهات* ← آخر التنبيهات المفتوحة (إيصالات/طلبات خاصة)',
    '• *خصومات* ← آخر الخصومات اللي البوت منحها',
    '• *مبادرة* / *مبادرة تشغيل* / *مبادرة إيقاف* ← التحكم في المبادرة التلقائية',
    '',
    'لوحة التحكم: https://master-pi-six.vercel.app/whatsapp-admin.html ✨'
  ].join('\n');
}

async function handleSelfChatCommand(sockInstance, remoteJid, cmdOrKind, actorPhone = '') {
  const cmd = typeof cmdOrKind === 'string' ? { kind: cmdOrKind, payload: null } : (cmdOrKind || {});
  const cmdKind = cmd.kind;
  try {
    let text = '';
    if (cmdKind === 'help') {
      text = formatOwnerHelpMenu();
    } else if (cmdKind?.startsWith('channel_')) {
      text = await offersChannel.handle(sockInstance,actorPhone,cmd);
    } else if (cmdKind === 'campaign_draft') {
      text = await whatsappAi.ownerCampaignDraft(cmd.payload);
    } else if (cmdKind === 'teach_add') {
      const res = await db.workerRpc('add_owner_note', {
        note: String(cmd.payload || ''),
        category: 'general',
        source: 'whatsapp',
        phone: actorPhone || connectedPhone || ''
      });
      if (res?.ok) {
        text = [
          `✅ *تم تعليم البوت وحفظ المعلومة #${res.id}*${res.duplicate ? ' (موجودة مسبقًا وتم تحديثها)' : ''}`,
          `📝 "${res.note}"`,
          '',
          `إجمالي التعليمات الفعّالة: *${Number(res.active_count || 1)}*`,
          'لعرض كل المعلومات ابعت *معلومات* · ولحذفها ابعت *مسح معلومة ' + res.id + '*'
        ].join('\n');
      } else if (res?.error === 'secret_rejected') {
        text = '⚠️ تم رفض حفظ الرسالة لأنها تحتوي على مفتاح API أو بيانات سرية — ممنوع تخزين أسرار في تعليمات البوت.';
      } else {
        text = '⚠️ اكتب المعلومة بشكل واضح بعد كلمة *علّم:* (3 حروف على الأقل). مثال:\n*علّم: التفعيل الفوري متاح يوميًا من 11 صباحًا لـ 11 مساءً*';
      }
    } else if (cmdKind === 'teach_list') {
      const data = await db.workerRpc('list_owner_notes', {});
      text = formatOwnerNotesList(data);
    } else if (cmdKind === 'teach_delete') {
      const res = await db.workerRpc('delete_owner_note', { id: cmd.payload });
      text = res?.deleted
        ? `🗑️ تم مسح المعلومة *#${cmd.payload}* بنجاح.\n\n` + formatOwnerNotesList(res)
        : `⚠️ لم أجد معلومة فعّالة برقم *#${cmd.payload}*. ابعت *معلومات* لعرض الأرقام المتاحة.`;
    } else if (cmdKind === 'report') {
      const [radar, alertsData] = await Promise.all([
        db.workerRpc('followup_radar', { stale_hours: 2, limit: 8 }),
        db.workerRpc('list_owner_alerts', { only_open: true, limit: 5 }).catch(() => null)
      ]);
      text = formatOwnerReport(radar, alertsData);
    } else if (cmdKind === 'alerts') {
      const data = await db.workerRpc('list_owner_alerts', { only_open: false, limit: 8 });
      text = formatOwnerAlertsList(data);
    } else if (cmdKind === 'discounts') {
      const data = await db.workerRpc('list_discount_offers', { limit: 8 });
      text = formatDiscountOffersList(data);
    } else if (cmdKind === 'proactive_status') {
      const data = await db.workerRpc('proactive_summary', {});
      text = formatProactiveSummary(data);
    } else if (cmdKind === 'proactive_on') {
      const data = await db.workerRpc('set_proactive_enabled', { enabled: true });
      text = '✅ تم تشغيل *المبادرة التلقائية* بنجاح.\n\n' + formatProactiveSummary(data);
    } else if (cmdKind === 'proactive_off') {
      const data = await db.workerRpc('set_proactive_enabled', { enabled: false, reason: 'تم الإيقاف من واتساب' });
      text = '⏸️ تم إيقاف *المبادرة التلقائية* مؤقتًا.\n\n' + formatProactiveSummary(data);
    } else if (cmdKind === 'status') {
      const chain = whatsappAi.resolveProviderChain('hybrid', process.env, '');
      const models = chain.map(p => `${p.name}:${p.model}`).join(' → ') || 'catalog_only';
      const [stats, pro, notesRes] = await Promise.all([
        db.workerRpc('history_stats', {}).catch(() => null),
        db.workerRpc('proactive_summary', {}).catch(() => null),
        db.workerRpc('list_owner_notes', {}).catch(() => null)
      ]);
      const historyLine = stats
        ? `• الشاتات المحفوظة: *${Number(stats.threads || 0)}* محادثة · *${Number(stats.messages || 0)}* رسالة (مستورد: ${Number(stats.imported_messages || 0)} · ردودك اليدوية: ${Number(stats.human_replies || 0)})`
        : `• رسائل مستوردة منذ التشغيل: ${historyImportedTotal}`;
      const proLine = pro
        ? `• المبادرة التلقائية: *${pro.enabled ? 'شغالة ✅' : 'متوقفة ⏸️'}* (${Number(pro.sent_today || 0)}/${Number(pro.daily_cap || 4)} اليوم · ${Number(pro.window_start ?? 11)}ص–${Number(pro.window_end ?? 21)}م القاهرة)`
        : `• المبادرة التلقائية: ${lastProactiveStatus}`;
      const notesCount = Array.isArray(notesRes?.notes) ? notesRes.notes.length : 0;
      text = [
        '⚡ *حالة موظف MASTER STORE الآلي*',
        `• الاتصال: *${connectionState}* (+${connectedPhone || '—'})`,
        `• سلسلة الذكاء الاصطناعي: ${models}`,
        historyLine,
        proLine,
        `• تعليمات الإدارة المحفوظة: *${notesCount}* (ابعت *أوامر* لعرض كل الأوامر)`,
        `• آخر خطأ: ${lastError || 'لا يوجد ✅'}`,
        `• حملات اليوم / الساعة: ${sentToday} / ${sentThisHour}`
      ].join('\n');
    }
    if (!text) return;
    const sent = await sockInstance.sendMessage(remoteJid, { text });
    trackWorkerSentId(sent?.key?.id);
  } catch (err) {
    logger.warn({ err: err?.message, cmdKind }, 'owner_command_failed');
  }
}

async function sendOwnerAlerts({ sockInstance, settings, phone, displayName, customerMessage, botReply, alerts = [], discountDecision = null }) {
  if (!Array.isArray(alerts) || !alerts.length) return;
  const ownerPhone = antiban.normalizePhone(settings?.owner_phone || process.env.WA_OWNER_PHONE || connectedPhone);
  const alertsEnabled = settings?.owner_alerts_enabled !== false;
  const freshAlerts = [];

  for (const alert of alerts.slice(0, 3)) {
    const dedupMinutes = alert.kind === 'payment' || alert.kind === 'discount_granted' ? 5 : 20;
    try {
      const logged = await db.workerRpc('log_owner_alert', {
        phone,
        display_name: displayName || '',
        kind: alert.kind,
        severity: alert.severity || 'medium',
        summary: alert.summary || '',
        customer_message: customerMessage || '',
        bot_reply: botReply || '',
        discount_pct: alert.kind === 'discount_granted' ? Number(discountDecision?.pct || 0) : 0,
        delivered: false,
        dedup_minutes: dedupMinutes,
        metadata: { plan_label: discountDecision?.planLabel || '' }
      });
      if (!logged?.deduplicated) freshAlerts.push({ ...alert, id: logged?.alert_id || null });
    } catch (err) {
      logger.warn({ err: err?.message, kind: alert.kind }, 'log_owner_alert_failed');
      freshAlerts.push(alert);
    }
  }

  if (!alertsEnabled || !freshAlerts.length || !ownerPhone || !sockInstance) return;
  if (ownerPhone === phone) return;

  try {
    const alertText = whatsappAi.salesPolicy.formatOwnerAlertMessage({
      alerts: freshAlerts,
      phone,
      displayName,
      customerMessage,
      botReply
    });
    if (!alertText) return;
    const ownerJid = `${ownerPhone}@s.whatsapp.net`;
    const sent = await sockInstance.sendMessage(ownerJid, { text: alertText });
    trackWorkerSentId(sent?.key?.id);
    const alertIds = freshAlerts.map(a => a.id).filter(Boolean);
    if (alertIds.length) {
      await db.workerRpc('mark_owner_alert_delivery', { ids: alertIds, delivered: true, error: '' }).catch(() => {});
    }
    logger.info({ phone, ownerPhone, kinds: freshAlerts.map(a => a.kind) }, 'Sent owner WhatsApp alert');
  } catch (err) {
    const alertIds = freshAlerts.map(a => a.id).filter(Boolean);
    if (alertIds.length) {
      await db.workerRpc('mark_owner_alert_delivery', { ids: alertIds, delivered: false, error: String(err?.message || 'send_owner_alert_failed').slice(0, 280) }).catch(() => {});
    }
    logger.warn({ err: err?.message, ownerPhone }, 'send_owner_alert_failed');
  }
}

function registerHistoryWaiter(phone, timeoutMs = 3200) {
  if (!phone) return Promise.resolve(false);
  const existing = historySyncWaiters.get(phone);
  if (existing) return existing.promise;
  let resolveFn;
  let timer;
  const promise = new Promise(resolve => {
    resolveFn = val => {
      clearTimeout(timer);
      if (historySyncWaiters.get(phone)?.promise === promise) {
        historySyncWaiters.delete(phone);
      }
      resolve(val);
    };
    timer = setTimeout(() => resolveFn(false), timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
  historySyncWaiters.set(phone, { promise, resolve: resolveFn });
  return promise;
}

function notifyHistoryWaiters(phones = []) {
  for (const p of phones) {
    const waiter = historySyncWaiters.get(p);
    if (waiter) waiter.resolve(true);
  }
}

function archivedBody(message){
  if(!message||message.viewOnceMessage||message.viewOnceMessageV2||message.viewOnceMessageV2Extension)return '';
  if(message.ephemeralMessage?.message)return archivedBody(message.ephemeralMessage.message);
  if(message.documentWithCaptionMessage?.message)return archivedBody(message.documentWithCaptionMessage.message);
  const text=extractBaileysText(message).trim();
  if(text&&text!=='[رسالة مرفقة]')return text;
  for(const [key,label] of Object.entries({imageMessage:'صورة',audioMessage:'رسالة صوتية',videoMessage:'فيديو',documentMessage:'ملف',stickerMessage:'ملصق'})){
    if(message[key])return '['+label+' مؤرشف بدون محتوى المرفق]';
  }
  return '';
}

let archiveBusy=false,archiveAfter=0;
async function pullOlderChats(){
  const client=sock;
  if(archiveBusy||historyImportBusy||connectionState!=='connected'||!connectedPhone||relinkInProgress||
    !client?.fetchMessageHistory||Date.now()<archiveAfter)return;
  archiveBusy=true;
  try{
    const job=await db.workerRpc('archive_next',{worker_id:WORKER_ID,self:connectedPhone});
    if(!job?.anchor){archiveAfter=Date.now()+180000;return;}
    const {phone,remoteJid,id,fromMe,ts,anchor}=job;
    if(client!==sock||!phone||phone===connectedPhone||!id||!ts||!remoteJid)return;
    if(remoteJid.endsWith('@lid'))registerLidMapping(remoteJid,phone);
    historyFetchAttempted.set(phone,Date.now());
    let ok=false;
    try{
      await client.fetchMessageHistory(50,{remoteJid,id,fromMe},Number(ts));
      ok=true;
    }finally{await db.workerRpc('archive_result',{phone,anchor,ok});}
  }catch{archiveAfter=Date.now()+60000;logger.warn('archive_request_failed');}
  finally{archiveBusy=false;}
}

async function runSingleHistoryImport({ sockInstance, rawMessages = [], maxCount = 5000, rpcFn = db.workerRpc }) {
  if (!Array.isArray(rawMessages) || !rawMessages.length) return { inserted: 0, touchedPhones: [] };
  let totalInserted = 0;
  const touchedPhones = new Set();


  const sorted = [...rawMessages]
    .filter(m => m?.message && m?.key?.remoteJid)
    .sort((a, b) => extractMsgTimestampSec(b) - extractMsgTimestampSec(a));


  const prepared = [];
  for (const msg of sorted) {
    const remoteJid = String(msg.key?.remoteJid || '');
    if (!/^\d+(?::\d+)?@(?:lid|s\.whatsapp\.net)$/.test(remoteJid))continue;
    const msgId = String(msg.key?.id || '');
    if (!msgId || workerSentIds.has(msgId) || !msg.messageTimestamp)continue;
    const text = archivedBody(msg.message);
    if (!text) continue;

    const phone = await resolveSenderPhone(sockInstance, msg);
    if (!phone || (connectedPhone && phone === connectedPhone)) continue;

    const tsSec = extractMsgTimestampSec(msg);
    const cachedName = contactNameCache.get(remoteJid) || contactNameCache.get(phone) || '';
    const pushName = !msg.key?.fromMe ? String(msg.pushName || '').trim() : '';
    touchedPhones.add(phone);
    prepared.push({
      phone,
      display_name: (pushName || cachedName).slice(0, 120),
      channel: 'baileys',
      direction: msg.key?.fromMe ? 'outbound' : 'inbound',
      reply_mode: msg.key?.fromMe ? 'human' : null,
      external_id: msgId,
      body: text.slice(0, 8000),
      message_ts: tsSec,
      metadata: { remote_jid: remoteJid, imported: true,
        history_stop: !msg.key.fromMe && whatsappAi.isOptOutMessage(text) }
    });
  }

  const batchSize=Math.min(200,Math.max(1,Math.floor(maxCount)||200));
  for (let i = 0; i < prepared.length; i += batchSize) {
    const chunk = prepared.slice(i, i + batchSize);
    let res;
    for(let retry=0;retry<3;retry++){
      try{res=await rpcFn('import_history',{messages:chunk});break;}
      catch(e){if(retry===2)throw e;await sleep(1000*(retry+1));}
    }
    totalInserted += Number(res?.inserted || 0);
  }
  if (totalInserted > 0) {
    historyImportedTotal += totalInserted;
    lastHistorySyncAt = new Date().toISOString();
    archiveAfter=0;
    logger.info({ totalInserted, phones: touchedPhones.size }, 'Imported historical WhatsApp messages into CRM');
  }
  notifyHistoryWaiters([...touchedPhones]);

  return { inserted: totalInserted, touchedPhones: [...touchedPhones] };
}

async function drainHistoryImportQueue() {
  if (historyImportBusy) return;
  historyImportBusy = true;
  try {
    while (historyImportQueue.length) {
      const job = historyImportQueue.shift();
      try {
        const res = await runSingleHistoryImport(job);
        job.resolve(res);
      } catch (err) {
        logger.warn({ err: err?.message }, 'history_import_error');
        job.resolve({ inserted: 0, error: err?.message });
      }
    }
  } finally {
    historyImportBusy = false;
  }
}

function enqueueHistoryImport(sockInstance, rawMessages = [], maxCount = 5000, rpcFn = db.workerRpc) {
  if (!Array.isArray(rawMessages) || !rawMessages.length) {
    return Promise.resolve({ inserted: 0, touchedPhones: [] });
  }
  return new Promise(resolve => {
    historyImportQueue.push({ sockInstance, rawMessages, maxCount, rpcFn, resolve });
    drainHistoryImportQueue();
  });
}

async function importHistoryMessages(sockInstance, rawMessages = [], maxCount = 5000) {
  return enqueueHistoryImport(sockInstance, rawMessages, maxCount);
}

async function flushInboundBatch(sockInstance, phone) {
  if (inFlightPhones.has(phone)) return;
  const entry = pendingInbound.get(phone);
  if (!entry) return;
  const expected=entry.token;
  const [resolved] = await Promise.all([
    Promise.all(entry.texts),
    awaitActiveMediaJobs(phone, 12000),
    entry.historyWait ? entry.historyWait.catch(() => false) : Promise.resolve(false)
  ]);
  if (entry.token!==expected || turns.get(phone)!==expected) return;
  pendingInbound.delete(phone);
  entry.texts=resolved;
  inFlightPhones.add(phone);

  try {
    const isOptOut = entry.texts.some(t=>whatsappAi.isOptOutMessage(t));
    const handoffText = entry.texts.find(t=>whatsappAi.isHandoffRequest(t));
    let baseText = isOptOut ? 'ايقاف' : handoffText || entry.texts.join('\n').trim().slice(0, 1200);
    const recentMedia = recentMediaSummaries.get(phone) || null;
    let usedRecentMedia = false;
    let onlyUnanalyzedMedia = entry.texts.every(t => t === '[رسالة مرفقة]');
    if (onlyUnanalyzedMedia && recentMedia && !recentMedia.replied && Date.now() - recentMedia.at < MEDIA_CONTEXT_TTL_MS) {
      baseText = recentMedia.summary;
      onlyUnanalyzedMedia = false;
      usedRecentMedia = true;
    }
    let combinedText = baseText;
    if (!isOptOut && !handoffText && !onlyUnanalyzedMedia && recentMedia) {
      const merged = mergeRecentMediaContext(baseText, recentMedia);
      combinedText = merged.text.slice(0, 1600);
      if (merged.attached || (recentMedia.summary && combinedText.includes(recentMedia.summary.slice(0, 40)))) {
        usedRecentMedia = true;
      }
    }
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
    if (!combinedText || settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused || inbound?.customer_context?.credit_control?.block_bot_reply) {
      return;
    }
    if (!stillCurrent(phone,entry.token,inbound)) return;

    const recentMessages = Array.isArray(inbound?.recent_messages) ? inbound.recent_messages : [];
    const displayName = String(contact?.display_name || inbound?.customer_context?.displayName || '').trim();
    let reply;
    if (onlyUnanalyzedMedia) {
      const recentUserText = recentMessages
        .filter(m => m && m.role === 'user')
        .slice(-4)
        .map(m => String(m.content || ''))
        .join(' ');
      const looksLikeReceipt = /(?:ايصال|إيصال|حولت|تحويل|دفعت|فودافون|انستا|instapay|طلب|receipt|paid|transfer|سكرين)/i.test(recentUserText);
      reply = {
        text: looksLikeReceipt
          ? 'وصلني المرفق. لو ده إيصال دفع، تأكيد التحويل محتاج مراجعة من الإدارة.'
          : 'وصلني المرفق يا فندم 👍 لو دي صورة تحويل فهي محتاجة مراجعة من الإدارة، ولو استفسار عن اشتراك اكتبلي اسمه هنا وهأرد عليك حالًا ✨',
        replyMode: 'system',
        provider: 'local',
        model: 'media_notice',
        intent: looksLikeReceipt ? 'payment_receipt_media' : 'media_notice',
        leadProductId: null,
        hasCheckoutLink: false,
        setOptOut: false,
        setHandoff: false,
        ownerAlerts: [{
          kind: 'payment',
          severity: 'high',
          summary: looksLikeReceipt
            ? 'العميل بعت صورة إيصال/تحويل بعد كلامه عن الدفع — محتاج مراجعة وتفعيل'
            : 'العميل بعت مرفق على واتساب (محتمل صورة تحويل أو استفسار)'
        }],
        discountDecision: null,
        researchSources: [],
        aiErrors: [],
        latencyMs: 1
      };
    } else {
      reply = await whatsappAi.generateWhatsAppReply({
        readPersonalHistory: db.historyReader(phone, recentMessages),
        text: combinedText,
        history: recentMessages,
        customerContext: inbound?.customer_context || null,
        settings
      });
    }

    if (!reply?.text || reply?.blocked) {
      return;
    }
    reply.text=whatsappAi.signedReply(await capcutCheckoutLinks(reply.text));
    if (Array.isArray(reply.aiErrors) && reply.aiErrors.length) {
      logger.warn({ phone, provider: reply.provider, model: reply.model, aiErrors: reply.aiErrors }, 'wa_ai_provider_errors');
    }

    let sentId = '';
    let deliveryStatus = 'sent';
    try {
      if (lastMsgKey && typeof sockInstance.readMessages === 'function') {
        await sockInstance.readMessages([lastMsgKey]).catch(() => {});
      }
      await sleep(500);
      await sockInstance.presenceSubscribe(remoteJid).catch(() => {});
      await sockInstance.sendPresenceUpdate('composing', remoteJid).catch(() => {});
      await sleep(antiban.typingDelayMs(reply.text));
      const latest=await db.workerRpc('inbound_context',{phone}).catch(()=>null);
      if (!stillCurrent(phone,entry.token,latest)) {
        await sockInstance.sendPresenceUpdate('paused',remoteJid).catch(()=>{});
        return;
      }
      const sent = await sockInstance.sendMessage(remoteJid, { text: reply.text });
      await sockInstance.sendPresenceUpdate('paused', remoteJid).catch(() => {});
      sentId = String(sent?.key?.id || '');
      trackWorkerSentId(sentId);
      if (recentMedia && usedRecentMedia) recentMedia.replied = true;
    } catch (err) {
      deliveryStatus = 'failed';
      lastError = String(err?.message || 'send_failed').slice(0, 300);
    }

    const disc = reply.discountDecision;
    if (disc?.allowed && !disc.reuse && disc.pct > 0) {
      await db.workerRpc('log_discount_offer', {
        phone,
        product_id: reply.leadProductId || '',
        plan_index: 0,
        plan_label: disc.planLabel || '',
        pct: disc.pct,
        base_price_egp: disc.basePrice || 0,
        offered_price_egp: disc.offeredPrice || 0,
        round_num: 1,
        score: 0,
        reasons: disc.reasons || []
      }).catch(err => logger.warn({ err: err?.message, phone }, 'log_discount_offer_failed'));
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
      metadata: {
        remote_jid:remoteJid,
        coach: coach.describe(combinedText, reply),
        ai_errors: Array.isArray(reply.aiErrors) ? reply.aiErrors.slice(0, 5) : [],
        research_sources: Array.isArray(reply.researchSources) ? reply.researchSources.slice(0, 5) : [],
        owner_alert_kinds: Array.isArray(reply.ownerAlerts) ? reply.ownerAlerts.map(a => a.kind) : []
      },
      intent: reply.intent,
      lead_product_id: reply.leadProductId || '',
      has_checkout_link: !!reply.hasCheckoutLink,
      set_opt_out: !!reply.setOptOut,
      set_handoff: !!reply.setHandoff
    });

    if (Array.isArray(reply.ownerAlerts) && reply.ownerAlerts.length) {
      await sendOwnerAlerts({
        sockInstance,
        settings,
        phone,
        displayName,
        customerMessage: combinedText,
        botReply: reply.text,
        alerts: reply.ownerAlerts,
        discountDecision: disc
      });
    }
  } finally {
    inFlightPhones.delete(phone);
    const follow = pendingInbound.get(phone);
    if (follow) {
      clearTimeout(follow.timer);
      follow.timer = setTimeout(() => {
        flushInboundBatch(sockInstance, phone).catch(err => logger.warn({ err: err?.message }, 'followup_flush_error'));
      }, 1800);
    }
  }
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
  const mediaInfo = extractMediaAttachment(msg.message);
  const attachment = mediaInfo?.media || null;
  if (attachment && !text) text='[رسالة مرفقة]';
  const phone = await resolveSenderPhone(sockInstance, msg);
  if (!phone || !text) return;

  if (msg.key?.fromMe) {
    if (connectedPhone && phone === connectedPhone) {
      const cmd = parseOwnerCommand(text);
      if (cmd) {
        await handleSelfChatCommand(sockInstance, remoteJid, cmd, phone);
      }
      return;
    }
    advanceTurn(phone,true);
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
  const token=advanceTurn(phone);

  const settings = inbound?.settings || {};
  const ownerPhone = antiban.normalizePhone(settings.owner_phone || process.env.WA_OWNER_PHONE || '');
  if (ownerPhone && ownerPhone !== connectedPhone && phone === ownerPhone) {
    const cmd = parseOwnerCommand(text);
    if (cmd) {
      await handleSelfChatCommand(sockInstance, remoteJid, cmd, phone);
      return;
    }
  }

  let historyWait = null;
  const totalStored = Number(
    inbound?.customer_context?.chat_history_summary?.total_messages
    ?? inbound?.recent_messages?.length
    ?? 0
  );
  if (
    totalStored < 40 &&
    typeof sockInstance.fetchMessageHistory === 'function' &&
    (!historyFetchAttempted.has(phone) || Date.now() - historyFetchAttempted.get(phone) > 1800000)
  ) {
    historyFetchAttempted.set(phone, Date.now());

    const oldestAnchor = inbound?.customer_context?.chat_history_summary?.oldest_anchor;
    const useAnchor = oldestAnchor?.external_id && Number(oldestAnchor.ts_sec) > 0 && Number(oldestAnchor.ts_sec) < extractMsgTimestampSec(msg);
    const anchorKey = useAnchor
      ? {
          remoteJid: oldestAnchor.remote_jid || remoteJid,
          id: String(oldestAnchor.external_id),
          fromMe: Boolean(oldestAnchor.from_me)
        }
      : msg.key;
    const anchorTsMs = useAnchor ? Number(oldestAnchor.ts_sec) * 1000 : extractMsgTimestampSec(msg) * 1000;
    historyWait = registerHistoryWaiter(phone, 3200);
    sockInstance.fetchMessageHistory(50, anchorKey, anchorTsMs).catch(() => {
      notifyHistoryWaiters([phone]);
    });
  }

  const contact = inbound?.contact || {};
  if (settings.bot_enabled === false || settings.channel_mode === 'assisted' || settings.channel_mode === 'meta_cloud' || contact.ai_paused || inbound?.customer_context?.credit_control?.block_bot_reply) {
    return;
  }

  const rawFileLen = attachment?.fileLength;
  const fileBytes = typeof rawFileLen?.toNumber === 'function'
    ? rawFileLen.toNumber()
    : Number(rawFileLen?.low ?? rawFileLen ?? 0);
  const safeFileBytes = Number.isFinite(fileBytes) && fileBytes >= 0 ? fileBytes : 0;
  const rawSeconds = Number(attachment?.seconds ?? 0);
  const safeSeconds = Number.isFinite(rawSeconds) && rawSeconds >= 0 ? rawSeconds : 0;
  const shouldAnalyzeMedia = Boolean(
    mediaInfo &&
    attachment &&
    (text === '[رسالة مرفقة]' || mediaInfo.kind === 'image') &&
    !whatsappAi.isHandoffRequest(text) &&
    !whatsappAi.isOptOutMessage(text) &&
    safeFileBytes <= 8388608 &&
    safeSeconds <= 90 &&
    !attachment.viewOnce &&
    settings.ai_provider !== 'catalog_only'
  );

  const preparedText = (async()=>{
  if (shouldAnalyzeMedia) {
    const t0 = Date.now();
    try {
      const {downloadMediaMessage} = await import('@whiskeysockets/baileys');
      const stream = await downloadMediaMessage(
        msg,
        'stream',
        { options: { timeout: 12000 } },
        {
          logger: baileysLogger,
          reuploadRequest: typeof sockInstance?.updateMediaMessage === 'function' ? sockInstance.updateMediaMessage : undefined
        }
      );
      const summary = mediaInfo.kind === 'audio'
        ? await coach.recognize('audio', await coach.bounded(stream))
        : await require('./vision.cjs').analyze(await coach.bounded(stream, 8388608), coach.recognize);
      if (summary) {
        rememberMediaSummary(phone, { summary, externalId: msgId, kind: mediaInfo.kind });
        await db.workerRpc('update_media_summary', {
          phone,
          external_id: msgId,
          summary
        }).catch(err => logger.warn({ err: err?.message, phone }, 'update_media_summary_failed'));
        logger.info({ phone, kind: mediaInfo.kind, ms: Date.now() - t0, preview: summary.slice(0, 80) }, 'media_analyzed');
        text = text === '[رسالة مرفقة]' ? summary : summary + '\n' + text;
      } else {
        logger.warn({ phone, kind: mediaInfo.kind, ms: Date.now() - t0 }, 'media_analyze_empty');
      }
    } catch (err) {
      logger.warn({ phone, kind: mediaInfo.kind, ms: Date.now() - t0, err: err?.message || String(err) }, 'media_analyze_error');
    }
  }
  return text;
  })();
  if (shouldAnalyzeMedia) trackMediaJob(phone, preparedText);
  if (turns.get(phone)!==token) return;
  const existing = pendingInbound.get(phone);
  if (existing) {
    clearTimeout(existing.timer);
    existing.token=token;
    existing.texts.push(preparedText);
    existing.remoteJid = remoteJid;
    existing.lastMsgKey = msg.key;
    existing.inbound = inbound;
    if (historyWait && !existing.historyWait) existing.historyWait = historyWait;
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
    token, texts: [preparedText],
    remoteJid,
    lastMsgKey: msg.key,
    inbound,
    historyWait,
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
        if(!item.followup_consent)advanceTurn(phone,true);
        const jid = `${phone}@s.whatsapp.net`;
        await sock.sendPresenceUpdate('composing', jid).catch(() => {});
        await sleep(antiban.typingDelayMs(item.body));
        if(item.followup_consent && !(await db.workerRpc('followup_ready',{id:item.id}))?.ready) {
          await sock.sendPresenceUpdate('paused',jid).catch(()=>{});
          throw Error('followup_expired_or_suppressed');
        }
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

function recentCustomerInbound(timestamp, now=Date.now()) {
  const at=typeof timestamp==='string' ? Date.parse(timestamp) : NaN;
  return Number.isFinite(at) && at<=now && now-at<168*3600000;
}

async function processProactiveAutopilot() {
  if (proactiveBusy || campaignBusy || connectionState !== 'connected' || !sock) return;
  proactiveBusy = true;
  try {
    const claim = await db.workerRpc('claim_proactive_target', {});
    const status = String(claim?.status || 'idle');
    lastProactiveStatus = status;
    if (Number.isFinite(Number(claim?.sent_today))) {
      proactiveSentToday = Number(claim.sent_today);
    }
    if (status !== 'claimed' || !claim?.target || !claim?.job_id) return;

    const jobId = claim.job_id;
    const target = claim.target;
    const stale=()=>!recentCustomerInbound(target.last_customer_inbound_at);
    const skipStale=()=>db.workerRpc('finish_proactive_target',{job_id:jobId,ok:false,skipped:true,error:'no_customer_inbound_within_week'});
    if(stale()){await skipStale();return;}
    if(target.mode==='renewal'){
      await db.workerRpc('finish_proactive_target',{job_id:jobId,ok:false,skipped:true,error:'requires_subscription_consent'});
      return;
    }
    const settings = claim.settings || {};
    const phone = antiban.normalizePhone(target.phone);
    const isMalformedPhone = !phone || phone.startsWith('0') || (phone.startsWith('20') && !/^201[0125]\d{8}$/.test(phone));
    if (isMalformedPhone || (connectedPhone && phone === connectedPhone)) {
      await db.workerRpc('finish_proactive_target', { job_id: jobId, ok: false, skipped: true, error: 'invalid_phone' });
      return;
    }

    // Never collide with an active live customer chat
    if (pendingInbound.has(phone) || inFlightPhones.has(phone)) {
      await db.workerRpc('finish_proactive_target', { job_id: jobId, ok: false, skipped: true, error: 'active_chat_in_progress' });
      return;
    }

    const jid = `${phone}@s.whatsapp.net`;
    try {
      const waCheck = await sock.onWhatsApp(jid).catch(() => null);
      if (Array.isArray(waCheck) && (!waCheck.length || waCheck[0]?.exists === false)) {
        await db.workerRpc('finish_proactive_target', { job_id: jobId, ok: false, skipped: true, error: 'not_on_whatsapp' });
        return;
      }

      const draft = await whatsappAi.generateProactiveOutreach({
        target,
        recentMessages: Array.isArray(claim.recent_messages) ? claim.recent_messages : [],
        customerContext: claim.customer_context || null,
        settings
      });
      if (!draft?.ok || !draft.text) {
        await db.workerRpc('finish_proactive_target', {
          job_id: jobId,
          ok: false,
          skipped: true,
          error: draft?.reason || 'no_verified_draft'
        });
        return;
      }

      draft.text=whatsappAi.signedReply(draft.text);
      // Final guard right before sending
      if (pendingInbound.has(phone) || inFlightPhones.has(phone)) {
        await db.workerRpc('finish_proactive_target', { job_id: jobId, ok: false, skipped: true, error: 'customer_messaged_meantime' });
        return;
      }

      await sock.presenceSubscribe(jid).catch(() => {});
      await sock.sendPresenceUpdate('composing', jid).catch(() => {});
      await sleep(antiban.typingDelayMs(draft.text));
      // Drafting and typing can carry a valid claim across the seven-day cutoff.
      if(stale() || pendingInbound.has(phone) || inFlightPhones.has(phone)){
        await sock.sendPresenceUpdate('paused',jid).catch(()=>{});
        if(stale())await skipStale();
        else await db.workerRpc('finish_proactive_target',{job_id:jobId,ok:false,skipped:true,error:'customer_messaged_meantime'});
        return;
      }
      const sent = await sock.sendMessage(jid, { text: draft.text });
      await sock.sendPresenceUpdate('paused', jid).catch(() => {});

      const extId = String(sent?.key?.id || '');
      trackWorkerSentId(extId);
      proactiveSentToday++;
      sentToday++;
      sentThisHour++;
      lastProactiveAt = new Date().toISOString();
      lastProactiveStatus = `sent:${target.mode}`;

      await db.workerRpc('finish_proactive_target', {
        job_id: jobId,
        ok: true,
        body: draft.text,
        product_id: draft.productId || '',
        product_name: draft.productName || target.product || '',
        external_id: extId,
        model: draft.model || ''
      });
      logger.info({ phone, mode: target.mode, productId: draft.productId, provider: draft.provider }, 'Sent proactive autopilot WhatsApp message');
    } catch (err) {
      const errText = String(err?.message || 'proactive_send_error').slice(0, 300);
      lastError = errText;
      lastProactiveStatus = 'error';
      if (antiban.isBanWarningError(errText)) {
        connectionState = 'banned_warning';
        await db.workerRpc('set_proactive_enabled', { enabled: false, reason: 'إيقاف أمان تلقائي بسبب تحذير واتساب' }).catch(() => {});
        await sendHeartbeat();
      }
      await db.workerRpc('finish_proactive_target', {
        job_id: jobId,
        ok: false,
        error: errText
      }).catch(() => {});
    }
  } catch (err) {
    logger.warn({ err: err?.message }, 'proactive_autopilot_error');
  } finally {
    proactiveBusy = false;
  }
}

async function startSocket() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  try { activeAuthStore?.close(); activeAuthStore = null; } catch {}
  const baileys = await import('@whiskeysockets/baileys');
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const {
    DisconnectReason,
    Browsers,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
  } = baileys;

  const authStore = await require('./auth-store.cjs').useCompactAuthState(AUTH_DIR, baileys, logger);
  activeAuthStore = authStore;
  const { state, saveCreds } = authStore;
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
      const idStr = String(c?.id || '').trim();
      const lidStr = String(c?.lid || (idStr.endsWith('@lid') ? idStr : '')).trim();
      const pnRaw = String(c?.phoneNumber || c?.pnJid || (!idStr.endsWith('@lid') ? idStr : '')).trim();
      if (lidStr && pnRaw) registerLidMapping(lidStr, pnRaw);
      const label = String(c?.name || c?.notify || c?.verifiedName || '').trim();
      if (!label) continue;
      if (idStr) contactNameCache.set(idStr, label);
      if (lidStr) contactNameCache.set(lidStr, label);
      const pn = antiban.normalizePhone(pnRaw.split('@')[0].split(':')[0]);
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
  sockInstance.ev.on('chats.upsert', cacheContacts);
  sockInstance.ev.on('messaging-history.set', async payload => {
    try {
      cacheContacts(payload?.contacts);
      cacheContacts(payload?.chats);
      if (Array.isArray(payload?.messages) && payload.messages.length) {
        await enqueueHistoryImport(sockInstance, payload.messages, 5000);
      }
    } catch (err) {
      logger.warn({ err: err?.message }, 'messaging_history_set_error');
    }
  });

  const pairingPhone = antiban.normalizePhone(process.env.WA_PAIRING_PHONE || '');
  if (pairingPhone && !state.creds?.registered && typeof sockInstance.requestPairingCode === 'function') {
    setTimeout(async () => {
      try {
        await sockInstance.requestPairingCode(pairingPhone);
        logger.info('WhatsApp pairing code generated');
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
      await sendHeartbeat();
    }

    if (connection === 'open') {
      connectionState = 'connected';
      currentQrPayload = '';
      lastError = '';
      connectedPhone = antiban.normalizePhone(String(sockInstance.user?.id || '').split(':')[0]) || '';
      logger.info({ phone: connectedPhone }, 'WhatsApp connected');
      offersChannel.reset(sockInstance);
      void offersChannel.check(sockInstance).then(result=>{
        if (!result) setTimeout(()=>{
          if (sock===sockInstance && connectionState==='connected') void offersChannel.check(sockInstance);
        },30000).unref();
      });
      await sendHeartbeat();
    }

    if (connection === 'close') {
      if (sockInstance===sock) offersChannel.reset(null);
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
        try { activeAuthStore?.close(); activeAuthStore = null; } catch {}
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
      for (const msg of event.messages || []) {
        if (msg.key?.fromMe && !workerSentIds.has(msg.key.id) && Math.abs(Date.now()/1000-extractMsgTimestampSec(msg))<45) {
          await handleInboundMessage(sockInstance,msg).catch(()=>{});
        }
      }
      try {
        await enqueueHistoryImport(sockInstance, event?.messages || [], 500);
      } catch (err) {
        logger.warn({ err: err?.message }, 'append_history_error');
      }
      return;
    }
    if (event?.type && event.type !== 'notify') return;
    for (const msg of event?.messages || []) {
      if(msg.messageTimestamp&&Date.now()/1000-extractMsgTimestampSec(msg)>600){
        await enqueueHistoryImport(sockInstance,[msg]);continue;
      }
      try {
        await handleInboundMessage(sockInstance, msg);
      } catch (err) {
        logger.warn({ err: err?.message }, 'inbound_handler_error');
      }
    }
  });
}

let imageCheck=null;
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
        imageCheck,
        authStore: activeAuthStore ? activeAuthStore.getStats() : null,
        missingEnv: configured ? [] : ['SUPABASE_SERVICE_ROLE_KEY | WA_WORKER_SECRET'],
        workerId: WORKER_ID,
        contextVersion: whatsappAi.contextVersion,
        personalMemoryVersion: whatsappAi.personalMemoryVersion,
        replyReviewVersion: whatsappAi.replyReviewVersion,
        discountPolicyVersion: whatsappAi.discountPolicyVersion,
        salesStyleVersion: whatsappAi.salesStyleVersion,
        offersChannel: offersChannel.status(),
        campaignDrafts: typeof whatsappAi.ownerCampaignDraft==='function',
        connectionState,
        phone: connectedPhone ? connectedPhone.slice(0, 5) + '***' : '',
        sentToday,
        sentThisHour,
        botDisclosure: whatsappAi.AI_SIGNATURE,
        proactiveInboundWindowHours: 168,
        proactiveSentToday,
        lastProactiveStatus,
        lastProactiveAt,
        historyImportedTotal,
        historyQueueDepth: historyImportQueue.length,
        lidMappings: lidToPhoneMap.size,
        lastHistorySyncAt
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
  setInterval(checkWorkerHealth,30000).unref();
  await startSocket();
  setInterval(scheduledOperations,60000);
  setInterval(pullOlderChats,12000);
  require("./vision.cjs").check(AUTH_DIR,coach.recognize).then(result=>{imageCheck=result;}).catch(()=>{imageCheck={local:false,provider:false};});
  setInterval(sendHeartbeat, 25000);
  setInterval(processHumanQueue, 4000);
  setInterval(processCampaignStep, 12000);
  setInterval(processProactiveAutopilot, 60000);
}

if (require.main === module) {
  main().catch(err => {
    logger.error({ err: err?.message }, 'worker_fatal');
    process.exit(1);
  });
}

module.exports = {
  advanceTurn, stillCurrent, capcutCheckoutLinks,
  buildQrMatrixJson,
  extractBaileysText,
  extractMediaAttachment,
  shouldAttachRecentMedia,
  mergeRecentMediaContext,
  extractMsgTimestampSec,
  isOwnerReportCommand,
  getOwnerCommandKind,
  parseOwnerCommand,
  formatOwnerReport,
  formatOwnerAlertsList,
  formatDiscountOffersList,
  recentCustomerInbound, formatProactiveSummary,
  formatOwnerNotesList,
  formatOwnerHelpMenu,
  registerLidMapping,
  resolveSenderPhone,
  enqueueHistoryImport, archivedBody
};
