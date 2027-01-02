'use strict';

const db = require('../lib/facebook-db.cjs');
const meta = require('../lib/facebook-meta.cjs');
const fbAi = require('../lib/facebook-ai.cjs');
const adsRules = require('../lib/facebook-ads-rules.cjs');
const whatsappAi = require('../lib/whatsapp-ai.cjs');
const autopilot = require('../lib/facebook-autopilot.cjs');

function bearerToken(req) {
  const m = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'auth_required' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = String(body.action || '').trim();

  try {
    const { result: dash } = await db.verifyAdminAndCall(token, 'dashboard', { days: 7 });
    const settings = dash?.settings || {};
    const creds = meta.resolveCredentials(settings, process.env);

    if (action === 'capabilities') {
      return res.status(200).json({
        ok: true,
        capabilities: meta.getCapabilities(settings, process.env),
        ai: whatsappAi.getCapabilities(process.env).providers,
        webhookUrl: `${fbAi.STORE_ORIGIN}/api/facebook-webhook`
      });
    }

    if (action === 'test_connection') {
      const diag = await meta.verifyConnection({
        pageToken: creds.pageToken,
        adsToken: creds.adsToken,
        pageId: creds.pageId,
        adAccountId: creds.adAccountId
      });
      // Auto-fill detected page_name / page_id / ig_account_id / currency into settings when verified
      const patch = {};
      if (diag.page?.id && !settings.page_id) patch.page_id = diag.page.id;
      if (diag.page?.name) patch.page_name = diag.page.name;
      if (diag.page?.ig_account_id && !settings.ig_account_id) patch.ig_account_id = diag.page.ig_account_id;
      if (diag.adAccount?.currency) patch.ads_currency = diag.adAccount.currency;
      if (Object.keys(patch).length) {
        await db.verifyAdminAndCall(token, 'update_settings', patch).catch(() => {});
      }
      return res.status(200).json({ ok: diag.ok, diagnostic: diag });
    }

    if (action === 'sync_all') {
      const summary = { postsSynced: 0, adsSynced: 0, errors: [] };
      if (creds.pageToken && creds.pageId) {
        try {
          const posts = await meta.listPagePosts({ pageId: creds.pageId, accessToken: creds.pageToken, limit: 25 });
          const r = await db.verifyAdminAndCall(token, 'sync_posts', { posts });
          summary.postsSynced = Number(r?.result?.synced || posts.length);
        } catch (err) {
          summary.errors.push(`Posts Sync: ${err.message}`);
        }
      } else {
        summary.errors.push('مطلوب FB_PAGE_ACCESS_TOKEN و Page ID لمزامنة منشورات الصفحة.');
      }

      if (creds.adsToken && creds.adAccountId) {
        try {
          const entities = await meta.syncAllAdsFromMeta({ adAccountId: creds.adAccountId, accessToken: creds.adsToken });
          const r = await db.verifyAdminAndCall(token, 'sync_ad_entities', { entities });
          summary.adsSynced = Number(r?.result?.synced || entities.length);
        } catch (err) {
          summary.errors.push(`Ads Sync: ${err.message}`);
        }
      } else {
        summary.errors.push('مطلوب FB_ADS_ACCESS_TOKEN و Ad Account ID لمزامنة الحملات الإعلانية.');
      }
      return res.status(200).json({ ok: summary.errors.length === 0 || summary.postsSynced > 0 || summary.adsSynced > 0, ...summary });
    }

    if (action === 'generate_post') {
      const generated = await fbAi.generateFacebookPost({
        productId: String(body.product_id || ''),
        tone: String(body.tone || settings.autopost_tone || 'egyptian_sales'),
        customBrief: String(body.custom_brief || ''),
        settings
      });
      return res.status(200).json(generated);
    }

    if (action === 'publish_post') {
      const message = String(body.message || '').trim();
      if (!message) return res.status(400).json({ error: 'message_required' });
      const mode = String(body.mode || 'publish'); // publish | schedule | draft
      const linkUrl = String(body.link_url || '').trim();
      const imageUrl = String(body.image_url || '').trim();
      const productId = String(body.product_id || '').trim();
      const title = String(body.title || '').trim();
      const scheduledFor = String(body.scheduled_for || '').trim();

      if (mode === 'draft' || mode === 'schedule') {
        const saved = await db.verifyAdminAndCall(token, 'upsert_post', {
          id: body.id || '',
          source: mode === 'schedule' ? 'scheduled' : 'manual',
          product_id: productId,
          title,
          message,
          link_url: linkUrl,
          image_url: imageUrl,
          status: mode === 'schedule' ? 'scheduled' : 'draft',
          scheduled_for: mode === 'schedule' ? scheduledFor : null,
          auto_reply_enabled: body.auto_reply_enabled !== false
        });
        return res.status(200).json({ ok: true, post: saved.result });
      }

      if (!creds.pageToken || !creds.pageId) {
        return res.status(503).json({ error: 'meta_page_not_configured' });
      }
      const pub = await meta.publishPagePost({
        pageId: creds.pageId,
        accessToken: creds.pageToken,
        message,
        link: linkUrl,
        imageUrl
      });
      const saved = await db.verifyAdminAndCall(token, 'upsert_post', {
        id: body.id || '',
        fb_post_id: pub.fbPostId,
        source: 'manual',
        product_id: productId,
        title,
        message,
        link_url: linkUrl,
        image_url: imageUrl,
        status: 'published',
        published_at: new Date().toISOString(),
        auto_reply_enabled: body.auto_reply_enabled !== false,
        bump_stat: true
      });
      return res.status(200).json({ ok: true, fbPostId: pub.fbPostId, post: saved.result });
    }

    if (action === 'delete_post') {
      const id = String(body.id || '').trim();
      const fbPostId = String(body.fb_post_id || '').trim();
      if (fbPostId && creds.pageToken) {
        await meta.deletePagePost({ postId: fbPostId, accessToken: creds.pageToken }).catch(() => {});
      }
      if (id) {
        await db.verifyAdminAndCall(token, 'delete_post', { id });
      }
      return res.status(200).json({ ok: true });
    }

    if (action === 'reply_comment') {
      const commentId = String(body.comment_id || '').trim();
      const text = String(body.text || '').trim();
      const platform = body.platform === 'instagram' ? 'instagram' : 'facebook';
      if (!commentId || !text) return res.status(400).json({ error: 'invalid_input' });
      if (!creds.pageToken) return res.status(503).json({ error: 'meta_page_not_configured' });

      const replyId = await meta.replyToComment({ commentId, message: text, accessToken: creds.pageToken, platform });
      await db.verifyAdminAndCall(token, 'update_comment_manual', {
        comment_id: commentId,
        public_reply_text: text,
        public_reply_id: replyId,
        status: 'replied'
      });
      return res.status(200).json({ ok: true, replyId });
    }

    if (action === 'send_private_dm') {
      const commentId = String(body.comment_id || '').trim();
      const text = String(body.text || '').trim();
      const platform = body.platform === 'instagram' ? 'instagram' : 'facebook';
      if (!commentId || !text) return res.status(400).json({ error: 'invalid_input' });
      if (!creds.pageToken) return res.status(503).json({ error: 'meta_page_not_configured' });

      const msgId = await meta.sendPrivateReply({
        pageId: creds.pageId,
        igAccountId: creds.igAccountId,
        commentId,
        message: text,
        accessToken: creds.pageToken,
        platform
      });
      await db.verifyAdminAndCall(token, 'update_comment_manual', {
        comment_id: commentId,
        private_dm_text: text,
        private_dm_status: 'sent',
        status: 'replied'
      });
      return res.status(200).json({ ok: true, msgId });
    }

    if (action === 'hide_comment') {
      const commentId = String(body.comment_id || '').trim();
      const isHidden = body.is_hidden !== false;
      const platform = body.platform === 'instagram' ? 'instagram' : 'facebook';
      if (!commentId) return res.status(400).json({ error: 'comment_id_required' });
      if (!creds.pageToken) return res.status(503).json({ error: 'meta_page_not_configured' });

      await meta.hideComment({ commentId, isHidden, accessToken: creds.pageToken, platform });
      await db.verifyAdminAndCall(token, 'update_comment_manual', {
        comment_id: commentId,
        is_hidden: isHidden,
        status: isHidden ? 'hidden' : 'pending'
      });
      return res.status(200).json({ ok: true, isHidden });
    }

    if (action === 'send_messenger') {
      const psid = String(body.psid || '').trim();
      const text = String(body.text || '').trim();
      const platform = psid.startsWith('ig:') ? 'instagram' : 'facebook';
      if (!psid || !text) return res.status(400).json({ error: 'invalid_input' });
      if (!creds.pageToken) return res.status(503).json({ error: 'meta_page_not_configured' });

      const msgId = await meta.sendMessengerMessage({
        pageId: creds.pageId,
        igAccountId: creds.igAccountId,
        recipientId: psid,
        text,
        accessToken: creds.pageToken,
        platform
      });
      await db.verifyAdminAndCall(token, 'record_human_reply', {
        psid,
        body: text,
        external_id: msgId,
        delivery_status: 'sent',
        pause_ai: body.pause_ai === true
      });
      return res.status(200).json({ ok: true, msgId });
    }

    if (action === 'generate_ad_copy') {
      const pack = await fbAi.generateAdCopyPack({
        productId: String(body.product_id || ''),
        objective: String(body.objective || 'OUTCOME_ENGAGEMENT'),
        audienceNote: String(body.audience_note || ''),
        settings
      });
      return res.status(200).json(pack);
    }

    if (action === 'create_campaign') {
      if (!creds.adsToken || !creds.adAccountId || !creds.pageId) {
        return res.status(503).json({ error: 'meta_ads_not_configured' });
      }
      const created = await meta.createFullAdCampaign({
        adAccountId: creds.adAccountId,
        pageId: creds.pageId,
        accessToken: creds.adsToken,
        name: String(body.name || 'Master Store Ad Campaign'),
        objective: String(body.objective || 'OUTCOME_ENGAGEMENT'),
        dailyBudgetEgp: Number(body.daily_budget_egp || 150),
        countries: Array.isArray(body.countries) ? body.countries : ['EG'],
        ageMin: Number(body.age_min || 18),
        ageMax: Number(body.age_max || 45),
        status: body.status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED',
        objectStoryId: String(body.object_story_id || ''),
        message: String(body.primary_text || ''),
        headline: String(body.headline || ''),
        link: String(body.link_url || fbAi.STORE_ORIGIN),
        imageUrl: String(body.image_url || ''),
        ctaType: String(body.cta_type || 'MESSAGE_PAGE')
      });
      // Immediately sync the newly created campaign into local DB
      const fresh = await meta.syncAllAdsFromMeta({ adAccountId: creds.adAccountId, accessToken: creds.adsToken }).catch(() => []);
      if (fresh.length) {
        await db.verifyAdminAndCall(token, 'sync_ad_entities', { entities: fresh }).catch(() => {});
      }
      if (body.product_id && created.adId) {
        await db.verifyAdminAndCall(token, 'update_ad_entity_local', {
          entity_id: created.adId,
          product_id: String(body.product_id)
        }).catch(() => {});
      }
      return res.status(200).json(created);
    }

    if (action === 'update_ad_entity') {
      const entityId = String(body.entity_id || '').trim();
      if (!entityId) return res.status(400).json({ error: 'entity_id_required' });
      const status = body.status ? String(body.status).toUpperCase() : undefined;
      const dailyBudgetMinor = body.daily_budget_egp !== undefined && body.daily_budget_egp !== ''
        ? Math.round(Number(body.daily_budget_egp) * 100)
        : undefined;

      if (status || dailyBudgetMinor) {
        if (!creds.adsToken) return res.status(503).json({ error: 'meta_ads_not_configured' });
        await meta.updateAdEntity({
          entityId,
          status,
          dailyBudgetMinor,
          accessToken: creds.adsToken
        });
      }
      await db.verifyAdminAndCall(token, 'update_ad_entity_local', {
        entity_id: entityId,
        ...(status ? { status } : {}),
        ...(dailyBudgetMinor ? { daily_budget_minor: dailyBudgetMinor } : {}),
        ...(body.product_id !== undefined ? { product_id: String(body.product_id) } : {})
      });
      return res.status(200).json({ ok: true, entityId, status, dailyBudgetMinor });
    }

    if (action === 'analyze_ads') {
      const analysis = await fbAi.analyzeAdsPerformance({
        entities: Array.isArray(dash?.ad_entities) ? dash.ad_entities : [],
        settings
      });
      return res.status(200).json(analysis);
    }

    if (action === 'run_autopilot_now') {
      const report = await autopilot.runAutopilotCycle({
        forceAutopost: Boolean(body.force_autopost),
        skipAds: Boolean(body.skip_ads),
        skipPosts: Boolean(body.skip_posts),
        skipComments: Boolean(body.skip_comments)
      });
      return res.status(200).json({ ok: true, report });
    }

    if (action === 'simulate') {
      const mode = String(body.mode || 'comment');
      if (mode === 'comment') {
        const text = String(body.text || '').trim();
        if (!text) return res.status(400).json({ error: 'message_required' });
        const result = await fbAi.generateCommentAndDmReply({
          commentText: text,
          authorName: String(body.author_name || 'أحمد'),
          postMessage: String(body.post_message || ''),
          postProductId: String(body.product_id || ''),
          rules: Array.isArray(dash?.comment_rules) ? dash.comment_rules : [],
          settings
        });
        return res.status(200).json({ ok: true, mode: 'comment', result });
      }
      if (mode === 'messenger') {
        const text = String(body.text || '').trim();
        if (!text) return res.status(400).json({ error: 'message_required' });
        const adEntity = body.product_id
          ? { entity_id: 'sim_ad', name: `إعلان ${body.product_id}`, product_id: String(body.product_id) }
          : null;
        const result = await fbAi.generateMessengerReply({
          text,
          history: Array.isArray(body.history) ? body.history.slice(-16) : [],
          customerContext: { display_name: String(body.author_name || 'عميل تجريبي') },
          adEntity,
          settings
        });
        return res.status(200).json({ ok: true, mode: 'messenger', result });
      }
      if (mode === 'ad_rules') {
        const entities = Array.isArray(body.mock_entities) && body.mock_entities.length
          ? body.mock_entities
          : (Array.isArray(dash?.ad_entities) && dash.ad_entities.length ? dash.ad_entities : [
            { entity_id: 'demo_adset_1', entity_type: 'adset', name: 'ChatGPT Plus - مصر 18-35', status: 'ACTIVE', daily_budget_minor: 20000, spend_today: 95, spend_7d: 260, impressions_7d: 9400, ctr_7d: 2.3, messages_7d: 26, cost_per_result_7d: 10 },
            { entity_id: 'demo_adset_2', entity_type: 'adset', name: 'CapCut Pro - اختبار كرياتيف 2', status: 'ACTIVE', daily_budget_minor: 15000, spend_today: 60, spend_7d: 145, impressions_7d: 3100, ctr_7d: 0.52, messages_7d: 0, cost_per_result_7d: 0 }
          ]);
        const result = adsRules.evaluateAdsRules({
          entities,
          rules: Array.isArray(dash?.ad_rules) ? dash.ad_rules : [],
          settings: { ...settings, ads_autopilot_mode: 'dry_run' }
        });
        return res.status(200).json({ ok: true, mode: 'ad_rules', result });
      }
      return res.status(400).json({ error: 'invalid_sim_mode' });
    }

    return res.status(400).json({ error: 'invalid_action' });
  } catch (error) {
    const msg = String(error?.message || 'service_unavailable');
    const status = error?.status === 401 ? 401 : (msg.includes('ADMIN_REQUIRED') ? 403 : (error?.status >= 400 && error?.status < 500 ? error.status : 503));
    return res.status(status).json({
      error: status === 401 ? 'auth_required' : status === 403 ? 'admin_required' : msg.slice(0, 220)
    });
  }
};
