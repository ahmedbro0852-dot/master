'use strict';

const crypto = require('node:crypto');
const whatsappAi = require('../lib/whatsapp-ai.cjs');
const db = require('../lib/whatsapp-db.cjs');
const { sendMetaTextMessage } = require('./whatsapp-webhook.js')._internals;

function bearerToken(req) {
  const m = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function hasValidWorkerSecret(req, env = process.env) {
  const expected = String(env.WA_WORKER_SECRET || '').trim();
  const provided = String(req.headers?.['x-wa-worker-secret'] || '').trim();
  if (!expected || expected.length < 32 || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function sendMetaTemplateMessage({ to, templateName, languageCode = 'ar', parameters = [], accessToken, phoneNumberId, fetcher = fetch }) {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const components = parameters.length
    ? [{ type: 'body', parameters: parameters.map(p => ({ type: 'text', text: String(p).slice(0, 500) })) }]
    : [];
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(components.length ? { components } : {})
      }
    }),
    signal: AbortSignal.timeout(12000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `meta_template_${res.status}`);
  return data?.messages?.[0]?.id || '';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = String(body.action || '');

  if(action==='merchant_settlement'){
    const payment=require('../lib/whatsapp-settlement.cjs').verify(body,process.env.WA_SETTLEMENT_SECRET);
    if(!payment)return res.status(401).json({error:'invalid_settlement'});
    try{return res.status(200).json(await db.workerRpc('settlement',payment));}
    catch{return res.status(409).json({error:'settlement_unconfirmed'});}
  }

  if (action === 'worker_reply') {
    if (!hasValidWorkerSecret(req, process.env)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const text = String(body.text || '').trim().slice(0, 1200);
    if (!text) return res.status(400).json({ error: 'message_required' });
    const history = Array.isArray(body.history) ? body.history.slice(-28) : [];
    const customerContext = body.customerContext && typeof body.customerContext === 'object' ? body.customerContext : null;
    const settings = body.settings && typeof body.settings === 'object' ? {
      style_profile: body.settings.style_profile,
      owner_notes: Array.isArray(body.settings.owner_notes) ? body.settings.owner_notes.slice(0,20) : [],
      discount_enabled: false,
      ai_provider: String(body.settings.ai_provider || 'hybrid'),
      ai_model: String(body.settings.ai_model || ''),
      system_persona: String(body.settings.system_persona || '')
    } : { ai_provider: 'hybrid' };
    try {
      const reply = await whatsappAi.generateWhatsAppReply({ text, history, customerContext, settings });
      return res.status(200).json({ reply });
    } catch {
      return res.status(503).json({ error: 'service_unavailable' });
    }
  }

  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'auth_required' });
  }

  try {
    const { result: dash } = await db.verifyAdminAndCall(token, 'dashboard', { days: 1 });
    const settings = dash?.settings || {};

    if (action === 'capabilities') {
      return res.status(200).json({
        capabilities: whatsappAi.getCapabilities(process.env),
        settings
      });
    }

    if (action === 'simulate') {
      const text = String(body.text || '').trim().slice(0, 1200);
      if (!text) return res.status(400).json({ error: 'message_required' });
      const history = Array.isArray(body.history) ? body.history.slice(-28) : [];
      const reply = await whatsappAi.generateWhatsAppReply({
        text,
        history,
        settings: {
          ...settings,
          ...(body.ai_provider ? { ai_provider: String(body.ai_provider) } : {}),
          ...(typeof body.ai_model === 'string' ? { ai_model: body.ai_model } : {}),
          ...(typeof body.system_persona === 'string' ? { system_persona: body.system_persona } : {})
        }
      });
      if(reply?.text && !reply.blocked)reply.text=whatsappAi.signedReply(reply.text);
      return res.status(200).json({ reply });
    }

    if (action === 'generate_campaign_copy') {
      const copy = await whatsappAi.generateCampaignVariants({
        productId: String(body.product_id || ''),
        segment: String(body.segment || 'previous_buyers'),
        offerNote: String(body.offer_note || ''),
        settings
      });
      return res.status(200).json(copy);
    }

    if (action === 'followup_draft') {
      const draft = await whatsappAi.generateFollowupMessage({
        kind: String(body.kind || 'forgotten_chat'),
        customerName: String(body.customer_name || ''),
        product: String(body.product || ''),
        owedEgp: Number(body.owed_egp || 0),
        lastMessage: String(body.last_message || ''),
        hoursWaiting: Number(body.hours_waiting || 0),
        settings
      });
      return res.status(200).json(draft);
    }

    if (action === 'dispatch_meta_batch') {
      const accessToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
      const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
      if (!accessToken || !phoneNumberId) {
        return res.status(503).json({ error: 'meta_cloud_not_configured' });
      }
      const batchSize = Math.min(10, Math.max(1, Number(body.batch_size) || 5));
      const templateName = String(body.template_name || '').trim();
      const languageCode = String(body.template_lang || 'ar').trim() || 'ar';
      const outcomes = [];

      for (let i = 0; i < batchSize; i++) {
        const claim = await db.workerRpc('claim_campaign_recipient', {});
        if (claim?.status !== 'claimed' || !claim.recipient) {
          outcomes.push({ status: claim?.status || 'idle' });
          break;
        }
        const rec = claim.recipient;
        try {
          const extId = templateName
            ? await sendMetaTemplateMessage({
              to: rec.phone,
              templateName,
              languageCode,
              parameters: [rec.customer_name || 'عميلنا العزيز', rec.product_name || 'MASTER STORE'],
              accessToken,
              phoneNumberId
            })
            : await sendMetaTextMessage({
              to: rec.phone,
              body: rec.rendered_message,
              accessToken,
              phoneNumberId
            });
          await db.workerRpc('finish_campaign_recipient', {
            recipient_id: rec.id,
            ok: true,
            external_id: extId
          });
          outcomes.push({ recipient_id: rec.id, phone: rec.phone, status: 'sent' });
        } catch (err) {
          await db.workerRpc('finish_campaign_recipient', {
            recipient_id: rec.id,
            ok: false,
            error: String(err?.message || 'meta_send_failed').slice(0, 300)
          });
          outcomes.push({ recipient_id: rec.id, phone: rec.phone, status: 'failed', error: err?.message });
        }
      }
      return res.status(200).json({ ok: true, outcomes });
    }

    return res.status(400).json({ error: 'invalid_action' });
  } catch (error) {
    const status = error?.status === 401 ? 401 : (error?.message?.includes('ADMIN_REQUIRED') ? 403 : 503);
    return res.status(status).json({ error: status === 401 ? 'auth_required' : status === 403 ? 'admin_required' : 'service_unavailable' });
  }
};
