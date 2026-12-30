(function(){
'use strict';
const C=window.MasterCloud,S=window.MasterStore,E=S.escapeHtml;
const t=(ar,en)=>document.documentElement.lang==='ar'?ar:en;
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
  const el=document.createElement('section');el.className='rw';el.id='rewards';
  el.innerHTML='<h2>'+t('مكافآتي','My rewards')+'</h2>'+tiles([
   [t('نقاط بانتظار التحويل','Points awaiting conversion'),a.points],
   [t('قيمة المكافآت قيد المراجعة','Rewards under review'),money(a.pending)],
   [t('أضيف للمحفظة','Credited to wallet'),money(a.paid)],
   [t('إجمالي الكاش باك','Total cashback'),money(a.cash)],
   [t('إجمالي العمولات','Total commissions'),money(a.commission)]])+
   '<p>'+t('تُحسب المكافآت على كل بند مكتمل بعد الخصم، وتُضاف قيمتها للمحفظة بعد موافقة الإدارة.','Rewards are calculated per completed item after discounts and credited to your wallet after approval.')+'</p>'+
   (x.active?'<p>'+t('كاش باك '+x.cashback+'٪ · '+x.points+' نقطة لكل ١٠٠ ج · قيمة النقطة '+x.value_pt+' قرش',x.cashback+'% cashback · '+x.points+' points per EGP 100 · '+x.value_pt+' piasters per point')+'</p>':'')+
   (x.code?'<label>'+t('رابط الإحالة · عمولة '+x.commission+'٪ على أول طلب يستخدم كودك لكل حساب','Referral link · '+x.commission+'% commission on the first order using your code per account')+'<input dir="ltr" readonly value="'+E(location.origin+'/?ref='+x.code)+'"></label><button type="button">'+t('نسخ الرابط','Copy link')+'</button>':'');
  anchor.after(el);
  const btn=el.querySelector('button');
  if(btn)btn.onclick=async()=>{const input=el.querySelector('input');try{await navigator.clipboard.writeText(input.value);btn.textContent=t('تم النسخ','Copied');}catch{input.select();}};
 }catch{}
}
function admin(root){
 const el=document.createElement('details');el.className='rw';el.id='sales';
 el.innerHTML='<summary>تحليل المبيعات والمكافآت</summary><div class="rw-body"></div>';
 root.querySelector('.crm-heading').after(el);
 const body=el.querySelector('.rw-body');let days=30,lock=false;
 const number=(name,label,value,max=100)=>'<label>'+label+'<input required type="number" min="0" max="'+max+'" step="1" name="'+name+'" value="'+value+'"></label>';
 async function draw(){
  const x=await rpc('report',{days}),s=x.stats,c=x.config;
  if(!el.isConnected)return;
  body.innerHTML='<label>فترة إنشاء طلبات الموقع بتوقيت القاهرة<select id="rw-days">'+[1,7,30,90,365].map(n=>'<option value="'+n+'" '+(days===n?'selected':'')+'>'+(n===1?'اليوم':'آخر '+n+' يوم')+'</option>').join('')+'</select></label>'+
   tiles([['مبيعات البنود المكتملة',money(s.sales)],['الطلبات',s.orders],['مكتملة بالكامل',s.completed],['قيد الانتظار أو التنفيذ',s.waiting],['الوحدات المباعة',s.qty],['الخصومات على البنود المكتملة',money(s.discount)]])+
   '<h3>الأعلى مبيعًا حسب الإيراد</h3>'+ (x.top.map(z=>'<p class="rw-row"><bdi>'+E(z.product)+'</bdi><span>'+z.qty+' وحدة · '+money(z.amount)+'</span></p>').join('')||'<p>لا توجد مبيعات مكتملة في الفترة المختارة.</p>')+
   '<h3>إعدادات المكافآت · '+(c.active?'مفعّلة':'متوقفة')+'</h3><p>تسري على طلبات الحساب الجديدة فقط. تُحسب النقاط لكل ١٠٠ جنيه كاملة من كل بند بعد الخصم. صرف المكافآت يدوي للمحفظة.</p>'+
   '<form data-action="configure">'+number('cashback','كاش باك ٪',c.cashback)+number('commission','عمولة إحالة ٪',c.commission)+number('points','نقاط لكل ١٠٠ ج',c.points,10000)+number('value_pt','قيمة النقطة بالقرش',c.value_pt,10000)+
   '<label><input name="active" type="checkbox" '+(c.active?'checked':'')+'> تفعيل المكافآت والكوبونات</label><button>حفظ الإعدادات</button></form>'+
   '<h3>أكواد الخصم</h3><p>كود واحد لكل طلب، ومرة واحدة لكل حساب لكل كود. يُطبّق الخصم الأعلى بين الكوبون وخصم الكمية. الأكواد تظل متاحة حتى إيقافها.</p>'+
   '<form data-action="create"><label>الكود<input name="code" dir="ltr" required minlength="4" maxlength="32" pattern="[A-Za-z0-9_\\-]{4,32}" placeholder="SAVE10"></label><label>نسبة الخصم ٪<input name="percent" required min="1" max="99" type="number"></label><button>إنشاء كود</button></form>'+
   x.codes.map(z=>'<div class="rw-row"><bdi>'+E(z.code)+'</bdi><span>'+z.percent+'٪ · '+z.uses+' استخدام</span><button data-code="'+E(z.code)+'" data-enable="'+(!z.active)+'">'+(z.active?'إيقاف':'تشغيل')+'</button></div>').join('')+
   '<h3>مكافآت بانتظار الاعتماد · كل الفترات</h3><p>أقدم ١٠٠ مكافأة لطلبات مكتملة. راجع الطلب والمستفيد قبل الصرف.</p>'+
   (x.queue.map((z,i)=>'<article><bdi>'+E(z.product)+'</bdi> · '+money(z.amount_piasters)+'<p>الطلب <bdi>'+E(z.oid)+'</bdi></p><p>المستفيد <bdi>'+E(z.buyer)+'</bdi></p><p>نقاط '+z.points+' بقيمة '+money(z.point_money)+' · كاش باك '+money(z.cashback)+' · عمولة '+money(z.commission)+'</p><button data-pay="'+i+'">إضافة '+money(z.cashback+z.point_money+z.commission)+' للمحفظة</button></article>').join('')||'<p>لا توجد مكافآت معلّقة.</p>');
  body.querySelector('select').onchange=e=>{days=+e.target.value;run();};
  body.querySelectorAll('form').forEach(f=>f.onsubmit=e=>{
   e.preventDefault();const p=Object.fromEntries(new FormData(f));
   if(f.dataset.action==='configure'){
    p.active=f.elements.active.checked;
    if((+p.points===0)!==(+p.value_pt===0)||(+p.commission + +p.cashback)*100+p.points*p.value_pt>10000)return alert('راجع قيمة النقاط والنسب. مجموع المكافآت لا يمكن أن يتجاوز قيمة البند.');
    if(!confirm(p.active?'تفعيل القواعد والأكواد للطلبات الجديدة؟':'إيقاف المكافآت والأكواد للطلبات الجديدة؟'))return;
   }else if(!confirm('إنشاء كود '+p.code+' بخصم '+p.percent+'٪؟'))return;
   run(f.dataset.action,p);
  });
  body.querySelectorAll('[data-code]').forEach(b=>b.onclick=()=>{if(confirm(b.textContent+' الكود '+b.dataset.code+'؟'))run('toggle',{code:b.dataset.code,active:b.dataset.enable==='true'});});
  body.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>{const z=x.queue[b.dataset.pay];if(confirm(b.textContent+' للمستفيد '+z.buyer+'؟'))run('pay',{id:z.id});});
 }
 async function run(action,payload){
  if(lock)return;lock=true;body.inert=true;
  try{if(action)await rpc(action,payload);await draw();}
  catch{body.innerHTML='<p role="alert">تعذر إتمام العملية. راجع القيم وحدّث البيانات قبل إعادة المحاولة.</p><button>تحديث</button>';body.querySelector('button').onclick=()=>run();}
  finally{body.inert=false;lock=false;}
 }
 el.ontoggle=()=>{if(el.open)run();};
 if(location.hash==='#sales'){el.open=true;el.scrollIntoView();}
}
window.MasterRewards={admin,member,rpc,referral,remember};
})();
