(function(){
'use strict';
function normalize(s){return String(s??'').toLowerCase().normalize('NFKD').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/(?<=\d)[,٬](?=\d)/g,'').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه').replace(/[^a-z0-9\u0600-\u06FF]+/g,' ').trim();}
const popular=['chatgpt-plus','chatgpt-go','grok','gemini-pro','capcut-pro','canva-pro','coursera','elevenlabs','cursor-pro','lovable-pro','spotify'];
const priority=new Map(popular.map((id,i)=>[id,popular.length-i]));
// Fold brand spellings once per query. Keep numbers, prices and short terms exact.
const brands={
 linkedin:['لينكد ان','لينكد إن','لينكدان','لينكدين','لينكد ين','لينكد','linked in','لينكدئن'],
 chatgpt:['شات جي بي تي','شات جي بيتي','شات جبيتي','شات جبتي','شات جيبتي','شات جيبيتي','chat gpt','جي بي تي'],
 capcut:['كاب كت','كاب كات','كابكت','كابكات','cap cut'],canva:['كانفا','كانفـا','كانڤا'],
 gemini:['جيميني','جيميناي','جيمناي','جمني'],claude:['كلود'],grok:['جروك','غروك'],
 cursor:['كيرسور','كورسور'],gamma:['جاما','غاما','جامّا'],adobe:['ادوبي','ادوب'],
 perplexity:['بيربلكسيتي','بيربليكسيتي'],coursera:['كورسيرا'],spotify:['سبوتيفاي'],
 youtube:['يوتيوب','يو تيوب','you tube'],telegram:['تليجرام','تيليجرام','تلغرام'],
 kling:['كلينج','كلينغ','كيلنج'],elevenlabs:['اليفن لابس','ايلفن لابس','eleven labs'],
 microsoft:['مايكروسوفت'],figma:['فيجما','فيغما'],photoshop:['فوتوشوب'],midjourney:['ميدجورني','ميد جورني']
};
const aliases=new Map();
for(const [brand,forms] of Object.entries(brands)){
 for(const term of [brand,...forms])aliases.set(normalize(term),brand);
}
function typo(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 if(a.length!==b.length)return a.length>b.length?a.slice(i+1)===b.slice(i):b.slice(i+1)===a.slice(i);
 return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
}
function terms(value){
 const tokens=normalize(value).split(' ').filter(Boolean),out=[];
 for(let i=0;i<tokens.length;){
  let term;
  for(let n=Math.min(4,tokens.length-i);n;n--){
   term=aliases.get(tokens.slice(i,i+n).join(' '));
   if(term){i+=n;break;}
  }
  if(!term){
   term=tokens[i++];
   if(term.length>=5&&!/\d/.test(term)){
    const hit=new Set();
    for(const [alias,brand] of aliases)if(!alias.includes(' ')&&alias.length>=5&&typo(term,alias))hit.add(brand);
    if(hit.size===1)term=[...hit][0];
   }
  }
  out.push(term);
 }
 return out;
}
function matches(product,q){
 const words=Array.isArray(q)?q:terms(q);
 const hay=normalize([product.name,product.id,product.search,product.category].join(' '));
 return words.every(word=>hay.includes(word)||(word==='شات'&&hay.includes('chatgpt'))||(word==='بلس'&&hay.includes('plus')));
}
function score(product,q){const query=normalize(q),name=normalize(product.name),rank=priority.get(product.id)||0;if(!query)return rank;if(name===query)return 1000+rank;if(name.startsWith(query))return 600+rank;if(name.split(' ').some(w=>w.startsWith(query)))return 420+rank;if(name.includes(query))return 300+rank;return 100+rank;}
function suggest(products,q,limit=7){const words=terms(q),key=words.join(' ');return products.filter(p=>p.href&&p.status!=='soon'&&p.status!=='out'&&matches(p,words)).sort((a,b)=>score(b,key)-score(a,key)||a.name.localeCompare(b.name)).slice(0,limit);}
window.MasterStoreSearch={terms,normalize,matches,score,suggest};
if(typeof document==='undefined')return;
document.dispatchEvent(new Event('masterstore:searchready'));
Promise.resolve(window.MasterCatalogReady).then(()=>{
 const catalog=document.getElementById('search'),hero=document.getElementById('heroCatalogSearch'),grid=document.getElementById('grid');
 if(!catalog||!grid)return;
 const groups=[...document.querySelectorAll('[data-master-search]')];
 const isEn=()=>document.documentElement.lang==='en'||window.MasterLocale?.getState?.().language==='en';
 const t=(ar,en)=>isEn()?en:ar;
 let opened=null,active=-1;
 const candidates=()=>[...grid.querySelectorAll('.product-card[data-matched]')].map(card=>{
  const id=card.dataset.productId,p=window.MasterCatalog?.getProduct?.(id),link=card.querySelector('a.card-btn[href]');
  return {id,name:p?.name||card.querySelector('.service-name')?.textContent||id,category:p?.category||'',search:card.dataset.search||'',href:link?.getAttribute('href')||'',status:p?.status||'out',logo:card.querySelector('.product-logo img')?.getAttribute('src')||''};
 }).filter(p=>p.id&&p.href&&!p.href.startsWith('javascript:'));
 function options(g){return [...g.querySelectorAll('.master-suggest-option')];}
 function close(){
  for(const g of groups){const input=g.querySelector('input[type=search]'),panel=g.querySelector('.master-search-suggestions');panel.hidden=true;panel.replaceChildren();input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
  opened=null;active=-1;
 }
 function highlight(g,index){
  const nodes=options(g);if(!nodes.length)return;
  active=(index+nodes.length)%nodes.length;
  nodes.forEach((node,i)=>{node.classList.toggle('active',i===active);node.setAttribute('aria-selected',String(i===active));});
  g.querySelector('input[type=search]').setAttribute('aria-activedescendant',nodes[active].id);
  nodes[active].scrollIntoView?.({block:'nearest'});
 }
 function show(g){
  const input=g.querySelector('input[type=search]'),panel=g.querySelector('.master-search-suggestions'),list=suggest(candidates(),input.value);
  close();if(!hero&&(!input.value.trim()||!list.length))return;opened=g;
  const heading=document.createElement('div');heading.className='master-suggest-heading';heading.textContent=input.value.trim()?t('اقتراحات مناسبة','Suggested services'):t('أشهر الخدمات','Popular services');panel.append(heading);
  if(!list.length){const msg=document.createElement('p');msg.className='master-suggest-empty';msg.textContent=t('مفيش نتائج مطابقة. جرّب اسمًا مختلفًا.','No matching services. Try another name.');panel.append(msg);}
  for(let i=0;i<list.length;i++){
   const p=list[i],link=document.createElement('a');link.href=p.href;link.className='master-suggest-option';link.id=g.dataset.masterSearch+'-option-'+i;link.setAttribute('role','option');link.setAttribute('aria-selected','false');
   const icon=document.createElement('span');icon.className='master-suggest-logo';
   if(p.logo){const img=document.createElement('img');img.src=p.logo;img.alt='';img.width=29;img.height=29;img.loading='lazy';img.addEventListener('error',()=>{img.remove();icon.textContent='⌕';});icon.append(img);}else icon.textContent='⌕';
   const body=document.createElement('span');body.className='master-suggest-text';
   const title=document.createElement('strong');title.textContent=p.name;
   const cat=document.createElement('small');cat.textContent=p.category||t('اشتراك رقمي','Digital subscription');
   body.append(title,cat);
   const arrow=document.createElement('span');arrow.className='master-suggest-arrow';arrow.textContent='↗';
   link.append(icon,body,arrow);panel.append(link);
  }
  panel.hidden=false;input.setAttribute('aria-expanded','true');
 }
 function setQuery(value,source){
  const q=String(value||'').slice(0,120);
  if(hero&&source!==hero)hero.value=q;
  if(source!==catalog)catalog.value=q;
  for(const g of groups){const clear=g.querySelector('[data-search-clear]');if(clear)clear.hidden=!q;}
  if(source!==catalog)catalog.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function jump(){
  hero?.blur();catalog.blur?.();
  document.getElementById('products')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 }
 for(const g of groups){
  const input=g.querySelector('input[type=search]'),panel=g.querySelector('.master-search-suggestions');
  const submit=g.querySelector('[data-search-submit]'),clear=g.querySelector('[data-search-clear]');
  input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-haspopup','listbox');input.setAttribute('aria-controls',panel.id);input.setAttribute('aria-expanded','false');
  input.addEventListener('input',()=>{setQuery(input.value,input);show(g);});
  input.addEventListener('focus',()=>show(g));
  g.addEventListener('focusout',event=>{if(!g.contains(event.relatedTarget))close();});
  input.setAttribute('enterkeyhint','search');
  input.setAttribute('autocapitalize','none');
  input.setAttribute('spellcheck','false');
  input.addEventListener('keydown',event=>{
   if(event.isComposing)return;
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(opened!==g)show(g);highlight(g,event.key==='ArrowDown'?active+1:(active<0?0:active)-1);}
   else if(event.key==='Enter'){event.preventDefault();const link=opened===g&&active>=0?options(g)[active]:null;if(link)link.click();else{setQuery(input.value,input);close();jump();}}
   else if(event.key==='Escape'&&opened===g){event.preventDefault();close();}
  });
  submit?.addEventListener('click',()=>{setQuery(input.value,input);close();jump();});
  clear?.addEventListener('click',()=>{setQuery('',null);close();input.focus();});
 }
 document.querySelectorAll('[data-search-chip]').forEach(chip=>chip.addEventListener('click',()=>{setQuery(chip.dataset.searchChip||'',null);close();jump();}));
 document.addEventListener('masterstore:searchreset',()=>{setQuery('',null);close();});
 document.addEventListener('pointerdown',event=>{if(!event.target.closest('[data-master-search]'))close();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&opened)close();});
 function localizeControls(){for(const g of groups)g.querySelector('[data-search-clear]')?.setAttribute('aria-label',t('مسح البحث','Clear search'));}
 document.addEventListener('masterstore:localechange',()=>{localizeControls();if(opened)show(opened);});
 localizeControls();
 for(const g of groups){const clear=g.querySelector('[data-search-clear]');if(clear)clear.hidden=!catalog.value.trim();}
}).catch(err=>console.warn('Service search suggestions unavailable:',err?.message||err));
})();
