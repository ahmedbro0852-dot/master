const byId=id=>document.getElementById(id);
const service=byId('service'),qty=byId('qty'),url=byId('url'),summary=byId('summary'),status=byId('status');
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:5}).format(n);
const number=new Intl.NumberFormat('ar-EG');
const quote=(item,amount)=>Math.ceil((item.saleUnits??item.units*2.5)*amount/1000)/10000;
let activePlatform='',page=1,imported=false;
const pageSize=24;
const catalog=byId('catalog');
const search=document.createElement('input');
search.placeholder='ابحث باسم الخدمة أو المنصة';
search.setAttribute('aria-label','البحث في الخدمات');
byId('filters').before(search);
const pagination=document.createElement('p');
catalog.after(pagination);
const count=document.createElement('p');
count.setAttribute('role','status');
search.after(count);
function chooseIndex(index){
 service.replaceChildren();
 const item=items[index];
 service.add(new Option(item.platform+' · '+item.name,index));
 choose();
}
function render(){
 catalog.replaceChildren();pagination.replaceChildren();
 const query=search.value.toLocaleLowerCase().trim();
 const matches=items.map((item,index)=>({item,index})).filter(({item})=>(!imported||item.id<0)).filter(({item})=>(!activePlatform||item.platform===activePlatform)&&(!query||[item.platform,item.name].join(' ').toLocaleLowerCase().includes(query)));
 count.textContent=number.format(matches.length)+' خدمة';
 for(const {item,index} of matches.slice((page-1)*pageSize,page*pageSize)){
  const card=document.createElement('article');card.className='card';
  card.innerHTML='<span class="platform"></span><h3></h3><strong dir="ltr"></strong><p>سعر لكل ١٬٠٠٠</p><button type="button">اختيار الخدمة</button>';
  card.querySelector('span').textContent=item.platform;card.querySelector('h3').textContent=item.name;card.querySelector('strong').textContent=money(quote(item,1000));
  card.querySelector('button').onclick=()=>{chooseIndex(index);submissionId=undefined;byId('order').scrollIntoView({block:'start'});url.focus({preventScroll:true});};
  catalog.append(card);
 }
 const pages=Math.ceil(matches.length/pageSize);
 if(pages>1){
  for(const [label,delta] of [['السابق',-1],['التالي',1]]){
   const button=document.createElement('button');button.type='button';button.textContent=label;button.disabled=page+delta<1||page+delta>pages;
   button.onclick=()=>{page+=delta;render();byId('services').scrollIntoView();};
   pagination.append(button);
  }
  pagination.append(' '+number.format(page)+' / '+number.format(pages));
 }
}
function filters(){
 byId('filters').replaceChildren();
 for(const platform of ['',...new Set(items.map(item=>item.platform))]){
  const button=document.createElement('button');button.type='button';button.textContent=platform||'الكل';button.setAttribute('aria-pressed',String(platform===activePlatform));
  button.onclick=()=>{activePlatform=platform;page=1;filters();render();};byId('filters').append(button);
 }
}
function refresh(){const item=items[service.value], amount=qty.valueAsNumber;byId('price').textContent=qty.validity.valid?money(quote(item,amount)):'—';summary.hidden=true;status.textContent='';}
function choose(){const item=items[service.value];qty.min=item.min;qty.max=item.max;qty.value=Math.min(item.max,Math.max(1000,item.min));byId('range').textContent='الكمية من '+number.format(item.min)+' إلى '+number.format(item.max);url.setCustomValidity('');refresh();}
qty.oninput=refresh;url.oninput=()=>{url.setCustomValidity('');refresh();};
search.oninput=()=>{page=1;render();};
byId('orderForm').onsubmit=()=>{};
byId('copy').onclick=async()=>{try{await navigator.clipboard.writeText(byId('details').value);status.textContent='تم نسخ ملخص الطلب';}catch{byId('details').select();status.textContent='حدّدنا النص للنسخ من جهازك';}};
byId('download').onclick=()=>{const objectUrl=URL.createObjectURL(new Blob([byId('details').value],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=objectUrl;a.download='master-store-order.txt';a.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);};
items.forEach((item,index)=>item.id=index);
filters();render();chooseIndex(0);
fetch('/api/catalog').then(response=>response.json()).then(data=>{
 if(!Array.isArray(data.services)||!data.services.length)return;
 items.push(...data.services);imported=true;chooseIndex(items.findIndex(item=>item.id<0));filters();render();
}).catch(()=>{});
