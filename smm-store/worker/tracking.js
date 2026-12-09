async function loadOrders(){
  const list=byId('order-list');
  try{
    const response=await fetch('/api/orders');const data=await response.json();if(!response.ok)throw Error(data.error);
    list.replaceChildren();
    if(!data.orders.length)list.textContent='لسه مفيش طلبات.';
    const labels={pending:'قيد المراجعة',confirmed:'مؤكد',sent:'أُرسل للمورد',completed:'مكتمل',canceled:'ملغي'};
    for(const order of data.orders){
      const card=document.createElement('article');card.className='card';
      const title=document.createElement('h3');title.textContent=order.service_label??(items[order.service_id]?.platform+' · '+items[order.service_id]?.name);
      const details=document.createElement('p');details.textContent=labels[order.state]+' · '+money(order.price_units/10000);
      const deadline=document.createElement('p');deadline.textContent=order.due_at?'الموعد التقديري بتوقيت القاهرة: '+new Date(order.due_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):order.state==='pending'?'الموعد التقديري يظهر بعد تأكيد الطلب.':'';
      const reference=document.createElement('p');reference.className='reference';reference.dir='ltr';reference.textContent=order.id;
      card.append(title,details,deadline,reference);list.append(card);
    }
  }catch(error){list.textContent=error.message;}
}
loadOrders();
