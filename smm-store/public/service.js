(async()=>{
 const root=document.getElementById('service-details');
 const id=new URLSearchParams(location.search).get('id')||'';
 if(!/^-?[1-9]\d{0,8}$/.test(id)){root.textContent='اختار خدمة من الكتالوج عشان تشوف تفاصيلها.';root.removeAttribute('aria-busy');return;}
 const numeric=new Intl.NumberFormat('ar-EG');
 const format=n=>window.SMMCurrency?.formatUSD(n)??new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:5}).format(n);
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
  const brand=window.SMMServiceBrand;
  const currency=window.SMMCurrency;
  const [description,linkInstruction]=type(service.name);
  const facts=node('dl',undefined,'service-facts');
  const fact=(label,value,symbol)=>{
   const cell=node('div'), mark=node('span',symbol,'service-fact-icon');
   mark.setAttribute('aria-hidden','true');
   const term=node('dt',label), amount=node('dd',value);
   cell.append(term,amount,mark);facts.append(cell);return amount;
  };
  const rate=fact(brand.priceLabel(service),undefined,'◈');
  const rateFlag=node('img',undefined,'payment-flag');rateFlag.width=20;rateFlag.height=15;rateFlag.alt='';rateFlag.hidden=true;
  const rateValue=node('bdi');
  rate.append(rateFlag,rateValue);
  const refill=brand.refill(details);
  if(refill)fact('إعادة التعبئة',refill,'⟳');
  fact('السرعة التقريبية',brand.duration(details.estimatedMinutes),'◷');
  fact('الدولة أو الجمهور',undefined,'◎').append(brand.audienceValue(service.name));
  const heading=node('h1',service.name);heading.dir='auto';
  const overview=node('section',undefined,'service-overview');
  const serviceInfo=node('div',undefined,'service-overview-info');serviceInfo.append(heading,facts);
  const identity=node('div',undefined,'service-identity');
  identity.append(brand.icon(service.platform),node('span',service.platform));
  const hero=node('div',undefined,'service-overview-body');hero.append(serviceInfo,identity);
  overview.append(node('p','تفاصيل الخدمة','service-overview-label'),hero);

  const list=node('ol',undefined,'service-instructions');
  const limits='الكمية من '+numeric.format(service.min)+' إلى '+numeric.format(service.max)+'.';
  for(const instruction of [linkInstruction,'خلّي الرابط متاح للعرض طول فترة التنفيذ.',limits,'تابع الطلب بعد تسجيله في «طلباتي».'])list.append(node('li',instruction));
  const terms=node('p','وقت التنفيذ تقديري. موعد طلبك بيتحدد بعد مراجعة المتجر.','service-terms');
  const accordion=(title,...children)=>{
   const disclosure=node('details',undefined,'service-disclosure');
   disclosure.append(node('summary',title),...children);return disclosure;
  };
  const information=node('div',undefined,'service-information');
  information.append(overview,
   accordion('الوصف',node('p',description),terms),
   accordion('المطلوب',list));
  if(refill)information.append(accordion('شروط إعادة التعبئة',node('p',refill)));

  const panel=node('form',undefined,'service-price-panel');
  const linkLabel=node('label','الرابط المطلوب');linkLabel.htmlFor='service-link';
  const link=node('input');link.type='url';link.id='service-link';link.dir='ltr';link.placeholder='https://';link.required=true;
  const linkHint=node('small',linkInstruction);linkHint.id='service-link-hint';link.setAttribute('aria-describedby',linkHint.id);
  const label=node('label','الكمية');label.htmlFor='service-quantity';
  const quantity=node('input');quantity.type='number';quantity.id='service-quantity';quantity.min=service.min;quantity.max=service.max;quantity.step=1;quantity.required=true;quantity.inputMode='numeric';quantity.value=brand.displayQuantity(service);
  const quantityHint=node('small',limits);quantityHint.id='service-quantity-hint';quantity.setAttribute('aria-describedby',quantityHint.id);
  const stepper=node('div',undefined,'service-stepper');
  function stepButton(symbol,name,delta){
   const button=node('button',symbol);button.type='button';button.setAttribute('aria-label',name);
   button.addEventListener('click',()=>{
    const current=Number.isFinite(quantity.valueAsNumber)?Math.trunc(quantity.valueAsNumber):service.min;
    quantity.value=Math.min(service.max,Math.max(service.min,current+delta));update();
   });
   return button;
  }
  stepper.append(stepButton('+','زيادة الكمية',1),quantity,stepButton('−','تقليل الكمية',-1));
  const total=node('output');total.htmlFor='service-quantity';total.dir='auto';
  const totalRow=node('div',undefined,'service-total');
  totalRow.append(node('strong','إجمالي الطلب'),total);
  const action=node('button','جهّز الطلب','primary');action.type='submit';
  function update(){
   total.textContent=quantity.validity.valid?format(brand.quote(service,quantity.valueAsNumber)):'—';
  }
  function updateCurrency(){
   rateValue.textContent=format(brand.quote(service,brand.displayQuantity(service)));
   currency?.updateFlag(rateFlag,currency.displayCode());
   update();
  }
  quantity.addEventListener('input',update);
  document.addEventListener('smm:currency',updateCurrency);
  panel.addEventListener('submit',event=>{
   event.preventDefault();
   if(!panel.reportValidity())return;
   try{sessionStorage.setItem('smm-order-link',JSON.stringify({offer:String(service.id),link:link.value}));}catch{}
   location.href='/services?offer='+encodeURIComponent(service.id)+'&quantity='+encodeURIComponent(quantity.value)+'#order';
  });
  updateCurrency();
  panel.append(node('h2','طريقة الطلب'),linkLabel,link,linkHint,label,stepper,quantityHint,totalRow,action);
  root.replaceChildren(information,panel);
  document.title='تفاصيل الخدمة | MASTER STORE';
 }catch(error){
  root.replaceChildren(node('p',error.message));
  const link=node('a','ارجع للكتالوج','text-link');link.href='/services';root.append(link);
 }finally{root.removeAttribute('aria-busy');}
})();
