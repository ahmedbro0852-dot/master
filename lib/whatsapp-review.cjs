'use strict';
const coach=require('./whatsapp-coach.cjs');
const normalize=t=>String(t||'').normalize('NFKD').replace(/[\u064b-\u065f\u0670ـ*]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\s+/g,' ').trim();
const orderRef=/(?:رقم (?:الطلب|الاوردر|طلبي|التحويل)|(?:طلب|اوردر) رقم|order (?:id|number))\s*(?:هو|بتاعي)?\s*[:#-]?\s*(?:[a-z]+[-_]?)?\d{3,}|\bMS-\w{4,}/i;
const asksOrder=/(?:ابعت|ابعث|اكتب|ارسل|هات|قولي|محتاج|ممكن|عندك|send|provide).{0,38}(?:رقم (?:الطلب|الاوردر|طلبك|التحويل)|order (?:id|number))/i;
const problem=/مش شغال|مش بيفتح|مش راضي|مش بيشتغل|عطل|وقف فجاه/;
const refund=/(?:عايز|عاوز|محتاج|بطلب|طلبت|ممكن|ينفع|اريد) (?:ال)?(?:استرجاع|استرداد|ارجع (?:المنتج|الاشتراك|فلوسي|الحساب))|(?:رجعلي|رجعولي|ترجعلي|ترجعولي|نرجعل[هو]|نرجعله|رجعوا) (?:فلوس|المبلغ|\d+ ?ج)|استرجاع المبلغ|refund request/i;
const cancel=/(?:الغي|الغاء|كنسل) (?:لي |ال)?(?:طلبي|طلب|اشتراكي|اشتراك|الطلب|الاشتراك)(?: |$|[؟.!])/;
const stopBot=/(?:وقف|اقفل|الغي|بلاش|مش عايز) (?:ال)?(?:بوت|رد الالي|رد التلقائي)|(?:الغي|اقفل|وقف) البتاع (?:دا|ده)|مش هكلمك تاني|عايز بني ادم/;

function supportKind(text){
  const s=normalize(text);
  if(stopBot.test(s)&&!/مش عايز (?:اوقف|الغي)/.test(s))return 'human';
  if(/(?:مش (?:عايز|عاوز|محتاج)|مش ه|سياسه|شروط|(?:^| )لو |في حاله|قبل ما اشتري)/.test(s))return '';
  if(refund.test(s)||/^(?:طلب )?استرداد$/.test(s))return 'refund';
  if(cancel.test(s))return 'cancel';
  if(problem.test(s)&&/جربنا|حاولنا|اكتر من مره|نهائي|لسه|كل حاجه/.test(s))return 'failure';
  return '';
}
function thread(history){
  const list=Array.isArray(history)?history.slice(-28).filter(m=>m && typeof m.content==='string'):[];
  return list.slice(list.findLastIndex(m=>m.role==='user'&&coach.reset.test(m.content))+1);
}
function supportReply(text,history){
  const turns=thread(history);
  const customers=turns.filter(m=>m.role==='user').slice(-8).map(m=>normalize(m.content));
  const s=normalize(text);
  const known=orderRef.test(s)||customers.some(t=>orderRef.test(t))||turns.slice(-6).some(m=>m.role==='assistant'&&asksOrder.test(normalize(m.content)));
  const kind=supportKind(text);
  const human='هسيب المحادثة لموظف يراجع الكلام معاك هنا.';
  if(kind==='human'||/اكلم|حولني|موظف|بشري|human agent|real person/.test(s))return human;
  if(kind==='cancel')return 'فهمت إنك عايز تلغي. الإلغاء محتاج مراجعة ولسه مش مؤكّد. '+human;
  if(kind==='refund'||/استرداد|استرجاع المبلغ/.test(s)){
    const intro=[...customers,s].some(t=>problem.test(t))?'فاهم إن الخدمة مش شغالة معاك وإنك طالب استرجاع. ':'فهمت طلب الاسترجاع. ';
    return intro+'هسيب التفاصيل للإدارة تراجعها. لسه مفيش تأكيد بالموافقة أو رد المبلغ.';
  }
  if(kind==='failure')return 'فاهم إن الخدمة لسه مش شغالة بعد المحاولات. '+human;
  if(/دفع|حولت|تحويل|ايصال|بعت الفلوس/.test(s)){
    return 'وصلت رسالتك. تأكيد الدفع محتاج مراجعة التحويل ومطابقته بالطلب. '+human+
      (known?'':' لو رقم الطلب متاح، ابعته هنا للمراجعة.');
  }
  return human;
}
function unsupported(answer){
  const s=normalize(answer);
  if(/(?:بلغت|بعت|ارسلت|كلمت|تواصلت مع|حولت(?:ك)?|رفعت|جاري التواصل مع) (?:بالفعل )?(?:ل|مع )?(?:الاداره|لاداره|لدعم|الدعم|المزود|المورد|الفريق|شكوي|طلبك|الموضوع)|تم (?:ابلاغ|اخطار|تحويل طلبك|رفع (?:الطلب|شكوي))|(?:المزود|المورد|الاداره) (?:وافق|رفض)|فتحت تذكره/.test(s))return 'action';
  if(/تم (?:الغاء|رد المبلغ|استرجاع|استرداد|قبول|الموافقه|ارجاع)|(?:الطلب|طلبك|الاشتراك) اتلغي|لغيت(?:لك)? (?:الطلب|طلبك|الاشتراك)|رجعنا(?:لك)? (?:المبلغ|الفلوس)|فلوسك (?:رجعت|هترجع)|هنرجعلك (?:المبلغ|فلوسك)|refund (?:approved|issued|processed)|order (?:has been )?cancel[le]*d/i.test(s))return 'unverified_resolution';
  if(/(?:الدفع|التحويل) (?:اتأكد|اتاكد|وصل|مؤكد|موكد)|(?:وصلنا|وصلني) (?:المبلغ|التحويل)|(?:اشتراكك|طلبك) (?:اتفعل|تم تفعيله)/.test(s))return 'payment';
  return '';
}

// Check explicit assertions only when the conversation identifies one exact tier.
function terms(text,plan){
  if(!plan)return '';
  const s=normalize(text).replace(/(?<=\d)[,٬](?=\d{3})/g,'');
  const warranty=normalize(plan.warranty);
  if(/بدون ضمان|لا يوجد ضمان/.test(warranty)&&/ضمان كامل|مضمون بالكامل|عليه ضمان|معاه ضمان|ضمان لمده|شامل الضمان/.test(s))return 'warranty';
  if(/ضمان كامل/.test(warranty)&&/بدون ضمان|مفيش ضمان|مش مضمون|من غير ضمان/.test(s))return 'warranty';
  const devices=Number(s.match(/(?:علي|يدعم|عدد الاجهزه|يشتغل) *:? *(\d+) *(?:جهاز|اجهزه)/)?.[1])||(/(?:علي|يدعم|يشتغل) جهازين/.test(s)?2:/جهاز واحد/.test(s)?1:0);
  if(devices&&Number(plan.devices)&&devices!==Number(plan.devices))return 'devices';
  const credits=Number(s.match(/(\d+) *(?:كريدي?ت|credits?)/i)?.[1]);
  const actual=Number(String(plan.credits||'').replace(/[,٬]/g,'').match(/\d+/)?.[0]);
  if(credits&&actual&&credits!==actual)return 'credits';
  const account=normalize(plan.account);
  if(/جاهز/.test(account)&&/(?:بيتفعل|تفعيل|هنفعله|تفعيله) علي (?:ايميلك|حسابك) الشخصي/.test(s)&&!/مش (?:بيتفعل|تفعيل)/.test(s))return 'account';
  if(/حساب العميل/.test(account)&&/هتستلم حساب جاهز|هنبعتلك حساب جاهز/.test(s))return 'account';
  return '';
}
function style(profile) {
  if (!Number(profile?.samples)) return '';
  return [
    'أسلوب الردود اليدوية المعتمدة، استخدمه فقط لو مناسب للسؤال:',
    profile.short?'اختصر في جملتين قدر الإمكان.':'اشرح التفاصيل الضرورية بوضوح.',
    profile.formal?'استخدم يا فندم عند الترحيب.':'استخدم مصري بسيط بدون ألقاب متكررة.',
    profile.emoji?'استخدم إيموجي واحد عند الحاجة.':'تجنب الإيموجي.',
    profile.question?'اختم بسؤال واحد فقط لو فيه قرار ناقص.':'تجنب الأسئلة الختامية غير الضرورية.'
  ].join(' ');
}
function check(text,rows,selected,origin,question='') {
  const action=unsupported(text);
  if(action)return action;
  const stated=String(question).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).match(/(?:معايا|ميزانيتي|آخري|اخري)\s*(\d{1,6})(?![\d.,٫])/);
  const s=String(text).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[أإآ]/g,'ا').replace(/ة/g,'ه');
  if (/تم (?:استلام|تاكيد|تحصيل) (?:الدفع|التحويل|المبلغ)|استلمنا (?:التحويل|فلوسك)|تم تفعيل (?:طلبك|اشتراكك)|payment (?:received|confirmed)/i.test(s)) return 'payment';
  if (/(?:ابعت|ارسل|شارك|send|share).{0,32}(?:باسورد|كلمه (?:السر|المرور)|رمز التحقق|كود التحقق|otp|password)/i.test(s)) return 'credentials';
  const ids=new Set(selected.map(p=>p.id));
  const available=(rows||[]).filter(r=>r.available===true && (!ids.size||ids.has(r.product_id)));
  const links=[...s.matchAll(/https?:\/\/[^\s*<>]+/gi)];
  const linked=[];
  for(const [link] of links){
    let u;
    try{u=new URL(link.replace(/[،؛؟!.)\]]+$/u,''));}catch{return 'link';}
    if(u.origin!==new URL(origin).origin && !['https://wa.me','https://api.whatsapp.com'].includes(u.origin))return 'link';
    if(!u.pathname.startsWith('/products/')||!u.searchParams.has('plan'))continue;
    const plan=available.find(r=>u.pathname==='/products/'+r.product_id+'.html' && String(r.plan_index)===u.searchParams.get('plan'));
    if(!plan)return 'plan';
    linked.push(plan);
  }
  for(const match of s.matchAll(/(\d+(?:[.,٫]\d{1,2})?)\s*(?:جنيه|ج\.م|egp)/gi)){
    const amount=match[1];
    const piasters=Math.round(Number(amount.replace(/[,٫]/,'.'))*100);
    if(stated && amount===stated[1] && /(?:ميزانيتك|ميزانيه العميل)\s*[:ـ]?\s*$/.test(s.slice(0,match.index)))continue;
    if(/(?:فرق(?: السعر|هم| بينهم)?|اوفر ب|ارخص ب|اغلى ب)\s*[:ـ]?\s*$/.test(s.slice(0,match.index))){
      if(piasters>0 && available.some(a=>available.some(b=>a.product_id===b.product_id && a.price_piasters-b.price_piasters===piasters)))continue;
      return 'difference';
    }
    if(!(linked.length?linked:available).some(r=>Number(r.price_piasters)===piasters))return 'price';
  }
  return '';
}
function conversation(answer,question,history) {
  const clean=t=>String(t||'').replace(/https?:\/\/\S+/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const turns=thread(history);
  const last=turns.slice(0,-1).findLast(m=>m.role==='assistant');
  const known=turns.filter(m=>m.role==='user').slice(-8).map(m=>normalize(m.content));
  const reply=normalize(answer);
  if(asksOrder.test(reply)&&(known.some(t=>orderRef.test(t))||asksOrder.test(normalize(last?.content))))return 'repeat_order';
  if(/(?:ميزانيتك|ميزانيه حضرتك|حدود كام)/.test(reply)&&/[؟?]/.test(reply)&&known.some(t=>/(?:ميزانيتي|معايا|اخري) *\d{2,5}(?!\d)/.test(t))&&/(?:ميزانيتك (?:كام|قد ايه|ايه)|حدود كام)/.test(reply))return 'repeat_budget';
  if(/مش فاهمني|غلط|بتكرر|بتناقض|نسيت|مش ده قصدي|قولتلك|قلتلك|زهقت/.test(question)
      && clean(answer)===clean(last?.content))return 'repeat';
  if(/(?:من غير|بدون|بلاش) (?:لينك|روابط|رابط)/.test(question)&&/https?:\/\//.test(answer))return 'unwanted_link';
  if(/(?:هفكر|مش هشتري|مش دلوقتي|سيبني افكر)/.test(question)&&/اشتري الآن|شراء الآن|ادفع دلوقتي|هتحول امتى/.test(answer))return 'pressure';
  if(/WAMS-[A-Z0-9]{10,}/i.test(answer))return 'voucher';
  return '';
}
module.exports={style,check,terms,conversation,supportKind,supportReply,unsupported};
