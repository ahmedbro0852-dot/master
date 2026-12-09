const orders=document.getElementById('orders');
const message=document.getElementById('message');
const labels={pending:'قيد المراجعة',confirmed:'مؤكد',sent:'أُرسل للمورد',completed:'مكتمل',canceled:'ملغي'};
const date=value=>new Date(value).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'});
async function refresh(){
  const response=await fetch('/api/admin/orders');
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  orders.replaceChildren();
  if(!data.orders.length)orders.textContent='لسه مفيش طلبات.';
  for(const order of data.orders){
    const article=document.createElement('article');article.className='card';
    const title=document.createElement('h2');title.textContent=data.services[order.service_id]+' · '+labels[order.state];
    const detail=document.createElement('p');detail.textContent=order.id+' | '+order.quantity+' | $'+order.price_units/10000+' | '+date(order.created_at)+(order.due_at?' | الموعد التقديري '+date(order.due_at):'');
    const link=document.createElement('a');link.href=order.target;link.textContent='افتح رابط الطلب';link.target='_blank';link.rel='noopener noreferrer';
    article.append(title,detail,link);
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
