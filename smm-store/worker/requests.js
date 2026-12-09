const requestList=document.getElementById('request-list');
const requestNames={refill:'إعادة التعبئة',support:'المساعدة',topup:'شحن الرصيد'};
const requestStates={pending:'قيد المراجعة',reviewed:'تم الرد',closed:'مغلق'};
async function loadStoreRequests(){
 if(!requestList)return;
 try{
  const response=await fetch('/api/requests');
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  requestList.replaceChildren();
  if(!data.requests.length)requestList.textContent='لسه مفيش طلبات دعم أو شحن.';
  for(const request of data.requests){
   const card=document.createElement('article');card.className='card';
   const title=document.createElement('h3');title.textContent=requestNames[request.kind];
   const status=document.createElement('p');status.textContent=requestStates[request.state]+(request.amount_cents?' · '+money(request.amount_cents/100):'');
   const reference=document.createElement('p');reference.className='reference';reference.dir='ltr';reference.textContent=request.id;
   card.append(title,status,reference);
   if(request.response){const answer=document.createElement('p');answer.textContent='رد المتجر: '+request.response;card.append(answer);}
   requestList.append(card);
  }
 }catch(error){requestList.textContent=error.message;}
}
for(const form of document.querySelectorAll('form[data-request]')){
 form.onsubmit=async event=>{
  event.preventDefault();
  const out=form.querySelector('.request-status'),button=form.querySelector('button');
  const values=new FormData(form),kind=form.dataset.request,note=String(values.get('note')??'').trim();
  const order=String(values.get('order')??'').trim();
  const data={kind,note};
  if(order)data.order=order;
  if(kind==='topup')data.amountCents=Math.round(Number(values.get('amount'))*100);
  button.disabled=true;
  try{
   const response=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   form.reset();out.textContent='اتسجل طلبك وهو قيد المراجعة.';await loadStoreRequests();
  }catch(error){out.textContent=error.message;}finally{button.disabled=false;}
 };
}
loadStoreRequests();

document.addEventListener('smm:currency',loadStoreRequests);
