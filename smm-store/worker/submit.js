let submissionId;
for(const input of [service,qty,url])input.addEventListener('input',()=>submissionId=undefined);
byId('orderForm').onsubmit=async event=>{
  event.preventDefault();const item=items[service.value];const target=new URL(url.value);
  if(target.protocol!=='https:'||!item.hosts.some(host=>target.hostname===host||target.hostname.endsWith('.'+host))){url.setCustomValidity('أدخل رابط HTTPS من نفس المنصة المختارة');url.reportValidity();return;}
  const button=event.currentTarget.querySelector('button[type=submit]');
  button.disabled=true;submissionId??=crypto.randomUUID();
  try{
    const response=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:submissionId,serviceId:item.id,quantity:qty.valueAsNumber,target:target.href})});
    const order=await response.json();if(!response.ok)throw Error(order.error);
    const baseAmount=order.price_units/10000;
    const account=window.SMMCurrency;
    const price='الإجمالي: '+money(baseAmount)+(account?.displayCode()!=='USD'&&account?' · الأساس: '+account.formatBase(baseAmount):'');
    byId('details').value=['طلب MASTER STORE',order.id,item.platform+' — '+item.name,'الكمية: '+order.quantity,price].join(String.fromCharCode(10));
    summary.hidden=false;status.textContent='اتسجل الطلب وهو قيد المراجعة.';await loadOrders();
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
};
