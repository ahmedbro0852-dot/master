for(const input of [service,qty,url])input.addEventListener('input',()=>submissionId=undefined);
byId('orderForm').onsubmit=async event=>{
  event.preventDefault();
  const item=items[service.value];
  let target;
  try{target=new URL(url.value);}catch{}
  if(!item||!target){url.setCustomValidity(t('أدخل رابط صحيح'));url.reportValidity();return;}
  if(target.protocol!=='https:'||!item.hosts.some(host=>target.hostname===host||target.hostname.endsWith('.'+host))){url.setCustomValidity(t('أدخل رابط HTTPS من نفس المنصة المختارة'));url.reportValidity();return;}
  if(item.id>=0){status.textContent=t('جاري تحميل الخدمات. جرّب تاني بعد لحظات.');return;}
  const button=event.currentTarget.querySelector('button[type=submit]');
  const review=byId('order-review');
  const quantity=qty.valueAsNumber;
  byId('review-service').textContent=serviceName(item.name);
  byId('review-target').textContent=target.href;
  byId('review-quantity').textContent=number.format(quantity);
  byId('review-total').textContent=money(quote(item,quantity));
  const refill=window.SMMServiceBrand.refill(item.details??{});
  byId('review-refill').textContent=refill||pair('راجع شروط الباقة','See package terms');
  byId('review-speed').textContent=window.SMMServiceBrand.duration(item.details?.estimatedMinutes);
  review.returnValue='';
  const confirmed=await new Promise(resolve=>{
    review.addEventListener('close',()=>resolve(review.returnValue==='confirm'),{once:true});
    review.showModal();
  });
  if(!confirmed)return;
  button.disabled=true;submissionId??=crypto.randomUUID();
  try{
    const response=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:submissionId,serviceId:item.id,quantity,target:target.href})});
    const order=await response.json();if(!response.ok)throw Error(order.error);
    const baseAmount=order.price_units/10000;
    const account=window.SMMCurrency;
    const price=pair('الإجمالي: ','Total: ')+money(baseAmount)+(account?.displayCode()!=='USD'&&account?pair(' · الأساس: ',' · Base: ')+account.formatBase(baseAmount):'');
    byId('details').value=[pair('طلب MASTER SMM','MASTER SMM order'),order.id,platformName(item.platform)+' — '+serviceName(item.name),pair('الكمية: ','Quantity: ')+number.format(order.quantity),price].join(String.fromCharCode(10));
    summary.hidden=false;status.textContent=window.SMMText.t('اتسجل الطلب وهو قيد المراجعة.');await loadOrders();
  }catch(error){status.textContent=locale==='en-US'?t('تعذّر إرسال الطلب.'):error.message;}finally{button.disabled=false;}
};

