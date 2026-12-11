const requestList=document.getElementById('request-list');
const topupAmount=byId('topup-amount'),topupEstimate=byId('topup-estimate');
function updateTopupEstimate(){
 if(!topupEstimate)return;
 const value=topupAmount.valueAsNumber;
 topupEstimate.hidden=!topupAmount.validity.valid||!Number.isFinite(value)||window.SMMCurrency?.displayCode()==='USD';
 if(!topupEstimate.hidden)topupEstimate.querySelector('output').textContent=money(value);
}
topupAmount?.addEventListener('input',updateTopupEstimate);
document.addEventListener('smm:currency',updateTopupEstimate);
const requestNames={refill:'إعادة التعبئة',support:'المساعدة',topup:'شحن الرصيد'};
const requestStates={pending:'قيد المراجعة',reviewed:'تم الرد',closed:'مغلق'};
const requestKind=byId('request-kind'),refreshRequests=byId('refresh-requests');
let historyItems=null,historyRead=0;
function renderHistory(){
 if(!requestList||historyItems===null)return;
 requestList.replaceChildren();
 const shown=historyItems.filter(item=>!requestKind.value||item.kind===requestKind.value);
 if(!shown.length){
  const empty=document.createElement('section');empty.className='orders-empty';
  const heading=document.createElement('h2');
  heading.textContent=historyItems.length?pair('مفيش مراجعات من النوع ده','No requests of this type'):pair('سجل المراجعات فاضي','No requests yet');
  const hint=document.createElement('p');hint.textContent=pair('طلبات الشحن والتعبئة ورسائل الدعم وردودها بتظهر هنا في نفس المتصفح.','Funding requests, refill requests and support replies appear here in this browser.');
  const actions=document.createElement('div');actions.className='history-links';
  for(const [path,name] of [['/add-funds','إضافة الأموال'],['/refill','إعادة التعبئة'],['/support','المساعدة']]){
   const link=document.createElement('a');link.href=path;link.textContent=t(name);actions.append(link);
  }
  empty.append(heading,hint,actions);requestList.append(empty);return;
 }
 for(const request of shown){
  const card=document.createElement('article');card.className='card history-card';
  const header=document.createElement('header');
  const title=document.createElement('h2');title.textContent=t(requestNames[request.kind]??request.kind);
  const status=document.createElement('span');status.className='history-state';status.textContent=t(requestStates[request.state]??request.state);
  header.append(title,status);card.append(header);
  if(request.amount_cents){const amount=document.createElement('p');amount.textContent=pair('مبلغ الشحن · ','Top-up amount · ')+money(request.amount_cents/100);card.append(amount);}
  const label=document.createElement('small');label.textContent=pair('رقم المراجعة','Request reference');
  const reference=document.createElement('bdi');reference.className='reference';reference.textContent=request.id;
  card.append(label,reference);
  if(request.response){
   const reply=document.createElement('section');reply.className='history-reply';
   const heading=document.createElement('strong');heading.textContent=pair('رد المتجر','Store reply');
   const message=document.createElement('p');message.textContent=request.response;reply.append(heading,message);card.append(reply);
  }
  requestList.append(card);
 }
}
async function loadStoreRequests(){
 if(!requestList)return;
 const read=++historyRead;
 requestList.setAttribute('aria-busy','true');refreshRequests.disabled=true;
 try{
  const response=await fetch('/api/requests');const data=await response.json();
  if(!response.ok||!Array.isArray(data.requests))throw Error();
  if(read!==historyRead)return;
  historyItems=data.requests;renderHistory();
 }catch{
  if(read===historyRead){historyItems=null;requestList.textContent=pair('تعذّر تحميل السجل. اضغط تحديث السجل للمحاولة تاني.','Unable to load requests. Select Refresh history to try again.');}
 }finally{if(read===historyRead){refreshRequests.disabled=false;requestList.removeAttribute('aria-busy');}}
}
requestKind?.addEventListener('change',renderHistory);
refreshRequests?.addEventListener('click',loadStoreRequests);
for(const form of document.querySelectorAll('form[data-request]')){
 form.onsubmit=async event=>{
  event.preventDefault();
  const out=form.querySelector('.request-status'),button=event.submitter??form.querySelector('button.primary');
  if(form.dataset.sending)return;
  const values=new FormData(form),kind=form.dataset.request,note=String(values.get('note')??'').trim();
  const order=String(values.get('order')??'').trim();
  const data={kind,note};
  if(order)data.order=order;
  if(kind==='topup')data.amountCents=Math.round(Number(values.get('amount'))*100);
  form.dataset.sending='true';button.disabled=true;
  try{
   const response=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   form.reset();topupAmount?.dispatchEvent(new Event('input'));out.textContent=t('اتسجل طلبك وهو قيد المراجعة.');
   const track=document.createElement('a');track.className='text-link';track.href='/requests?kind='+kind;track.textContent=pair('تابع الرد في السجل','Track the reply');out.append(' ',track);
  }catch(error){out.textContent=error.message;}finally{delete form.dataset.sending;button.disabled=false;}
 };
}
const initialKind=new URLSearchParams(location.search).get('kind');
if(requestKind&&Object.hasOwn(requestNames,initialKind))requestKind.value=initialKind;
loadStoreRequests();

document.addEventListener('smm:currency',renderHistory);
