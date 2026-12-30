(function(){
'use strict';
const day=86400000;
function today(){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const values=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return [values.year,values.month,values.day].join('-');
}
function remaining(value,now=today()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;
 const d=Date.parse(value);
 return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===value?(d-Date.parse(now))/day:null;
}
function due(row,now=today()){
 return row.lifecycle==='active'&&[!row.perpetual&&row.ends_on,row.warranty_ends_on].some(v=>{
  const n=remaining(v,now);return n!==null&&n>=0&&n<=3;
 });
}
function calendar(end,id){
 const fmt=d=>new Date(d).toISOString().replace(/[-:]/g,'').slice(0,8);
 const d=Date.parse(end);
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Master Store//Subscriptions//EN','BEGIN:VEVENT',
 'UID:'+id+'@master-store','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',
 'DTSTART;VALUE=DATE:'+fmt(d),'DTEND;VALUE=DATE:'+fmt(d+day),
 'SUMMARY:MASTER STORE - Subscription ends','URL:https://master-pi-six.vercel.app/account.html',
 'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:MASTER STORE - Review renewal',
 'TRIGGER:-P3D','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
function renew(o){
 if(!/^[a-z0-9-]+$/.test(o.product_id||''))return 'index.html#products';
 return 'products/'+o.product_id+'.html'+(Number.isInteger(o.plan_index)&&o.plan_index>=0?'?plan='+o.plan_index:'');
}
if(typeof module==='object'&&module.exports){module.exports={due,remaining,calendar,renew};return;}
const C=window.MasterCloud,esc=window.MasterStore.escapeHtml;
const t=(ar,en)=>{const l=window.MasterLocale?.getState?.().language;return l?l==='en'?en:ar:document.documentElement.lang==='en'?en:ar;};
const load=()=>C.unwrap(C.client.rpc('ms_my_subscription_dates'));
function line(label,value,now){
 const n=remaining(value,now);
 if(n===null)return '';
 const langCode=(window.MasterLocale?.getState?.().language||'ar')==='en'?'en':'ar';
 const date=new Date(value).toLocaleDateString(langCode,{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
 const text=n<0?t('انتهى','Expired'):n===0?t('ينتهي اليوم','Ends today'):n===1?t('ينتهي غدًا','Ends tomorrow'):t('المتبقي بالأيام '+n,n+' days left');
 return '<p class="sub-date'+(n>=0&&n<=3?' urgent':'')+'"><span>'+label+' · '+esc(date)+'</span><strong>'+text+'</strong></p>';
}
function card(o,r,now){
 const active=r.lifecycle==='active',ended=r.lifecycle==='expired',show=active||ended;
 const dates=show?((r.perpetual?'<p>'+t('مدى الحياة','Lifetime')+'</p>':line(t('الاشتراك','Subscription'),r.ends_on,now))+line(t('الضمان','Warranty'),r.warranty_ends_on,now)):'';
 const rating=[5,4,3,2,1].map(n=>'<option value="'+n+'"'+(r.stars===n?' selected':'')+'>'+n+' / 5 ★</option>').join('');
 const pName=window.MasterLocale?.catalogText(o.product,'name',o.product_id)||o.product;
 const planName=window.MasterLocale?.catalogText(o.plan,'planName',o.product_id,true)||o.plan;
 return '<article class="sub-item"><h3 dir="auto">'+esc(pName)+'</h3><p dir="auto">'+esc(planName)+'</p>'+
 (dates||'<p>'+t('راجع الدعم لتأكيد المواعيد.','Contact support to confirm dates.')+'</p>')+
 '<div class="sub-links">'+(!r.perpetual?'<a href="'+renew(o)+'">'+t('مراجعة الباقة للتجديد','Review plan for renewal')+'</a>':'')+
 (active&&!r.perpetual&&remaining(r.ends_on,now)>0?'<button type="button" data-calendar>'+t('حفظ في التقويم','Save to calendar')+'</button>':'')+
 '<a href="invoice.html?id='+encodeURIComponent(o.id)+'">'+t('الفاتورة','Invoice')+'</a></div>'+
 '<form class="sub-score"><label>'+t('تقييم شراء موثّق','Verified purchase rating')+'<select required><option value="">'+t('اختار التقييم','Choose stars')+'</option>'+rating+'</select></label><button type="submit">'+t(r.stars?'تعديل التقييم':'حفظ التقييم',r.stars?'Update rating':'Save rating')+'</button><span role="status"></span></form></article>';
}
async function mount(root,orders){
 const completed=orders.filter(o=>o.status==='completed');
 if(!completed.length)return;
 const panel=document.createElement('section');
 panel.className='sub-panel';panel.id='subscriptions';
 root.querySelector('.account-identity').after(panel);
 panel.textContent=t('جاري تحميل اشتراكاتك…','Loading subscriptions…');
 let rows=[],failed=false;
 try{rows=await load();}catch{failed=true;}
 if(!panel.isConnected)return;
 const now=today(),lookup=new Map(rows.map(r=>[r.order_id,r]));
 const items=completed.map(o=>({o,r:lookup.get(o.id)||{}})).sort((a,b)=>Number(due(b.r,now))-Number(due(a.r,now))||String(a.r.ends_on||'9999').localeCompare(b.r.ends_on||'9999'));
 const count=items.filter(x=>due(x.r,now)).length;
 function paint(){
  if(!panel.isConnected)return;
  panel.innerHTML='<h2>'+t('اشتراكاتي','My subscriptions')+'</h2>'+
  (failed?'<p role="alert">'+t('تعذر تحميل التواريخ والتقييمات. حدّث الحساب للمحاولة مرة أخرى.','Dates and ratings unavailable. Refresh your account to retry.')+'</p>':'')+
  (count?'<p class="urgent" role="status">'+t('اشتراكات أو ضمانات تنتهي خلال ٣ أيام أو اليوم','Subscriptions or warranties ending within three days')+' · '+count+'</p>':'')+
  '<div class="sub-list">'+items.map(x=>card(x.o,x.r,now)).join('')+'</div>';
  panel.querySelectorAll('.sub-item').forEach((el,i)=>{
   const {o,r}=items[i],cal=el.querySelector('[data-calendar]');
   if(cal)cal.onclick=()=>{
    const link=document.createElement('a');
    link.download='master-store.ics';
    link.href=URL.createObjectURL(new Blob([calendar(r.ends_on,crypto.randomUUID())],{type:'text/calendar;charset=utf-8'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
   };
   const form=el.querySelector('form'),btn=form.querySelector('button'),select=form.querySelector('select'),msg=form.querySelector('span');
   form.onsubmit=async e=>{
    e.preventDefault();if(btn.disabled||!select.value)return;
    btn.disabled=select.disabled=true;msg.textContent='';
    try{
     const ok=await C.unwrap(C.client.rpc('ms_buyer_score',{oid:o.id,score:Number(select.value),cid:null,receipt:null}));
     if(ok!==true)throw Error();
     msg.textContent=t('تم حفظ تقييمك','Rating saved');btn.textContent=t('تعديل التقييم','Update rating');
    }catch{msg.textContent=t('تعذر الحفظ، حاول تاني.','Could not save. Try again.');}
    finally{btn.disabled=select.disabled=false;}
   };
  });
 }
 paint();
 document.addEventListener?.('masterstore:localechange',paint);
 if(location.hash==='#subscriptions')panel.scrollIntoView({block:'start'});
}
window.MasterSubscriptions={mount};
const notice=document.getElementById('expiryNotice');
if(notice&&C?.ready){
 let seq=0;
 async function check(){
  const current=++seq;notice.hidden=true;
  try{
   if(!await C.user()||current!==seq)return;
   const rows=await load(),now=today();
   if(current!==seq||!rows.some(r=>due(r,now)))return;
   notice.textContent=t('اشتراك أو ضمان بينتهي خلال ٣ أيام أو اليوم · راجع المواعيد','Subscription or warranty ending within 3 days · Review dates');
   notice.hidden=false;
  }catch{}
 }
 C.client.auth.onAuthStateChange(event=>{
  if(event==='SIGNED_OUT'){seq++;notice.hidden=true;}
  if(event==='SIGNED_IN'||event==='INITIAL_SESSION')setTimeout(check,0);
 });
 document.addEventListener('masterstore:localechange',check);
 window.addEventListener('pageshow',e=>{if(e.persisted)check();});
}
})();
