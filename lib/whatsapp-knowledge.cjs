'use strict';

/**
 * Rich, zero-latency local knowledge & deep old-chat memory engine for MASTER STORE.
 *
 * Indexes:
 * 1. All 120+ bilingual troubleshooting problems & solutions from `common-problems.js`
 * 2. Official bilingual FAQs from `store-faq.js`
 * 3. Product-family groups (ChatGPT, Gemini/Veo, Cursor/Grok, Canva, Adobe, Video AI,
 *    VPN, Antivirus, IPTV, Academic/Writing, Courses, Dev/Hosting, Office/PDF)
 * 4. Deep old-chat memory digest (older archive + human owner replies + preferences)
 *
 * Never overrides Master Store's live server `priceEGP` or `available` status.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .trim();
}

const STOP_WORDS = new Set([
  'من', 'في', 'علي', 'الي', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'التي', 'الذي',
  'هو', 'هي', 'هم', 'انا', 'انت', 'احنا', 'كان', 'يكون', 'فيه', 'فيها', 'عندي',
  'عندك', 'عندكم', 'عايز', 'عايزه', 'محتاج', 'ممكن', 'لو', 'بس', 'يعني', 'عشان',
  'ازاي', 'ليه', 'ايه', 'كام', 'فين', 'امتي', 'مش', 'لا', 'نعم', 'ايوه', 'تمام',
  'شكرا', 'السلام', 'عليكم', 'اهلا', 'مرحبا', 'ال', 'و', 'او', 'ثم', 'بعد', 'قبل',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'what',
  'how', 'can', 'does', 'not', 'are', 'you', 'will', 'all', 'any', 'but', 'about'
]);

function tokenize(text) {
  const norm = normalizeText(text);
  if (!norm) return [];
  const raw = norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out = [];
  for (const w of raw) {
    const clean = w.replace(/^ال(?=[\u0621-\u064a]{3})/, '');
    if (clean.length >= 3 && !/^\d+$/.test(clean) && !STOP_WORDS.has(clean)) {
      out.push(clean);
    }
  }
  return [...new Set(out)];
}

// Product family clusters so follow-up questions like "فيه باقات تانية؟" or "بديل أرخص؟"
// expand across sibling products in the same family instead of forgetting context.
const PRODUCT_FAMILIES = [
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    ids: ['chatgpt-go', 'chatgpt-plus', 'chatgpt-business'],
    pattern: /\bchatgpt\b|شات\s*جي\s*بي\s*تي|تشات\s*جي\s*بي\s*تي|جي\s*بي\s*تي|شاتجبت|شات\s*جبيتي/i
  },
  {
    id: 'google-ai',
    label: 'Google AI / Gemini / Veo',
    ids: ['gemini-pro', 'google-ai-plus', 'veo-extension', 'veo-ultra-x20', 'veo-api-45k'],
    pattern: /\bgemini\b|\bveo\b|جيمناي|جيميني|جوجل\s*(?:اي|برو|بلس|ai)/i
  },
  {
    id: 'cursor-grok',
    label: 'Cursor & Grok',
    ids: ['cursor-pro', 'grok-cursor-premium', 'cursor-grok-x-bundle', 'grok', 'supergrok-coursera-bundle'],
    pattern: /\bcursor\b|\bgrok\b|كيرسور|كورسور|كرسر|جروك|غروك|سوبر\s*جروك/i
  },
  {
    id: 'canva',
    label: 'Canva',
    ids: ['canva-pro', 'canva-business-admin'],
    pattern: /\bcanva\b|كانفا|كنفا/i
  },
  {
    id: 'adobe',
    label: 'Adobe',
    ids: ['adobe-cc', 'adobe-express', 'adobe-substance-3d'],
    pattern: /\badobe\b|ادوبي|فوتوشوب|بريمير|اليستريتور|افتر\s*افكت/i
  },
  {
    id: 'video-ai',
    label: 'Video Editing & Video AI',
    ids: ['capcut-pro', 'kling', 'runway-pro', 'higgsfield-pro', 'heygen', 'hedra', 'dreamina', 'magiclight-pro', 'wink-ai', 'alight-motion-premium', 'muse-video-studio'],
    pattern: /\bcapcut\b|\bkling\b|\brunway\b|\bheygen\b|\bhiggsfield\b|\bhedra\b|\bdreamina\b|كاب\s*كات|كابكت|مونتاج|توليد\s*فيديو/i
  },
  {
    id: 'voice-ai',
    label: 'Voice & Audio AI',
    ids: ['elevenlabs', 'murf', 'wispr-flow-pro'],
    pattern: /\belevenlabs\b|\bmurf\b|ايلفن|اليفن|تعليق\s*صوتي|دبلج/i
  },
  {
    id: 'design-assets',
    label: 'Design & Stock Assets',
    ids: ['canva-pro', 'freepik', 'envato', 'motion-array', 'storyblocks', 'figma', 'leonardo-ai', 'midjourney', 'picsart', 'photoroom-max'],
    pattern: /\bfreepik\b|\benvato\b|\bfigma\b|\bmidjourney\b|\bleonardo\b|\bstoryblocks\b|فري\s*بيك|انفاتو|فيجما|ليوناردو|ميدجورني/i
  },
  {
    id: 'vpn',
    label: 'VPN',
    ids: ['nordvpn', 'surfshark', 'expressvpn', 'proton-vpn', 'hma-vpn'],
    pattern: /\bvpn\b|\bnordvpn\b|\bsurfshark\b|\bexpressvpn\b|\bproton\b|في\s*بي\s*ان/i
  },
  {
    id: 'security',
    label: 'Antivirus & Security',
    ids: ['kaspersky-premium', 'avast-premium', 'mcafee-total-protection', 'norton-360-premium', 'truecaller-gold'],
    pattern: /\bkaspersky\b|\bavast\b|\bmcafee\b|\bnorton\b|\btruecaller\b|انتي\s*فيروس|حمايه|كاسبر|تروكولر/i
  },
  {
    id: 'iptv-streaming',
    label: 'IPTV & Streaming',
    ids: ['xtream-iptv', 'king-cobra-iptv', 'dino-iptv', 'youtube', 'spotify', 'tod-mobile', 'amazon-prime-video', 'telegram-premium'],
    pattern: /\biptv\b|\bxtream\b|\byoutube\b|\bspotify\b|\btod\b|اكستريم|يوتيوب|سبوتيفاي|تليجرام/i
  },
  {
    id: 'academic-writing',
    label: 'Academic, Research & Writing',
    ids: ['perplexity-pro', 'quillbot', 'grammarly', 'turnitin', 'humanizeai-pro', 'humanizeai-standard', 'stealth-writer', 'scispace-premium', 'consensus', 'academic-pro', 'scribd-premium'],
    pattern: /\bturnitin\b|\bquillbot\b|\bgrammarly\b|\bperplexity\b|\bhumanize\b|\bscispace\b|\bconsensus\b|كويلبوت|جرامرلي|بيربليكسيتي|ابحاث|بحث\s*علمي/i
  },
  {
    id: 'courses',
    label: 'Courses & Languages',
    ids: ['coursera', 'coursera-plus-trial-7d', 'udemy-personal', 'skillshare', 'duolingo', 'elsa', 'quizlet-plus', 'kahoot-plus-gold'],
    pattern: /\bcoursera\b|\budemy\b|\bskillshare\b|\bduolingo\b|\belsa\b|\bquizlet\b|كورسيرا|يوديمي|دولينجو|كورسات/i
  },
  {
    id: 'coding-dev',
    label: 'Coding, AI Dev & Hosting',
    ids: ['lovable-pro', 'replit-core', 'cursor-pro', 'grok-cursor-premium', 'claude-pro', 'vercel-pro', 'supabase-pro', 'railway-hobby', 'hostinger', 'framer-pro', 'manus'],
    pattern: /\blovable\b|\breplit\b|\bclaude\b|\bvercel\b|\bsupabase\b|\brailway\b|\bhostinger\b|\bmanus\b|لوفابل|كلود|برمج|استضافه/i
  },
  {
    id: 'office-windows',
    label: 'Office, Windows & PDF',
    ids: ['microsoft-365', 'windows-pro', 'visio-professional', 'ilovepdf', 'bdf-egypt-pro', 'bdf-egypt-ai'],
    pattern: /\boffice\b|\bmicrosoft\b|\bwindows\b|\bvisio\b|\bilovepdf\b|اوفيس|ويندوز|مايكروسوفت/i
  }
];

const CATEGORY_HINTS = [
  { cat: 'account', re: /دخول|تسجيل|باسورد|كلمه سر|حساب|ايميل|بريد|مقفول|مغلق|محظور|تغيير|جهاز|اجهزه|login|sign\s*in|password|locked|device/i },
  { cat: 'email', re: /كود|رمز|تحقق|رساله|ايميل|بريد|سبام|otp|code|sms|spam|verification|inbox/i },
  { cat: 'activation', re: /تفعيل|تفعل|دعوه|رابط|لينك|كود|تجديد|منتهي|مده|انتهاء|خارج مصر|بره مصر|بلد|دوله|منطقه|vpn|activate|activation|invite|region|country|outside|renew|pending/i },
  { cat: 'orders', re: /طلب|دفع|تحويل|ايصال|فاتوره|محفظه|فودافون|انستاباي|ضمان|استبدال|استرجاع|استرداد|سله|خصم|order|payment|transfer|receipt|wallet|warranty|refund/i },
  { cat: 'ai', re: /كريدت|كريديت|رصيد|موديل|نموذج|شات|جيمناي|كلود|لوفابل|كيرسور|جروك|credits?|quota|limit|chatgpt|claude|gemini|lovable|cursor|grok/i },
  { cat: 'media', re: /فيديو|مونتاج|تصدير|جوده|صوت|دبلجه|كاب\s*كات|ايلفن|يوتيوب|سبوتيفاي|export|video|audio|voice|capcut|elevenlabs|youtube|spotify/i },
  { cat: 'design', re: /تصميم|كانفا|فوتوشوب|ادوبي|خطوط|قوالب|صور|فيجما|فري\s*بيك|canva|adobe|figma|freepik|design|image/i },
  { cat: 'education', re: /كورس|كورسيرا|شهاده|دولينجو|امتحان|جامعه|بحث|coursera|udemy|duolingo|certificate|course/i },
  { cat: 'productivity', re: /اوفيس|وورد|اكسل|نوشن|زوم|لينكدان|office|word|excel|notion|zoom|linkedin|pdf/i },
  { cat: 'iptv', re: /قنوات|تقطيع|سيرفر|ماتش|مباراه|اكستريم|iptv|xtream|stream|buffering/i },
  { cat: 'security', re: /vpn|في بي ان|انتي فيروس|كاسبر|حمايه|تروكولر|nord|surfshark|kaspersky|truecaller/i },
  { cat: 'windows-dev', re: /ويندوز|مفتاح|سيريال|ترخيص|تطوير|استضافه|windows|license|key|hosting|server/i }
];

let cachedProblems = null;
let cachedFaqs = null;

function loadCommonProblems() {
  if (cachedProblems) return cachedProblems;
  try {
    const mod = require(path.join(ROOT, 'common-problems.js'));
    const list = Array.isArray(mod?.problems) ? mod.problems : [];
    cachedProblems = list.map(item => ({
      id: item.id,
      category: String(item.category || ''),
      question: String(item.question || ''),
      answer: String(item.answer || ''),
      questionEn: String(item.questionEn || ''),
      answerEn: String(item.answerEn || ''),
      searchTokens: tokenize(`${item.question || ''} ${item.answer || ''} ${item.questionEn || ''} ${item.answerEn || ''} ${item.category || ''}`)
    }));
  } catch {
    cachedProblems = [];
  }
  return cachedProblems;
}

function loadStoreFaqs() {
  if (cachedFaqs) return cachedFaqs;
  try {
    const src = fs.readFileSync(path.join(ROOT, 'store-faq.js'), 'utf8');
    const items = [];
    const pairRe = /\[\s*t\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)\s*,\s*t\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)\s*\]/g;
    let m;
    while ((m = pairRe.exec(src)) !== null) {
      const [, qAr, qEn, aAr, aEn] = m;
      items.push({
        question: qAr,
        questionEn: qEn,
        answer: aAr,
        answerEn: aEn,
        searchTokens: tokenize(`${qAr} ${aAr} ${qEn} ${aEn}`)
      });
    }
    cachedFaqs = items;
  } catch {
    cachedFaqs = [];
  }
  return cachedFaqs;
}

const GENERAL_STORE_GUIDES = [
  {
    id: 'outside_egypt',
    re: /خارج مصر|بره مصر|برا مصر|بلد غير|دول[ةه]|سعودي|امارات|كويت|قطر|عمان|بحرين|اردن|عراق|ليبيا|مغرب|جزائر|تونس|دولار|ريال|درهم|دولي|outside egypt|international|country|region|abroad/i,
    ar: 'العملاء من خارج مصر: المتجر يخدم كل الدول العربية والعالمية (مصر، الخليج، ليبيا، الأردن، العراق، المغرب العربي ودولي). السلة تحسب الأسعار بالجنيه المصري، وعرض العملات الأخرى بالموقع يشمل التحويل وزيادة المتجر 5% لغير مصر — تقدر تختار بلدك/عملتك من أعلى الموقع لمراجعة الإجمالي الدقيق. بالنسبة لتشغيل الاشتراك نفسه خارج مصر (مثل YouTube Premium أو باقات مرتبطة ببلد)، بعض الباقات تعتمد على نوع الحساب أو منطقة التفعيل، لذلك نراجع شرط المنطقة في تفاصيل الباقة ونوضّحه قبل الدفع.',
    en: 'Outside Egypt: Master Store serves customers worldwide (Egypt, GCC, Libya, Jordan, Iraq, North Africa, and international). Checkout settles in EGP, and non-Egypt markets include a 5% store currency adjustment shown when switching country/currency at the top of the site. For region-sensitive subscriptions (like YouTube Premium), compatibility depends on account/region terms listed on the plan — always verify plan notes before payment.'
  },
  {
    id: 'how_to_order_and_delivery',
    re: /اطلب ازاي|اشتري ازاي|ازاي اطلب|ازاي اشتري|طريقه الطلب|التسليم|بياخد وقت|وقت التفعيل|امتي بيوصل|how to order|delivery time|how long/i,
    ar: 'خطوات الطلب: افتح رابط الباقة ← اضغط "شراء الآن" ← راجع التفاصيل والكمية في السلة (ولو عندك أكتر من اشتراك بيتطبق خصم الكمية تلقائيًا) ← اختار وسيلة الدفع (InstaPay، فودافون كاش، Binance/USDT، PayPal، زين كاش وغيرها حسب المتاح في صفحة الدفع) ← أكّد الطلب. يمكنك الطلب كضيف أو بحساب متجر لحفظ الطلبات واستخدام المحفظة. وقت التجهيز حسب الباقة والتوفر، ولو محتاج تأكيد موعد تسليم محدد نأكده قبل التحويل.',
    en: 'How to order: open the plan link, click Buy Now, review items/quantity discount in cart, pick your payment method (InstaPay, Vodafone Cash, Binance/USDT, PayPal, etc.), and confirm. Guest checkout is supported, or sign in to save orders and use Wallet. Delivery timing depends on the plan and stock.'
  },
  {
    id: 'personal_vs_ready',
    re: /حساب جاهز|حساب شخصي|علي ايميلي|ايميل خاص|مشترك|برايفت|الفرق بين.*حساب|personal email|ready account|shared|private/i,
    ar: 'الفرق بين أنواع الحسابات: (1) التفعيل على إيميلك الشخصي يحفظ شغلك ومشاريعك على حسابك مباشرة (قد يتم بدعوة أو كود أو تفعيل رسمي حسب الباقة). (2) الحساب الجاهز يُسلّم ببيانات دخول جاهزة حسب وصف الباقة (ولا يُنصح بتغيير البريد أو الباسورد إلا لو الباقة تنص على ذلك حفاظًا على الضمان). (3) الحساب المشترك يكون أوفر سعرًا، بينما الحساب الخاص/الفردي يعطيك خصوصية كاملة.',
    en: 'Account types: Personal email activation keeps your own projects/history; Ready accounts come with login credentials per plan terms (do not change email/password unless the plan explicitly allows it); Shared accounts cost less while private/individual accounts give full privacy.'
  }
];

function scoreTokens(queryTokens, itemTokens) {
  if (!queryTokens.length || !itemTokens.length) return 0;
  let score = 0;
  for (const qt of queryTokens) {
    if (itemTokens.includes(qt)) {
      score += 3;
    } else if (qt.length >= 4 && itemTokens.some(it => it.startsWith(qt) || (it.length >= 4 && qt.startsWith(it)))) {
      score += 1.5;
    }
  }
  return score;
}

/**
 * Retrieve the most relevant verified store knowledge (120+ common fixes, FAQs, guides)
 * for the current message, recent history, and shortlisted products.
 */
function matchKnowledge({ text = '', history = [], selected = [], english = false } = {}) {
  const recentUserText = Array.isArray(history)
    ? history.filter(m => m && m.role === 'user').slice(-3).map(m => m.content).join(' ')
    : '';
  const combined = `${text} ${recentUserText}`.trim();
  const productNames = (selected || []).map(p => `${p.name || ''} ${p.id || ''} ${p.category || ''}`).join(' ');
  const queryTokens = tokenize(`${text} ${productNames}`);
  const contextTokens = tokenize(`${combined} ${productNames}`);

  // Detect relevant troubleshooting categories
  const matchedCats = new Set();
  for (const h of CATEGORY_HINTS) {
    if (h.re.test(combined) || h.re.test(productNames)) matchedCats.add(h.cat);
  }

  const problems = loadCommonProblems();
  const scoredProblems = [];
  for (const p of problems) {
    let score = scoreTokens(queryTokens, p.searchTokens) * 1.4 + scoreTokens(contextTokens, p.searchTokens) * 0.6;
    if (matchedCats.has(p.category)) score += 2.5;
    if (score >= 4.5) {
      scoredProblems.push({
        score,
        category: p.category,
        question: english ? p.questionEn : p.question,
        answer: english ? p.answerEn : p.answer
      });
    }
  }
  scoredProblems.sort((a, b) => b.score - a.score);
  const topProblems = scoredProblems.slice(0, 4).map(({ category, question, answer }) => ({ category, question, answer }));

  const faqs = loadStoreFaqs();
  const scoredFaqs = [];
  for (const f of faqs) {
    const score = scoreTokens(queryTokens, f.searchTokens) * 1.3 + scoreTokens(contextTokens, f.searchTokens) * 0.5;
    if (score >= 3.5) {
      scoredFaqs.push({
        score,
        question: english ? f.questionEn : f.question,
        answer: english ? f.answerEn : f.answer
      });
    }
  }
  scoredFaqs.sort((a, b) => b.score - a.score);
  const topFaqs = scoredFaqs.slice(0, 3).map(({ question, answer }) => ({ question, answer }));

  const guides = GENERAL_STORE_GUIDES
    .filter(g => g.re.test(combined))
    .slice(0, 2)
    .map(g => ({ topic: g.id, guidance: english ? g.en : g.ar }));

  if (!topProblems.length && !topFaqs.length && !guides.length) return null;
  return {
    troubleshooting: topProblems,
    faqs: topFaqs,
    guides
  };
}

const OTHER_PLANS_RE = /(?:باقات تان|باقات اخري|باقات غير|في(?:ه)? غيرها|فيه تاني|كام باق[هة]|كل باقات|انواع الباقات|بديل|بدائل|ارخص من|احسن من|الفرق بين|قارن|خيارات تان|عروض تان|other plans?|more plans?|alternatives?|what else|cheaper option)/i;

const SAME_BRAND_FAMILIES = new Set(['chatgpt', 'google-ai', 'cursor-grok', 'canva', 'adobe']);

/**
 * Expand selected products across their product family when the customer asks for
 * "other plans / all plans / alternatives / comparisons" OR mentions a multi-SKU brand
 * (e.g. ChatGPT -> Go/Plus/Business). Respects explicit corrections ("لا مش X قصدي Y").
 * Keeps results capped at 6 products and prefers products with live available plans.
 */
function expandProductFamilies({ selected = [], text = '', history = [], allProducts = [], rows = null } = {}) {
  const base = Array.isArray(selected) ? [...selected] : [];
  if (!Array.isArray(allProducts) || !allProducts.length) return base;

  // Respect explicit user corrections ("لا مش كاب كات قصدي ElevenLabs")
  const activeText = normalizeText(text).split(/(?:قصدي|اقصد|بدل كده|خلينا في|بتكلم عن)\s+/).at(-1) || '';
  const recentText = [
    activeText,
    ...(Array.isArray(history) ? history.slice(-6).map(m => String(m?.content || '')) : [])
  ].join(' ');
  const wantsFamilyExpansion = OTHER_PLANS_RE.test(activeText);

  // Identify families touched by currently selected products or explicit brand name in activeText
  const matchedFamilies = [];
  for (const fam of PRODUCT_FAMILIES) {
    const selectedInFam = base.some(p => fam.ids.includes(p.id));
    const isSameBrand = SAME_BRAND_FAMILIES.has(fam.id);
    const textNamesBrand = isSameBrand && fam.pattern.test(activeText);
    const recentNamesFam = wantsFamilyExpansion && (selectedInFam || fam.pattern.test(recentText));
    if (textNamesBrand || recentNamesFam) {
      matchedFamilies.push(fam);
    }
  }
  if (!matchedFamilies.length) return base;

  const availableSet = new Set();
  if (Array.isArray(rows) && rows.length) {
    for (const r of rows) {
      if (r && r.available === true && Number(r.price_piasters) > 0) {
        availableSet.add(r.product_id);
      }
    }
  }

  const byId = new Map(allProducts.map(p => [p.id, p]));
  const seen = new Set(base.map(p => p.id));
  const expanded = [...base];

  for (const fam of matchedFamilies) {
    for (const id of fam.ids) {
      if (seen.has(id)) continue;
      const prod = byId.get(id);
      if (!prod || prod.status !== 'available') continue;
      if (availableSet.size && !availableSet.has(id)) continue;
      expanded.push(prod);
      seen.add(id);
      if (expanded.length >= 6) break;
    }
    if (expanded.length >= 6) break;
  }

  return expanded;
}

/**
 * Distill deep historical chats (older than the verbatim window + human owner replies)
 * into a compact, token-efficient memory block for the AI system prompt.
 */
function buildOldChatMemoryDigest(customerContext = null, recentMessages = []) {
  if (!customerContext || typeof customerContext !== 'object') return null;
  const summary = customerContext.chat_history_summary;
  if (!summary || typeof summary !== 'object') return null;

  const totalMessages = Number(summary.total_messages || 0);
  const humanReplies = Array.isArray(summary.recent_human_replies) ? summary.recent_human_replies : [];
  const matches=Array.isArray(summary.archive_matches)?summary.archive_matches.slice(0,5).map(m=>({
    at:String(m.at||'').slice(0,10),body:String(m.body||'').slice(0,180)
  })).filter(m=>m.body&&!/https?:|@|[0-9٠-٩]{5}|password|otp|باسورد|كلمة (السر|المرور)/i.test(m.body)):[];
  const olderArchive = Array.isArray(summary.older_messages_archive) ? summary.older_messages_archive : [];

  if (totalMessages <= 1 && !humanReplies.length && !olderArchive.length) return null;

  // Detect products discussed across the ENTIRE archive + recent messages
  const allText = [
    ...matches.map(m=>m.body),
    ...olderArchive.map(m => String(m?.body || '')),
    ...humanReplies.map(m => String(m?.body || '')),
    ...(Array.isArray(recentMessages) ? recentMessages.map(m => String(m?.content || '')) : [])
  ].join(' \n ');

  const pastInterests = [];
  for (const fam of PRODUCT_FAMILIES) {
    if (fam.pattern.test(allText)) pastInterests.push(fam.label);
  }

  // Detect durable customer preferences from old messages
  const traits = [];
  if (/خارج مصر|بره مصر|برا مصر|بلد غير مصر|سعودي|امارات|كويت|قطر|ليبيا|outside egypt|abroad/i.test(allText)) {
    traits.push('العميل أشار سابقًا إنه خارج مصر أو بيسأل عن التوافق الدولي');
  }
  if (/علي ايميلي|ايميلي الشخصي|حسابي الشخصي|personal email|my email/i.test(allText)) {
    traits.push('يفضّل التفعيل على إيميله الشخصي');
  } else if (/حساب جاهز|ready account/i.test(allText)) {
    traits.push('سأل/فضّل حساب جاهز');
  }
  if (/انستاباي|انستا باي|instapay/i.test(allText)) traits.push('ذكر InstaPay كوسيلة دفع');
  if (/فودافون كاش|vodafone/i.test(allText)) traits.push('ذكر فودافون كاش كوسيلة دفع');
  if (/باينانس|usdt|binance/i.test(allText)) traits.push('ذكر Binance/USDT');

  // Compact chronological snippets of the older archive (prioritize customer messages & owner manual replies)
  const importantOlder = [];
  for (const m of olderArchive) {
    const body = String(m?.body || '').replace(/\s+/g, ' ').trim();
    if (!body || body.length < 3) continue;
    // Skip redundant long bot catalog dumps in old archive, keep customer messages & human owner replies + short bot replies
    if (m.speaker === 'bot' && body.length > 220) {
      importantOlder.push({
        at: String(m.at || '').slice(0, 10),
        who: 'bot',
        text: body.slice(0, 120) + '…'
      });
    } else {
      importantOlder.push({
        at: String(m.at || '').slice(0, 10),
        who: m.speaker === 'owner_human' ? 'owner_human' : m.speaker === 'customer' ? 'customer' : 'bot',
        text: body.slice(0, 180)
      });
    }
  }

  return {
    total_messages: totalMessages,
    matched_customer_history:matches,
    human_owner_replies_count: Number(summary.human_outbound_count || 0),
    first_contact_at: summary.first_contact_at || null,
    past_topics_and_products: pastInterests.slice(0, 8),
    remembered_preferences: traits.slice(0, 5),
    recent_owner_human_replies: humanReplies.slice(-6).map(r => ({
      at: String(r.at || '').slice(0, 16).replace('T', ' '),
      text: String(r.body || '').replace(/\s+/g, ' ').trim().slice(0, 220)
    })),
    older_chat_snippets: importantOlder.slice(-16)
  };
}

module.exports = {
  PRODUCT_FAMILIES,
  loadCommonProblems,
  loadStoreFaqs,
  matchKnowledge,
  expandProductFamilies,
  buildOldChatMemoryDigest,
  normalizeText,
  tokenize
};
