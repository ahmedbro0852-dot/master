'use strict';
// Resolve historical requests locally. The extra transcript is neither added to the
// model prompt nor replayed into the checkout/negotiation engine.
const store = require('./store-assistant.cjs');
const context = require('./whatsapp-context.cjs');
const coach = require('./whatsapp-coach.cjs');
const products = new Map(store.products.map(p=>[p.id,p]));
const historical = /فاكر|فكرني|متذكر|كنت محتاج ايه|كنا مختارين|كنا (?:فين|بنتكلم|وقفنا|متفقين)|وقفنا فين|اتفقنا|متفقين|زي (?:اخر|كل) مره|اخر مره|قبل كده|نفس (?:اللي|الباقه|الاشتراك|الخدمه|الطلب)|كنت (?:عايز|طالب|معايا|قايل|قولت|مختار|هاخد|هشتري|بفضل|اخترت|بستخدم)|اللي (?:اخترت|طلبت|قلنا|قولنا|كنا)|كان بكام|السعر القديم|سعرنا كان/;
const oldPrice = /سعرنا كان|السعر القديم|كان بكام|سعره كان|سعرها كان|(?:متفقين|اتفقنا) (?:علي كام|علي سعر|بكام|بكم)|(?:قولتلي|قلتلي|قايللي|عرضت|كان السعر).*?(?:كام|بكم|السعر)|(?:بكام|بكم).*?(?:قبل كده|زمان|اخر مره)/;
const budgetAsk = /ميزانيتي|كنت قايلك (?:معايا|اخري) كام|كان معايا كام/;
const avoid = /خصم|كوبون|كود|حولت|استرجاع|استرداد|مشكله|مش شغال|طلب رقم|رقم الطلب|التتبع|مش فاهمني|بدل|غيرت رايي|مش عايز|هفكر|مش دلوقتي|مش مهتم|اشتك|كلمه السر|باسورد|رمز التحقق/;
const unsafe = /@|https?:|www\.|WAMS-|\d{6}|(?:\d[ .+-]*){8}|password|passcode|secret|token|otp|cvv|\bpin\b|باس[و]?رد|كلمه (?:السر|المرور)|كود|رمز|تحويل|ايصال|دولار|ريال|\$|يورو|usd|eur|\bapi key\b/i;
const previousChoice = /اخترت|طلبت|متفقين|اتفقنا|هشتري|هاخد|مختار|كنت طالب|اللي عايزه|الباقه بتاعتي/;

const cancel = /(?:^| )(?:الغيت|الغي|بلاش|مش عايز|مش هاخد|شيل|مش هشتري|مش محتاج|صرفت نظر|انسي موضوع)(?: |$)/;
const isBudget = /(?:^| )(?:ميزانيتي|معايا|اخري|حدي|في حدود) *(\d{2,5})(?!\d)(?: *(?:جنيه|ج|egp))?(?= |$)/;
const number = /(?:^| )(?:ب|السعر|سعره|سعرها|علي) *(\d{2,5})(?= |$)|(?:^| )(\d{2,5}) *(?:جنيه|ج|egp)(?= |$)/g;

function wants(s){
  if(/^(?:انا )?كنت عايز/.test(s) && !/ايه|انهي|قبل كده|زمان|فاكر/.test(s))return false;
  if(avoid.test(s)||context.alternatives.test(s)||context.tierLinks(s).length)return false;
  if(!historical.test(s)&&!oldPrice.test(s)&&!budgetAsk.test(s))return false;
  // A fresh order, new specification or new quote must go through normal sales checks.
  return !/(?:^| )(?:دلوقتي عايز|المره دي|عايز اغير|هبعت|هدفع|هشتري دلوقتي|جديده)(?: |$)/.test(s)
    && !/\d/.test(s.replace(/(?:veo|gpt) *\d/gi,''));
}

function signals(s,human) {
  const attrs=context.constraints(s);
  const devices=/جهازين/.test(s)?2:Number(s.match(/(?:^| )(\d) *(?:جهاز|اجهزه)/)?.[1])||0;
  const amount=s.match(isBudget);
  const budget=!human && amount && !/^ *(?:كريدي?ت|جهاز|شهور|دقيقه|نقطه|رصيد)/.test(s.slice(amount.index+amount[0].length))?Number(amount[1]):0;
  const amounts=Array.from(s.matchAll(number),m=>Number(m[1]||m[2]));
  const quote=human && amounts.length===1 && !/ميزاني|خصم|بدل|فرق|استرجاع|متبقي|مديون|دفعت|تحول|معاك|لو |تقريبا|من .* الي|دولار|ريال|مش ب|مش السعر|واحد ب.* والتاني/.test(s)
    && /جنيه|(?:^| )\d+ج(?: |$)|(?:^| )ب\d{2,5}(?: |$)|السعر|سعره|سعرها|egp/.test(s)?amounts[0]:0;
  const use=!human && /بستخدم|هستخدم|شغلي|بشتغل|محتاج|عايز/.test(s)?
    ['مونتاج','تصميم','برمجه','مذاكره','دبلجه','كتابه','ترجمه'].find(k=>s.includes(k)):null;
  const filters={account:attrs.account,credits:attrs.credits,months:attrs.months,devices};
  const priceHint=!human && !budget && !/خصم|متفقين|اتفقنا|عرض|ميزاني|معايا|هتعمل|لو |غالي|ارخص|اقل من|تقدر|عندي|اقصي|علي كام/.test(s)
    && /(?:اللي|الباقه|كاب كات|اشتراك|هاخد|اختار|اخترت|عايز).+ب *\d/.test(s) ? attrs.price : 0;
  return {budget,quote,use,priceHint,filters:Object.fromEntries(Object.entries(filters).filter(([,v])=>v))};
}

// An isolated amount never selects a tier. Associate short answers only with a
// nearby, unambiguous product. Drop prior evidence on rejection or a topic reset.
function collect(events,normalize) {
  const cards=new Map();
  let anchor=null, lastAt=0, lastIndex=-10;
  for(let i=0;i<events.length;i++){
    const m=events[i];
    if(!m)continue;
    const ts=Date.parse(m.at)||0;
    if((ts && lastAt && ts-lastAt>6*3600000)||i-lastIndex>5)anchor=null;
    if(m.speaker==='bot'){
      const urls=context.tierLinks(String(m.content||''));
      const id=m.product || (urls.length===1 && urls[0].split('/')[2].split('.')[0]);
      if(urls.length>1 || !id && !m.content)anchor=null;
      if(products.has(id)){anchor=id;lastAt=ts;lastIndex=i;}
      continue;
    }
    if(!['customer','owner_human'].includes(m.speaker))continue;
    const human=m.speaker==='owner_human';
    const raw=String(m.content||'').trim();
    if(!human && coach.reset.test(raw)){cards.clear();anchor=null;continue;}
    if(!raw||raw.length>240||unsafe.test(normalize(raw))){anchor=null;continue;}
    const s=context.words(normalize(raw));
    const match=context.identify(s,anchor?{products:[products.get(anchor)]}:null);
    if(!match || match.length>1||/\bvs\b|الفرق بين|قارن|ولا |باقات|الاول والتاني/.test(s)){anchor=null;continue;}
    if(match.length===1){
      anchor=match[0].id;
      lastAt=ts;
      lastIndex=i;
    }
    if(!anchor || (historical.test(s) && !/^اتفقنا$/.test(s) && !/^كنت عايز .+/.test(s)) || /[؟?]|بكام|بكم|ينفع|ممكن اعرف|^هل |^لو |ماذا|متوفر ولا|عندك/.test(raw.replace(/[أإآ]/g,'ا')))continue;
    const id=anchor;
    if(!human && cancel.test(s) && !/مش (?:عايز )?(?:ال)?(?:حساب )?جاهز|مش علي (?:ايميلي|حسابي)/.test(s)){
      cards.set(id,{id,cancelled:true,at:ts,index:i});
      anchor=null;
      continue;
    }
    const {budget,quote,use,priceHint,filters}=signals(s,human);
    const previous=cards.get(id);
    const accept=!human && /^(?:تمام |ماشي )?(?:موافق|اتفقنا|خلاص هاخدها|هاخدها|تمام كده|توكلنا علي الله)$/.test(s);

    if(!budget&&!quote&&!use&&!priceHint&&!Object.keys(filters).length&&!(accept&&previous?.quote))continue;
    const card=previous&&!previous.cancelled?previous:{id,filters:{}};
    if(priceHint && priceHint!==card.priceHint || Object.entries(filters).some(([k,v])=>card.filters[k] && card.filters[k]!==v)){
      card.quote=null;
      card.priceHint=null;
      card.accepted=false;
      if(filters.credits || filters.devices){delete card.filters.credits;delete card.filters.devices;}
    }
    Object.assign(card.filters,filters);
    if(priceHint)card.priceHint=priceHint;
    if(budget)card.budget=budget;
    if(use)card.use=use;
    if(quote){card.quote=quote;card.quoteAt=ts;card.quoteIndex=i;card.accepted=false;}

    if(accept && card.quote && i===card.quoteIndex+1 && card.quoteAt && ts && ts>=card.quoteAt && ts-card.quoteAt<6*3600000)card.accepted=true;
    card.index=i;
    card.at=ts;
    cards.set(id,card);
  }
  return [...cards.values()].sort((a,b)=>b.index-a.index);
}

function answer({s,events,normalize,rows,origin,journey,restored,current}){
  const cards=collect(events,normalize);
  const named=context.identify(context.words(s),cards.length?{products:[products.get(cards[0].id)]}:null);
  if(!named||named.length>1)return null;
  if(!named.length && (current?.products.length>1||current?.urls.length>1))return null;
  const id=named[0]?.id || current?.products[0]?.id;
  const card=id?cards.find(x=>x.id===id):cards[0];
  const say=(text,intent='conversation',lead=null)=>({text,intent,leadProductId:lead,hasCheckoutLink:text.includes('/products/')});
  const clarify=text=>say(text,'clarify_plan');
  const previous=Array.isArray(journey)?journey.find(x=>x?.product && (!id||x.product===id)):null;
  if(!card){
    if(oldPrice.test(s))return clarify('مش لاقي سعر سابق مؤكّد من الموظف. ممكن تفتكرني باسم الباقة عشان أراجع سعرها الحالي؟');
    if(!restored && !previous && !id && !events.some(m=>m?.speaker==='bot' && context.tierLinks(m.content||'').length) && (previousChoice.test(s)||/فاكرني|كنت عايز|كنت بفضل/.test(s)))
      return clarify('مش عندي اختيار سابق واضح. تفكّرني باسم الخدمة أو الباقة؟');
    return null;
  }
  const product=products.get(card.id);
  if(!oldPrice.test(s)&&!budgetAsk.test(s)&&!(card.use&&/استخدام|شغلي|بستخدم/.test(s))&&current?.urls.length &&
     current.products[0]?.id===card.id && current.position>card.index)return null;
  if(!id && previous && previous.product!==card.id && Date.parse(previous.at)>card.at)return null;
  if(card.cancelled)return clarify('كنت رجعت عن اختيار '+product.name+'. تحب نبدأ باختيار جديد؟');
  if(budgetAsk.test(s)){
    if(!card.budget)return null;
    return say('آخر ميزانية ذكرتها لـ '+product.name+' كانت '+card.budget+' جنيه. لسه مناسبة ليك؟','conversation',card.id);
  }
  if(card.use && /استخدام|شغلي|بستخدم|كنت محتاجه|كنت عايزه ليه/.test(s)){
    return say('كنت بتتكلم عن استخدام '+product.name+' في '+card.use.replace(/ه$/,'ة')+'. لسه ده استخدامك؟','conversation',card.id);
  }
  const past=oldPrice.test(s);
  if(!past && previous && Date.parse(previous.at)>card.at)return null;
  const historic=past && card.quote ?
    'آخر سعر اتعرض عليك من الموظف لـ '+product.name+' كان '+card.quote+' جنيه'+(card.accepted?' ووافقت عليه وقتها':'')+'. ده سعر سابق ومحتاج تأكيد جديد.' :
    past?'مش لاقي عرض سعر سابق مؤكّد من الموظف.':'';
  const filters=card.filters;
  const attributes=[filters.account==='personal'?'على إيميلك':filters.account==='ready'?'حساب جاهز':'',
    filters.months?(filters.months===1?'شهر':filters.months+' شهور'):'',
    filters.credits?filters.credits+' كريدت':'',filters.devices?(filters.devices===2?'جهازين':filters.devices+' جهاز'):''].filter(Boolean);
  const intro=historic || 'آخر حاجة اتكلمنا عنها لـ '+product.name+(attributes.length?' كانت '+attributes.join('، '):'')+'.';
  if(!rows?.length)return clarify(intro+' مش قادر أراجع السعر والتوفر دلوقتي.');
  const detail=JSON.parse(store.contextFor([product],rows,{messages:[]})).details[0];
  const candidates=detail.plans.filter(p=>p.available && p.priceEGP && context.matches(p,filters)
    && (!filters.devices||Number(p.devices)===filters.devices)
    && (attributes.length || !card.priceHint || card.priceHint===p.priceEGP));
  if(!candidates.length)return clarify(intro+' مش لاقي نفس المواصفات متاحة دلوقتي. تحب نراجع البدائل؟');
  if(candidates.length!==1||(!attributes.length&&!card.priceHint)){
    const choices=candidates.slice(0,3).map(p=>p.name).join('، ');
    return clarify(intro+' تقصد أنهي باقة؟ '+choices);
  }
  const plan=candidates[0];
  const lines=[intro,plan.name+' · السعر الحالي '+plan.priceEGP+' جنيه.'];
  if(/ضمان/.test(s))lines.push('الضمان: '+(plan.warranty||'محتاج مراجعة'));
  if(/جهاز/.test(s))lines.push('عدد الأجهزة: '+(plan.devices||'محتاج مراجعة'));
  if(/رصيد|كريد/.test(s))lines.push('الرصيد: '+(plan.credits||'محتاج مراجعة'));
  if(!/(?:من غير|بدون|بلاش) (?:لينك|رابط|روابط)/.test(s))lines.push(origin+plan.url);
  return say(lines.join('\n'),'plan_followup',card.id);
}
module.exports={wants,collect,answer};
