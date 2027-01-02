'use strict';

const db = require('../lib/facebook-db.cjs');
const meta = require('../lib/facebook-meta.cjs');
const fbAi = require('../lib/facebook-ai.cjs');

async function processCommentEvent({
  commentId,
  postId,
  postMessage = '',
  adId = '',
  parentCommentId = '',
  authorId = '',
  authorName = '',
  message = '',
  platform = 'facebook',
  metadata = {},
  env = process.env,
  fetcher = fetch,
  dbClient = db,
  metaClient = meta,
  aiClient = fbAi
}) {
  const cleanId = String(commentId || '').trim();
  const cleanPost = String(postId || '').trim();
  const cleanMsg = String(message || '').trim();
  if (!cleanId || !cleanPost || !cleanMsg) return { skipped: 'empty' };

  // Record & deduplicate comment in Supabase
  const rec = await dbClient.workerRpc('record_comment', {
    comment_id: cleanId,
    platform,
    post_id: cleanPost,
    post_message: postMessage,
    ad_id: adId,
    parent_comment_id: parentCommentId,
    author_id: authorId,
    author_name: authorName,
    message: cleanMsg,
    metadata
  }, { fetcher, env });

  if (rec?.duplicate) return { skipped: 'duplicate' };

  const settings = rec?.settings || {};
  const post = rec?.post || null;
  const rules = Array.isArray(rec?.rules) ? rec.rules : [];
  const creds = metaClient.resolveCredentials(settings, env);

  // Loop guard: never reply to comments authored by our own Facebook Page or IG Account
  if (authorId && (authorId === creds.pageId || (creds.igAccountId && authorId === creds.igAccountId))) {
    await dbClient.workerRpc('complete_comment', {
      comment_id: cleanId,
      status: 'ignored',
      error_message: 'self_comment'
    }, { fetcher, env }).catch(() => {});
    return { skipped: 'self_comment' };
  }

  // Respect global master switches and post-level auto-reply toggle
  if (settings.bot_enabled === false || (post && post.auto_reply_enabled === false)) {
    return { skipped: 'bot_disabled' };
  }

  // Anti-spam hourly velocity guard
  const hourly = Number(rec?.hourly_replies || 0);
  const maxHourly = Number(settings.max_replies_per_hour || 60);
  if (hourly >= maxHourly) {
    return { skipped: 'hourly_cap_reached' };
  }

  // Generate decision via AI + Rules + Moderation
  const plan = await aiClient.generateCommentAndDmReply({
    commentText: cleanMsg,
    authorName,
    postMessage: postMessage || post?.message || '',
    postProductId: post?.product_id || '',
    rules,
    settings,
    postId: cleanPost,
    fetcher
  });

  let isHidden = false;
  let isLiked = false;
  let publicReplyId = '';
  let privateDmStatus = 'none';
  let finalStatus = plan.status || 'replied';
  const errors = [];

  if (creds.pageToken) {
    if (plan.shouldHide) {
      try {
        await metaClient.hideComment({
          commentId: cleanId,
          isHidden: true,
          accessToken: creds.pageToken,
          platform,
          fetcher
        });
        isHidden = true;
        finalStatus = 'hidden';
      } catch (err) {
        errors.push(`hide: ${err.message}`);
      }
    }

    if (!isHidden && plan.shouldLike && platform === 'facebook') {
      try {
        await metaClient.likeComment({ commentId: cleanId, accessToken: creds.pageToken, fetcher });
        isLiked = true;
      } catch {
        // Non-fatal
      }
    }

    if (!isHidden && plan.publicReply && settings.comment_auto_reply_enabled !== false) {
      try {
        publicReplyId = await metaClient.replyToComment({
          commentId: cleanId,
          message: plan.publicReply,
          accessToken: creds.pageToken,
          platform,
          fetcher
        });
      } catch (err) {
        errors.push(`reply: ${err.message}`);
        if (finalStatus === 'replied') finalStatus = 'failed';
      }
    }

    if (!isHidden && plan.privateDm && settings.comment_private_dm_enabled !== false) {
      try {
        await metaClient.sendPrivateReply({
          pageId: creds.pageId,
          igAccountId: creds.igAccountId,
          commentId: cleanId,
          message: plan.privateDm,
          accessToken: creds.pageToken,
          platform,
          fetcher
        });
        privateDmStatus = 'sent';
      } catch (err) {
        privateDmStatus = 'failed';
        errors.push(`private_dm: ${err.message}`);
      }
    }
  } else {
    errors.push('FB_PAGE_ACCESS_TOKEN_MISSING');
    if (finalStatus === 'replied') finalStatus = 'pending';
  }

  await dbClient.workerRpc('complete_comment', {
    comment_id: cleanId,
    status: finalStatus,
    is_hidden: isHidden,
    is_liked: isLiked,
    matched_rule_id: plan.matchedRuleId || '',
    public_reply_text: plan.publicReply || '',
    public_reply_id: publicReplyId,
    private_dm_text: plan.privateDm || '',
    private_dm_status: privateDmStatus,
    intent: plan.intent || '',
    lead_product_id: plan.leadProductId || '',
    error_message: errors.join(' | ').slice(0, 480)
  }, { fetcher, env });

  if (plan.setHandoff) {
    await dbClient.workerRpc('owner_alert', {
      ref_id: authorId || cleanId,
      display_name: authorName || 'معلّق على فيسبوك',
      kind: plan.intent === 'complaint' ? 'complaint' : 'handoff',
      severity: 'high',
      summary: `تعليق على فيسبوك يحتاج متابعة بشرية (${plan.intent || 'support'})`,
      customer_message: cleanMsg,
      bot_reply: plan.publicReply || plan.privateDm || '',
      metadata: { comment_id: cleanId, post_id: cleanPost, platform }
    }, { fetcher, env }).catch(() => {});
  }

  return {
    ok: true,
    commentId: cleanId,
    status: finalStatus,
    isHidden,
    isLiked,
    publicReplyId,
    privateDmStatus,
    errors
  };
}

function extractMessagingEventText(event) {
  if (!event || typeof event !== 'object') return { text: '', externalId: '', hasAttachment: false, adId: '', adTitle: '' };
  const referral = event.referral || event.postback?.referral || event.message?.referral || null;
  const adId = String(referral?.ad_id || '').trim();
  const adTitle = String(referral?.ads_context_data?.ad_title || '').trim();

  if (event.postback?.title || event.postback?.payload) {
    return {
      text: String(event.postback.title || event.postback.payload).trim(),
      externalId: String(event.postback.mid || `pb_${event.timestamp || Date.now()}`),
      hasAttachment: false,
      adId,
      adTitle
    };
  }
  const msg = event.message;
  if (!msg || msg.is_echo) return { text: '', externalId: '', hasAttachment: false, adId, adTitle };
  const quickPayload = msg.quick_reply?.payload ? '' : '';
  const text = String(msg.text || quickPayload || '').trim();
  const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
  const hasAttachment = attachments.length > 0;
  const finalText = text || (hasAttachment ? `[مرفق ${attachments[0]?.type || 'media'}]` : '');
  return {
    text: finalText,
    externalId: String(msg.mid || ''),
    hasAttachment,
    adId,
    adTitle
  };
}

async function processMessengerEvent({
  event,
  platform = 'facebook',
  env = process.env,
  fetcher = fetch,
  dbClient = db,
  metaClient = meta,
  aiClient = fbAi
}) {
  const rawSenderId = String(event?.sender?.id || '').trim();
  if (!rawSenderId) return { skipped: 'no_sender' };
  const extracted = extractMessagingEventText(event);
  if (!extracted.text) return { skipped: 'no_text_or_echo' };

  const psid = platform === 'instagram' ? `ig:${rawSenderId}` : rawSenderId;

  // Attempt lightweight profile lookup only if token exists
  const baseCreds = metaClient.resolveCredentials({}, env);
  if (rawSenderId === baseCreds.pageId || (baseCreds.igAccountId && rawSenderId === baseCreds.igAccountId)) {
    return { skipped: 'self_message' };
  }

  let profile = null;
  if (baseCreds.pageToken && platform === 'facebook') {
    profile = await metaClient.fetchUserProfile({ psid: rawSenderId, accessToken: baseCreds.pageToken, fetcher }).catch(() => null);
  }

  const inbound = await dbClient.workerRpc('inbound_message', {
    psid,
    platform,
    display_name: profile?.display_name || '',
    profile_pic: profile?.profile_pic || '',
    external_id: extracted.externalId,
    body: extracted.text,
    ad_id: extracted.adId,
    ad_name: extracted.adTitle,
    metadata: {
      has_attachment: extracted.hasAttachment,
      ad_id: extracted.adId || undefined
    }
  }, { fetcher, env });

  if (inbound?.duplicate) return { skipped: 'duplicate' };

  const settings = inbound?.settings || {};
  const contact = inbound?.contact || {};
  const creds = metaClient.resolveCredentials(settings, env);

  if (settings.bot_enabled === false || settings.messenger_auto_reply_enabled === false || contact.ai_paused || contact.opt_out) {
    return { skipped: 'paused_or_disabled' };
  }
  if (Number(inbound?.hourly_replies || 0) >= Number(settings.max_replies_per_hour || 60)) {
    return { skipped: 'hourly_cap_reached' };
  }

  if (creds.pageToken && platform === 'facebook') {
    await metaClient.sendSenderAction({ pageId: creds.pageId, recipientId: rawSenderId, action: 'typing_on', accessToken: creds.pageToken, fetcher });
  }

  let reply;
  if (extracted.text.startsWith('[مرفق ')) {
    reply = {
      text: 'شكرًا لتواصلك مع MASTER STORE 👋\nلو بعتّ إيصال تحويل، تم تحويل المحادثة لفريق الدعم لمراجعته وتأكيده فورًا. ولو محتاج تعرف أسعار أو تفاصيل أي اشتراك اكتب اسمه في رسالة نصية وهرد عليك حالًا.',
      quickReplies: [
        { title: 'الأسعار والباقات', payload: 'SHOW_PLANS' },
        { title: 'واتساب الدعم', payload: 'SUPPORT_WHATSAPP' }
      ],
      replyMode: 'system',
      provider: 'local',
      model: 'attachment-handoff-v1',
      intent: 'attachment_receipt',
      leadProductId: inbound?.thread?.lead_product_id || '',
      hasCheckoutLink: false,
      setOptOut: false,
      setHandoff: true,
      latencyMs: 1
    };
  } else {
    reply = await aiClient.generateMessengerReply({
      text: extracted.text,
      history: inbound?.recent_messages || [],
      customerContext: contact,
      adEntity: inbound?.ad_entity || (extracted.adId ? { entity_id: extracted.adId, name: extracted.adTitle } : null),
      settings,
      fetcher
    });
  }

  if (!reply?.text || reply.blocked) return { skipped: 'no_reply' };

  let sentId = '';
  let deliveryStatus = 'sent';
  if (creds.pageToken) {
    try {
      sentId = await metaClient.sendMessengerMessage({
        pageId: creds.pageId,
        igAccountId: creds.igAccountId,
        recipientId: rawSenderId,
        text: reply.text,
        quickReplies: reply.quickReplies,
        accessToken: creds.pageToken,
        platform,
        fetcher
      });
    } catch {
      deliveryStatus = 'failed';
    }
  } else {
    deliveryStatus = 'failed';
  }

  await dbClient.workerRpc('outbound_message', {
    psid,
    platform,
    source: platform === 'instagram' ? 'instagram_dm' : 'messenger',
    reply_mode: reply.replyMode || 'ai',
    provider: reply.provider || 'local',
    model: reply.model || '',
    external_id: sentId,
    body: reply.text,
    delivery_status: deliveryStatus,
    latency_ms: reply.latencyMs,
    intent: reply.intent || '',
    lead_product_id: reply.leadProductId || '',
    has_checkout_link: Boolean(reply.hasCheckoutLink),
    set_opt_out: Boolean(reply.setOptOut),
    set_handoff: Boolean(reply.setHandoff),
    metadata: { ad_id: extracted.adId || inbound?.thread?.source_ad_id || '' }
  }, { fetcher, env });

  if (reply.setHandoff) {
    await dbClient.workerRpc('owner_alert', {
      ref_id: psid,
      display_name: contact.display_name || profile?.display_name || 'عميل ماسنجر',
      kind: extracted.hasAttachment ? 'payment' : 'handoff',
      severity: 'high',
      summary: `رسالة ${platform === 'instagram' ? 'إنستجرام' : 'ماسنجر'} تحتاج متابعة بشرية (${reply.intent || 'handoff'})`,
      customer_message: extracted.text,
      bot_reply: reply.text,
      metadata: { psid, platform, ad_id: extracted.adId || '' }
    }, { fetcher, env }).catch(() => {});
  }

  return { ok: true, psid, sentId, deliveryStatus, setHandoff: Boolean(reply.setHandoff) };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET') {
    const query = req.query || Object.fromEntries(new URL(req.url || '/', 'https://localhost').searchParams.entries());
    const mode = String(query['hub.mode'] || '');
    const token = String(query['hub.verify_token'] || '');
    const challenge = String(query['hub.challenge'] || '');
    const expectedToken = String(process.env.FB_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
    if (mode === 'subscribe' && expectedToken && meta.safeEqual(token, expectedToken) && challenge) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'verification_failed' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const appSecret = String(process.env.FB_APP_SECRET || process.env.META_APP_SECRET || '').trim();
  if (appSecret && !meta.verifyMetaSignature(req, appSecret)) {
    return res.status(401).json({ error: 'invalid_signature' });
  }

  const body = req.body;
  if (!body || !['page', 'instagram'].includes(body.object) || !Array.isArray(body.entry)) {
    return res.status(400).json({ error: 'invalid_webhook_payload' });
  }

  const platform = body.object === 'instagram' ? 'instagram' : 'facebook';
  let commentsProcessed = 0;
  let messagesProcessed = 0;

  try {
    for (const entry of body.entry) {
      // 1. Messenger / Instagram Direct Messaging Events
      for (const event of entry?.messaging || []) {
        const result = await processMessengerEvent({ event, platform });
        if (result?.ok) messagesProcessed++;
      }

      // 2. Feed / Comments Changes (Facebook Page posts & Ads + Instagram media comments)
      for (const change of entry?.changes || []) {
        const field = String(change?.field || '');
        const val = change?.value || {};

        if (platform === 'facebook' && field === 'feed' && val.item === 'comment' && val.verb === 'add') {
          const result = await processCommentEvent({
            commentId: val.comment_id,
            postId: val.post_id,
            postMessage: val.post?.message || '',
            adId: val.post?.promotion_status === 'active' ? String(val.ad_id || '') : String(val.ad_id || ''),
            parentCommentId: val.parent_id && val.parent_id !== val.post_id ? String(val.parent_id) : '',
            authorId: val.from?.id || '',
            authorName: val.from?.name || '',
            message: val.message || '',
            platform: 'facebook',
            metadata: { verb: val.verb, item: val.item }
          });
          if (result?.ok) commentsProcessed++;
        } else if (platform === 'instagram' && field === 'comments' && val.id && val.text) {
          const result = await processCommentEvent({
            commentId: val.id,
            postId: val.media?.id || entry.id || 'ig_media',
            authorId: val.from?.id || '',
            authorName: val.from?.username || '',
            message: val.text,
            platform: 'instagram',
            metadata: { media_product_type: val.media?.media_product_type || '' }
          });
          if (result?.ok) commentsProcessed++;
        }
      }
    }

    return res.status(200).json({ ok: true, platform, commentsProcessed, messagesProcessed });
  } catch (error) {
    console.warn('facebook_webhook_error', String(error?.message || 'unknown').slice(0, 140));
    return res.status(500).json({ error: 'webhook_processing_failed' });
  }
};

module.exports._internals = {
  processCommentEvent,
  processMessengerEvent,
  extractMessagingEventText
};
