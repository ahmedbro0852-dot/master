'use strict';

/**
 * Sales policy for the MASTER STORE WhatsApp employee.
 *
 * Everything here is deterministic and unit-tested. The AI may *phrase* offers, but the
 * decision about whether a discount exists, how large it is, and whether a reply violates
 * the policy is made by this module — never by the model.
 */

const HARD_MAX_DISCOUNT_PCT = 10;
const OFFER_TTL_HOURS = 24;
const CHAIN_WINDOW_HOURS = 24;
const NO_REPEAT_DAYS = 7;
const MAX_ROUNDS_IN_CHAIN = 4;
const ROUND_CAPS = [3, 5, 7, 10];

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

const SIGNAL_PATTERNS = {
  discountRequest: /(?:خصم|تخفيض|تخفيظ|فصال|فاصل|كوبون|كود خصم|اقل سعر|احسن سعر|اخر سعر|آخر سعر|عرض خاص|discount|best price|cheaper|coupon|last price)/,
  priceObjection: /(?:غالي|غاليه|كتير عليا|كتير قوي|مش قادر|ميزانيتي|مش معايا|اغلي|الارخص|ارخص|اقل من كده|ينفع اقل|مبلغ كبير|expensive|too much|budget)/,
  competitor: /(?:عند (?:حد|فلان|مكان|موقع|محل|تاجر)|في مكان تاني|الموقع التاني|منافس|لقيته (?:ب|عند)|لقيت(?:ه|ها)? (?:اقل|ارخص)|ارخص عند|اقل عند|مقارنه|بيبيعوه|بيبيعوها|competitor|elsewhere|found it for|cheaper at)/,
  buyingIntent: /(?:هاخد|هاخدها|هاخده|هشتري|هشتريها|عايز اشتري|عاوز اشتري|عايز اطلب|عاوز اطلب|اطلب|احجز|اجهز|جاهز|خلاص|تمام كده|ماشي|هحول|هدفع|ازاي ادفع|طرق الدفع|فودافون كاش|انستا باي|instapay|رابط الدفع|ابعتلي الرابط|اتمم|تمام اطلب)/,
  hesitation: /(?:هفكر|لسه بفكر|بعدين|مش متاكد|مش عارف|محتار|هستني|مرة تانيه|وقت تاني|استني شويه)/,
  featureQuestion: /(?:ميزات|مميزات|الفرق|الفروقات|ايه الجديد|بيعمل ايه|بيقدم|features|compare|vs\b|افضل من|احسن من|مقارنه)/,
  warrantyQuestion: /(?:ضمان|استرجاع|استبدال|warranty|refund|ريفند)/,
  problemReport: /(?:مش شغال|لا يعمل|وقف|مشكله|مشكلة|بايظ|خربان|اتفصل|مفيش وصول|الحساب (?:وقع|اتقفل|اتحظر)|عطل)/,
  complaint: /(?:نصب|نصاب|حرامي|محتال|سيء|زباله|مش محترم|هبلغ|هقدم شكوي|شكوي|اسوا|ندمان|فلوسي|ارجع فلوسي)/,
  paymentIssue: /(?:حولت|حولتلكم|دفعت|تم الدفع|الدفع تم|سكرين|ايصال|لسه مجاليش|مجاش|مفعلش|ما اتفعلش|لسه مفعلتش|اتخصم|فين الاشتراك|فين اشتراكي|فين الحساب|فين التفعيل|ابعتلي الاشتراك|بعت الايصال|بعت الصوره|صورة مرفقة|صوره مرفقه)/,
  specialRequest: /(?:طلب خاص|باقه مخصصه|باقة مخصصة|مخصوص|بالجمله|بالجملة|جمله|شركه|شركة|فريق|اكتر من \d+ (?:حساب|اشتراك)|عدد كبير|كميه كبيره|مش موجود عندكم|عايز حاجه تانيه|ممكن توفرولي|توفروا|تجيبولي|عايز تفعيل على حسابي|فاتوره رسميه|فاتورة رسمية|اشتراك سنوي لعدد)/,
  offTopic: /(?:سياسه|كوره|ماتش|اخبار|طقس|فتوي|دين|زواج|حب|اكتب لي كود|اكتبلي كود|حل (?:لي )?واجب|حل الواجب|ترجملي|ترجم لي|نكته|تحليل شخصي|برج|استشاره (?:طبيه|قانونيه)|قصيده|مقال عن|ايه رايك في الحكومه|رياضه)/
};

function detectSignals(text) {
  const s = normalizeText(text);
  const out = {};
  for (const [key, re] of Object.entries(SIGNAL_PATTERNS)) out[key] = re.test(s);
  // A concrete competitor price ("لقيته بـ 150 جنيه") is a strong competitor signal.
  out.competitorPrice = /(?:لقيت|لقيته|لقيتها|بيبيعوه|بيبيعوها|عند \S+)[^\d]{0,24}\d{2,5}/.test(s);
  out.greetingOnly = /^(?:السلام عليكم|سلام عليكم|هاي|هلا|اهلا|مرحبا|صباح الخير|مساء الخير|hi|hello|ازيك|ازاي حضرتك|عامل ايه)[\s!.؟?]*$/.test(s);
  out.shortAck = s.length <= 12 && /^(?:تمام|ماشي|اوك|ok|okay|شكرا|شكرا ليك|تسلم|👍|🙏)/.test(s);
  return out;
}

function hasStoreVocabulary(text) {
  const s = normalizeText(text);
  return /(?:اشتراك|باقه|باقة|سعر|بكام|ثمن|تفعيل|ضمان|دفع|طلب|حساب|تجديد|شات ?جي ?بي ?تي|chatgpt|canva|كانفا|capcut|كاب ?كات|elevenlabs|cursor|windows|ويندوز|adobe|نتفلكس|netflix|spotify|youtube|vpn|office|اوفيس|gemini|جيميني|claude|كلود|midjourney|figma|notion|vercel|بروفيشنال|بريميوم|premium|pro\b|plus\b|كود (?:خصم|تفعيل|اشتراك)|منتج|متجر|master)/.test(s);
}

/**
 * Classify what should be escalated to the owner.
 * Returns an array of { kind, severity, summary } ordered by importance.
 */
function classifyOwnerAlerts({ text, signals = null, intent = '', customerContext = null, modelMeta = null, discountDecision = null, noMatchingPlan = false }) {
  const s = signals || detectSignals(text);
  const alerts = [];
  const short = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  const add = (kind, severity, summary) => {
    if (!alerts.some(a => a.kind === kind)) alerts.push({ kind, severity, summary });
  };

  if (s.paymentIssue) add('payment', 'high', `العميل بيتكلم عن تحويل/دفع/تفعيل متأخر: "${short}"`);
  if (s.complaint) add('complaint', 'high', `شكوى أو عدم رضا: "${short}"`);
  else if (s.problemReport) add('complaint', 'high', `بلاغ مشكلة في اشتراك/حساب: "${short}"`);
  if (intent === 'handoff') add('handoff', 'high', `العميل طلب التحدث مع موظف/الإدارة: "${short}"`);

  if (discountDecision?.allowed && discountDecision.pct > 0 && !discountDecision.reuse) {
    add('discount_granted', 'high', `الموظف الآلي عرض خصم ${discountDecision.pct}% على ${discountDecision.planLabel} (من ${discountDecision.basePrice} إلى ${discountDecision.offeredPrice} جنيه) لمدة ${OFFER_TTL_HOURS} ساعة. السبب: ${discountDecision.reasons.join('، ')}`);
  } else if (s.discountRequest || s.priceObjection || s.competitorPrice) {
    const why = discountDecision && !discountDecision.allowed ? ` (اتحجب: ${discountDecision.denyReason})` : '';
    add('discount_request', s.competitorPrice ? 'medium' : 'low', `العميل بيفاصل/بيسأل عن خصم${why}: "${short}"`);
  }

  if (s.competitor || s.competitorPrice) add('competitor_mention', 'medium', `العميل بيقارن بمنافس: "${short}"`);
  if (s.specialRequest || noMatchingPlan) add('special_request', 'medium', `طلب خاص أو مش لاقي باقة مناسبة: "${short}"`);

  const meta = modelMeta && typeof modelMeta === 'object' ? modelMeta : null;
  if (meta?.kind === 'off_topic' || (s.offTopic && !hasStoreVocabulary(text))) {
    add('off_topic', 'low', `العميل بيتكلم في موضوع خارج المتجر: "${short}"`);
  }
  if (meta?.kind === 'special_request') add('special_request', 'medium', meta.summary ? String(meta.summary).slice(0, 220) : `طلب خاص: "${short}"`);
  if (meta?.kind === 'complaint') add('complaint', 'high', meta.summary ? String(meta.summary).slice(0, 220) : `شكوى: "${short}"`);
  if (meta?.kind === 'discount_request') add('discount_request', 'low', meta.summary ? String(meta.summary).slice(0, 220) : `طلب خصم: "${short}"`);

  const buying = s.buyingIntent && !s.greetingOnly;
  const owes = Number(customerContext?.total_owed_egp || 0) > 0;
  if (buying && !alerts.some(a => a.kind === 'discount_granted')) {
    add('hot_lead', owes ? 'high' : 'medium', `عميل جاهز للشراء: "${short}"${owes ? ' (عليه مبلغ معلق)' : ''}`);
  }

  const order = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

const ALERT_META = {
  payment: { emoji: '💳', label: 'مدفوعات / تفعيل' },
  complaint: { emoji: '🚨', label: 'شكوى أو مشكلة' },
  handoff: { emoji: '🙋', label: 'طلب موظف' },
  discount_granted: { emoji: '🏷️', label: 'خصم اتعرض على عميل' },
  discount_request: { emoji: '💸', label: 'عميل بيطلب خصم' },
  competitor_mention: { emoji: '🕵️', label: 'مقارنة بمنافس' },
  special_request: { emoji: '🧩', label: 'طلب خاص' },
  off_topic: { emoji: '🗨️', label: 'كلام خارج المتجر' },
  hot_lead: { emoji: '🔥', label: 'عميل جاهز يشتري' }
};

function formatOwnerAlertMessage({ alerts = [], phone = '', displayName = '', customerMessage = '', botReply = '', adminUrl = 'https://master-pi-six.vercel.app/whatsapp-admin.html' }) {
  if (!alerts.length) return '';
  const head = alerts.map(a => `${ALERT_META[a.kind]?.emoji || '🔔'} ${ALERT_META[a.kind]?.label || a.kind}`).join(' + ');
  const lines = [
    `🔔 *تنبيه من موظف MASTER STORE الآلي*`,
    `*${head}*`,
    '',
    `👤 العميل: ${displayName ? `${displayName} ` : ''}(+${phone})`,
    `💬 قال: "${String(customerMessage || '').replace(/\s+/g, ' ').slice(0, 240)}"`
  ];
  for (const a of alerts.slice(0, 3)) lines.push(`• ${a.summary}`);
  if (botReply) lines.push('', `🤖 رديت بـ: "${String(botReply).replace(/\s+/g, ' ').slice(0, 200)}"`);
  lines.push('', `لو عايز تتدخل كلّمه مباشرة: https://wa.me/${phone}`, `لوحة التحكم: ${adminUrl}`);
  return lines.join('\n').slice(0, 3500);
}

// ---------------------------------------------------------------------------
// Discount engine
// ---------------------------------------------------------------------------

function clampPct(value, max = HARD_MAX_DISCOUNT_PCT) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), Math.min(HARD_MAX_DISCOUNT_PCT, Math.max(0, Math.floor(Number(max) || 0))));
}

function priceAfter(base, pct) {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return 0;
  return Math.max(1, Math.floor(b * (100 - clampPct(pct)) / 100));
}

function floorPriceFor(base) {
  return priceAfter(base, HARD_MAX_DISCOUNT_PCT);
}

function activeOffers(history, now) {
  const list = Array.isArray(history?.offers) ? history.offers : Array.isArray(history) ? history : [];
  return list
    .map(o => ({ ...o, created: new Date(o.created_at || o.createdAt || 0).getTime(), expires: new Date(o.expires_at || o.expiresAt || 0).getTime() }))
    .filter(o => Number.isFinite(o.created) && o.created > 0)
    .sort((a, b) => b.created - a.created)
    .map(o => ({ ...o, active: o.expires > now && (o.status || 'offered') === 'offered' }));
}

/**
 * Decide whether a discount is allowed and how much. Hard cap 10%, escalating per round,
 * score-gated and never unprompted for customers without a real closing opportunity.
 */
function evaluateDiscount({ text = '', signals = null, customerContext = null, discountHistory = null, leadPlan = null, pricesVerified = false, settings = {}, now = Date.now(), selectedCount = 1 }) {
  const s = signals || detectSignals(text);
  const maxPct = settings.discount_enabled === false ? 0 : clampPct(settings.discount_max_pct ?? HARD_MAX_DISCOUNT_PCT);
  const base = {
    allowed: false,
    pct: 0,
    round: 0,
    score: 0,
    reasons: [],
    denyReason: '',
    maxPct,
    planLabel: leadPlan ? `${leadPlan.product || ''} ${leadPlan.name || ''}`.trim() : '',
    basePrice: leadPlan ? Number(leadPlan.priceEGP || 0) : 0,
    offeredPrice: 0,
    floorPrice: leadPlan ? floorPriceFor(leadPlan.priceEGP) : 0,
    expiresAt: null,
    reuse: false
  };
  const deny = reason => ({ ...base, denyReason: reason });

  if (!maxPct) return deny('discounts_disabled');
  if (!leadPlan || !pricesVerified || !Number(leadPlan.priceEGP) || leadPlan.available === false) return deny('no_verified_available_plan');

  const triggered = s.discountRequest || s.priceObjection || s.competitorPrice || s.competitor || s.hesitation;
  if (!triggered) return deny('no_discount_trigger');

  const ctx = customerContext || {};
  const completedOrders = Number(ctx.completed_orders || ctx.completedOrders || 0)
    + (Array.isArray(ctx.subscriptions) ? ctx.subscriptions.filter(x => x && (x.payment_status === 'paid' || x.paid)).length : 0);
  const hasPending = Number(ctx.total_owed_egp || 0) > 0 || (Array.isArray(ctx.pending_orders) && ctx.pending_orders.length > 0);

  // Hesitation alone is only worth a discount when there is a real closing opportunity.
  if (!s.discountRequest && !s.priceObjection && !s.competitorPrice && !s.competitor && s.hesitation && !(hasPending || completedOrders > 0)) {
    return deny('hesitation_without_opportunity');
  }

  const offers = activeOffers(discountHistory, now);
  const chainStart = now - CHAIN_WINDOW_HOURS * 3600 * 1000;
  const chain = offers.filter(o => o.created >= chainStart);
  const lastOffer = offers[0] || null;

  // One negotiation chain per period: after the chain window ends, no new chain for NO_REPEAT_DAYS.
  if (!chain.length && lastOffer && now - lastOffer.created < NO_REPEAT_DAYS * 24 * 3600 * 1000) {
    return deny('recent_offer_cooldown');
  }

  // Re-use the live offer for the same plan instead of re-negotiating it.
  const sameActive = chain.find(o => o.active && o.product_id === leadPlan.productId && Number(o.plan_index) === Number(leadPlan.planIndex));
  const reasons = [];
  let score = 0;
  if (s.buyingIntent) { score += 2; reasons.push('نية شراء واضحة'); }
  if (s.priceObjection) { score += 1; reasons.push('اعتراض على السعر'); }
  if (s.competitorPrice) { score += 2; reasons.push('بيذكر سعر عند منافس'); }
  else if (s.competitor) { score += 1; reasons.push('بيقارن بمنافس'); }
  if (completedOrders > 0) { score += 2; reasons.push('عميل سابق'); }
  if (hasPending) { score += 1; reasons.push('عنده طلب معلق ممكن نقفله'); }
  if (selectedCount >= 2) { score += 1; reasons.push('مهتم بأكتر من اشتراك'); }
  if (s.hesitation) { score += 1; reasons.push('متردد وقريب من القرار'); }
  if (s.discountRequest) { score += 1; reasons.push('طلب الخصم صراحة'); }

  if (sameActive) {
    const pct = clampPct(sameActive.pct, maxPct);
    if (pct > 0) {
      return {
        ...base,
        allowed: true,
        reuse: true,
        pct,
        round: chain.length,
        score,
        reasons: ['العرض الحالي لسه ساري'],
        offeredPrice: priceAfter(leadPlan.priceEGP, pct),
        expiresAt: new Date(sameActive.expires).toISOString()
      };
    }
  }

  if (chain.length >= MAX_ROUNDS_IN_CHAIN) return deny('max_rounds_reached');
  if (score < 3) return { ...deny('insufficient_buying_signals'), score, reasons };

  const tier = score >= 9 ? 10 : score >= 7 ? 7 : score >= 5 ? 5 : 3;
  const roundCap = ROUND_CAPS[Math.min(chain.length, ROUND_CAPS.length - 1)];
  let pct = Math.min(tier, roundCap, maxPct);
  // Cheap plans keep a smaller ceiling so margins survive.
  if (Number(leadPlan.priceEGP) < 100) pct = Math.min(pct, 5);
  // Never go below what we already offered in this chain (but still never above caps).
  const prevMax = chain.reduce((m, o) => Math.max(m, clampPct(o.pct, maxPct)), 0);
  if (chain.length && pct <= prevMax) {
    // Negotiation only continues if the customer pushes again; otherwise keep the previous number.
    pct = Math.min(prevMax, maxPct);
  }
  pct = clampPct(pct, maxPct);
  if (pct < 1) return { ...deny('computed_zero'), score, reasons };

  const offeredPrice = Math.max(priceAfter(leadPlan.priceEGP, pct), floorPriceFor(leadPlan.priceEGP));
  return {
    ...base,
    allowed: true,
    pct,
    round: chain.length + 1,
    score,
    reasons,
    offeredPrice,
    expiresAt: new Date(now + OFFER_TTL_HOURS * 3600 * 1000).toISOString()
  };
}

function buildDiscountPolicyBlock(decision, leadPlan = null) {
  const lines = ['\nDISCOUNT POLICY (decided by server code — you cannot change it):'];
  if (decision?.allowed) {
    lines.push(
      `- AUTHORIZED special offer for this customer ONLY for "${decision.planLabel}": ${decision.pct}% off → *${decision.offeredPrice} جنيه* بدل ${decision.basePrice} جنيه، صالح ${OFFER_TTL_HOURS} ساعة.`,
      '- قدّم العرض كأنه قرار خاص منك بعد ما "راجعت مع الإدارة" وبشرط إتمام الطلب خلال المدة؛ اربطه بسبب منطقي (عميل سابق / اهتمام جدي / طلب معلق) بدون ما تقول إنه درجة تفاوض.',
      '- لا تذكر أبدًا إن في خصم أكبر ممكن أو إن في حد أقصى. لا تضف أي خصم آخر ولا سعر أقل من المذكور. لا تجمعه مع خصم الكمية.',
      '- لتأكيد الخصم: اطلب منه يكمّل الطلب من رابط الباقة وبعدها ابعت رسالة هنا وفريق المراجعة يؤكد السعر الخاص وقت الدفع. لا تؤكد استلام أي دفع.'
    );
  } else {
    lines.push(
      '- NO discount is authorized now. لا تعرض أو تلمّح لأي خصم أو سعر أقل ولا تتفاوض على السعر.',
      '- لو العميل طلب خصم أو قال غالي: ركّز على القيمة (الضمان، سرعة التفعيل، الدعم، الأسعار الحقيقية المحدثة)، واذكر خصم الكمية الأوتوماتيكي في السلة لو بيشتري أكتر من اشتراك، وإنك تقدر تدوّر معاه على باقة أنسب لميزانيته.',
      '- ممكن تقول بلطف إن السعر ده أقل سعر مناسب للجودة والضمان، وإنك لو لقيت عرض مناسب هتبلغه.'
    );
    if (decision?.denyReason && decision.denyReason !== 'no_discount_trigger') {
      lines.push(`- (سبب داخلي: ${decision.denyReason} — لا تذكره للعميل.)`);
    }
  }
  lines.push('- قاعدة صارمة: أي نسبة خصم تذكرها لازم تكون هي المعتمدة فقط. أقصى حد مطلق للمتجر 10% ولا يُذكر للعميل.');
  return lines.join('\n');
}

const PERCENT_RE = /(\d{1,3}(?:[.,]\d+)?)\s*(?:%|٪|في المية|في المائة|بالمية|بالمائة)/g;
const EGP_RE = /(\d{2,5}(?:[.,]\d+)?)\s*(?:جنيه|جنية|ج\.?م|ج\b|egp|le\b|l\.e)/gi;

function toWesternDigits(text) {
  return String(text || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/**
 * Inspect a model/final reply for discount claims that exceed what the server authorised.
 */
function auditDiscountClaims(replyText, decision, leadPlan = null, customerText = '', quantityPcts = []) {
  const reply = toWesternDigits(replyText);
  const customer = toWesternDigits(customerText);
  const allowedPct = decision?.allowed ? clampPct(decision.pct, decision.maxPct) : 0;
  const qty = new Set((Array.isArray(quantityPcts) ? quantityPcts : []).map(Number).filter(n => Number.isFinite(n) && n > 0));
  const violations = [];

  let m;
  PERCENT_RE.lastIndex = 0;
  while ((m = PERCENT_RE.exec(reply))) {
    const pct = Number(String(m[1]).replace(',', '.'));
    const around = reply.slice(Math.max(0, m.index - 28), m.index + m[0].length + 20);
    if (!/(?:خصم|تخفيض|وفر|توفير|off|discount|saving)/i.test(around)) continue;
    // Quoted automatic cart (quantity) discounts are real store rules, not bot discretion.
    if (qty.has(pct) && /(?:اشتراكين|اشتراكات|تلات|السله|السلة|الكميه|الكمية|تلقائي|اوتوماتيك|\b[2-5]\b)/.test(around)) continue;
    if (pct > allowedPct) violations.push({ type: pct > HARD_MAX_DISCOUNT_PCT ? 'over_hard_cap' : 'percent', value: pct });
  }

  if (leadPlan && Number(leadPlan.priceEGP) > 0) {
    const listPrice = Number(leadPlan.priceEGP);
    const allowedFloor = decision?.allowed ? Math.max(decision.offeredPrice || 0, floorPriceFor(listPrice)) : listPrice;
    EGP_RE.lastIndex = 0;
    while ((m = EGP_RE.exec(reply))) {
      const v = Number(String(m[1]).replace(',', '.'));
      if (!Number.isFinite(v)) continue;
      // Only prices in this plan's plausible band count; echoing a number the customer wrote is allowed.
      if (v >= listPrice * 0.5 && v < allowedFloor && !customer.includes(String(m[1]))) {
        violations.push({ type: 'price_below_floor', value: v });
      }
    }
  }
  return { ok: violations.length === 0, violations };
}

function buildOfferLine(decision, customerName = '') {
  const first = String(customerName || '').trim().split(/\s+/)[0];
  const who = first ? ` يا ${first}` : ' يا فندم';
  return [
    `🎁 عشان تكمل معانا${who}، قدرت أخليلك عرض خاص على *${decision.planLabel}*:`,
    `*${decision.offeredPrice} جنيه* بدل ${decision.basePrice} جنيه (خصم ${decision.pct}%) ✅`,
    `العرض ساري لمدة ${OFFER_TTL_HOURS} ساعة، وبعد ما تكمل طلبك فريق المراجعة بيأكدلك السعر الخاص وقت الدفع.`
  ].join('\n');
}

function buildFixedPriceLine(plan) {
  if (!plan || !plan.priceEGP) return '';
  return `السعر الحالي *${plan.priceEGP} جنيه* بضمان وتفعيل سريع، وده أقل سعر مناسب للجودة اللي بنقدمها 🙏 ولو بتشتري أكتر من اشتراك في السلة الخصم بيتطبق تلقائي.`;
}

/**
 * The model may append `#META:{...}` as its last line. Parse and strip it.
 */
function extractModelMeta(rawText) {
  const raw = String(rawText || '');
  const idx = raw.lastIndexOf('#META:');
  if (idx === -1) return { text: raw.trim(), meta: null };
  const tail = raw.slice(idx + 6).trim();
  let meta = null;
  const jsonStr = tail.match(/\{[\s\S]*\}/);
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr[0]);
      if (parsed && typeof parsed === 'object') {
        const kind = String(parsed.kind || '').toLowerCase();
        meta = {
          kind: ['off_topic', 'special_request', 'complaint', 'discount_request', 'none'].includes(kind) ? kind : 'none',
          summary: String(parsed.summary || '').slice(0, 240)
        };
      }
    } catch {
      meta = null;
    }
  }
  return { text: raw.slice(0, idx).trim(), meta };
}

module.exports = {
  HARD_MAX_DISCOUNT_PCT,
  OFFER_TTL_HOURS,
  normalizeText,
  detectSignals,
  hasStoreVocabulary,
  classifyOwnerAlerts,
  formatOwnerAlertMessage,
  clampPct,
  priceAfter,
  floorPriceFor,
  evaluateDiscount,
  buildDiscountPolicyBlock,
  auditDiscountClaims,
  buildOfferLine,
  buildFixedPriceLine,
  extractModelMeta,
  ALERT_META
};
