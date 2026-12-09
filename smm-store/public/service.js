(async()=>{
 const root=document.getElementById('service-details');
 const id=new URLSearchParams(location.search).get('id')||'';
 if(!/^-?[1-9]\d{0,8}$/.test(id)){root.textContent='اختار خدمة من الكتالوج عشان تشوف تفاصيلها.';return;}
 const numeric=new Intl.NumberFormat('ar-EG');
 const format=n=>window.SMMCurrency?.formatUSD(n)??new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:5}).format(n);
 const units={days:'يوم',day:'يوم',hours:'ساعة',hour:'ساعة',minutes:'دقيقة',minute:'دقيقة',seconds:'ثانية',second:'ثانية'};
 const readableTime=value=>Array.from(value.matchAll(/(\d+)\s+(days?|hours?|minutes?|seconds?)/gi)).map(([,count,unit])=>numeric.format(Number(count))+' '+units[unit.toLowerCase()]).join(' و');
 const type=name=>{
  if(/follower|subscri|\bmembers?\b|متابع/i.test(name))return ['زيادة عدد المتابعين أو المشتركين على المنصة المختارة.','استخدم رابط الحساب أو القناة العامة المستهدفة.'];
  if(/view|play|impression|watch|reach|مشاهد/i.test(name))return ['خدمة مشاهدات أو وصول للمحتوى حسب اسم الباقة.','استخدم رابط الفيديو أو المنشور العام المطلوب.'];
  if(/like|comment|share|save|react|repost|إعجاب|تعليق/i.test(name))return ['خدمة تفاعل للمنشور حسب نوع الباقة.','استخدم رابط المنشور أو الفيديو العام المستهدف.'];
  return ['الخدمة بتتنفّذ حسب الباقة ومعرّف الخدمة الظاهرين هنا.','استخدم الرابط العام المطلوب في اسم الباقة من نفس المنصة.'];
 };
 function node(tag,value,cls){
  const element=document.createElement(tag);
  if(value!==undefined)element.textContent=value;
  if(cls)element.className=cls;
  return element;
 }
 try{
  const response=await fetch('/api/service?id='+encodeURIComponent(id));
  const service=await response.json();
  if(!response.ok)throw Error(service.error||'تعذّر تحميل الخدمة.');
  const {details={}}=service;
  const facts=node('dl',undefined,'service-facts');
  const fact=(label,value)=>{
   const cell=node('div'), amount=node('dd',value);cell.append(node('dt',label),amount);facts.append(cell);return amount;
  };
  const [description,linkInstruction]=type(service.name);
  const refill=details.refill===true
   ? (details.lifetime?'إعادة تعبئة مدى الحياة حسب شروط المورد':details.refillDays?'إعادة تعبئة خلال '+numeric.format(details.refillDays)+' يوم حسب شروط المورد':'إعادة تعبئة متاحة حسب شروط المورد، والمدة غير منشورة')
   :details.refill===false?'إعادة التعبئة غير متاحة من المورد':'شروط إعادة التعبئة غير منشورة للخدمة';
  fact('المنصة',service.platform);
  const rate=fact('السعر لكل ١٬٠٠٠',format(service.saleUnits/10000));
  fact('الحد الأدنى',numeric.format(service.min));
  fact('الحد الأقصى',numeric.format(service.max));
  fact('سرعة المورد',details.speed||'لم ينشر المورد سرعة محددة');
  fact('متوسط التنفيذ لدى المورد',details.average?readableTime(details.average)||details.average:'غير منشور');
  fact('الضمان وإعادة التعبئة',refill);
  const heading=node('h2',service.name);heading.dir='auto';
  const list=node('ol',undefined,'service-instructions');
  for(const instruction of [linkInstruction,'خلّي الرابط متاح للعرض طول فترة التنفيذ.','اختار كمية بين الحد الأدنى والأقصى وراجع سعرها قبل الإرسال.','تابع الطلب بعد تسجيله في «طلباتي».'])list.append(node('li',instruction));
  const terms=node('p','بيانات السرعة من المورد ومتوسط التنفيذ تقديري. الموعد النهائي للطلب بيتحدد بعد مراجعة المتجر.','service-terms');
  const panel=node('div',undefined,'service-price-panel');
  const label=node('label','احسب السعر حسب الكمية');label.htmlFor='service-quantity';
  const quantity=node('input');quantity.type='number';quantity.id='service-quantity';quantity.min=service.min;quantity.max=service.max;quantity.step=1;quantity.required=true;quantity.inputMode='numeric';quantity.value=Math.min(service.max,Math.max(1000,service.min));
  const total=node('output');total.htmlFor='service-quantity';total.dir='ltr';
  const action=node('a','جهّز الطلب','primary');
  function update(){
   if(!quantity.validity.valid){
    total.textContent='—';action.removeAttribute('href');action.setAttribute('aria-disabled','true');return;
   }
   total.textContent=format(Math.ceil(service.saleUnits*quantity.valueAsNumber/1000)/10000);
   action.href='/services?offer='+encodeURIComponent(service.id)+'&quantity='+encodeURIComponent(quantity.value)+'#order';
   action.removeAttribute('aria-disabled');
  }
  quantity.addEventListener('input',update);
  document.addEventListener('smm:currency',()=>{rate.textContent=format(service.saleUnits/10000);update();});
  update();panel.append(label,quantity,total,action);
  root.replaceChildren(heading,node('p',description,'muted'),facts,node('h3','المطلوب منك'),list,terms,panel);
  document.title='تفاصيل الخدمة | MASTER STORE';
 }catch(error){
  root.replaceChildren(node('p',error.message));
  const link=node('a','ارجع للكتالوج','text-link');link.href='/services';root.append(link);
 }
})();
