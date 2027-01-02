'use strict';

const crypto = require('node:crypto');
const whatsappAi = require('../lib/whatsapp-ai.cjs');
const coach = require('../lib/whatsapp-coach.cjs');
const db = require('../lib/whatsapp-db.cjs');
const { normalizePhone } = require('../lib/whatsapp-antiban.cjs');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(req, appSecret) {
  const secret = String(appSecret || '').trim();
  if (!secret) return true;
  const sigHeader = String(req.headers?.['x-hub-signature-256'] || '');
  if (!sigHeader.startsWith('sha256=')) return false;
  const payload = req.rawBody
    ? (Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(String(req.rawBody), 'utf8'))
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return safeEqual(sigHeader, expected);
}

function extractInboundText(msg) {
  if (!msg || typeof msg !== 'object') return '';
  if (msg.type === 'text' && msg.text?.body) return String(msg.text.body);
  if (msg.type === 'button' && msg.button?.text) return String(msg.button.text);
  if (msg.type === 'interactive') {
    return String(
      msg.interactive?.button_reply?.title ||
      msg.interactive?.list_reply?.title ||
      ''
    );
  }
  if (msg.image?.caption) return String(msg.image.caption);
  if (msg.document?.caption) return String(msg.document.caption);
  if (['image', 'document', 'audio', 'voice', 'video'].includes(msg.type)) {
    return `[رسالة ${msg.type}]`;
  }
  return '';
}

async function sendMetaTextMessage({ to, body, accessToken, phoneNumberId, fetcher = fetch }) {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: true, body: String(body || '').slice(0, 4096) }
    }),
    signal: AbortSignal.timeout(12000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `meta_send_${res.status}`);
  }
  return data?.messages?.[0]?.id || '';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET') {
    const query = req.query || Object.fromEntries(new URL(req.url || '/', 'https://localhost').searchParams.entries());
    const mode = String(query['hub.mode'] || '');
    const token = String(query['hub.verify_token'] || '');
    const challenge = String(query['hub.challenge'] || '');
    const expectedToken = String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
    if (mode === 'subscribe' && expectedToken && safeEqual(token, expectedToken) && challenge) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'verification_failed' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  if (!verifyMetaSignature(req, process.env.WHATSAPP_APP_SECRET)) {
    return res.status(401).json({ error: 'invalid_signature' });
  }

  const body = req.body;
  if (!body || body.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
    return res.status(400).json({ error: 'invalid_webhook_payload' });
  }

  const accessToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  let processed = 0;

  try {
    for (const entry of body.entry) {
      for (const change of entry?.changes || []) {
        const value = change?.value;
        if (!value || typeof value !== 'object') continue;

        for (const st of value.statuses || []) {
          if (st?.id && st?.status) {
            await db.workerRpc('status_update', {
              external_id: String(st.id),
              status: String(st.status)
            }).catch(() => {});
          }
        }

        const contactsMap = new Map(
          (value.contacts || [])
            .filter(c => c?.wa_id)
            .map(c => [normalizePhone(c.wa_id), String(c.profile?.name || '').trim()])
        );

        for (const msg of value.messages || []) {
          const phone = normalizePhone(msg?.from);
          let text = extractInboundText(msg).trim();
          if (!phone || !text) continue;
          processed++;

          const displayName = contactsMap.get(phone) || '';
          const inbound = await db.workerRpc('inbound', {
            phone,
            display_name: displayName,
            channel: 'meta_cloud',
            external_id: String(msg.id || ''),
            body: text,
            metadata: { message_type: msg.type || 'text' }
          });

          if (inbound?.duplicate) continue;

          const settings = inbound?.settings || {};
          const contact = inbound?.contact || {};
          if (settings.bot_enabled === false || settings.channel_mode === 'assisted' || contact.ai_paused || inbound?.customer_context?.credit_control?.block_bot_reply) {
            continue;
          }

          if ((text.startsWith('[رسالة ') || msg.type==='image') && !whatsappAi.isHandoffRequest(text) && !whatsappAi.isOptOutMessage(text) && settings.ai_provider!=='catalog_only' && !msg[msg.type]?.view_once) {
            const summary = await coach.metaMedia(msg,accessToken).catch(()=> '');
            if (summary) text = text.startsWith('[رسالة ') ? summary : summary+'\n'+text;
          }
          let reply;
          if (text.startsWith('[رسالة ')) {
            reply = {
              text: 'شكرًا لتواصلك مع *MASTER STORE* 👋\nمن فضلك اكتب استفسارك أو اسم الخدمة المطلوبة في رسالة نصية وسأرد عليك بالأسعار والتفاصيل فورًا. ولو بعت إيصال تحويل، الفريق سيراجعه يدويًا في أقرب وقت.',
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
              readPersonalHistory: db.historyReader(phone, inbound?.recent_messages),
              text,
              history: inbound?.recent_messages || [],
              customerContext: inbound?.customer_context || null,
              settings
            });
          }
          if (!reply?.text || reply?.blocked) continue;
          reply.text=whatsappAi.signedReply(reply.text,4096);

          let sentId = '';
          let deliveryStatus = 'sent';
          if (accessToken && phoneNumberId) {
            try {
              sentId = await sendMetaTextMessage({
                to: phone,
                body: reply.text,
                accessToken,
                phoneNumberId
              });
            } catch {
              deliveryStatus = 'failed';
            }
          } else {
            deliveryStatus = 'failed';
          }

          await db.workerRpc('outbound', {
            phone,
            channel: 'meta_cloud',
            reply_mode: reply.replyMode,
            provider: reply.provider,
            model: reply.model,
            external_id: sentId,
            body: reply.text,
            delivery_status: deliveryStatus,
            latency_ms: reply.latencyMs,
            metadata: {coach:coach.describe(text,reply)},
            intent: reply.intent,
            lead_product_id: reply.leadProductId || '',
            has_checkout_link: !!reply.hasCheckoutLink,
            set_opt_out: !!reply.setOptOut,
            set_handoff: !!reply.setHandoff
          });
        }
      }
    }
    return res.status(200).json({ ok: true, processed });
  } catch (error) {
    console.warn('whatsapp_webhook_error', String(error?.message || 'unknown').slice(0, 120));
    return res.status(500).json({ error: 'webhook_processing_failed' });
  }
};

module.exports._internals = {
  verifyMetaSignature,
  extractInboundText,
  sendMetaTextMessage
};
