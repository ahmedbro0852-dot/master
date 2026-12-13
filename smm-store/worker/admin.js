const orders=document.getElementById('orders');
const message=document.getElementById('message');
const labels={pending:'قيد المراجعة',confirmed:'مؤكد',sent:'أُرسل للمورد',completed:'مكتمل',canceled:'ملغي'};
const date=value=>new Date(value).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'});
async function refresh(){
  const response=await fetch('/api/admin/orders');
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  orders.replaceChildren();
  const wa=document.createElement('section');wa.className='card';
  const heading=document.createElement('h2');heading.textContent='طلبات واتساب — بانتظار التواصل (غير مؤكدة)';wa.append(heading);
  if(data.whatsappInquiries===null){const p=document.createElement('p');p.textContent='تعذر تحميل طلبات واتساب.';wa.append(p);}
  else if(!data.whatsappInquiries?.length){const p=document.createElement('p');p.textContent='لا توجد طلبات واتساب مسجلة.';wa.append(p);}
  else for(const inquiry of data.whatsappInquiries){
   const article=document.createElement('article');article.className='card';
   const info=document.createElement('p');info.textContent=inquiry.id+' | '+date(inquiry.created_at)+' | '+inquiry.quantity+' | '+inquiry.listed_price_egp+' EGP (عرض غير مؤكد)';
   const details=document.createElement('p');details.textContent=inquiry.message;details.style.whiteSpace='pre-wrap';
   article.append(info,details);wa.append(article);
  }
  orders.append(wa);
  if(!data.orders.length){const p=document.createElement('p');p.textContent='لسه مفيش طلبات مؤكدة من الموقع.';orders.append(p);}
  for(const order of data.orders){
    const article=document.createElement('article');article.className='card';
    const title=document.createElement('h2');title.textContent=data.services[order.service_id]+' · '+labels[order.state];
    const source=data.providers?.[order.service_id];
    const supplier=document.createElement('p');
    if(source)supplier.textContent=source.name+' · رقم الخدمة '+source.id;
    const detail=document.createElement('p');detail.textContent=order.id+' | '+order.quantity+' | $'+order.price_units/10000+' | '+date(order.created_at)+(order.due_at?' | الموعد التقديري '+date(order.due_at):'');
    const link=document.createElement('a');link.href=order.target;link.textContent='افتح رابط الطلب';link.target='_blank';link.rel='noopener noreferrer';
    article.append(title,supplier,detail,link);
    let minutes;
    if(order.state==='pending'){
      const label=document.createElement('label');label.textContent='مدة المورد بالدقائق';minutes=document.createElement('input');minutes.type='number';minutes.min=1;minutes.max=43200;minutes.value=60;label.append(minutes);
      const hint=document.createElement('small');const update=()=>{const value=minutes.valueAsNumber;hint.textContent=minutes.validity.valid?'التقدير للعميل '+(value+Math.max(120,Math.ceil(value/2)))+' دقيقة من التأكيد':'';};minutes.oninput=update;update();article.append(label,hint);
    }
    const actions={pending:[['confirm','أكد الطلب'],['cancel','الغِ الطلب']],confirmed:[['send','أُرسل للمورد']],sent:[['finish','اكتمل']]};
    for(const [action,text] of actions[order.state]??[]){
      const button=document.createElement('button');button.textContent=text;button.onclick=async()=>{
        if(action==='confirm'&&(!minutes.value||!minutes.reportValidity()))return;
        button.disabled=true;
        try{
          const response=await fetch('/api/admin/orders',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:order.id,action,supplierMinutes:minutes?.valueAsNumber})});
          const data=await response.json();if(!response.ok)throw Error(data.error);
          await refresh();message.textContent='حالة الطلب اتحدّثت.';
        }catch(error){message.textContent=error.message;button.disabled=false;}
      };article.append(button);
    }
    orders.append(article);
  }
}
refresh().catch(error=>message.textContent=error.message);
const supplierForm=document.getElementById('supplier-form');
const supplierKey=document.getElementById('supplier-key');
const supplierStatus=document.getElementById('supplier-status');
const syncButton=document.getElementById('supplier-sync');
async function syncSupplierCatalog(key){
 const connect=supplierForm.querySelector('button');
 connect.disabled=syncButton.disabled=true;
 supplierStatus.textContent='جاري التحقق وتحديث الكتالوج…';
 try{
  const response=await fetch('/api/admin/supplier',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(key?{key}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  supplierKey.value='';
  supplierStatus.textContent='تم استيراد '+data.count+' خدمة من AutoSMO.';
 }catch(error){supplierStatus.textContent=error.message;}
 finally{connect.disabled=syncButton.disabled=false;}
}
supplierForm.onsubmit=event=>{event.preventDefault();syncSupplierCatalog(supplierKey.value.trim());};
syncButton.onclick=()=>syncSupplierCatalog();

const trendForm=document.getElementById('trendsphere-form');
if(trendForm){
 const keyInput=document.getElementById('trendsphere-key');
 const check=document.getElementById('trendsphere-check');
 const publish=document.getElementById('trendsphere-publish');
 const submit=trendForm.querySelector('button');
 const status=document.getElementById('trendsphere-status');
 async function checkTrendSphere(key,publishServices=false){
  check.disabled=submit.disabled=publish.disabled=true;
  status.textContent='جاري اختبار اتصال TrendSpherePro…';
  try{
   const payload={provider:'trendsphere',publish:publishServices,...(key===undefined?{}:{key})};
   const response=await fetch('/api/admin/supplier',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   keyInput.value='';
   status.textContent=publishServices?'تم نشر '+result.published+' خدمة من TrendSpherePro. ':(key===undefined?'المفتاح المحفوظ شغال. ':'تم التحقق وحفظ المفتاح. ')+'الخدمات القابلة للاستيراد: '+result.count;
  }catch(error){status.textContent=error.message;}
  finally{check.disabled=submit.disabled=publish.disabled=false;}
 }
 trendForm.onsubmit=event=>{event.preventDefault();checkTrendSphere(keyInput.value.trim());};
 check.onclick=()=>checkTrendSphere();
 publish.onclick=()=>checkTrendSphere(undefined,true);
}

const adminRequestList=document.getElementById('admin-request-list');
async function renderAdminRequests(){
 if(!adminRequestList)return;
 const response=await fetch('/api/admin/requests');
 const data=await response.json();
 if(!response.ok){adminRequestList.textContent=data.error;return;}
 adminRequestList.replaceChildren();
 if(!data.requests.length)adminRequestList.textContent='لسه مفيش طلبات.';
 const labels={support:'مساعدة',refill:'إعادة تعبئة',topup:'شحن رصيد'};
 const states={pending:'قيد المراجعة',reviewed:'تم الرد',closed:'مغلق'};
 for(const request of data.requests){
  const card=document.createElement('article');card.className='card';
  const title=document.createElement('h3');title.textContent=labels[request.kind]+' · '+states[request.state];
  const reference=document.createElement('p');reference.textContent=request.id+(request.related_order?' · الطلب '+request.related_order:'');
  const note=document.createElement('p');note.textContent=(request.amount_cents?'$'+request.amount_cents/100+' · ':'')+request.note;
  const label=document.createElement('label');label.textContent='رد المتجر';
  const answer=document.createElement('textarea');answer.value=request.response;answer.maxLength=1200;label.append(answer);
  const feedback=document.createElement('p');feedback.setAttribute('role','status');
  card.append(title,reference,note,label,feedback);
  for(const [state,text] of [['reviewed','احفظ الرد'],['closed','أغلق الطلب']]){
   const button=document.createElement('button');button.type='button';button.textContent=text;
   button.onclick=async()=>{
    button.disabled=true;
    try{
     const response=await fetch('/api/admin/requests',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:request.id,state,response:answer.value.trim()})});
     const data=await response.json();if(!response.ok)throw Error(data.error);
     await renderAdminRequests();
    }catch(error){feedback.textContent=error.message;button.disabled=false;}
   };card.append(button);
  }
  adminRequestList.append(card);
 }
}
renderAdminRequests().catch(()=>{if(adminRequestList)adminRequestList.textContent='تعذر تحميل الطلبات.';});
