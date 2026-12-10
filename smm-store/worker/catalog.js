const byId=id=>document.getElementById(id);
const {t,pair,locale}=window.SMMText;
const money=n=>window.SMMCurrency?.formatUSD(n)??new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:5}).format(n);
const category=byId('order-category'),service=byId('service'),qty=byId('qty'),url=byId('url'),summary=byId('summary'),status=byId('status');
const number=new Intl.NumberFormat(locale);
const {quote,displayQuantity,priceLabel}=window.SMMServiceBrand;
let activePlatform='',page=1,imported=false,submissionId;
const pageSize=18;
const catalog=byId('catalog'),search=byId('catalog-search'),typeFilter=byId('service-type'),sort=byId('sort-services'),count=byId('catalog-count');
const pagination=document.createElement('p');
pagination.className='pagination';
catalog?.after(pagination);
const platformAliases={Instagram:'انستجرام انستغرام انستا',TikTok:'تيك توك تيكتوك',Facebook:'فيسبوك فيس بوك',YouTube:'يوتيوب يوتيوب',Telegram:'تليجرام تيليجرام',X:'تويتر اكس',Spotify:'سبوتيفاي',Twitch:'تويتش',Threads:'ثريدز',Pinterest:'بنترست',Reddit:'ريديت',SoundCloud:'ساوند كلاود'};
const serviceTypes={
 followers:{label:'متابعون ومشتركون',aliases:'متابعين مشتركين أعضاء متابعه',pattern:/follow|subscrib|member|متابع|مشترك|عضو/i},
 views:{label:'مشاهدات ووصول',aliases:'مشاهدة ظهور وصول شورتس ريلز',pattern:/view|impression|reach|play|watch|مشاهد|وصول/i},
 reactions:{label:'إعجابات وتفاعل',aliases:'لايك لايكات اعجاب اعجابات تفاعلات',pattern:/like|reaction|engagement|إعجاب|تفاعل/i},
 comments:{label:'تعليقات',aliases:'كومنت كومنتات تعليق',pattern:/comment|reply|تعليق/i},
 shares:{label:'مشاركات وحفظ',aliases:'شير مشاركة حفظ',pattern:/share|save|repost|مشارك|حفظ/i}
};
typeFilter?.add(new Option(t('كل الأنواع'),''));
for(const [id,item] of Object.entries(serviceTypes))typeFilter?.add(new Option(t(item.label),id));
const visibleItems=()=>items.map((item,index)=>({item,index})).filter(({item})=>!imported||item.id<0);
const makeIcon=platform=>window.SMMServiceBrand.icon(platform);
const orderPlatforms=byId('order-platforms');
function serviceOptionLabel(item){
 const quantity=displayQuantity(item);
 return item.name+' | '+money(quote(item,quantity))+' / '+number.format(quantity);
}
function showPlatformChoices(available){
 const platforms=[...new Set(available.map(({item})=>item.platform))];
 category.replaceChildren(...platforms.map(platform=>new Option(pair(platform==='TikTok'?'تيك توك':platformAliases[platform]?.split(' ')[0]||platform,platform),platform)));
 orderPlatforms.replaceChildren(...platforms.map(platform=>{
  const control=document.createElement('button');
  control.type='button';
  control.value=platform;
  control.title=platform;
  control.setAttribute('aria-label',platform);
  control.append(makeIcon(platform));
  control.onclick=()=>{category.value=platform;category.onchange();};
  return control;
 }));
}
function chooseIndex(index){
 const item=items[index];
 const available=visibleItems();
 if(!item||!category)return;
 if(![...category.options].some(option=>option.value===item.platform)){
  showPlatformChoices(available);
 }
 if(category.value!==item.platform||!Array.from(service.options).some(option=>Number(option.value)===index)){
  category.value=item.platform;
  const choices=available.filter(entry=>entry.item.platform===item.platform);
  choices.sort((a,b)=>quote(a.item,displayQuantity(a.item))-quote(b.item,displayQuantity(b.item)));
  service.replaceChildren(...choices.map(entry=>new Option(serviceOptionLabel(entry.item),entry.index)));
 }
 for(const control of orderPlatforms.children)control.setAttribute('aria-pressed',String(control.value===item.platform));
 service.value=String(index);
 submissionId=undefined;
 choose();
}
function renderOrderDescription(item){
 const brand=window.SMMServiceBrand;
 const [description,instruction]=brand.describeService(item.name);
 byId('order-service-icon').replaceChildren(makeIcon(item.platform));
 byId('order-service-name').textContent=item.name;
 byId('order-description-text').textContent=description;
 byId('order-link-help').textContent=instruction;
 const facts=byId('order-service-facts');
 facts.replaceChildren();
 const details=item.details??{};
 const refill=brand.refill(details);
 const entries=[[priceLabel(item),money(quote(item,displayQuantity(item)))],['الدولة أو الجمهور',brand.audienceValue(item.name)],['السرعة التقريبية',brand.duration(details.estimatedMinutes)]];
 if(refill)entries.push(['إعادة التعبئة',refill]);
 for(const [label,value] of entries){
  const row=document.createElement('div'), term=document.createElement('dt'), data=document.createElement('dd');
  term.textContent=t(label);
  data.append(value);
  row.append(term,data);facts.append(row);
 }
}
function render(){
 if(!catalog)return;
 catalog.replaceChildren();pagination.replaceChildren();
 const query=search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 const type=serviceTypes[typeFilter.value];
 const matches=visibleItems().filter(({item})=>{
  if(activePlatform&&item.platform!==activePlatform)return false;
  if(type&&!type.pattern.test(item.name))return false;
  const aliases=Object.values(serviceTypes).filter(entry=>entry.pattern.test(item.name)).map(entry=>entry.label+' '+entry.aliases);
  const searchable=[item.platform,item.name,platformAliases[item.platform],...aliases].join(' ').toLocaleLowerCase();
  return query.every(word=>searchable.includes(word));
 });
 if(sort.value!=='default'){
  const direction=sort.value==='price-asc'?1:-1;
  matches.sort((a,b)=>direction*(quote(a.item,displayQuantity(a.item))-quote(b.item,displayQuantity(b.item))));
 }
 count.textContent=number.format(matches.length)+pair(' خدمة',' services')+(activePlatform?' · '+activePlatform:'');
 if(!matches.length){
  const empty=document.createElement('p');empty.className='catalog-empty';empty.textContent=t('مفيش خدمات مطابقة. جرّب كلمة بحث أو نوع خدمة مختلف.');catalog.append(empty);
 }
 for(const {item,index} of matches.slice((page-1)*pageSize,page*pageSize)){
  const card=document.createElement('article');card.className='card';
  card.innerHTML='<div class="card-platform"><span class="platform"></span></div><h3></h3><dl class="card-details service-specs"><div><dt class="card-price-label"></dt><dd><strong dir="ltr"></strong></dd></div><div><dt>الدولة أو الجمهور</dt><dd class="card-quality"></dd></div><div><dt>السرعة التقريبية</dt><dd class="card-speed"></dd></div><div class="card-refill-row"><dt>إعادة التعبئة</dt><dd class="card-refill"></dd></div></dl><button type="button">اختيار الخدمة</button>';
  for(const node of card.querySelectorAll('dt,button'))node.textContent=t(node.textContent);
  card.querySelector('.card-platform').prepend(makeIcon(item.platform));
  card.querySelector('.platform').textContent=item.platform;
  card.querySelector('h3').textContent=item.name;
  card.querySelector('.card-price-label').textContent=priceLabel(item);
  card.querySelector('strong').textContent=money(quote(item,displayQuantity(item)));
  const specs=item.details??{};
  card.querySelector('.card-quality').append(window.SMMServiceBrand.audienceValue(item.name));
  card.querySelector('.card-speed').textContent=window.SMMServiceBrand.duration(specs.estimatedMinutes);
  const refill=window.SMMServiceBrand.refill(specs);
  if(refill)card.querySelector('.card-refill').textContent=refill;
  else card.querySelector('.card-refill-row').remove();
  const details=document.createElement('a');details.href='/service?id='+encodeURIComponent(item.id);details.className='service-details-link';details.textContent=t('تفاصيل الخدمة');card.append(details);
  card.querySelector('button').onclick=()=>{chooseIndex(index);submissionId=undefined;byId('order').scrollIntoView({block:'start'});url.focus({preventScroll:true});};
  catalog.append(card);
 }
 const pages=Math.ceil(matches.length/pageSize);
 if(pages>1){
  for(const [label,delta] of [['السابق',-1],['التالي',1]]){
   const button=document.createElement('button');button.type='button';button.textContent=t(label);button.disabled=page+delta<1||page+delta>pages;
   button.onclick=()=>{page+=delta;render();byId('services').scrollIntoView();};
   pagination.append(button);
  }
  pagination.append(' '+number.format(page)+' / '+number.format(pages));
 }
}
function filters(){
 const list=byId('filters');
 if(!list)return;
 list.replaceChildren();
 const counts=new Map();
 for(const {item} of visibleItems())counts.set(item.platform,(counts.get(item.platform)||0)+1);
 for(const platform of ['',...counts.keys()]){
  const button=document.createElement('button');button.type='button';button.className='platform-option';
  const title=document.createElement('strong');title.textContent=platform||t('كل المنصات');
  const total=document.createElement('small');total.textContent=number.format(platform?counts.get(platform):visibleItems().length)+' خدمة';
  const description=document.createElement('span');description.className='platform-description';description.append(title,total);
  button.append(makeIcon(platform),description);button.setAttribute('aria-pressed',String(platform===activePlatform));
  button.onclick=()=>{
   activePlatform=platform;page=1;
   for(const other of list.children)other.setAttribute('aria-pressed',String(other===button));
   render();byId('services').scrollIntoView({block:'start'});
  };
  list.append(button);
 }
}
function refresh(){const item=items[service.value], amount=qty.valueAsNumber;byId('price').textContent=qty.validity.valid?money(quote(item,amount)):'—';summary.hidden=true;status.textContent='';}
function choose(){const item=items[service.value];qty.min=item.min;qty.max=item.max;qty.value=displayQuantity(item);byId('range').textContent=pair('الكمية من ','Quantity from ')+number.format(item.min)+pair(' إلى ',' to ')+number.format(item.max);url.setCustomValidity('');renderOrderDescription(item);refresh();}
document.addEventListener('smm:currency',()=>{
 render();
 const item=items[service.value];
 if(item){for(const option of service.options)option.textContent=serviceOptionLabel(items[option.value]);
 byId('price').textContent=qty.validity.valid?money(quote(item,qty.valueAsNumber)):'—';renderOrderDescription(item);}
});
qty.oninput=refresh;url.oninput=()=>{url.setCustomValidity('');refresh();};
const resetPage=()=>{page=1;render();};
if(catalog){search.oninput=resetPage;typeFilter.onchange=resetPage;sort.onchange=resetPage;}
category.onchange=()=>{
 const choices=visibleItems().filter(({item})=>item.platform===category.value);
 choices.sort((a,b)=>quote(a.item,displayQuantity(a.item))-quote(b.item,displayQuantity(b.item)));
 if(choices.length)chooseIndex(choices[0].index);
};
service.onchange=()=>{submissionId=undefined;choose();};
byId('copy').onclick=async()=>{try{await navigator.clipboard.writeText(byId('details').value);status.textContent='تم نسخ ملخص الطلب';}catch{byId('details').select();status.textContent='حدّدنا النص للنسخ من جهازك';}};
byId('download').onclick=()=>{const objectUrl=URL.createObjectURL(new Blob([byId('details').value],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=objectUrl;a.download='master-store-order.txt';a.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);};
items.forEach((item,index)=>item.id=index);
filters();render();chooseIndex(0);
fetch('/api/catalog').then(response=>response.json()).then(data=>{
 if(!Array.isArray(data.services)||!data.services.length)return;
 items.push(...data.services);imported=true;
 category.replaceChildren();service.replaceChildren();
 const params=new URLSearchParams(location.search);
 const offerId=params.get('offer');
 const promoted=offerId===null?-1:items.findIndex(item=>item.id<0&&String(item.id)===offerId);
 if(promoted>=0)activePlatform=items[promoted].platform;
 else if(data.services.some(item=>item.platform===params.get('platform')))activePlatform=params.get('platform');
 chooseIndex(promoted>=0?promoted:items.findIndex(item=>item.id<0&&(!activePlatform||item.platform===activePlatform)));
 if(promoted>=0){
  try{
   const handoff=JSON.parse(sessionStorage.getItem('smm-order-link')||'null');
   if(handoff?.offer===offerId){
    if(!url.value)url.value=handoff.link;
    sessionStorage.removeItem('smm-order-link');
   }
  }catch{}
 }
 if(promoted>=0 && params.has('quantity')){
  const amount=Number(params.get('quantity'));
  if(Number.isSafeInteger(amount)&&amount>=items[promoted].min&&amount<=items[promoted].max){qty.value=amount;refresh();}
 }
 filters();render();
}).catch(()=>{});

