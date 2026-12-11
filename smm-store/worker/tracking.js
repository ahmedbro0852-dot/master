let latestOrderRead=0;
async function loadOrders(){
  const list=byId('order-list');
  if(!list)return;
  const read=++latestOrderRead;
  const refresh=byId('refresh-orders');
  if(refresh)refresh.disabled=true;
  list.setAttribute('aria-busy','true');
  const stages=['pending','confirmed','sent','completed'];
  try{
    const response=await fetch('/api/orders');const data=await response.json();if(!response.ok)throw Error(data.error);
    if(read!==latestOrderRead)return;
    list.replaceChildren();
    if(!data.orders.length){
      const empty=document.createElement('div');empty.className='orders-empty';
      const title=document.createElement('h2');title.textContent=pair('لسه مفيش طلبات','No orders yet');
      const hint=document.createElement('p');hint.textContent=pair('بعد ما تأكّد أول طلب، هتلاقي هنا رقمه وحالة التنفيذ.','Once you confirm your first order, its reference and progress will appear here.');
      const browse=document.createElement('a');browse.href='/services';browse.className='primary';browse.textContent=pair('تصفّح الباقات','Browse packages');
      empty.append(title,hint,browse);list.append(empty);
    }
    const labels={pending:'قيد المراجعة',confirmed:'مؤكد',sent:'جاري التنفيذ',completed:'مكتمل',canceled:'ملغي'};
    for(const order of data.orders){
      const card=document.createElement('article');card.className='card';
      const title=document.createElement('h3');title.textContent=window.SMMServiceBrand.serviceName(order.service_label??items[order.service_id]?.name??'');
      const details=document.createElement('p');details.textContent=t(labels[order.state])+' · '+money(order.price_units/10000);
      const deadline=document.createElement('p');deadline.textContent=order.due_at?pair('الموعد التقديري بتوقيت القاهرة: ','Estimated delivery, Cairo time: ')+new Date(order.due_at).toLocaleString(locale,{timeZone:'Africa/Cairo'}):order.state==='pending'?pair('الموعد التقديري يظهر بعد تأكيد الطلب.','An estimated delivery time appears after confirmation.'):'';
      const quantity=document.createElement('p');
      quantity.textContent=pair('الكمية: ','Quantity: ')+new Intl.NumberFormat(locale).format(order.quantity);
      const timeline=document.createElement('ol');
      timeline.className='order-timeline';
      timeline.setAttribute('aria-label',pair('مراحل الطلب','Order progress'));
      const step=stages.indexOf(order.state);
      if(step>=0)for(const [index,state] of stages.entries()){
        const stage=document.createElement('li');
        stage.textContent=t(labels[state]);
        if(index<=step)stage.classList.add('reached');
        if(index===step)stage.setAttribute('aria-current','step');
        timeline.append(stage);
      }
      const reference=document.createElement('p');reference.className='reference';reference.dir='ltr';reference.textContent=order.id;
      const actions=document.createElement('div');actions.className='order-actions';
      const copy=document.createElement('button');copy.type='button';copy.textContent=t('نسخ رقم الطلب');
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(order.id);copy.textContent=t('تم النسخ');}
        catch{copy.textContent=t('انسخ الرقم الظاهر');}
      };
      const support=document.createElement('a');support.className='secondary';support.href='/support?order='+encodeURIComponent(order.id);
      support.textContent=pair('استفسر عن الطلب','Ask about this order');
      actions.append(copy,support);
      if(['sent','completed'].includes(order.state)){
        const refill=document.createElement('a');refill.className='secondary';refill.href='/refill?order='+encodeURIComponent(order.id);refill.textContent=t('إعادة التعبئة');
        actions.append(refill);
      }
      const header=document.createElement('div');header.className='detail-brand';
      const platform=order.service_label?.split(' · ')[0];
      if(platform)header.append(window.SMMServiceBrand.icon(platform));
      header.append(title);
      card.append(header,details,quantity);
      if(timeline.childElementCount)card.append(timeline);
      if(deadline.textContent&&order.state!=='completed'&&order.state!=='canceled')card.append(deadline);
      card.append(reference,actions);list.append(card);
    }
  }catch(error){if(read===latestOrderRead)list.textContent=pair('تعذّر تحميل طلباتك. اضغط تحديث الحالة للمحاولة من جديد.','Could not load orders. Select Refresh status to try again.');}
  finally{if(read===latestOrderRead){list.removeAttribute('aria-busy');if(refresh)refresh.disabled=false;}}
}
byId('refresh-orders')?.addEventListener('click',loadOrders);
loadOrders();
document.addEventListener('smm:currency',loadOrders);
