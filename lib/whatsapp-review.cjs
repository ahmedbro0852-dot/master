'use strict';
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
  const last=history.slice(0,-1).findLast(m=>m.role==='assistant');
  if(/مش فاهمني|غلط|بتكرر|بتناقض|نسيت|مش ده قصدي|قولتلك|قلتلك|زهقت/.test(question)
      && clean(answer)===clean(last?.content))return 'repeat';
  if(/(?:من غير|بدون|بلاش) (?:لينك|روابط|رابط)/.test(question)&&/https?:\/\//.test(answer))return 'unwanted_link';
  if(/(?:هفكر|مش هشتري|مش دلوقتي|سيبني افكر)/.test(question)&&/اشتري الآن|شراء الآن|ادفع دلوقتي|هتحول امتى/.test(answer))return 'pressure';
  if(/WAMS-[A-Z0-9]{10,}/i.test(answer))return 'voucher';
  return '';
}
module.exports={style,check,conversation};
