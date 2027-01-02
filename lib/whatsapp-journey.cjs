'use strict';
const conversation=require('./whatsapp-context.cjs');
const store=require('./store-assistant.cjs');

const recall=/فاكر|اللي (?:كنت|كنا|اتفقنا|اخترت|قولنا|قلنا)|نفس (?:الاشتراك|الباقه|الخطه)|كنا فين|وقفنا فين|نكمل من|ارجع|نرجع/;
const budgetQuestion=/ميزانيتي (?:كانت )?كام|كنت قايلك (?:معايا|اخري) كام|فاكر ميزانيتي/;
const previous=/^(?:طب |طيب |هو |هي )?(?:بكام|سعره|سعرها|ضمانه|ضمانها|مدته|مدتها|كام جهاز|والرصيد|الرصيد|والكريدت|والضمان|والسعر)(?: كام| ايه| دلوقتي| حاليا)*$/;
const tactics={
  budget:'لو السعر عائق اسأل عن حدود الميزانية مرة واحدة قبل اقتراح بديل.',
  purpose:'لو الاستخدام مش واضح اسأل هيستخدمه في إيه قبل ترشيح باقة.',
  compare:'عند المقارنة ابدأ بالفرق العملي المهم للعميل، واحسب الفرق من السعر الحالي.',
  reassure:'لو متخوف اعترف بمخاوفه واشرح حدود الضمان الفعلية دون وعود.',
  pause:'لو متردد اديله مساحة وخليه يختار وقت الرجوع من غير ضغط.'
};

function restore(history,ctx,s,normalize) {
  const recent=history.slice(0,-1);
  const explicit=recall.test(s)||budgetQuestion.test(s);
  if(!Array.isArray(ctx?.journey)||(!explicit&&!previous.test(s)))return null;
  const current=conversation.resolve(recent,normalize);
  const named=conversation.identify(conversation.words(s),current);
  if(!explicit && current)return null;
  if(!named || named.length>1 || conversation.tierLinks(s).length || conversation.alternatives.test(s))return null;
  const id=named[0]?.id || current?.products?.[0]?.id;
  if(!named.length && (current?.ambiguous || current?.products?.length>1 || current?.urls.length>1))return null;
  const card=ctx.journey.find(x=>x && (!id || x.product===id) && /^\/products\/[a-z0-9-]+\.html\?plan=\d{1,4}$/.test(x.url)
    && x.url.startsWith('/products/'+x.product+'.html?') && store.products.some(p=>p.id===x.product));
  if(!card) return null;
  const choice=conversation.constraints(s);
  if(choice.account||choice.price||choice.months||choice.credits||/بدل|غيرت|مش عايز|الارخص|الاصغر|التانيه/.test(s)) return null;
  if(budgetQuestion.test(s))return {card,budget:true};
  // A recent human correction or a fresh choice wins even if the database snapshot lags.
  if(current?.products?.some(p=>p.id===card.product) && (current.urls.length || current.filterPosition!=null))return null;
  if(!explicit && named.length)return null;
  return {card};
}

// Keep only recent buyer signals for this topic. Never infer consent from history.
function approach(messages,normalize){
  let brief=false, concern='';
  for(const m of messages.filter(m=>m.role==='user').slice(-4)){
    const t=normalize(m.content);
    if(/مش مستعجل|بالتفصيل|براحه|وضح اكتر/.test(t))brief=false;
    else if(/مستعجل|بسرعه|اختصر|من الاخر/.test(t))brief=true;
    if(/مش قلقان|اطمنت|خلاص قررت|جاهز ادفع|مش غالي/.test(t))concern='';
    else if(/خايف|قلقان|مش مطمن|متردد|مش واثق/.test(t))concern='trust';
    else if(/غالي|خصم|ميزانيتي|اخري|تنزل السعر/.test(t))concern='price';
  }
  const advice=[brief?'اختصر الإجابة للمعلومة المطلوبة من غير وعد بسرعة التسليم.':'',
    concern==='trust'?'عالج القلق بالشروط المؤكدة، من غير استعجال أو عرض خصم.':'',
    concern==='price'?'ركّز على ما يدخل في السعر والبدائل المتاحة قبل التفاوض. لا تعد بتخفيض.':''].filter(Boolean).join(' ');
  return {brief,concern,advice};
}

function answer({style={},s,topic,rows,restored,messages,close,playbook,origin}) {
  const product=topic?.products.length===1 ? topic.products[0] : null;
  const offer=topic?.urls?.length===1 ? topic.urls[0] : null;
  const say=(text,intent='conversation')=>({text,intent,leadProductId:product?.id||null,hasCheckoutLink:false});
  const last=messages.slice(0,-1).findLast(m=>m.role==='assistant')?.content || '';
  if(budgetQuestion.test(s)&&!restored?.budget)return say('مش عندي ميزانية مؤكدة للباقة دي. تحب ندوّر في حدود كام؟');
  if(restored?.budget) {
    const amount=restored.card.budget;
    return say(Number.isInteger(amount)&&amount>0&&amount<1000000 ?
      'آخر ميزانية قلتها لـ '+store.products.find(p=>p.id===restored.card.product).name+' كانت '+amount+' جنيه. لسه مناسبة ليك؟' :
      'مش عندي ميزانية مؤكدة للباقة دي. تحب ندوّر في حدود كام؟');
  }
  if(restored && (!rows || !rows.some(r=>r.available===true && r.price_piasters>0 &&
      restored.card.url==='/products/'+r.product_id+'.html?plan='+r.plan_index))) {
    return say('فاكر الباقة اللي اتكلمنا عنها، بس مش قادر أأكد توفرها بالسعر الحالي. تحب نراجع البدائل؟','clarify_plan');
  }
  if(/^(?:انا |بص |طيب )*(?:مش جاهز ادفع|مش جاهز|لسه مش جاهز|مش هاخدها دلوقتي|غيرت رايي مش هشتري|مش هشتري خلاص|خليني افكر فيها)(?: دلوقتي| شويه| وارجعلك)*$/.test(s))
    return say('تمام، خد وقتك براحتك.','pause');
  const quick=style.brief && /^(?:طب |طيب )?و?(?:ال)?(?:سعرها|سعر|بكام|ضمانها|ضمان|مدتها|مده|كام جهاز|اجهزه|كريدت|رصيد)(?: كام| ايه| قد ايه| دلوقتي)*$/.test(s);
  const trust=/^(?:انا |بصراحه |لسه |بس )*(?:خايف|قلقان|متردد|مش مطمن)(?: من | بخصوص | علي )(?:موضوع )?(?:الضمان|انها تقف|انه يقف|الحساب يقف|الاشتراك يقف)$/.test(s)
    || (style.concern==='trust' && /^(?:طب |طيب |و)?(?:الضمان|ضمانها|اضمن ازاي)(?: ايه| عامل ازاي)?$/.test(s));
  const decide=/^(?:خلاص |تمام |انا |طيب )*(?:قررت اخدها|اقتنعت هاخدها|يلا هطلبها|هات لينك الدفع|ابعتلي لينك الشراء بسرعه)(?: دلوقتي)?$/.test(s);
  if((trust||decide)&&!offer)return say('تقصد أنهي باقة بالضبط؟','clarify_plan');
  if(/^(?:انا |بص |طيب |خلاص |تمام |السعر |غالي |غاليه |عليا |شويه |بس |و|ف)?(?:مش هشتري دلوقتي|مش هاخدها|مش جاهز دلوقتي|سيبني افكر|خليني افكر|هفكر شويه|لسه بفكر|مش مستعد اشتري|مش عايز اكمل|مش عايز اشتري دلوقتي|مش هكمل|مش عايز ضغط)(?: وارجعلك)?$/.test(s)
    || /(?:^| )(?:هفكر|مش هشتري|مش دلوقتي|مش هكمل|سيبني افكر)(?: شويه| وارجعلك| بعدين| خلاص| شكرا)*$/.test(s))
    return say(last.includes('خد وقتك')?'تحت أمرك في أي وقت.':'خد وقتك براحتك، ولو حبيت نكمّل أنا موجود.','pause');
  if(/^(?:انا |بصراحه |بس )?(?:قلقان|خايف|مش مطمن|متردد|محتار|مش واثق)(?: شويه| من الدفع| ادفع| من التحويل| احول| بصراحه)*$/.test(s)){
    if(/دفع|احول|تحويل/.test(s))return say('حقك تطمّن قبل ما تحوّل. راجع تفاصيل الباقة والإجمالي وبيانات المستلم في صفحة الدفع، ولو أي حاجة مختلفة وقف التحويل.');
    if(last.includes('مقلقاك'))return say('مفيش استعجال، خد وقتك وراجع التفاصيل براحتك.','pause');
    return say('حقك تتأكد. إيه أكتر حاجة مقلقاك، الضمان ولا طريقة التفعيل؟');
  }
  if(/^(?:انت |انا |بجد |هو )*(?:مش فاهمني|بتكرر نفس الكلام|متضايق|زهقت|انت نسيت|ردك غلط|مش ده قصدي|قولتلك قبل كده|قلتلك قبل كده|مش بتفهم|مش مركز)$/.test(s))
    return say(product?'حقك عليّا. أنا فهمت إننا بنتكلم عن '+product.name+'، أنهي جزء فهمته غلط؟':'حقك عليّا. إيه النقطة اللي فهمتها غلط عشان أصحّحها؟');
  if(/^(?:انا |طب |طيب )?(?:مستعجل|بسرعه|من الاخر|اختصر)(?: لو سمحت)?$/.test(s)&&!offer)
    return say('حاضر، محتاج سعر أنهي باقة؟','clarify_plan');
  if(close && !offer && !topic?.urls.length) return say('تحب تكمل على أنهي اشتراك؟','clarify_plan');
  if(!offer || !product || !rows || (!restored && !quick && !trust && !decide && !/مستعجل|بسرعه|اختصر|من الاخر|تنفعني|تنصحني|تناسبني|مناسبه ليا/.test(s))) return null;
  const detail=JSON.parse(store.contextFor([product],rows,{messages:[]})).details[0];
  const plan=detail?.plans.find(p=>p.url===offer && p.available && p.priceEGP);
  if(!plan)return (restored||decide||trust||quick)?say('محتاج أراجع توفر الباقة قبل ما نكمل.','clarify_plan'):null;
  if(trust)return say(plan.warranty?'بالنسبة لـ '+detail.name+'، الضمان المكتوب للباقة دي هو «'+plan.warranty+'». لو فيه حالة معينة مقلقاك، إيه هي؟':'محتاج أتأكد من شروط الضمان للباقة دي قبل ما أقولك إنها مغطاة.');
  if(decide)return {...say([detail.name+' — '+plan.name+' بـ'+plan.priceEGP+' جنيه.','راجع الإجمالي وكمّل طلبك من هنا',origin+offer,'أو للدفع السريع هنا مباشرة: إنستاباي 01505896364 أو محفظة كاش 01500950624 وابعت صورة الإيصال.'].join('\n'),'checkout'),hasCheckoutLink:true};
  if(quick){
    const value=/ضمان/.test(s)?plan.warranty:/مده|مدتها/.test(s)?plan.duration:/جهاز|اجهزه/.test(s)?(plan.devices && 'عدد الأجهزة '+plan.devices):/رصيد|كريدت/.test(s)?plan.credits:plan.priceEGP+' جنيه';
    if(value)return say(String(value),'plan_followup');
  }
  if(/^(?:انا |طب |طيب )*(?:مستعجل|بسرعه|من الاخر|اختصر)(?: السعر| بكام| بكام دي| لو سمحت| السعر كام)*$/.test(s))
    return say(detail.name+' بـ'+plan.priceEGP+' جنيه'+(plan.duration?' لمدة '+plan.duration:'')+'.','plan_followup');
  if(restored && /^(?:طب |طيب )?(?:احنا )?(?:كنا فين|نكمل منين|وقفنا فين|فاكر كنا فين)$/.test(s)){
    const card=restored.card;
    const reason=card.stage==='paused'?'كنت حابب تفكر براحتك.':card.concern==='price'?'كنا بنشوف اختيار يناسب ميزانيتك.':
      card.concern==='trust'?'كان عندك استفسار قبل ما تقرر.':card.stage==='comparing'?'كنا بنقارن الاختيارات.':'';
    return {...say([reason,detail.name+' — '+plan.name+'، السعر الحالي '+plan.priceEGP+' جنيه.',origin+offer].filter(Boolean).join('\n'),'plan_followup'),hasCheckoutLink:true};
  }
  if(restored && /^(?:طب |طيب )?(?:فاكر|احنا|انا|هو|هي|نفس|نكمل من|كنا|اللي|نرجع|ارجع)/.test(s) && recall.test(s)
    && !/ضمان|جهاز|كريدت|رصيد|تفعيل|ادفع|ايميل|خصم|مشكل|اشتري|هشتري|تجديد|لينك|رابط|حساب|مدته|ليه|ينفع/.test(s))
    return {...say('آخر باقة اتكلمنا عنها لـ '+detail.name+' هي '+plan.name+'، وسعرها دلوقتي '+plan.priceEGP+' جنيه.\n'+origin+offer,'plan_followup'),hasCheckoutLink:true};
  if(Array.isArray(playbook) && playbook.includes('purpose') && /^(?:مناسبه ليا|دي تنفعني|تنصحني بيها|هل تناسبني)$/.test(s))
    return say('هتستخدم '+detail.name+' في إيه بالظبط عشان أقولك إذا كانت الباقة دي تكفيك؟');
  return null;
}

function guidance(s,playbook){
  const approved=Array.isArray(playbook)?Object.keys(tactics).filter(k=>playbook.includes(k)).map(k=>tactics[k]):[];
  return [
    'قبل الرد راجع آخر اختيار وتصحيح من العميل والموظف بصمت. الذاكرة ترشيح سابق فقط، مش اتفاق ولا إذن بخصم أو دفع. لا تذكر بيانات عميل أو تفاصيل المراجعة.',
    'اتكلم بمصري بسيط. متكررّش افتتاحية أو كارت أو سؤال اتجاوب عليه. اسأل سؤال واحد بس لو ناقص قرار. لو متضايق صحح السبب الأول، ولو مستعجل جاوب بالمطلوب مباشرة.',
    /خايف|قلقان|متردد|محتار/.test(s)?'العميل متردد. عالج سبب تردده من غير ضغط أو خصم.':'',
    /مستعجل|بسرعه|اختصر/.test(s)?'رد في جملة واحدة قدر الإمكان.':'',
    ...approved
  ].filter(Boolean).join('\n');
}
module.exports={approach,restore,answer,guidance};
