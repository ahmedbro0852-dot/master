(function () {
  'use strict';

  const C = window.MasterCloud;
  const S = window.MasterStore;
  const E = S?.escapeHtml || (v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])));
  const root = document.getElementById('waRoot');

  const SEGMENTS = [
    ['previous_buyers', 'العملاء الذين اشتروا سابقًا (مكتمل/مدفوع)'],
    ['expiring_soon', 'اشتراكات تنتهي خلال 14 يومًا (تجديد)'],
    ['expired_subscriptions', 'اشتراكات منتهية خلال آخر 90 يومًا'],
    ['warranty_soon', 'ضمان ينتهي خلال 7 أيام'],
    ['unpaid_followup', 'طلبات بانتظار الدفع أو المتابعة'],
    ['forgotten_followup', 'محادثات لم يُرد عليها / عملاء منسيون'],
    ['all_opted_in', 'كل العملاء المسجلين غير الملغين'],
    ['custom_list', 'قائمة أرقام مخصصة يدويًا']
  ];

  const CHANNEL_MODES = [
    ['hybrid', 'النظام الهجين الموصى به (Baileys QR + Meta Cloud API)'],
    ['baileys', 'WhatsApp Web فقط (Baileys عبر خادم مستمر)'],
    ['meta_cloud', 'Meta WhatsApp Cloud API الرسمي فقط (Vercel)'],
    ['assisted', 'وضع الأمان الكامل بدون إرسال تلقائي (wa.me يدوي)']
  ];

  const AI_PROVIDERS = [
    ['hybrid', 'هجين (أفضل مزود متاح + كتالوج المتجر المجاني)'],
    ['ollama', 'Ollama محلي (مجاني تمامًا وبلا حدود)'],
    ['gemini', 'Google Gemini API'],
    ['groq', 'Groq Free / Fast API'],
    ['openrouter', 'OpenRouter (:free / Open Models)'],
    ['openai_compatible', 'OpenAI / أي API متوافق'],
    ['darkapi', 'DarkAPI الحالي بالمتجر'],
    ['catalog_only', 'الكتالوج الذكي المحلي فقط (0 تكلفة، 0 API)']
  ];

  const WORKER_STATES = {
    connected: 'متصل بالواتساب',
    qr_pending: 'بانتظار مسح QR',
    reconnecting: 'جارٍ إعادة الاتصال',
    disconnected: 'غير متصل',
    banned_warning: 'تحذير حماية / توقف أمان'
  };

  const CAMPAIGN_STATUSES = {
    draft: 'مسودة',
    running: 'قيد الإرسال',
    paused: 'متوقفة مؤقتًا',
    completed: 'مكتملة',
    cancelled: 'ملغاة',
    safety_paused: 'توقف أمان تلقائي'
  };

  const campaignRoute = /^#campaigns(?:\?product=([a-z0-9-]+))?$/.exec(window.location?.hash || '');
  let draftProduct = campaignRoute?.[1] || '';
  const state = {
    tab: campaignRoute?'campaigns':window.location?.hash==='#simulator'?'simulator':window.location?.hash==='#archive'?'archive':window.location?.hash==='#connection'?'connection':'analytics',
    days: 30,
    search: '',
    filter: 'all',
    dash: null,
    caps: null,
    radarData: null,
    creditControls: [],
    radarStaleHours: 2,
    radarDrafts: {},
    selectedPhone: '',
    threadData: null,
    simHistory: [],
    busy: false,
    msg: '',
    msgError: false,
    pollTimer: null
  };

  function money(piasters) {
    if (typeof S?.formatCurrency === 'function') return S.formatCurrency(Number(piasters || 0) / 100, 'EGP');
    return (Number(piasters || 0) / 100).toFixed(2) + ' ج.م';
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    try {
      return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(ts));
    } catch {
      return String(ts);
    }
  }

  function notify(text, isError = false) {
    state.msg = String(text || '');
    state.msgError = !!isError;
    const box = document.getElementById('waMsg');
    if (box) {
      box.hidden = !state.msg;
      box.textContent = state.msg;
      box.dataset.error = String(state.msgError);
    }
  }

  async function adminRpc(op, args = {}) {
    return C.unwrap(C.client.rpc('ms_wa_admin', { op, args }));
  }

  async function creditRpc(op, args = {}) {
    return C.unwrap(C.client.rpc('ms_wa_credit_controls', { op, args }));
  }

  async function adminApi(action, payload = {}) {
    const session = (await C.client.auth.getSession())?.data?.session;
    const token = session?.access_token;
    if (!token) throw new Error('AUTH_REQUIRED');
    const res = await fetch('/api/whatsapp-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(25000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP_${res.status}`);
    return data;
  }

  function drawQrMatrix(canvas, qrPayload) {
    if (!canvas || !qrPayload) return false;
    try {
      const parsed = JSON.parse(qrPayload);
      const size = Number(parsed?.size);
      const bits = String(parsed?.bits || '');
      if (!Number.isInteger(size) || size < 21 || size > 177 || !/^[01]+$/.test(bits) || bits.length !== size * size) {
        return false;
      }
      const scale = Math.max(4, Math.floor(200 / size));
      const pad = 4;
      const total = (size + pad * 2) * scale;
      canvas.width = total;
      canvas.height = total;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, total, total);
      ctx.fillStyle = '#0f2238';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (bits[r * size + c] === '1') {
            ctx.fillRect((c + pad) * scale, (r + pad) * scale, scale, scale);
          }
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  const quality=(op,args={})=>C.unwrap(C.client.rpc('ms_wa_quality',{op,args}));
  function qualityPanel(){
    if(!Array.isArray(state.quality))return '';
    return `<details class="wa-coach"><summary>مراجعة آخر ٧ أيام بتوقيت القاهرة · اليوم ${Number(state.quality[0]?.flags||0)} رد للمراجعة</summary>
      <p>المبيعات تشمل الطلبات المدفوعة من كل القنوات حسب تاريخ الطلب. الحظر يعني استبعاد رد مقترح قبل إرساله.</p>
      <div class="wa-sales-scroll"><table><thead><tr>${['اليوم','ردود البوت','مراجعة مفتوحة','فشل الإرسال','ردود محظورة','طلبات مدفوعة','المدفوع بالجنيه'].map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
      <tbody>${state.quality.map(d=>'<tr>'+[d.day,d.replies,d.flags,d.failed,d.blocked,d.orders,(Number(d.paid)/100).toFixed(2)].map(v=>'<td>'+E(String(v))+'</td>').join('')+'</tr>').join('')}</tbody></table></div></details>`;
  }
  function reviewButton(m){
    const style=m.direction==='outbound'&&m.reply_mode==='human'&&['sent','delivered','read'].includes(m.delivery_status);
    const consent=m.direction==='inbound'&&Date.now()-Date.parse(m.created_at)<86400000;
    if(!m.id||(!style&&!consent))return '';
    const active=style?m.metadata?.style_ok:m.metadata?.followup_ok;
    return `<button class="ghost-btn" type="button" data-qa="${style?'style':'consent'}" data-id="${E(m.id)}" data-enabled="${active?'0':'1'}">${style?(active?'إلغاء اعتماد الأسلوب':'اعتماد أسلوبي'):(active?'إلغاء موافقة المتابعة':'تسجيل موافقة المتابعة')}</button>`;
  }
  async function loadDashboard({ silent = false } = {}) {
    try {
      const u = await C.user();
      if (!u) {
        root.innerHTML = '<section class="auth-card" style="max-width:520px;margin:24px auto;padding:28px"><h1>دخول الإدارة</h1><p>سجّل الدخول بحساب مالك المتجر لفتح نظام واتساب والإحصائيات.</p><a class="primary" style="display:inline-flex;align-items:center;padding:10px 20px" href="account.html">تسجيل الدخول</a></section>';
        return;
      }
      const [dash, capsRes, radarRes, alertsRes, dailyRes, creditRes] = await Promise.all([
        adminRpc('dashboard', { days: state.days, search: state.search, filter: state.filter }),
        adminApi('capabilities').catch(() => null),
        adminRpc('followup_radar', { stale_hours: state.radarStaleHours, limit: 40 }).catch(() => null),
        adminRpc('owner_alerts', { only_open: false, limit: 40 }).catch(() => null),
        quality('daily').catch(()=>null),
        creditRpc('list').catch(() => null)
      ]);
      state.quality=dailyRes;
      state.dash = dash;
      if (capsRes?.capabilities) state.caps = capsRes.capabilities;
      if (radarRes) state.radarData = radarRes;
      if (alertsRes) state.alertsData = alertsRes;
      if (creditRes?.items) state.creditControls = creditRes.items;
      if(state.tab==='archive')return readArchive();
      if (state.tab!=='connection' && !state.selectedPhone && dash.threads?.length) {
        state.selectedPhone = dash.threads[0].phone;
        state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone }).catch(() => null);
      }
      render();
    } catch (err) {
      if (!silent) {
        root.innerHTML = `<section class="auth-card" style="max-width:540px;margin:24px auto;padding:28px"><h2>نظام واتساب والإحصائيات</h2><p role="alert">${E(C.errorText?.(err) || err?.message || 'تعذر التحميل')}</p><button class="primary" id="waRetry">إعادة المحاولة</button></section>`;
        root.querySelector('#waRetry')?.addEventListener('click', () => loadDashboard());
      }
    }
  }

  function primaryWorker() {
    return (state.dash?.workers || [])[0] || null;
  }

  const operations=(op,args={})=>C.unwrap(C.client.rpc('ms_wa_operations',{op,args}));
  let ops=null;
  const opsMoney=n=>n==null?'—':(Number(n)/100).toFixed(2);
  function operationsPanel(){
    if(!ops)return '<p>بيانات التكلفة والتجديد غير متاحة حاليًا.</p>';
    return `<details class="wa-coach"><summary>آخر ٧ أيام · أسباب عدم الشراء والتقرير اليومي</summary>
      <p>تُحسب حالات الرفض الصريح في آخر رسالة للعميل كل يوم مع استبعاد من اشترى بعدها. التصنيف تقريبي. السكوت مش رفض.</p>
      <div class="wa-sales-scroll"><table><thead><tr><th>اليوم</th><th>عملاء واتساب</th><th>طلبات مدفوعة بالمتجر</th><th>إجمالي مدفوع</th><th>صافي معروف</th><th>ناقص تكلفة</th><th>أسباب الرفض</th></tr></thead><tbody>
      ${ops.days.map(d=>'<tr>'+[d.day,d.leads,d.orders,opsMoney(d.paid),opsMoney(d.net),d.missing,Object.entries(d.losses).map(([k,v])=>k+' '+v).join(' · ')||'—'].map(v=>'<td>'+E(String(v))+'</td>').join('')+'</tr>').join('')}
      </tbody></table></div><p>تقرير أمس لرقم المالك الساعة ١٠ و٥ دقائق صباحًا بتوقيت القاهرة عند تشغيل تنبيهات المالك. آخر محاولة ${E(ops.last||'لم يُرسل بعد')}</p>
      <button class="ghost-btn" data-op="daily">${ops.daily?'إيقاف التقرير اليومي':'تفعيل التقرير اليومي'}</button></details>`;
  }
  function saleActions(r){
    if(!ops)return '';
    const toggle=r.enabled||r.payment==='paid'&&r.status==='active'&&r.end;
    return `<button class="ghost-btn" data-op="cost" data-id="${E(r.id)}">التكلفة</button>
      ${r.delivery==='sent'?'تم التذكير':r.delivery==='failed'?'تعذّر التذكير':toggle?`<button class="ghost-btn" data-op="renew" data-id="${E(r.id)}">${r.enabled?'إلغاء التذكير':'تسجيل موافقة التذكير'}</button>`:''}`;
  }
  let sales=null;
  let salesFilter='all';
  let salesSearch='';
  let loadingSales=false;
  async function refreshSales() {
    if(loadingSales)return;
    loadingSales=true;
    try {
      const [list,info]=await Promise.all([C.unwrap(C.client.rpc('ms_wa_register',{})),operations('view').catch(()=>null)]);
      const next=list.map(r=>({...r,...info?.rows?.[r.id]}));
      const unchanged=JSON.stringify(ops)===JSON.stringify(info);
      ops=info;
      if(unchanged && JSON.stringify(next)===JSON.stringify(sales) && document.getElementById('waSalesCSV'))return;
      sales=next;
      if(state.tab==='sales') render();
    } catch(err) {
      sales=null;
      if(state.tab==='sales') {render();notify('تعذر تحميل سجل الاشتراكات. جرّب التحديث.',true);}
    } finally {loadingSales=false;}
  }
  const paymentLabel={paid:'مدفوع',unpaid:'غير مدفوع',refunded:'مسترد',partial:'جزئي'};
  const stageLabel={active:'نشط',pending:'معلّق',expired:'منتهي',cancelled:'ملغي',canceled:'ملغي'};
  const sourceLabel={website:'الموقع',whatsapp:'واتساب مباشر',manual:'يدوي',renewal:'تجديد'};
  const salesColumns=['تاريخ الطلب','العميل','الهاتف','المنتج','الباقة','الكمية','الإجمالي بالجنيه','الدفع','التفعيل','النهاية','المصدر','المرجع','التكلفة شاملة الرسوم','صافي الربح'];
  const salesCells=r=>[r.date,r.name,r.phone,r.product,r.plan,r.qty,Number(r.amount)/100,paymentLabel[r.payment]||r.payment,
    stageLabel[r.status]||r.status,r.end||'',sourceLabel[r.source]||r.source,r.ref,
    r.cost==null?'':r.cost/100,r.payment==='paid'&&r.cost!=null?(r.amount-r.cost)/100:''];
  function visibleSales(){
    return (sales||[]).filter(r=>(salesFilter==='all'||r.payment===salesFilter||r.source===salesFilter) &&
      salesCells(r).join(' ').toLowerCase().includes(salesSearch.trim().toLowerCase()));
  }
  function salesSummary(rows){
    const sum=type=>rows.filter(r=>r.payment===type).reduce((a,r)=>a+Number(r.amount),0)/100;
    const known=rows.filter(r=>r.payment==='paid'&&r.cost!=null);
    return {net:known.length?known.reduce((a,r)=>a+Number(r.amount)-Number(r.cost),0):null,missing:rows.filter(r=>r.payment==='paid'&&r.cost==null).length,paid:sum('paid'),unpaid:sum('unpaid'),active:rows.filter(r=>r.status==='active').reduce((a,r)=>a+Number(r.qty),0)};
  }
  function salesCSV(rows){
    const totals=salesSummary(rows);
    const cell=v=>{
      let value=String(v??'').replace(/[\r\n\t]/g,' ');
      if(typeof v!=='number' && /^\s*[=+@-]/.test(value))value="'"+value;
      return '"'+value.replace(/"/g,'""')+'"';
    };
    return '\uFEFF'+[salesColumns,...rows.map(salesCells),[],['المدفوع بالجنيه',totals.paid],['غير المدفوع بالجنيه',totals.unpaid],['اشتراكات نشطة',totals.active],['صافي معروف',totals.net==null?'':totals.net/100],['مدفوع بلا تكلفة مسجلة',totals.missing]]
      .map(row=>row.map(cell).join(',')).join('\r\n');
  }
  function renderSales(){
    const rows=visibleSales(), totals=salesSummary(rows);
    return `<section class="wa-card"><div class="wa-actions-row"><h2>سجل الاشتراكات</h2>
      <button id="waSalesRefresh" class="ghost-btn">تحديث السجل</button>
      <button id="waSalesCSV" class="primary" ${rows.length?'':'disabled'}>تنزيل Excel ‏(CSV)</button></div>
      <p>طلبات المتجر والبيع المباشر. الإجماليات حسب الفلتر، والمبالغ غير المدفوعة خارج التحصيل.</p>
      ${operationsPanel()}
      <form class="wa-actions-row" id="waSalesFilter" ><input aria-label="البحث" name="term" placeholder="الاسم أو الهاتف أو المنتج" value="${E(salesSearch)}">
        <select name="filter" aria-label="تصفية">${Object.entries({all:'الكل',paid:'مدفوع',unpaid:'غير مدفوع',whatsapp:'واتساب مباشر',website:'الموقع'}).map(([k,v])=>`<option value="${k}" ${k===salesFilter?'selected':''}>${v}</option>`).join('')}</select><button class="ghost-btn">تطبيق</button></form>
      ${!sales?'<p>في انتظار تحميل السجل</p>':`<div class="wa-sales-summary">
      <b>${rows.length} طلب</b><b>${totals.active} اشتراك نشط</b><b>مدفوع ${totals.paid.toFixed(2)} ج.م</b><b>غير مدفوع ${totals.unpaid.toFixed(2)} ج.م</b><b>صافي المعروف ${opsMoney(totals.net)} ج.م</b><b>${totals.missing} طلب مدفوع بدون تكلفة</b></div>
      <p>الصافي للطلبات المدفوعة بعد خصم إجمالي تكلفة الطلب والرسوم المسجّلة فقط. التذكير مرة واحدة خلال آخر ٣ أيام قبل الانتهاء بموافقة العميل.</p>
      <div class="wa-sales-scroll"><table><thead><tr><th>إجراء</th>${salesColumns.map(v=>'<th>'+v+'</th>').join('')}</tr></thead>
      <tbody>${rows.map(r=>'<tr><td>'+(r.source==='whatsapp'&&r.payment==='unpaid'?`<button class="ghost-btn" data-verify-sale="${E(r.id)}">تأكيد التحصيل</button>`:'')+saleActions(r)+'</td>'+salesCells(r).map(v=>'<td>'+E(String(v??''))+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`}</section>`;
  }
  const archive={phone:'',name:'',filter:'all',days:30,term:'',search:'',listPage:0,page:0,data:null,seq:0};
  async function readArchive(){
    const token=++archive.seq, {phone,days,filter,search,term,listPage,page}=archive;
    archive.data=null;
    render();
    try{
      const result=await C.unwrap(C.client.rpc('ms_wa_archive',{
        op:phone?'messages':'directory',args:phone?{phone,q:search,page}:{q:term,filter,days,page:listPage}
      }));
      if(token!==archive.seq||!state.dash)return;
      archive.data=result;
      if(state.tab==='archive')render();
    }catch{
      if(token!==archive.seq||!state.dash)return;
      archive.data={error:true};
      if(state.tab==='archive')render();
    }
  }
  function renderArchive(){
    const {data,phone,filter,days}=archive;
    if(!data)return '<section class="wa-card" role="status">جارٍ قراءة الأرشيف…</section>';
    if(data.error)return '<section class="wa-card">تعذّر فتح الأرشيف. استخدم تحديث لإعادة المحاولة.</section>';
    const page=phone?archive.page:archive.listPage, size=phone?60:40;
    const last=Math.max(0,Math.ceil(data.total/size)-1);
    const pager=`<div class="wa-actions-row">
      <button class="ghost-btn" data-arc-page="0" ${!page?'disabled':''}>البداية</button>
      <button class="ghost-btn" data-arc-page="${page-1}" ${!page?'disabled':''}>السابق</button>
      <span>${data.total} نتيجة · صفحة ${page+1} من ${last+1}</span>
      <button class="ghost-btn" data-arc-page="${page+1}" ${page>=last?'disabled':''}>التالي</button>
      <button class="ghost-btn" data-arc-page="${last}" ${page>=last?'disabled':''}>النهاية</button></div>`;
    const form=`<form class="wa-actions-row" id="waArchiveForm">
      <input name="q" maxlength="100" aria-label="بحث الأرشيف" placeholder="${phone?'كلمة في المحادثة':'اسم أو رقم أو منتج أو كلمة في الرسائل'}" value="${E(phone?archive.search:archive.term)}">
      ${phone?'':`<select name="segment" aria-label="عرض العملاء">${Object.entries({all:'كل السجلات',chat:'لديهم رسائل',paid:'اشتروا سابقًا',missing:'مشترون بلا شات محفوظ',dormant:'عملاء قدامى للمراجعة'}).map(([k,v])=>'<option value="'+k+'" '+(filter===k?'selected':'')+'>'+v+'</option>').join('')}</select>
      <label>مدة الانقطاع بالأيام <input style="width:85px" type="number" min="1" max="3650" name="days" value="${days}" required></label>`}
      <button class="primary">بحث</button></form>`;
    if(phone)return `<section class="wa-card"><div class="wa-actions-row"><button id="arcBack" class="ghost-btn">رجوع للقائمة</button>
      <h2>${E(archive.name)} · <bdi>${E(phone)}</bdi></h2><button class="ghost-btn" id="arcInbox">فتح في المحادثات</button></div>
      <p>من أقدم رسالة محفوظة للأحدث. البحث داخل المحادثة دي فقط. عرض الأرشيف لا يرسل أي رسالة.</p>${form}${pager}
      <div class="wa-chat-log">${data.rows.map(r=>`<div class="wa-bubble ${r.direction==='inbound'?'inbound':'outbound'}"><small>${r.direction==='inbound'?'العميل':r.reply_mode==='human'?'رد من الحساب':'رد المتجر'} · ${E(formatDateTime(r.created_at))}${r.delivery_status==='failed'?' · تعذر الإرسال':''}</small>${E(r.body)}</div>`).join('')||'مفيش نتائج'}</div>${pager}</section>`;
    return `<section class="wa-card"><h2>أرشيف واتساب والعملاء القدامى</h2>
      <div class="wa-sales-summary"><b>${data.chats} محادثة</b><b>${data.messages||0} رسالة</b><b>الأقدم ${E(formatDateTime(data.first))}</b><b>${data.dormant} للمراجعة بعد ${days} يوم</b></div>
      <p>البيانات تشمل الرسائل اللي وصلت من واتساب وعملاء الطلبات المدفوعة. وصول دفعة مش دليل إن السجل كامل. قائمة المراجعة تستبعد رافضي التواصل والموقوفين. الشراء السابق مش موافقة على التسويق.</p>
      ${form}${pager}
      <div class="wa-sales-scroll"><table><thead><tr><th>العميل</th><th>واتساب</th><th>رسائل</th><th>أول رسالة محفوظة</th><th>آخر تواصل</th><th>آخر شراء مدفوع</th><th>الحالة</th><th>طلب سجل أقدم</th></tr></thead>
      <tbody>${data.rows.map((r,i)=>`<tr><td>${E(r.customer||'بدون اسم')}</td><td><bdi>${E(r.phone)}</bdi></td>
      <td>${r.n?`<button class="ghost-btn" data-arc-chat="${i}">عرض ${r.n} رسالة</button>`:'لا يوجد سجل'}</td><td>${E(formatDateTime(r.first_at))}</td><td>${E(formatDateTime(r.last_at))}</td>
      <td>${E(r.product||'—')} ${E(r.ordered_on||'')}</td><td>${r.opted_out?'رفض التواصل':r.paused?'موقوف':r.dormant?'للمراجعة':'—'}</td>
      <td>${({requested:'جارٍ الطلب',submitted:'طُلب من الهاتف',failed:'تعذّر الطلب'})[r.status]||'—'} ${r.asked_at?E(formatDateTime(r.asked_at)):''}</td></tr>`).join('')}</tbody></table></div>${data.rows.length?'':'لا توجد نتائج.'}</section>`;
  }
  function bindArchive(){
    root.querySelector('#waArchiveForm')?.addEventListener('submit',e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      if(archive.phone)Object.assign(archive,{page:0,search:String(f.get('q')).trim()});
      else Object.assign(archive,{listPage:0,filter:f.get('segment'),days:Number(f.get('days')),term:String(f.get('q')).trim()});
      readArchive();
    });
    root.querySelectorAll('[data-arc-chat]').forEach(b=>b.onclick=()=>{
      const r=archive.data.rows[Number(b.dataset.arcChat)];
      Object.assign(archive,{phone:r.phone,name:r.customer||'',page:0,search:''});readArchive();
    });
    root.querySelectorAll('[data-arc-page]').forEach(b=>b.onclick=()=>{
      archive[archive.phone?'page':'listPage']=Number(b.dataset.arcPage);readArchive();
    });
    root.querySelector('#arcBack')?.addEventListener('click',()=>{archive.phone='';readArchive();});
    root.querySelector('#arcInbox')?.addEventListener('click',async()=>{
      const phone=archive.phone;
      try{
        const data=await adminRpc('thread_messages',{phone});
        if(state.tab!=='archive'||archive.phone!==phone||!state.dash)return;
        Object.assign(state,{selectedPhone:phone,threadData:data,tab:'inbox'});render();
      }catch{notify('تعذّر فتح المحادثة',true);}
    });
  }

  function renderAnalytics() {
    const sum = state.dash?.summary || {};
    const series = state.dash?.series || [];
    const topProducts = state.dash?.top_products || [];
    const maxDay = Math.max(1, ...series.map(d => Number(d.inbound || 0) + Number(d.ai || 0) + Number(d.catalog || 0) + Number(d.campaign || 0)));
    const maxHit = Math.max(1, ...topProducts.map(p => Number(p.hits || 0)));
    const catalogProducts = window.MasterCatalog?.products || [];
    const productName = id => catalogProducts.find(p => p.id === id)?.name || id;

    const totalAutoReplies = Number(sum.ai_replies || 0) + Number(sum.catalog_replies || 0);
    const convRate = Number(sum.inbound || 0) > 0
      ? ((Number(sum.matched_orders || 0) / Number(sum.inbound || 1)) * 100).toFixed(1)
      : '0.0';

    return `
      ${qualityPanel()}
      <div class="wa-actions-row">
        <label style="display:flex;align-items:center;gap:8px;font-size:12px">نطاق الإحصائيات:
          <select id="waDaysSelect">
            ${[[1, 'اليوم'], [7, 'آخر 7 أيام'], [30, 'آخر 30 يومًا'], [90, 'آخر 90 يومًا']].map(([n, l]) => `<option value="${n}" ${state.days === n ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="wa-kpi-grid">
        <article class="wa-kpi"><small>الرسائل الواردة</small><b>${Number(sum.inbound || 0)}</b><span>من ${Number(sum.total_contacts || 0)} عميل واتساب</span></article>
        <article class="wa-kpi"><small>ردود ذكية آلية</small><b>${totalAutoReplies}</b><span>ذكاء: ${Number(sum.ai_replies || 0)} · كتالوج مجاني: ${Number(sum.catalog_replies || 0)}</span></article>
        <article class="wa-kpi"><small>روابط شراء ومبيعات مطابقة</small><b>${Number(sum.matched_orders || 0)}</b><span>روابط مرسلة: ${Number(sum.checkout_links || 0)} · تحويل ${convRate}% · ${money(sum.matched_revenue_piasters || 0)}</span></article>
        <article class="wa-kpi"><small>إعلانات وتجديدات الحملات</small><b>${Number(sum.campaign_sent || 0)}</b><span>أخطاء: ${Number(sum.campaign_failures || 0)} · إلغاء اشتراك: ${Number(sum.opt_outs || 0)}</span></article>
        <article class="wa-kpi"><small>محادثات تحتاج تدخل بشري</small><b>${Number(sum.handoff_threads || 0)}</b><span>ردود يدوية: ${Number(sum.human_replies || 0)}</span></article>
        <article class="wa-kpi"><small>متوسط سرعة الرد</small><b>${Number(sum.avg_latency_ms || 0)} ms</b><span>أقل من ثانية في ردود الكتالوج</span></article>
        <article class="wa-kpi"><small>عملاء أوقفوا الإعلانات</small><b>${Number(sum.opted_out_contacts || 0)}</b><span>مستبعدون تلقائيًا لحماية الرقم</span></article>
        <article class="wa-kpi"><small>استجابة اليوم</small><b>${Number(state.dash?.today?.inbound_messages || 0)}</b><span>رسالة واردة اليوم بتوقيت القاهرة</span></article>
      </div>
      <div class="wa-charts-grid">
        <section class="wa-card">
          <div>
            <h2>حركة الرسائل والردود اليومية</h2>
            <p class="wa-card-sub">توزيع الوارد والردود الذكية وحملات العملاء السابقين خلال الفترة المختارة.</p>
          </div>
          ${series.length ? `
            <div class="wa-bars">
              ${series.slice(-14).map(d => {
                const inH = Math.round((Number(d.inbound || 0) / maxDay) * 120);
                const aiH = Math.round(((Number(d.ai || 0) + Number(d.catalog || 0)) / maxDay) * 120);
                const campH = Math.round((Number(d.campaign || 0) / maxDay) * 120);
                return `<div class="wa-bar-col" title="${E(d.day)} — وارد: ${d.inbound} | ذكي: ${Number(d.ai || 0) + Number(d.catalog || 0)} | حملات: ${d.campaign}">
                  <div class="wa-bar-stack">
                    ${d.inbound ? `<span class="wa-bar-seg wa-bar-in" style="height:${Math.max(3, inH)}px"></span>` : ''}
                    ${(Number(d.ai || 0) + Number(d.catalog || 0)) ? `<span class="wa-bar-seg wa-bar-ai" style="height:${Math.max(3, aiH)}px"></span>` : ''}
                    ${d.campaign ? `<span class="wa-bar-seg wa-bar-camp" style="height:${Math.max(3, campH)}px"></span>` : ''}
                  </div>
                  <small>${E(String(d.day).slice(5))}</small>
                </div>`;
              }).join('')}
            </div>
            <div class="wa-legend">
              <span><i class="wa-dot wa-bar-in"></i> رسائل واردة</span>
              <span><i class="wa-dot wa-bar-ai"></i> ردود ذكية / كتالوج</span>
              <span><i class="wa-dot wa-bar-camp"></i> حملات العملاء السابقين</span>
            </div>
          ` : '<p class="wa-card-sub">لا توجد بيانات رسائل في هذه الفترة بعد. جرّب محاكي الردود أو اربط القناة لتظهر الإحصائيات فورًا.</p>'}
        </section>

        <section class="wa-card">
          <div>
            <h2>أكثر الاشتراكات طلبًا عبر واتساب</h2>
            <p class="wa-card-sub">بناءً على استفسارات العملاء الفعلية والروابط المرسلة.</p>
          </div>
          ${topProducts.length ? `<div class="wa-prod-list">${topProducts.map(p => `
            <div class="wa-prod-row">
              <div><strong>${E(productName(p.product_id))}</strong><span>${Number(p.hits)} استفسار</span></div>
              <div class="wa-meter"><span style="width:${Math.max(8, Math.round((Number(p.hits) / maxHit) * 100))}%"></span></div>
            </div>`).join('')}</div>` : '<p class="wa-card-sub">ستظهر المنتجات الأكثر طلبًا هنا بمجرد بدء المحادثات.</p>'}
        </section>
      </div>
    `;
  }

  function renderInbox() {
    const threads = state.dash?.threads || [];
    const active = state.threadData?.contact || null;
    const threadMeta = state.threadData?.thread || null;
    const dossier = state.threadData?.dossier || null;
    const messages = state.threadData?.messages || [];
    const phoneDigits = String(active?.phone || '').replace(/[^0-9]/g, '');
    const owedEgp = Number(dossier?.total_owed_egp || 0);
    const unpaidLabels = [
      ...((dossier?.unpaid_crm || []).map(x => x.product)),
      ...((dossier?.pending_orders || []).map(x => x.product))
    ].filter(Boolean).slice(0, 3);

    return `
      <div class="wa-actions-row">
        <input id="waSearchInput" type="search" value="${E(state.search)}" placeholder="ابحث بالرقم أو الاسم أو الخدمة…" style="max-width:280px;padding:9px 12px;border:1px solid #d5e0ec;border-radius:10px">
        <select id="waFilterSelect" style="padding:9px 12px;border:1px solid #d5e0ec;border-radius:10px">
          ${[['all', 'كل المحادثات'], ['unanswered', 'لم يُرد عليها / منسية'], ['handoff', 'تحتاج تدخل بشري'], ['checkout', 'مهتمون بالشراء'], ['opt_out', 'ملغى الإعلانات']].map(([v, l]) => `<option value="${v}" ${state.filter === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="wa-inbox">
        <div class="wa-thread-list">
          ${threads.length ? threads.map(th => `
            <button type="button" class="wa-thread-item ${th.phone === state.selectedPhone ? 'active' : ''}" data-open-phone="${E(th.phone)}">
              <div class="wa-thread-top">
                <strong dir="auto">${E(th.display_name || th.phone)}</strong>
                ${th.unread_count ? `<span class="wa-tag">${th.unread_count}</span>` : ''}
              </div>
              <span class="wa-thread-preview">${E(th.last_preview)}</span>
              <div class="wa-thread-meta">
                <span dir="ltr">+${E(th.phone)}</span>
                ${th.ai_paused || th.status === 'handoff' ? '<span class="wa-tag handoff">تدخل بشري</span>' : '<span class="wa-tag ok">بوت نشط</span>'}
                ${th.opt_out ? '<span class="wa-tag optout">إيقاف إعلانات</span>' : ''}
              </div>
            </button>
          `).join('') : '<p style="padding:18px;font-size:12px;color:#6b8096">لا توجد محادثات مطابقة حاليًا.</p>'}
        </div>

        <section class="wa-chat-pane">
          ${active ? `
            <div class="wa-chat-head">
              <div>
                <h2 style="margin:0;font-size:16px">${E(active.display_name || active.phone)} <small dir="ltr" style="color:#657c94">+${E(active.phone)}</small></h2>
                <small style="color:#657c94">الوارد: ${active.inbound_count} · الصادر: ${active.outbound_count} · المرحلة: ${E(threadMeta?.lead_stage || 'inquiry')}</small>
              </div>
              <div class="wa-actions-row">
                <button type="button" class="ghost-btn" id="waTogglePause">${active.ai_paused ? '▶ تشغيل الرد الذكي للعميل' : '⏸ إيقاف البوت لهذا العميل'}</button>
                <button type="button" class="ghost-btn" id="waToggleOptOut">${active.opt_out ? 'السماح بالعروض' : 'منع الإعلانات (Opt-out)'}</button>
                ${phoneDigits ? `<a class="ghost-btn" href="https://wa.me/${E(phoneDigits)}" target="_blank" rel="noopener">فتح في واتساب ↗</a>` : ''}
              </div>
            </div>
            ${(() => {
              const ccRow = (state.creditControls || []).find(r => r.phone === active.phone);
              if (!ccRow) return '';
              return `<div style="margin-bottom:10px;padding:9px 12px;border-radius:10px;background:${ccRow.block_bot_reply ? '#fdecec' : '#fff3cd'};border:1px solid ${ccRow.block_bot_reply ? '#f0a6a6' : '#f1cf7a'};color:${ccRow.block_bot_reply ? '#8b1e1e' : '#7a4b00'};font-size:12px">🚫 <b>تقييد ائتماني صارم:</b> ${ccRow.block_bot_reply ? 'البوت محظور نهائيًا من الرد على هذا الرقم · ' : ''}${ccRow.no_deferred ? 'ممنوع الدفع الآجل نهائيًا (مقدم فقط)' : ''}${ccRow.daily_reminder_enabled ? ` · تذكير يومي بالسداد (${Number(ccRow.reminder_hour || 13)}:00)` : ''}${ccRow.reason ? ' — ' + E(ccRow.reason) : ''}</div>`;
            })()}
            ${owedEgp > 0 ? `<div style="margin-bottom:10px;padding:9px 12px;border-radius:10px;background:#fff7e6;border:1px solid #f5cf86;color:#7a4b00;font-size:12px">💰 <b>مستحقات / طلبات غير مدفوعة:</b> ${E(owedEgp)} جنيه ${unpaidLabels.length ? '(' + E(unpaidLabels.join(' · ')) + ')' : ''}</div>` : ''}
            <details class="wa-coach">
              <summary>متابعة البيع ومراجعة الردود · ${messages.filter(m=>m.metadata?.coach?.flag && !m.metadata.coach.reviewed).length} للمراجعة</summary>
              <p>${E(dossier?.memory?.last?.reason || 'لم تُسجّل مرحلة بعد')} · مؤشر اهتمام ${Number(dossier?.memory?.last?.score || 0)} من ١٠٠ (تقديري)</p>
              <p>آخر منتج · ${E(dossier?.memory?.focus?.product || 'غير محدد')} · ذاكرة ٩٠ يومًا</p>
              <details><summary>تسجيل بيع مباشر من واتساب</summary>
              <form id="waDirect" class="wa-form-grid">
                <p class="wide">لبيع خارج الموقع فقط. طلبات الموقع مسجلة تلقائيًا. راجع التحويل بنفسك قبل اختيار مدفوع.</p>
                <label>العميل<input name="customer" required value="${E(active.display_name||active.phone)}"></label>
                <label>المنتج<input name="product" required maxlength="120" value="${E(dossier?.memory?.focus?.product||'')}"></label>
                <label>الباقة<input name="plan" required maxlength="120"></label>
                <label>الإجمالي بالجنيه<input name="amount" type="number" required min="0.01" step="0.01"></label>
                <label>حالة الدفع<select name="payment"><option value="unpaid">غير مدفوع</option><option value="paid">راجعت الدفع واستلمت المبلغ</option></select></label>
                <label>بداية التفعيل إن تم<input type="date" name="starts"></label><label>نهاية الاشتراك<input type="date" name="ends"></label>
                <button class="primary">حفظ الاشتراك</button>
              </form></details>
              <form id="waFloorForm">
                <label>رابط الباقة <input required dir="ltr" name="plan" value="${E(dossier?.memory?.focus?.urls?.[0] || '')}" placeholder="/products/…html?plan=…"></label>
                <label>أقل سعر بعد خصم واتساب بالجنيه <input name="minimum" type="number" min="0.01" step="0.01" placeholder="اتركه فارغًا للاستعلام"></label>
                <button class="ghost-btn">عرض الحد أو حفظ القيمة المدخلة</button>
              </form>
              <small>اختار حد يغطي التكلفة والربح المطلوب. الباقات غير المحددة تخضع لسقف الخصم العام.</small>
            </details>
            <div class="wa-chat-log" id="waChatLog">
              ${messages.map(m => `
                <div class="wa-bubble ${m.direction === 'inbound' ? 'inbound' : 'outbound'}">
                  <div>${E(m.body)}</div>${reviewButton(m)}
                  ${m.direction==='outbound' && m.id && ['ai','catalog','system'].includes(m.reply_mode) ? `<div><small>${E(m.metadata?.coach?.reviewed ? 'تمت المراجعة' : m.metadata?.coach?.flag || '')}</small> <button type="button" class="ghost-btn" data-correct="${E(m.id)}">مراجعة الرد</button></div>` : ''}
                  <small>${formatDateTime(m.created_at)} · ${E(m.reply_mode || m.direction)} ${m.provider ? '· ' + E(m.provider) : ''} · ${E(m.delivery_status)}</small>
                </div>
              `).join('')}
            </div>
            <form class="wa-reply-form" id="waHumanReplyForm">
              <textarea name="body" rows="2" maxlength="3800" required placeholder="اكتب ردًا يدويًا للعميل (يُرسل عبر القناة المتصلة أو يُسجل للفتح اليدوي)…"></textarea>
              <div class="wa-actions-row">
                <button type="submit" class="primary">إرسال وحفظ في السجل</button>
                <label class="wa-check" style="padding:6px 10px"><input type="checkbox" name="assisted_only"> تسجيل يدوي فقط (للإرسال عبر wa.me)</label>
              </div>
            </form>
          ` : '<p class="wa-card-sub">اختر محادثة من القائمة لعرض التفاصيل والرد اليدوي.</p>'}
        </section>
      </div>
    `;
  }

  function previewHtml(preview) {
    return `
          <div class="wa-card" style="background:#f7faff">
            <strong>نتيجة معاينة الشريحة:</strong>
            <p class="wa-card-sub">الإجمالي المكتشف: <b>${Number(preview.total_found)}</b> · مؤهل للإرسال الآن: <b>${Number(preview.eligible_count)}</b> · مستبعد (Opt-out): <b>${Number(preview.excluded_optout)}</b> · مستبعد (Cooldown): <b>${Number(preview.excluded_cooldown)}</b></p>
            ${preview.sample?.length ? `<div class="wa-table-wrap"><table class="wa-table"><thead><tr><th>العميل</th><th>الهاتف</th><th>آخر خدمة</th><th>الحالة</th></tr></thead><tbody>${preview.sample.slice(0, 10).map(r => `<tr><td>${E(r.name)}</td><td dir="ltr">+${E(r.phone)}</td><td>${E(r.product)}</td><td>${r.cooldown_active ? 'فترة انتظار' : 'جاهز'}</td></tr>`).join('')}</tbody></table></div>` : ''}
          </div>
        `;
  }

  function renderCampaigns() {
    const products = (window.MasterCatalog?.products || []).filter(p => !p.redirectTo);
    const settings = state.dash?.settings || {};
    const campaigns = state.dash?.campaigns || [];

    return `
      <section class="wa-card">
        <div>
          <h2>إنشاء حملة عروض أو تذكير تجديد للعملاء السابقين</h2>
          <p class="wa-card-sub">تُستخرج الأرقام تلقائيًا من عملاء CRM وطلبات الموقع وجهات اتصال واتساب مع استبعاد من طلبوا الإيقاف أو تواصلت معهم خلال آخر ${Number(settings.recipient_cooldown_hours || 72)} ساعة، وبتنويع 3 صيغ وتوقيت عشوائي لتقليل مخاطر الحظر.</p>
        </div>
        <form id="waCampaignForm" class="wa-form">
          <label>عنوان الحملة
            <input type="text" name="title" required minlength="2" maxlength="140" value="عرض تجديد وخصم خاص لعملاء MASTER STORE">
          </label>
          <label>شريحة العملاء المستهدفة
            <select name="segment" id="waCampSegment">
              ${SEGMENTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
            </select>
          </label>
          <label>منتج الإعلان (للنص والسعر والرابط فقط)
            <select name="product_id" id="waCampProduct">
              <option value="">كل خدمات المتجر (بدون تحديد منتج)</option>
              ${products.map(p => `<option value="${E(p.id)}">${E(p.name)}</option>`).join('')}
            </select>
          </label>
          <label id="waAudienceFilter">تصفية حسب الخدمة السابقة (اختياري)
            <input name="audience_product" maxlength="100" placeholder="اسم الخدمة في سجل العميل">
          </label>
          <p class="wide wa-card-sub">لو سيبت الفلتر فاضي، بتستهدف الشريحة المختارة كلها. اختيار منتج الإعلان مش بيغيّر الجمهور. راجع المعاينة وتأكد من موافقة العملاء قبل الإرسال.</p>
          <label>ملاحظة العرض (لتوليد الصيغ الذكية)
            <input type="text" name="offer_note" id="waCampOfferNote" maxlength="200" placeholder="مثال: خصم إضافي عند تجديد اشتراكين">
          </label>
          <label class="wide" id="waCustomListWrap" hidden>قائمة أرقام مخصصة (سطر لكل عميل: الرقم، الاسم)
            <textarea name="custom_list" rows="3" placeholder="2010xxxxxxxx, أحمد&#10;2011xxxxxxxx, محمد"></textarea>
          </label>
          <div class="wide wa-actions-row">
            <span style="font-size:11px;color:#516a84;font-weight:700">سرعة الإرسال:</span>
            <button type="button" class="ghost-btn" data-camp-preset="ultra">🛡️ أمان فائق (2–5 رسائل/يوم — الأفضل)</button>
            <button type="button" class="ghost-btn" data-camp-preset="gentle">🌿 هادئ (15 رسالة/يوم)</button>
            <button type="button" class="ghost-btn" data-camp-preset="normal">⚡ متوسط (40 رسالة/يوم)</button>
          </div>
          <label>السقف اليومي للحملة
            <input type="number" name="daily_cap" min="1" max="500" value="${Number(settings.daily_broadcast_cap || 5)}">
          </label>
          <label>رابط العرض / الشراء ({link})
            <input type="url" name="offer_url" id="waCampUrl" value="https://master-pi-six.vercel.app/">
          </label>
          <label>الحد الأدنى للتأخير بين الرسائل (ثانية)
            <input type="number" name="min_delay_sec" min="5" max="3600" value="${Number(settings.min_delay_sec || 180)}">
          </label>
          <label>الحد الأقصى للتأخير (ثانية)
            <input type="number" name="max_delay_sec" min="10" max="3600" value="${Number(settings.max_delay_sec || 480)}">
          </label>
          <div class="wide wa-actions-row">
            <button type="button" class="ghost-btn" id="waPreviewAudienceBtn">🔍 معاينة شريحة العملاء والأرقام المؤهلة</button>
            <button type="button" class="ghost-btn" id="waGenVariantsBtn">✨ توليد 3 صيغ ذكية بالأسعار الحية</button>
          </div>
          <div class="wide" id="waAudiencePreview" role="status" aria-live="polite"></div>
          <label class="wide">الصيغة 1 (يدعم: {name} و {product} و {ends_on} و {link})
            <textarea name="variant_1" id="waVar1" rows="3" required>أهلًا {name} 👋 حابين نبلغك بأحدث عروض MASTER STORE لعملائنا السابقين على {product}. تقدر تراجع التفاصيل والأسعار الحية من هنا: {link}</textarea>
          </label>
          <label>الصيغة 2 (تنويع لتجنب التكرار)
            <textarea name="variant_2" id="waVar2" rows="3">مساء الخير {name} ✨ متاح الآن باقات محدّثة لخدمة {product} في MASTER STORE بضمان واضح وتفعيل سريع. التفاصيل: {link}</textarea>
          </label>
          <label>الصيغة 3 (تنويع إضافي)
            <textarea name="variant_3" id="waVar3" rows="3">مرحبًا {name}، عشانك من عملاء MASTER STORE السابقين تقدر تتابع أحدث باقات {product} وخصومات السلة التلقائية من الرابط: {link}</textarea>
          </label>
          <label class="wide wa-check">
            <input type="checkbox" name="include_stop_footer" checked>
            إضافة سطر إلغاء الاشتراك الإلزامي (لإيقاف الرسائل الإعلانية أرسل: إيقاف) — يقلل البلاغات بشكل كبير
          </label>
          <label class="wide wa-check">
            <input type="checkbox" name="start_now">
            بدء الإرسال التلقائي فورًا عبر العامل (اتركه غير محدد إذا كنت ستستخدم الإرسال اليدوي الآمن أو المراجعة أولًا)
          </label>
          <div class="wide wa-actions-row">
            <button type="submit" class="primary">إنشاء الحملة وحفظ قائمة المستلمين</button>
          </div>
        </form>

      </section>

      <section class="wa-card">
        <div>
          <h2>الحملات المسجلة وتقارير التسليم</h2>
          <p class="wa-card-sub">يمكنك إيقاف أي حملة فورًا، أو إرسال دفعة عبر Meta Cloud API، أو فتح طابور الإرسال اليدوي الآمن 100% عبر wa.me.</p>
        </div>
        <div class="wa-table-wrap">
          <table class="wa-table">
            <thead>
              <tr><th>الحملة</th><th>الحالة</th><th>التقدم</th><th>تفاعل / إلغاء</th><th>إجراءات</th></tr>
            </thead>
            <tbody>
              ${campaigns.length ? campaigns.map(cp => {
                const pct = cp.total_targets ? Math.min(100, Math.round((cp.sent_count / cp.total_targets) * 100)) : 0;
                return `<tr>
                  <td><strong>${E(cp.title)}</strong><br><small style="color:#697f96">${E(cp.segment)} · ${formatDateTime(cp.created_at)}</small>${cp.pause_reason ? `<br><small style="color:#9e2a25">${E(cp.pause_reason)}</small>` : ''}</td>
                  <td><span class="wa-tag ${cp.status === 'safety_paused' ? 'optout' : cp.status === 'running' ? 'ok' : ''}">${E(CAMPAIGN_STATUSES[cp.status] || cp.status)}</span></td>
                  <td>
                    <div class="wa-progress"><span style="width:${pct}%"></span></div>
                    <small>${cp.sent_count} / ${cp.total_targets} مرسل · ${cp.delivered_count} مستلم · ${cp.failed_count} فشل</small>
                  </td>
                  <td><small>ردود: ${cp.reply_count} · إيقاف: ${cp.optout_count}</small></td>
                  <td>
                    <div class="wa-actions-row">
                      ${['draft', 'paused', 'safety_paused'].includes(cp.status) ? `<button type="button" class="ghost-btn" data-camp-act="start" data-camp-id="${E(cp.id)}">▶ تشغيل</button>` : ''}
                      ${cp.status === 'running' ? `<button type="button" class="ghost-btn" data-camp-act="pause" data-camp-id="${E(cp.id)}">⏸ إيقاف مؤقت</button>` : ''}
                      ${['draft', 'running', 'paused'].includes(cp.status) ? `<button type="button" class="ghost-btn" data-assisted-open="${E(cp.id)}">📲 طابور wa.me الآمن</button>` : ''}
                      ${cp.status === 'running' && state.caps?.metaCloudConfigured ? `<button type="button" class="ghost-btn" data-meta-dispatch="${E(cp.id)}">☁ إرسال دفعة Meta</button>` : ''}
                      ${['draft', 'running', 'paused', 'safety_paused'].includes(cp.status) ? `<button type="button" class="ghost-btn" data-camp-act="cancel" data-camp-id="${E(cp.id)}">إلغاء</button>` : ''}
                    </div>
                  </td>
                </tr>`;
              }).join('') : '<tr><td colspan="5">لا توجد حملات بعد.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
      <dialog id="waAssistedDialog" class="wa-dialog"><div id="waAssistedBody"></div></dialog>
    `;
  }

  function renderSimulator() {
    const settings = state.dash?.settings || {};
    return `
      <section class="wa-card">
        <div>
          <h2>محاكي الردود الذكية المباشر (اختبار بالأسعار الحية)</h2>
          <p class="wa-card-sub">جرّب أي سؤال عميل بالعامية المصرية أو الإنجليزية قبل التشغيل الفعلي. المحاكي يستخدم نفس محرك الكتالوج والذكاء المتصل بالسيرفر ويجلب الأسعار الحية من Supabase.</p>
        </div>
        <div class="wa-chat-log" style="border:1px solid #e1e8f0;border-radius:12px;padding:14px;min-height:240px;background:#fafcff">
          ${state.simHistory.length ? state.simHistory.map(item => `
            <div class="wa-bubble ${item.role === 'user' ? 'inbound' : 'outbound'}">
              <div>${E(item.content)}</div>
              ${item.meta ? `<small>${E(item.meta)}</small>` : ''}
            </div>
          `).join('') : '<p class="wa-card-sub">اكتب سؤالًا مثل: "عايز اشتراك مونتاج في حدود 350 جنيه" أو "إليفن لابس 3 شهور بكام؟" أو "إيقاف".</p>'}
        </div>
        <form id="waSimForm" class="wa-form">
          <label>مزود الذكاء للتجربة
            <select name="ai_provider">
              ${AI_PROVIDERS.map(([v, l]) => `<option value="${v}" ${(settings.ai_provider || 'hybrid') === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </label>
          <label>اسم الموديل (اختياري)
            <input type="text" name="ai_model" value="${E(settings.ai_model || '')}" placeholder="مثال: gemini-2.5-flash أو qwen2.5:7b">
          </label>
          <label class="wide">رسالة العميل الافتراضية
            <textarea name="text" rows="2" required maxlength="1200" placeholder="اكتب رسالة العميل هنا…"></textarea>
          </label>
          <div class="wide wa-actions-row">
            <button type="submit" class="primary">اختبار الرد الذكي الآن</button>
            <button type="button" class="ghost-btn" id="waSimReset">مسح المحادثة</button>
          </div>
        </form>
      </section>
    `;
  }

  function defaultRadarDraft(kind, item) {
    const first = String(item?.customer_name || '').trim().split(/\s+/)[0];
    const greet = first ? ` يا ${first}` : '';
    if (kind === 'unpaid_due') {
      const prod = item?.items?.[0]?.product || 'الاشتراك';
      const owed = Number(item?.owed_egp || 0);
      return `أهلًا بيك${greet} في *MASTER STORE* 👋\nحبينا نتابع معاك بلطف بخصوص *${prod}* المعلّق${owed > 0 ? ` (${owed} جنيه)` : ''} ✨\nلو لسه محتاج تفعّله ابعتلنا هنا وهنجهزهولك حالًا، ولو حابب تلغيه قولي عادي جدًا 💬`;
    }
    if (kind === 'pending_fulfillment') {
      return `أهلًا بيك${greet} ✨ طلبك *${item?.product || 'الاشتراك'}* مسجّل عندنا وبنتابع تفعيله معاك حالًا. لو محتاج أي مساعدة ابعتلنا هنا ✅`;
    }
    return `أهلًا بيك${greet} ونعتذر جدًا عن التأخير في الرد 🙏\nبخصوص رسالتك السابقة${item?.last_message ? ` ("${String(item.last_message).slice(0, 60)}")` : ''}، حابب لسه نكمّل التفاصيل والأسعار؟ ✨`;
  }

  function renderRadar() {
    const r = state.radarData || {};
    const sum = r.summary || state.dash?.radar_summary || {};
    const dues = r.unpaid_dues || [];
    const forgotten = r.forgotten_chats || [];
    const pendingFulfill = r.pending_fulfillment || [];
    const expiring = r.expiring_soon || [];
    const alerts = state.alertsData?.alerts || [];
    const discounts = state.alertsData?.discounts || [];
    const openAlertsCount = Number(state.alertsData?.open_count ?? state.dash?.alerts_summary?.open_alerts ?? 0);
    const draftFor = (key, kind, item) => state.radarDrafts[key] ?? defaultRadarDraft(kind, item);
    const alertLabels = {
      payment: '💳 مدفوعات / إيصال',
      complaint: '🚨 شكوى / مشكلة',
      handoff: '🙋 طلب موظف',
      discount_granted: '🏷️ خصم خاص اتعرض',
      discount_request: '💸 طلب خصم / فصال',
      competitor_mention: '🕵️ مقارنة بمنافس',
      special_request: '🧩 طلب خاص',
      off_topic: '🗨️ موضوع خارج المتجر',
      hot_lead: '🔥 عميل جاهز للشراء'
    };

    return `
      <div class="wa-kpi-grid">
        <article class="wa-kpi"><small>تنبيهات الموظف الذكي المفتوحة</small><b>${openAlertsCount}</b><span>آخر خصومات ذكية (≤10%): ${discounts.length}</span></article>
        <article class="wa-kpi"><small>عملاء عليهم مستحقات / طلبات معلقة</small><b>${Number(sum.unpaid_customers || 0)}</b><span>${Number(sum.total_owed_egp || 0)} جنيه (${Number(sum.unpaid_items || 0)} سجل)</span></article>
        <article class="wa-kpi"><small>محادثات لم يُرد عليها / منسية</small><b>${Number(sum.forgotten_chats_count || 0)}</b><span>متأخرة +${state.radarStaleHours}س: ${Number(sum.stale_chats_count || 0)}</span></article>
        <article class="wa-kpi"><small>طلبات مدفوعة بانتظار التفعيل</small><b>${Number(sum.pending_fulfillment_count || 0)}</b><span>تنتهي خلال 7 أيام: ${Number(sum.expiring_soon_count || 0)}</span></article>
      </div>

      <section class="wa-card">
        <div>
          <h2>🚨 تنبيهات البوت المباشرة لصاحب المتجر (${alerts.length})</h2>
          <p class="wa-card-sub">أي عميل يطلب خصم أو يبعت إيصال أو يطلب حاجة خاصة أو يتكلم خارج المتجر، البوت بيبعتلك رسالة واتساب فورية ويسجلها هنا. يمكنك أيضًا إرسال <b>تنبيهات</b> أو <b>خصومات</b> أو <b>تقرير</b> لنفسك على واتساب.</p>
        </div>
        ${alerts.length ? `<div style="display:grid;gap:10px">${alerts.slice(0, 15).map(a => `
          <div style="border:1px solid ${a.resolved ? '#e1e8f0' : '#f3c5c5'};border-radius:12px;padding:12px;display:grid;gap:6px;background:${a.resolved ? '#fafcfe' : '#fff'}">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">
              <div><span class="wa-tag ${a.severity === 'high' && !a.resolved ? 'handoff' : ''}">${E(alertLabels[a.kind] || a.kind)}</span> <strong dir="auto">${E(a.display_name || a.phone)}</strong> <small dir="ltr" style="color:#5c748d">+${E(a.phone)}</small></div>
              <div class="wa-actions-row">
                ${a.resolved ? '<span class="wa-tag ok">تمت المراجعة ✅</span>' : `<button type="button" class="ghost-btn" data-resolve-alert="${E(a.id)}">✅ تم</button>`}
                <button type="button" class="ghost-btn" data-radar-open-chat="${E(a.phone)}">💬 المحادثة</button>
                <a class="ghost-btn" href="https://wa.me/${E(a.phone)}" target="_blank" rel="noopener">📲 واتساب ↗</a>
              </div>
            </div>
            <div style="font-size:12px;color:#273b52">${E(a.summary || '')}</div>
            ${a.customer_message ? `<div style="font-size:11px;color:#5c748d">كلام العميل: "${E(a.customer_message.slice(0, 180))}"</div>` : ''}
          </div>`).join('')}</div>` : '<p class="wa-card-sub">لا توجد تنبيهات مسجّلة حتى الآن ✨</p>'}
      </section>

      <section class="wa-card" id="waCreditControlsCard">
        <div>
          <h2>🚫 قائمة منع الآجل والتذكير اليومي بالسداد (${(state.creditControls || []).length})</h2>
          <p class="wa-card-sub">الأرقام هنا ممنوعة نهائيًا من الدفع الآجل أو الخصومات أو الإعلانات. يمكنك حظر رد البوت نهائيًا لأي رقم، أو تفعيل تذكير سداد يومي تلقائي في الموعد المحدد بتوقيت القاهرة (10–20).</p>
        </div>
        ${(state.creditControls || []).length ? `<div style="display:grid;gap:10px;margin-bottom:14px">${(state.creditControls || []).map(cc => `
          <div style="border:1px solid ${cc.block_bot_reply ? '#f3b7b7' : '#e1e8f0'};border-radius:12px;padding:12px;display:grid;gap:8px;background:${cc.block_bot_reply ? '#fffafa' : '#fff'}">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
                <strong dir="auto">${E(cc.display_name || cc.phone)}</strong>
                <small dir="ltr" style="color:#5c748d">+${E(cc.phone)}</small>
                ${cc.block_bot_reply ? '<span class="wa-tag handoff">البوت محظور من الرد نهائيًا</span>' : ''}
                ${cc.no_deferred ? '<span class="wa-tag" style="background:#fff4db;color:#7a4b00;border-color:#f0cd79">ممنوع الآجل (مقدم فقط)</span>' : ''}
                ${cc.daily_reminder_enabled ? `<span class="wa-tag ok">تذكير يومي ${Number(cc.reminder_hour || 13)}:00${cc.last_reminded_day ? ` · آخر حالة: ${E(cc.last_reminder_status || 'claimed')} (${E(cc.last_reminded_day)})` : ''}</span>` : ''}
              </div>
              <div class="wa-actions-row">
                <button type="button" class="ghost-btn" data-cc-edit="${E(cc.phone)}">✏️ تعديل</button>
                <button type="button" class="ghost-btn" data-cc-toggle-bot="${E(cc.phone)}" data-cc-val="${cc.block_bot_reply ? '0' : '1'}">${cc.block_bot_reply ? '▶ فك حظر البوت' : '🔇 حظر رد البوت'}</button>
                <button type="button" class="ghost-btn" data-cc-toggle-rem="${E(cc.phone)}" data-cc-val="${cc.daily_reminder_enabled ? '0' : '1'}">${cc.daily_reminder_enabled ? '⏸ إيقاف التذكير' : '🔔 تفعيل التذكير اليومي'}</button>
                <button type="button" class="ghost-btn" data-radar-open-chat="${E(cc.phone)}">💬 المحادثة</button>
                <button type="button" class="ghost-btn" data-cc-remove="${E(cc.phone)}">🗑 إزالة</button>
              </div>
            </div>
            ${cc.reason ? `<div style="font-size:12px;color:#273b52">السبب: ${E(cc.reason)}</div>` : ''}
            ${cc.daily_reminder_enabled && cc.reminder_message ? `<div style="font-size:11px;color:#5c748d;white-space:pre-line">نص التذكير اليومي: ${E(cc.reminder_message)}</div>` : ''}
          </div>`).join('')}</div>` : '<p class="wa-card-sub">لا توجد أرقام مضافة في قائمة منع الآجل حتى الآن.</p>'}
        <form id="waCreditForm" class="wa-form">
          <label>رقم الهاتف (بصيغة مصرية أو دولية)
            <input type="text" name="phone" required placeholder="010xxxxxxxx أو 2010xxxxxxxx">
          </label>
          <label>الاسم (اختياري)
            <input type="text" name="display_name" maxlength="120" placeholder="مثال: Hadf أو Yaz">
          </label>
          <label>ساعة إرسال التذكير اليومي (10–20 بتوقيت القاهرة)
            <input type="number" name="reminder_hour" min="10" max="20" value="13">
          </label>
          <label>السبب / الملاحظة الإدارية
            <input type="text" name="reason" maxlength="400" placeholder="ممنوع تأخير أي فلوس أو آجل نهائيًا">
          </label>
          <label class="wide">نص التذكير اليومي بالسداد (اتركه فارغًا لاستخدام الصيغة الافتراضية بالمحفظة وإنستا باي)
            <textarea name="reminder_message" rows="3" maxlength="1500" placeholder="تذكير يومي بخصوص المبلغ المستحق سداده..."></textarea>
          </label>
          <label class="wa-check">
            <input type="checkbox" name="no_deferred" checked>
            ممنوع الدفع الآجل نهائيًا (الدفع مقدم فقط + منع الخصومات والعروض)
          </label>
          <label class="wa-check">
            <input type="checkbox" name="block_bot_reply">
            منع رد البوت نهائيًا على هذا الرقم
          </label>
          <label class="wa-check">
            <input type="checkbox" name="daily_reminder_enabled">
            إرسال تذكير يومي تلقائي بالسداد (يعمل فقط إذا لم يكن رد البوت محظورًا)
          </label>
          <div class="wide wa-actions-row">
            <button type="submit" class="primary">حفظ في قائمة منع الآجل</button>
          </div>
        </form>
      </section>

      ${discounts.length ? `<section class="wa-card">
        <div>
          <h2>🏷️ سجل الخصومات الذكية الممنوحة (بحد أقصى 10%)</h2>
          <p class="wa-card-sub">البوت لا يمنح خصمًا إلا لفرص البيع الجادة وبحد أقصى صارم 10% ومُسجّل بالكامل هنا.</p>
        </div>
        <div style="display:grid;gap:8px">${discounts.slice(0, 12).map(d => `
          <div style="border:1px solid #e1e8f0;border-radius:10px;padding:10px 12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;background:#fff">
            <div><strong dir="ltr">+${E(d.phone)}</strong> · ${E(d.plan_label || d.product_id)}</div>
            <div><span class="wa-tag ok">خصم ${Number(d.pct || 0)}%</span></div>
          </div>`).join('')}</div>
      </section>` : ''}

      <section class="wa-card">
        <div>
          <h2>💰 عملاء عليهم فلوس أو طلبات غير مدفوعة (${dues.length})</h2>
          <p class="wa-card-sub">تم تجميعها تلقائيًا بدون تكرار من CRM وطلبات الموقع المعلّقة. يمكنك توليد صياغة ذكية بالذكاء الاصطناعي وإرسالها عبر البوت أو فتحها في واتساب.</p>
        </div>
        ${dues.length ? `<div style="display:grid;gap:12px">${dues.map(item => {
          const key = 'due:' + item.phone;
          const prod = (item.items || []).map(x => x.product).filter(Boolean).slice(0, 2).join(' + ') || 'طلب متجر';
          const draft = draftFor(key, 'unpaid_due', item);
          return `<div style="border:1px solid #e1e8f0;border-radius:12px;padding:14px;display:grid;gap:8px;background:#fff">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">
              <div><strong dir="auto">${E(item.customer_name || item.phone)}</strong> <small dir="ltr" style="color:#5c748d">+${E(item.phone)}</small></div>
              <div style="display:flex;gap:8px;align-items:center;font-size:12px">
                <span class="wa-tag handoff">${E(item.owed_egp)} جنيه (${Number(item.items_count || 1)})</span>
                <span style="color:#657c94">منذ ${Number(item.days_waiting || 0)} يوم</span>
              </div>
            </div>
            <div style="font-size:12px;color:#4a637c">${E(prod)}${item.items?.[0]?.note ? ' · ملاحظة: ' + E(item.items[0].note) : ''}</div>
            <textarea rows="2" data-radar-text="${E(key)}" style="width:100%;padding:8px 10px;border:1px solid #d5e0ec;border-radius:8px;font-size:12px">${E(draft)}</textarea>
            <div class="wa-actions-row">
              <button type="button" class="ghost-btn" data-radar-ai="${E(key)}" data-radar-kind="unpaid_due" data-radar-phone="${E(item.phone)}" data-radar-name="${E(item.customer_name)}" data-radar-prod="${E(prod)}" data-radar-owed="${E(item.owed_egp)}">🤖 صياغة ذكية</button>
              <button type="button" class="primary" data-radar-send="${E(key)}" data-radar-phone="${E(item.phone)}" data-radar-name="${E(item.customer_name)}">✉️ إرسال بالبوت الآن</button>
              <a class="ghost-btn" href="https://wa.me/${E(item.phone)}?text=${encodeURIComponent(draft)}" target="_blank" rel="noopener">📲 فتح واتساب ↗</a>
            </div>
          </div>`;
        }).join('')}</div>` : '<p class="wa-card-sub">لا توجد مبالغ أو طلبات معلقة غير مدفوعة حاليًا 🎉</p>'}
      </section>

      <section class="wa-card">
        <div>
          <h2>💬 عملاء بعتوا ومحتاجين حاجة / لم يُرد عليهم (${forgotten.length})</h2>
          <p class="wa-card-sub">تشمل كل المحادثات المستوردة والجديدة التي كانت آخر رسالة فيها من العميل ولم يُرد عليها بعد. ملاحظة: يمكنك أيضًا كتابة كلمة <b>تقرير</b> لنفسك في واتساب على رقمك المربوط ليصلك هذا الملخص فورًا!</p>
        </div>
        ${forgotten.length ? `<div style="display:grid;gap:12px">${forgotten.map(item => {
          const key = 'chat:' + item.phone;
          const draft = draftFor(key, 'forgotten_chat', item);
          return `<div style="border:1px solid #e1e8f0;border-radius:12px;padding:14px;display:grid;gap:8px;background:#fff">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">
              <div><strong dir="auto">${E(item.customer_name || item.phone)}</strong> <small dir="ltr" style="color:#5c748d">+${E(item.phone)}</small></div>
              <div style="display:flex;gap:8px;align-items:center;font-size:12px">
                <span class="wa-tag ${item.is_stale ? 'handoff' : ''}">بانتظار رد منذ ${E(item.hours_waiting)} ساعة</span>
                ${Number(item.owed_egp || 0) > 0 ? `<span class="wa-tag handoff">عليه ${E(item.owed_egp)} ج</span>` : ''}
              </div>
            </div>
            <div style="font-size:12px;color:#334b63;background:#f5f8fc;padding:8px 10px;border-radius:8px">آخر رسالة من العميل: "${E(item.last_message)}"</div>
            <textarea rows="2" data-radar-text="${E(key)}" style="width:100%;padding:8px 10px;border:1px solid #d5e0ec;border-radius:8px;font-size:12px">${E(draft)}</textarea>
            <div class="wa-actions-row">
              <button type="button" class="ghost-btn" data-radar-ai="${E(key)}" data-radar-kind="forgotten_chat" data-radar-phone="${E(item.phone)}" data-radar-name="${E(item.customer_name)}" data-radar-last="${E(item.last_message)}" data-radar-hours="${E(item.hours_waiting)}">🤖 متابعة ذكية</button>
              <button type="button" class="primary" data-radar-send="${E(key)}" data-radar-phone="${E(item.phone)}" data-radar-name="${E(item.customer_name)}">✉️ إرسال بالبوت الآن</button>
              <button type="button" class="ghost-btn" data-radar-open-chat="${E(item.phone)}">📂 فتح الشات</button>
              <a class="ghost-btn" href="https://wa.me/${E(item.phone)}?text=${encodeURIComponent(draft)}" target="_blank" rel="noopener">📲 واتساب ↗</a>
            </div>
          </div>`;
        }).join('')}</div>` : '<p class="wa-card-sub">ممتاز! لا توجد محادثات منسية بدون رد حاليًا ✅</p>'}
      </section>

      ${(pendingFulfill.length || expiring.length) ? `
        <section class="wa-card">
          <h2>⏳ مدفوعات تنتظر التفعيل (${pendingFulfill.length}) واشتراكات تنتهي قريبًا (${expiring.length})</h2>
          <div style="display:grid;gap:8px">
            ${pendingFulfill.map(p => `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px;border:1px solid #f5cf86;background:#fffbf0;border-radius:10px;font-size:12px">
              <span><b>⏳ مدفوع ولم يُفعّل:</b> ${E(p.customer_name)} (<span dir="ltr">+${E(p.phone)}</span>) · ${E(p.product)} ${E(p.plan)} ${p.notes ? '· ' + E(p.notes) : ''}</span>
              <a class="ghost-btn" href="https://wa.me/${E(p.phone)}?text=${encodeURIComponent(defaultRadarDraft('pending_fulfillment', p))}" target="_blank" rel="noopener">تواصل واتساب ↗</a>
            </div>`).join('')}
            ${expiring.map(e => `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px;border:1px solid #dbe5f0;border-radius:10px;font-size:12px">
              <span><b>🔔 ينتهي في ${E(e.ends_on)}:</b> ${E(e.customer_name)} (<span dir="ltr">+${E(e.phone)}</span>) · ${E(e.product)}</span>
              <a class="ghost-btn" href="https://wa.me/${E(e.phone)}" target="_blank" rel="noopener">تذكير تجديد ↗</a>
            </div>`).join('')}
          </div>
        </section>
      ` : ''}
    `;
  }

  function renderConnection() {
    const w = primaryWorker();
    const s = state.dash?.settings || {};
    const caps = state.caps || {};
    const prov = caps.providers || {};

    return `
      <div class="wa-card">
        <div>
          <h2>حالة الربط ورمز QR (WhatsApp Web / Cloud API)</h2>
          <p class="wa-card-sub">يمكنك تشغيل العامل المستمر (whatsapp-worker) على Railway أو VPS أو جهازك لمسح الـ QR مجانًا، أو ربط Meta Cloud API الرسمي على Vercel، أو العمل بالوضع اليدوي الآمن.</p>
        </div>
        <div class="wa-qr-box">
          <div>
            ${w?.connection_state === 'qr_pending' && w?.qr_payload
              ? '<canvas id="waQrCanvas" width="220" height="220" aria-label="رمز QR لربط الواتساب"></canvas>'
              : `<div style="width:180px;height:140px;display:grid;place-items:center;background:#fff;border:1px solid #dbe5f0;border-radius:12px;text-align:center;padding:12px;font-size:12px;color:#4a637c">${w?.connection_state === 'connected' ? '✅ متصل برقم<br><b dir="ltr">+' + E(w.phone_number || '') + '</b>' : 'لا يوجد QR نشط حاليًا.<br>شغّل العامل لعرض الرمز هنا.'}</div>`
            }
          </div>
          <div style="display:grid;gap:8px;flex:1;min-width:220px">
            <div>الحالة الحالية: <span class="wa-status-pill" data-state="${E(w?.connection_state || 'disconnected')}">${E(WORKER_STATES[w?.connection_state] || 'غير متصل')}</span></div>
            <small>معرّف العامل: <b>${E(w?.worker_id || 'لم يتصل بعد')}</b> · آخر نبضة: ${formatDateTime(w?.updated_at)}</small>
            <small>حصة الحملات المرسلة: <b>${Number(w?.sent_today || 0)} / ${Number(s.daily_broadcast_cap || 5)} اليوم</b> · <b>${Number(w?.sent_this_hour || 0)} / ${Number(s.hourly_broadcast_cap || 2)} هذه الساعة</b></small>
            ${w?.last_error ? `<small style="color:#a02b24">آخر تنبيه: ${E(w.last_error)}</small>` : ''}
            <div class="wa-actions-row">
              <button type="button" class="ghost-btn" id="waRefreshStatus">🔄 تحديث حالة الربط والـ QR</button>
              <button type="button" class="ghost-btn" id="waRelinkResyncBtn" ${w?.connection_state==='qr_pending'?'disabled':''}>📥 إعادة الربط لطلب السجل المتاح</button>
            </div>
          </div>
        </div>

        <div>
          <h3 style="margin-bottom:10px">حالة مزودي الذكاء والقنوات على السيرفر (تُقرأ من متغيرات البيئة بأمان)</h3>
          <div class="wa-cap-grid">
            ${[
              ['Meta Cloud API', caps.metaCloudConfigured],
              ['Supabase Service Role', caps.supabaseServiceConfigured],
              ['Ollama المحلي (مجاني)', prov.ollama],
              ['Gemini API', prov.gemini],
              ['Groq API', prov.groq],
              ['OpenRouter / OpenAI / DarkAPI', prov.openrouter || prov.openai_compatible || prov.darkapi]
            ].map(([label, ok]) => `<div class="wa-cap-item"><span>${E(label)}</span><span class="wa-tag ${ok ? 'ok' : ''}">${ok ? 'مُفعّل' : 'غير مُعد'}</span></div>`).join('')}
          </div>
        </div>

        <div>
          <h3 style="margin-bottom:10px">مقارنة طرق التشغيل الأربعة (متى تستخدم كل طريقة؟)</h3>
          <div class="wa-compare-grid">
            <div class="wa-compare-card"><b>1) النظام الهجين (الموصى به)</b>يدمج رد الكتالوج الفوري المجاني + ذكاء مفتوح، ويدعم استقبال وردود Baileys (QR) أو Meta Cloud API حسب الإعداد المتاح، مع تحويل أي عميل غير مغطى لفريق الدعم.</div>
            <div class="wa-compare-card"><b>2) WhatsApp Web (Baileys QR)</b>بدون رسوم لكل رسالة من Meta، لكنه يعمل على خادم مستمر (Railway/VPS/جهازك) ولا يعمل على Vercel وحده. الإرسال المكثف يسبب حظرًا لذلك نطبق سقفًا يوميًا وتأخيرًا عشوائيًا.</div>
            <div class="wa-compare-card"><b>3) Meta Cloud API الرسمي</b>يعمل مباشرة على Vercel عبر Webhook وهو الأكثر أمانًا ضد الحظر، لكن منذ أكتوبر 2026 المجاني هو 1,000 رسالة خدمة شهريًا فقط ورسائل الإعلانات مدفوعة من Meta.</div>
            <div class="wa-compare-card"><b>4) الوضع اليدوي الآمن (Assisted 0% Ban)</b>الذكاء الاصطناعي يجهّز الردود وقائمة العملاء السابقين وروابط wa.me المخصصة، وتضغط أنت إرسال لكل عميل يدويًا — أمان 100% من حظر الأتمتة.</div>
          </div>
        </div>
      </div>

      <section class="wa-card">
        <h2>إعدادات الموظف الذكي وضوابط مكافحة الحظر</h2>
        <form id="waSettingsForm" class="wa-form">
          <div class="wide wa-actions-row">
            <span style="font-size:11px;color:#516a84;font-weight:700">قوالب الحماية الجاهزة:</span>
            <button type="button" class="ghost-btn" data-settings-preset="ultra">🛡️ أمان فائق (2–5 رسائل/يوم · 10 ص–10 م)</button>
            <button type="button" class="ghost-btn" data-settings-preset="gentle">🌿 هادئ (15 رسالة/يوم)</button>
            <button type="button" class="ghost-btn" data-settings-preset="normal">⚡ متوسط (40 رسالة/يوم)</button>
          </div>
          <label class="wide wa-check">
            <input type="checkbox" name="bot_enabled" ${s.bot_enabled !== false ? 'checked' : ''}>
            تفعيل الرد الآلي الذكي على رسائل العملاء الواردة (بأسلوب موظف متعاون)
          </label>
          <label>وضع القناة المفضلة
            <select name="channel_mode">
              ${CHANNEL_MODES.map(([v, l]) => `<option value="${v}" ${s.channel_mode === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </label>
          <label>محرك الذكاء الاصطناعي
            <select name="ai_provider">
              ${AI_PROVIDERS.map(([v, l]) => `<option value="${v}" ${s.ai_provider === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </label>
          <label>اسم الموديل المخصص (اختياري)
            <input type="text" name="ai_model" maxlength="120" value="${E(s.ai_model || '')}" placeholder="اتركه فارغًا للافتراضي الذكي">
          </label>
          <label>فترة التهدئة للعميل الواحد (ثانية)
            <input type="number" name="auto_reply_cooldown_sec" min="0" max="300" value="${Number(s.auto_reply_cooldown_sec ?? 3)}">
          </label>
          <label>الحد الأقصى لإعلانات الحملة يوميًا
            <input type="number" name="daily_broadcast_cap" min="1" max="500" value="${Number(s.daily_broadcast_cap ?? 5)}">
          </label>
          <label>الحد الأقصى للإرسال في الساعة
            <input type="number" name="hourly_broadcast_cap" min="1" max="120" value="${Number(s.hourly_broadcast_cap ?? 2)}">
          </label>
          <label>أقل فاصل زمني بين رسائل الحملة (ثانية)
            <input type="number" name="min_delay_sec" min="5" max="3600" value="${Number(s.min_delay_sec ?? 180)}">
          </label>
          <label>أقصى فاصل زمني بين رسائل الحملة (ثانية)
            <input type="number" name="max_delay_sec" min="10" max="3600" value="${Number(s.max_delay_sec ?? 480)}">
          </label>
          <label>بداية ساعات الهدوء بتوقيت القاهرة (0-23)
            <input type="number" name="quiet_hours_start" min="0" max="23" value="${Number(s.quiet_hours_start ?? 22)}">
          </label>
          <label>نهاية ساعات الهدوء بتوقيت القاهرة (0-23)
            <input type="number" name="quiet_hours_end" min="0" max="23" value="${Number(s.quiet_hours_end ?? 10)}">
          </label>
          <label>إيقاف الحملة تلقائيًا بعد عدد أخطاء متتالية
            <input type="number" name="auto_pause_on_failures" min="1" max="20" value="${Number(s.auto_pause_on_failures ?? 3)}">
          </label>
          <label>فترة منع تكرار الإعلان لنفس العميل (ساعة)
            <input type="number" name="recipient_cooldown_hours" min="1" max="720" value="${Number(s.recipient_cooldown_hours ?? 72)}">
          </label>
          <label>رقم واتساب صاحب المتجر للتنبيهات الفورية
            <input type="tel" dir="ltr" name="owner_phone" maxlength="20" value="${E(s.owner_phone || '201500950624')}" placeholder="201500950624">
          </label>
          <label>الحد الأقصى للخصم الذكي (بحد أقصى صارم 10%)
            <input type="number" name="discount_max_pct" min="0" max="10" value="${Math.min(10, Math.max(0, Number(s.discount_max_pct ?? 10)))}">
          </label>
          <label class="wide wa-check">
            <input type="checkbox" name="owner_alerts_enabled" ${s.owner_alerts_enabled !== false ? 'checked' : ''}>
            إرسال تنبيهات فورية لصاحب المتجر على واتساب (طلب خصم / إيصال / طلب خاص / شكوى / كلام خارج المتجر)
          </label>
          <label class="wide wa-check">
            <input type="checkbox" name="discount_enabled" ${s.discount_enabled !== false ? 'checked' : ''}>
            السماح للبوت بمنح خصم ذكي محدود جدًا لفرص البيع الجادة فقط (بحد أقصى 10% ومُسجّل بالكامل)
          </label>
          <label class="wide wa-check">
            <input type="checkbox" name="proactive_enabled" ${s.proactive_enabled !== false ? 'checked' : ''}>
            تفعيل المبادرة التلقائية (البوت يبادر بإرسال رسائل ذكية مخصصة: شاتات منسية + طلبات معلقة + عروض)
          </label>
          <label>حد رسائل المبادرة اليومي (موصى به 2–5)
            <input type="number" name="proactive_daily_cap" min="1" max="15" value="${Number(s.proactive_daily_cap ?? 4)}">
          </label>
          <label>بداية ساعات المبادرة (القاهرة)
            <input type="number" name="proactive_window_start" min="0" max="23" value="${Number(s.proactive_window_start ?? 11)}">
          </label>
          <label>نهاية ساعات المبادرة (القاهرة)
            <input type="number" name="proactive_window_end" min="0" max="23" value="${Number(s.proactive_window_end ?? 21)}">
          </label>
          <label>فترة التهدئة لنفس العميل في المبادرة (أيام)
            <input type="number" name="proactive_cooldown_days" min="1" max="90" value="${Number(s.proactive_cooldown_days ?? 7)}">
          </label>
          <label>أقل فاصل بين رسالتي مبادرة (دقيقة)
            <input type="number" name="proactive_min_gap_min" min="5" max="240" value="${Number(s.proactive_min_gap_min ?? 25)}">
          </label>
          <label class="wide">توجيهات إضافية لشخصية الموظف الذكي (Persona)
            <textarea name="system_persona" rows="3" maxlength="2000" placeholder="مثال: ركّز على باقات الجرافيك والمونتاج، واذكر إمكانية الدفع بفودافون كاش وإنستاباي، ورد كموظف مبيعات مصري محترف.">${E(s.system_persona || '')}</textarea>
          </label>
          <div class="wide wa-actions-row">
            <button type="submit" class="primary">حفظ الإعدادات</button>
          </div>
        </form>
      </section>
      <section class="wa-card" style="margin-top:16px">
        <h3>التعلّم من المحادثات</h3>
        <p class="wa-card-sub">راجع أساليب البيع اللي ظهرت خلال آخر ١٨٠ يوم. الاعتماد بيوجّه صياغة الردود الذكية من غير نسخ رسائل أو أرقام أو أسعار. تقدر توقف أي أسلوب في أي وقت.</p>
        <button class="ghost-btn" type="button" id="waLearn">عرض الاقتراحات وتحديثها</button>
        <div id="waLearnRows" aria-live="polite"></div>
      </section>
      <section class="wa-card" style="margin-top:16px">
        <h3>🧠 تعليم البوت (معلومات وقواعد الإدارة)</h3>
        <p class="wa-card-sub">أي معلومة أو قاعدة تضيفها هنا — أو تبعتها من واتساب في شات نفسك بأمر <b>علّم: النص</b> — البوت بيحفظها ويلتزم بيها في ردوده مع كل العملاء (بدون كشف أسرار أو تعديل أسعار الكتالوج الحية).</p>
        <form id="waOwnerNoteForm" class="wa-form-grid" style="margin-top:10px">
          <label class="wide">أضف معلومة أو قاعدة جديدة للبوت
            <input type="text" name="note" required minlength="3" maxlength="500" placeholder="مثال: اشتراك كلود غير متاح حاليًا ونرشّح مكانه ChatGPT Plus أو Cursor">
          </label>
          <div class="wide wa-actions-row">
            <button type="submit" class="primary">➕ حفظ وتعليم البوت</button>
          </div>
        </form>
        <div class="wa-table-wrap" style="margin-top:12px">
          ${(Array.isArray(state.dash?.owner_notes) && state.dash.owner_notes.length) ? `
            <table class="wa-table">
              <thead><tr><th>#</th><th>المعلومة / القاعدة</th><th>المصدر</th><th>إجراء</th></tr></thead>
              <tbody>
                ${state.dash.owner_notes.map(n => `
                  <tr>
                    <td>#${Number(n.id || 0)}</td>
                    <td>${E(n.note || '')}</td>
                    <td>${n.source === 'whatsapp' ? 'واتساب' : 'لوحة التحكم'}</td>
                    <td><button type="button" class="ghost-btn" data-del-owner-note="${Number(n.id || 0)}">حذف</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : '<p class="wa-muted">لا توجد معلومات مضافة بعد. جرب تبعت في شات نفسك على واتساب: <b>علّم: اكتب قاعدتك هنا</b> أو أضفها من الخانة بالأعلى.</p>'}
        </div>
      </section>
    `;
  }

  function render() {
    const w = primaryWorker();
    const radarCount = Number(state.radarData?.summary?.attention_total ?? state.dash?.radar_summary?.attention_total ?? 0);
    const tabs = [
      ['sales','سجل الاشتراكات'],
      ['archive','أرشيف العملاء'],
      ['analytics', '📊 الإحصائيات والمبيعات'],
      ['radar', `🔍 المتأخرات والمنسيون${radarCount > 0 ? ' (' + radarCount + ')' : ''}`],
      ['inbox', '💬 المحادثات والتدخل البشري'],
      ['campaigns', '📣 حملات العملاء السابقين'],
      ['simulator', '🤖 محاكي الرد الذكي'],
      ['connection', '🔌 الربط والـ QR والحماية']
    ];

    let bodyHtml = '';
    if (state.tab === 'analytics') bodyHtml = renderAnalytics();
    else if (state.tab === 'archive') bodyHtml=renderArchive();
    else if (state.tab === 'sales') bodyHtml=renderSales();
    else if (state.tab === 'radar') bodyHtml = renderRadar();
    else if (state.tab === 'inbox') bodyHtml = renderInbox();
    else if (state.tab === 'campaigns') bodyHtml = renderCampaigns();
    else if (state.tab === 'simulator') bodyHtml = renderSimulator();
    else if (state.tab === 'connection') bodyHtml = renderConnection();

    root.innerHTML = `
      <div class="wa-head">
        <div>
          <span class="wa-eyebrow">MASTER STORE · WHATSAPP CRM & AI</span>
          <h1>نظام الرد الذكي وإحصائيات واتساب</h1>
          <p>إدارة الردود المفتوحة بالأسعار الحية، متابعة تحول الاستفسارات لمبيعات، وإطلاق حملات آمنة للعملاء السابقين.</p>
        </div>
        <div class="wa-head-actions">
          <span class="wa-status-pill" data-state="${E(w?.connection_state || 'disconnected')}">${E(WORKER_STATES[w?.connection_state] || 'غير متصل')}</span>
          <button type="button" class="ghost-btn" id="waReloadBtn">تحديث</button>
        </div>
      </div>
      <div id="waMsg" class="wa-msg" role="status" aria-live="polite" ${state.msg ? '' : 'hidden'} data-error="${state.msgError}">${E(state.msg)}</div>
      <div class="wa-tabs" role="tablist">
        ${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.tab === id}" class="${state.tab === id ? 'selected' : ''}" data-wa-tab="${id}">${label}</button>`).join('')}
      </div>
      <section class="wa-panel">${bodyHtml}</section>
    `;

    bindEvents();
    if (state.tab === 'connection' && w?.qr_payload) {
      drawQrMatrix(document.getElementById('waQrCanvas'), w.qr_payload);
    }
  }

  function bindLearning() {
    const show=root.querySelector('#waLearn');
    const area=root.querySelector('#waLearnRows');
    if(!show || !area)return;
    const labels={
      budget:'اسأل عن الميزانية مرة واحدة لو السعر عائق.',
      purpose:'افهم استخدام العميل قبل ترشيح باقة.',
      compare:'ابدأ بالفرق العملي وقارن الأسعار الحالية.',
      reassure:'اعترف بمخاوف العميل ووضّح حدود الضمان.',
      pause:'ادّي العميل وقت يفكر من غير ضغط.'
    };
    const statuses={pending:'للمراجعة',approved:'معتمد',dismissed:'مستبعد'};
    async function load(action='list',tactic_id=null){
      if(show.disabled)return;
      show.disabled=true;
      area.textContent='جاري مراجعة المحادثات…';
      try {
        const rows=await C.unwrap(C.client.rpc('ms_wa_playbook',{action,tactic_id}));
        if(!rows.length){area.textContent='لسه مفيش أمثلة كفاية لاقتراح أسلوب.';return;}
        area.innerHTML='<p class="wa-card-sub">الأعداد لعملاء مختلفين. بنحسب الاشتراك المدفوع النشط لو اتسجّل خلال ٤٨ ساعة بعد الرد. ده مؤشر للمراجعة ومش دليل إن الرد سبب البيع.</p>'+
          rows.map(({tactic,manual,paid,decision})=>{
            const button=(value,label)=>'<button type="button" class="ghost-btn" data-tactic="'+E(tactic)+'" data-decision="'+value+'">'+label+'</button>';
            return '<div class="wa-card"><strong>'+E(labels[tactic])+'</strong> · '+E(statuses[decision])+
              '<p>رد يدوي مع '+Number(manual)+' عميل · اشتراك مدفوع بعد الرد عند '+Number(paid)+' عميل</p><div class="wa-actions-row">'+
              (decision==='approved'?button('pending','إيقاف الاعتماد'):button('approved','اعتماد الأسلوب'))+
              (decision==='dismissed'?button('pending','رجوع للمراجعة'):button('dismissed','استبعاد'))+'</div></div>';
          }).join('');
      } catch {area.textContent='تعذّر التحقق من حالة الأساليب. اضغط على التحديث للمراجعة.';}
      finally {show.disabled=false;}
    }
    show.addEventListener('click',()=>load());
    area.addEventListener('click',e=>{
      const button=e.target.closest('[data-tactic]');
      if(button)load(button.dataset.decision,button.dataset.tactic);
    });
  }

  function bindEvents() {
    bindLearning();
    if(state.tab==='archive')bindArchive();
    root.querySelectorAll('[data-qa]').forEach(btn=>btn.addEventListener('click',async()=>{
      const phone=state.selectedPhone, op=btn.dataset.qa, enabled=btn.dataset.enabled==='1';
      if(op==='consent' && enabled && !confirm('هل طلب العميل صراحة في هذه الرسالة متابعة واحدة خلال ٢٤ ساعة؟ هذا يحفظ الموافقة فقط.'))return;
      btn.disabled=true;
      try{
        const result=await quality(op,{phone,id:btn.dataset.id,enabled});
        const thread=await adminRpc('thread_messages',{phone});
        if(phone===state.selectedPhone){state.threadData=thread;render();}
        notify(op==='style'?'عدد الردود المعتمدة للأسلوب '+result.samples:enabled?'سُجّلت الموافقة. راجع الرسالة قبل إرسالها من المتابعة.':'أُلغيت الموافقة.');
      }catch{notify('تعذر الحفظ. تأكد من أن الرسالة مؤهلة وحديثة.',true);}finally{btn.disabled=false;}
    }));
    root.querySelectorAll('[data-op]').forEach(btn=>btn.addEventListener('click',async()=>{
      const {op,id}=btn.dataset,row=sales?.find(r=>r.id===id);
      const args={id};
      if(op==='daily')args.enabled=!ops.daily;
      else if(op==='cost'){
        const value=prompt('إجمالي تكلفة الطلب لكل الوحدات والرسوم بالجنيه. امسح القيمة لو التكلفة غير معروفة.',row.cost==null?'':opsMoney(row.cost));
        if(value===null)return;
        const v=value.trim().replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[٫,]/,'.');
        if(v&&!/^\d{1,9}(?:\.\d{1,2})?$/.test(v))return notify('أدخل تكلفة صحيحة بالجنيه.',true);
        args.cost=v?Math.round(Number(v)*100):null;
      }else if(op==='renew'){
        args.enabled=!row.enabled;
        if(args.enabled&&!confirm('هل طلب '+row.name+' صراحةً تذكيره على واتساب باشتراك '+row.product+' قبل '+row.end+'؟ سيُرسل تلقائيًا مرة واحدة.'))return;
      }else return;
      btn.disabled=true;
      try{await operations(op,args);await refreshSales();notify('تم الحفظ.');}
      catch{notify('تعذر الحفظ. التذكير يحتاج اشتراكًا مدفوعًا نشطًا ورقم واتساب معروفًا يسمح بالتواصل.',true);}finally{btn.disabled=false;}
    }));
    root.querySelectorAll('[data-verify-sale]').forEach(btn=>btn.addEventListener('click',async()=>{
      const row=sales.find(r=>r.id===btn.dataset.verifySale);
      if(!row)return;
      const reference=window.prompt('بعد مراجعة حساب الاستلام بنفسك، أدخل مرجع العملية الفريد. لا تستخدم كلمة مرور أو كود تحقق.');
      if(!reference?.trim()||!confirm('تأكيد استلام '+Number(row.amount)/100+' جنيه مقابل '+row.product+' للعميل '+row.name+'؟'))return;
      btn.disabled=true;
      try{await quality('confirm',{id:row.id,amount:row.amount,reference:reference.trim()});await refreshSales();notify('تم تحديث السجل إلى مدفوع دون إنشاء طلب جديد.');}
      catch{notify('راجع المرجع والمبلغ. قد تكون العملية مسجلة بالفعل.',true);}finally{btn.disabled=false;}
    }));

    root.querySelector('#waSalesRefresh')?.addEventListener('click',refreshSales);
    root.querySelector('#waSalesFilter')?.addEventListener('submit',e=>{
      e.preventDefault(); salesSearch=e.target.elements.term.value;salesFilter=e.target.elements.filter.value;render();
    });
    root.querySelector('#waSalesCSV')?.addEventListener('click',()=>{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([salesCSV(visibleSales())],{type:'text/csv;charset=utf-8'}));
      a.download='Master-Store-'+new Date().toISOString().slice(0,10)+'.csv';
      a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
    root.querySelector('#waDirect')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget, v=Object.fromEntries(new FormData(form));
      const contact=state.threadData.contact, phone=contact.phone;
      if(Boolean(v.starts)!==Boolean(v.ends)||v.starts && v.ends<=v.starts)return notify('أدخل تاريخي التفعيل والنهاية بالترتيب أو اتركهما فارغين.',true);
      if(!confirm('تسجيل اشتراك واحد '+v.product+' بمبلغ '+v.amount+' جنيه، '+paymentLabel[v.payment]+'؟ تأكد إنه مش مسجل في الموقع.'))return;
      const button=form.querySelector('button');button.disabled=true;
      const id=form.dataset.request ||= crypto.randomUUID();
      try {
        const customer=contact.crm_contact_id?{id:contact.crm_contact_id}:{name:v.customer.trim(),phone,email:''};
        const subscription={product:v.product.trim(),plan:v.plan.trim(),reference:'WA-'+id,quantity:1,
          amount_piasters:Math.round(Number(v.amount)*100),payment_status:v.payment,ordered_on:new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo'}).format(new Date()),
          lifecycle:v.starts?'active':'pending',starts_on:v.starts||null,ends_on:v.ends||null,perpetual:false,notes:'بيع مباشر عبر واتساب'};
        const saved=await C.unwrap(C.client.rpc('master_store_crm_add_order',{request_id:id,customer,subscription}));
        if(saved?.contact_id)contact.crm_contact_id=saved.contact_id;
        state.tab='sales';salesSearch='';salesFilter='whatsapp';sales=null;render();await refreshSales();
      }catch(err){notify(C.errorText?.(err)||err.message,true);button.disabled=false;}
    });
    root.querySelector('#waReloadBtn')?.addEventListener('click', () => state.tab==='archive'?readArchive():state.tab==='sales'?refreshSales():loadDashboard());
    root.querySelectorAll('[data-wa-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.waTab;
        if(state.tab==='archive')return readArchive();
        if(state.tab==='sales')refreshSales();
        render();
      });
    });

    root.querySelector('#waDaysSelect')?.addEventListener('change', e => {
      state.days = Number(e.target.value) || 30;
      loadDashboard();
    });

    // Inbox events
    let searchTimer = null;
    root.querySelector('#waSearchInput')?.addEventListener('input', e => {
      state.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadDashboard(), 280);
    });
    root.querySelector('#waFilterSelect')?.addEventListener('change', e => {
      state.filter = e.target.value;
      loadDashboard();
    });
    root.querySelectorAll('[data-open-phone]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedPhone = btn.dataset.openPhone;
        try {
          state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone });
          render();
          const log = document.getElementById('waChatLog');
          if (log) log.scrollTop = log.scrollHeight;
        } catch (err) {
          notify(C.errorText?.(err) || err.message, true);
        }
      });
    });
    const coachRpc = (action,args) => C.unwrap(C.client.rpc('ms_wa_coach',{action,args}));
    root.querySelector('#waFloorForm')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const plan = String(form.get('plan')).trim().match(/\/products\/([a-z0-9-]+)\.html\?plan=(\d+)(?:$|&)/);
      if (!plan) return notify('أدخل رابط باقة محددة من المتجر.',true);
      const minimum = form.get('minimum') ? Math.round(Number(form.get('minimum'))*100) : null;
      if (minimum && !confirm('تطبيق حد '+minimum/100+' جنيه على '+plan[1]+' · '+plan[2]+' لكل العملاء؟')) return;
      try {
        const result=await coachRpc('floor',{product:plan[1],tier:Number(plan[2]),minimum});
        notify(result.minimum ? 'الحد المسجل '+result.minimum/100+' جنيه' : 'لا يوجد حد يدوي للباقة.');
      } catch(err) {notify(err.message,true);}
    });
    root.querySelectorAll('[data-correct]').forEach(btn=>btn.addEventListener('click',async()=>{
      const phone=state.selectedPhone;
      const correction=window.prompt('ملاحظة للردود القادمة لهذا العميل فقط، بدون بيانات حساسة أو أسعار. لن تُرسل كرسالة.');
      if (!correction?.trim()) return;
      try {
        await coachRpc('review',{phone,id:btn.dataset.correct,correction:correction.trim().slice(0,400)});
        const data=await adminRpc('thread_messages',{phone});
        if (phone===state.selectedPhone) {state.threadData=data;render();}
        notify('تم حفظ المراجعة.');
      } catch(err) {notify(err.message,true);}
    }));
    root.querySelector('#waTogglePause')?.addEventListener('click', async () => {
      try {
        await adminRpc('toggle_pause', { phone: state.selectedPhone });
        state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone });
        await loadDashboard();
        notify('تم تحديث حالة البوت لهذا العميل.');
      } catch (err) {
        notify(err.message, true);
      }
    });
    root.querySelector('#waToggleOptOut')?.addEventListener('click', async () => {
      try {
        await adminRpc('toggle_opt_out', { phone: state.selectedPhone });
        state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone });
        await loadDashboard();
        notify('تم تحديث حالة استقبال الإعلانات للعميل.');
      } catch (err) {
        notify(err.message, true);
      }
    });
    root.querySelector('#waHumanReplyForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.target;
      const body = form.elements.body.value.trim();
      const assistedOnly = form.elements.assisted_only.checked;
      if (!body || !state.selectedPhone) return;
      try {
        await adminRpc('queue_human_reply', {
          phone: state.selectedPhone,
          body,
          assisted_only: assistedOnly,
          channel: state.dash?.settings?.channel_mode === 'meta_cloud' ? 'meta_cloud' : 'baileys'
        });
        form.reset();
        state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone });
        await loadDashboard();
        notify(assistedOnly ? 'تم حفظ الرد اليدوي في السجل.' : 'تمت جدولة الرد للإرسال عبر القناة المتصلة.');
      } catch (err) {
        notify(err.message, true);
      }
    });

    // Campaign events
    const segSelect = root.querySelector('#waCampSegment');
    const customWrap = root.querySelector('#waCustomListWrap');
    if (segSelect && customWrap) {
      const syncCustom = () => {
        customWrap.hidden = segSelect.value !== 'custom_list';
        root.querySelector('#waAudienceFilter').hidden = !customWrap.hidden;
      };
      syncCustom();
      segSelect.addEventListener('change', syncCustom);
    }
    const campaignForm = root.querySelector('#waCampaignForm');
    const offerProduct = () => window.MasterCatalog?.products?.find(p=>p.id===campaignForm?.elements.product_id.value && !p.redirectTo);
    let generatedOffer = null;
    const setOffer = e => {
      if (generatedOffer && generatedOffer.id!==e.target.value) {
        for (const key of ['variant_1','variant_2','variant_3']) {
          const el = campaignForm.elements[key];
          if (el.value===generatedOffer[key]) el.value=el.defaultValue;
        }
        generatedOffer=null;
      }
      const urlInput = root.querySelector('#waCampUrl');
      if (urlInput) {
        urlInput.value = e.target.value
          ? `https://master-pi-six.vercel.app/products/${e.target.value}.html`
          : 'https://master-pi-six.vercel.app/';
      }
    };
    root.querySelector('#waCampProduct')?.addEventListener('change', setOffer);
    if (campaignForm && draftProduct) {
      const product = campaignForm.elements.product_id;
      if (Array.from(product.options).some(o=>o.value===draftProduct)) {
        product.value = draftProduct;
        setOffer({target:product});
        campaignForm.elements.title.value = 'عرض '+offerProduct().name;
      }
      draftProduct = '';
    }

    const PRESETS = {
      ultra: { daily: 5, hourly: 2, minDelay: 180, maxDelay: 480, quietStart: 22, quietEnd: 10, label: 'أمان فائق (2–5 رسائل/يوم)' },
      gentle: { daily: 15, hourly: 5, minDelay: 90, maxDelay: 220, quietStart: 23, quietEnd: 9, label: 'هادئ (15 رسالة/يوم)' },
      normal: { daily: 40, hourly: 12, minDelay: 35, maxDelay: 95, quietStart: 1, quietEnd: 8, label: 'متوسط (40 رسالة/يوم)' }
    };

    root.querySelectorAll('[data-camp-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const f = root.querySelector('#waCampaignForm');
        const p = PRESETS[btn.dataset.campPreset];
        if (!f || !p) return;
        f.elements.daily_cap.value = String(p.daily);
        f.elements.min_delay_sec.value = String(p.minDelay);
        f.elements.max_delay_sec.value = String(p.maxDelay);
        notify(`تم ضبط سرعة الحملة على قالب: ${p.label}.`);
      });
    });

    root.querySelectorAll('[data-settings-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const f = root.querySelector('#waSettingsForm');
        const p = PRESETS[btn.dataset.settingsPreset];
        if (!f || !p) return;
        f.elements.daily_broadcast_cap.value = String(p.daily);
        f.elements.hourly_broadcast_cap.value = String(p.hourly);
        f.elements.min_delay_sec.value = String(p.minDelay);
        f.elements.max_delay_sec.value = String(p.maxDelay);
        f.elements.quiet_hours_start.value = String(p.quietStart);
        f.elements.quiet_hours_end.value = String(p.quietEnd);
        notify(`تم تعبئة قالب الحماية: ${p.label}. اضغط "حفظ الإعدادات" لتفعيله.`);
      });
    });

    const parseCustomList = raw => String(raw || '')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const [phone, name, product] = line.split(/[,،\t|]/).map(s => (s || '').trim());
        return { phone, name: name || '', product: product || '' };
      });

    // The existing RPC's product_id parameter filters historical purchases, not the advertised item.
    function audienceArgs(form) {
      const segment = form.elements.segment.value;
      return {
        segment,
        product_id: segment==='custom_list' ? '' : form.elements.audience_product.value.trim(),
        custom_list: segment==='custom_list' ? parseCustomList(form.elements.custom_list.value) : []
      };
    }
    const previewBox = root.querySelector('#waAudiencePreview');
    let previewId = 0;
    function invalidatePreview() {
      previewId++;
      previewBox.textContent = '';
    }
    for (const key of ['segment','audience_product','custom_list']) {
      campaignForm?.elements[key]?.addEventListener('input', invalidatePreview);
      campaignForm?.elements[key]?.addEventListener('change', invalidatePreview);
    }
    async function previewAudience(form, args) {
      const id = ++previewId;
      previewBox.textContent = 'جاري حساب الشريحة…';
      const result = await adminRpc('audience_preview', args);
      if (id!==previewId || !form.isConnected || JSON.stringify(args)!==JSON.stringify(audienceArgs(form))) return;
      const count = Math.min(1000,Number(result.eligible_count));
      if (!Number.isInteger(count) || count<0) throw Error('تعذر التحقق من عدد المستلمين.');
      previewBox.innerHTML = previewHtml(result);
      if (!count) {
        const reason = result.total_found ? 'كل الأرقام مستبعدة بسبب إلغاء الاشتراك أو فترة الانتظار.'
          : args.segment==='custom_list' ? 'راجع أرقام القائمة المخصصة.'
          : args.product_id ? 'مفيش خدمة سابقة مطابقة للفلتر. راجع اسم الخدمة أو امسح الفلتر.'
          : 'مفيش عملاء في الشريحة دي حاليًا. اختار شريحة تانية أو قائمة مخصصة.';
        previewBox.insertAdjacentHTML('afterbegin','<p role="alert">'+reason+'</p>');
      } else if (result.eligible_count>1000) {
        previewBox.insertAdjacentHTML('afterbegin','<p>الحد الأقصى للحملة الواحدة ١٠٠٠ مستلم.</p>');
      }
      return count;
    }
    root.querySelector('#waPreviewAudienceBtn')?.addEventListener('click', async () => {
      try {
        await previewAudience(campaignForm,audienceArgs(campaignForm));
      } catch (err) {
        previewBox.textContent = 'تعذر حساب الشريحة. '+err.message;
      }
    });

    root.querySelector('#waGenVariantsBtn')?.addEventListener('click', async () => {
      const form = root.querySelector('#waCampaignForm');
      if (!form) return;
      const btn = root.querySelector('#waGenVariantsBtn');
      btn.disabled = true;
      try {
        const snapshot = JSON.stringify([...new FormData(form)]);
        const out = await adminApi('generate_campaign_copy', {
          product_id: form.elements.product_id.value,
          segment: form.elements.segment.value,
          offer_note: form.elements.offer_note.value
        });
        if (!form.isConnected || snapshot!==JSON.stringify([...new FormData(form)])) return;
        if (out.mode==='unavailable') return notify('تعذر تأكيد سعر أو توفر المنتج. راجع الكتالوج قبل إرسال الإعلان.',true);
        if (Array.isArray(out.variants)) {
          generatedOffer={id:form.elements.product_id.value,variant_1:out.variants[0],variant_2:out.variants[1],variant_3:out.variants[2]};
          if (out.variants[0]) form.elements.variant_1.value = out.variants[0];
          if (out.variants[1]) form.elements.variant_2.value = out.variants[1];
          if (out.variants[2]) form.elements.variant_3.value = out.variants[2];
        }
        if (out.offerUrl) form.elements.offer_url.value = out.offerUrl;
        notify(`تم توليد 3 صيغ (${out.mode === 'ai' ? 'ذكاء اصطناعي: ' + out.provider : 'قوالب الكتالوج الحية'}).`);
      } catch (err) {
        notify('تعذر توليد الصيغ: ' + err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    root.querySelector('#waCampaignForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const offer = offerProduct();
      const variants = [f.elements.variant_1.value, f.elements.variant_2.value, f.elements.variant_3.value]
        .map(v => offer ? v.trim().replaceAll('{product}',()=>offer.name) : v.trim())
        .filter(Boolean);
      if (!variants.length) return;
      const submit = f.querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const audience = audienceArgs(f);
        const snapshot = JSON.stringify([...new FormData(f)]);
        const count = await previewAudience(f,audience);
        if (count===undefined || snapshot!==JSON.stringify([...new FormData(f)])) return;
        if (!count) return previewBox.scrollIntoView({block:'center'});
        if (f.elements.start_now.checked && !confirm(`بدء الإرسال إلى ${count} مستلم من شريحة «${f.elements.segment.selectedOptions[0].text}»${offer?' لعرض '+offer.name:''}؟`)) return;
        const created = await adminRpc('create_campaign', {
          ...audience,
          title: f.elements.title.value.trim(),
          offer_url: f.elements.offer_url.value.trim(),
          message_variants: variants,
          include_stop_footer: f.elements.include_stop_footer.checked,
          start_now: f.elements.start_now.checked,
          daily_cap: Number(f.elements.daily_cap.value),
          min_delay_sec: Number(f.elements.min_delay_sec.value),
          max_delay_sec: Number(f.elements.max_delay_sec.value)
        });
        await loadDashboard();
        notify(`تم إنشاء الحملة "${created.title}" لعدد ${created.total_targets} عميل مؤهل.`);
      } catch (err) {
        const text = String(err?.message || '').includes('NO_ELIGIBLE_RECIPIENTS')
          ? 'لا يوجد عملاء مؤهلون حاليًا في هذه الشريحة (تحقق من الشريحة أو فترة التهدئة).'
          : err.message;
        notify(text, true);
      } finally {submit.disabled=false;}
    });

    root.querySelectorAll('[data-camp-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.campAct;
        if (action === 'cancel' && !confirm('تأكيد إلغاء الحملة وإيقاف الرسائل المتبقية؟')) return;
        try {
          await adminRpc('campaign_action', { campaign_id: btn.dataset.campId, action });
          await loadDashboard();
          notify('تم تحديث حالة الحملة.');
        } catch (err) {
          notify(err.message, true);
        }
      });
    });

    root.querySelectorAll('[data-meta-dispatch]').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const out = await adminApi('dispatch_meta_batch', { batch_size: 5 });
          await loadDashboard();
          notify(`تم تنفيذ دفعة Meta API (${(out.outcomes || []).length} سجل).`);
        } catch (err) {
          notify('تعذر إرسال دفعة Meta: ' + err.message, true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-assisted-open]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const dialog = document.getElementById('waAssistedDialog');
        const body = document.getElementById('waAssistedBody');
        if (!dialog || !body) return;
        try {
          const queue = await adminRpc('export_campaign_queue', { campaign_id: btn.dataset.assistedOpen });
          body.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
              <h2 style="margin:0;font-size:17px">طابور الإرسال اليدوي الآمن (0% خطر حظر الأتمتة)</h2>
              <button type="button" class="ghost-btn" id="waAssistedClose">✕</button>
            </div>
            <p class="wa-card-sub" style="margin-bottom:12px">اضغط "فتح واتساب" لإرسال الرسالة الجاهزة من رقمك ثم "تم الإرسال" لتسجيلها في الإحصائيات ومنع التكرار.</p>
            <div style="display:grid;gap:10px;max-height:60vh;overflow:auto">
              ${queue.length ? queue.map(rec => `
                <div style="border:1px solid #e1e8f0;border-radius:10px;padding:12px;display:grid;gap:6px">
                  <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px">
                    <b>${E(rec.customer_name || rec.phone)}</b>
                    <span dir="ltr">+${E(rec.phone)}</span>
                  </div>
                  <p style="margin:0;font-size:11px;white-space:pre-wrap;color:#4a637c">${E(rec.rendered_message)}</p>
                  <div class="wa-actions-row">
                    <a class="primary" style="padding:7px 12px;font-size:11px;border-radius:8px;color:#fff" href="https://wa.me/${E(rec.phone)}?text=${encodeURIComponent(rec.rendered_message)}" target="_blank" rel="noopener">فتح واتساب ↗</a>
                    <button type="button" class="ghost-btn" data-mark-assisted="${E(rec.id)}">✓ تم الإرسال</button>
                  </div>
                </div>
              `).join('') : '<p>لا يوجد مستلمون معلقون في هذه الحملة.</p>'}
            </div>
          `;
          body.querySelector('#waAssistedClose')?.addEventListener('click', () => dialog.close());
          body.querySelectorAll('[data-mark-assisted]').forEach(markBtn => {
            markBtn.addEventListener('click', async () => {
              markBtn.disabled = true;
              try {
                await adminRpc('mark_assisted_sent', { recipient_id: markBtn.dataset.markAssisted });
                markBtn.textContent = 'تم التسجيل ✓';
                loadDashboard({ silent: true });
              } catch (err) {
                markBtn.disabled = false;
                notify(err.message, true);
              }
            });
          });
          dialog.showModal();
        } catch (err) {
          notify(err.message, true);
        }
      });
    });

    // Simulator events
    root.querySelector('#waSimReset')?.addEventListener('click', () => {
      state.simHistory = [];
      render();
    });
    root.querySelector('#waSimForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const text = f.elements.text.value.trim();
      if (!text) return;
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const res = await adminApi('simulate', {
          text,
          history: state.simHistory.map(m => ({ role: m.role, content: m.content })),
          ai_provider: f.elements.ai_provider.value,
          ai_model: f.elements.ai_model.value.trim()
        });
        const reply = res.reply || {};
        state.simHistory.push({ role: 'user', content: text });
        state.simHistory.push({
          role: 'assistant',
          content: reply.text || '',
          meta: `${reply.replyMode} · ${reply.provider} (${reply.model}) · ${reply.latencyMs || 0}ms · نية: ${reply.intent}`
        });
        f.elements.text.value = '';
        render();
      } catch (err) {
        notify('تعذر اختبار المحاكي: ' + err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    // Radar follow-up events
    root.querySelectorAll('[data-radar-text]').forEach(el => {
      el.addEventListener('input', e => {
        state.radarDrafts[el.dataset.radarText] = e.target.value;
      });
    });

    root.querySelectorAll('[data-radar-ai]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.radarAi;
        btn.disabled = true;
        try {
          const res = await adminApi('followup_draft', {
            kind: btn.dataset.radarKind,
            customer_name: btn.dataset.radarName || '',
            product: btn.dataset.radarProd || '',
            owed_egp: Number(btn.dataset.radarOwed || 0),
            last_message: btn.dataset.radarLast || '',
            hours_waiting: Number(btn.dataset.radarHours || 0)
          });
          if (res?.text) {
            state.radarDrafts[key] = res.text;
            const area = [...root.querySelectorAll('[data-radar-text]')].find(t => t.dataset.radarText === key);
            if (area) area.value = res.text;
            notify(`✨ تم توليد رسالة المتابعة (${res.mode === 'ai' ? res.provider : 'قالب ذكي'}).`);
          }
        } catch (err) {
          notify('تعذر توليد المتابعة: ' + err.message, true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-radar-send]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.radarSend;
        const phone = btn.dataset.radarPhone;
        const area = [...root.querySelectorAll('[data-radar-text]')].find(t => t.dataset.radarText === key);
        const body = String(area?.value || state.radarDrafts[key] || '').trim();
        if (!phone || !body) return;
        if (!confirm(`تأكيد إرسال رسالة المتابعة الآن عبر رقم المتجر المربوط إلى +${phone}؟`)) return;
        btn.disabled = true;
        try {
          await quality('followup',{phone,body});
          await loadDashboard();
          notify(`✅ تمت جدولة إرسال المتابعة إلى +${phone} عبر واتساب.`);
        } catch (err) {
          notify(err.message?.includes('FOLLOWUP_NOT_ALLOWED')?'يلزم طلب متابعة صريح في آخر رسالة خلال ٢٤ ساعة، دون متابعة سابقة أو إيقاف أو شراء.':'تعذر الإرسال: '+err.message,true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-radar-open-chat]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedPhone = btn.dataset.radarOpenChat;
        state.tab = 'inbox';
        try {
          state.threadData = await adminRpc('thread_messages', { phone: state.selectedPhone });
        } catch {
          // ignore open failure
        }
        render();
      });
    });

    root.querySelectorAll('[data-resolve-alert]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await adminRpc('resolve_owner_alert', { alert_id: btn.dataset.resolveAlert });
          await loadDashboard();
          notify('✅ تم تعليم التنبيه كمُراجع.');
        } catch (err) {
          notify('تعذر تحديث التنبيه: ' + err.message, true);
        }
      });
    });

    root.querySelector('#waCreditForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await creditRpc('upsert', {
          phone: f.elements.phone.value.trim(),
          display_name: f.elements.display_name.value.trim(),
          reminder_hour: Number(f.elements.reminder_hour.value || 13),
          reason: f.elements.reason.value.trim(),
          reminder_message: f.elements.reminder_message.value.trim(),
          no_deferred: f.elements.no_deferred.checked,
          block_bot_reply: f.elements.block_bot_reply.checked,
          daily_reminder_enabled: f.elements.daily_reminder_enabled.checked && !f.elements.block_bot_reply.checked
        });
        await loadDashboard();
        notify('✅ تم حفظ الرقم وإعداداته في قائمة منع الآجل والتذكير اليومي.');
      } catch (err) {
        notify('تعذر حفظ التقييد الائتماني: ' + err.message, true);
      }
    });

    root.querySelectorAll('[data-cc-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const row = (state.creditControls || []).find(r => r.phone === btn.dataset.ccEdit);
        const f = root.querySelector('#waCreditForm');
        if (!row || !f) return;
        f.elements.phone.value = row.phone || '';
        f.elements.display_name.value = row.display_name || '';
        f.elements.reminder_hour.value = String(row.reminder_hour || 13);
        f.elements.reason.value = row.reason || '';
        f.elements.reminder_message.value = row.reminder_message || '';
        f.elements.no_deferred.checked = Boolean(row.no_deferred);
        f.elements.block_bot_reply.checked = Boolean(row.block_bot_reply);
        f.elements.daily_reminder_enabled.checked = Boolean(row.daily_reminder_enabled);
        f.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });

    root.querySelectorAll('[data-cc-toggle-bot]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = (state.creditControls || []).find(r => r.phone === btn.dataset.ccToggleBot);
        if (!row) return;
        const nextBlock = btn.dataset.ccVal === '1';
        try {
          await creditRpc('upsert', {
            phone: row.phone,
            display_name: row.display_name || '',
            no_deferred: Boolean(row.no_deferred),
            block_bot_reply: nextBlock,
            daily_reminder_enabled: nextBlock ? false : Boolean(row.daily_reminder_enabled),
            reminder_hour: Number(row.reminder_hour || 13),
            reason: row.reason || '',
            reminder_message: row.reminder_message || ''
          });
          await loadDashboard();
          notify(nextBlock
            ? `🔇 تم حظر رد البوت نهائيًا ومنع الآجل للرقم +${row.phone}.`
            : `▶ تم فك حظر البوت من قائمة التقييد للرقم +${row.phone} (يمكنك تشغيل الرد الذكي من تبويب المحادثة إن كان متوقفًا).`);
        } catch (err) {
          notify('تعذر تحديث حالة الحظر: ' + err.message, true);
        }
      });
    });

    root.querySelectorAll('[data-cc-toggle-rem]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = (state.creditControls || []).find(r => r.phone === btn.dataset.ccToggleRem);
        if (!row) return;
        const nextRem = btn.dataset.ccVal === '1';
        if (nextRem && row.block_bot_reply) {
          notify('فك حظر رد البوت أولًا حتى يتمكن النظام من إرسال التذكير اليومي التلقائي.', true);
          return;
        }
        try {
          await creditRpc('upsert', {
            phone: row.phone,
            display_name: row.display_name || '',
            no_deferred: Boolean(row.no_deferred),
            block_bot_reply: Boolean(row.block_bot_reply),
            daily_reminder_enabled: nextRem,
            reminder_hour: Number(row.reminder_hour || 13),
            reason: row.reason || '',
            reminder_message: row.reminder_message || ''
          });
          await loadDashboard();
          notify(nextRem ? `🔔 تم تفعيل التذكير اليومي للرقم +${row.phone}.` : `⏸ تم إيقاف التذكير اليومي للرقم +${row.phone}.`);
        } catch (err) {
          notify('تعذر تحديث التذكير اليومي: ' + err.message, true);
        }
      });
    });

    root.querySelectorAll('[data-cc-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const phone = btn.dataset.ccRemove;
        if (!phone || !confirm(`تأكيد إزالة +${phone} من قائمة منع الآجل والتذكير اليومي؟`)) return;
        try {
          await creditRpc('remove', { phone });
          await loadDashboard();
          notify(`🗑 تمت إزالة +${phone} من قائمة منع الآجل.`);
        } catch (err) {
          notify('تعذر الإزالة: ' + err.message, true);
        }
      });
    });

    // Connection & Settings events
    root.querySelector('#waRefreshStatus')?.addEventListener('click', () => state.tab==='archive'?readArchive():state.tab==='sales'?refreshSales():loadDashboard());
    root.querySelector('#waRelinkResyncBtn')?.addEventListener('click', async () => {
      if (!confirm('تأكيد تسجيل الخروج من الجلسة الحالية وإظهار QR جديد لطلب السجل المتاح من هاتفك؟ سيتوقف الرد لحين المسح، وقد لا يصل كل السجل.\n(لن تُحذف الرسائل المخزنة حاليًا، وستحتاج فقط لمسح الـ QR الجديد من واتساب هاتفك).')) return;
      try {
        await adminRpc('request_relink_resync', {});
        notify('📥 تم طلب إعادة الربط. امسح الكود من الأجهزة المرتبطة بمجرد ظهوره.');
      } catch (err) {
        notify('تعذر إرسال الأمر: ' + err.message, true);
      }
    });
    root.querySelector('#waSettingsForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await adminRpc('update_settings', {
          bot_enabled: f.elements.bot_enabled.checked,
          channel_mode: f.elements.channel_mode.value,
          ai_provider: f.elements.ai_provider.value,
          ai_model: f.elements.ai_model.value.trim(),
          system_persona: f.elements.system_persona.value.trim(),
          auto_reply_cooldown_sec: Number(f.elements.auto_reply_cooldown_sec.value),
          daily_broadcast_cap: Number(f.elements.daily_broadcast_cap.value),
          hourly_broadcast_cap: Number(f.elements.hourly_broadcast_cap.value),
          min_delay_sec: Number(f.elements.min_delay_sec.value),
          max_delay_sec: Number(f.elements.max_delay_sec.value),
          quiet_hours_start: Number(f.elements.quiet_hours_start.value),
          quiet_hours_end: Number(f.elements.quiet_hours_end.value),
          auto_pause_on_failures: Number(f.elements.auto_pause_on_failures.value),
          recipient_cooldown_hours: Number(f.elements.recipient_cooldown_hours.value),
          owner_phone: f.elements.owner_phone.value.trim(),
          owner_alerts_enabled: f.elements.owner_alerts_enabled.checked,
          discount_enabled: f.elements.discount_enabled.checked,
          discount_max_pct: Math.min(10, Math.max(0, Number(f.elements.discount_max_pct.value))),
          proactive_enabled: f.elements.proactive_enabled.checked,
          proactive_daily_cap: Number(f.elements.proactive_daily_cap.value),
          proactive_window_start: Number(f.elements.proactive_window_start.value),
          proactive_window_end: Number(f.elements.proactive_window_end.value),
          proactive_cooldown_days: Number(f.elements.proactive_cooldown_days.value),
          proactive_min_gap_min: Number(f.elements.proactive_min_gap_min.value)
        });
        await loadDashboard();
        notify('✅ تم حفظ إعدادات البوت والتنبيهات والخصم الذكي بنجاح.');
      } catch (err) {
        notify('تعذر حفظ الإعدادات: ' + err.message, true);
      }
    });
    root.querySelector('#waOwnerNoteForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const input = e.target.elements.note;
      const note = String(input?.value || '').trim();
      if (note.length < 3) return;
      try {
        const res = await adminRpc('add_owner_note', { note, category: 'general' });
        if (!res?.ok) {
          notify(res?.error === 'secret_rejected' ? 'ممنوع حفظ مفاتيح API أو بيانات سرية في تعليمات البوت.' : 'تعذر حفظ المعلومة.', true);
          return;
        }
        if (input) input.value = '';
        await loadDashboard({ silent: true });
        notify('✅ تم حفظ المعلومة #' + Number(res.id || 0) + ' وتعليم البوت بنجاح.');
      } catch (err) {
        notify('تعذر حفظ المعلومة: ' + err.message, true);
      }
    });
    root.querySelectorAll('[data-del-owner-note]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.delOwnerNote || 0);
        if (!id) return;
        try {
          await adminRpc('delete_owner_note', { id });
          await loadDashboard({ silent: true });
          notify('🗑️ تم حذف المعلومة #' + id);
        } catch (err) {
          notify('تعذر حذف المعلومة: ' + err.message, true);
        }
      });
    });
  }

  if (!C?.ready) {
    root.textContent = 'تعذر تحميل وحدة الربط. حدّث الصفحة.';
    return;
  }

  C.client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') {
      state.dash = null;
      archive.seq++;archive.data=null;archive.phone='';
      root.textContent = 'انتهت جلسة الإدارة. سجل الدخول من جديد.';
    }
  });

  window.addEventListener('hashchange',()=>{
    if (window.location.hash==='#simulator' && state.tab!=='simulator') {
      state.tab='simulator';
      if(state.dash)render();
    }
  });

  state.pollTimer = setInterval(() => {
    if (!document.hidden && state.dash && state.tab==='sales' && !document.activeElement?.matches?.('input,select,textarea')) refreshSales();
    if (!document.hidden && state.dash && state.tab==='inbox' && state.selectedPhone && !root.querySelector('details[open]') &&
        !root.querySelector('#waHumanReplyForm textarea')?.value && !document.activeElement?.matches?.('input,select,textarea')) {
      const phone=state.selectedPhone;
      adminRpc('thread_messages',{phone}).then(data=>{
        if (state.tab!=='inbox'||state.selectedPhone!==phone||root.querySelector('details[open]')||
          root.querySelector('#waHumanReplyForm textarea')?.value || document.activeElement?.matches?.('input,select,textarea'))return;
        if(data?.messages?.at(-1)?.id!==state.threadData?.messages?.at(-1)?.id) {
          state.threadData=data;render();
          const log=root.querySelector('#waChatLog');if(log)log.scrollTop=log.scrollHeight;
        }
      }).catch(()=>{});
    }
    if (!document.hidden && state.dash && state.tab === 'connection' && ['qr_pending','reconnecting','disconnected'].includes(primaryWorker()?.connection_state)) {
      loadDashboard({ silent: true });
    }
  }, 6000);

  loadDashboard();
})();
