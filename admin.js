(function(){
'use strict';
const C=window.MasterCloud,S=window.MasterStore,E=S.escapeHtml,root=document.getElementById('adminContent');
const en=()=>window.MasterLocale?.getState().language==='en',t=(a,b)=>en()?b:a,money=n=>S.formatCurrency(n/100,'EGP');
const status={pending:['بانتظار المراجعة','Pending review'],approved:['معتمد','Approved'],rejected:['مرفوض','Rejected'],pending_payment:['بانتظار الدفع','Awaiting payment'],processing:['جاري التنفيذ','Processing'],completed:['تم التنفيذ','Completed'],cancelled:['ملغي','Cancelled']};
const label=s=>status[s]?.[en()?1:0]||s;
const date=s=>new Date(s).toLocaleString(en()?'en-GB':'ar-EG');
const adminParams=new URLSearchParams(location.search);
const adminTabs=['customers','orders','advanced','topups','plans','campaigns','discounts','audit','funnel'];
let data=null,tab=adminTabs.includes(adminParams.get('tab'))?adminParams.get('tab'):(adminParams.has('order')?'orders':'customers'),query=adminParams.get('order')||'',filter='all',busy=false,loadVersion=0,orderPage=0,outcomeFilter='all',inboxTotal=0,inboxLoading=false,inboxVersion=0,searchTimer;
const outcomes={unreviewed:['لم يُراجع','Unreviewed'],purchased:['اشترى','Purchased'],not_purchased:['لم يشترِ','Did not purchase'],follow_up:['يحتاج متابعة','Follow up']};
const outcomeLabel=x=>outcomes[x]?.[en()?1:0]||x;
function notify(text,error=false){const x=document.getElementById('adminMessage');if(x){x.textContent=text;x.className='account-message '+(error?'error':'success');x.hidden=false;x.scrollIntoView({block:'nearest'});}}
async function act(button,task){if(busy)return;busy=true;button.disabled=true;try{await task();await load();notify(t('تم حفظ التعديل.','Change saved.'));}catch(e){notify(C.errorText(e),true);}finally{busy=false;if(button.isConnected)button.disabled=false;}}
async function load(){
 const v=++loadVersion;
 try{
 const u=await C.user();if(v!==loadVersion)return;
 if(!u){root.innerHTML='<section class="auth-card"><h2>'+t('دخول الإدارة','Admin sign-in')+'</h2><p>'+t('سجل دخولك بحساب مالك المتجر، وبعدها افتح لوحة الإدارة.','Sign in with the store owner account, then return here.')+'</p><a class="primary" href="account.html">'+t('تسجيل الدخول','Sign in')+'</a></section>';return;}
 const snapshot=await C.unwrap(C.client.rpc('master_store_admin_snapshot'));if(v!==loadVersion)return;data=snapshot;if(tab==='orders'){await fetchInbox();if(v!==loadVersion)return;}render();
 }catch(e){if(v!==loadVersion)return;root.innerHTML='<section class="auth-card"><h2>'+t('لوحة الإدارة','Admin dashboard')+'</h2><p role="alert">'+E(C.errorText(e))+'</p><a class="primary" href="account.html">'+t('حسابي','My account')+'</a><button class="ghost-btn" id="adminRetry">'+t('إعادة المحاولة','Retry')+'</button></section>';root.querySelector('#adminRetry').onclick=load;}
}
function render(){
 const stats=data.stats;
 root.innerHTML='<nav class="admin-area-nav" aria-label="'+t('إدارة المتجر','Store administration')+'"><a href="management.html">'+t('العملاء والاشتراكات والطلبات المباشرة','Customers, subscriptions & direct orders')+'</a><span>'+t('المدفوعات والأسعار','Payments & pricing')+'</span></nav><div class="admin-heading"><div><span class="eyebrow">MASTER STORE</span><h1>'+t('إدارة المتجر','Store management')+'</h1><p>'+t('تحكم يدوي في الطلبات والأسعار والخصومات ورصيد العملاء.','Manage orders, prices, discounts and customer balances.')+'</p></div><button id="reloadAdmin" class="ghost-btn">'+t('تحديث البيانات','Refresh data')+'</button></div><div id="adminMessage" class="account-message" role="status" hidden></div><div class="admin-stats"><article><small>'+t('العملاء المسجلين','Registered customers')+'</small><b>'+Number(stats.registered_customers??data.customers?.length??0)+'</b></article><article><small>'+t('إجمالي الطلبات','Total orders')+'</small><b>'+stats.orders+'</b></article><article><small>'+t('طلبات تنتظر التنفيذ','Open orders')+'</small><b>'+stats.pending_orders+'</b></article><article><small>'+t('شحن تحت المراجعة','Pending top-ups')+'</small><b>'+stats.pending_topups+'</b></article><article><small>'+t('قيمة طلبات الموقع المكتملة','Completed website order value')+'</small><b>'+money(stats.completed_sales)+'</b></article></div><div class="admin-tabs" role="group" aria-label="'+t('أقسام الإدارة','Management sections')+'">'+[['customers','العملاء والأرصدة','Customers & balances'],['orders','الطلبات','Orders'],['advanced','مركز التحكم المتقدم','Advanced controls'],['topups','شحن الرصيد','Top-ups'],['plans','الباقات والأسعار','Plans & prices'],['campaigns','الإعلانات والبوسترات','Posters & campaigns'],['discounts','خصومات السلة','Cart discounts'],['audit','سجل التغييرات','Change log'],['funnel','مسار الشراء','Purchase funnel']].map(x=>'<button class="'+(tab===x[0]?'selected':'')+'" data-tab="'+x[0]+'" aria-pressed="'+(tab===x[0])+'">'+t(x[1],x[2])+'</button>').join('')+'</div><section class="account-panel admin-workspace"><div id="adminTools"></div><div id="adminRows"></div></section>';
 root.querySelector('#reloadAdmin').onclick=()=>{if(!busy)load();};
 root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(busy)return;clearTimeout(searchTimer);inboxVersion++;inboxLoading=false;tab=b.dataset.tab;query='';filter='all';outcomeFilter='all';orderPage=0;render();if(tab==='orders')refreshInbox();});
 tools();rows();
}
function tools(){
 const box=root.querySelector('#adminTools');
 if(['discounts','audit','campaigns','advanced','funnel'].includes(tab)){box.innerHTML='';return;}
 box.innerHTML='<div class="admin-tools"><label>'+t('بحث','Search')+'<input id="adminSearch" type="search" value="'+E(query)+'" placeholder="'+t(tab==='customers'?'اسم العميل أو البريد أو الهاتف':'اسم الخدمة، العميل، أو رقم الطلب',tab==='customers'?'Name, email or phone':'Service, customer or order ID')+'"></label>'+(['orders','topups'].includes(tab)?'<label>'+t('الحالة','Status')+'<select id="adminFilter"><option value="all">'+t('الكل','All')+'</option>'+(tab==='orders'?['pending_payment','processing','completed','cancelled']:['pending','approved','rejected']).map(x=>'<option value="'+x+'" '+(filter===x?'selected':'')+'>'+label(x)+'</option>').join('')+'</select></label>':'')+(tab==='orders'?'<label>'+t('قرار الشراء','Purchase outcome')+'<select id="adminOutcomeFilter"><option value="all">'+t('الكل','All')+'</option>'+Object.keys(outcomes).map(x=>'<option value="'+x+'" '+(outcomeFilter===x?'selected':'')+'>'+outcomeLabel(x)+'</option>').join('')+'</select></label>':'')+'</div><p class="admin-help">'+t(tab==='plans'?'السعر بالجنيه المصري. الحفظ يظهر على المتجر والسلة؛ الطلبات القديمة تحتفظ بسعرها.':tab==='customers'?'تعديل الرصيد يحتاج سببًا، وكل حركة بتظهر في محفظة العميل وسجل الإدارة.':tab==='orders'?'كل طلبات الموقع: حسابات وضيوف، قديمة وجديدة. قرار الشراء وملاحظات المتابعة داخلية، ولا تؤكد وصول الدفع ولا تخصم أو ترد رصيدًا.':'راجع التحويل فعليًا قبل اعتماد الدفع. القائمة تعرض أحدث 500 سجل.',tab==='plans'?'Prices are in EGP. Saved changes appear in the store and cart; existing orders keep their price.':tab==='customers'?'Balance changes require a reason and appear in the customer ledger and admin log.':tab==='orders'?'All website orders: accounts and guests, old and new. Internal purchase outcomes and notes do not confirm payment, debit or refund balances.':'Verify transfers before approval. Showing the latest 500 records.')+'</p>';

 if(tab==='orders'){
  // Quick filters are read-only and use the existing server-side filters.
  const shortcuts=[
   ['all','الكل','All','all','all'],
   ['pending','بانتظار الدفع','Awaiting payment','pending_payment','all'],
   ['processing','جاري التنفيذ','Processing','processing','all'],
   ['followup','يحتاج متابعة','Follow-up','all','follow_up'],
   ['unreviewed','لم يُراجع','Unreviewed','all','unreviewed']
  ];
  box.innerHTML+='<div class="admin-inbox-shortcuts" role="group" aria-label="'+t('فلاتر سريعة للطلبات','Quick order filters')+'">'+shortcuts.map(x=>'<button type="button" data-inbox-shortcut="'+x[0]+'" data-inbox-status="'+x[3]+'" data-inbox-outcome="'+x[4]+'" aria-pressed="false">'+t(x[1],x[2])+'</button>').join('')+'</div>';
  box.querySelectorAll('[data-inbox-shortcut]').forEach(button=>button.addEventListener('click',()=>{
   if(busy)return;
   clearTimeout(searchTimer);filter=button.dataset.inboxStatus;outcomeFilter=button.dataset.inboxOutcome;orderPage=0;
   const sf=box.querySelector('#adminFilter'),of=box.querySelector('#adminOutcomeFilter');
   if(sf)sf.value=filter;if(of)of.value=outcomeFilter;
   syncQuickFilters();refreshInbox();
  }));
 }
 function syncQuickFilters(){
  box.querySelectorAll('[data-inbox-shortcut]').forEach(button=>{
   const active=button.dataset.inboxStatus===filter&&button.dataset.inboxOutcome===outcomeFilter;
   button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));
  });
 }
 syncQuickFilters();
  box.querySelector('#adminSearch').oninput=e=>{query=e.target.value.slice(0,120);clearTimeout(searchTimer);if(tab==='orders'){orderPage=0;inboxVersion++;inboxLoading=true;root.querySelector('#adminRows').innerHTML='<p role="status">'+t('جاري البحث…','Searching…')+'</p>';searchTimer=setTimeout(refreshInbox,300);}else{const currentTab=tab;searchTimer=setTimeout(()=>{if(tab===currentTab&&!busy)rows();},170);}};
 box.querySelector('#adminFilter')?.addEventListener('change',e=>{filter=e.target.value;if(tab==='orders'){orderPage=0;syncQuickFilters();refreshInbox();}else rows();});
 box.querySelector('#adminOutcomeFilter')?.addEventListener('change',e=>{outcomeFilter=e.target.value;orderPage=0;syncQuickFilters();refreshInbox();});
}
async function fetchInbox(){const v=++inboxVersion;const result=await C.unwrap(C.client.rpc('master_store_order_inbox',{search_text:query,status_filter:filter,outcome_filter:outcomeFilter,page_number:orderPage}));if(v!==inboxVersion)return;data.orders=result.orders;inboxTotal=result.total;}
async function refreshInbox(){if(tab!=='orders'||!data)return;const v=++inboxVersion;inboxLoading=true;const box=root.querySelector('#adminRows');box?.setAttribute('aria-busy','true');if(box)box.innerHTML='<p role="status">'+t('جاري تحميل الطلبات…','Loading orders…')+'</p>';try{const result=await C.unwrap(C.client.rpc('master_store_order_inbox',{search_text:query,status_filter:filter,outcome_filter:outcomeFilter,page_number:orderPage}));if(v!==inboxVersion||tab!=='orders'||!data)return;data.orders=result.orders;inboxTotal=result.total;inboxLoading=false;rows();}catch(e){if(v!==inboxVersion)return;inboxLoading=false;if(box)box.innerHTML='<p role="alert">'+E(C.errorText(e))+'</p><button class="ghost-btn" id="retryInbox">'+t('إعادة المحاولة','Retry')+'</button>';box?.querySelector('#retryInbox')?.addEventListener('click',refreshInbox);}finally{if(v===inboxVersion)box?.setAttribute('aria-busy','false');}}
function matching(x){return (!query||JSON.stringify(x).toLowerCase().includes(query.toLowerCase()))&&(filter==='all'||x.status===filter);}
async function renderFunnel(box){
  box.innerHTML='<p role="status">'+t('جاري تحميل المسار…','Loading purchase funnel…')+'</p>';
  const stages=[
    ['product_view','فتح صفحة اشتراك متاح','Available subscription viewed'],
    ['plan_choice','الضغط على شراء باقة','Plan purchase opened'],
    ['cart_ready','ظهور نموذج إتمام الطلب','Checkout form shown'],
    ['order_submit','محاولة تأكيد الطلب','Order submission attempted'],
    ['order_recorded','تسجيل الطلب بنجاح','Order recorded']
  ];
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const start=new Date(today+'T00:00:00Z');
  start.setUTCDate(start.getUTCDate()-6);
  try{
    const entries=await C.unwrap(C.client.from('master_store_funnel_daily').select('stage,visits').gte('day',start.toISOString().slice(0,10)).lte('day',today));
    if(!box.isConnected)return;
    const totals=new Map(stages.map(([stage])=>[stage,0]));
    for(const row of entries)if(totals.has(row.stage))totals.set(row.stage,totals.get(row.stage)+Number(row.visits));
    const number=new Intl.NumberFormat(en()?'en':'ar-EG');
    box.innerHTML='<section class="admin-funnel"><h2>'+t('مسار الشراء','Purchase funnel')+'</h2>'+
      '<p>'+t('آخر ٧ أيام بتوقيت القاهرة. كل خطوة بتتحسب مرة لكل تبويب في اليوم.','Last 7 days in Cairo time. Each step is counted once per tab per day.')+'</p>'+
      '<dl>'+stages.map(([stage,ar,english])=>'<div><dt>'+t(ar,english)+'</dt><dd>'+number.format(totals.get(stage))+'</dd></div>').join('')+'</dl></section>';
  }catch(error){
    if(box.isConnected)box.innerHTML='<p role="alert">'+E(C.errorText(error))+'</p>';
  }
}

function rows(){
 const box=root.querySelector('#adminRows');
 if(tab==='funnel'){renderFunnel(box);return;}
 if(tab==='advanced'){window.MasterAdvancedAdmin.render(box,data,{openTab:key=>root.querySelector('[data-tab="'+key+'"]')?.click(),refresh:load,notify});return;}
  if(tab==='campaigns'){window.MasterCampaignAdmin.render(box);return;}
 if(tab==='discounts'){discounts(box);return;}
 if(tab==='audit'){box.innerHTML='<h2>'+t('آخر 100 تعديل','Latest 100 changes')+'</h2>'+data.audit.map(x=>'<details class="admin-log"><summary>'+E(({master_store_plans:t('تعديل باقة','Plan change'),master_store_discount_rules:t('تعديل الخصومات','Discount change'),master_store_topups:t('مراجعة شحن','Top-up review'),master_store_orders:t('تحديث طلب','Order update'),order_sales_review:t('قرار شراء ومتابعة','Purchase outcome and follow-up'),wallet_adjustment:t('تعديل رصيد','Balance adjustment'),master_crm_contacts:t('تسجيل / تعديل عميل','Customer change'),master_crm_subscriptions:t('تسجيل / تعديل اشتراك','Subscription change')})[x.action]||x.action)+' · '+date(x.created_at)+'</summary><small class="record-id">'+E(x.target)+' · '+E(x.admin_id)+'</small><div class="admin-diff"><div><b>'+t('قبل','Before')+'</b><pre>'+E(JSON.stringify(x.before_data,null,2)||'—')+'</pre></div><div><b>'+t('بعد','After')+'</b><pre>'+E(JSON.stringify(x.after_data,null,2))+'</pre></div></div></details>').join('');if(!data.audit.length)box.innerHTML+='<p>'+t('لسه مفيش تعديلات.','No changes yet.')+'</p>';return;}
 const items=tab==='orders'?data.orders:data[tab].filter(matching);
 if(!items.length){box.innerHTML='<p>'+t('مفيش نتائج.','No matching records.')+'</p>'+(tab==='orders'?'<button class="ghost-btn" id="inboxReset">'+t('عرض كل الطلبات','Show all orders')+'</button>':'');box.querySelector('#inboxReset')?.addEventListener('click',()=>{orderPage=0;query='';filter='all';outcomeFilter='all';tools();refreshInbox();});return;}
 if(tab==='orders'){
 box.innerHTML=items.map(x=>'<article class="admin-record"><div class="admin-record-head"><h3>'+E(x.product)+' · '+money(x.amount_piasters)+'</h3><span class="subtle-tag">'+E(label(x.status))+'</span></div><p>'+E(x.plan)+' × '+x.quantity+'</p>'+(x.discount_piasters?'<p class="cart-saving">'+t('خصم السلة: ','Cart discount: ')+money(x.discount_piasters)+'</p>':'')+'<p>'+E(x.customer.name)+' · '+E(x.customer.email)+' · '+E(x.customer.phone)+'</p><small class="record-id">'+E(x.id)+'</small><small>'+date(x.created_at)+' · '+E(x.payment)+'</small><p class="admin-order-origin">'+t(x.user_id?'طلب من حساب مسجّل':'طلب ضيف — مسجّل عند الإدارة',x.user_id?'Account order':'Guest order — saved for administration')+(x.cart_id?' · '+t('رقم السلة: ','Cart reference: ')+E(x.cart_id):'')+'</p><form class="admin-sales-review" data-review-order="'+x.id+'"><label>'+t('قرار الشراء','Purchase outcome')+'<select name="outcome">'+Object.keys(outcomes).map(v=>'<option value="'+v+'" '+((x.sales_outcome||'unreviewed')===v?'selected':'')+'>'+outcomeLabel(v)+'</option>').join('')+'</select></label><label>'+t('ملاحظة داخلية للمتابعة','Internal follow-up note')+'<textarea name="note" maxlength="2000" rows="2" placeholder="'+t('مثلًا: سأل عن الدفع، نتابع بكرة','For example: asked about payment; follow up tomorrow')+'">'+E(x.sales_note||'')+'</textarea></label><button type="submit" class="primary">'+t('حفظ قرار الشراء','Save purchase outcome')+'</button></form><a class="ghost-btn" href="invoice.html?id='+encodeURIComponent(x.id)+'">'+t('الفاتورة / PDF','Invoice / PDF')+'</a>'+(!['completed','cancelled'].includes(x.status)?'<div class="admin-actions">'+(x.status==='pending_payment'?'<button class="ghost-btn" data-order="'+x.id+'" data-status="processing">'+t('تأكيد وصول الدفع','Confirm payment received')+'</button>':'')+(x.status==='processing'?'<button class="primary" data-order="'+x.id+'" data-status="completed">'+t('تم التنفيذ','Mark completed')+'</button>':'')+'<button class="ghost-btn" data-order="'+x.id+'" data-status="cancelled">'+t('إلغاء الطلب','Cancel order')+'</button></div>':'')+'</article>').join('');
 box.innerHTML+='<div class="admin-inbox-pager"><button class="ghost-btn" id="inboxPrevious" '+(!orderPage?'disabled':'')+'>'+t('السابق','Previous')+'</button><span>'+t('صفحة ','Page ')+(orderPage+1)+' · '+t('إجمالي النتائج: ','Total results: ')+inboxTotal+'</span><button class="ghost-btn" id="inboxNext" '+((orderPage+1)*50>=inboxTotal?'disabled':'')+'>'+t('التالي','Next')+'</button></div>';
 box.querySelector('#inboxPrevious').onclick=()=>{if(!busy&&orderPage){orderPage--;refreshInbox();}};box.querySelector('#inboxNext').onclick=()=>{if(!busy&&(orderPage+1)*50<inboxTotal){orderPage++;refreshInbox();}};
 box.querySelectorAll('[data-review-order]').forEach(f=>{f.oninput=()=>{f.dataset.dirty='true';};f.onsubmit=e=>{e.preventDefault();if(inboxLoading)return;const x=data.orders.find(x=>x.id===f.dataset.reviewOrder);act(f.querySelector('button'),()=>C.unwrap(C.client.rpc('master_store_set_order_outcome',{request_id:x.id,outcome:f.elements.outcome.value,note:f.elements.note.value,expected_version:x.review_version||0})));};});
 box.querySelectorAll('[data-order]').forEach(b=>b.onclick=()=>{const x=data.orders.find(x=>x.id===b.dataset.order);if(!confirm(t(b.dataset.status==='cancelled'?'تأكيد إلغاء '+x.product+'؟ '+(x.payment==='wallet'?'هيتم استرجاع '+money(x.amount_piasters)+' للمحفظة.':'الدفع الخارجي يستلزم متابعة الاسترداد مع العميل.'):b.dataset.status==='processing'?'أكدت وصول الدفع فعليًا؟':'تم تسليم الخدمة للعميل؟',b.dataset.status==='cancelled'?'Cancel this order? Wallet payments are refunded automatically. External refunds require manual follow-up.':b.dataset.status==='processing'?'Have you verified payment was received?':'Has the service been delivered?')))return;act(b,async()=>{await C.unwrap(C.client.rpc('master_store_review_order',{request_id:x.id,new_status:b.dataset.status}));if(b.dataset.status==='processing'){const session=await C.client.auth.getSession();const access=session?.data?.session?.access_token;if(access){const response=await fetch('/api/toolorax-fulfill',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:JSON.stringify({order_id:x.id})});const result=await response.json();if(result.status==='review')throw new Error('SUPPLIER_REVIEW_REQUIRED');}}});});return;
 }
 if(tab==='topups'){
 box.innerHTML=items.map(x=>'<article class="admin-record"><div class="admin-record-head"><h3>'+money(x.amount_piasters)+' · '+E(x.payment)+'</h3><span>'+E(label(x.status))+'</span></div><p>'+E(data.customers.find(c=>c.user_id===x.user_id)?.email||x.user_id)+'</p><p>'+t('رقم التحويل: ','Transfer reference: ')+E(x.reference)+'</p><small class="record-id">'+E(x.id)+'</small><small>'+date(x.created_at)+'</small>'+(x.status==='pending'?'<div class="admin-actions"><button class="primary" data-topup="'+x.id+'" data-approve="true">'+t('اعتماد وإضافة الرصيد','Approve and credit balance')+'</button><button class="ghost-btn" data-topup="'+x.id+'" data-approve="false">'+t('رفض','Reject')+'</button></div>':'')+'</article>').join('');
 box.querySelectorAll('[data-topup]').forEach(b=>b.onclick=()=>{const x=data.topups.find(x=>x.id===b.dataset.topup),approve=b.dataset.approve==='true';if(!confirm(t(approve?'تأكدت من وصول '+money(x.amount_piasters)+'؟ الاعتماد هيضيف المبلغ للمحفظة.':'تأكيد رفض طلب الشحن؟',approve?'Confirm the transfer was received? This credits the wallet.':'Reject this top-up?')))return;act(b,()=>C.unwrap(C.client.rpc('master_store_review_topup',{request_id:x.id,approve})));});return;
 }
 if(tab==='plans'){
 box.innerHTML=items.map(x=>'<form class="admin-record admin-plan" data-product="'+E(x.product_id)+'" data-plan="'+x.plan_index+'"><div><h3>'+E(x.product_name)+'</h3><p>'+E(x.plan_name)+' · '+E(x.duration)+'</p><small>'+t(x.admin_overridden?'تم تعديله يدويًا':'السعر الحالي',x.admin_overridden?'Manually updated':'Current price')+'</small></div><div class="admin-plan-fields"><label>'+t('السعر بالجنيه','Price in EGP')+'<input name="price" type="number" required min="1" max="1000000" step="0.01" value="'+x.price_piasters/100+'"></label><label>'+t('أقصى كمية','Maximum quantity')+'<input name="quantity" type="number" required min="1" max="5" step="1" value="'+x.max_quantity+'"></label><label class="admin-check"><input name="available" type="checkbox" '+(x.available?'checked':'')+'>'+t('متاح للطلب','Available')+'</label><button class="primary" type="submit">'+t('حفظ الباقة','Save plan')+'</button></div></form>').join('');
 box.querySelectorAll('form').forEach(f=>f.onsubmit=e=>{e.preventDefault();const x=data.plans.find(x=>x.product_id===f.dataset.product&&x.plan_index===+f.dataset.plan),price=Math.round(Number(f.elements.price.value)*100),qty=Number(f.elements.quantity.value),available=f.elements.available.checked;if(!confirm(t('حفظ '+x.product_name+' — '+x.plan_name+' بسعر '+money(price)+'؟','Save this plan at '+money(price)+'?')))return;act(f.querySelector('button'),()=>C.unwrap(C.client.rpc('master_store_admin_plan',{product_key:x.product_id,plan_number:x.plan_index,price,is_available:available,quantity_limit:qty,expected_version:x.updated_at})));});return;
 }
 if(tab==='customers'){
 box.innerHTML='<div class="admin-customer-intro"><h2>'+t('العملاء المسجلون في الموقع','Website customers')+'</h2><p>'+t('يعرض كل الحسابات المسجلة، حتى اللي لسه معملتش محفظة. اضغط تعديل الرصيد لإضافة أو خصم مبلغ مع تسجيل السبب.','All registered accounts appear, even if no wallet was created. Select Adjust balance to credit or debit with a reason.')+'</p><b>'+items.length+' / '+Number(data.stats?.registered_customers??data.customers.length)+'</b></div>'+items.map(x=>'<article class="admin-record"><div class="admin-record-head"><h3>'+E(x.name||x.email)+'</h3><b>'+money(x.balance_piasters)+'</b></div><p>'+E(x.email)+' · '+E(x.phone)+'</p><small class="record-id">'+E(x.user_id)+'</small><details><summary>'+t('تعديل الرصيد يدويًا','Adjust balance manually')+'</summary><form class="admin-adjust" data-customer="'+E(x.user_id)+'"><label>'+t('الحركة','Action')+'<select name="direction"><option value="1">'+t('إضافة رصيد','Credit balance')+'</option><option value="-1">'+t('خصم رصيد','Debit balance')+'</option></select></label><label>'+t('المبلغ بالجنيه','Amount in EGP')+'<input name="amount" type="number" required min="0.01" max="50000" step="0.01"></label><label>'+t('سبب التعديل','Reason')+'<input name="reason" type="text" required minlength="6" maxlength="200"></label><button class="primary" type="submit">'+t('تأكيد تعديل الرصيد','Confirm balance adjustment')+'</button></form></details></article>').join('');
 box.querySelectorAll('form').forEach(f=>{let id=crypto.randomUUID();f.onchange=()=>{id=crypto.randomUUID();};f.onsubmit=e=>{e.preventDefault();const x=data.customers.find(x=>x.user_id===f.dataset.customer),amount=Math.round(Number(f.elements.amount.value)*100)*Number(f.elements.direction.value),reason=f.elements.reason.value.trim();if(!confirm(t((amount>0?'إضافة ':'خصم ')+money(Math.abs(amount))+' '+(amount>0?'لحساب ':'من حساب ')+x.email+'؟\n'+reason,(amount>0?'Credit ':'Debit ')+money(Math.abs(amount))+' — '+x.email+'?\n'+reason)))return;act(f.querySelector('button'),()=>C.unwrap(C.client.rpc('master_store_admin_adjust_wallet',{request_id:id,customer_id:x.user_id,amount,reason})));};});return;
 }
}
function discounts(box){
 const d=data.discounts;
 box.innerHTML='<h2>'+t('خصم حسب عدد الاشتراكات','Discount by subscription count')+'</h2><p>'+t('العدد يشمل نفس الخدمة والخدمات المختلفة. النسب لازم تزيد أو تفضل ثابتة مع زيادة العدد. الخصم بيتطبق على الطلبات الجديدة فقط.','Same and different services count alike. Rates must stay equal or rise with quantity. Changes apply to new orders only.')+'</p><form id="discountForm" class="admin-discounts">'+[['two','اشتراكين','2 subscriptions'],['three','٣ اشتراكات','3 subscriptions'],['four','٤ اشتراكات','4 subscriptions'],['five','٥ أو أكتر','5 or more']].map(x=>'<label>'+t(x[1],x[2])+' (%)<input type="number" name="'+x[0]+'" min="0" max="50" step="1" required value="'+d[x[0]]+'"></label>').join('')+'<button class="primary" type="submit">'+t('حفظ نسب الخصم','Save discount rates')+'</button></form>';
 const f=box.querySelector('form');f.onsubmit=e=>{e.preventDefault();const vals=['two','three','four','five'].map(x=>Number(f.elements[x].value));if(vals.some((x,i)=>!Number.isInteger(x)||x<0||x>50||(i&&x<vals[i-1]))){notify(t('راجع النسب: من ٠ إلى ٥٠٪ وبتزيد مع العدد.','Use whole percentages from 0 to 50, increasing with quantity.'),true);return;}if(!confirm(t('تأكيد تحديث الخصومات إلى '+vals.join('٪ / ')+'٪؟','Update discount rates to '+vals.join('% / ')+'%?')))return;act(f.querySelector('button'),()=>C.unwrap(C.client.rpc('master_store_admin_discounts',{two:vals[0],three:vals[1],four:vals[2],five:vals[3],expected_version:d.updated_at})));};
}
if(!C?.ready){root.textContent=t('تعذر تحميل الإدارة. حدث الصفحة.','Could not load administration. Refresh the page.');return;}
root.innerHTML='<p role="status">'+t('جاري التحقق من صلاحيات الإدارة…','Checking administrator permissions…')+'</p>';load();
C.client.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT'){loadVersion++;inboxVersion++;clearTimeout(searchTimer);data=null;root.textContent=t('انتهت جلسة الإدارة. سجل الدخول من جديد.','Your admin session has ended. Sign in again.');}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&data&&!busy&&tab==='orders'&&!root.querySelector('.admin-sales-review :focus,.admin-sales-review[data-dirty=true]'))refreshInbox();});
setInterval(()=>{if(!document.hidden&&data&&!busy&&tab==='orders'&&!root.querySelector('.admin-sales-review :focus,.admin-sales-review[data-dirty=true]'))refreshInbox();},60000);
document.addEventListener('masterstore:localechange',()=>{if(data&&!busy)render();});
})();

// Private supplier purchases use a separate receipt, never the customer wallet.
(function(){
const panel=document.getElementById('personalStore'),client=window.MasterCloud?.client;
if(!panel||panel.id!=='personalStore'||!client)return;
const esc=window.MasterStore.escapeHtml;
const price=n=>n==null?'—':'$'+(n/1000).toFixed(3);
const content=panel.querySelector('section'),details=panel.querySelector('details');
let epoch=0,owner='',active=false,products=[],orders=[];
function clear(){epoch++;owner='';active=false;panel.hidden=true;content.replaceChildren();products=[];orders=[]}
async function api(action,params={}){
 const version=epoch;
 const session=(await client.auth.getSession()).data?.session;
 if(!session||session.user.id!==owner)throw Error();
 const res=await fetch('/api/toolorax-fulfill',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({mode:'personal',action,...params}),signal:AbortSignal.timeout(35000)});
 if(!res.ok||version!==epoch)throw Error();
 return res.json();
}
function receipt(items){
 const pre=content.querySelector('pre');pre.textContent=items.join('\n\n');pre.hidden=false;
 pre.scrollIntoView({block:'center'});
}
function drawOrders(){
 content.querySelector('[data-history]').innerHTML=orders.map(x=>'<div class="ms-row"><div><b>'+esc(x.title)+'</b><br><small>'+esc(new Date(x.created_at).toLocaleString('ar-EG'))+' · '+price(x.cost_mills)+' · '+esc(x.reference||x.id)+'</small></div>'+(x.state==='delivered'?'<button type="button" data-receipt="'+esc(x.id)+'">عرض التسليم</button>':'<b>قيد المراجعة</b>')+'</div>').join('')||'لسه مفيش مشتريات شخصية.';
}
function draw(){
 const filter=content.querySelector('input').value.trim().toLowerCase();
 content.querySelector('[data-products]').innerHTML=products.filter(p=>(p.title+' '+p.product).toLowerCase().includes(filter)).map(p=>{
 const held=orders.some(o=>o.product_id===(p.source||p.product)&&o.state!=='delivered');
 return '<div class="ms-row"><div><b dir="auto">'+esc(p.title)+'</b><br><small>'+(p.creditPlan?'باقة كريدت · ':p.unverified?'المقارنة غير متاحة · ':p.service?'توفير '+price(p.oldCost-p.cost)+' مقارنة بـ Toolorax · ':'Toolorax · ')+'#'+(p.service||p.product)+' · المتاح '+p.stock+' · '+price(p.cost)+'</small></div><button type="button" data-pid="'+p.product+'" '+(!p.canBuy||held?'disabled':'')+'>'+(p.unverified?'بانتظار المقارنة':held?'قيد المراجعة':!p.stock?'غير متاح':!p.cost?'راجع السعر':!p.canBuy?'الرصيد غير كافٍ':'شراء قطعة')+'</button></div>'
 }).join('')||'مفيش منتجات مطابقة.';
}
async function refresh(){
 if(active||!owner)return;
 const current=epoch;active=true;
 content.innerHTML='<p role="status">بنراجع مخزون المورد…</p>';
 try{
 const [cat,h]=await Promise.all([api('catalog').catch(()=>({})),api('history')]);
 if(current!==epoch)return;
 products=cat.products||[];orders=h.orders||[];
 const csxLine=cat.csx?.state==='ready'?'CSxStore '+price(cat.csx.balance)+' · كاب كات 1600 كريدت حسب المخزون. بنعرض أمازون برايم 6 شهور وآبل ميوزك 5 شهور من CSxStore لو متاحين وأرخص. راجع نوع التسليم والضمان قبل الشراء.':cat.csx?.state==='unconfigured'?'CSxStore غير مفعّل. احفظ CSX_API_KEY في إعدادات الخادم ثم أعد النشر.':'مقارنة CSxStore غير متاحة حاليًا.';
 content.innerHTML='<p>تكلفة المورد فقط من رصيده، من غير خصم من محفظة المتجر. راجع اسم المنتج ومدته قبل التأكيد.</p><button type="button" data-refresh>تحديث</button> <b>'+(cat.referenceMode==='recent'?'مقارنة بأسعار Toolorax خلال آخر 5 دقائق':cat.referenceMode==='unavailable'?'أسعار Toolorax غير متاحة. الشراء متوقف.':cat.state==='catalog'?'Toolorax '+price(cat.balance):'تعذر الاتصال بالمورد. الشراء متوقف.')+'</b><p>'+csxLine+'</p><p role="status"></p><pre dir="ltr" hidden></pre><input type="search" placeholder="ابحث بالاسم أو رقم المنتج" aria-label="بحث في منتجات المورد"><div data-products></div><h3>مشترياتي الشخصية</h3><div data-history></div>';
 content.querySelector('input').oninput=draw;draw();drawOrders();
 }catch{if(current===epoch)content.innerHTML='<p>تعذر تحميل المشتريات. راجع تسجيل الدخول.</p><button data-refresh>إعادة المحاولة</button>'}
 finally{if(current===epoch)active=false}
}
content.onclick=async e=>{
 const b=e.target.closest('button');if(!b||active||!owner)return;
 if(b.hasAttribute('data-refresh'))return refresh();
 const p=products.find(x=>x.product===Number(b.dataset.pid)),view=b.dataset.receipt;
 if(!view&&(!p?.canBuy||!confirm('شراء قطعة واحدة من '+p.title+'؟\nهيتخصم '+price(p.cost)+' من رصيد المورد.')))return;
 const current=epoch,msg=content.querySelector('[role=status]');active=true;b.disabled=true;
 content.querySelector('pre').hidden=true;msg.textContent=view?'بنحمّل التسليم…':'جاري الشراء. ما تكررش الطلب.';
 try{
 const result=view?await api('read',{id:view}):await api('buy',{id:crypto.randomUUID(),product:p.product,title:p.title,cost:p.cost,confirm:true,supplier:p.service?'csx':'toolorax'});
 if(current!==epoch)return;
 if(result.state==='delivered'){msg.textContent=view?'بيانات التسليم':'تم الشراء من رصيد المورد. حدّث القائمة لمراجعة الرصيد.';receipt(result.items)}
 else msg.textContent=({changed:'السعر أو المخزون أو الرصيد اتغيّر. حدّث القائمة.',offline:'الاتصال بالمورد متوقف.',duplicate:'في طلب سابق لنفس المنتج. راجع السجل.'})[result.state]||'العملية محتاجة مراجعة. ما تشتريش تاني قبل مراجعة طلبات المورد.';
 if(!view){const h=await api('history');if(current===epoch){orders=h.orders;drawOrders()}}
 }catch{if(current===epoch)msg.textContent='تعذر تأكيد النتيجة. راجع سجل المشتريات قبل أي محاولة تانية.'}
 finally{if(current===epoch){active=false;if(view)b.disabled=false;msg.scrollIntoView({block:'nearest'})}}
};
details.ontoggle=()=>{if(details.open&&owner&&!content.children.length)refresh();if(!details.open){const pre=content.querySelector('pre');if(pre){pre.textContent='';pre.hidden=true}}};
async function init(){
 const v=epoch;
 try{const session=(await client.auth.getSession()).data?.session;if(!session)return;
 const {data}=await client.rpc('ms_personal_supplier',{op:'list'});
 if(v!==epoch||data?.state!=='owner')return;owner=session.user.id;panel.hidden=false;
 if(location.hash==='#personalStore'){details.open=true;panel.scrollIntoView()}if(details.open&&!content.children.length)refresh()
 }catch{}
}
client.auth.onAuthStateChange((event,session)=>{if(!session||owner&&session.user.id!==owner)clear();if(session&&!owner)setTimeout(init,0)});
window.addEventListener('pagehide',clear);window.addEventListener('pageshow',()=>{if(!owner)init()});init();
})();
