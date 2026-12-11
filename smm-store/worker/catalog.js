const byId=id=>document.getElementById(id);
const {t,pair,locale}=window.SMMText;
const money=n=>window.SMMCurrency?.formatUSD(n)??new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:5}).format(n);
const category=byId('order-category'),service=byId('service'),qty=byId('qty'),url=byId('url'),summary=byId('summary'),status=byId('status');
const number=new Intl.NumberFormat(locale);
const {quote,displayQuantity,priceLabel}=window.SMMServiceBrand;
let selectedPlatform='',activePlatform='',page=1,imported=false,submissionId;
const pageSize=12;
let curatedItems=[];
const catalog=byId('catalog'),search=byId('catalog-search'),typeFilter=byId('service-type'),refillFilter=byId('refill-filter'),sort=byId('sort-services'),count=byId('catalog-count');
const pagination=document.createElement('p');
pagination.className='pagination';
catalog?.after(pagination);
const {serviceName,platformName,platformAliases}=window.SMMServiceBrand;
const serviceTypes={
 followers:{label:'متابعون ومشتركون',aliases:'متابعين مشتركين أعضاء متابعه',pattern:/follow|subscrib|member|متابع|مشترك|عضو/i},
 views:{label:'مشاهدات ووصول',aliases:'مشاهدة ظهور وصول شورتس ريلز',pattern:/view|impression|reach|play|watch|مشاهد|وصول/i},
 reactions:{label:'إعجابات وتفاعل',aliases:'لايك لايكات اعجاب اعجابات تفاعلات',pattern:/like|reaction|engagement|إعجاب|تفاعل/i},
 comments:{label:'تعليقات',aliases:'كومنت كومنتات تعليق',pattern:/comment|reply|تعليق/i},
 shares:{label:'مشاركات وحفظ',aliases:'شير مشاركة حفظ',pattern:/share|save|repost|مشارك|حفظ/i},
 other:{label:'خدمات أخرى',aliases:'',pattern:null}
};
const serviceKinds=item=>{
 const matches=Object.entries(serviceTypes).filter(([,type])=>type.pattern?.test(item.name)).map(([id])=>id);
 return matches.length?matches:['other'];
};
typeFilter?.add(new Option(t('كل الأنواع'),''));
for(const [id,item] of Object.entries(serviceTypes))typeFilter?.add(new Option(t(item.label),id));
const requestedType=new URLSearchParams(location.search).get('type');
if(typeFilter&&Object.hasOwn(serviceTypes,requestedType))typeFilter.value=requestedType;
const visibleItems=()=>imported?curatedItems:items.map((item,index)=>({item,index}));
const makeIcon=platform=>window.SMMServiceBrand.icon(platform);
const orderPlatforms=byId('order-platforms');
function serviceOptionLabel(item){
 const quantity=displayQuantity(item);
 return serviceName(item.name)+' | '+money(quote(item,quantity))+' / '+number.format(quantity);
}
const byPrice=(a,b)=>quote(a.item,displayQuantity(a.item))-quote(b.item,displayQuantity(b.item));
function curateServices(entries){
 const groups=new Map();
 const rate=({item})=>item.saleUnits??item.units*2.5;
 for(const entry of entries){
  const {item}=entry;
  // Group by the core service, then retain one option per refill tier.
  const title=item.name.normalize('NFKC').split('|')[0];
  const kind=serviceKinds({...item,name:title})[0];
  const format=/\b(?:live|livestream|streaming)\b|بث مباشر/i.test(title)?'live':
   /\b(?:story|stories)\b|قصص/i.test(title)?'story':
   /\bshorts?\b/i.test(title)?'shorts':
   /\b(?:google|native|adwords)\s+ads\b/i.test(title)?'ads':'standard';
  const {refill,refillDays,lifetime}=item.details??{};
  const tier=refill===true?(lifetime?'lifetime':refillDays??'refill'):'basic';
  const key=[item.platform,kind,format,tier].join(':');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(entry);
 }
 const ranked=[...groups.values()].map(group=>group.sort((a,b)=>rate(a)-rate(b)));
 const selected=ranked.map(group=>group[0]);
 const remaining=ranked.flatMap(group=>group.slice(1).map((entry,index)=>({entry,index})));
 remaining.sort((a,b)=>a.index-b.index||rate(a.entry)-rate(b.entry));
 for(const {entry} of remaining.slice(0,Math.max(0,1000-selected.length)))selected.push(entry);
 return selected;
}
const platformItems=()=>visibleItems().filter(({item})=>item.platform===selectedPlatform);
function showPlatformChoices(){
 const platforms=[...new Set(visibleItems().map(({item})=>item.platform))];
 orderPlatforms.replaceChildren(...platforms.map(platform=>{
  const control=document.createElement('button');
  control.type='button';
  control.value=platform;
  control.title=platformName(platform);
  control.setAttribute('aria-label',platformName(platform));
  control.append(makeIcon(platform));
  const label=document.createElement('span');label.textContent=platformName(platform);control.append(label);
  control.onclick=()=>selectPlatform(platform,category.value);
  return control;
 }));
}
function selectPlatform(platform,preferred='',index){
 selectedPlatform=platform;
 for(const control of orderPlatforms.children)control.setAttribute('aria-pressed',String(control.value===platform));
 const available=platformItems();
 const kinds=new Set(available.flatMap(({item})=>serviceKinds(item)));
 category.replaceChildren(...Object.entries(serviceTypes).filter(([id])=>kinds.has(id)).map(([id,type])=>new Option(t(type.label),id)));
 if(items[index]&&!kinds.has(preferred))category.add(new Option(t(serviceTypes[preferred].label),preferred));
 if(kinds.has(preferred)||items[index])category.value=preferred;
 showServices(index,available);
}
function showServices(index,available=platformItems()){
 const choices=available.filter(({item})=>serviceKinds(item).includes(category.value));
 if(items[index]&&!choices.some(entry=>entry.index===index))choices.push({item:items[index],index});
 choices.sort(byPrice);
 service.replaceChildren(...choices.map(entry=>new Option(serviceOptionLabel(entry.item),entry.index)));
 if(choices.some(entry=>entry.index===index))service.value=String(index);
 submissionId=undefined;
 choose();
}
function chooseIndex(index){
 const item=items[index];
 if(item)selectPlatform(item.platform,serviceKinds(item)[0],index);
}
function renderOrderDescription(item){
 const brand=window.SMMServiceBrand;
 const [description,instruction]=brand.describeService(item.name);
 byId('order-service-icon').replaceChildren(makeIcon(item.platform));
 byId('order-service-name').textContent=serviceName(item.name);
 byId('order-description-text').textContent=description;
 byId('order-link-help').textContent=instruction;
 const facts=byId('order-service-facts');
 facts.replaceChildren();
 const details=item.details??{};
 const refill=brand.refill(details);
 const entries=[[priceLabel(item),money(quote(item,displayQuantity(item)))],['الدولة أو الجمهور',brand.audienceValue(item.name)],['السرعة التقريبية',brand.duration(details.estimatedMinutes)],['الجودة',t(brand.quality(details.quality))]];
 if(refill)entries.push(['إعادة التعبئة',refill]);
 for(const [label,value] of entries){
  const row=document.createElement('div'), term=document.createElement('dt'), data=document.createElement('dd');
  term.textContent=t(label);
  data.append(value);
  row.append(term,data);facts.append(row);
 }
}
let catalogUnavailable=false;
function render(){
 if(!catalog)return;
 catalog.replaceChildren();pagination.replaceChildren();
 if(!imported){
  count.textContent=catalogUnavailable?pair('تعذّر تحميل الباقات.','Packages could not be loaded.'):pair('جاري تحميل الباقات…','Loading packages…');
  if(catalogUnavailable){const retry=document.createElement('button');retry.type='button';retry.textContent=pair('حاول تاني','Try again');retry.onclick=()=>location.reload();catalog.append(retry);}
  return;
 }
 const query=search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 const type=serviceTypes[typeFilter.value];
 const refillValue=refillFilter.value;
 const matches=visibleItems().filter(({item})=>{
  if(activePlatform&&item.platform!==activePlatform)return false;
  const {refill,refillDays,lifetime}=item.details??{};
  const refillKey=refill===false?'none':refill===true?(lifetime?'lifetime':String(refillDays??'')):'';
  if(refillValue&&refillValue!==refillKey)return false;
  const kinds=serviceKinds(item);
  if(type&&!kinds.includes(typeFilter.value))return false;
  const aliases=kinds.map(id=>{const entry=serviceTypes[id];return [entry.label,t(entry.label),entry.aliases].join(' ');});
  const searchable=[item.platform,platformName(item.platform),item.name,serviceName(item.name),platformAliases[item.platform],...aliases].join(' ').toLocaleLowerCase();
  return query.every(word=>searchable.includes(word));
 });
 if(sort.value!=='default'){
  const direction=sort.value==='price-asc'?1:-1;
  matches.sort((a,b)=>direction*(quote(a.item,displayQuantity(a.item))-quote(b.item,displayQuantity(b.item))));
 }
 count.textContent=number.format(matches.length)+pair(' باقة مختارة',' selected packages')+(activePlatform?' · '+platformName(activePlatform):'');
 if(!matches.length){
  const empty=document.createElement('p');empty.className='catalog-empty';empty.textContent=t('مفيش خدمات مطابقة. جرّب كلمة بحث أو نوع خدمة مختلف.');catalog.append(empty);
 }
 for(const {item,index} of matches.slice((page-1)*pageSize,page*pageSize)){
  const card=document.createElement('article');card.className='card catalog-package';
  card.innerHTML='<div class="card-platform"><span class="platform"></span></div><h3></h3><dl class="card-details service-specs"><div class="catalog-price"><dt class="card-price-label"></dt><dd><strong dir="ltr"></strong></dd></div><div><dt>الدولة أو الجمهور</dt><dd class="card-quality"></dd></div><div><dt>السرعة التقريبية</dt><dd class="card-speed"></dd></div><div><dt>الجودة</dt><dd class="package-quality"></dd></div><div class="card-refill-row"><dt>إعادة التعبئة</dt><dd class="card-refill"></dd></div></dl><div class="catalog-actions"><button type="button">اختيار الخدمة</button></div>';
  for(const node of card.querySelectorAll('dt,button'))node.textContent=t(node.textContent);
  card.querySelector('.card-platform').prepend(makeIcon(item.platform));
  card.querySelector('.platform').textContent=platformName(item.platform);
  card.querySelector('h3').textContent=serviceName(item.name);
  card.querySelector('.card-price-label').textContent=priceLabel(item);
  card.querySelector('strong').textContent=money(quote(item,displayQuantity(item)));
  const specs=item.details??{};
  card.querySelector('.card-quality').append(window.SMMServiceBrand.audienceValue(item.name));
  card.querySelector('.package-quality').textContent=t(window.SMMServiceBrand.quality(specs.quality));
  card.querySelector('.card-speed').textContent=window.SMMServiceBrand.duration(specs.estimatedMinutes);
  const refill=window.SMMServiceBrand.refill(specs);
  if(refill){
   const label=card.querySelector('.card-refill');label.textContent=refill;
   if(specs.refill===true)label.classList.add('refill-included');
  }
  else card.querySelector('.card-refill-row').remove();
  const details=document.createElement('a');details.href='/service?id='+encodeURIComponent(item.id);details.className='service-details-link';details.textContent=t('تفاصيل الخدمة');card.querySelector('.catalog-actions').append(details);
  card.querySelector('button').onclick=()=>{
   if(item.id<0){location.href='/order?offer='+encodeURIComponent(item.id);return;}
   chooseIndex(index);byId('order').scrollIntoView({block:'start'});url.focus({preventScroll:true});
  };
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
  const title=document.createElement('strong');title.textContent=platform?platformName(platform):t('كل المنصات');
  const total=document.createElement('small');total.textContent=number.format(platform?counts.get(platform):visibleItems().length)+pair(' خدمة',' services');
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
if(catalog){search.oninput=resetPage;typeFilter.onchange=resetPage;refillFilter.onchange=resetPage;sort.onchange=resetPage;}
category.onchange=()=>showServices();
service.onchange=()=>{submissionId=undefined;choose();};
byId('copy').onclick=async()=>{try{await navigator.clipboard.writeText(byId('details').value);status.textContent=pair('تم نسخ ملخص الطلب','Order summary copied');}catch{byId('details').select();status.textContent=pair('حدّدنا النص للنسخ من جهازك','The summary is selected for copying');}};
byId('download').onclick=()=>{const objectUrl=URL.createObjectURL(new Blob([byId('details').value],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=objectUrl;a.download='master-store-order.txt';a.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);};
items.forEach((item,index)=>item.id=index);
showPlatformChoices();filters();render();chooseIndex(0);
fetch('/api/catalog').then(response=>response.json()).then(data=>{
 if(!Array.isArray(data.services)||!data.services.length)throw Error('Catalog unavailable');
 const offset=items.length;
 items.push(...data.services);
 curatedItems=curateServices(data.services.map((item,i)=>({item,index:offset+i})));
 imported=true;
 const previous=items[service.value];
 const preferred=category.value;
 showPlatformChoices();
 const params=new URLSearchParams(location.search);
 const offerId=params.get('offer');
 const promoted=offerId===null?-1:items.findIndex(item=>item.id<0&&String(item.id)===offerId);
 if(promoted>=0)activePlatform=items[promoted].platform;
 else if(data.services.some(item=>item.platform===params.get('platform')))activePlatform=params.get('platform');
 if(promoted>=0)chooseIndex(promoted);
 else {
  const platform=activePlatform||data.services.find(item=>item.platform===previous?.platform)?.platform||data.services[0].platform;
  selectPlatform(platform,preferred);
 }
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
}).catch(()=>{catalogUnavailable=true;render();});


