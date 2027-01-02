(async function(){
  'use strict';

  const menu=document.querySelector('.menu');
  const nav=document.querySelector('.topbar nav');

  if(menu&&nav){
    menu.setAttribute('aria-expanded','false');

    function closeMenu(restoreFocus=false){
      nav.classList.remove('open');
      menu.setAttribute('aria-expanded','false');
      menu.setAttribute('aria-label',window.MasterLocale?.getState().language==='en'?'Open menu':'فتح القائمة');
      if(restoreFocus)menu.focus();
    }

    menu.addEventListener('click',()=>{
      const open=nav.classList.toggle('open');
      menu.setAttribute('aria-expanded',String(open));
      menu.setAttribute('aria-label',window.MasterLocale?.getState().language==='en'?(open?'Close menu':'Open menu'):(open?'إغلاق القائمة':'فتح القائمة'));
      if(open)nav.querySelector('a')?.focus();
    });

    const updateMenuLabel=()=>{const open=nav.classList.contains('open'),en=window.MasterLocale?.getState().language==='en';menu.setAttribute('aria-label',en?(open?'Close menu':'Open menu'):(open?'إغلاق القائمة':'فتح القائمة'));};
    document.addEventListener('masterstore:localechange',updateMenuLabel);updateMenuLabel();
    nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>closeMenu()));
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open'))closeMenu(true);});
    document.addEventListener('click',e=>{
      if(!nav.contains(e.target)&&!menu.contains(e.target))closeMenu();
    });
  }

  const accountLink=document.querySelector('.account-link');
  if(accountLink&&window.MasterCloud?.ready){
    let avatarSession=null;
    const drawAccountAvatar=()=>{
      const picture=avatarSession?.user&&window.MasterStore?.avatarData(avatarSession.user);
      accountLink.classList.toggle('with-avatar',!!picture);
      if(picture){accountLink.style.setProperty('--account-avatar-image','url("'+picture.path+'")');accountLink.style.setProperty('--account-avatar-position',picture.position);accountLink.dataset.avatarId=picture.id;accountLink.setAttribute('aria-label',accountLink.textContent);}
      else{accountLink.style.removeProperty('--account-avatar-image');accountLink.style.removeProperty('--account-avatar-position');delete accountLink.dataset.avatarId;accountLink.removeAttribute('aria-label');}
    };
    const updateAccountLink=session=>{avatarSession=session;accountLink.dataset.authenticated=String(!!session);window.MasterLocale?.apply();drawAccountAvatar();};
    document.addEventListener('masterstore:localechange',drawAccountAvatar);
    window.MasterCloud.client.auth.getSession().then(({data})=>updateAccountLink(data.session));
    window.MasterCloud.client.auth.onAuthStateChange((_event,session)=>updateAccountLink(session));
  }

  const grid=document.getElementById('grid');
  const filters=document.getElementById('filters');
  if(!grid||!filters)return;

  await window.MasterCatalogReady;
  const Catalog=window.MasterCatalog;
  const Store=window.MasterStore;
  const Locale=window.MasterLocale;
  const search=document.getElementById('search');
  const empty=document.getElementById('empty');
  const availableOnly=document.getElementById('availableOnly');
  const sort=document.getElementById('catalogSort');
  const loading=document.getElementById('catalogLoading');
  const favoritesOnly=document.getElementById('favoritesOnly');
  const Shopping=window.MasterShopping;

  if(!Catalog||!Store){
    if(loading)loading.textContent='تعذر تحميل الكتالوج. حدّث الصفحة وحاول مرة أخرى.';
    return;
  }

  const popularityOrder=["grok-cursor-premium","cursor-grok-x-bundle","supergrok-coursera-bundle","gemini-coursera-bundle","chatgpt-plus","chatgpt-go","chatgpt-teachers-k12","gemini-pro","google-ai-plus","hostinger","canva-pro","adobe-cc","capcut-pro","kling","microsoft-365","grok","claude-pro","spotify","youtube","netflix","perplexity-pro","scispace-premium","freepik","runway-pro","elevenlabs","academic-pro","humanizeai-standard","humanizeai-pro","grammarly","quillbot","coursera","duolingo","notion","figma","linkedin-premium","zoom","manus","lovable-pro","lovable-lite","gamma-plus","gamma-account"];
  const popularityRank=new Map(popularityOrder.map((id,index)=>[id,index]));
  const statusRank={available:0,soon:1,out:2};
  const products=[...(Catalog.products||[])].filter(product=>!product.redirectTo).sort((a,b)=>{
    const rank=(statusRank[a.status]??9)-(statusRank[b.status]??9);
    return rank||((popularityRank.get(a.id)??999)-(popularityRank.get(b.id)??999));
  });
  const categories=['الكل',...(Catalog.categoryOrder||[...new Set(products.map(p=>p.category).filter(Boolean))])];
  const urlFilters=new URLSearchParams(location.search);
  const validCategories=new Set([...categories,...Object.values(Catalog.categoryGroups||{}).flat()]);
  let selected=validCategories.has(urlFilters.get('category'))?urlFilters.get('category'):'الكل';
  if(search)search.value=(urlFilters.get('q')||'').slice(0,120);
  if(availableOnly)availableOnly.checked=urlFilters.get('available')==='1';
  if(sort&&['price-asc','price-desc'].includes(urlFilters.get('sort')))sort.value=urlFilters.get('sort');

  const isEn=()=>Locale?.getState().language==='en';
  const ui=(ar,en)=>isEn()?en:ar;
  const tr=(value,kind,id)=>Locale?.catalogText(value,kind,id) ?? String(value??'');
  const esc=value=>Store.escapeHtml(value);

  function normalizeSearch(value){
    return String(value??'').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/(?<=\d)[,٬](?=\d)/g,'')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'')
      .replace(/[إأآٱ]/g,'ا')
      .replace(/ى/g,'ي')
      .replace(/ؤ/g,'و')
      .replace(/ئ/g,'ي')
      .replace(/ة/g,'ه')
      .replace(/[^a-z0-9\u0600-\u06FF]+/g,' ')
      .trim();
  }

  function initials(name){
    return String(name||'M').split(/\s+/).filter(Boolean).map(x=>x[0]).join('').slice(0,2).toUpperCase();
  }

  function logoMarkup(product){
    if(product.id==='gemini-coursera-bundle')return '<span class="bundle-brand-group"><span class="product-logo big bundle-main-logo"><img src="logos/coursera.svg" alt="Coursera Plus"></span><span class="bundle-gift-logos">'+['gemini','canva'].map(name=>'<span class="bundle-gift-logo"><img src="logos/'+name+'.svg" alt="'+(name==='gemini'?'Gemini':'Canva Pro')+'"><small>'+ui('مجانًا','FREE')+'</small></span>').join('')+'</span></span>';
    const local=product.logo?'logos/'+encodeURIComponent(product.logo)+'.svg?v=20261027-hq1':'';
    const src=product.logoUrl||local;
    const fallback=initials(product.name);
    if(!src)return '<span class="product-logo"><span class="logo-fallback visible">'+esc(fallback)+'</span></span>';
    return '<span class="product-logo">'+
      '<img src="'+esc(src)+'" data-fallback="'+esc(local)+'" alt="'+esc(product.name)+'" loading="lazy" decoding="async" width="56" height="56">'+
      '<span class="logo-fallback">'+esc(fallback)+'</span>'+
    '</span>';
  }

  function bindLogoFallbacks(container=grid){
    container.querySelectorAll('.product-logo img').forEach(img=>{
      const recoverLogo=()=>{
        const fallback=img.dataset.fallback;
        if(fallback&&!img.dataset.usedFallback&&img.src!==new URL(fallback,location.href).href){
          img.dataset.usedFallback='1';
          img.src=fallback;
          return;
        }
        img.hidden=true;
        img.nextElementSibling?.classList.add('visible');
      };
      img.addEventListener('error',recoverLogo);
      if(img.complete&&img.naturalWidth===0)recoverLogo();
    });
  }

  function savingMoney(plan){
    if(!plan||(!plan.oldPrice&&!plan.officialPrice))return '';
    const saving=Store.planAmount(plan,'oldPrice')-Store.planAmount(plan);
    return saving>0?Store.formatCurrency(saving,Store.getMarket().currency):'';
  }

  const chooser=document.createElement('details');
  chooser.className='finder';
  chooser.id='planFinder';
  const filterToggle=document.getElementById('filterToggle');
  filterToggle?.addEventListener('click',()=>{
    const expanded=filterToggle.getAttribute('aria-expanded')==='true';
    filterToggle.setAttribute('aria-expanded',String(!expanded));
  });
  chooser.dataset.noTranslate='true';
  grid.parentNode.insertBefore(chooser,document.getElementById('catalogReset'));
  const fastIds=new Set(['grok-cursor-premium','cursor-grok-x-bundle','supergrok-coursera-bundle','chatgpt-plus','chatgpt-go','chatgpt-teachers-k12','gemini-pro','google-ai-plus','hostinger','canva-pro','adobe-cc','capcut-pro','kling','microsoft-365','grok','claude-pro','spotify','youtube','freepik']);
  const estimates=id=>id==='veo-ultra-x20'?ui('ساعة إلى ٤٨ ساعة','1–48 hours'):fastIds.has(id)?ui('٥–١٠ دقائق','5–10 min'):ui('١٠–٦٠ دقيقة','10–60 min');
  let signals=[],criteria={};
  let saleOnly=urlFilters.get('sale')==='1';
  const sale=document.getElementById('saleOnly'),fresh=document.getElementById('freshOffers'),jumpFresh=document.getElementById('freshJump');
  const discoveryLabels={
    ar:['عروض اليوم','وصل حديثًا وعاد للمخزون'],en:["Today's deals",'New & back in stock'],
    es:['Ofertas de hoy','Novedades y reposiciones'],fr:['Offres du jour','Nouveautés et retours en stock'],
    ru:['Скидки сегодня','Новинки и пополнения']
  };
  function updateDiscovery(){
    const labels=discoveryLabels[document.documentElement.lang]||discoveryLabels.en;
    if(sale){
      sale.hidden=!saleOnly&&!products.some(p=>availablePlans(p).some(plan=>Store.previousPrice(plan)));
      sale.textContent=labels[0];
      sale.setAttribute('aria-pressed',String(saleOnly));
    }
    if(jumpFresh){jumpFresh.hidden=!fresh||fresh.hidden;jumpFresh.textContent=labels[1];}
  }
  if(fresh&&jumpFresh)new MutationObserver(()=>{jumpFresh.hidden=fresh.hidden;}).observe(fresh,{attributes:true,attributeFilter:['hidden']});
  sale?.addEventListener('click',()=>{
    saleOnly=!saleOnly;
    renderCards();applyFilters();
  });
  // Retain filters on reload and back navigation, without sharing personal favorites.
  let filterCurrency=Store.getMarket().currency;
  const ceiling=urlFilters.get('maxPrice');
  if(urlFilters.get('budgetCurrency')===filterCurrency&&/^\d{1,9}(?:\.\d{1,4})?$/.test(ceiling||''))criteria.max=ceiling;
  if(['full','none'].includes(urlFilters.get('warranty')))criteria.cover=urlFilters.get('warranty');
  if(['month','year'].includes(urlFilters.get('duration')))criteria.length=urlFilters.get('duration');
  if(favoritesOnly&&history.state?.storeFavorites)favoritesOnly.checked=true;
  const chips=document.createElement('div');
  chips.className='active-criteria';
  chips.dataset.noTranslate='true';
  chooser.after(chips);
  const strings={
    ar:['حتى','ضمان كامل','بدون ضمان','شهر','سنة','إزالة'],
    en:['Up to','Full warranty','No warranty','Month','Year','Remove'],
    es:['Hasta','Garantía completa','Sin garantía','Mes','Año','Quitar'],
    fr:['Jusqu’à','Garantie complète','Sans garantie','Mois','An','Retirer'],
    ru:['До','Полная гарантия','Без гарантии','Месяц','Год','Убрать']
  };
  function showCriteria(){
    const words=strings[document.documentElement.lang]||strings.en;
    const active=[
      ['max',criteria.max&&words[0]+' '+Store.formatCurrency(Number(criteria.max),filterCurrency)],
      ['cover',criteria.cover&&words[criteria.cover==='full'?1:2]],
      ['length',criteria.length&&words[criteria.length==='month'?3:4]]
    ].filter(([,label])=>label);
    chips.replaceChildren();
    for(const [key,label] of active){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label+' ×';
      button.setAttribute('aria-label',words[5]+' '+label);
      button.onclick=()=>{
        delete criteria[key];drawChooser();renderCards();applyFilters();
        (chips.querySelector('button')||chooser.querySelector('summary')).focus({preventScroll:true});
      };
      chips.append(button);
    }
  }
  // Store the product anchor on this history entry, not in another tab or session.
  grid.addEventListener('click',e=>{
    const card=e.target.closest('article[data-product-id]');
    if(!card||!e.target.closest('a,[data-direct]')||e.metaKey||e.ctrlKey||e.shiftKey)return;
    history.replaceState({...history.state,shopAnchor:card.dataset.productId},'');
  },true);
  const savedAnchor=history.state?.shopAnchor;
  let moved=false;
  for(const type of ['pointerdown','keydown','wheel','touchstart'])
    window.addEventListener(type,()=>{moved=true;},{once:true,passive:true});
  function restoreAnchor(){
    if(!savedAnchor||moved||performance.getEntriesByType('navigation')[0]?.type!=='back_forward')return;
    const card=[...grid.querySelectorAll('article:not([hidden])')].find(c=>c.dataset.productId===savedAnchor);
    if(!card)return;
    requestAnimationFrame(()=>{
      if(moved||!card.isConnected)return;
      card.scrollIntoView({block:'center',behavior:'instant'});
      card.querySelector('a.card-btn')?.focus({preventScroll:true});
    });
  }
  const filtered=()=>saleOnly||Object.values(criteria).some(Boolean);
  function suitable(plan){
    if(saleOnly&&!Store.previousPrice(plan))return false;
    const w=plan.warranty||'',d=(plan.duration||'').trim();
    if(criteria.max&&Store.planAmount(plan)>Number(criteria.max))return false;
    if(criteria.cover==='full'&&!/ضمان كامل|Full warranty/i.test(w))return false;
    if(criteria.cover==='none'&&!/بدون ضمان|بلا ضمان|لا يوجد ضمان|no warranty/i.test(w))return false;
    if(criteria.length==='month'&&!/^(?:1 |١ )?شهر(?: واحد)?$/.test(d))return false;
    if(criteria.length==='year'&&!/^(?:12 شهر|١٢ شهر|سنة|عام|سنة واحدة)$/.test(d))return false;
    return true;
  }
  function drawChooser(){
    const select=(name,label,values)=>'<label>'+label+'<select name="'+name+'">'+values.map(([id,title])=>'<option value="'+esc(id)+'">'+esc(title)+'</option>').join('')+'</select></label>';
    chooser.innerHTML='<summary>'+ui('ساعدني أختار · الميزانية والضمان والمدة','Help me choose · Budget, warranty and duration')+'</summary><form>'+
      select('need',ui('محتاج إيه؟','Category'),categories.map(c=>[c,categoryLabel(c)]))+
      '<label>'+ui('أقصى سعر','Max price')+' ('+esc(Store.getMarket().currency)+')<input name="max" type="number" min="0" step="any" inputmode="decimal" placeholder="'+ui('أي سعر','Any price')+'"></label>'+
      select('cover',ui('الضمان','Warranty'),[['',ui('الكل','Any')],['full',ui('كامل','Full')],['none',ui('بدون ضمان','None')]])+
      select('length',ui('مدة الاشتراك','Duration'),[['',ui('الكل','Any')],['month',ui('شهر','Month')],['year',ui('سنة','Year')]])+
      '<button>'+ui('اعرض المناسب','Show matches')+'</button></form>';
    const form=chooser.querySelector('form');
    form.elements.namedItem('need').value=categories.includes(selected)?selected:'الكل';
    for(const [k,v] of Object.entries(criteria))form.elements.namedItem(k).value=v;
    form.onsubmit=e=>{
      e.preventDefault();
      const {need,...rest}=Object.fromEntries(new FormData(form));
      selected=need;criteria=rest;
      search.value='';favoritesOnly.checked=false;availableOnly.checked=true;
      sort.value='price-asc';chooser.open=false;
      renderCards();drawFilters();applyFilters();
      chooser.scrollIntoView({block:'center'});
    };
  }
  function badgeFor(product,plan){
    const row=signals.find(x=>x.id===product.id&&x.idx===product.plans.indexOf(plan));
    return (row?.top?'<b class="winner">'+ui('الأكثر مبيعًا','Best seller')+'</b>':'')+(row?.votes?'<b>★ '+row.rating+'/5 ('+row.votes+')</b>':'');
  }
  function essentials(p,plan){
    if(!plan){
      const alt=products.find(x=>x.id!==p.id&&x.category===p.category&&availablePlans(x).length);
      return alt?'<a class="alternative" href="/products/'+encodeURIComponent(alt.id)+'.html">'+ui('بديل متاح · ','Alternative · ')+esc(alt.name)+'</a>':'';
    }
    const term=(v,k)=>esc(v?(Locale?.catalogText(v,k,p.id,true)??v):ui('يُؤكد قبل الدفع','Confirm before payment'));
    return '<div class="essentials">'+badgeFor(p,plan)+'<span>'+term(plan.accountType||plan.account,plan.accountType?'accountType':'account')+'</span><span>'+ui('الضمان · ','Warranty · ')+term(plan.warranty,'warranty')+'</span><small>'+ui('بعد تأكيد الدفع ≈ ','After payment ≈ ')+estimates(p.id)+'</small></div>';
  }
  grid.addEventListener('click',e=>{
    const btn=e.target.closest('[data-direct]');
    if(!btn)return;
    const product=Catalog.getProduct(btn.dataset.direct),plan=availablePlans(product)[0],index=product.plans.indexOf(plan);
    if(!plan||availablePlans(product).length!==1)return;
    try{
      if(!window.MasterCart.read().some(item=>item.product_id===product.id&&item.plan_index===index)){
        window.MasterCart.add(product.id,index);window.MasterFunnel?.mark('plan_choice');
      }
      location.href='/master/cart.html';
    }catch{location.href='/products/'+encodeURIComponent(product.id)+'.html?plan='+index;}
  });
  async function loadSignals(){
    const cloud=window.MasterCloud;
    if(!cloud?.ready)return;
    const {data}=await cloud.client.rpc('ms_shop_signals');
    signals=data||[];topChoice.disabled=!signals.some(x=>x.top);
    if(sort.value==='top-sales'){
      if(topChoice.disabled)sort.value='featured';
      renderCards();applyFilters();return;
    }
    for(const card of grid.querySelectorAll('[data-product-id]')){
      const p=Catalog.getProduct(card.dataset.productId);
      card.querySelector('.essentials')?.insertAdjacentHTML('afterbegin',badgeFor(p,cheapestPlan(p)));
    }
  }
  const reviews=document.createElement('details');
  reviews.className='finder';
  document.getElementById('customer-stories')?.before(reviews);
  function reviewPanel(){
    reviews.innerHTML='<summary>'+ui('قيّم طلبك المكتمل','Rate your completed order')+'</summary><div role="status"></div>';
    reviews.ontoggle=async()=>{
      if(!reviews.open)return;
      const box=reviews.querySelector('div'),cloud=window.MasterCloud;
      box.textContent=ui('بنراجع طلباتك…','Checking your orders…');
      try{
        const user=await cloud.user();
        const receipts=cloud.guestReceipts();
        const orders=user?await cloud.unwrap(cloud.client.from('master_store_orders').select('id,product,plan,status').eq('user_id',user.id).eq('status','completed')):[];
        if(receipts.length)orders.push(...await cloud.guestOrders());
        box.textContent=ui('افتح من نفس جهاز الطلب أو سجّل دخولك بعد اكتمال الطلب.','Use your original browser or sign in after completion.');
        for(const o of orders.filter(x=>x.status==='completed')){
          if(!box.childElementCount)box.replaceChildren();
          const receipt=receipts.find(r=>r.cartId===o.cart_id||r.orderIds?.includes(o.id));
          const form=document.createElement('form');
          form.innerHTML='<label>'+esc(o.product)+' · '+esc(o.plan)+'<select required><option value="">'+ui('اختار تقييمك','Choose rating')+'</option>'+[5,4,3,2,1].map(n=>'<option value="'+n+'">'+n+' / 5 ★</option>').join('')+'</select></label><button>'+ui('حفظ التقييم','Save rating')+'</button><span></span>';
          form.onsubmit=async e=>{
            e.preventDefault();
            const btn=form.querySelector('button');btn.disabled=true;
            try{
              await cloud.unwrap(cloud.client.rpc('ms_buyer_score',{oid:o.id,score:Number(form.querySelector('select').value),cid:receipt?.cartId||null,receipt:receipt?.token||null}));
              form.textContent=ui('شكرًا، تم حفظ تقييمك.','Thanks, rating saved.');
              const {data}=await cloud.client.rpc('ms_shop_signals');
              if(data){signals=data;renderCards();applyFilters();}
            }catch{btn.disabled=false;form.querySelector('span').textContent=ui('تعذّر الحفظ، حاول تاني','Retry saving');}
          };
          box.append(form);
        }
      }catch{box.textContent=ui('تعذر تحميل الطلبات. جرّب تاني.','Could not load orders. Retry.');}
    };
  }

  function cheapestPlan(product,match=true){
    const plans=product.plans||[];
    return plans.filter(plan=>(!match||suitable(plan))&&!plan.hidden&&plan.available!==false).reduce((best,plan)=>{
      if(!best)return plan;
      return Store.planAmount(plan)<Store.planAmount(best)?plan:best;
    },null);
  }

  function statusClass(status){
    return status==='available'?'ok':status==='soon'?'soon':'out';
  }

  const searchAliases={'autodesk-apps':'اوتوديسك أوتوديسك ثري دي ماكس 3ds max Autodesk AutoCAD Revit Maya',"kaspersky-premium":"كاسبرسكاي كاسبر سكاي Kaspersky","avast-premium":"افاست أفاست Avast","mcafee-total-protection":"مكافي ماكافي McAfee","norton-360-premium":"نورتون Norton",'grok-cursor-premium':'جروك كيرسور كورسر كرسر Grok Cursor Premium حساب جاهز ضمان كامل','cursor-grok-x-bundle':'كيرسور كورسور كيرسر كرسر كورسر Cursor Grok X Premium اكس بريموم جروك باقة موحدة','visio-professional':'فيزيو فيزيو برو فيزيو بروفشنال فيسيو مايكروسوفت فيزيو Microsoft Visio Professional LTSC','xtream-iptv':'اكستريم إكستريم اكستريم اكستريم اي بي تي في قنوات رياضة Xtream IPTV Xtream Codes','picsart':'بيسكارت برو بيكسارت برو بيكس آرت بكسارت Picsart Pro','chatgpt-go':'شات جو شاتجو شات جي بي تي جو تشات جي بي تي جو شات جي بي تي غو ChatGPT Go','humanizeai-pro':'هيومنايز هيومانايز هيومانيز هيومنايز برو Humanize AI pro Standard Lite','capcut-pro':'كاب كات كابكت كابكات كبكات','gemini-pro':'جيمناي جيميني جيميناي جيمني جوجل برو','google-ai-plus':'جوجل بلس جوجل اي بلس جوجول بلس جيمناي بلس Google AI Plus','chatgpt-plus':'شات جي بي تي شاتجبت تشات','elevenlabs':'ايلفن اليفن إليفن ايليفن','higgsfield-pro':'هيجزفيلد هيجسفيلد','leonardo-ai':'ليوناردو ليناردو ليرنادو ليرنادوا','grok':'جروك غروك سوبرجروك','coursera':'كورسيرا كورسيرا بلس','supergrok-coursera-bundle':'سوبر جروك كورسيرا كورسيرا بلس','windows-pro':'ويندوز وندوز ويندز','duolingo':'دولينجو دولينغو','quillbot':'كولبوت كويلبوت كويل بوت','claude-pro':'كلود كلاود','freepik':'فريبيك فري بيك','envato':'انفاتو إنفاتو','discord':'ديسكورد ديسكورات نيترو','canva-pro':'كانفا كنفا','grammarly':'جراملي جرامرلي','lovable-pro':'لوفابل لوفبل','hostinger':'هوستنجر هوستينجر هوستنغر Hostinger Unlimited استضافة هوستنج','perplexity-pro':'بيربليكسيتي بيربلكسيتي'};
  function searchText(product){
    return normalizeSearch([
      product.name,product.id,
      product.id.startsWith('chatgpt-')?'شات':'',
      /plus/i.test(product.name)?'بلس':'',
      searchAliases[product.id]||'',
      product.id==='kling'?'كلينج كيلنج Kling':'' ,
      tr(product.category,'category',product.id),
      ...(product.categories||[]),
      tr(product.description,'description',product.id),
      tr(Catalog.statusLabel(product.status),'status',product.id),
      ...(product.plans||[]).flatMap(plan=>[
        tr(plan.name||'','planName',product.id),
        tr(plan.duration||'','duration',product.id),
        tr(plan.account||'','account',product.id),plan.credits||'',...(plan.features||[])
      ])
    ].join(' '));
  }

  const compare=document.getElementById('msCompare');
  const gallery=document.getElementById('msCategories');
  const availablePlans=p=>p.status==='available'?(p.plans||[]).filter(x=>!x.hidden&&x.available!==false):[];
  const groups=[
    ['الكل','الكل','All',''],
    ['محادثة ومساعد ذكي','ذكاء اصطناعي','AI chat','chatgpt'],
    ['الصور والتصميم','التصميم','Design','canva'],
    ['الفيديو','الفيديو','Video','capcut'],
    ['البرمجة والمواقع','البرمجة','Coding','cursor'],
    ['التعليم','التعليم','Learning','coursera'],
    ['العمل والإنتاجية','المكتب','Office','microsoft'],
    ['الترفيه','الترفيه','Entertainment','spotify'],
    ['الصوت','الصوت','Audio','elevenlabs'],
    ['الكتابة والبحث','الكتابة','Writing','gemini'],
    ['الحماية والاتصالات','الحماية','Security','kaspersky']
  ];
  function tone(product){
    const tags=product.categories||[product.category];
    return Math.max(0,groups.findIndex(([key])=>key!=='الكل'&&(tags.includes(key)||Catalog.categoryGroups?.[key]?.some(tag=>tags.includes(tag)))));
  }
  function drawGallery(parent){
    if(!gallery||!picker)return;
    const group=groups.some(([key])=>key===selected)?selected:parent;
    const offset=gallery.scrollLeft;
    gallery.innerHTML=groups.map(([key,ar,en,logo],i)=>{
      if(!validCategories.has(key))return '';
      const image=logo?'<img alt="" src="/master/logos/'+logo+'.svg">':'<span class="ms-squares" aria-hidden="true"></span>';
      return '<button type="button" data-tone="'+i+'" data-group="'+esc(key)+'" aria-pressed="'+(key===group)+'"><i>'+image+'</i>'+ui(ar,en)+'</button>';
    }).join('');
    gallery.scrollLeft=offset;
    if(gallery.children.length===categories.length+1)picker.hidden=true;
  }
  function dockHelp(){
    const nav=document.querySelector('.mobile-shortcuts');
    const launcher=document.querySelector('.store-assistant-launcher');
    if(!gallery||!nav||!launcher)return;
    const help=document.createElement('button');
    help.type='button';
    help.className='ms-help';
    help.setAttribute('aria-haspopup','dialog');
    help.append(launcher.querySelector('img').cloneNode());
    const label=document.createElement('span');
    help.append(label);
    const update=()=>label.textContent=ui('المساعد','Help');
    update();
    document.addEventListener('masterstore:localechange',update);
    help.addEventListener('click',()=>{
      launcher.click();
      document.querySelector('.store-assistant-dialog')?.addEventListener('close',()=>help.focus({preventScroll:true}),{once:true});
    });
    nav.append(help);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',dockHelp,{once:true});
  else if(document.querySelector('.mobile-shortcuts'))dockHelp();
  else window.addEventListener('load',dockHelp,{once:true});
  gallery?.addEventListener('click',event=>{
    const button=event.target.closest('[data-group]');
    if(!button)return;
    selected=button.dataset.group;
    if(favoritesOnly)favoritesOnly.checked=false;
    search.value='';
    document.dispatchEvent(new Event('masterstore:searchreset'));
    drawFilters();
    applyFilters();
    const selectedButton=gallery.querySelector('[aria-pressed="true"]');
    selectedButton?.focus({preventScroll:true});
    selectedButton?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(matchMedia('(max-width:760px)').matches)gallery.scrollIntoView({block:'start'});
  });
  compare?.addEventListener('click',event=>{
    if(event.target!==compare)return;
    const r=compare.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)compare.close();
  });
  grid.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-compare]');
    if(!trigger||!compare)return;
    const p=Catalog.getProduct(trigger.dataset.compare);
    if(!p)return;
    const plans=availablePlans(p).filter(suitable).sort((a,b)=>Store.planAmount(a)-Store.planAmount(b));
    if(!plans.length)return;
    document.getElementById('msCompareTitle').textContent=p.name;
    const fallback=ui('يُؤكد قبل الدفع','Confirm before payment');
    const term=(value,kind)=>Locale?.catalogText(value,kind,p.id,true)??value;
    document.getElementById('msPlans').innerHTML=plans.map(plan=>{
      const fact=(label,value,kind)=>'<div><dt>'+label+'</dt><dd>'+esc(value?term(value,kind):fallback)+'</dd></div>';
      return '<article>'+badgeFor(p,plan)+'<h3 dir="auto">'+esc(term(plan.name||p.name,'planName'))+'</h3><strong>'+esc(Store.planMoney(plan))+'</strong><dl>'+
        fact(ui('المدة','Duration'),plan.duration,'duration')+
        fact(ui('الحساب','Account'),plan.accountType||plan.account,plan.accountType?'accountType':'account')+
        fact(ui('الضمان','Warranty'),plan.warranty,'warranty')+
        '</dl><a href="products/'+encodeURIComponent(p.id)+'.html?plan='+p.plans.indexOf(plan)+'">'+ui('راجع الباقة واطلب','Review this plan')+'</a></article>';
    }).join('');
    compare.showModal();
    compare.scrollTop=0;
  });

  function cardMarkup(product){
    const featured=sort.value==='top-sales'&&signals.find(x=>x.top&&x.id===product.id);
    const best=featured&&product.plans[featured.idx];
    const plan=best&&availablePlans(product).includes(best)&&suitable(best)?best:cheapestPlan(product);
    const active=product.status==='available'&&!!plan;
    const availability=product.status==='available'&&!availablePlans(product).length?'out':product.status;
    const status=tr(Catalog.statusLabel(availability),'status',product.id);
    const price=active&&plan?Store.planMoney(plan):'—';
    const options=availablePlans(product);
    const matchingCount=options.filter(suitable).length;
    const preview=active&&matchingCount>1?'<button type="button" class="ms-preview" aria-haspopup="dialog" data-compare="'+esc(product.id)+'">'+ui('قارن الباقات','Compare plans')+' ('+matchingCount+')</button>':'';
    const action=active
      ? '<a class="card-btn soft-btn" aria-label="'+esc(product.name+' — '+ui('تفاصيل وطلب','Details & order'))+'" href="products/'+encodeURIComponent(product.id)+'.html?plan='+product.plans.indexOf(plan)+'">'+ui('تفاصيل وطلب','Details & order')+' <span aria-hidden="true">'+(isEn()?'→':'←')+'</span></a>'
      : '<button class="card-btn disabled" type="button" disabled>'+esc(status)+'</button>';
    return '<article class="product-card light-card simple-service-card" data-tone="'+tone(product)+'" aria-label="'+esc(product.name)+'" data-product-id="'+esc(product.id)+'" data-category="'+esc(product.category)+'" data-search="'+esc(searchText(product))+'">'+
      (Shopping?.button(product)||'')+
      (product.id==='elevenlabs'&&product.plans?.[2]?.offerEndsAt&&product.plans?.[2]?.available!==false?'<p class="plan-saving">'+ui('⏰ عرض مؤقت · الحجز خلال 24 ساعة · الاشتراك شهر كامل','⏰ Limited-time offer · Book within 24 hours · 1-month subscription')+'</p>':'')+
      '<div class="card-top"><div class="ms-visual">'+logoMarkup(product)+'<span class="ms-status '+statusClass(availability)+'">'+esc(active?ui('متاح','Available')+(Number.isInteger(plan.supplierUnits)?' · '+plan.supplierUnits:''):status)+'</span></div><h3 class="service-name" dir="auto">'+esc(product.name)+'</h3></div>'+
      (product.id==='gemini-coursera-bundle'?'<p class="bundle-card-summary">كورسيرا سنة + جيمناي ٣ شهور + كانفا ٣ سنين</p>':'')+(product.id==='supergrok-coursera-bundle'?'<p class="bundle-card-summary">'+ui('شهر لكل اشتراك · حسابات جاهزة · ضمان كامل','One month each · Ready accounts · Full warranty')+'</p>':'')+'<div class="light-meta">'+(active&&plan?'<div class="service-price-stack"><small>'+ui('يبدأ من','From')+'</small>'+Store.priceMarkup(plan)+'<span class="service-price-duration">'+esc(tr(plan.duration||plan.name||'','duration',product.id))+'</span></div>':'<strong>'+esc(price)+'</strong>')+'</div>'+
      (product.id==='picsart'&&product.plans?.[4]?.available!==false&&Store.officialDiscount(product.plans[4])?.percent>0?'<p class="plan-saving picsart-saving">'+ui('توفير '+Store.officialDiscount(product.plans[4]).percent+'% على باقة السنة','Save '+Store.officialDiscount(product.plans[4]).percent+'% on the annual plan')+'</p>':'')+
      (active&&product.id==='linkedin-premium'&&product.plans.indexOf(plan)===0?'<p class="eligibility">'+ui('يتطلب فيزا صالحة وحسابًا عمره شهر على الأقل لم يسبق له الاشتراك في Premium.','Requires a valid Visa and an account at least one month old with no prior Premium subscription.')+'</p>':'')+
      essentials(product,active?plan:null)+
      '<div class="card-bottom light-bottom">'+preview+action+(active&&options.length===1?'<button class="direct" type="button" data-direct="'+esc(product.id)+'">'+ui('كمّل للسلة','Go to cart')+'</button>':'')+'</div>'+
    '</article>';
  }

  let lastSortMode=null;
  function renderCards(){
    updateDiscovery();
    lastSortMode=null;
    grid.setAttribute('aria-busy','true');
    grid.innerHTML=products.map(cardMarkup).join('');
    bindLogoFallbacks();
    grid.setAttribute('aria-busy','false');
    if(loading)loading.hidden=true;
  }

  const matchesCategory=(product,category)=>{const tags=product?.categories||[product?.category];return category==='الكل'||tags.includes(category)||(Catalog.categoryGroups?.[category]||[]).some(sub=>tags.includes(sub));};
  function categoryLabel(category){
    return category==='الكل'?ui('الكل','All'):tr(category,'category','');
  }

  const picker=document.getElementById('shopCategory');
  picker?.addEventListener('change',()=>{
    selected=picker.value;
    drawFilters();
    applyFilters();
  });
  function drawFilters(){
    const parent=Object.keys(Catalog.categoryGroups||{}).find(group=>group===selected||Catalog.categoryGroups[group].includes(selected));
    const button=(category,active)=>'<button class="filter '+(active?'active':'')+'" type="button" data-cat="'+esc(category)+'" aria-pressed="'+active+'">'+esc(categoryLabel(category))+' <span class="filter-count">'+products.filter(p=>matchesCategory(p,category)).length+'</span></button>';
    filters.innerHTML='<div class="category-main" aria-label="'+ui('الأقسام الرئيسية','Main categories')+'">'+categories.map(category=>button(category,category===(parent||selected))).join('')+'</div>'+(parent?'<div class="category-sub" aria-label="'+ui('التصنيف الدقيق','Specific category')+'"><span class="category-sub-label">'+ui('اختار الاستخدام:','Choose a use:')+'</span>'+button(parent,selected===parent).replace(esc(categoryLabel(parent))+' <span',ui('كل القسم','All in category')+' <span')+Catalog.categoryGroups[parent].map(sub=>button(sub,selected===sub)).join('')+'</div>':'');

    if(picker){
      picker.hidden=false;
      picker.setAttribute('aria-label',ui('القسم','Category'));
      const choices=categories.slice();
      const chat='محادثة ومساعد ذكي';
      if(validCategories.has(chat)&&!choices.includes(chat))choices.splice(1,0,chat);
      picker.replaceChildren(...choices.map(cat=>new Option(cat==='الكل'?ui('كل الأقسام','All categories'):categoryLabel(cat),cat)));
      picker.value=choices.includes(selected)?selected:parent;
    }
    if(parent){
      const sub=document.createElement('select');
      sub.className='ms-subselect';
      sub.setAttribute('aria-label',ui('التصنيف الفرعي','Subcategory'));
      for(const cat of [parent,...Catalog.categoryGroups[parent]]){
        sub.add(new Option(cat===parent?ui('كل القسم','All in category'):categoryLabel(cat),cat));
      }
      sub.value=selected;
      sub.addEventListener('change',()=>{
        selected=sub.value;
        drawFilters();
        applyFilters();
        filters.querySelector('.ms-subselect')?.focus({preventScroll:true});
      });
      filters.append(sub);
    }
    drawGallery(parent);
    filters.querySelectorAll('.filter').forEach(button=>{
      button.addEventListener('click',()=>{
        selected=button.dataset.cat||'الكل';
        drawFilters();
        applyFilters();
      });
    });
  }

  const jump=document.getElementById('shopMore');
  jump.className='return-filter';
  grid.after(jump);
  jump.onclick=()=>{chooser.open=true;chooser.querySelector('summary').focus();chooser.scrollIntoView({block:'center'});};
  const toggleJump=()=>{jump.hidden=grid.getBoundingClientRect().top>-600;};
  window.addEventListener('scroll',toggleJump,{passive:true});
  const topChoice=document.createElement('option');
  topChoice.value='top-sales';topChoice.disabled=!signals.some(x=>x.top);sort.append(topChoice);
  if(urlFilters.get('sort')==='top-sales')sort.value='top-sales';
  function applyFilters(){
    const need=chooser.querySelector('[name=need]');if(need)need.value=categories.includes(selected)?selected:'الكل';
    const q=normalizeSearch(search?.value||'');
    const words=window.MasterStoreSearch?.terms(q)??q.split(/\s+/);
    let visible=0;
    const sortMode=sort?.value||'featured';
    topChoice.textContent=ui('الأكثر مبيعًا أولًا','Best sellers first');
    jump.textContent=ui('↑ رجوع للفلاتر','↑ Back to filters');
    if(sortMode!==lastSortMode){
      const rank=new Map(products.map((p,i)=>[p.id,i]));
      const amount=card=>{const p=cheapestPlan(Catalog.getProduct(card.dataset.productId));return p?Store.planAmount(p):null;};
      const cards=[...grid.querySelectorAll('.product-card')];
      cards.sort((a,b)=>{
        if(sortMode==='top-sales'){
          const top=card=>signals.some(x=>x.top&&x.id===card.dataset.productId&&availablePlans(Catalog.getProduct(x.id)).includes(Catalog.getProduct(x.id).plans[x.idx])&&suitable(Catalog.getProduct(x.id).plans[x.idx]));
          return Number(top(b))-Number(top(a))||rank.get(a.dataset.productId)-rank.get(b.dataset.productId);
        }
        if(sortMode==='featured')return rank.get(a.dataset.productId)-rank.get(b.dataset.productId);
        const av=amount(a),bv=amount(b);
        if(av===null)return bv===null?0:1;
        if(bv===null)return -1;
        return (sortMode==='price-desc'?bv-av:av-bv)||rank.get(a.dataset.productId)-rank.get(b.dataset.productId);
      });
      const ordered=document.createDocumentFragment();
      cards.forEach(card=>ordered.appendChild(card));
      grid.appendChild(ordered);
      lastSortMode=sortMode;
    }
    if(sort){const current=sort.value;sort.setAttribute('aria-label',ui('ترتيب الخدمات','Sort services'));sort.options[0].textContent=ui('ترتيب المتجر','Store order');sort.options[1].textContent=ui('السعر: الأقل أولًا','Price: low to high');sort.options[2].textContent=ui('السعر: الأعلى أولًا','Price: high to low');sort.value=current;}

    grid.querySelectorAll('.product-card').forEach(card=>{
      const categoryMatch=matchesCategory(Catalog.getProduct(card.dataset.productId),selected);
      const product=Catalog.getProduct(card.dataset.productId);
      const matches=(!filtered()||availablePlans(product).some(suitable))&&(!favoritesOnly?.checked||Shopping?.read('favorites').includes(product.id))&&categoryMatch&&(!availableOnly?.checked||availablePlans(product).length>0)&&(!q||words.every(word=>card.dataset.search.includes(word)));
      if(matches)visible++;
      card.hidden=!matches;
      card.toggleAttribute('data-matched',!!matches);
    });

    const url=new URL(location.href);
    const state={sale:saleOnly?'1':'',maxPrice:criteria.max||'',budgetCurrency:criteria.max?filterCurrency:'',warranty:criteria.cover||'',duration:criteria.length||'',q:search?.value.trim()||'',category:selected==='الكل'?'':selected,available:availableOnly?.checked?'1':'',sort:sort?.value==='featured'?'':sort?.value||''};
    for(const [key,value] of Object.entries(state)){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
    const storeFavorites=!!favoritesOnly?.checked;
    if(url.href!==location.href||!!history.state?.storeFavorites!==storeFavorites)
      history.replaceState({...history.state,storeFavorites},'',url);
    showCriteria();
    toggleJump();
    const count=document.getElementById('catalogResultCount');
    const title=document.getElementById('msCollection');
    if(title)title.textContent=q?ui('نتائج البحث','Search results'):favoritesOnly?.checked?ui('المفضلة','Favorites'):selected==='الكل'?ui('كل الاشتراكات','All subscriptions'):categoryLabel(selected);
    if(count)count.textContent=document.documentElement.lang==='ru'
      ?visible+' '+({one:'сервис',few:'сервиса',many:'сервисов'}[new Intl.PluralRules('ru').select(visible)]||'сервисов')
      :ui(visible+' خدمة',visible+(visible===1?' service':' services'));
    const reset=document.getElementById('catalogReset');
    if(reset){reset.hidden=!(filtered()||q||selected!=='الكل'||availableOnly?.checked||favoritesOnly?.checked||(sort&&sort.value!=='featured'));reset.textContent=ui('مسح الفلاتر ×','Clear filters ×');}
    const availableLabel=document.getElementById('availableOnlyLabel');
    if(availableLabel)availableLabel.textContent=ui('المتاح فقط','Available only');
    const favoritesLabel=document.getElementById('favoritesOnlyLabel');
    if(favoritesLabel)favoritesLabel.textContent=ui('المفضلة','Favorites')+' ('+(Shopping?.read('favorites').filter(id=>Catalog.getProduct(id)&&!Catalog.getProduct(id).redirectTo).length||0)+')';
    if(empty){
      empty.hidden=visible>0;
      empty.innerHTML='<p>'+(favoritesOnly?.checked?ui('مفيش خدمات مطابقة في المفضلة. احفظ الخدمات بعلامة القلب أو اعرض كل الخدمات.','No matching favorites. Save services with the heart button or browse all services.'):ui('مفيش نتيجة مطابقة. جرّب اسم تاني أو اعرض كل الخدمات.','No matching results. Try another name or browse all services.'))+'</p><button type="button" class="filter" data-reset-search>'+ui('عرض كل الخدمات','Show all services')+'</button><a class="empty-request" href="#request-subscription">'+ui('اطلب اشتراك مش موجود ←','Request a missing subscription →')+'</a>';
    }
  }

  function updateCatalogCount(){
    const count=document.querySelector('[data-catalog-count]');
    if(count)count.textContent='+'+products.length;
  }

  function renderBestOffers(){
    const target=document.getElementById('bestOffersGrid');
    if(!target)return;
    const picks=[['cursor-grok-x-bundle',0],['supergrok-coursera-bundle',0],['elevenlabs',2],['cursor-pro',1],['coursera',0],['gemini-pro',2],['capcut-pro',1],['grok',0]];
    target.innerHTML=picks.map(([id,index])=>{
      const product=Catalog.getProduct(id),plan=product?.plans?.[index];
      if(!plan||plan.hidden||plan.available===false||product.status!=='available')return '';
      return '<article class="best-offer '+(id==='gemini-coursera-bundle'?'bundle-featured':'')+'">'+logoMarkup(product)+'<div><h3>'+esc(product.name)+'</h3>'+(id==='elevenlabs'&&plan.offerEndsAt?'<p class="plan-saving">'+ui('⏰ عرض مؤقت · مهلة الحجز 24 ساعة · الاشتراك شهر كامل','⏰ Limited-time offer · Book within 24 hours · 1-month subscription')+'</p>':'')+(id==='gemini-coursera-bundle'?'<p class="bundle-card-summary">اشتراك سنة بضمان كامل + هديتين مجانًا</p>':'')+(id==='supergrok-coursera-bundle'?'<p class="bundle-card-summary">'+ui('سوبر جروك شهر + كورسيرا بلس شهر · ضمان كامل','SuperGrok + Coursera Plus · One month each · Full warranty')+'</p>':'')+'<small>'+esc(tr(plan.duration,'duration',id))+'</small></div>'+Store.priceMarkup(plan)+'<a class="card-btn soft-btn" href="products/'+encodeURIComponent(id)+'.html?plan='+index+'">'+ui('شوف الباقة','View offer')+'</a></article>';
    }).join('');
    bindLogoFallbacks(target);
  }

  function renderRecent(){
    const target=document.getElementById('recentServices');if(!target)return;
    target.setAttribute('aria-label',ui('شفتها مؤخرًا','Recently viewed'));
    const items=(Shopping?.read('recent')||[]).map(id=>Catalog.getProduct(id)).filter(p=>p&&!p.redirectTo);target.hidden=!items.length;
    target.innerHTML=items.length?'<div class="recent-services-head"><div><h3>'+ui('شفتها مؤخرًا','Recently viewed')+'</h3><p>'+ui('ارجع للخدمات اللي كنت بتقارن بينها · محفوظة على المتصفح ده','Return to services you explored · Saved in this browser')+'</p></div><button type="button" data-clear-recent>'+ui('مسح السجل','Clear history')+'</button></div><div class="recent-services-list">'+items.map(p=>'<a class="recent-service" href="products/'+encodeURIComponent(p.id)+'.html">'+(p.logo?'<img src="logos/'+encodeURIComponent(p.logo)+'.svg" alt="" loading="lazy">':'')+'<span>'+esc(p.name)+'</span></a>').join('')+'</div>':'';
  }
  document.getElementById('recentServices')?.addEventListener('click',e=>{if(e.target.closest('[data-clear-recent]'))Shopping?.clearRecent();});
  document.addEventListener('masterstore:shoppingchange',()=>{applyFilters();renderRecent();});
  function renderPlusOffer(){
    const section=document.querySelector('.home-plus-offer');
    if(!section)return;
    const plan=Catalog.getProduct('chatgpt-plus')?.plans?.[2];
    const price=Store.planMoney(plan);
    section.hidden=!price||plan.hidden||plan.available!==true;
    if(!section.hidden)section.querySelector('[data-home-plus-price]').textContent=price;
  }

  function renderAll(){
    const nextCurrency=Store.getMarket().currency;
    if(nextCurrency!==filterCurrency){delete criteria.max;filterCurrency=nextCurrency;}
    drawChooser();reviewPanel();
    if(compare?.open)compare.close();
    document.querySelectorAll('[data-collection-price]').forEach(label=>{
      const product=Catalog.getProduct(label.dataset.collectionPrice);
      if(!product)return;
      const plan=cheapestPlan(product,false);
      const available=product.status==='available'&&plan;
      const link=label.closest('a');
      const duration=link.querySelector('.collection-duration');
      label.textContent=available
        ? ui('من ','From ')+Store.planMoney(plan)
        : tr(Catalog.statusLabel(product.status),'status',product.id);
      duration.hidden=!available||!plan.duration;
      duration.textContent=duration.hidden?'':tr(plan.duration,'duration',product.id);
      const url=new URL(link.href);
      if(available)url.searchParams.set('plan',product.plans.indexOf(plan));
      else url.searchParams.delete('plan');
      link.href=url.pathname+url.search;
    });
    renderPlusOffer();
    renderRecent();
    renderBestOffers();
    renderCards();
    drawFilters();
    applyFilters();
    updateCatalogCount();
    search?.setAttribute('aria-label',ui('ابحث عن خدمة أو اشتراك','Search for a service or subscription'));
  }

  grid.addEventListener('click',event=>{
    if(event.target.closest('a,button,input,select'))return;
    const link=event.target.closest('.product-card')?.querySelector('a.card-btn');
    if(link)link.click();
  });
  document.getElementById('products')?.addEventListener('click',event=>{
    if(!event.target.closest('[data-reset-search]'))return;
    if(search)search.value='';
    if(sort){sort.value='featured';lastSortMode=null;}
    saleOnly=false;criteria={};selected='الكل';drawChooser();renderCards();if(favoritesOnly)favoritesOnly.checked=false;if(availableOnly)availableOnly.checked=false;drawFilters();applyFilters();document.dispatchEvent(new Event('masterstore:searchreset'));search?.focus();
  });
  document.addEventListener('masterstore:searchready',applyFilters);
  search?.addEventListener('input',()=>{

    applyFilters();
  });
  availableOnly?.addEventListener('change',applyFilters);
  sort?.addEventListener('change',()=>{renderCards();applyFilters();});
  favoritesOnly?.addEventListener('change',applyFilters);
  document.addEventListener('masterstore:localechange',renderAll);

  renderAll();
  const readySignals=loadSignals().catch(()=>{});
  if(sort.value==='top-sales')readySignals.then(restoreAnchor);
  else restoreAnchor();
})();

(function cursorOfferTimer(){
 const end=Date.parse('2026-10-13T11:32:00Z');
 const mount=()=>{
  const page=new URLSearchParams(location.search).get('id')==='cursor-pro';
  const root=page?document.querySelector('#productPage .product-hero'):document.querySelector('[data-product-id="cursor-pro"]');
  if(!root||root.querySelector('[data-cursor-offer]'))return;
  const box=document.createElement('div');box.dataset.cursorOffer='';box.setAttribute('role','timer');box.setAttribute('aria-live','off');box.style.cssText='color:#c62828;font-size:11px;line-height:1.8;margin:10px 0;text-align:center';
  const update=()=>{const en=document.documentElement.lang==='en';let s=Math.max(0,Math.floor((end-Date.now())/1000));const h=Math.floor(s/3600);s%=3600;const m=Math.floor(s/60);s%=60;box.textContent=end>Date.now()?(en?'Monthly offer EGP 300 · '+h+' hours : '+m+' minutes : '+s+' seconds left':'عرض الشهر 300ج · متبقي '+h+' ساعة : '+m+' دقيقة : '+s+' ثانية'):(en?'The EGP 300 monthly offer has ended':'انتهى عرض الشهر بـ300ج');};
  root.append(box);update();if(end>Date.now()){const timer=setInterval(()=>{update();if(Date.now()>=end||!box.isConnected)clearInterval(timer);},1000);}
 };
 mount();const root=document.getElementById('productPage')||document.getElementById('grid');if(root)new MutationObserver(mount).observe(root,{childList:true});
})();
