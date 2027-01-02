'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ai = require('../lib/whatsapp-ai.cjs');
const antiban = require('../lib/whatsapp-antiban.cjs');
const webhook = require('../api/whatsapp-webhook.js');
const adminApi = require('../api/whatsapp-admin.js');
const build = require('../scripts/prepare-public.cjs');

const root = path.resolve(__dirname, '..');

async function runTests() {
  // 1. Phone normalization & anti-ban rules
  assert.equal(antiban.normalizePhone('01500950624'), '201500950624');
  assert.equal(antiban.normalizePhone('٠١٠١٢٣٤٥٦٧٨'), '201012345678');
  assert.equal(antiban.normalizePhone('+20 112 345 6789'), '201123456789');
  assert.equal(antiban.normalizePhone('00966501234567'), '966501234567');
  assert.equal(antiban.normalizePhone('123'), null);

  assert.equal(antiban.isCairoQuietHour(3, 1, 8), true);
  assert.equal(antiban.isCairoQuietHour(8, 1, 8), false);
  assert.equal(antiban.isCairoQuietHour(23, 22, 6), true);
  assert.equal(antiban.isCairoQuietHour(14, 22, 6), false);

  const delay = antiban.randomDelayMs(30, 50, () => 0.5);
  assert.equal(delay, 40000);
  assert.equal(antiban.isBanWarningError('WhatsApp connection closed 403 banned'), true);
  assert.equal(antiban.isBanWarningError('Connection Closed'), false);
  assert.equal(antiban.isBanWarningError('Stream Errored (restart required)'), false);
  assert.equal(antiban.isBanWarningError('temporary socket timeout'), false);

  // 2. Opt-out & handoff detection without false positives
  assert.equal(ai.isOptOutMessage('إيقاف'), true);
  assert.equal(ai.isOptOutMessage('STOP'), true);
  assert.equal(ai.isOptOutMessage('إلغاء الإعلانات'), true);
  assert.equal(ai.isOptOutMessage('التطبيق متوقف عندي'), false);

  assert.equal(ai.isHandoffRequest('حولت المبلغ على فودافون كاش'), true);
  assert.equal(ai.isHandoffRequest('عايز اكلم موظف'), true);
  assert.equal(ai.isHandoffRequest('بكام شات جي بي تي'), false);

  assert.equal(
    ai.formatForWhatsApp('**عرض خاص** [راجع الباقة](/products/elevenlabs.html?plan=1)'),
    '*عرض خاص* راجع الباقة: https://master-pi-six.vercel.app/products/elevenlabs.html?plan=1'
  );

  // 3. Capabilities boolean-only check
  const caps = ai.getCapabilities({
    GEMINI_API_KEY: 'secret-gemini',
    WHATSAPP_ACCESS_TOKEN: 'meta-tok',
    WHATSAPP_PHONE_NUMBER_ID: '12345'
  });
  assert.equal(caps.metaCloudConfigured, true);
  assert.equal(caps.providers.gemini, true);
  assert.equal(caps.providers.groq, false);
  assert.equal(JSON.stringify(caps).includes('secret-gemini'), false);
  assert.equal(JSON.stringify(caps).includes('meta-tok'), false);

  // 4. Hybrid AI + Verified Catalog fallback tests
  const livePlans = [
    { product_id: 'elevenlabs', plan_index: 1, price_piasters: 125000, available: true, max_quantity: 5 },
    { product_id: 'capcut-pro', plan_index: 2, price_piasters: 30000, available: true, max_quantity: 5 }
  ];
  const liveDiscount = [{ two: 3, three: 5, four: 7, five: 10 }];

  const mockSupabaseFetch = async (url) => {
    const s = String(url);
    if (s.includes('master_store_plans')) return { ok: true, json: async () => livePlans };
    if (s.includes('master_store_discount_rules')) return { ok: true, json: async () => liveDiscount };
    throw new Error('unexpected_url_' + s);
  };

  // Catalog-only greeting personalized with customerContext
  const greet = await ai.generateWhatsAppReply({
    text: 'السلام عليكم',
    customerContext: { displayName: 'أحمد علي', subscriptions: [{ product: 'CapCut Pro' }] },
    settings: { ai_provider: 'hybrid' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(greet.replyMode, 'catalog');
  assert.equal(greet.intent, 'greeting');
  assert(greet.text.includes('أحمد'));
  assert(greet.text.includes('CapCut Pro'));
  // An ordinal refers to the last offer, never the catalogue index.
  const offer = [{ role: 'assistant', content: [
    '1) /products/elevenlabs.html?plan=1',
    '2) /products/capcut-pro.html?plan=2'
  ].join('\n') }];
  const salesReply = (text, history = offer, fetcher = mockSupabaseFetch) =>
    ai.generateWhatsAppReply({ text, history, fetcher, settings: { ai_provider: 'catalog_only' }, env: {} });
  const chosen = await salesReply('هاخد التانية');
  assert.equal(chosen.intent, 'checkout');
  assert.match(chosen.text, /300 جنيه/);
  assert.match(chosen.text, /capcut-pro.html\?plan=2/);
  assert.doesNotMatch(chosen.text, /elevenlabs/i);
  assert.match(chosen.text, /شراء الآن/);
  assert.equal((await salesReply('الأولى')).leadProductId, 'elevenlabs');
  assert.equal((await salesReply('هاخدها')).intent, 'clarify_plan');
  assert.equal((await salesReply('هاخد التانية', offer, async () => { throw Error('offline'); })).hasCheckoutLink, false);
  assert.equal((await salesReply('هاخد التانية', offer, async url =>
    url.includes('ms_store_ops') ? { ok: true, json: async () => [{ ...livePlans[1], units: 0 }] } : mockSupabaseFetch(url)
  )).hasCheckoutLink, false);
  assert.match((await salesReply('غالي عليا')).text, /حدود كام/);
  const quoteOffer = (text, history = [{ role:'assistant', content:'/products/capcut-pro.html?plan=2' }], pct) =>
    ai.generateWhatsAppReply({ text, history, fetcher:mockSupabaseFetch, env:{},
      issueOffer: async (id, index, final) => ({
        base: id === 'capcut-pro' && index === 2 ? 30000 : 0, percent:pct ?? (final ? 10 : 5),
        code:'WAMS-'+'A'.repeat(21), expires:new Date(Date.now()+3600000).toISOString()
      }) });
  const assistant = content => ({ role:'assistant', content });
  const user = content => ({ role:'user', content });
  const compare = await salesReply('ايه الفرق بينهم؟',offer);
  assert.match(compare.text,/950 جنيه/);
  assert.match(compare.text,/CapCut Pro/);
  const zoom = await salesReply('التانية ضمانها ايه؟',offer);
  const narrowed = [...offer,user('التانية ضمانها ايه؟'),assistant(zoom.text)];
  assert.equal((await salesReply('لا قصدي الأولى',narrowed)).leadProductId,'elevenlabs');
  assert.equal((await salesReply('لا مش كاب كات قصدي ElevenLabs بكام',narrowed)).leadProductId,'elevenlabs');
  assert.equal((await salesReply('هاخد الثانية',narrowed)).leadProductId,'capcut-pro');
  assert.doesNotMatch((await salesReply('تسلم يا غالي',narrowed)).text,/جنيه|خصم|ميزاني/);
  assert.match((await salesReply('الاشتراك مش شغال',narrowed)).text,/رسالة الخطأ/);
  assert.doesNotMatch((await salesReply('الاشتراك مش شغال',narrowed)).text,/شراء|خصم/);
  const initial = await quoteOffer('مفيش خصم؟');
  assert.doesNotMatch(initial.text,/WAMS-/);
  assert.doesNotMatch((await quoteOffer('آخر سعر كام؟')).text,/WAMS-/);
  const discussed = [user('مفيش خصم؟'), assistant(initial.text)];
  assert.doesNotMatch((await quoteOffer('لسه غالي',discussed)).text,/WAMS-/);
  const budgetOnly = await quoteOffer('٢٨٠',discussed);
  assert.doesNotMatch(budgetOnly.text,/WAMS-/);
  assert.doesNotMatch((await quoteOffer('جاهز للدفع',[...discussed,user('٢٨٠'),assistant(budgetOnly.text)])).text,/WAMS-|285 جنيه/);
  const firstOffer = await quoteOffer('معايا ٢٨٠ جنيه وهدفع دلوقتي', discussed);
  assert.doesNotMatch(firstOffer.text,/WAMS-|285 جنيه/);
  const negotiated = [...discussed,user('معايا 280 جنيه وهدفع دلوقتي'),assistant(firstOffer.text)];
  assert.doesNotMatch((await quoteOffer('لسه غالي', negotiated)).text,/270 جنيه|WAMS-/);
  const lastPrice=await quoteOffer("آخري 270 جنيه وهاخدها دلوقتي",negotiated);
  assert.match(lastPrice.text,/بسعر 300 جنيه/);
  assert.doesNotMatch(lastPrice.text,/WAMS-|بسعر 270 جنيه|هتدفع.*270/);
  assert.equal(lastPrice.discountDecision,null);
  assert.doesNotMatch((await quoteOffer('تمام',negotiated)).text,/WAMS-|285 جنيه/);
  assert.doesNotMatch((await quoteOffer('معايا 200 جنيه وهدفع دلوقتي',discussed)).text,/WAMS-/);
  const conversation = [user('كاب كات بكام؟'),assistant('CapCut Pro /products/capcut-pro.html?plan=2'),
    user('ينفع انستاباي؟'),assistant('أيوه'),user('طب وفودافون؟'),assistant('متاح'),user('تمام'),assistant('تحت أمرك')];
  assert.match((await salesReply('عليه ضمان؟',conversation)).text,/الضمان: ضمان كامل/);
  assert.match((await salesReply('طب التفعيل ازاي؟',conversation)).text,/التفعيل:/);
  assert.equal((await salesReply('هاخدها',conversation)).intent,'checkout');
  assert.equal((await salesReply('طب بكام؟',conversation)).leadProductId,'capcut-pro');
  assert.equal((await salesReply('طب وسعر ElevenLabs؟',conversation)).leadProductId,'elevenlabs');
  assert.equal((await salesReply('مدته كام؟',[user('كاب كات'),assistant('أهلا'),...conversation.slice(2)])).leadProductId,'capcut-pro');
  assert.doesNotMatch((await salesReply('مدته كام؟',[])).text,/1600 Credits/);
  assert.doesNotMatch((await quoteOffer('خصم 50%',undefined,50)).text,/WAMS-/);
  assert.doesNotMatch((await quoteOffer('خصم',offer)).text,/WAMS-/);
  assert.doesNotMatch((await quoteOffer('هفكر')).text,/WAMS-/);
  assert.doesNotMatch((await salesReply('هفكر')).text, /https|؟/);
  assert.equal((await salesReply('أنا دفعت ولسه مستني')).setHandoff, true);
  assert.equal((await salesReply('لو دفعت امتى التفعيل؟')).setHandoff, false);


  // Catalog-only discount rules from Supabase
  const disc = await ai.generateWhatsAppReply({
    text: 'عندكم خصم لو طلبت 3 اشتراكات؟',
    settings: { ai_provider: 'hybrid' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(disc.replyMode, 'catalog');
  assert(!disc.text.includes('5%'));
  assert.match(disc.text,/4 حسابات.*الشهر الرابع/);
  assert(disc.text.includes('10%'));

  // Opt-out reply sets flag
  const optOutReply = await ai.generateWhatsAppReply({
    text: 'ايقاف',
    settings: { ai_provider: 'hybrid' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(optOutReply.setOptOut, true);

  // Handoff reply sets flag
  const handoffReply = await ai.generateWhatsAppReply({
    text: 'حولت المبلغ وعايز تأكيد',
    settings: { ai_provider: 'hybrid' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(handoffReply.setHandoff, true);

  // Gemini AI provider routing + customerContext + WhatsApp link formatting (including greeting -> human employee AI)
  const geminiFetch = async (url, opts) => {
    const s = String(url);
    if (s.includes('supabase.co')) return mockSupabaseFetch(url, opts);
    if (s.includes('generativelanguage.googleapis.com')) {
      assert.equal(opts.headers['x-goog-api-key'], 'test-gem-key');
      const payload = JSON.parse(opts.body);
      assert(payload.systemInstruction.parts[0].text.includes('CapCut Pro'));
      assert.match(payload.systemInstruction.parts[0].text, /دليل البيع على واتساب/);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'أهلاً بيك يا أحمد! **CapCut Pro** متاح بـ 300 جنيه [اطلب الآن](/products/capcut-pro.html?plan=2)' }] } }]
        })
      };
    }
    throw new Error('unexpected_' + s);
  };
  const aiRes = await ai.generateWhatsAppReply({
    text: 'السلام عليكم بكام التجديد؟',
    customerContext: { displayName: 'أحمد', subscriptions: [{ product: 'CapCut Pro' }] },
    settings: { ai_provider: 'gemini' },
    fetcher: geminiFetch,
    env: { GEMINI_API_KEY: 'test-gem-key' }
  });
  assert.equal(aiRes.replyMode, 'ai');
  assert.equal(aiRes.provider, 'gemini');
  assert(aiRes.text.includes('*CapCut Pro*'));
  assert(aiRes.text.includes('https://master-pi-six.vercel.app/products/capcut-pro.html?plan=2'));
  assert.equal(aiRes.hasCheckoutLink, true);

  // OpenAI-compatible / MoonAPI gateway omits duplicate max_completion_tokens alongside max_tokens
  const openAiCompatFetch = async (url, opts) => {
    const s = String(url);
    if (s.includes('supabase.co')) return mockSupabaseFetch(url);
    if (s === 'https://moonapi.site/v1/chat/completions') {
      const payload = JSON.parse(opts.body);
      assert.equal(payload.model, 'gpt-6.3-astra');
      assert.equal(payload.max_tokens, 700);
      assert.equal(payload.max_completion_tokens, undefined);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'أهلاً بيك! كاب كات برو متاح بـ 300 جنيه.' } }]
        })
      };
    }
    throw new Error('unexpected_' + s);
  };
  const compatRes = await ai.generateWhatsAppReply({
    text: 'بكام كاب كات؟',
    settings: { ai_provider: 'hybrid' },
    fetcher: openAiCompatFetch,
    env: { AI_BASE_URL: 'https://moonapi.site/v1', AI_API_KEY: 'test-moon-key', AI_MODEL: 'gpt-6.3-astra' }
  });
  assert.equal(compatRes.replyMode, 'ai');
  assert.equal(compatRes.provider, 'openai_compatible');
  assert.equal(compatRes.model, 'gpt-6.3-astra');

  // Automatic fallback to verified catalog when AI provider returns 429/500
  const failingAiFetch = async (url) => {
    const s = String(url);
    if (s.includes('supabase.co')) return mockSupabaseFetch(url);
    return { ok: false, status: 429, json: async () => ({ error: 'rate_limited' }) };
  };
  const fallbackRes = await ai.generateWhatsAppReply({
    text: 'إليفن لابس 3 شهور بكام',
    settings: { ai_provider: 'groq' },
    fetcher: failingAiFetch,
    env: { GROQ_API_KEY: 'test-groq-key' }
  });
  assert.equal(fallbackRes.replyMode, 'catalog');
  assert(fallbackRes.text.includes('1250'));
  assert(fallbackRes.text.includes('https://master-pi-six.vercel.app/products/elevenlabs.html?plan=1'));

  // Campaign variant generator produces 3 variants with live price
  const campCopy = await ai.generateCampaignVariants({
    productId: 'capcut-pro',
    segment: 'previous_buyers',
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(campCopy.variants.length, 3);
  assert(campCopy.variants[0].includes('300'));
  assert(campCopy.offerUrl.includes('/products/capcut-pro.html'));

  // 5. Meta webhook verification & signature check
  const savedVerify = process.env.WHATSAPP_VERIFY_TOKEN;
  const savedSecret = process.env.WHATSAPP_APP_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = 'verify-secret-123';
  process.env.WHATSAPP_APP_SECRET = 'app-secret-abc';

  try {
    const makeRes = () => {
      const out = { statusCode: 200, body: null, headers: {} };
      return {
        out,
        setHeader(k, v) { out.headers[k] = v; },
        status(n) { out.statusCode = n; return this; },
        send(v) { out.body = v; return this; },
        json(v) { out.body = v; return this; }
      };
    };

    const r1 = makeRes();
    await webhook({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-secret-123', 'hub.challenge': '998877' } }, r1);
    assert.equal(r1.out.statusCode, 200);
    assert.equal(r1.out.body, '998877');

    const r2 = makeRes();
    await webhook({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '998877' } }, r2);
    assert.equal(r2.out.statusCode, 403);

    const payload = { object: 'whatsapp_business_account', entry: [] };
    const raw = JSON.stringify(payload);
    const sig = 'sha256=' + crypto.createHmac('sha256', 'app-secret-abc').update(raw).digest('hex');

    const r3 = makeRes();
    await webhook({ method: 'POST', headers: { 'x-hub-signature-256': 'sha256=deadbeef' }, rawBody: raw, body: payload }, r3);
    assert.equal(r3.out.statusCode, 401);

    const r4 = makeRes();
    await webhook({ method: 'POST', headers: { 'x-hub-signature-256': sig }, rawBody: raw, body: payload }, r4);
    assert.equal(r4.out.statusCode, 200);
    assert.equal(r4.out.body.ok, true);

    // Admin API rejects unauthenticated call
    const r5 = makeRes();
    await adminApi({ method: 'POST', headers: {}, body: { action: 'capabilities' } }, r5);
    assert.equal(r5.out.statusCode, 401);
  } finally {
    if (savedVerify === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN; else process.env.WHATSAPP_VERIFY_TOKEN = savedVerify;
    if (savedSecret === undefined) delete process.env.WHATSAPP_APP_SECRET; else process.env.WHATSAPP_APP_SECRET = savedSecret;
  }

  // 6. End-to-end Meta webhook inbound -> catalog/AI reply -> Meta send -> outbound log
  const savedSrv = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const savedTok = process.env.WHATSAPP_ACCESS_TOKEN;
  const savedPid = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const origGlobalFetch = global.fetch;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'srv-test-key';
  process.env.WHATSAPP_ACCESS_TOKEN = 'wa-access-test';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '999888777';

  try {
    const rpcCalls = [];
    let metaSent = null;
    global.fetch = async (url, opts) => {
      const s = String(url);
      if (s.includes('/rest/v1/rpc/ms_wa_worker')) {
        const body = JSON.parse(opts.body);
        rpcCalls.push(body);
        if (body.op === 'inbound') {
          return {
            ok: true,
            json: async () => ({
              duplicate: false,
              contact: { phone: body.args.phone, ai_paused: false, opt_out: false },
              settings: { bot_enabled: true, channel_mode: 'meta_cloud', ai_provider: 'hybrid' },
              recent_messages: [{ role: 'user', content: body.args.body }]
            })
          };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      }
      if (s.includes('/rest/v1/master_store_plans')) return { ok: true, json: async () => livePlans };
      if (s.includes('/rest/v1/master_store_discount_rules')) return { ok: true, json: async () => liveDiscount };
      if (s.includes('graph.facebook.com')) {
        metaSent = JSON.parse(opts.body);
        return { ok: true, json: async () => ({ messages: [{ id: 'wamid.sent.1' }] }) };
      }
      if (s.includes('/auth/v1/user')) {
        return { ok: true, json: async () => ({ id: 'admin-user-1' }) };
      }
      if (s.includes('/rest/v1/rpc/ms_wa_admin')) {
        return {
          ok: true,
          json: async () => ({
            settings: { bot_enabled: true, ai_provider: 'hybrid', channel_mode: 'hybrid' }
          })
        };
      }
      throw new Error('unexpected_fetch_' + s);
    };

    const makeRes = () => {
      const out = { statusCode: 200, body: null };
      return {
        out,
        setHeader() {},
        status(n) { out.statusCode = n; return this; },
        send(v) { out.body = v; return this; },
        json(v) { out.body = v; return this; }
      };
    };

    const metaInbound = {
      object: 'whatsapp_business_account',
      entry: [{
        changes: [{
          value: {
            contacts: [{ wa_id: '201012345678', profile: { name: 'Mohamed' } }],
            messages: [{ id: 'wamid.in.1', from: '201012345678', type: 'text', text: { body: 'طرق الدفع عندكم إيه؟' } }]
          }
        }]
      }]
    };
    const rHook = makeRes();
    await webhook({ method: 'POST', headers: {}, body: metaInbound }, rHook);
    assert.equal(rHook.out.statusCode, 200);
    assert.equal(rHook.out.body.processed, 1);
    assert(metaSent && metaSent.to === '201012345678');
    assert(metaSent.text.body.includes('InstaPay'));
    const signature='_أنا مساعد ذكاء اصطناعي 🤖_';
    assert(metaSent.text.body.endsWith('\n\n'+signature));
    assert.equal(ai.signedReply(metaSent.text.body),metaSent.text.body);
    assert.equal(ai.signedReply(''),'');
    const long=ai.signedReply('🤖'.repeat(3000),4096);
    assert(long.length<=4096 && long.endsWith(signature) && long.isWellFormed());
    assert.equal(ai.withoutSignature(ai.signedReply('180 جنيه')),'180 جنيه');
    assert.equal(rpcCalls.find(c=>c.op==='outbound').args.body,metaSent.text.body);
    assert.equal(rpcCalls.some(c => c.op === 'outbound' && c.args.external_id === 'wamid.sent.1'), true);

    const rSim = makeRes();
    await adminApi({
      method: 'POST',
      headers: { authorization: 'Bearer valid-admin-jwt' },
      body: { action: 'simulate', text: 'إليفن لابس 3 شهور بكام' }
    }, rSim);
    assert.equal(rSim.out.statusCode, 200);
    assert(rSim.out.body.reply.text.includes('1250'));
    assert(rSim.out.body.reply.text.endsWith(signature));

    const rCopy = makeRes();
    await adminApi({
      method: 'POST',
      headers: { authorization: 'Bearer valid-admin-jwt' },
      body: { action: 'generate_campaign_copy', product_id: 'capcut-pro', segment: 'previous_buyers' }
    }, rCopy);
    assert.equal(rCopy.out.statusCode, 200);
    assert.equal(rCopy.out.body.variants.length, 3);
  } finally {
    global.fetch = origGlobalFetch;
    if (savedSrv === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = savedSrv;
    if (savedTok === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN; else process.env.WHATSAPP_ACCESS_TOKEN = savedTok;
    if (savedPid === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID; else process.env.WHATSAPP_PHONE_NUMBER_ID = savedPid;
  }

  // 7. Worker Baileys message extraction & owner radar report tests
  const worker = require('../whatsapp-worker/index.js');
  assert.equal(worker.extractBaileysText({ conversation: 'أهلاً' }), 'أهلاً');
  assert.equal(worker.extractBaileysText({ ephemeralMessage: { message: { extendedTextMessage: { text: 'سعر كاب كات' } } } }), 'سعر كاب كات');
  assert.equal(worker.extractBaileysText({ buttonsResponseMessage: { selectedDisplayText: 'نعم' } }), 'نعم');
  assert.equal(worker.extractBaileysText({ imageMessage: {} }), '[رسالة مرفقة]');
  assert.equal(worker.isOwnerReportCommand('تقرير'), true);
  assert.equal(worker.isOwnerReportCommand('مين عليه فلوس'), true);
  assert.equal(worker.isOwnerReportCommand('مرحبا عميل عادي'), false);
  assert.equal(worker.extractMsgTimestampSec({ messageTimestamp: { low: 1735584000 } }), 1735584000);
  const reportText = worker.formatOwnerReport({
    summary: { unpaid_customers: 2, total_owed_egp: 900, forgotten_chats_count: 1, pending_fulfillment_count: 1, expiring_soon_count: 0 },
    unpaid_dues: [{ phone: '201000000001', customer_name: 'أحمد', owed_egp: 900, items: [{ product: 'CapCut Pro' }] }],
    forgotten_chats: [{ phone: '201000000002', customer_name: 'منى', hours_waiting: 6.5, last_message: 'لسه مستنية الرد' }],
    pending_fulfillment: [],
    expiring_soon: []
  });
  assert(reportText.includes('900 جنيه') && reportText.includes('منى') && reportText.includes('تقرير المتابعات'));

  // 8. Admin UI VM render + XSS escaping + QR matrix + sidebar check
  const vm = require('node:vm');
  const adminHtml = fs.readFileSync(path.join(root, 'whatsapp-admin.html'), 'utf8');
  const adminJs = fs.readFileSync(path.join(root, 'whatsapp-admin.js'), 'utf8');
  const mainAdminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  const mgmtHtml = fs.readFileSync(path.join(root, 'management.html'), 'utf8');
  assert(mainAdminHtml.includes('href="whatsapp-admin.html"'), 'admin.html missing sidebar link');
  assert(mgmtHtml.includes('href="whatsapp-admin.html"'), 'management.html missing sidebar link');
  assert(adminHtml.includes('noindex,nofollow,noarchive'));
  assert(adminHtml.includes('name="referrer" content="no-referrer"'));
  assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(adminHtml), 'CSP forbids inline scripts');
  assert(!adminJs.includes('service_role'), 'Browser JS must never reference service_role');
  assert(!adminJs.includes('DARKAPI_API_KEY') && !adminJs.includes('WHATSAPP_ACCESS_TOKEN'));

  const waRootNode = {
    innerHTML: '',
    textContent: '',
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const mockDash = {
    settings: { bot_enabled: true, channel_mode: 'hybrid', ai_provider: 'hybrid', daily_broadcast_cap: 40, hourly_broadcast_cap: 12, min_delay_sec: 35, max_delay_sec: 95, quiet_hours_start: 1, quiet_hours_end: 8, auto_pause_on_failures: 3, recipient_cooldown_hours: 72 },
    radar_summary: { attention_total: 3, unpaid_customers: 2, total_owed_egp: 900, forgotten_chats_count: 1 },
    workers: [{ worker_id: 'w1', connection_state: 'connected', phone_number: '201500950624', sent_today: 2, sent_this_hour: 1 }],
    summary: { inbound: 12, ai_replies: 8, catalog_replies: 4, human_replies: 1, campaign_sent: 5, campaign_failures: 0, opt_outs: 1, checkout_links: 6, avg_latency_ms: 420, total_contacts: 10, opted_out_contacts: 1, handoff_threads: 1, matched_orders: 3, matched_revenue_piasters: 90000 },
    today: { inbound_messages: 4 },
    series: [{ day: '2026-12-30', inbound: 4, ai: 3, catalog: 1, human: 0, campaign: 2, checkout: 2 }],
    top_products: [{ product_id: 'capcut-pro', hits: 5 }],
    threads: [{ id: 't1', phone: '201000000001', display_name: '<img src=x onerror=alert(1)>', last_preview: '<script>xss</script>', unread_count: 1, lead_stage: 'inquiry', ai_paused: false, opt_out: false }],
    campaigns: []
  };
  const mockWindow = {
    addEventListener() {},
    MasterCatalog: { products: [{ id: 'capcut-pro', name: 'CapCut Pro' }] },
    MasterStore: {
      escapeHtml: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
      formatCurrency: n => `${n} EGP`
    },
    MasterCloud: {
      ready: true,
      user: async () => ({ id: 'admin-1' }),
      unwrap: async p => p,
      errorText: e => e.message,
      client: {
        auth: {
          onAuthStateChange() {},
          getSession: async () => ({ data: { session: { access_token: 'tok' } } })
        },
        rpc: async (name, payload) => {
          assert.equal(name, 'ms_wa_admin');
          if (payload.op === 'dashboard') return mockDash;
          if (payload.op === 'followup_radar') return { summary: mockDash.radar_summary, unpaid_dues: [], forgotten_chats: [], pending_fulfillment: [], expiring_soon: [] };
          if (payload.op === 'thread_messages') return { contact: mockDash.threads[0], thread: mockDash.threads[0], dossier: { total_owed_egp: 900, unpaid_crm: [{ product: 'CapCut Pro' }] }, messages: [] };
          return {};
        }
      }
    }
  };
  vm.runInNewContext(adminJs, {
    window: mockWindow,
    document: { getElementById: id => (id === 'waRoot' ? waRootNode : null), hidden: false },
    fetch: async () => ({ ok: true, json: async () => ({ capabilities: { metaCloudConfigured: true, providers: {} } }) }),
    setInterval: () => 0,
    setTimeout,
    clearTimeout,
    confirm: () => true,
    console
  });
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert(waRootNode.innerHTML.includes('CapCut Pro'), 'Analytics should render product hits');
  assert(waRootNode.innerHTML.includes('المتأخرات والمنسيون (3)'), 'Radar tab badge should render attention count');
  assert(!waRootNode.innerHTML.includes('<script>xss</script>'), 'XSS preview must be escaped');

  const output = build.prepare();
  for (const pub of ['whatsapp-admin.html', 'whatsapp-admin.js', 'whatsapp-admin.css']) {
    assert(fs.existsSync(path.join(output, pub)), `${pub} missing from _site`);
  }
  assert(!fs.existsSync(path.join(output, 'whatsapp-worker')), 'whatsapp-worker must never be published in _site');
  assert(!fs.existsSync(path.join(output, 'docs')), 'docs must never be published in _site');

  // 9. Worker bridge auth isolation & AI bridge fallback
  const dbMod = require('../lib/whatsapp-db.cjs');
  const seenRpc = [];
  await dbMod.workerRpc('heartbeat', { worker_id: 'w' }, {
    env: { WA_WORKER_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' },
    fetcher: async (url, opts) => {
      seenRpc.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, json: async () => ({ ok: true }) };
    }
  });
  assert(seenRpc[0].url.endsWith('/rpc/ms_wa_worker_bridge'), 'workerRpc should route to ms_wa_worker_bridge via WA_WORKER_SECRET');

  const bridgedReply = await ai.generateWhatsAppReply({
    text: 'محتاج نصيحة لباقة مونتاج',
    settings: { ai_provider: 'hybrid' },
    env: {
      WA_AI_BRIDGE_URL: 'https://master-pi-six.vercel.app/api/whatsapp-admin',
      WA_WORKER_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    },
    fetcher: async (url, opts) => {
      const s = String(url);
      if (s.includes('supabase.co')) return mockSupabaseFetch(url, opts);
      assert.equal(opts.headers['x-wa-worker-secret'], '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');
      return { ok: true, json: async () => ({ reply: { text: 'أهلًا بيك يا فندم، كاب كات ممتاز للمونتاج', replyMode: 'ai', provider: 'darkapi', model: 'gpt-6-luna', intent: 'pricing' } }) };
    }
  });
  assert.equal(bridgedReply.replyMode, 'ai');
  assert.equal(bridgedReply.provider, 'darkapi');

  const prevSecret = process.env.WA_WORKER_SECRET;
  process.env.WA_WORKER_SECRET = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
  try {
    const mockRes = () => ({ code: 0, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
    const badWorkerReq = { method: 'POST', headers: { 'x-wa-worker-secret': 'wrong' }, body: { action: 'worker_reply', text: 'hello' } };
    const rBad = mockRes();
    await adminApi(badWorkerReq, rBad);
    assert.equal(rBad.code, 401);

    const adminViaWorkerReq = { method: 'POST', headers: { 'x-wa-worker-secret': process.env.WA_WORKER_SECRET }, body: { action: 'capabilities' } };
    const rEscalation = mockRes();
    await adminApi(adminViaWorkerReq, rEscalation);
    assert.equal(rEscalation.code, 401, 'x-wa-worker-secret must never authorize admin actions');

    const okWorkerReq = { method: 'POST', headers: { 'x-wa-worker-secret': process.env.WA_WORKER_SECRET }, body: { action: 'worker_reply', text: 'السلام عليكم' } };
    const rOk = mockRes();
    await adminApi(okWorkerReq, rOk);
    assert.equal(rOk.code, 200);
    assert(rOk.body?.reply?.text);
  } finally {
    if (prevSecret === undefined) delete process.env.WA_WORKER_SECRET;
    else process.env.WA_WORKER_SECRET = prevSecret;
  }

  // 10. Live website check + supplier stock merge + dues & emoji follow-up generator
  const merged = ai.mergeLiveStockIntoRows(
    [{ product_id: 'capcut-pro', plan_index: 2, available: true, max_quantity: 5, price_piasters: 30000 }],
    [{ product_id: 'capcut-pro', plan_index: 2, units: 0 }]
  );
  assert.equal(merged[0].available, false);
  assert.equal(merged[0].max_quantity, 0);

  let seenLivePrompt = '';
  const liveAwareFetch = async (url, opts) => {
    const s = String(url);
    if (s.includes('/rpc/ms_store_ops')) {
      return { ok: true, json: async () => [{ product_id: 'capcut-pro', plan_index: 2, units: 4 }] };
    }
    if (s.includes('supabase.co')) return mockSupabaseFetch(url, opts);
    if (s === 'https://master-pi-six.vercel.app/' || s.includes('/products/capcut-pro.html')) {
      return {
        ok: true,
        text: async () => '<html><head><title>CapCut Pro Live Title</title><meta name="description" content="Live Store Description"></head><body><main><h1>CapCut Pro Live</h1>عرض شغال حاليًا</main></body></html>'
      };
    }
    if (s === 'https://moonapi.site/v1/chat/completions') {
      const p = JSON.parse(opts.body);
      seenLivePrompt = p.messages[0]?.content || '';
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'أهلًا بيك يا فندم 👋 السعر 300 جنيه ✨' } }] }) };
    }
    throw new Error('unexpected_live_' + s);
  };
  const liveRes = await ai.generateWhatsAppReply({
    text: 'بكام كاب كات برو؟',
    customerContext: { displayName: 'علي', total_owed_egp: 450, unpaid_crm: [{ product: 'Adobe CC', amount_egp: 450 }], had_unanswered_before: true },
    settings: { ai_provider: 'hybrid' },
    fetcher: liveAwareFetch,
    env: { AI_BASE_URL: 'https://moonapi.site/v1', AI_API_KEY: 'k', AI_MODEL: 'gpt-6.3-astra' }
  });
  assert.equal(liveRes.websiteChecked, true);
  assert(seenLivePrompt.includes('LIVE WEBSITE SNAPSHOT') && seenLivePrompt.includes('CapCut Pro Live'));
  assert(seenLivePrompt.includes('450') && seenLivePrompt.includes('إيموجي خفيفة'));

  const dueFollowup = await ai.generateFollowupMessage({
    kind: 'unpaid_due',
    customerName: 'كريم محمد',
    product: 'CapCut Pro',
    owedEgp: 300,
    env: {}
  });
  assert(dueFollowup.text.includes('كريم') && dueFollowup.text.includes('300 جنيه') && /[\u{1F300}-\u{1FAFF}]/u.test(dueFollowup.text));

  // 10. JID :device phone normalization fix (prevents 13-digit corrupted Egyptian numbers)
  assert.equal(antiban.normalizePhone('201024298660:0@s.whatsapp.net'), '201024298660');
  assert.equal(antiban.normalizePhone('201505896364:42@s.whatsapp.net'), '201505896364');
  assert.equal(antiban.normalizePhone('01500950624'), '201500950624');

  // 11. Product matching false-positive regressions
  const storeAssistant = require('../lib/store-assistant.cjs');
  assert.equal(storeAssistant.selectProducts([{ role: 'user', content: 'Do you have any special offers?' }]).length, 0);
  const creditMatches = storeAssistant.selectProducts([{ role: 'user', content: 'ايه الاخبار فيه كريدت اتوفر و الا لسه' }]);
  assert(!creditMatches.some(p => p.id === 'we-gold-discount'), 'Must never match WE Gold on generic credit query');

  // 12. Multi-model MoonAPI failover (when primary model fails with 502, backup model succeeds instead of catalog_fallback)
  const moonChain = ai.resolveProviderChain('hybrid', {
    AI_BASE_URL: 'https://moonapi.site/v1',
    AI_API_KEY: 'test-key',
    AI_MODEL: 'gpt-6.3-astra'
  });
  assert(moonChain.length >= 3, 'MoonAPI should auto-configure backup models');
  assert.equal(moonChain[0].model, 'gpt-6.3-astra');

  const failoverFetch = async (url, opts) => {
    const s = String(url);
    if (s.includes('supabase.co')) return mockSupabaseFetch(url, opts);
    if (s.includes('master-pi-six.vercel.app')) return { ok: false, status: 404, text: async () => '' };
    if (s === 'https://moonapi.site/v1/chat/completions') {
      const payload = JSON.parse(opts.body);
      if (payload.model === 'gpt-6.3-astra') {
        return { ok: false, status: 502, json: async () => ({ error: 'upstream_502' }) };
      }
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'أهلاً بيك يا فندم 👋 كاب كات برو بـ 300 جنيه ✨\n#META:{"kind":"none","summary":""}' } }]
        })
      };
    }
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
  };
  const failoverRes = await ai.generateWhatsAppReply({
    text: 'بكام كاب كات برو؟',
    settings: { ai_provider: 'hybrid' },
    fetcher: failoverFetch,
    env: { AI_BASE_URL: 'https://moonapi.site/v1', AI_API_KEY: 'test-key', AI_MODEL: 'gpt-6.3-astra' }
  });
  assert.equal(failoverRes.replyMode, 'ai');
  assert.notEqual(failoverRes.model, 'gpt-6.3-astra');
  assert(failoverRes.aiErrors.length >= 1, 'Should record primary model failure');
  assert(!failoverRes.text.includes('#META:'), 'Must strip #META tag before sending to customer');

  // 13. Smart gated discount policy & audit guardrails (<=10% hard cap)
  const sp = ai.salesPolicy;
  const plan650 = { productId: 'chatgpt-plus', product: 'ChatGPT Plus', planIndex: 3, name: 'حساب جاهز', priceEGP: 650, available: true };
  const casualAsk = sp.evaluateDiscount({
    text: 'ممكن خصم؟',
    leadPlan: plan650,
    pricesVerified: true,
    settings: { discount_enabled: true, discount_max_pct: 25 }
  });
  assert.equal(casualAsk.allowed, false);
  assert.equal(casualAsk.maxPct, 0);

  const strongLead = sp.evaluateDiscount({
    text: 'أنا عميل قديم عندكم وعايز أشتري دلوقتي بس لقيته بـ 600 عند مكان تاني، ينفع خصم وأحول حالًا؟',
    customerContext: { completed_orders: 2 },
    leadPlan: plan650,
    pricesVerified: true,
    settings: { discount_enabled: true, discount_max_pct: 25 }
  });
  assert.equal(strongLead.allowed, false);
  assert.equal(strongLead.pct,0);
  assert.equal(sp.auditDiscountClaims('هديلك خصم 25% بسعر 480 جنيه', strongLead, plan650, 'عايز خصم').ok, false);

  // 14. Owner alerts classification & formatting + worker commands
  assert(sp.classifyOwnerAlerts({ text: 'ممكن تكتب لي كود بايثون لحل الواجب بتاعي؟' }).some(a => a.kind === 'off_topic'));
  const payAlerts = sp.classifyOwnerAlerts({ text: 'فين الإشتراك أنا حولتلكم' });
  assert(payAlerts.some(a => a.kind === 'payment' && a.severity === 'high'));
  const alertMsg = sp.formatOwnerAlertMessage({ alerts: payAlerts, phone: '201001234567', displayName: 'أحمد', customerMessage: 'فين الإشتراك', botReply: 'بلّغت الإدارة' });
  assert(alertMsg.includes('تنبيه من موظف MASTER STORE') && alertMsg.includes('https://wa.me/201001234567'));
  assert.equal(worker.getOwnerCommandKind('تقرير'), 'report');
  assert.equal(worker.getOwnerCommandKind('تنبيهات'), 'alerts');
  assert.equal(worker.getOwnerCommandKind('خصومات'), 'discounts');
  assert.equal(worker.getOwnerCommandKind('حالة'), 'status');

  // 15. Web research SSRF protection & mocked research fetch
  const resMod = ai.research;
  assert.equal(resMod.isSafePublicHttpsUrl('https://openai.com/chatgpt/pricing/'), true);
  assert.equal(resMod.isSafePublicHttpsUrl('http://openai.com/pricing'), false);
  assert.equal(resMod.isSafePublicHttpsUrl('https://127.0.0.1/secret'), false);
  assert.equal(resMod.isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(resMod.isSafePublicHttpsUrl('https://localhost/admin'), false);

  const mockResearchFetch = async (url) => {
    const s = String(url);
    if (s.includes('api.duckduckgo.com')) {
      return { ok: true, json: async () => ({ Heading: 'YouTube Premium', AbstractText: 'Ad-free YouTube and background play.', AbstractURL: 'https://youtube.com/premium' }) };
    }
    return {
      ok: true,
      url: s,
      text: async () => '<html><head><title>YouTube Premium Official</title></head><body><main>Regional features apply based on account country.</main></body></html>'
    };
  };
  const researchResult = await resMod.gatherMarketResearch({
    text: 'لو خارج مصر بيفرق؟',
    selected: [{ id: 'youtube', name: 'YouTube Premium' }],
    signals: sp.detectSignals('لو خارج مصر بيفرق؟'),
    fetcher: mockResearchFetch
  });
  assert(researchResult && researchResult.sourcesUsed.length >= 2);

  // 16. Local store knowledge base (120+ fixes + FAQs) & product family expansion
  const kn = ai.knowledge;
  assert(kn.loadCommonProblems().length >= 100);
  assert(kn.loadStoreFaqs().length >= 8);
  const kMatch = kn.matchKnowledge({ text: 'كود التفعيل يقول إنه مستخدم بالفعل ومش راضي يفتح', english: false });
  assert(kMatch && kMatch.troubleshooting.length >= 1);
  const regionMatch = kn.matchKnowledge({ text: 'لو أنا خارج مصر ينفع أشترك في يوتيوب بريميوم؟', selected: [{ id: 'youtube', name: 'YouTube Premium' }], english: false });
  assert(regionMatch && regionMatch.guides.some(g => g.topic === 'outside_egypt'));

  // Follow-up "فيه باقات تانين" after ChatGPT expands across ChatGPT Go / Plus / Business
  const allCatalogProducts = require('../lib/store-assistant.cjs').products;
  const chatgptFamilyRows = [
    { product_id: 'chatgpt-go', plan_index: 0, price_piasters: 29000, available: true },
    { product_id: 'chatgpt-plus', plan_index: 0, price_piasters: 65000, available: true },
    { product_id: 'chatgpt-business', plan_index: 0, price_piasters: 30000, available: true }
  ];
  const expandedFamily = kn.expandProductFamilies({
    selected: [allCatalogProducts.find(p => p.id === 'chatgpt-plus')],
    text: 'فيه باقات تانين؟',
    history: [{ role: 'user', content: 'سعر شات جي بي تي كام' }],
    allProducts: allCatalogProducts,
    rows: chatgptFamilyRows
  });
  const expandedIds = expandedFamily.map(p => p.id);
  assert(expandedIds.includes('chatgpt-plus'));
  assert(expandedIds.includes('chatgpt-go'));
  assert(expandedIds.includes('chatgpt-business'));

  // 17. Deep old-chat memory digest & verified cart-quantity discount guard
  const digest = kn.buildOldChatMemoryDigest({
    chat_history_summary: {
      total_messages: 42,
      human_outbound_count: 5,
      first_contact_at: '2026-11-01T10:00:00Z',
      recent_human_replies: [{ body: 'لا لسه والله كريدت لوفابل متوفرش النهارده', at: '2026-12-31T08:00:56Z' }],
      older_messages_archive: [
        { role: 'user', speaker: 'customer', body: 'أنا بره مصر في السعودية وعايز Lovable على إيميلي الشخصي', at: '2026-12-10T10:00:00Z' },
        { role: 'assistant', speaker: 'owner_human', body: 'حاضر أول ما الكريدت يتوفر هبلغك', at: '2026-12-10T10:05:00Z' }
      ]
    }
  }, []);
  assert(digest && digest.total_messages === 42);
  assert(digest.recent_owner_human_replies.some(r => r.text.includes('كريدت لوفابل')));
  assert(digest.past_topics_and_products.some(t => /Coding|Lovable/i.test(t)));
  assert(digest.remembered_preferences.some(t => t.includes('خارج مصر')));

  assert.equal(ai.hasUnverifiedDiscountClaim('خصم تلقائي في السلة: 3 اشتراكات خصم 5%', { two: 3, three: 5, four: 7, fiveOrMore: 10 }, []), true);
  assert.equal(ai.hasUnverifiedDiscountClaim('هديلك خصم خاص 15% ليك انت بس', { two: 3, three: 5, four: 7, fiveOrMore: 10 }, []), true);
  assert.equal(ai.hasUnverifiedDiscountClaim('استخدم كود WAMS-123456789012345678901', { two: 3, three: 5, four: 7, fiveOrMore: 10 }, []), true);

  // 18. Worker lossless serialized history import queue & @lid phone resolution
  assert.equal(worker.registerLidMapping('9988776655@lid', '201099887766:0@s.whatsapp.net'), '201099887766');
  const resolvedLid = await worker.resolveSenderPhone(null, { key: { remoteJid: '9988776655@lid' } });
  assert.equal(resolvedLid, '201099887766');

  const importedBatches = [];
  const mockRpc = async (op, args) => {
    assert.equal(op, 'import_history');
    await new Promise(r => setTimeout(r, 15));
    importedBatches.push(args.messages.length);
    return { inserted: args.messages.length };
  };
  const makeFakeMsg = (id, text) => ({
    key: { remoteJid: '9988776655@lid', id, fromMe: false },
    message: { conversation: text },
    messageTimestamp: 1735600000
  });
  const [q1, q2] = await Promise.all([
    worker.enqueueHistoryImport(null, [makeFakeMsg('h1', 'رسالة قديمة 1'), makeFakeMsg('h2', 'رسالة قديمة 2')], 100, mockRpc),
    worker.enqueueHistoryImport(null, [makeFakeMsg('h3', 'رسالة قديمة 3')], 100, mockRpc)
  ]);
  assert.equal(q1.inserted, 2);
  assert.equal(q2.inserted, 1);
  assert.deepEqual(importedBatches, [2, 1]);

  // 19. Independent backup AI gateway (openai_backup) failover & fast host-skip
  const backupCaps = ai.getCapabilities({
    AI_API_KEY: 'primary-secret-xyz',
    AI_BACKUP_API_KEY: 'backup-secret-xyz'
  });
  assert.equal(backupCaps.providers.openai_compatible, true);
  assert.equal(backupCaps.providers.openai_backup, true);
  assert.equal(JSON.stringify(backupCaps).includes('backup-secret-xyz'), false);

  const backupChain = ai.resolveProviderChain('hybrid', {
    AI_API_KEY: 'primary-secret',
    AI_BASE_URL: 'https://moonapi.site/v1',
    AI_MODEL: 'claude-sonnet-5.5',
    AI_BACKUP_API_KEY: 'backup-secret',
    AI_BACKUP_BASE_URL: 'https://api.spookey.app/v1',
    AI_BACKUP_MODEL: 'gpt-6.2-sol'
  });
  assert(backupChain.some(p => p.name === 'openai_compatible' && p.model === 'claude-sonnet-5.5'));
  assert(backupChain.some(p => p.name === 'openai_backup' && p.model === 'gpt-6.2-sol' && p.url === 'https://api.spookey.app/v1/chat/completions'));

  const visitedHosts = [];
  const backupFailoverFetch = async (url) => {
    const s = String(url);
    if (s.includes('supabase.co')) return mockSupabaseFetch(url);
    if (s.includes('moonapi.site')) {
      visitedHosts.push('moonapi');
      return { ok: false, status: 402, json: async () => ({ error: 'insufficient_balance' }) };
    }
    if (s.includes('api.spookey.app')) {
      visitedHosts.push('spookey');
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'أهلًا بيك! باقة *CapCut Pro* متاحة حاليًا بسعر 300 جنيه https://master-pi-six.vercel.app/products/capcut-pro.html?plan=2 ✨' } }]
        })
      };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
  const backupRes = await ai.generateWhatsAppReply({
    text: 'سعر كاب كات برو كام؟',
    settings: { ai_provider: 'hybrid' },
    fetcher: backupFailoverFetch,
    env: {
      AI_API_KEY: 'primary-secret',
      AI_BASE_URL: 'https://moonapi.site/v1',
      AI_MODEL: 'claude-sonnet-5.5',
      AI_BACKUP_API_KEY: 'backup-secret',
      AI_BACKUP_BASE_URL: 'https://api.spookey.app/v1',
      AI_BACKUP_MODEL: 'gpt-6.2-sol'
    }
  });
  assert.equal(backupRes.replyMode, 'ai');
  assert.equal(backupRes.provider, 'openai_backup');
  assert.equal(backupRes.model, 'gpt-6.2-sol');
  assert.deepEqual(visitedHosts, ['moonapi', 'spookey']);

  // 3-tier failover: MoonAPI (402) -> Spookey (402) -> Gemini 3.5 (200 with thought part stripped)
  const tripleChain = ai.resolveProviderChain('hybrid', {
    AI_API_KEY: 'primary-secret',
    AI_BASE_URL: 'https://moonapi.site/v1',
    AI_MODEL: 'claude-sonnet-5.5',
    AI_BACKUP_API_KEY: 'backup-secret',
    AI_BACKUP_BASE_URL: 'https://api.spookey.app/v1',
    AI_BACKUP_MODEL: 'gpt-6.2-sol',
    GEMINI_API_KEY: 'gemini-secret'
  });
  const firstGemIdx = tripleChain.findIndex(p => p.name === 'gemini');
  const firstBackupIdx = tripleChain.findIndex(p => p.name === 'openai_backup');
  assert(firstBackupIdx > 0 && firstGemIdx > firstBackupIdx);
  assert.equal(tripleChain[firstGemIdx].model, 'gemini-3.5-flash-lite');

  const tripleRes = await ai.generateWhatsAppReply({
    text: 'سعر كاب كات برو كام؟',
    settings: { ai_provider: 'hybrid' },
    fetcher: async (url) => {
      const s = String(url);
      if (s.includes('supabase.co')) return mockSupabaseFetch(url);
      if (s.includes('moonapi.site') || s.includes('api.spookey.app')) return { ok: false, status: 402, json: async () => ({}) };
      if (s.includes('generativelanguage.googleapis.com')) {
        return {
          ok: true,
          json: async () => ({
            candidates: [{
              content: {
                parts: [
                  { thought: true, text: 'internal reasoning should never leak' },
                  { text: 'أهلًا بيك! *CapCut Pro* متاح بـ 300 جنيه https://master-pi-six.vercel.app/products/capcut-pro.html?plan=2' }
                ]
              }
            }]
          })
        };
      }
      return { ok: false, status: 404, text: async () => '' };
    },
    env: {
      AI_API_KEY: 'primary-secret',
      AI_BASE_URL: 'https://moonapi.site/v1',
      AI_MODEL: 'claude-sonnet-5.5',
      AI_BACKUP_API_KEY: 'backup-secret',
      AI_BACKUP_BASE_URL: 'https://api.spookey.app/v1',
      AI_BACKUP_MODEL: 'gpt-6.2-sol',
      GEMINI_API_KEY: 'gemini-secret'
    }
  });
  assert.equal(tripleRes.replyMode, 'ai');
  assert.equal(tripleRes.provider, 'gemini');
  assert.equal(tripleRes.model, 'gemini-3.5-flash-lite');
  assert(!tripleRes.text.includes('internal reasoning'));

  // 20. Proactive Autopilot outreach generator (4 modes + live price gate) & owner commands
  assert.equal(worker.getOwnerCommandKind('مبادرة'), 'proactive_status');
  assert.equal(worker.getOwnerCommandKind('مبادرة تشغيل'), 'proactive_on');
  assert.equal(worker.getOwnerCommandKind('مبادرة إيقاف'), 'proactive_off');
  const proSummaryTxt = worker.formatProactiveSummary({ enabled: true, sent_today: 2, daily_cap: 4, window_start: 11, window_end: 21, min_gap_min: 25, cooldown_days: 7, recent: [] });
  assert(proSummaryTxt.includes('شغّال تلقائي') && proSummaryTxt.includes('2') && proSummaryTxt.includes('11:00'));

  const smartOfferDraft = await ai.generateProactiveOutreach({
    target: { phone: '201001112233', customer_name: 'أحمد حسن', mode: 'smart_offer', product: '' },
    settings: { ai_provider: 'catalog_only' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(smartOfferDraft.ok, true);
  assert(smartOfferDraft.text.includes('أحمد'));
  assert(smartOfferDraft.text.includes(ai.WHATSAPP_CHANNEL_URL));
  assert(smartOfferDraft.text.includes('إيقاف'));
  assert(smartOfferDraft.text.includes('https://master-pi-six.vercel.app/products/'));

  const offlineOffer = await ai.generateProactiveOutreach({
    target: { phone: '201001112233', customer_name: 'أحمد', mode: 'smart_offer' },
    settings: { ai_provider: 'catalog_only' },
    fetcher: async () => { throw new Error('offline'); },
    env: {}
  });
  assert.equal(offlineOffer.ok, false);
  assert.equal(offlineOffer.reason, 'no_live_offer');

  const unpaidDraft = await ai.generateProactiveOutreach({
    target: { phone: '201001112233', customer_name: 'زياد', mode: 'unpaid_or_lead', product: 'CapCut Pro', owed_egp: 300 },
    settings: { ai_provider: 'catalog_only' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(unpaidDraft.ok, true);
  assert(unpaidDraft.text.includes('زياد') && unpaidDraft.text.includes('300'));

  const forgottenDraft = await ai.generateProactiveOutreach({
    target: { phone: '201001112233', customer_name: 'سارة', mode: 'forgotten_chat', last_message: 'سعر كاب كات كام؟', product: 'capcut-pro' },
    settings: { ai_provider: 'catalog_only' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(forgottenDraft.ok, true);
  assert(forgottenDraft.text.includes('نعتذر') && forgottenDraft.text.includes('300'));

  // 21. Image attachment extraction (including image documents & ephemeral) + rapid follow-up context bridge
  assert.equal(worker.extractMediaAttachment({ imageMessage: { mimetype: 'image/jpeg' } })?.kind, 'image');
  assert.equal(worker.extractMediaAttachment({ audioMessage: { mimetype: 'audio/ogg' } })?.kind, 'audio');
  assert.equal(worker.extractMediaAttachment({ documentMessage: { mimetype: 'image/webp' } })?.kind, 'image');
  assert.equal(worker.extractMediaAttachment({ documentWithCaptionMessage: { message: { documentMessage: { mimetype: 'image/png', caption: 'بكام؟' } } } })?.kind, 'image');
  assert.equal(worker.extractBaileysText({ documentWithCaptionMessage: { message: { documentMessage: { mimetype: 'image/png', caption: 'بكام؟' } } } }), 'بكام؟');
  assert.equal(worker.extractMediaAttachment({ documentMessage: { mimetype: 'application/pdf' } }), null);
  assert.equal(worker.extractMediaAttachment({ viewOnceMessage: { message: { imageMessage: { mimetype: 'image/jpeg' } } } }), null);

  const nowTs = Date.now();
  const unrepliedImg = { summary: 'استفسار عن الصورة: اشتراك Cursor + Grok باقة 1000 ريكويست شهري', at: nowTs - 11000, replied: false };
  const mergedFollow = worker.mergeRecentMediaContext('محتاج العرض ده', unrepliedImg, nowTs);
  assert.equal(mergedFollow.attached, true);
  assert(mergedFollow.text.includes('Cursor + Grok') && mergedFollow.text.includes('محتاج العرض ده'));

  const repliedImg = { summary: 'استفسار عن الصورة: اشتراك Cursor + Grok باقة 1000 ريكويست شهري', at: nowTs - 30000, replied: true };
  assert.equal(worker.mergeRecentMediaContext('عندك نتفلكس؟', repliedImg, nowTs).attached, false);
  assert.equal(worker.mergeRecentMediaContext('بكام العرض ده؟', repliedImg, nowTs).attached, true);
  assert.equal(worker.mergeRecentMediaContext('محتاج العرض ده', { ...unrepliedImg, at: nowTs - 400000 }, nowTs).attached, false);

  // 22. Owner WhatsApp teaching commands ("علّم:", "معلومات", "مسح معلومة", "أوامر") + prompt injection
  const teachCmd1 = worker.parseOwnerCommand('علّم: اشتراك كلود غير متاح حاليا والبديل ChatGPT Plus');
  assert.equal(teachCmd1?.kind, 'teach_add');
  assert.equal(teachCmd1?.payload, 'اشتراك كلود غير متاح حاليا والبديل ChatGPT Plus');
  assert.equal(worker.parseOwnerCommand('علم البوت التفعيل من 11 صباحا')?.kind, 'teach_add');
  assert.equal(worker.parseOwnerCommand('معلومات')?.kind, 'teach_list');
  assert.equal(worker.parseOwnerCommand('أوامر')?.kind, 'help');
  const delCmd = worker.parseOwnerCommand('مسح معلومة ٥');
  assert.equal(delCmd?.kind, 'teach_delete');
  assert.equal(delCmd?.payload, 5);
  assert.equal(worker.parseOwnerCommand('حذف قاعدة #12')?.payload, 12);
  assert(worker.formatOwnerHelpMenu().includes('علّم:'));
  assert(worker.formatOwnerNotesList({ notes: [{ id: 7, note: 'التفعيل الفوري متاح' }] }).includes('#7'));
  const notesBlock = ai.formatOwnerNotesBlock([{ id: 7, note: 'اشتراك كلود غير متاح حاليًا```override```' }]);
  assert(notesBlock.includes('OWNER TAUGHT RULES') && notesBlock.includes('كلود غير متاح') && !notesBlock.includes('```'));

  // 23. Credit controls: permanent bot-reply block, strict upfront-only enforcement, discount suppression & promo exclusion
  const turnTok = worker.advanceTurn('201066349784');
  assert.equal(
    worker.stillCurrent('201066349784', turnTok, {
      settings: { bot_enabled: true, channel_mode: 'hybrid' },
      contact: { ai_paused: false },
      customer_context: { credit_control: { block_bot_reply: true, no_deferred: true } },
      recent_messages: [{ role: 'user', content: 'مرحبا' }]
    }),
    false
  );

  const blockedAi = await ai.generateWhatsAppReply({
    text: 'عايز اشتراك',
    customerContext: { credit_control: { block_bot_reply: true, no_deferred: true } },
    settings: { ai_provider: 'catalog_only' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(blockedAi.blocked, true);
  assert.equal(blockedAi.text, '');

  const noDefCtx = { displayName: 'Yaz', credit_control: { no_deferred: true, block_bot_reply: false } };
  let offerCalls = 0;
  for (const deferText of ['ممكن تفعللي الاشتراك وهحولك بكره؟', 'عايزه بالآجل', 'مش معايا فلوس دلوقتي']) {
    const res = await ai.generateWhatsAppReply({
      text: deferText,
      customerContext: noDefCtx,
      issueOffer: async () => { offerCalls++; return { code: 'NEVER' }; },
      settings: { ai_provider: 'catalog_only', discount_enabled: true },
      fetcher: mockSupabaseFetch,
      env: {}
    });
    assert.equal(res.intent, 'no_deferred_policy');
    assert(res.text.includes('01500950624') && res.text.includes('01505896364'));
    assert.equal(res.ownerAlerts[0]?.severity, 'high');
  }

  const conditionalNormal = await ai.generateWhatsAppReply({
    text: 'لو حولت دلوقتي يبقى اتفعل؟',
    history: offer,
    customerContext: noDefCtx,
    settings: { ai_provider: 'catalog_only', discount_enabled: true },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.notEqual(conditionalNormal.intent, 'no_deferred_policy');

  const noDiscRes = await ai.generateWhatsAppReply({
    text: 'كام السعر النهائي بالخصم؟',
    history: offer,
    customerContext: noDefCtx,
    issueOffer: async () => { offerCalls++; return { code: 'WAMS-BAD' }; },
    settings: { ai_provider: 'catalog_only', discount_enabled: true },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(offerCalls, 0);
  assert(!noDiscRes.text.includes('WAMS-BAD'));

  const excludedProactive = await ai.generateProactiveOutreach({
    target: { phone: '201505457807', customer_name: 'Yaz', mode: 'smart_offer' },
    customerContext: noDefCtx,
    settings: { ai_provider: 'catalog_only' },
    fetcher: mockSupabaseFetch,
    env: {}
  });
  assert.equal(excludedProactive.ok, false);
  assert.equal(excludedProactive.reason, 'credit_control_excluded');

  const adminSrc = fs.readFileSync(path.join(root, 'whatsapp-admin.js'), 'utf8');
  assert(adminSrc.includes('ms_wa_credit_controls') && adminSrc.includes('waCreditForm'));

  console.log('PASS: WhatsApp AI hybrid sales engine, 3-tier MoonAPI -> Spookey -> Gemini 3.5 failover, Vision failover & rapid follow-up context bridge, Owner WhatsApp teaching commands, Proactive Autopilot (4 modes + anti-ban guards + owner commands), 120+ local knowledge base & family expansion, deep old-chat memory digest, lossless worker history queue & @lid mapping, live website & web research, gated <=10% discount policy & audit, owner WhatsApp alerts & commands, JID phone fix, Follow-up Radar, anti-ban pacing/quiet-hours/opt-out guards, Meta webhook E2E & HMAC verification, admin API auth gate, Baileys parser, admin UI XSS escaping, credit controls & daily reminders, and isolated public build.');
}

runTests().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
