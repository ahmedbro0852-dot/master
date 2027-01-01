'use strict';

const store = require('./store-assistant.cjs');
const byId = new Map(store.products.map(p => [p.id, p]));
const tierLinks = content => [...new Set(content.match(/\/products\/[\w-]+\.html\?plan=\d+/g) || [])];
const alternatives = /قارن|الفرق|بديل|بدائل|باقات تان|باقات اخر|غيرها|اختيارات|compare|alternatives/;
const chat = /(?:^| )(?:و?ال)?(?:chat *gpt|gpt|تشات|شات(?: *جي *بي *تي| *جبيتي|جبت|جو)?|جي *بي *تي)(?= |$)/;
const variants = [
  ['go', /(?:^| )و?(?:ال)?(?:جو|غو|go|شاتجو)(?= |$)/],
  ['plus', /(?:^| )و?(?:ال)?(?:بلس|بلص|plus)(?= |$)/],
  ['business', /(?:^| )و?(?:ال)?(?:بزنس|بيزنس|business)(?= |$)/]
];

function words(raw) {
  return raw.replace(/(?<=\d)[,٬](?=\d{3})/g,'').replace(/ـ/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    .replace(/(^| )و?لل(?=بلس |بلس$|جو |جو$|جاهز |جاهز$|باقه )/g,'$1ال')
    .replace(/(^| )و?(?:ال)?(تلاته?|ثلاثه?|سته?|ست) (?:اشهر|شهور)(?= |$)/g,
      (_,prefix,num)=>prefix+(num.startsWith('س')?'6':'3')+' شهور')
    .replace(/(^| )و?(?:ال)?(\d+) *(?:اشهر|شهور)(?= |$)/g,'$1$2 شهور')
    .replace(/\b(?:cap *cut|kab *kat)\b/g,'capcut').replace(/\bb[e]?kam\b/g,'بكام')
    .split(/(?:قصدي|اقصد|بدل كده|خلينا في|بتكلم عن) +/).at(-1);
}

// WhatsApp already stored each inbound fragment before passing the merged turn.
function mergeTurn(history, text) {
  let end = text;
  for (let i = history.length - 1; i >= 0 && history[i].role === 'user'; i--) {
    const part = history[i].content;
    if (end === part) return [...history.slice(0,i), {role:'user', content:text}];
    if (!end.endsWith('\n' + part)) break;
    end = end.slice(0,-part.length-1).trimEnd();
  }
  return [...history, {role:'user', content:text}];
}

function identify(s, previous) {
  const affirmed = s.replace(/(?:^| )مش (?:عايز |عاوز )?(?:ال)?(?:جو|غو|go|بلس|بلص|plus|بزنس|بيزنس|business)(?= |$)/g,' ');
  const tiers = variants.filter(([,pattern])=>pattern.test(affirmed)).map(([id])=>byId.get('chatgpt-'+id));
  const brand = chat.test(s);
  const google = /(?:جيميني|جيميناي|جيمناي|جوجل|google|gemini)/.test(s);
  if (google && !brand && tiers.some(p=>p.id==='chatgpt-plus')) return [byId.get('google-ai-plus')];
  if (brand && tiers.length && !alternatives.test(s)) return tiers;

  // Match names only. Plan attributes like "حساب جاهز" are also catalog aliases.
  const query = s.replace(/(?:^| )([0-9]+|اربع|اربعه|خمس|خمسه|تلات|تلاته) *(?:حسابات|اشتراكات)(?= |$)/g," ").replace(/(?:^| )و?(?:ال)?(?:باقه|جاهز|جاهزه|خاص|مشترك|شخصي|فردي|سنوي|شهري|كامل|مستعد|تفعيل|رصيد|حساب|حسابي|حسابك|بريميوم|ايميل|ايميلي|ضمان|مده|اشتراك|سعر|شهر|شهور|جهازين|جهاز|كريدت|كريديت|عرض|تانيه|تاني|اولي|اول|تالت|تالته)(?= |$)/g,' ');
  const products = store.selectProducts([{role:'user',content:query}], '', null, {namesOnly:true});
  if (tiers.length && (brand || (!products.length && previous?.products.some(p=>p.id.startsWith('chatgpt-'))))) {
    return alternatives.test(s) && products.some(p=>!p.id.startsWith('chatgpt-')) ? products : tiers;
  }
  if (tiers.length && !products.length && !previous?.products.some(p=>p.id.startsWith('chatgpt-'))) {
    if (google || previous?.products.some(p=>/^(google-ai-plus|gemini-pro)$/.test(p.id)) && tiers[0].id==='chatgpt-plus') return [byId.get('google-ai-plus')];
    return null; // An unqualified tier isn't a product.
  }
  return products;
}

function constraints(s) {
  const personal = /(?:ايميلي|ميلي|بريدي|حسابي|الايميل الشخصي|الحساب الشخصي|علي ايميلك|علي حسابك|my (?:email|account))/.test(s);
  const ready = /(?:^| )و?(?:ال)?جاهز(?:ه)?(?= |$)|ready account/.test(s) && !/جاهز (?:للدفع|ادفع|اشتري|للطلب)|انا جاهز/.test(s);
  const account = /مش جاهز(?:ه)?(?:$| (?:ادفع|للدفع|اشتري|للطلب|دلوقتي))/.test(s) ? null
    : /مش (?:عايز |عاوز )?(?:ال)?(?:حساب )?(?:ال)?جاهز/.test(s) ? 'personal'
    : /مش (?:علي )?(?:حسابي|ايميلي)/.test(s) ? 'ready'
    : personal === ready ? null : personal ? 'personal' : 'ready';
  const credits = Number(s.match(/(?:^| )(?:ال)?(\d+) *(?:كريدت|كريديت|credits?)/)?.[1]);
  const price = Number(s.match(/(?:^| )(?:ب|ب ال|سعره|سعرها|اللي ب|اللي ب ال) *(\d{2,5})(?= |$)|(?:^| )(\d{2,5}) *(?:جنيه|ج|egp)(?= |$)/)?.slice(1).find(Boolean));
  const months = /(?:^| )(?:سنه|سنوي)(?= |$)/.test(s) ? 12 : /شهرين/.test(s) ? 2 :
    Number(s.match(/(?:^| )(\d+) *شهور/)?.[1]) || (/(?:^| )(?:شهر|شهري)(?= |$)/.test(s) && !/كام شهر|ضمان شهر/.test(s) ? 1 : 0);
  return {account, credits:credits||0, price:price||0, months};
}

function resolve(messages, normalize) {
  let topic = null;
  // Only keep choices from this customer's current post-reset window.
  const earlier = new Map();
  for (let i=0; i<messages.length; i++) {
    const m = messages[i];
    const owner = m.speaker === 'owner_human';
    const user = m.role === 'user';
    const memory = !user && m.content.startsWith('منتج سابق للمراجعة فقط ');
    const links = tierLinks(m.content).filter(url=>byId.has(url.split('/')[2].split('.')[0]));
    const s = words(normalize(m.content.replace(/https?:\/\/\S+|\/products\/\S+/g,'')));
    const linked = [...new Set(links.map(url=>byId.get(url.split('/')[2].split('.')[0])))];
    const named = memory ? [byId.get(m.content.split(' ').at(-1))].filter(Boolean) :
      user || owner || !links.length && !topic ? identify(s, topic) : [];
    if (user && named === null && !links.length) {
      topic = {ambiguous:true,products:[],urls:[],position:i};
      continue;
    }
    const products = linked.length ? linked : named;
    const same = products?.length && topic?.products.some(p=>products.includes(p));
    if (!user && !owner && !memory) {
      if (!products?.length || (!links.length && products.length!==1)) continue;
      // Do not let an unrelated bot recommendation rewrite a customer's explicit choice.
      if (topic?.explicit && !same && !topic.allowAlternatives) continue;
    }
    if (products?.length) {
      const keep = same && topic.products.length===1 && products.length===1;
      if (!keep && topic?.products.length===1 && topic.urls.length===1) earlier.set(topic.products[0].id,topic.urls[0]);
      const recall = !same && user && products.length===1 && !links.length &&
        /ارجع|نرجع|اخترت|اتفقنا|اللي قلنا|اللي كنا|فاكر/.test(s) && earlier.get(products[0].id);
      topic = {products, urls:links.length ? links : keep ? topic.urls : recall ? [recall] : [], position:i,
        start:same ? topic.start : i, recalled:!!recall,
        explicit:user || owner || !!(same && topic.explicit), filters:keep ? topic.filters : {},
        filterPosition:keep ? topic.filterPosition : undefined};
    }
    if (!topic || topic.ambiguous || !(user || owner)) continue;
    topic.allowAlternatives = alternatives.test(s);
    // A new selection supersedes the earlier numeric filter, including after a comparison.
    if (user && /(?:^| )(?:الارخص|الاصغر|الاكبر|الاغلي|التانيه|الثانيه|الاولي|التالته|الثالثه)(?: |$)|(?:اكتر|اكثر) من [0-9]/.test(s)) {
      topic.filters={};
      topic.filterPosition=undefined;
    }
    const c = constraints(s);
    // A short acceptance only changes the account type when the last offer explicitly asked.
    const last = messages[i-1];
    if (user && /^(?:ايوه|اه|تمام|ماشي|يا ?ريت|اوك)$/.test(s) && last?.role==='assistant'
        && /تحب تعرف سعر الحساب الجاهز/.test(last.content)) c.account = 'ready';
    if (!/(?:اكتر|اكثر|اعلي|اكبر) من [0-9]/.test(s) && !topic.allowAlternatives && (c.account || c.credits || c.months || c.price && !/ميزاني|معايا|اخري|خصم|غالي/.test(s))) {
      topic.filters = {account:c.account || topic.filters.account, months:c.months || topic.filters.months,
        credits:c.credits, price:c.price};
      topic.filterPosition = i;
    }
  }
  return topic;
}

function matches(plan, filters) {
  const account = [plan.account, plan.accountType].join(' ');
  if (filters.account === 'ready' && !/جاهز|ready/i.test(account)) return false;
  if (filters.account === 'personal' && !/حساب العميل|حسابك|بريدك|[إا]يميلك|your account/i.test(account)) return false;
  if (filters.credits && !String(plan.credits || '').replace(/[,٬]/g,'').match(/\d+/g)?.includes(String(filters.credits))) return false;
  if (filters.months && ![filters.months+' شهر',filters.months+' شهور',filters.months===12?'سنة':null].includes(plan.duration)) return false;
  return true;
}

module.exports = { constraints, words, identify, mergeTurn, resolve, matches, tierLinks, alternatives };
