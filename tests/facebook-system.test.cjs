'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const meta = require('../lib/facebook-meta.cjs');
const fbAi = require('../lib/facebook-ai.cjs');
const adsRules = require('../lib/facebook-ads-rules.cjs');
const webhook = require('../api/facebook-webhook.js');
const cronHandler = require('../api/facebook-cron.js');
const autopilot = require('../lib/facebook-autopilot.cjs');

function makeRes() {
  const out = { statusCode: 200, headers: {}, body: null };
  return {
    out,
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(code) { out.statusCode = code; return this; },
    json(payload) { out.body = payload; return this; },
    send(payload) { out.body = payload; return this; }
  };
}

(async () => {
  // 1. Meta Signature & Ad Account ID normalization
  assert.equal(meta.normalizeAdAccountId('123456789'), 'act_123456789');
  assert.equal(meta.normalizeAdAccountId('act_987654'), 'act_987654');
  assert.equal(meta.normalizeAdAccountId(''), '');

  const payload = JSON.stringify({ object: 'page', entry: [] });
  const secret = 'test_meta_app_secret_1234567890';
  const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(meta.verifyMetaSignature({ headers: { 'x-hub-signature-256': validSig }, rawBody: payload }, secret), true);
  assert.equal(meta.verifyMetaSignature({ headers: { 'x-hub-signature-256': 'sha256=deadbeef' }, rawBody: payload }, secret), false);
  assert.equal(meta.verifyMetaSignature({ headers: {}, rawBody: payload }, secret), false);

  // 2. Webhook GET verification challenge
  const prevVerify = process.env.FB_VERIFY_TOKEN;
  const prevAppSecret = process.env.FB_APP_SECRET;
  process.env.FB_VERIFY_TOKEN = 'verify_master_fb_token_999';
  process.env.FB_APP_SECRET = secret;
  try {
    const rOk = makeRes();
    await webhook({
      method: 'GET',
      query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify_master_fb_token_999', 'hub.challenge': 'chal_777' }
    }, rOk);
    assert.equal(rOk.out.statusCode, 200);
    assert.equal(rOk.out.body, 'chal_777');

    const rBad = makeRes();
    await webhook({
      method: 'GET',
      query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'chal_777' }
    }, rBad);
    assert.equal(rBad.out.statusCode, 403);

    // Invalid POST signature must return 401
    const rSig = makeRes();
    await webhook({
      method: 'POST',
      headers: { 'x-hub-signature-256': 'sha256=invalid' },
      body: { object: 'page', entry: [] }
    }, rSig);
    assert.equal(rSig.out.statusCode, 401);
  } finally {
    if (prevVerify === undefined) delete process.env.FB_VERIFY_TOKEN; else process.env.FB_VERIFY_TOKEN = prevVerify;
    if (prevAppSecret === undefined) delete process.env.FB_APP_SECRET; else process.env.FB_APP_SECRET = prevAppSecret;
  }

  // 3. Facebook text formatting & Spam/Competitor Detection
  const formatted = fbAi.formatForFacebook('**عرض خاص** على *ChatGPT Plus* [اطلب هنا](/products/chatgpt-plus.html?plan=0)');
  assert(!formatted.includes('**'), 'must strip markdown bold');
  assert(!formatted.includes('*ChatGPT'), 'must strip whatsapp italic/bold asterisks');
  assert(formatted.includes('https://master-pi-six.vercel.app/products/chatgpt-plus.html?plan=0'), 'must expand store links');

  assert.equal(fbAi.detectSpamOrCompetitor('عندي ارخص تواصل معايا خاص').isSpam, true);
  assert.equal(fbAi.detectSpamOrCompetitor('متوفر عندنا تواصل واتس 01012345678').isSpam, true);
  assert.equal(fbAi.detectSpamOrCompetitor('بكام اشتراك ChatGPT Plus؟').isSpam, false);
  assert.equal(fbAi.isComplaintComment('دفعت الفلوس والحساب مش شغال').valueOf(), true);

  // 4. Comment Automation Pipeline (Loop guard, Spam auto-hide, Price inquiry -> Public + Private DM, Complaint -> Handoff)
  const sampleRules = [
    { id: 'r-spam', name: 'سبام', enabled: true, priority: 10, post_id: '', match_type: 'spam', keywords: ['عندي ارخص'], action_public_reply: false, action_private_dm: false, action_like: false, action_hide: true, reply_mode: 'template' },
    { id: 'r-price', name: 'سعر', enabled: true, priority: 20, post_id: '', match_type: 'keywords', keywords: ['بكام', 'السعر', 'تفاصيل'], action_public_reply: true, action_private_dm: true, action_like: true, action_hide: false, reply_mode: 'ai' },
    { id: 'r-comp', name: 'شكوى', enabled: true, priority: 30, post_id: '', match_type: 'complaint', keywords: ['مشكلة', 'دفعت'], action_public_reply: true, action_private_dm: true, action_like: false, action_hide: false, reply_mode: 'template', public_template: 'أسفين يا {name}، بعتنالك خاص.', private_dm_template: 'فريق الدعم هيتابع معاك يا {name}.' }
  ];

  // 4a. Self-comment loop guard
  const completedOps = [];
  const mockDb = (overrides = {}) => ({
    async workerRpc(op, args) {
      completedOps.push({ op, args });
      if (op === 'record_comment') {
        return {
          duplicate: false,
          settings: { bot_enabled: true, comment_auto_reply_enabled: true, comment_private_dm_enabled: true, comment_auto_like_enabled: true, comment_auto_hide_spam: true, max_replies_per_hour: 60, page_id: 'PAGE_99', ai_provider: 'catalog_only', ...overrides.settings },
          post: overrides.post || null,
          rules: sampleRules,
          hourly_replies: 2
        };
      }
      return { ok: true };
    }
  });

  const metaCalls = [];
  const mockMeta = {
    resolveCredentials: () => ({ pageToken: 'tok_test', pageId: 'PAGE_99', igAccountId: '' }),
    async hideComment(a) { metaCalls.push(['hide', a]); return true; },
    async likeComment(a) { metaCalls.push(['like', a]); return true; },
    async replyToComment(a) { metaCalls.push(['reply', a]); return 'rep_1'; },
    async sendPrivateReply(a) { metaCalls.push(['dm', a]); return 'dm_1'; },
    async sendSenderAction() { return true; },
    async sendMessengerMessage(a) { metaCalls.push(['messenger', a]); return 'mid_out_1'; },
    async fetchUserProfile() { return { display_name: 'كريم أحمد', profile_pic: '' }; }
  };

  const selfRes = await webhook._internals.processCommentEvent({
    commentId: 'c_self', postId: 'p_1', authorId: 'PAGE_99', authorName: 'Master Store', message: 'ردنا على العميل',
    dbClient: mockDb(), metaClient: mockMeta
  });
  assert.equal(selfRes.skipped, 'self_comment');
  assert.equal(metaCalls.length, 0);

  // 4b. Spam comment -> hidden only, no reply/DM
  const spamRes = await webhook._internals.processCommentEvent({
    commentId: 'c_spam', postId: 'p_1', authorId: 'u_bad', authorName: 'منافس', message: 'عندي ارخص تواصل معايا خاص',
    dbClient: mockDb(), metaClient: mockMeta
  });
  assert.equal(spamRes.isHidden, true);
  assert.equal(spamRes.status, 'hidden');
  assert.deepEqual(metaCalls.map(c => c[0]), ['hide']);

  // 4c. Inquiry comment -> like + public reply + private DM
  metaCalls.length = 0;
  const mockAi = {
    async generateCommentAndDmReply() {
      return {
        status: 'replied', shouldHide: false, shouldLike: true, setHandoff: false,
        matchedRuleId: 'r-price', publicReply: 'منورنا يا أحمد 🌸 بعتنالك التفاصيل في الرسايل 📩',
        privateDm: 'تفاصيل ChatGPT Plus بالأسعار الحية: https://master-pi-six.vercel.app/products/chatgpt-plus.html',
        intent: 'price', leadProductId: 'chatgpt-plus'
      };
    },
    async generateMessengerReply({ adEntity }) {
      return {
        text: `أهلًا بيك! تفاصيل ${adEntity?.name || 'الباقات'} جاهزة.`,
        quickReplies: [{ title: 'الأسعار والباقات', payload: 'SHOW_PLANS' }],
        replyMode: 'ai', provider: 'test', model: 'm1', intent: 'inquiry',
        leadProductId: adEntity?.product_id || 'chatgpt-plus', hasCheckoutLink: true, setHandoff: false, latencyMs: 12
      };
    }
  };
  const inqRes = await webhook._internals.processCommentEvent({
    commentId: 'c_inq', postId: 'p_1', authorId: 'u_1', authorName: 'أحمد حسن', message: 'بكام ChatGPT Plus؟',
    dbClient: mockDb(), metaClient: mockMeta, aiClient: mockAi
  });
  assert.equal(inqRes.status, 'replied');
  assert.equal(inqRes.isLiked, true);
  assert.equal(inqRes.privateDmStatus, 'sent');
  assert.deepEqual(metaCalls.map(c => c[0]), ['like', 'reply', 'dm']);

  // 4d. Complaint comment -> handoff + owner alert
  completedOps.length = 0;
  metaCalls.length = 0;
  const compRes = await webhook._internals.processCommentEvent({
    commentId: 'c_comp', postId: 'p_1', authorId: 'u_2', authorName: 'سارة', message: 'دفعت الفلوس ومفيش تفعيل',
    dbClient: mockDb(), metaClient: mockMeta, aiClient: fbAi
  });
  assert.equal(compRes.status, 'handoff');
  assert(completedOps.some(x => x.op === 'owner_alert'), 'complaint must trigger owner alert');

  // 5. Messenger event with Click-to-Messenger Ad Referral & Echo filtering
  metaCalls.length = 0;
  const echoRes = await webhook._internals.processMessengerEvent({
    event: { sender: { id: 'u_10' }, message: { mid: 'm_echo', is_echo: true, text: 'bot echo' } },
    dbClient: mockDb(), metaClient: mockMeta, aiClient: mockAi
  });
  assert.equal(echoRes.skipped, 'no_text_or_echo');

  const msgDbCalls = [];
  const msgDb = {
    async workerRpc(op, args) {
      msgDbCalls.push({ op, args });
      if (op === 'inbound_message') {
        return {
          duplicate: false,
          settings: { bot_enabled: true, messenger_auto_reply_enabled: true, max_replies_per_hour: 60 },
          contact: { psid: 'u_10', display_name: 'كريم أحمد', ai_paused: false, opt_out: false },
          thread: { source_ad_id: args.ad_id, lead_product_id: 'chatgpt-plus' },
          ad_entity: { entity_id: 'ad_555', name: 'حملة ChatGPT Plus', product_id: 'chatgpt-plus' },
          hourly_replies: 1,
          recent_messages: []
        };
      }
      return { ok: true };
    }
  };
  const msgRes = await webhook._internals.processMessengerEvent({
    event: {
      sender: { id: 'u_10' },
      message: { mid: 'm_100', text: 'تفاصيل العرض لو سمحت' },
      referral: { ad_id: 'ad_555', ads_context_data: { ad_title: 'عرض ChatGPT' } }
    },
    dbClient: msgDb, metaClient: mockMeta, aiClient: mockAi
  });
  assert.equal(msgRes.ok, true);
  assert.equal(msgDbCalls[0].args.ad_id, 'ad_555');
  assert.equal(metaCalls[0][0], 'messenger');
  assert(metaCalls[0][1].text.includes('حملة ChatGPT Plus'));

  // 6. Automated Ads Rules Engine (Stop-Loss, Scale Winner + Ceiling, Cooldown, Daily Spend Kill-Switch)
  const rulesSet = [
    { id: 'ar1', name: 'وقف صرف بدون رسائل', enabled: true, target_type: 'adset', metric: 'spend_no_results', operator: 'gte', threshold: 120, min_spend_egp: 120, min_impressions: 500, action: 'pause', action_value: 0, max_daily_budget_egp: 1000, cooldown_hours: 24 },
    { id: 'ar2', name: 'تزويد الرابح +20%', enabled: true, target_type: 'adset', metric: 'cost_per_result_7d', operator: 'lte', threshold: 12, min_spend_egp: 80, min_impressions: 1000, action: 'scale_up_pct', action_value: 20, max_daily_budget_egp: 220, cooldown_hours: 24 }
  ];
  const entities = [
    { entity_id: 'camp_1', entity_type: 'campaign', name: 'Campaign Main', status: 'ACTIVE', spend_today: 150, spend_7d: 600, impressions_7d: 20000 },
    { entity_id: 'adset_bleed', entity_type: 'adset', name: 'Bleeder AdSet', status: 'ACTIVE', daily_budget_minor: 15000, spend_today: 60, spend_7d: 140, impressions_7d: 2500, messages_7d: 0, leads_7d: 0, purchases_7d: 0 },
    { entity_id: 'adset_win', entity_type: 'adset', name: 'Winner AdSet', status: 'ACTIVE', daily_budget_minor: 20000, spend_today: 90, spend_7d: 200, impressions_7d: 8000, messages_7d: 20, cost_per_result_7d: 10 },
    { entity_id: 'adset_cool', entity_type: 'adset', name: 'Cooldown AdSet', status: 'ACTIVE', daily_budget_minor: 15000, spend_today: 40, spend_7d: 180, impressions_7d: 5000, messages_7d: 20, cost_per_result_7d: 9, last_rule_action_at: new Date().toISOString() }
  ];

  const evalLive = adsRules.evaluateAdsRules({
    entities,
    rules: rulesSet,
    settings: { ads_autopilot_mode: 'live', ads_daily_spend_cap_egp: 500, ads_max_budget_increase_pct: 20 }
  });
  assert.equal(evalLive.dryRun, false);
  assert.equal(evalLive.dailySpendGuardTriggered, false);
  assert.equal(evalLive.decisions.length, 2, 'must pause bleeder, scale winner, and skip cooldown adset');
  assert.equal(evalLive.decisions[0].entity_id, 'adset_bleed');
  assert.equal(evalLive.decisions[0].action, 'pause');
  assert.equal(evalLive.decisions[1].entity_id, 'adset_win');
  assert.equal(evalLive.decisions[1].after_state.daily_budget_minor, 22000, 'must cap scale-up at max_daily_budget_egp (220 EGP = 22000 minor)');

  // Daily spend kill-switch overrides everything
  const evalKill = adsRules.evaluateAdsRules({
    entities: [{ ...entities[0], spend_today: 520 }],
    rules: rulesSet,
    settings: { ads_autopilot_mode: 'live', ads_daily_spend_cap_egp: 500 }
  });
  assert.equal(evalKill.dailySpendGuardTriggered, true);
  assert.equal(evalKill.decisions.length, 1);
  assert.equal(evalKill.decisions[0].action, 'pause');
  assert.equal(evalKill.decisions[0].entity_id, 'camp_1');

  // 7. Cron endpoint authentication guard
  assert.equal(cronHandler._internals.isAuthorizedCron({ headers: {} }, { CRON_SECRET: 'super_secret_cron_token_123456' }), false);
  assert.equal(cronHandler._internals.isAuthorizedCron({ headers: { authorization: 'Bearer wrong' } }, { CRON_SECRET: 'super_secret_cron_token_123456' }), false);
  assert.equal(cronHandler._internals.isAuthorizedCron({ headers: { authorization: 'Bearer super_secret_cron_token_123456' } }, { CRON_SECRET: 'super_secret_cron_token_123456' }), true);

  const rUnauth = makeRes();
  await cronHandler({ method: 'POST', headers: {} }, rUnauth);
  assert.equal(rUnauth.out.statusCode, 401);

  // 8. Autopilot cycle end-to-end with mocks (publishes scheduled post + executes live ad pause)
  const autoMetaWrites = [];
  const autoReport = await autopilot.runAutopilotCycle({
    skipComments: true,
    dbClient: {
      async workerRpc(op) {
        if (op === 'due_posts') {
          return {
            settings: { autopost_enabled: false, page_id: 'PAGE_99' },
            posts_today: 0,
            due: [{ id: 'post_due_1', message: 'عرض مجدول', link_url: 'https://master-pi-six.vercel.app/' }],
            recent_product_ids: []
          };
        }
        if (op === 'get_ads_automation_state') {
          return {
            settings: { ads_autopilot_mode: 'live', ads_daily_spend_cap_egp: 500, ads_max_budget_increase_pct: 20, page_id: 'PAGE_99', ad_account_id: 'act_111' },
            ad_entities: entities,
            ad_rules: rulesSet,
            recent_posts: []
          };
        }
        return { ok: true };
      }
    },
    metaClient: {
      resolveCredentials: () => ({ pageToken: 'ptok', adsToken: 'atok', pageId: 'PAGE_99', adAccountId: 'act_111' }),
      async publishPagePost(a) { autoMetaWrites.push(['post', a]); return { fbPostId: 'PAGE_99_12345' }; },
      async syncAllAdsFromMeta() { return entities; },
      async updateAdEntity(a) { autoMetaWrites.push(['ad', a]); return { ok: true }; }
    }
  });
  assert.equal(autoReport.scheduledPostsPublished, 1);
  assert.equal(autoReport.adDecisions.length, 2);
  assert.equal(autoMetaWrites.filter(w => w[0] === 'post').length, 1);
  assert.equal(autoMetaWrites.filter(w => w[0] === 'ad').length, 2);

  // 8b. Post Generator, Ad Copy Pack & Ads Performance Audit (offline deterministic catalog_only verification)
  const offlineFetcher = async () => ({ ok: false, status: 503, async json() { return {}; }, async text() { return ''; } });
  const genPost = await fbAi.generateFacebookPost({
    productId: 'chatgpt-plus',
    tone: 'egyptian_sales',
    settings: { ai_provider: 'catalog_only', autopost_include_price: true, autopost_include_link: true },
    fetcher: offlineFetcher
  });
  assert.equal(genPost.ok, true);
  assert.equal(genPost.productId, 'chatgpt-plus');
  assert(genPost.message.includes('MASTER STORE'));
  assert(genPost.linkUrl.includes('/products/chatgpt-plus.html'));

  const adPack = await fbAi.generateAdCopyPack({
    productId: 'chatgpt-plus',
    objective: 'OUTCOME_ENGAGEMENT',
    settings: { ai_provider: 'catalog_only' },
    fetcher: offlineFetcher
  });
  assert.equal(adPack.ok, true);
  assert.equal(adPack.variants.length, 3);
  assert(adPack.variants[0].headline.length > 5);

  const audit = await fbAi.analyzeAdsPerformance({
    entities,
    settings: { ai_provider: 'catalog_only', ads_currency: 'EGP' },
    fetcher: offlineFetcher
  });
  assert.equal(audit.ok, true);
  assert.equal(audit.winners, 2);
  assert.equal(audit.bleeders, 1);

  // 9. Static UI, CSP, Privacy & Config integrity checks
  const fbHtml = fs.readFileSync(path.join(root, 'facebook-admin.html'), 'utf8');
  const fbJs = fs.readFileSync(path.join(root, 'facebook-admin.js'), 'utf8');
  assert(fbHtml.includes('noindex,nofollow,noarchive'), 'facebook-admin.html must have noindex,nofollow,noarchive');
  assert(fbHtml.includes('name="referrer" content="no-referrer"'), 'facebook-admin.html must set no-referrer');
  assert(!/\bonclick\s*=|\bonchange\s*=|\bonsubmit\s*=/i.test(fbHtml), 'facebook-admin.html must not contain inline event handlers (strict CSP)');
  assert(!/<script(?:\s+[^>]*)?>(?!\s*<\/script>)/i.test(fbHtml), 'facebook-admin.html must not contain inline scripts');
  new vm.Script(fbJs, { filename: 'facebook-admin.js' });

  for (const adminPage of ['admin.html', 'management.html', 'whatsapp-admin.html']) {
    assert(fs.readFileSync(path.join(root, adminPage), 'utf8').includes('href="facebook-admin.html"'), `${adminPage} must link to facebook-admin.html`);
  }
  const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  assert(!sitemap.includes('facebook-admin.html'), 'facebook-admin.html must NOT appear in sitemap.xml');

  const vercelCfg = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  assert(vercelCfg.headers.some(h => h.source === '/facebook-admin.html'), 'vercel.json must have privacy headers for /facebook-admin.html');
  assert(vercelCfg.functions['api/facebook-webhook.js'], 'vercel.json must configure api/facebook-webhook.js');
  assert(vercelCfg.functions['api/facebook-admin.js'], 'vercel.json must configure api/facebook-admin.js');
  assert(vercelCfg.functions['api/facebook-cron.js'], 'vercel.json must configure api/facebook-cron.js');
  assert.equal(vercelCfg.schedules['facebook-autopilot'].path, '/api/facebook-cron');

  console.log('PASS: Facebook & Meta Ads automation system verified (signatures, webhook, spam moderation, comment->DM, Messenger ad attribution, ads rules & kill-switch, cron auth, autopilot cycle, CSP & privacy headers).');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
