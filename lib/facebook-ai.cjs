'use strict';

const storeAssistant = require('./store-assistant.cjs');
const whatsappAi = require('./whatsapp-ai.cjs');

const STORE_ORIGIN = whatsappAi.STORE_ORIGIN || 'https://master-pi-six.vercel.app';

const DEFAULT_BLOCKED = [
  'عندي ارخص', 'تواصل معايا خاص', 'كلمني خاص', 'نصاب', 'نصابين',
  'حرامي', 'حرامية', 'اربح من البيت', 'تداول مضمون', 'فوركس', 'تواصل واتس 01'
];

const PUBLIC_DM_VARIANTS = [
  'منورنا يا {name} 🌸 بعتنالك كل التفاصيل والأسعار الحالية في الرسايل 📩✨',
  'أهلًا بيك يا {name} 👋 تم إرسال تفاصيل الباقات والأسعار المحدثة على الخاص دلوقتي 📩',
  'شكرًا لتواصلك يا {name} ✨ راجع رسايلك، بعتنالك السعر الحي وطريقة الاشتراك فورًا 📩',
  'تحت أمرك يا {name} 🤍 بعتنالك كل التفاصيل والرابط المباشر في الرسايل الآن 📩✨',
  'يا هلا يا {name} 🙌 التفاصيل كاملة والأسعار الحالية وصلتك في الرسايل دلوقتي 📩'
];

function normalize(text) {
  return whatsappAi.normalizeArabic(text || '');
}

function firstNameOf(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return 'فندم';
  const first = clean.split(/\s+/)[0].replace(/[^\p{L}\p{N}_-]/gu, '');
  return first ? first.slice(0, 24) : 'فندم';
}

function formatForFacebook(text, origin = STORE_ORIGIN, maxLen = 2000) {
  let out = String(text || '').replace(/\\\//g, '/').trim();
  // Convert markdown links [label](url) to clean label + URL
  out = out.replace(/\[([^\]\n]+)\]\(\s*([^\s)]+)\s*\)/g, (_, label, rawUrl) => {
    const cleanUrl = rawUrl.startsWith('/') ? origin + rawUrl : rawUrl;
    const cleanLabel = label.trim();
    if (!cleanLabel || cleanLabel === cleanUrl) return cleanUrl;
    return `${cleanLabel}: ${cleanUrl}`;
  });
  // Prefix bare relative store routes
  out = out.replace(/(^|[\s(])(\/(?:products\/[a-z0-9-]+\.html(?:\?plan=\d+)?|cart\.html|account\.html|track\.html|warranty\.html|categories\.html))/g, (_, prefix, rel) => `${prefix}${origin}${rel}`);
  // Strip Markdown/WhatsApp bold/italic markers so Facebook/Messenger displays crisp plain text
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  out = out.replace(/\*([^*\n]{1,120})\*/g, '$1');
  out = out.replace(/^#{1,4}\s+/gm, '');
  out = out.replace(/\n{3,}/g, '\n\n').trim();
  return out.slice(0, maxLen);
}

function detectSpamOrCompetitor(text, blockedKeywords = DEFAULT_BLOCKED) {
  const raw = String(text || '').trim();
  const norm = normalize(raw);
  if (!norm) return { isSpam: false, reason: '' };

  // Check explicit blocked phrases
  const list = Array.isArray(blockedKeywords) && blockedKeywords.length ? blockedKeywords : DEFAULT_BLOCKED;
  for (const kw of list) {
    const nkw = normalize(kw);
    if (nkw && norm.includes(nkw)) {
      return { isSpam: true, reason: `كلمة محظورة: ${kw}` };
    }
  }

  // Detect external phone numbers / competitor poaching links (excluding Master Store's official support number)
  const strippedOwn = raw.replace(/2?01500950624/g, '');
  if (/(?:wa\.me\/\d{8,}|t\.me\/[a-z0-9_]{4,}|https?:\/\/(?!master-pi-six\.vercel\.app))/i.test(strippedOwn)) {
    return { isSpam: true, reason: 'رابط خارجي أو محاولة خطف عملاء' };
  }
  if (/(?:عندي|متوفر عندنا|تواصل|كلمني|واتس|انبوكس).{0,25}(?:01[0125]\d{8}|\+201\d{9})/.test(normalize(strippedOwn))) {
    return { isSpam: true, reason: 'إعلان منافس برقم هاتف داخل التعليقات' };
  }
  return { isSpam: false, reason: '' };
}

function isComplaintComment(text) {
  const norm = normalize(text);
  if (!norm) return false;
  return /(?:مشكله|مشكلة|دفعت|حولت|تم التحويل|مش شغال|اتوقف|واقف|اتقفل|استرداد|شكوي|شكوى|محدش رد|فين طلبي|فين التفعيل|اتاخرتوا|تأخير|refund|scam|broken|not working)/.test(norm);
}

function isPriceOrBuyIntent(text) {
  const norm = normalize(text);
  if (!norm) return false;
  return /(?:بكام|بكم|السعر|سعر|تفاصيل|التفاصيل|مهتم|عايز|عاوز|محتاج|متاح|اشترك|اشتراك|الباقات|عروض|عرض|خاص|ابعت|راسلني|price|how much|details|interested|buy)/.test(norm);
}

function matchCommentRule(commentText, rules = [], settings = {}, postId = '') {
  const norm = normalize(commentText);
  const spamCheck = detectSpamOrCompetitor(commentText, settings.blocked_keywords);
  const ordered = [...(Array.isArray(rules) ? rules : [])]
    .filter(r => r && r.enabled !== false && (!r.post_id || r.post_id === postId))
    .sort((a, b) => {
      const aSpec = a.post_id && a.post_id === postId ? 0 : 1;
      const bSpec = b.post_id && b.post_id === postId ? 0 : 1;
      if (aSpec !== bSpec) return aSpec - bSpec;
      return Number(a.priority || 50) - Number(b.priority || 50);
    });

  if (spamCheck.isSpam && settings.comment_auto_hide_spam !== false) {
    const spamRule = ordered.find(r => r.match_type === 'spam') || null;
    return { rule: spamRule, matchKind: 'spam', spamReason: spamCheck.reason };
  }

  for (const rule of ordered) {
    const kws = Array.isArray(rule.keywords) ? rule.keywords.map(normalize).filter(Boolean) : [];
    if (rule.match_type === 'spam') {
      if (kws.some(k => norm.includes(k))) {
        return { rule, matchKind: 'spam', spamReason: 'قاعدة حظر مخصصة' };
      }
      continue;
    }
    if (rule.match_type === 'complaint') {
      if (isComplaintComment(commentText) || kws.some(k => norm.includes(k))) {
        return { rule, matchKind: 'complaint', spamReason: '' };
      }
      continue;
    }
    if (rule.match_type === 'keywords') {
      if (kws.some(k => norm.includes(k))) {
        return { rule, matchKind: 'keywords', spamReason: '' };
      }
      continue;
    }
    if (rule.match_type === 'all') {
      return { rule, matchKind: 'all', spamReason: '' };
    }
  }

  if (isComplaintComment(commentText)) {
    return { rule: null, matchKind: 'complaint', spamReason: '' };
  }
  return { rule: null, matchKind: isPriceOrBuyIntent(commentText) ? 'inquiry' : 'general', spamReason: '' };
}

function interpolateTemplate(tpl, vars = {}) {
  return String(tpl || '')
    .replace(/\{name\}/g, vars.name || 'فندم')
    .replace(/\{product\}/g, vars.product || 'MASTER STORE')
    .replace(/\{link\}/g, vars.link || `${STORE_ORIGIN}/`)
    .trim();
}

function pickPublicDmVariant(seedText, authorName, fallback) {
  const name = firstNameOf(authorName);
  if (fallback && fallback.includes('{name}')) {
    return interpolateTemplate(fallback, { name });
  }
  let hash = 0;
  const s = String(seedText || '') + name;
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  const idx = Math.abs(hash) % PUBLIC_DM_VARIANTS.length;
  return interpolateTemplate(PUBLIC_DM_VARIANTS[idx], { name });
}

function findProductByIdOrText(productId, text) {
  const products = storeAssistant.products || [];
  if (productId) {
    const exact = products.find(p => p.id === productId);
    if (exact) return exact;
  }
  const clean = String(text || '').trim();
  if (!clean) return null;
  const selected = storeAssistant.selectProducts([{ role: 'user', content: clean }], productId || undefined, undefined, { namesOnly: true });
  return Array.isArray(selected) && selected.length ? selected[0] : null;
}

async function generateCommentAndDmReply({
  commentText,
  authorName = '',
  postMessage = '',
  postProductId = '',
  rules = [],
  settings = {},
  postId = '',
  fetcher = fetch
}) {
  const startedAt = Date.now();
  const matched = matchCommentRule(commentText, rules, settings, postId);
  const rule = matched.rule;
  const name = firstNameOf(authorName);

  // 1. Spam / Competitor -> Auto-hide silently
  if (matched.matchKind === 'spam') {
    return {
      status: 'hidden',
      shouldHide: true,
      shouldLike: false,
      setHandoff: false,
      matchedRuleId: rule?.id || null,
      matchedRuleName: rule?.name || 'حماية السبام التلقائية',
      publicReply: '',
      privateDm: '',
      intent: 'spam',
      leadProductId: '',
      provider: 'moderation',
      model: 'spam-guard-v1',
      reason: matched.spamReason,
      latencyMs: Date.now() - startedAt
    };
  }

  // Resolve product context (Rule product > Post product > Mentioned in comment/post)
  const prod = findProductByIdOrText(
    rule?.product_id || postProductId,
    `${commentText} ${postMessage}`
  );
  const productName = prod?.name || 'MASTER STORE';
  const productUrl = prod ? `${STORE_ORIGIN}/products/${prod.id}.html` : `${STORE_ORIGIN}/`;

  // 2. Complaint / Payment / Support -> Empathetic reply + Handoff + Owner Alert
  if (matched.matchKind === 'complaint' || whatsappAi.isHandoffRequest(commentText)) {
    const pubTpl = rule?.public_template
      ? interpolateTemplate(rule.public_template, { name, product: productName, link: productUrl })
      : `نأسف لأي إزعاج يا ${name} 🙏 بعتنالك رسالة على الخاص دلوقتي وفريق الدعم البشري هيتابع معاك فورًا لحل المشكلة.`;
    const dmTpl = rule?.private_dm_template
      ? interpolateTemplate(rule.private_dm_template, { name, product: productName, link: productUrl })
      : `أهلًا بك يا ${name} في MASTER STORE 🙏 تم تحويل رسالتك لفريق الدعم البشري فورًا. ابعتلنا رقم طلبك أو تفاصيل المشكلة هنا وهنتابع معاك حالًا، أو على واتساب الدعم المباشر: https://wa.me/201500950624`;

    return {
      status: 'handoff',
      shouldHide: false,
      shouldLike: false,
      setHandoff: true,
      matchedRuleId: rule?.id || null,
      matchedRuleName: rule?.name || 'تحويل شكوى/دفع للدعم',
      publicReply: formatForFacebook(pubTpl, STORE_ORIGIN, 1000),
      privateDm: settings.comment_private_dm_enabled !== false ? formatForFacebook(dmTpl, STORE_ORIGIN, 1800) : '',
      intent: 'complaint',
      leadProductId: prod?.id || '',
      provider: 'policy',
      model: 'complaint-handoff-v1',
      latencyMs: Date.now() - startedAt
    };
  }

  const wantPublic = settings.comment_auto_reply_enabled !== false && (rule ? rule.action_public_reply !== false : true);
  const wantDm = settings.comment_private_dm_enabled !== false && (rule ? rule.action_private_dm !== false : isPriceOrBuyIntent(commentText));
  const wantLike = settings.comment_auto_like_enabled !== false && (rule ? rule.action_like !== false : true);

  // 3. Explicit Template Rule
  if (rule && rule.reply_mode === 'template' && (rule.public_template || rule.private_dm_template)) {
    const publicReply = wantPublic
      ? formatForFacebook(interpolateTemplate(rule.public_template || settings.comment_public_fallback, { name, product: productName, link: productUrl }), STORE_ORIGIN, 1000)
      : '';
    const privateDm = wantDm && rule.private_dm_template
      ? formatForFacebook(interpolateTemplate(rule.private_dm_template, { name, product: productName, link: productUrl }), STORE_ORIGIN, 1800)
      : '';
    return {
      status: 'replied',
      shouldHide: Boolean(rule.action_hide),
      shouldLike: wantLike,
      setHandoff: false,
      matchedRuleId: rule.id,
      matchedRuleName: rule.name,
      publicReply,
      privateDm,
      intent: matched.matchKind,
      leadProductId: prod?.id || '',
      provider: 'template',
      model: 'comment-rule-v1',
      latencyMs: Date.now() - startedAt
    };
  }

  // 4. AI Sales Engine (reuses verified live prices, warranty & catalog from whatsapp-ai)
  const enrichedQuestion = [
    prod ? `[العميل يعلّق على منشور عن: ${prod.name}]` : '',
    postMessage ? `[ملخص المنشور: ${String(postMessage).slice(0, 260)}]` : '',
    `تعليق العميل (${name}): ${commentText}`
  ].filter(Boolean).join('\n');

  const aiReply = await whatsappAi.generateWhatsAppReply({
    text: enrichedQuestion,
    history: [],
    customerContext: { display_name: authorName || name, channel: 'facebook_comment' },
    settings: {
      ai_provider: settings.ai_provider || 'hybrid',
      ai_model: settings.ai_model || '',
      system_persona: settings.system_persona || '',
      discount_enabled: false
    },
    fetcher
  });

  const cleanDmBody = formatForFacebook(aiReply?.text || '', STORE_ORIGIN, 1900);
  const publicReply = wantPublic
    ? (wantDm
      ? pickPublicDmVariant(commentText + (prod?.id || ''), authorName, settings.comment_public_fallback)
      : formatForFacebook(cleanDmBody, STORE_ORIGIN, 500))
    : '';
  const privateDm = wantDm ? cleanDmBody : '';

  return {
    status: aiReply?.setHandoff ? 'handoff' : 'replied',
    shouldHide: false,
    shouldLike: wantLike,
    setHandoff: Boolean(aiReply?.setHandoff),
    matchedRuleId: rule?.id || null,
    matchedRuleName: rule?.name || 'الرد الذكي التلقائي',
    publicReply,
    privateDm,
    intent: aiReply?.intent || matched.matchKind || 'inquiry',
    leadProductId: aiReply?.leadProductId || prod?.id || '',
    provider: aiReply?.provider || 'local',
    model: aiReply?.model || 'hybrid',
    hasCheckoutLink: Boolean(aiReply?.hasCheckoutLink || /https:\/\/master-pi-six\.vercel\.app\//.test(privateDm)),
    latencyMs: Date.now() - startedAt
  };
}

async function generateMessengerReply({
  text,
  history = [],
  customerContext = null,
  adEntity = null,
  settings = {},
  fetcher = fetch
}) {
  const startedAt = Date.now();
  const cleanText = String(text || '').trim();
  if (!cleanText) return { text: '', blocked: true };

  // Inject Click-to-Messenger Ad context if the customer arrived from a specific Ad
  let contextualInput = cleanText;
  const adProd = adEntity?.product_id ? findProductByIdOrText(adEntity.product_id, '') : null;
  if (adEntity && (!Array.isArray(history) || history.length <= 2)) {
    const adHint = adProd
      ? `[العميل دخل من إعلان فيسبوك لمنتج: ${adProd.name} (${adEntity.name})]`
      : `[العميل دخل من إعلان فيسبوك: ${adEntity.name || adEntity.entity_id}]`;
    contextualInput = `${adHint}\nرسالة العميل: ${cleanText}`;
  }

  const reply = await whatsappAi.generateWhatsAppReply({
    text: contextualInput,
    history: Array.isArray(history) ? history.slice(-18) : [],
    customerContext: {
      ...(customerContext && typeof customerContext === 'object' ? customerContext : {}),
      channel: 'facebook_messenger',
      source_ad_name: adEntity?.name || ''
    },
    settings: {
      ai_provider: settings.ai_provider || 'hybrid',
      ai_model: settings.ai_model || '',
      system_persona: settings.system_persona || '',
      discount_enabled: false
    },
    fetcher
  });

  if (!reply?.text || reply.blocked) {
    return { ...reply, text: '', quickReplies: [], latencyMs: Date.now() - startedAt };
  }

  const formatted = formatForFacebook(reply.text, STORE_ORIGIN, 1950);
  const quickReplies = reply.setHandoff
    ? [
      { title: 'واتساب الدعم', payload: 'SUPPORT_WHATSAPP' },
      { title: 'تتبع طلبي', payload: 'TRACK_ORDER' }
    ]
    : [
      { title: 'الأسعار والباقات', payload: 'SHOW_PLANS' },
      { title: 'طرق الدفع', payload: 'PAYMENT_METHODS' },
      { title: 'تحدث مع موظف', payload: 'HUMAN_AGENT' }
    ];

  return {
    text: formatted,
    quickReplies,
    replyMode: reply.replyMode || 'ai',
    provider: reply.provider || 'local',
    model: reply.model || '',
    intent: reply.intent || 'inquiry',
    leadProductId: reply.leadProductId || adProd?.id || '',
    hasCheckoutLink: Boolean(reply.hasCheckoutLink || formatted.includes(STORE_ORIGIN)),
    setOptOut: Boolean(reply.setOptOut),
    setHandoff: Boolean(reply.setHandoff),
    latencyMs: Date.now() - startedAt
  };
}

async function loadVerifiedProductsSnapshot(fetcher = fetch) {
  let rows = [];
  try {
    rows = await storeAssistant.liveRows(fetcher);
    const stock = await whatsappAi.fetchLiveSupplierStock(fetcher).catch(() => []);
    rows = whatsappAi.mergeLiveStockIntoRows(rows, stock);
  } catch {
    rows = [];
  }
  const map = new Map(rows.map(r => [`${r.product_id}:${r.plan_index}`, r]));
  const items = [];
  for (const p of storeAssistant.products || []) {
    const plans = (p.plans || []).map((plan, index) => {
      if (plan.hidden) return null;
      const row = map.get(`${p.id}:${index}`);
      const available = row ? row.available !== false : plan.available !== false;
      const priceEGP = row && Number.isFinite(Number(row.price_piasters))
        ? Number(row.price_piasters) / 100
        : Number(plan.price || 0);
      if (!available || !priceEGP) return null;
      return {
        index,
        name: plan.name,
        duration: plan.duration || '',
        warranty: plan.warranty || '',
        accountType: plan.accountType || plan.account || '',
        priceEGP,
        url: `${STORE_ORIGIN}/products/${p.id}.html?plan=${index}`
      };
    }).filter(Boolean);
    if (plans.length) {
      plans.sort((a, b) => a.priceEGP - b.priceEGP);
      items.push({
        id: p.id,
        name: p.name,
        category: p.category || '',
        description: p.description || '',
        image: p.logo ? `${STORE_ORIGIN}/${String(p.logo).replace(/^\/+/, '')}` : '',
        url: `${STORE_ORIGIN}/products/${p.id}.html`,
        minPriceEGP: plans[0].priceEGP,
        plans
      });
    }
  }
  return { items, pricesVerified: rows.length > 0 };
}

function buildDeterministicPost(item, { tone = 'egyptian_sales', includePrice = true, includeLink = true } = {}) {
  const best = item.plans[0];
  const topPlans = item.plans.slice(0, 3);
  const priceLines = includePrice
    ? topPlans.map(pl => `• ${pl.name}${pl.duration ? ` (${pl.duration})` : ''} — ${pl.priceEGP} جنيه${pl.warranty ? ` · الضمان: ${pl.warranty}` : ''}`).join('\n')
    : topPlans.map(pl => `• ${pl.name}${pl.duration ? ` (${pl.duration})` : ''}`).join('\n');

  const hooks = {
    egyptian_sales: `🚀 اشتراك ${item.name} الأصلي متاح الآن في MASTER STORE!`,
    educational: `💡 ليه أغلب المحترفين بيختاروا ${item.name} لشغلهم اليومي؟`,
    offer_flash: `⚡ عرض متاح الآن على باقات ${item.name} من MASTER STORE!`,
    comparison: `🎯 بتدور على أفضل باقة لـ ${item.name} بسعر مظبوط وضمان واضح؟`
  };
  const hook = hooks[tone] || hooks.egyptian_sales;
  const linkBlock = includeLink ? `\n\n🔗 اطلب مباشرة من الموقع:\n${best.url}` : '';
  const body = `${hook}\n\n${item.description ? item.description.slice(0, 200) + '\n\n' : ''}✨ الباقات المتاحة حاليًا:\n${priceLines}\n\n✅ تفعيل سريع · دفع محلي (فودافون كاش / انستاباي / تحويل بنكي / باينانس) · دعم فني مستمر.${linkBlock}\n\n📩 اكتب "تفاصيل" أو "بكام" في كومنت وهنبعتلك كل المعلومات فورًا على الخاص!\n\n#MasterStore #${item.id.replace(/[^a-z0-9]/gi, '')} #اشتراكات_اصلية #مصر`;
  return {
    title: `${item.name} — منشور فيسبوك`,
    message: body.slice(0, 4000),
    linkUrl: best.url,
    imageUrl: item.image
  };
}

async function generateFacebookPost({
  productId = '',
  tone = 'egyptian_sales',
  customBrief = '',
  recentProductIds = [],
  settings = {},
  fetcher = fetch
}) {
  const { items, pricesVerified } = await loadVerifiedProductsSnapshot(fetcher);
  if (!items.length) throw new Error('NO_AVAILABLE_PRODUCTS');

  let picked = productId ? items.find(i => i.id === productId) : null;
  if (!picked) {
    const recentSet = new Set((recentProductIds || []).map(String));
    const fresh = items.filter(i => !recentSet.has(i.id));
    const pool = fresh.length ? fresh : items;
    picked = pool[Math.floor(Date.now() / 60000) % pool.length];
  }

  const includePrice = settings.autopost_include_price !== false;
  const includeLink = settings.autopost_include_link !== false;
  const fallback = buildDeterministicPost(picked, { tone, includePrice, includeLink });
  const chain = whatsappAi.resolveProviderChain(settings.ai_provider || 'hybrid', process.env, settings.ai_model || '');

  if (!chain.length) {
    return {
      ok: true,
      mode: 'template',
      provider: 'local',
      model: 'catalog-post-v1',
      pricesVerified,
      productId: picked.id,
      productName: picked.name,
      ...fallback
    };
  }

  const plansBlock = picked.plans.slice(0, 4).map(pl =>
    `- ${pl.name} | المدة: ${pl.duration || 'حسب الباقة'} | السعر الحي الموثق: ${pl.priceEGP} جنيه | الضمان: ${pl.warranty || 'حسب الباقة'} | الرابط: ${pl.url}`
  ).join('\n');

  const prompt = `اكتب منشور فيسبوك احترافي وجذاب جدًا بالعامية المصرية المهذبة لصفحة MASTER STORE.
الأسلوب المطلوب: ${tone}
${customBrief ? `توجيه إضافي من الإدارة: ${String(customBrief).slice(0, 400)}` : ''}

بيانات المنتج الموثقة (ممنوع اختراع أي سعر أو خصم أو ميزة غير موجودة هنا):
- المنتج: ${picked.name} (${picked.category})
- الوصف: ${picked.description}
- الباقات المتاحة حاليًا:
${plansBlock}

شروط صارمة:
1. ابدأ بـ Hook قوي في أول سطر يجذب الانتباه على فيسبوك.
2. ${includePrice ? 'اذكر الأسعار الحية الموثقة بالجنيه المصري بدقة تامة بدون تغيير.' : 'لا تذكر أسعارًا محددة واطلب من العميل كتابة "تفاصيل" في كومنت.'}
3. ${includeLink ? `أضف رابط الطلب الرسمي كما هو بالضبط: ${picked.plans[0].url}` : 'وجّه العميل للتعليق بكلمة "تفاصيل" للحصول على السعر في الرسايل.'}
4. أضف Call-to-Action في النهاية يحفّز التفاعل في الكومنتات (مثل: اكتب "تفاصيل" في كومنت وهنبعتلك كل حاجة فورًا 📩) لرفع وصول المنشور وتفعيل الرد التلقائي.
5. بدون Markdown (** أو # عناوين)؛ استخدم سطور مرتبة و3–5 إيموجي مناسبة و3 هاشتاجات في النهاية.
6. اكتب نص المنشور فقط بدون أي مقدمات.`;

  for (const provider of chain.slice(0, 4)) {
    try {
      const raw = await whatsappAi.callSingleProvider(
        provider,
        'You are a top Egyptian Facebook social media copywriter for MASTER STORE. Output ONLY the ready-to-publish Facebook post text using verified live prices.',
        [{ role: 'user', content: prompt }],
        fetcher
      );
      const clean = formatForFacebook(raw, STORE_ORIGIN, 4000);
      if (clean && clean.length >= 60) {
        return {
          ok: true,
          mode: 'ai',
          provider: provider.name,
          model: provider.model,
          pricesVerified,
          productId: picked.id,
          productName: picked.name,
          title: `${picked.name} — منشور فيسبوك`,
          message: clean,
          linkUrl: picked.plans[0].url,
          imageUrl: picked.image
        };
      }
    } catch {
      // failover to next provider
    }
  }

  return {
    ok: true,
    mode: 'template',
    provider: 'local',
    model: 'catalog-post-v1',
    pricesVerified,
    productId: picked.id,
    productName: picked.name,
    ...fallback
  };
}

async function generateAdCopyPack({
  productId = '',
  objective = 'OUTCOME_ENGAGEMENT',
  audienceNote = '',
  settings = {},
  fetcher = fetch
}) {
  const { items } = await loadVerifiedProductsSnapshot(fetcher);
  const picked = (productId && items.find(i => i.id === productId)) || items[0];
  if (!picked) throw new Error('NO_AVAILABLE_PRODUCTS');
  const best = picked.plans[0];

  const fallbackVariants = [
    {
      angle: 'رسائل فورية (Direct Offer)',
      headline: `${picked.name} أصلي بسعر يبدأ من ${best.priceEGP} ج 🔥`,
      primary_text: `بتدور على اشتراك ${picked.name} مضمون وسريع بدون مشاكل؟\nفي MASTER STORE وفّرنا لك باقات أصلية تبدأ من ${best.priceEGP} جنيه (${best.duration || 'تفعيل فوري'}) مع ضمان واضح ودعم فني مصري.\n\n📩 ابعتلنا رسالة دلوقتي أو اكتب "تفاصيل" وهنبعتلك كل الباقات فورًا!`,
      description: `تفعيل سريع · دفع فودافون كاش وإنستاباي · ضمان حقيقي`,
      cta_type: objective === 'OUTCOME_TRAFFIC' ? 'SHOP_NOW' : 'MESSAGE_PAGE'
    },
    {
      angle: 'حل المشكلة وتوفير الوقت (Pain -> Solution)',
      headline: `وفّر وقتك ومجهودك مع ${picked.name} الأصلي ✨`,
      primary_text: `بدل الاشتراكات اللي بتقف كل يومين، اشترك في ${picked.name} من MASTER STORE بباقة ${best.name} (${best.priceEGP} ج) وخليك مطمّن على شغلك.\n✅ طرق دفع محلية سهلة\n✅ تسليم سريع ومتابعة مستمرة\n\nاضغط "إرسال رسالة" واعرف أنسب باقة لاستخدامك 👇`,
      description: `باقات رسمية بأسعار محدثة من MASTER STORE`,
      cta_type: objective === 'OUTCOME_TRAFFIC' ? 'LEARN_MORE' : 'MESSAGE_PAGE'
    },
    {
      angle: 'اختبار سريع (Short Scroll-Stopper)',
      headline: `${picked.name} بـ ${best.priceEGP} ج فقط ⚡`,
      primary_text: `اشتراك ${picked.name} متاح دلوقتي في MASTER STORE!\n• الباقة: ${best.name}\n• السعر الحي: ${best.priceEGP} جنيه\n• الضمان: ${best.warranty || 'حسب الباقة'}\n\n📩 ابعتلنا رسالة الآن أو اطلب مباشرة: ${best.url}`,
      description: `اطلب الآن — MASTER STORE`,
      cta_type: 'MESSAGE_PAGE'
    }
  ];

  const chain = whatsappAi.resolveProviderChain(settings.ai_provider || 'hybrid', process.env, settings.ai_model || '');
  if (!chain.length) {
    return {
      ok: true,
      mode: 'template',
      productId: picked.id,
      productName: picked.name,
      linkUrl: best.url,
      suggestedBudgetEgp: 150,
      suggestedCountries: ['EG'],
      variants: fallbackVariants
    };
  }

  const prompt = `أنت Media Buyer خبير إعلانات Meta في السوق المصري. اكتب 3 نسخ إعلانية (JSON فقط) لمنتج "${picked.name}" من MASTER STORE.
الهدف الإعلاني: ${objective}
الجمهور المستهدف: ${audienceNote || 'مصر - شباب ومستقلين وصناع محتوى 18-45'}
السعر الحي الموثق لأرخص باقة (${best.name}): ${best.priceEGP} جنيه | المدة: ${best.duration || 'حسب الباقة'} | الضمان: ${best.warranty || 'حسب الباقة'} | الرابط: ${best.url}

أرجع JSON صالح فقط بهذا الشكل بدون أي نص خارجي:
{"variants":[{"angle":"...","headline":"...","primary_text":"...","description":"...","cta_type":"MESSAGE_PAGE"}]}`;

  for (const provider of chain.slice(0, 3)) {
    try {
      const raw = await whatsappAi.callSingleProvider(
        provider,
        'Return ONLY valid JSON with a "variants" array of 3 Meta Ads copy objects in natural Egyptian Arabic using verified prices.',
        [{ role: 'user', content: prompt }],
        fetcher
      );
      const match = String(raw || '').match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed?.variants) && parsed.variants.length) {
          return {
            ok: true,
            mode: 'ai',
            provider: provider.name,
            model: provider.model,
            productId: picked.id,
            productName: picked.name,
            linkUrl: best.url,
            suggestedBudgetEgp: 150,
            suggestedCountries: ['EG'],
            variants: parsed.variants.slice(0, 3).map((v, idx) => ({
              angle: String(v.angle || fallbackVariants[idx]?.angle || `نسخة ${idx + 1}`),
              headline: formatForFacebook(v.headline || fallbackVariants[idx]?.headline || picked.name, STORE_ORIGIN, 140),
              primary_text: formatForFacebook(v.primary_text || fallbackVariants[idx]?.primary_text || '', STORE_ORIGIN, 1500),
              description: formatForFacebook(v.description || fallbackVariants[idx]?.description || '', STORE_ORIGIN, 200),
              cta_type: ['MESSAGE_PAGE', 'SHOP_NOW', 'LEARN_MORE'].includes(v.cta_type) ? v.cta_type : 'MESSAGE_PAGE'
            }))
          };
        }
      }
    } catch {
      // failover
    }
  }

  return {
    ok: true,
    mode: 'template',
    productId: picked.id,
    productName: picked.name,
    linkUrl: best.url,
    suggestedBudgetEgp: 150,
    suggestedCountries: ['EG'],
    variants: fallbackVariants
  };
}

async function analyzeAdsPerformance({ entities = [], settings = {}, fetcher = fetch }) {
  const campaigns = entities.filter(e => e.entity_type === 'campaign');
  const adsets = entities.filter(e => e.entity_type === 'adset');
  const totalSpend7d = campaigns.reduce((s, c) => s + Number(c.spend_7d || 0), 0);
  const totalMsgs7d = campaigns.reduce((s, c) => s + Number(c.messages_7d || 0), 0);
  const avgCostPerMsg = totalMsgs7d > 0 ? Number((totalSpend7d / totalMsgs7d).toFixed(2)) : 0;

  const winners = adsets
    .filter(a => Number(a.messages_7d || 0) >= 3 && Number(a.cost_per_result_7d || 999) <= 18)
    .sort((a, b) => Number(a.cost_per_result_7d || 999) - Number(b.cost_per_result_7d || 999))
    .slice(0, 3);
  const bleeders = adsets
    .filter(a => Number(a.spend_7d || 0) >= 80 && (Number(a.messages_7d || 0) === 0 || Number(a.cost_per_result_7d || 0) > 35))
    .sort((a, b) => Number(b.spend_7d || 0) - Number(a.spend_7d || 0))
    .slice(0, 3);

  const deterministicReport = [
    `📊 ملخص أداء آخر 7 أيام (${campaigns.length} حملة · ${adsets.length} مجموعة إعلانية):`,
    `• إجمالي الصرف: ${totalSpend7d.toFixed(2)} ${settings.ads_currency || 'EGP'} | إجمالي الرسائل: ${totalMsgs7d} | متوسط سعر الرسالة: ${avgCostPerMsg || '—'} ج.`,
    winners.length
      ? `✅ أفضل المجموعات الإعلانية (مرشحة لزيادة الميزانية +15-20%):\n${winners.map(w => `  - ${w.name}: ${w.messages_7d} رسالة بسعر ${Number(w.cost_per_result_7d).toFixed(1)} ج (CTR ${Number(w.ctr_7d).toFixed(2)}%)`).join('\n')}`
      : 'ℹ️ لا توجد مجموعات رابحة واضحة حتى الآن (انتظر تجميع بيانات كافية أو راجع الاستهداف).',
    bleeders.length
      ? `⚠️ مجموعات تستنزف الميزانية (مرشحة للإيقاف أو تغيير الكرياتيف):\n${bleeders.map(b => `  - ${b.name}: صرف ${Number(b.spend_7d).toFixed(1)} ج · ${b.messages_7d} رسالة · سعر الرسالة ${Number(b.cost_per_result_7d || 0).toFixed(1)} ج`).join('\n')}`
      : '✅ لا توجد مجموعات مستنزفة حاليًا.'
  ].join('\n\n');

  const chain = whatsappAi.resolveProviderChain(settings.ai_provider || 'hybrid', process.env, settings.ai_model || '');
  if (!chain.length || !entities.length) {
    return { ok: true, mode: 'local', summary: deterministicReport, winners: winners.length, bleeders: bleeders.length };
  }

  const compact = entities.slice(0, 25).map(e => ({
    type: e.entity_type,
    name: e.name,
    status: e.status,
    budget_egp: Number(e.daily_budget_minor || 0) / 100,
    spend_7d: Number(e.spend_7d || 0),
    ctr: Number(e.ctr_7d || 0),
    cpc: Number(e.cpc_7d || 0),
    msgs: Number(e.messages_7d || 0),
    cpr: Number(e.cost_per_result_7d || 0),
    freq: Number(e.frequency_7d || 0)
  }));

  for (const provider of chain.slice(0, 2)) {
    try {
      const raw = await whatsappAi.callSingleProvider(
        provider,
        'You are a senior Meta Ads Media Buyer advising MASTER STORE in Egypt. Give concise, high-impact Arabic recommendations with bullet points based strictly on the provided numbers.',
        [{ role: 'user', content: `حلل بيانات الإعلانات التالية وقدّم 4-6 توصيات عملية فورية بالعربية (إيقاف/تكبير/تغيير كرياتيف/تحسين استهداف):\n${JSON.stringify(compact)}` }],
        fetcher
      );
      const clean = formatForFacebook(raw, STORE_ORIGIN, 2500);
      if (clean && clean.length >= 60) {
        return { ok: true, mode: 'ai', provider: provider.name, model: provider.model, summary: clean, winners: winners.length, bleeders: bleeders.length };
      }
    } catch {
      // fallback
    }
  }

  return { ok: true, mode: 'local', summary: deterministicReport, winners: winners.length, bleeders: bleeders.length };
}

function getCairoHour(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Africa/Cairo' }).formatToParts(now);
    const h = Number(parts.find(p => p.type === 'hour')?.value);
    return Number.isFinite(h) ? (h % 24) : now.getUTCHours();
  } catch {
    return (now.getUTCHours() + 2) % 24;
  }
}

function isWithinQuietHours(settings = {}, now = new Date()) {
  const start = Number(settings.quiet_hours_start ?? 2);
  const end = Number(settings.quiet_hours_end ?? 9);
  if (start === end) return false;
  const hour = getCairoHour(now);
  return start < end ? (hour >= start && hour < end) : (hour >= start || hour < end);
}

module.exports = {
  STORE_ORIGIN,
  DEFAULT_BLOCKED,
  formatForFacebook,
  detectSpamOrCompetitor,
  isComplaintComment,
  isPriceOrBuyIntent,
  matchCommentRule,
  generateCommentAndDmReply,
  generateMessengerReply,
  loadVerifiedProductsSnapshot,
  generateFacebookPost,
  generateAdCopyPack,
  analyzeAdsPerformance,
  getCairoHour,
  isWithinQuietHours
};
