(function(){
'use strict';
const S=window.MasterStore,C=window.MasterCloud,E=S?.escapeHtml;
const t=(ar,en)=>window.MasterLocale?.getState().language==='en'?en:ar;
function read(){try{const parsed=JSON.parse(localStorage.getItem('master-cart-v1')||'[]');return (Array.isArray(parsed)?parsed:[]).filter(x=>x&&typeof x.product_id==='string'&&Number.isInteger(x.plan_index)&&Number.isInteger(x.quantity)&&x.quantity>0&&x.quantity<=999).slice(0,20);}catch{return [];}}
function write(items){localStorage.setItem('master-cart-v1',JSON.stringify(items));badge();}
function badge(){document.querySelectorAll('[data-cart-count]').forEach(x=>x.textContent=read().reduce((n,x)=>n+x.quantity,0));}
function add(product,index){const items=read(),line=items.find(x=>x.product_id===product&&x.plan_index===index);const max=window.MasterCatalog?.getProduct(product)?.plans?.[index]?.max_quantity||(product==='gamma-account'?1:5);if(line){if(line.quantity>=max)throw Error(t('وصلت للحد الأقصى للباقة.','Plan quantity limit reached.'));line.quantity++;}else{if(items.length>=20)throw Error(t('السلة ممتلئة.','Cart is full.'));items.push({product_id:product,plan_index:index,quantity:1});}write(items);}
window.MasterCart={read,write,add};badge();
const root=document.getElementById('cartContent');if(!root)return;
let requestId=crypto.randomUUID(),receiptToken=crypto.randomUUID(),quote=null,user=null,balance=0,busy=false,version=0,checkoutDraft=null;
let activeTracking=null,activeStep=1,preserveStepOnce=false,probeOverride=null;

const money=n=>S.formatCurrency(n/100,'EGP');
function cartLogo(id,name){const product=window.MasterCatalog?.getProduct(id);const local=product?.logo?'logos/'+encodeURIComponent(product.logo)+'.svg':'master-store-logo.png';const src=id==='gemini-coursera-bundle'?'logos/coursera.svg':product?.logoUrl||local;return '<img class="cart-product-logo" src="'+E(src)+'" data-logo-fallback="'+E(local)+'" alt="'+E(name)+'" width="56" height="56" decoding="async">';}
function cartUnitPrice(line){const plan=window.MasterCatalog?.getProduct(line.product_id)?.plans?.[line.plan_index];return plan?S.priceMarkup({...plan,price:line.unit_piasters/100,checkoutPriceEGP:line.unit_piasters/100,available:true},{currency:'EGP',showSaving:false}):'<strong>'+money(line.unit_piasters)+'</strong>';}

const binance='Binance / USDT',numbers={'InstaPay':'01505896364','Vodafone Cash':'01500950624'};
const paymentLabels={'Vodafone Cash':['محفظة كاش','Mobile wallet'],'Zain Cash':['زين كاش · العراق','Zain Cash · Iraq'],'Bank Transfer (Visa)':['تحويل بنكي (فيزا فقط)','Bank transfer (Visa only)']};
const label=m=>paymentLabels[m]?t(...paymentLabels[m]):m;
const wa=msg=>'https://wa.me/201500950624?text='+encodeURIComponent(msg);
const action=(url,title,primary=true)=>'<a class="'+(primary?'primary':'ghost-btn')+'" rel="noopener noreferrer" target="_blank" href="'+E(url)+'">'+E(title)+'</a>';
const copyRow=(title,value)=>'<div class="pay-value"><small>'+E(title)+'</small><strong dir="ltr">'+E(value)+'</strong><button type="button" data-copy="'+E(value)+'">'+t('نسخ','Copy')+'</button></div>';
root.addEventListener?.('click',async e=>{
 const b=e.target.closest('[data-copy]');if(!b)return;
 try{await navigator.clipboard.writeText(b.dataset.copy);b.textContent=t('تم النسخ','Copied')}
 catch{b.textContent=t('انسخ يدويًا','Copy manually')}
});
function paymentReference(id){
 return '<div class="cart-receipt-number"><b>'+t('رقم الدفع الفريد:','Unique payment reference:')+'</b><span dir="ltr">'+E(id)+'</span><button type="button" class="ghost-btn" data-copy="'+E(id)+'" aria-label="'+E(t('نسخ رقم الدفع الفريد','Copy unique payment reference'))+'">'+t('نسخ','Copy')+'</button></div><p class="cart-section-caption">'+t('احتفظ بهذا الرقم لمتابعة طلبك. هذا رقم مرجع الطلب وليس رقم عملية التحويل أو إثبات وصول الدفع.','Save this reference to track your order. It is not a transfer transaction ID or proof of payment.')+'</p>';
}
function orderTracking(id){
 return '<section class="pay-box"><button type="button" class="ghost-btn" data-order-track="'+E(id)+'">'+t('متابعة الطلب في البوت','Track order in the bot')+'</button><div data-order-track-result role="status"></div></section>';
}
root.addEventListener?.('click',async e=>{
 const b=e.target.closest('[data-order-track]');if(!b||b.disabled)return;
 const id=b.dataset.orderTrack;if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))return;
 const target=b.parentElement.querySelector('[data-order-track-result]');
 b.disabled=true;target.textContent=t('جاري إنشاء رابط المتابعة…','Creating a private tracking link…');
 try{
  const token=(activeTracking?.id===id?activeTracking.token:null)||C.guestReceipts().find(x=>x.cartId===id)?.token||null;
  const r=await C.unwrap(C.client.rpc('ms_issue_order_bot_tracking',{p_cart:id,p_token:token}));
  if(r?.result!=='ok'||!(/^[a-f0-9]{32}$/).test(r.token))throw Error();
  target.innerHTML=action('https://t.me/MasterStoreGlobalBot?start=o_'+r.token,t('افتح البوت لمتابعة الطلب','Open bot to track order'))+'<small>'+t('الرابط خاص وصالح 7 أيام؛ لا تشاركه. إنشاء رابط جديد يلغي السابق.','Private link valid for 7 days; do not share. A new link revokes the previous one.')+'</small>';
 }catch{target.textContent=t('تعذر إنشاء الرابط. افتح الطلب من نفس الحساب أو المتصفح الذي اشتريت منه.','Could not create the link. Open your order from the original account or browser.')}
 finally{b.disabled=false}
});
function manualPay(id,method,amount){
 const n=numbers[method],desc=label(method),info=t('رقم الطلب ','Order ')+id+'\n'+desc+' · '+money(amount);
 return '<div class="pay-box"><h3>'+E(desc)+'</h3><p>'+t('الطلب في انتظار تأكيد الدفع.','Pending payment confirmation.')+'</p>'+
 (n?'<p>'+t('حوّل إجمالي الطلب للرقم ده وتأكد من بيانات المستلم قبل التأكيد.','Transfer the exact order total to this number after checking the recipient.')+'</p>'+copyRow(t('رقم التحويل','Transfer to'),n):
 '<p>'+t('اطلب بيانات الاستلام والمبلغ من الدعم قبل التحويل.','Ask support for the amount and recipient before transferring.')+'</p>'+action(wa(info+'\n'+t('محتاج بيانات التحويل والمبلغ قبل الدفع.','Please send transfer instructions and the amount.')),t('اطلب بيانات التحويل','Get payment details')))+
 '<p>'+t('بعد التحويل، افتح واتساب وأرفق صورة الإيصال بنفسك مع الرسالة. اخفي أي بيانات حساسة. الطلب هيفضل معلّق لحد مراجعة التحويل.','After paying, open WhatsApp and attach a screenshot of the receipt. Hide sensitive information. Your order stays pending until reviewed.')+'</p>'+
 action(wa(info+'\n'+t('هرفق صورة إيصال التحويل للمراجعة.','I will attach my transfer receipt for review.')),t('إرسال الإيصال على واتساب','Send receipt on WhatsApp'),!!n)+'</div>';
}
let payTimer;
function binancePay(id,token){
 if(payTimer)clearTimeout(payTimer);
 const box=document.getElementById('msBinance');
 if(!box?.isConnected)return;
 let lock=false;
 const help=action(wa(t('محتاج مساعدة في فاتورة باينانس للطلب ','Help with Binance order ')+id),t('مساعدة في الدفع','Payment support'),false);
 const caution=t('لو حوّلت بالفعل، ما تدفعش تاني.','If you already paid, do not pay again.');
 const retry='<button type="button" class="ghost-btn" data-check>'+t('تحديث الحالة','Check status')+'</button>';
 const field=(key,title,button)=>'<form><label>'+title+'<input name="'+key+'" required autocapitalize="off" autocomplete="off" minlength="'+(key==='name'?2:8)+'" maxlength="'+(key==='name'?120:128)+'" '+(key==='reference'?'dir="ltr" pattern="[A-Za-z0-9_\\-]{8,128}"':'')+'></label><button type="submit" class="primary">'+button+'</button></form>';
 async function run(cmd='status',data={}){
  if(lock||!box.isConnected)return;
  lock=true;clearTimeout(payTimer);box.setAttribute('aria-busy','true');
  try{
   const headers={'Content-Type':'application/json'};
   if(!token){const access=(await C.client.auth.getSession()).data?.session?.access_token;if(!access)throw Error();headers.Authorization='Bearer '+access;}
   const r=await fetch('/api/cart-pay',{method:'POST',headers,body:JSON.stringify({cart:id,token,action:cmd,...data}),cache:'no-store',signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error();
   const j=await r.json();
   if(!box.isConnected)return;
   const expired=!(Date.parse(j.expires)>Date.now());
   let html='';
   if(['paid','credited'].includes(j.state)){
    html='<h3>✓ '+t('تم التحقق من الدفع','Payment verified')+'</h3><p>'+t('طلبك قيد التجهيز. تابع حالته من صفحة الطلبات.','Your order is being processed. Track it in your orders.')+'</p>';
    try{if(localStorage.getItem('msActiveInvoice')===id)localStorage.removeItem('msActiveInvoice')}catch{}
   }else if(j.state==='new'&&!j.healthy||j.state==='offline'){
    html='<p>'+t('الدفع بباينانس غير متاح للمبلغ ده حاليًا. ما تحوّلش قبل تأكيد الدعم.','Binance is unavailable for this amount right now. Do not pay before contacting support.')+'</p>'+retry+help;
   }else if(j.state==='new'&&j.healthy){
    html='<h3>Binance Pay · USDT</h3><p>'+t('استخدم حسابك على باينانس. بعد التحويل أدخل رقم العملية لمراجعتها. انتظر تأكيد الدفع قبل التسليم.','Use your own Binance account. Submit your transfer ID for review and wait for confirmation.')+'</p>'+field('name',t('اسم صاحب حساب باينانس زي ما هو مسجّل','Exact account holder name on Binance'),t('عرض بيانات الدفع','View payment details'));
   }else if(j.state==='pending'&&j.error){
    html='<p>'+t('تعذر قبول رقم العملية. راجع الرقم أو تواصل مع الدعم.','Transfer reference not accepted. Check the ID or contact support.')+' '+caution+'</p>'+retry+help;
   }else if(j.state==='pending'&&Date.now()<Date.parse(j.expires)+86400000){
    const live=!expired&&j.healthy&&j.receiver;
    html='<h3>Binance Pay · USDT</h3>'+(live?
    '<p>'+t('حوّل داخل باينانس فقط. انسخ المبلغ كامل بالكسور، من غير تقريب أو سحب على شبكة.','Use an internal Binance transfer only. Copy the exact amount. Do not round or use an on-chain withdrawal.')+'</p>'+
    copyRow('Binance ID',j.receiver)+copyRow('USDT',j.usdt)+'<p>'+t('صالحة لحد ','Valid until ')+E(new Date(j.expires).toLocaleString())+'</p>':
    '<p>'+t('التحويل غير متاح دلوقتي. ما تحوّلش أي مبلغ.','Do not transfer now. Payment is unavailable.')+'</p>'+retry)+
    '<p>'+t('لو حوّلت، راجع رقم العملية قبل إرساله. بيتسجل مرة واحدة.','Already transferred? Double-check the transaction ID. It can be submitted once.')+'</p>'+
    field('reference',t('رقم العملية من باينانس','Binance transaction ID'),t('تحقق من التحويل','Verify payment'))+help;
    if(live)payTimer=setTimeout(()=>{if(box.isConnected){box.querySelectorAll('.pay-value').forEach(x=>x.remove());box.querySelector('p').textContent=t('انتهت الفاتورة. ما تحوّلش.','Expired. Do not transfer.')}},Math.max(0,Date.parse(j.expires)-Date.now()));
       }else if(j.state==='review'&&(j.manual||j.match==='manual_review')){
     html='<h3>'+t('تم تسجيل رقم العملية','Transaction reference received')+'</h3><p>'+t('الطلب بانتظار مراجعة الإدارة وتأكيده يدويًا. لا ترسل أي دفعة أخرى.','Your order is awaiting administrator approval. Do not send another payment.')+'</p>'+retry+help;
}else if(['review','settling'].includes(j.state)&&(j.state==='settling'||['awaiting_transfer','settling','waiting'].includes(j.match))&&Date.now()<Date.parse(j.expires)+86400000){
    html='<h3>'+t('جاري التحقق من التحويل','Verifying transfer')+'</h3><p>'+t('الحالة بتتحدّث تلقائيًا. ممكن تاخد دقايق. مش محتاج تبعت سكرين.','Status refreshes automatically. Allow a few minutes. No screenshot needed.')+' '+caution+'</p>'+retry+help;
    payTimer=setTimeout(()=>run(),20000);
   }else html='<p>'+t('الدفع غير مؤكد. ما تحوّلش دلوقتي وراجع الدعم برقم طلبك.','Payment is unconfirmed. Do not transfer. Contact support with your order ID.')+'</p>'+retry+help;
   box.innerHTML=html;
  }catch{box.innerHTML='<p>'+t('تعذر تحميل الفاتورة. ما تحوّلش قبل ظهور بياناتها. جرّب تاني أو سجّل الدخول بنفس الحساب.','Invoice unavailable. Do not transfer. Retry or sign in with the same account.')+' '+caution+'</p>'+retry+help}
  finally{lock=false;box.removeAttribute('aria-busy')}
 }
 box.onclick=e=>{if(e.target.closest('[data-check]'))return run()};
 box.onsubmit=e=>{e.preventDefault();const input=e.target.querySelector('input');if(input.value.trim().length<2)return;run(input.name==='name'?'create':'reference',{[input.name]:input.value.trim()})};
 run();
}
const panel='<section id="msBinance" class="pay-box" aria-live="polite">'+t('الطلب في انتظار تأكيد الدفع. بنراجع الفاتورة…','Loading invoice…')+'</section>';
function resumeInvoice(){
 let id=new URLSearchParams(location.search).get('pay');
 if(!id&&!read().length)try{id=localStorage.getItem('msActiveInvoice')}catch{}
 if(!id||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(id))return false;
 root.innerHTML='<section class="account-panel cart-success"><h2>'+t('فاتورة باينانس','Binance invoice')+'</h2>'+paymentReference(id)+orderTracking(id)+panel+'<a href="track.html#order='+id+'">'+t('متابعة الطلب','Track order')+'</a> · <a href="index.html#products">'+t('المتجر','Store')+'</a> · <a href="cart.html?back=1">'+t('السلة','Cart')+'</a></section>';
 binancePay(id,C.guestReceipts().find(x=>x.cartId===id)?.token);return true;
}

function installSteps(form,q,items){
 const layout=root.querySelector('.cart-layout');
 const panel=form.parentElement;
 const summary=panel.querySelector('.cart-summary');
 const progress=document.querySelector('.cart-progress');
 const next=document.createElement('button');
 next.type='button';next.className='primary full flow-next';
 next.textContent=t('كمّل لبياناتك والدفع','Continue to contact & payment');
 panel.insertBefore(next,form);
 const waSummary=q.items.map(x=>'• '+x.product+' — '+x.plan+' × '+x.quantity+' ('+money(x.amount_piasters)+')').join('\n');
 const waExpressMsg=t('أهلًا ماستر ستور، أرغب في طلب محتويات السلة مباشرة:\n','Hi Master Store, I would like to order my cart directly:\n')+waSummary+'\n'+t('الإجمالي: ','Total: ')+money(q.amount_piasters)+'\n'+t('ممكن بيانات الدفع (إنستاباي / محفظة كاش) ووقت التفعيل؟','Please share payment details and activation time.');
 const waExpress=document.createElement('a');
 waExpress.className='cart-wa-express';
 waExpress.href=wa(waExpressMsg);
 waExpress.target='_blank';
 waExpress.rel='noopener noreferrer';
 waExpress.innerHTML='<img src="/master/logos/whatsapp.svg" width="18" height="18" alt=""><span>'+t('أو اطلب السلة فوراً على واتساب','Or order this cart directly on WhatsApp')+'</span>';
 panel.insertBefore(waExpress,form);
 const contact=document.createElement('div');
 contact.className='flow-contact';
 const error=form.querySelector('#cartError');
 while(form.firstChild&&form.firstChild!==error)contact.append(form.firstChild);
 form.prepend(contact);
 const final=document.createElement('div');
 final.className='flow-final';
 final.setAttribute('data-no-translate','true');
 contact.after(final);
 const back=document.createElement('button');
 back.type='button';back.className='flow-back';
 form.prepend(back);
 const review=document.createElement('button');
 review.type='button';review.className='primary full';
 review.textContent=t('راجع الطلب قبل التأكيد','Review order');
 contact.append(review);
 const waStep2=waExpress.cloneNode(true);
 contact.append(waStep2);
 const submit=form.querySelector('button[type=submit]');
 const foot=submit.nextElementSibling;
 const input=(key)=>form.elements.namedItem(key);
 const payment=()=>form.querySelector('input[name=payment]:checked')?.value;
 const fields=['name','phone','email'];
 function validate(){
   for(const key of fields){
     const el=input(key);
     el.value=el.value.trim();
     el.setCustomValidity('');
   }
   if(!form.reportValidity())return false;
   const phone=input('phone');
   if(phone.value.replace(/[^0-9٠-٩۰-۹]/g,'').length<5){
     phone.setCustomValidity(t('اكتب رقم واتساب صحيح.','Enter a valid WhatsApp number.'));
     phone.reportValidity();return false;
   }
   return !!payment();
 }
 input('phone').addEventListener('input',()=>input('phone').setCustomValidity(''));
 let reviewed;
 const currentDetails=()=>JSON.stringify([...fields.map(key=>input(key).value),payment()]);
 function reviewOrder(){
   reviewed=currentDetails();
   const method=payment();
   const wallet=method==='wallet';
   const row=(key,value)=>'<div><dt>'+E(key)+'</dt><dd dir="auto">'+E(value)+'</dd></div>';
   const products=q.items.map(x=>'<article><bdi>'+E(x.product)+' × '+x.quantity+'</bdi><strong>'+money(x.amount_piasters)+'</strong><small>'+E(window.MasterLocale?.catalogText(x.plan,'planName',x.product_id,true)||x.plan)+'</small></article>').join('');
   final.innerHTML='<h2>'+t('راجع طلبك','Review your order')+'</h2>'+products+
    '<dl>'+row(t('الاسم','Name'),input('name').value)+row(t('واتساب','WhatsApp'),input('phone').value)+row(t('الإيميل','Email'),input('email').value)+row(t('الدفع','Payment'),wallet?t('رصيد المتجر','Store balance'):label(method))+'</dl>';
   const totals=summary.cloneNode(true);totals.hidden=false;final.append(totals);
   const instruction=document.createElement('p');
   instruction.className='cart-payment-helper';
   instruction.textContent=form.querySelector('#cartPaymentHelp').textContent;
   final.append(instruction);
   submit.textContent=wallet?t('ادفع من رصيدك','Pay from balance')+' · '+money(q.amount_piasters):t('تأكيد وإرسال الطلب','Confirm and submit order');
   foot.textContent=wallet?t('هيتخصم الإجمالي من رصيدك بمجرد التأكيد.','Your balance will be charged on confirmation.'):t('إرسال الطلب لا يعني إتمام الدفع.','Submitting the order does not complete payment.');
 }
 function show(step,move=true){activeStep=step;
   if(busy&&move)return;
   layout.dataset.step=String(step);
   bar.hidden=step!==1;
   for(const child of panel.children)child.hidden=child===form?step===1:step!==1;
   layout.querySelector('.cart-items-panel').hidden=step!==1;
   contact.hidden=step!==2;
   final.hidden=submit.hidden=foot.hidden=step!==3;
   back.textContent=step===3?t('تعديل بياناتك أو وسيلة الدفع','Edit contact or payment'):t('رجوع للسلة','Back to cart');
   error.textContent='';
   if(step===3)reviewOrder();
   progress?.querySelectorAll('li').forEach((li,i)=>{
     if(i+1===step)li.setAttribute('aria-current','step');
     else li.removeAttribute('aria-current');
     li.classList.toggle('complete',i+1<step);
   });
   if(move){
     const heading=step===1?layout.querySelector('h2'):step===2?contact.querySelector('h3'):final.querySelector('h2');
     heading.tabIndex=-1;
     heading.focus({preventScroll:true});
     (progress||layout).scrollIntoView({block:'start',behavior:'instant'});
   }
 }
 const bar=document.createElement('div');
 bar.className='mobile-order-bar cart-review-bar';
 bar.innerHTML='<div><small>'+t('الإجمالي','Total')+'</small><strong>'+money(q.amount_piasters)+'</strong></div><button type="button" class="primary">'+t('كمّل الطلب','Continue')+'</button>';
 root.append(bar);
 bar.querySelector('button').onclick=next.onclick=()=>show(2);
 back.onclick=()=>show(layout.dataset.step==='3'?2:1);
 review.onclick=()=>{if(validate())show(3);};
 form.onsubmit=event=>{
   event.preventDefault();
   if(busy)return;
   if(layout.dataset.step!=='3'){if(validate())show(3);return;}
   if(event.submitter!==submit)return;
   if(reviewed!==currentDetails()){show(2);return;}
   if(JSON.stringify(read())!==JSON.stringify(items)){render({priceChanged:true});return;}
   checkout(event);
 };
 root.querySelectorAll('.cart-qty').forEach(qty=>{
   const box=document.createElement('span');
   box.className='flow-quantity';
   qty.after(box);
   box.append(qty);
   for(const delta of [-1,1]){
     const button=document.createElement('button');
     button.type='button';
     button.textContent=delta===1?'+':'−';
     button.setAttribute('aria-label',delta===1?t('زود العدد','Increase quantity'):t('قلل العدد','Decrease quantity'));
     button.disabled=delta===1?+qty.value>=+qty.max:+qty.value<=1;
     button.onclick=()=>{
       if(busy||!qty.isConnected)return;
       qty.value=String(+qty.value+delta);
       qty.dispatchEvent(new Event('change',{bubbles:true}));
     };
     if(delta===1)box.append(button);else box.prepend(button);
   }
 });
 show(Math.min(3,Math.max(1,activeStep||1)),false);
}

const rewards=window.MasterRewards;
let promo=rewards?.referral()||'';
async function render({priceChanged=false}={}){
 if(!location.search.includes('back=1')&&resumeInvoice())return;
 
 const previousForm=root.querySelector('#cartCheckout');if(previousForm)checkoutDraft={name:previousForm.elements.name.value,phone:previousForm.elements.phone.value,email:previousForm.elements.email.value,payment:previousForm.querySelector('[name=payment]:checked')?.value};
 const current=++version,items=read();quote=null;
 if(!items.length){root.innerHTML='<section class="account-panel cart-empty-state"><h2>'+t('سلتك لسه فاضية','Your cart is empty')+'</h2><a class="primary" href="index.html#products">'+t('اختار اشتراكاتك','Browse subscriptions')+'</a></section>';return;}
 root.innerHTML='<p role="status">'+t('بنراجع الأسعار والخصم…','Checking prices and discount…')+'</p>';
 try{
 await window.MasterCatalogReady;
 const keepStep=preserveStepOnce;preserveStepOnce=false;if(!keepStep)activeStep=1;
 const activeProbe=probeOverride;probeOverride=null;
 if(activeProbe?.valid?.length){items.splice(0,items.length,...activeProbe.valid);}
 let [q,u]=await Promise.all([C.unwrap(C.client.rpc('master_store_quote_cart',{items})),C.user()]);if(current!==version)return;let rewardMode=false,warning='';
 if(u&&rewards){
  try{const offer=await rewards.rpc('quote',{items,code:promo});if(!offer.disabled){q=offer;rewardMode=true;}}
  catch(err){
   if(promo){
    warning=t("كود الإحالة غير صالح. الخصومات بتتحسب تلقائيًا.","Invalid referral code. Discounts apply automatically.");
    promo='';rewards.remember('');
    try{const fallback=await rewards.rpc('quote',{items,code:''});if(!fallback.disabled){q=fallback;rewardMode=true;}}catch{}
   }
  }
 }
 if(current!==version)return;quote=q;user=u;balance=0;
 if(u){const w=await C.unwrap(C.client.from('master_store_wallets').select('balance_piasters').eq('user_id',u.id).maybeSingle());if(current!==version)return;balance=w?.balance_piasters||0;}
 const p={...(S.getProfile()||{}),...(checkoutDraft||{})};
 const market=S.getMarket();
 const marketDefaults={EG:'InstaPay',SA:'Barq',JO:'CliQ',IQ:'Zain Cash',SY:'Sham Cash'};
 const preferredDefault=marketDefaults[market.code]||(market.currency==='EGP'?'InstaPay':binance);
 const defaultPayment=window.MasterPayments.some(x=>x.name===preferredDefault)?preferredDefault:window.MasterPayments[0]?.name;
 const savedPayment=checkoutDraft?.payment,validPayment=window.MasterPayments.some(x=>x.name===savedPayment)||(savedPayment==='wallet'&&u&&balance>=q.amount_piasters);const chosenPayment=validPayment?savedPayment:defaultPayment;
 const localEstimate=market.currency!=='EGP'?' <small class="cart-total-estimate">(≈ '+E(S.money(q.amount_piasters/100))+')</small>':'';
 root.innerHTML='<div class="cart-layout"><section class="account-panel cart-items-panel"><h2>'+t('اشتراكاتك','Your subscriptions')+'</h2><p class="cart-section-caption">'+t('راجع الباقات والكمية قبل ما تكمل.','Review plans and quantities before continuing.')+'</p>'+q.items.map(x=>'<article class="cart-line"><div class="cart-product-info">'+cartLogo(x.product_id,x.product)+'<div class="cart-product-copy"><a href="product.html?id='+encodeURIComponent(x.product_id)+'&amp;plan='+x.plan_index+'"><b>'+E(x.product)+'</b></a><p>'+E(window.MasterLocale?.catalogText(x.plan,'planName',x.product_id,true)||x.plan)+'</p><div class="cart-unit-price">'+cartUnitPrice(x)+'<small class="cart-unit-quantity"> × '+x.quantity+'</small></div></div></div><div class="cart-line-controls"><div class="flow-qty-field">'+t('العدد','Quantity')+' <input aria-label="'+E(t('عدد ' ,'Quantity: ')+x.product)+'" class="cart-qty" type="number" inputmode="numeric" min="1" max="'+(x.max_quantity||5)+'" value="'+x.quantity+'" data-product="'+E(x.product_id)+'" data-plan="'+x.plan_index+'"></div><button class="ghost cart-remove" type="button" aria-label="'+E(t('حذف ','Remove ')+x.product)+'" data-product="'+E(x.product_id)+'" data-plan="'+x.plan_index+'">'+t('حذف','Remove')+'</button><strong class="cart-line-total">'+money(x.amount_piasters)+'</strong></div></article>').join('')+'<a href="index.html#products">'+t('＋ ضيف اشتراك تاني','＋ Add another subscription')+'</a></section><section class="account-panel"><h2>'+t('ملخص الطلب','Order summary')+'</h2><p class="cart-section-caption">'+t('الإجمالي بعد الخصم المتاح.','Total after applicable discount.')+'</p><div class="cart-summary"><p>'+t('قبل الخصم','Subtotal')+' <b>'+money(q.subtotal_piasters)+'</b></p><p class="cart-saving">'+(q.discount_reason==='renewal'?t('خصم الشهر الرابع على التجديدات المؤهلة','Fourth month on eligible renewals'):t('خصم الكمية','Quantity discount'))+' '+q.discount_percent+'% <b>− '+money(q.discount_piasters)+'</b></p><p class="cart-total">'+t('الإجمالي','Total')+' <b>'+money(q.amount_piasters)+localEstimate+'</b></p></div><p class="cart-discount-rules">'+t('خصم ١٠٪ على إجمالي طلب فيه ٤ حسابات أو أكتر، أو على الشهر الرابع لنفس الباقة بعد ٣ شهور مدفوعة متتالية بنفس حساب الموقع. الخصمين مش بيتجمعوا.','10% off the whole order with 4 or more accounts, or off the fourth month after 3 consecutive paid months on the same plan and store account. Discounts do not stack.')+'</p><small>'+t('الإجمالي بالجنيه المصري. فاتورة باينانس بتحدد مبلغ USDT عند الطلب.','Totals are in EGP. Your Binance invoice shows the exact USDT amount.')+'</small><form id="cartCheckout" tabindex="-1"><h3>'+t('بيانات التواصل والدفع','Contact and payment')+'</h3><label>'+t('الاسم','Name')+'<input name="name" autocomplete="name" required maxlength="80" value="'+E(p.name)+'"></label><label>'+t('رقم واتساب','WhatsApp number')+'<input type="tel" inputmode="tel" name="phone" autocomplete="tel" required minlength="5" maxlength="30" value="'+E(p.phone)+'"></label><label>'+t('الإيميل','Email')+'<input type="email" name="email" autocomplete="email" required maxlength="120" value="'+E(checkoutDraft?p.email:(p.email||u?.email||''))+'"></label><fieldset><legend>'+t('وسيلة الدفع','Payment method')+'</legend><div class="checkout-payment-grid">'+window.MasterPayments.map((x,i)=>'<label class="checkout-payment"><input type="radio" name="payment" value="'+E(x.name)+'" '+(x.name===chosenPayment?'checked':'')+' required><img src="'+x.logo+'" alt="" width="52" height="36"><span>'+E(label(x.name))+'</span></label>').join('')+(u?'<label class="checkout-payment"><input type="radio" name="payment" value="wallet" '+(chosenPayment==='wallet'?'checked ':'')+(balance<q.amount_piasters?'disabled':'')+'><span>'+t('رصيد المتجر','Store balance')+' — '+money(balance)+'</span></label>':'')+'</div><p class="cart-payment-helper" id="cartPaymentHelp" role="status"></p></fieldset>'+(!u?'<p><a href="account.html">'+t('تقدر تكمّل كضيف، أو سجّل الدخول لو عايز تستخدم رصيدك أو كود خصم.','You can check out as a guest, or sign in to use your balance or a promo code.')+'</a></p>':'')+'<p id="cartError" role="alert" tabindex="-1"></p><button class="primary full cart-submit" type="submit">'+t('إرسال الطلب','Submit order')+'</button><small>'+t('راجع وسيلة الدفع قبل تأكيد الطلب.','Review your payment method before confirming.')+'</small></form></section></div>';
 root.querySelectorAll('.cart-product-logo').forEach(img=>{img.addEventListener('error',()=>{if(!img.dataset.retried){img.dataset.retried='1';img.src=img.dataset.logoFallback;}else if(!img.dataset.finalFallback){img.dataset.finalFallback='1';img.src='master-store-logo.png';}else img.hidden=true;});});
 const paymentHelp=root.querySelector('#cartPaymentHelp');
 function updatePaymentHelp(){
   if(!paymentHelp)return;
   const selected=root.querySelector('input[name=payment]:checked')?.value;
   const wallet=selected==='wallet';
   paymentHelp.textContent=wallet?t('الدفع من رصيدك عند تأكيد الطلب.','Wallet balance deducted on confirmation.'):selected===binance?t('فحص تلقائي برقم عملية Binance Pay بدون سكرين. استنى بيانات الفاتورة قبل التحويل.','Automatic Binance Pay verification by transfer ID. Wait for your invoice before paying.'):numbers[selected]?t('بعد تسجيل الطلب هيظهر رقم التحويل. حوّل وابعت صورة الإيصال على واتساب.','After checkout, transfer to the displayed number and attach your receipt on WhatsApp.'):t('اطلب بيانات التحويل من الدعم وبعد الدفع ابعت صورة الإيصال على واتساب.','Get payment details from support, then send your receipt on WhatsApp.');
 }
 root.querySelectorAll('input[name=payment]').forEach(input=>input.addEventListener('change',updatePaymentHelp));
 updatePaymentHelp();
 root.querySelectorAll('.cart-qty').forEach(input=>input.onchange=()=>{const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>Number(input.max)){input.value=items.find(x=>x.product_id===input.dataset.product&&x.plan_index===+input.dataset.plan)?.quantity||1;return;}write(items.map(x=>x.product_id===input.dataset.product&&x.plan_index===+input.dataset.plan?{...x,quantity:n}:x));requestId=crypto.randomUUID();render();});
 root.querySelectorAll('.cart-remove').forEach(b=>b.onclick=()=>{write(items.filter(x=>!(x.product_id===b.dataset.product&&x.plan_index===+b.dataset.plan)));requestId=crypto.randomUUID();render();});
 if(rewards||warning){
  const box=document.createElement('div');box.className='rw';
  const summary=root.querySelector('.cart-summary');summary.before(box);
  if(warning)box.innerHTML='<p role="alert">'+E(warning)+'</p>';
  if(!u)box.innerHTML='<a href="account.html">'+t('سجّل الدخول لاستخدام كود الإحالة','Sign in to use a referral code')+'</a>';
  if(u&&rewards){
   if(q.promo){
    const line=document.createElement('p');line.textContent=(q.referral?t('إحالة بدون خصم إضافي','Referral without extra discount'):t('كوبون','Coupon'))+' · '+q.promo;
    summary.prepend(line);
   }
   box.innerHTML+='<form><label>'+t('كود إحالة','Referral code')+'<input dir="ltr" maxlength="32" required name="code" value="'+E(promo)+'" '+(promo?'readonly':'')+'></label><button>'+(promo?t('إزالة','Remove'):t('تطبيق','Apply'))+'</button></form><small>'+t('الإحالة مش بتضيف خصم.','Referrals do not add a discount.')+'</small>';
   box.querySelector('form').onsubmit=e=>{
    e.preventDefault();if(busy)return;
    promo=promo?'':e.target.elements.code.value.trim().toUpperCase();
    rewards.remember(promo.startsWith('REF-')?promo:'');render();
   };
  }
 }
 q.rewardMode=rewardMode;
 const form=root.querySelector('#cartCheckout');
 installSteps(form,q,items);
 window.MasterFunnel?.mark('cart_ready');
 if(priceChanged){
   const note=document.createElement('p');
   note.className='cart-price-update';note.tabIndex=-1;note.setAttribute('role','status');
   note.textContent=t('السعر اتحدّث. راجع الإجمالي الجديد قبل ما تأكد الطلب تاني.','The price changed. Review the updated total before confirming again.');
   root.querySelector('.cart-summary').before(note);
   note.focus();
 }
 }catch(error){
  if(current!==version)return;
  const allItems=read();
  const itemName=it=>{
   const p=window.MasterCatalog?.getProduct(it.product_id),pl=p?.plans?.[it.plan_index];
   const pn=p?(window.MasterLocale?.catalogText(p.name,'name',p.id)||p.name):it.product_id;
   const pln=pl?(window.MasterLocale?.catalogText(pl.name,'planName',p.id)||pl.name):'#'+(it.plan_index+1);
   return pn+(pln?' — '+pln:'');
  };
  if(allItems.length>1){
   try{
    const probes=await Promise.allSettled(allItems.map(it=>C.unwrap(C.client.rpc('master_store_quote_cart',{items:[it]}))));
    if(current!==version)return;
    const valid=[],invalid=[];
    allItems.forEach((it,i)=>{if(probes[i].status==='fulfilled')valid.push(it);else invalid.push({item:it,error:probes[i].reason});});
    if(valid.length&&invalid.length){
     probeOverride={valid};
     preserveStepOnce=true;
     const expectedVersion=version+1;
     await render();
     if(version!==expectedVersion)return;
     const layout=root.querySelector('.cart-layout');
     if(layout){
      const box=document.createElement('section');
      box.className='account-panel cart-probe-warning';
      box.setAttribute('role','alert');
      box.innerHTML='<strong>'+E(t('بعض العناصر في السلة غير متاحة حاليًا وتم استبعادها مؤقتًا من الإجمالي:','Some items in your cart are currently unavailable and were excluded from the quote:'))+'</strong><ul>'+invalid.map((x,i)=>'<li><span>'+E(itemName(x.item))+' <small>('+E(C.errorText(x.error))+')</small></span><button type="button" class="ghost-btn" data-drop-invalid="'+i+'">'+E(t('إزالة من السلة','Remove from cart'))+'</button></li>').join('')+'</ul>'+(invalid.length>1?'<button type="button" class="primary" id="dropAllInvalid">'+E(t('إزالة كل العناصر غير المتاحة','Remove all unavailable items'))+'</button>':'');
      box.onclick=e=>{
       const btn=e.target.closest('[data-drop-invalid]');
       if(btn){
        const target=invalid[Number(btn.dataset.dropInvalid)]?.item;
        if(!target)return;
        write(read().filter(x=>!(x.product_id===target.product_id&&x.plan_index===target.plan_index)));
        render();
       }else if(e.target.id==='dropAllInvalid'){
        write(read().filter(x=>!invalid.some(y=>y.item.product_id===x.product_id&&y.item.plan_index===x.plan_index)));
        render();
       }
      };
      layout.parentElement.insertBefore(box,layout);
      const f=layout.querySelector('form');
      if(f)f.addEventListener('submit',ev=>{
       const remaining=read().some(x=>invalid.some(y=>y.item.product_id===x.product_id&&y.item.plan_index===x.plan_index));
       if(remaining){
        ev.preventDefault();ev.stopImmediatePropagation();
        const errEl=f.querySelector('#cartError');
        if(errEl){errEl.textContent=t('احذف العنصر غير المتاح من التنبيه أعلاه أولًا لتأكيد الطلب.','Remove the unavailable item(s) shown above before submitting your order.');errEl.hidden=false;}
        box.scrollIntoView({behavior:'smooth',block:'nearest'});
       }
      },true);
     }
     return;
    }
   }catch{}
  }
  const listHtml=allItems.length?'<ul>'+allItems.map((it,i)=>'<li><span>'+E(itemName(it))+'</span><button type="button" class="ghost-btn" data-drop-single="'+i+'">'+E(t('إزالة من السلة','Remove from cart'))+'</button></li>').join('')+'</ul>':'';
  root.innerHTML='<section class="account-panel cart-probe-warning"><p role="alert">'+E(C.errorText(error))+'</p>'+listHtml+'<div class="cart-probe-actions"><button id="retryCart" class="primary">'+t('إعادة المحاولة','Retry')+'</button><button id="clearCart" class="ghost">'+t('تفريغ السلة','Clear cart')+'</button></div></section>';
  root.querySelectorAll('[data-drop-single]').forEach(btn=>{btn.onclick=()=>{const target=allItems[Number(btn.dataset.dropSingle)];if(!target)return;write(read().filter(x=>!(x.product_id===target.product_id&&x.plan_index===target.plan_index)));render();};});
  root.querySelector('#retryCart').onclick=render;
  root.querySelector('#clearCart').onclick=()=>{write([]);render();};
}
}
async function checkout(e){
 e.preventDefault();if(busy||!quote)return;
 const form=e.target,b=form.querySelector('button[type=submit]');
 const chosen=form.querySelector('[name=payment]:checked');
 if((typeof form.reportValidity==='function'&&!form.reportValidity())||!chosen)return;
 const contact={name:form.elements.name.value.trim(),phone:form.elements.phone.value.trim(),email:form.elements.email.value.trim()};
 const method=chosen.value,items=read(),q=quote,originalLabel=b.textContent;
 busy=true;window.MasterFunnel?.mark('order_submit');b.disabled=true;b.textContent=t('جارٍ إرسال الطلب…','Submitting your order…');
 root.querySelectorAll('.cart-qty,.cart-remove').forEach(x=>x.disabled=true);
 form.querySelectorAll('input,select').forEach(x=>x.disabled=true);
try{
 const signature=JSON.stringify({items,contact,method,code:q.promo||null,amount:q.amount_piasters,user:user?.id||null});
 try{const previous=JSON.parse(sessionStorage.getItem('masterStoreCheckoutAttemptV1')||'null');if(previous?.signature===signature){requestId=previous.id;receiptToken=previous.token;}else{requestId=crypto.randomUUID();receiptToken=crypto.randomUUID();sessionStorage.setItem('masterStoreCheckoutAttemptV1',JSON.stringify({signature,id:requestId,token:receiptToken}));}}catch{}
 let orders=[],id=requestId;
 let autoDelivery=[];
 if(user){const args={request_id:requestId,items,contact,method,quoted_amount:q.amount_piasters};
 const result=q.rewardMode?await rewards.rpc('checkout',{...args,code:q.promo||''}):await C.unwrap(C.client.rpc('master_store_checkout_cart',args));orders=result.orders;id=result.cart_id;
  if(method==='wallet'){
   const session=await C.client.auth.getSession();const access=session?.data?.session?.access_token;
   if(access){for(const order of orders){try{const response=await fetch('/api/toolorax-fulfill',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:JSON.stringify({order_id:order.id})});const outcome=await response.json();if(outcome.status==='delivered')autoDelivery.push({order_id:order.id,keys:outcome.delivery_payload||[]});}catch(_){/* Keep the paid order processing; fulfillment can be checked from the account page. */}}}
  }
 }
 else{const result=await C.unwrap(C.client.rpc('master_store_guest_checkout',{request_id:requestId,receipt_token:receiptToken,items,contact,method,quoted_amount:q.amount_piasters}));orders=result.orders;id=result.cart_id;try{C.saveGuestReceipt(id,receiptToken,orders.map(x=>x.id));orders.forEach(x=>S.saveOrder({...C.asLocalOrder(x),cartId:id,serverSaved:true}));}catch{/* Server receipt is already committed; never report a failed purchase because local storage is full. */}}

 if(user&&q.rewardMode){promo='';rewards.remember('');}
 window.MasterFunnel?.mark('order_recorded');
 try{sessionStorage.removeItem('masterStoreCheckoutAttemptV1');}catch{}
 try{S.saveProfile(contact);}catch{}checkoutDraft=null;
 const message=method==='wallet'?window.MasterOrderDetails.buildMessage(q,contact,method,id,true):'';
 
 activeTracking={id,token:user?null:receiptToken};
  try{write([]);}catch{}root.innerHTML='<section class="account-panel cart-success"><h2>'+t('طلبك اتسجّل عند الإدارة','Your order was submitted to the store')+'</h2><p>'+t('الإجمالي بعد الخصم: ','Total after discount: ')+money(q.amount_piasters)+'</p>'+(method===binance?panel:method==='wallet'?'<p>'+t('تم خصم الرصيد.','Balance deducted.')+'</p>'+action(wa(message),t('متابعة الطلب على واتساب','WhatsApp support')):manualPay(id,method,q.amount_piasters))+(autoDelivery.length?'<section class="account-panel"><h3>'+t('بيانات التسليم الجاهزة','Your delivered items')+'</h3>'+autoDelivery.map(x=>'<article><b>'+E(x.order_id)+'</b><pre>'+E(x.keys.join('\n\n'))+'</pre></article>').join('')+'</section>':'')+paymentReference(id)+orderTracking(id)+'<a class="ghost-btn" href="invoice.html?cart='+encodeURIComponent(id)+'">'+t('عرض الفاتورة / حفظ PDF','View invoice / Save PDF')+'</a> <a class="ghost-btn" href="delivery.html">'+t('معايا كود استلام','I have a collection code')+'</a> <a class="ghost" href="track.html#order='+encodeURIComponent(id)+'">'+t('متابعة الطلب','Track order')+'</a></section>';
 if(method===binance){try{localStorage.setItem('msActiveInvoice',id);history.replaceState(null,'','?pay='+id)}catch{}binancePay(id,user?undefined:receiptToken)}
 root.scrollIntoView?.({block:'start'});
}catch(error){
 if(/PRICE_CHANGED|REWARDS_OFF|INVALID_CODE|BETTER_QUANTITY/.test(String(error?.message||error))){
   await render({priceChanged:true});
   return;
 }
 const errNode=document.getElementById('cartError');
 if(errNode){errNode.textContent=C.errorText(error);errNode.focus?.({preventScroll:true});errNode.scrollIntoView?.({block:'center',behavior:'auto'});}
 b.disabled=false;b.textContent=originalLabel;
 root.querySelectorAll('.cart-qty,.cart-remove').forEach(x=>x.disabled=false);
 form.querySelectorAll('input,select').forEach(x=>x.disabled=false);
 const wallet=form.querySelector('input[value=wallet]');if(wallet)wallet.disabled=balance<q.amount_piasters;
}
finally{busy=false;}
}
Promise.resolve(window.MasterCatalogReady).then(render);document.addEventListener('masterstore:localechange',()=>{if(!busy){preserveStepOnce=read().length>0;render();}});document.addEventListener('masterstore:assistant-cart-add',()=>{if(!busy)render();});
})();

