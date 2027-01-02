(function(){
'use strict';
const C=window.MasterCloud,S=window.MasterStore,E=S.escapeHtml;
const t=(ar,en)=>{const l=window.MasterLocale?.getState?.().language;return l?l==='en'?en:ar:document.documentElement.lang==='en'?en:ar;};
const money=n=>S.formatCurrency(Number(n)/100,'EGP');
const rpc=(action,payload={})=>C.unwrap(C.client.rpc('ms_rewards',{action,payload}));
const key='master-referral-v1';
const referral=()=>{try{return sessionStorage.getItem(key)||'';}catch{return '';}};
function remember(code){try{if(code)sessionStorage.setItem(key,code);else sessionStorage.removeItem(key);}catch{}}
const ref=new URLSearchParams(location.search).get('ref');
if(/^REF-[A-F0-9]{16}$/.test(ref||''))remember(ref);
const tiles=list=>'<div class="rw-grid">'+list.map(([label,v])=>'<div><small>'+E(label)+'</small><b>'+E(v)+'</b></div>').join('')+'</div>';
async function member(root){
 const anchor=root.querySelector('.account-identity');
 try{
  const x=await rpc('member'),a=x.totals;
  if(!anchor?.isConnected||(!x.active&&!a.pending&&!a.paid))return;
  const old=root.querySelector('#rewards');if(old)old.remove();
  const el=document.createElement('section');el.className='rw';el.id='rewards';
  function paint(){
   el.innerHTML='<h2>'+t('مكافآتي','My rewards')+'</h2>'+tiles([
    [t('نقاط بانتظار التحويل','Points awaiting conversion'),a.points],
    [t('قيمة المكافآت قيد المراجعة','Rewards under review'),money(a.pending)],
    [t('أضيف للمحفظة','Credited to wallet'),money(a.paid)],
    [t('إجمالي الكاش باك','Total cashback'),money(a.cash)],
    [t('إجمالي العمولات','Total commissions'),money(a.commission)]])+
    '<p>'+t('تُحسب المكافآت على كل بند مكتمل بعد الخصم، وتُضاف قيمتها للمحفظة بعد موافقة الإدارة.','Rewards are calculated per completed item after discounts and credited to your wallet after approval.')+'</p>'+
    (x.active?'<p>'+t('كاش باك '+x.cashback+'٪ · '+x.points+' نقطة لكل ١٠٠ ج · قيمة النقطة '+x.value_pt+' قرش',x.cashback+'% cashback · '+x.points+' points per EGP 100 · '+x.value_pt+' piasters per point')+'</p>':'')+
    (x.code?'<label>'+t('رابط الإحالة · عمولة '+x.commission+'٪ على أول طلب يستخدم كودك لكل حساب','Referral link · '+x.commission+'% commission on the first order using your code per account')+'<input dir="ltr" readonly value="'+E(location.origin+'/?ref='+x.code)+'"></label><button type="button">'+t('نسخ الرابط','Copy link')+'</button>':'');
   const btn=el.querySelector('button');
   if(btn)btn.onclick=async()=>{const input=el.querySelector('input');try{await navigator.clipboard.writeText(input.value);btn.textContent=t('تم النسخ','Copied');}catch{input.select();}};
  }
  paint();
  anchor.after(el);
 }catch{}
}
function admin(root){
 const old=root.querySelector('#sales');if(old)old.remove();
 const el=document.createElement('details');el.className='rw';el.id='sales';
 el.innerHTML='<summary>'+t('تحليل المبيعات والمكافآت','Sales & rewards analytics')+'</summary><div class="rw-body"></div>';
 root.querySelector('.crm-heading').after(el);
 const body=el.querySelector('.rw-body');let days=30,lock=false,lastReport=null;
 const number=(name,label,value,max=100)=>'<label>'+label+'<input required type="number" min="0" max="'+max+'" step="1" name="'+name+'" value="'+value+'"></label>';
 function paint(x){
  const s=x.stats,c=x.config;
  el.querySelector('summary').textContent=t('تحليل المبيعات والمكافآت','Sales & rewards analytics');
  body.innerHTML='<label>'+t('فترة إنشاء طلبات الموقع بتوقيت القاهرة','Order period (Cairo time)')+'<select id="rw-days">'+[1,7,30,90,365].map(n=>'<option value="'+n+'" '+(days===n?'selected':'')+'>'+t(n===1?'اليوم':'آخر '+n+' يوم',n===1?'Today':'Last '+n+' days')+'</option>').join('')+'</select></label>'+
   tiles([
    [t('مبيعات البنود المكتملة','Completed items sales'),money(s.sales)],
    [t('الطلبات','Orders'),s.orders],
    [t('مكتملة بالكامل','Fully completed'),s.completed],
    [t('قيد الانتظار أو التنفيذ','Pending or processing'),s.waiting],
    [t('الوحدات المباعة','Units sold'),s.qty],
    [t('الخصومات على البنود المكتملة','Discounts on completed items'),money(s.discount)]
   ])+
   '<h3>'+t('الأعلى مبيعًا حسب الإيراد','Top products by revenue')+'</h3>'+(x.top.map(z=>'<p class="rw-row"><bdi>'+E(window.MasterLocale?.catalogText(z.product,'name')||z.product)+'</bdi><span>'+E(t(z.qty+' وحدة',z.qty+(z.qty===1?' unit':' units')))+' · '+money(z.amount)+'</span></p>').join('')||'<p>'+t('لا توجد مبيعات مكتملة في الفترة المختارة.','No completed sales in the selected period.')+'</p>')+
   '<h3>'+t('إعدادات المكافآت · '+(c.active?'مفعّلة':'متوقفة'),'Rewards settings · '+(c.active?'Active':'Paused'))+'</h3><p>'+t('تسري على طلبات الحساب الجديدة فقط. تُحسب النقاط لكل ١٠٠ جنيه كاملة من كل بند بعد الخصم. صرف المكافآت يدوي للمحفظة.','Applies to new account orders only. Points accrue per full EGP 100 per item after discounts. Wallet payouts require admin approval.')+'</p>'+
   '<form data-action="configure">'+number('cashback',t('كاش باك ٪','Cashback %'),c.cashback)+number('commission',t('عمولة إحالة ٪','Referral commission %'),c.commission)+number('points',t('نقاط لكل ١٠٠ ج','Points per EGP 100'),c.points,10000)+number('value_pt',t('قيمة النقطة بالقرش','Point value (piasters)'),c.value_pt,10000)+
   '<label><input name="active" type="checkbox" '+(c.active?'checked':'')+'> '+t('تفعيل المكافآت والكوبونات','Enable rewards & promo codes')+'</label><button>'+t('حفظ الإعدادات','Save settings')+'</button></form>'+
   '<h3>'+t('أكواد الخصم','Promo codes')+'</h3><p>'+t('كود واحد لكل طلب، ومرة واحدة لكل حساب لكل كود. يُطبّق الخصم الأعلى بين الكوبون وخصم الكمية. الأكواد تظل متاحة حتى إيقافها.','One code per order, one use per account per code. The larger of promo vs quantity discount applies. Codes stay active until paused.')+'</p>'+
   '<form data-action="create"><label>'+t('الكود','Code')+'<input name="code" dir="ltr" required minlength="4" maxlength="32" pattern="[A-Za-z0-9_\\-]{4,32}" placeholder="SAVE10"></label><label>'+t('نسبة الخصم ٪','Discount %')+'<input name="percent" required min="1" max="99" type="number"></label><button>'+t('إنشاء كود','Create code')+'</button></form>'+
   x.codes.map(z=>'<div class="rw-row"><bdi>'+E(z.code)+'</bdi><span>'+z.percent+'% · '+E(t(z.uses+' استخدام',z.uses+(z.uses===1?' use':' uses')))+'</span><button data-code="'+E(z.code)+'" data-enable="'+(!z.active)+'">'+t(z.active?'إيقاف':'تشغيل',z.active?'Pause':'Activate')+'</button></div>').join('')+
   '<h3>'+t('مكافآت بانتظار الاعتماد · كل الفترات','Rewards awaiting approval · all periods')+'</h3><p>'+t('أقدم ١٠٠ مكافأة لطلبات مكتملة. راجع الطلب والمستفيد قبل الصرف.','Oldest 100 rewards from completed orders. Verify the order and recipient before crediting.')+'</p>'+
   (x.queue.map((z,i)=>'<article><bdi>'+E(window.MasterLocale?.catalogText(z.product,'name')||z.product)+'</bdi> · '+money(z.amount_piasters)+'<p>'+t('الطلب','Order')+' <bdi>'+E(z.oid)+'</bdi></p><p>'+t('المستفيد','Recipient')+' <bdi>'+E(z.buyer)+'</bdi></p><p>'+t('نقاط '+z.points+' بقيمة '+money(z.point_money)+' · كاش باك '+money(z.cashback)+' · عمولة '+money(z.commission),z.points+' pts ('+money(z.point_money)+') · Cashback '+money(z.cashback)+' · Commission '+money(z.commission))+'</p><button data-pay="'+i+'">'+t('إضافة '+money(z.cashback+z.point_money+z.commission)+' للمحفظة','Credit '+money(z.cashback+z.point_money+z.commission)+' to wallet')+'</button></article>').join('')||'<p>'+t('لا توجد مكافآت معلّقة.','No pending rewards.')+'</p>');
  body.querySelector('select').onchange=e=>{days=+e.target.value;run();};
  body.querySelectorAll('form').forEach(f=>f.onsubmit=e=>{
   e.preventDefault();const p=Object.fromEntries(new FormData(f));
   if(f.dataset.action==='configure'){
    p.active=f.elements.active.checked;
    if((+p.points===0)!==(+p.value_pt===0)||(+p.commission + +p.cashback)*100+p.points*p.value_pt>10000)return alert(t('راجع قيمة النقاط والنسب. مجموع المكافآت لا يمكن أن يتجاوز قيمة البند.','Check point values and rates. Total rewards cannot exceed the item price.'));
    if(!confirm(t(p.active?'تفعيل القواعد والأكواد للطلبات الجديدة؟':'إيقاف المكافآت والأكواد للطلبات الجديدة؟',p.active?'Enable reward rules and promo codes for new orders?':'Pause rewards and promo codes for new orders?')))return;
   }else if(!confirm(t('إنشاء كود '+p.code+' بخصم '+p.percent+'٪؟','Create code '+p.code+' with '+p.percent+'% discount?')))return;
   run(f.dataset.action,p);
  });
  body.querySelectorAll('[data-code]').forEach(b=>b.onclick=()=>{if(confirm(b.textContent+' '+b.dataset.code+'?'))run('toggle',{code:b.dataset.code,active:b.dataset.enable==='true'});});
  body.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>{const z=x.queue[b.dataset.pay];if(confirm(b.textContent+' — '+z.buyer+'?'))run('pay',{id:z.id});});
 }
 async function draw(){
  const x=await rpc('report',{days});
  if(!el.isConnected)return;
  lastReport=x;
  paint(x);
 }
 async function run(action,payload){
  if(lock)return;lock=true;body.inert=true;
  try{if(action)await rpc(action,payload);await draw();}
  catch{body.innerHTML='<p role="alert">'+t('تعذر إتمام العملية. راجع القيم وحدّث البيانات قبل إعادة المحاولة.','Could not complete action. Check values and refresh before retrying.')+'</p><button>'+t('تحديث','Refresh')+'</button>';body.querySelector('button').onclick=()=>run();}
  finally{body.inert=false;lock=false;}
 }
 el.ontoggle=()=>{if(el.open)run();};
 document.addEventListener('masterstore:localechange',()=>{
  if(!el.isConnected)return;
  el.querySelector('summary').textContent=t('تحليل المبيعات والمكافآت','Sales & rewards analytics');
  if(el.open&&lastReport)paint(lastReport);
 });
 if(location.hash==='#sales'){el.open=true;el.scrollIntoView();}
}
window.MasterRewards={admin,member,rpc,referral,remember};
})();
