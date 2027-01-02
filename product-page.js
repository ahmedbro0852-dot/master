(async function(){
  'use strict';
  await window.MasterCatalogReady;
  const Catalog=window.MasterCatalog;
  const MasterStore=window.MasterStore;
  if(!Catalog||!MasterStore)return;
  const getProduct=Catalog.getProduct;
  const statusLabel=Catalog.statusLabel;
  const root=document.getElementById('productPage');
  const toast=document.getElementById('toast');
  const params=new URLSearchParams(location.search);
  if(!params.has('id')&&document.body.dataset.productId)params.set('id',document.body.dataset.productId);
  if(params.get('id')==='manus-pro'){location.replace('product.html?id=manus&plan=2');return;}
  const redirectProduct=getProduct(params.get('id'));
  const redirect=redirectProduct?.redirectByPlan?.[params.get('plan')||'0']||redirectProduct?.redirectTo;
  if(redirect){params.set('id',redirect.id);params.set('plan',String(redirect.plan));location.replace('product.html?'+params.toString());return;}
  const p=getProduct(params.get('id'));
  const Locale=window.MasterLocale;
  const isEn=()=>Locale?.getState().language==='en';
  const ui=(ar,en)=>isEn()?en:ar;
  const tr=(value,kind)=>Locale?.catalogText(value,kind,p?.id,['planName','accountType','account','duration','activation','warranty','note'].includes(kind)) ?? String(value??'');

  function showToast(text){
    toast.textContent=text;
    toast.classList.add('show');
    setTimeout(()=>toast.classList.remove('show'),1800);
  }

  function icon(product){
    if(product.id==='gemini-coursera-bundle')return '<span class="bundle-brand-group"><span class="product-logo big bundle-main-logo"><img src="logos/coursera.svg" alt="Coursera Plus"></span><span class="bundle-gift-logos">'+['gemini','canva'].map(name=>'<span class="bundle-gift-logo"><img src="logos/'+name+'.svg" alt="'+(name==='gemini'?'Gemini':'Canva Pro')+'"><small>'+ui('مجانًا','FREE')+'</small></span>').join('')+'</span></span>';
    const fallback=(product.name||'M').split(/\s+/).map(x=>x[0]).join('').slice(0,2);
    const local=product.logo?'logos/'+encodeURIComponent(product.logo)+'.svg?v=20261027-hq1':'';
    const src=product.logoUrl||local;
    const fallbackAttr=local?' data-fallback="'+MasterStore.escapeHtml(local)+'"':'';
    return '<span class="product-logo big">'+(src?'<img src="'+MasterStore.escapeHtml(src)+'"'+fallbackAttr+' alt="'+MasterStore.escapeHtml(product.name)+'" decoding="async">':'')+'<span class="logo-fallback">'+MasterStore.escapeHtml(fallback)+'</span></span>';
  }

  function bindProductLogoFallback(){
    const img=root.querySelector('.product-logo.big img');
    if(!img)return;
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
  }

  if(!p){
    root.innerHTML='<section class="not-found"><h1>'+ui('المنتج غير موجود','Product not found')+'</h1><p>'+ui('ارجع للمتجر واختار خدمة متاحة.','Return to the store and choose an available service.')+'</p><a class="primary" href="index.html#products">'+ui('العودة للمنتجات','Back to products')+'</a></section>';
    return;
  }

  function setMeta(selector,value){
    const el=document.querySelector(selector);
    if(el&&value)el.setAttribute('content',value);
  }

  function updateProductMetadata(){
    const description=window.MasterSEO?.productDescription(p,isEn())||tr(p.description||'','description')||p.name;
    document.title=isEn()?(Locale?.text(p.name)||p.name)+' plans | MASTER STORE':(window.MasterSEO?.productTitle(p)||p.name+' | MASTER STORE');
    setMeta('meta[name="description"]',description);
    setMeta('meta[property="og:title"]',document.title);
    setMeta('meta[property="og:description"]',description);
  }

  updateProductMetadata();
  window.MasterShopping?.view(p.id);

  const active=p.status==='available'&&p.plans?.some(x=>!x.hidden&&x.available!==false);
  const plans=p.plans||[];
  const requestedPlan=Number(params.get('plan'));
  const initialPlan=Number.isInteger(requestedPlan)&&requestedPlan>=0&&requestedPlan<plans.length&&plans[requestedPlan].available!==false&&!plans[requestedPlan].hidden?requestedPlan:Math.max(0,plans.findIndex(x=>x.available!==false&&!x.hidden));

  function planFactsMarkup(plan){
    const esc=MasterStore.escapeHtml;
    return '<span class="plan-quick-facts"><span>'+esc(tr(plan.duration||'يُؤكد قبل الدفع','duration'))+'</span><span>'+esc(tr(subscriptionType(plan),'accountType'))+'</span><span>'+ui('الضمان: ','Warranty: ')+esc(tr(plan.warranty||'يُؤكد قبل الدفع','warranty'))+'</span></span>'+
      '<span class="plan-selection-state">'+ui('✓ الباقة المختارة','✓ Selected plan')+'</span>'+
      (plan.available===false?'<span class="plan-unavailable-state">'+ui('غير متاحة حاليًا','Currently unavailable')+'</span>':'');
  }

  root.innerHTML=
    '<section class="product-hero '+(p.id==='gemini-coursera-bundle'?'bundle-hero':'')+'">'+
      '<a class="back-link" href="index.html#products">'+ui('← كل المنتجات','← All products')+'</a>'+
      '<div class="product-title">'+icon(p)+'<div><span class="eyebrow">'+MasterStore.escapeHtml(p.category==='AI Tools'?ui('أدوات الذكاء الاصطناعي','AI Tools'):tr(p.category,'category'))+'</span><h1 dir="auto">'+MasterStore.escapeHtml(p.name)+'</h1><p>'+MasterStore.escapeHtml(tr(p.description||'','description'))+'</p></div></div>'+
      '<span class="status '+(p.status==='available'?'ok':p.status==='soon'?'soon':'out')+'">'+tr(statusLabel(p.status),'status')+'</span>'+
    '</section>'+
    '<section class="product-layout '+(p.id==='gemini-coursera-bundle'?'bundle-layout':'')+'">'+
      '<div class="plans-block"><h2>'+ui('اختار الباقة','Choose a plan')+'</h2><p class="plan-choice-help">'+ui('قارن المدة وطريقة الحساب والضمان، ثم اختار الباقة لعرض تفاصيلها.','Compare duration, account type and warranty, then select a plan for its full details.')+'</p>'+
        (plans.length?plans.map((plan,i)=>plan.hidden?'':
          '<label class="plan-option">'+
            '<input type="radio" name="plan" value="'+i+'" '+(i===initialPlan?'checked':'')+' '+(!active||plan.available===false?'disabled':'')+'>'+
            '<span><b>'+MasterStore.escapeHtml(tr(plan.name||plan.duration,'planName'))+'</b><small>'+MasterStore.escapeHtml(tr(planTier(p,plan),'planName'))+'</small>'+planFactsMarkup(plan)+planSavingMarkup(plan)+'</span>'+
            planPriceMarkup(plan)+
          '</label>'
        ).join(''):'<div class="notice">'+ui('الخدمة غير متاحة للطلب حاليًا.','This service is currently unavailable for ordering.')+'</div>')+
      '</div>'+
      '<aside class="summary-card">'+
        '<h2>'+ui('تفاصيل الباقة','Plan details')+'</h2>'+
        '<div id="planDetails">'+
          '<div id="planNotices"></div>'+
          '<div id="summaryPlanPrice" class="summary-plan-price" hidden></div>'+
          '<div id="tierSnapshot" data-no-translate="true"></div>'+
          (active?'<button id="buyBtn" class="primary full" type="button">'+ui('شراء الآن','Buy now')+'</button>':'<button class="primary full disabled" disabled>'+ui('غير متاح حاليًا','Currently unavailable')+'</button>')+
          (active?'<button id="addOnly" data-no-translate="true" type="button"></button><p id="cartFeedback" role="status"></p>':'')+
          '<a class="ghost-btn full wholesale-plan-link" href="/#wholesale" hidden></a>'+
          '<p class="safe-note">'+ui('هتراجع السلة وطريقة الدفع قبل تأكيد الطلب.','Review your cart and payment method before confirming.')+'</p>'+
          '<div id="planTerms"></div>'+
        '</div>'+
      '</aside>'+
    '</section>'+
    '<div id="planFeatures" class="plan-content"></div>';


  // Shorten long product introductions on phones without hiding details permanently.
  const introDescription=root.querySelector('.product-title p');
  let introToggle=null;
  function updateIntroToggle(){
    if(!introDescription||!introToggle)return;
    const compact=true;
    const expanded=root.classList.contains('product-intro-expanded');
    const clipped=introDescription.scrollHeight>introDescription.clientHeight;
    introToggle.hidden=!compact||(!expanded&&!clipped);
    introToggle.setAttribute('aria-expanded',String(expanded));
    introToggle.textContent=ui(expanded?'إظهار أقل':'عرض الوصف كاملًا',expanded?'Show less':'Read full description');
  }
  if(introDescription){
    introDescription.id='product-intro-description';
    introToggle=document.createElement('button');
    introToggle.type='button';
    introToggle.className='product-intro-toggle';
    introToggle.setAttribute('aria-controls','product-intro-description');
    introDescription.insertAdjacentElement('afterend',introToggle);
    introToggle.addEventListener('click',()=>{
      root.classList.toggle('product-intro-expanded');
      updateIntroToggle();
    });
    window.addEventListener('resize',updateIntroToggle,{passive:true});
    document.fonts?.ready.then(updateIntroToggle);
    updateIntroToggle();
  }

  root.querySelector('.product-hero').insertAdjacentHTML('beforeend',window.MasterShopping?.button(p)||'');
  const selectedLink=document.createElement('button');selectedLink.type='button';selectedLink.className='selected-plan-link';root.querySelector('.summary-card > h2').insertAdjacentElement('afterend',selectedLink);
  selectedLink.addEventListener('click',()=>{const radio=root.querySelector('input[name=plan]:checked');if(radio){radio.closest('.plan-option').scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});radio.focus({preventScroll:true});}});

  const overview=document.createElement('div');
  overview.className='plan-overview';
  overview.setAttribute('data-no-translate','true');
  overview.innerHTML='<dl aria-live="polite" aria-atomic="true"></dl><button type="button"></button>';
  root.querySelector('.product-hero').append(overview);
  overview.querySelector('button').addEventListener('click',()=>selectedLink.click());
  function updateOverview(plan){
    overview.hidden=!active||!plan||plan.hidden||plan.available===false;
    if(overview.hidden)return;
    const facts=[
      [ui('سعر الباقة','Plan price'),MasterStore.planMoney(plan)||ui('السعر في السلة','Price in cart'),'M3 4h10l8 8-9 9-9-9z M8 9h.1'],
      [ui('المدة','Duration'),tr(plan.duration||'يُؤكد قبل الدفع','duration'),'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16'],
      [ui('الضمان','Warranty'),tr(plan.warranty||'يُؤكد قبل الدفع','warranty'),'M12 2l9 4v6q-1 6-9 10-8-4-9-10V6z M8 12l3 3 5-6']
    ];
    overview.querySelector('dl').innerHTML=facts.map(([label,value,path])=>
      '<div><dt><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+label+'</dt><dd dir="auto">'+MasterStore.escapeHtml(value)+'</dd></div>'
    ).join('');
    overview.querySelector('button').textContent=(plans.filter(item=>!item.hidden).length>1
      ?ui('اختار باقتك','Choose a plan'):ui('شوف تفاصيل الباقة','View plan details'))+' ↓';
  }

  const planActions=document.createElement('div');planActions.className='plan-tools';
  planActions.innerHTML='<div class="plan-tool-buttons"><button type="button" data-copy-plan></button><button type="button" data-ask-plan></button></div><p class="plan-tool-status" role="status" aria-live="polite"></p><input class="plan-share-url" type="text" readonly hidden>';
  root.querySelector('#planDetails').insertAdjacentElement('afterend',planActions);
  const copyPlan=planActions.querySelector('[data-copy-plan]'),askPlan=planActions.querySelector('[data-ask-plan]'),shareStatus=planActions.querySelector('.plan-tool-status'),shareInput=planActions.querySelector('input');
  const planUrl=()=>{const url=new URL('/products/'+encodeURIComponent(p.id)+'.html',location.origin);url.searchParams.set('plan',String(plans.indexOf(selectedPlan())));return url.href;};
  copyPlan.addEventListener('click',async()=>{const url=planUrl();try{if(!navigator.clipboard?.writeText)throw Error('clipboard');await navigator.clipboard.writeText(url);shareInput.hidden=true;shareStatus.textContent=ui('تم نسخ رابط الباقة المختارة ✓','Selected plan link copied ✓');}catch{shareInput.value=url;shareInput.hidden=false;shareInput.focus();shareInput.select();shareStatus.textContent=ui('انسخ الرابط من الخانة دي.','Copy the link from this field.');}});
  askPlan.addEventListener('click',()=>{const plan=selectedPlan();if(!plan)return;document.dispatchEvent(new CustomEvent('masterstore:ask-plan',{detail:{question:ui('اشرح لي مميزات وطريقة تفعيل وضمان باقة ','Explain the features, activation and warranty of ')+tr(plan.name||plan.duration,'planName')+ui(' من ',' from ')+p.name,trigger:askPlan}}));});

  function refreshWindowsGuide(){
    const guide=window.MasterWindowsGuide;
    if(!guide?.match(p))return;
    const block=root.querySelector('.plans-block');if(block)block.id='windows-plans';
    const previous=root.querySelector('#windows-guide-root');
    const opened=previous?[...previous.querySelectorAll('details[open]')].map(x=>x.id):[];
    const oldNav=root.querySelector('#windows-guide-nav');
    if(oldNav)oldNav.outerHTML=guide.nav(isEn());
    else root.querySelector('.product-hero').insertAdjacentHTML('afterend',guide.nav(isEn()));
    if(previous)previous.innerHTML=guide.render(isEn(),p);
    else root.insertAdjacentHTML('beforeend','<div id="windows-guide-root">'+guide.render(isEn())+'</div>');
    for(const id of opened){const detail=document.getElementById(id);if(detail)detail.open=true;}
  }
  refreshWindowsGuide();

  if(active&&plans.length){
    const bar=document.createElement('div');
    bar.className='mobile-order-bar';
    bar.innerHTML='<div><button type="button" class="mobile-plan-jump"><small></small><strong id="mobilePlanPrice"></strong></button></div><button class="primary" id="mobileBuyBtn" type="button">'+ui('شراء الآن','Buy now')+'</button>';
    root.appendChild(bar);
    bar.querySelector('.mobile-plan-jump').addEventListener('click',()=>selectedLink.click());
    document.getElementById('mobileBuyBtn').addEventListener('click',()=>document.getElementById('buyBtn')?.click());
  }

  bindProductLogoFallback();

  const planNotices=document.getElementById('planNotices');
  const summaryPlanPrice=document.getElementById('summaryPlanPrice');
  const planTerms=document.getElementById('planTerms');
  const planFeatures=document.getElementById('planFeatures');
  const radios=[...document.querySelectorAll('input[name="plan"]')];

  function previousStorePriceMarkup(plan){return MasterStore.previousPriceMarkup(plan);}
  function planPriceMarkup(plan){return plan.available===false?'<strong>'+ui('غير متاح','Unavailable')+'</strong>':MasterStore.priceMarkup(plan);}

  function planSavingMarkup(plan){
    if(MasterStore.previousPrice(plan)){
      const {saving}=MasterStore.previousPrice(plan);
      if(saving>0)return '<small class="plan-saving">'+ui('توفير ','Save ')+MasterStore.formatCurrency(saving,MasterStore.getMarket().currency)+ui(' مقارنة بسعر المتجر السابق',' vs previous store price')+'</small>';
    }
    const discount=MasterStore.officialDiscount(plan);
    if(discount&&discount.percent>0)return '<small class="plan-saving">'+ui(discount.estimated?'توفير تقديري ':'توفير ',discount.estimated?'Estimated saving ':'Save ')+'<bdi dir="ltr">'+discount.percent+'%</bdi> · <bdi dir="ltr">'+MasterStore.formatCurrency(discount.saving,MasterStore.getMarket().currency)+'</bdi></small>';
    if(!plan?.oldPrice)return '';
    const saving=MasterStore.planAmount(plan,'oldPrice')-MasterStore.planAmount(plan);
    return saving>0?'<small class="plan-saving">'+ui('توفير ','Save ')+Math.round(saving/MasterStore.planAmount(plan,'oldPrice')*100)+'% · '+MasterStore.formatCurrency(saving,MasterStore.getMarket().currency)+ui(' مقارنة بسعر المتجر السابق',' vs previous store price')+'</small>':'';
  }

  function discountDetail(plan){
    if(!plan.officialPrice&&Number(plan.oldPrice)>Number(plan.price)){
      const previous=MasterStore.planAmount(plan,'oldPrice'),current=MasterStore.planAmount(plan),saved=previous-current;
      return '<div><dt>'+ui('التوفير مقارنة بسعر المتجر السابق','Saving vs previous store price')+'</dt><dd><strong class="saving">'+Math.round(saved/previous*100)+'% · '+MasterStore.formatCurrency(saved,MasterStore.getMarket().currency)+'</strong></dd></div>';
    }
    const discount=MasterStore.officialDiscount(plan);
    const label=plan.priceComparison?.savingLabel?MasterStore.escapeHtml(ui(plan.priceComparison.savingLabel,plan.priceComparison.savingLabelEn||plan.priceComparison.savingLabel)):plan.priceComparison?.referenceLabel?ui('التوفير مقارنة بـPlus المستقل','Saving vs standalone Plus'):ui(discount?.estimated?'نسبة التوفير التقديرية':'نسبة التوفير عن الرسمي',discount?.estimated?'Estimated saving':'Saving vs official price');
    const value=discount?(discount.percent>0?'<strong class="saving">'+discount.percent+'%</strong>':ui('لا يوجد توفير بالسعر الحالي','No saving at the current price')):ui('غير متاحة — لا يوجد سعر رسمي مطابق موثق','Unavailable — no verified matching official price');
    const ref=plan.officialPrice;
    const source=ref?.source||plan.priceComparison?.source;
    const sourceLink=source&&/^https:\/\//.test(source)?'<a class="official-price-source" href="'+MasterStore.escapeHtml(source)+'" target="_blank" rel="noopener noreferrer">'+ui('مرجع السعر الرسمي','Official price reference')+'</a>':'';
    const referenceNote=plan.priceComparison?.noteEn&&isEn()?plan.priceComparison.noteEn:plan.priceComparison?.note;
    const note=(plan.hideOfficialPrice||plan.priceComparison?.showReferenceNote)&&referenceNote?'<small>'+MasterStore.escapeHtml(referenceNote)+'</small>':ref?.estimated?'<small>'+ui('تقدير محسوب من السعر الشهري وخصم الفوترة السنوية المعلن.','Calculated from the monthly rate and advertised annual discount.')+'</small>':'';
    return '<div><dt>'+label+'</dt><dd>'+value+note+sourceLink+'</dd></div>';
  }

  // First 20 services in the storefront's default order on 10 November 2026.
  const fastDeliveryIds=new Set(['grok-cursor-premium','cursor-grok-x-bundle','supergrok-coursera-bundle','chatgpt-plus','chatgpt-go','chatgpt-teachers-k12','gemini-pro','google-ai-plus','hostinger','canva-pro','adobe-cc','capcut-pro','kling','microsoft-365','grok','claude-pro','spotify','youtube','freepik']);
  const deliveryNotice=document.createElement('details');
  deliveryNotice.className='product-delivery-notice';
  deliveryNotice.setAttribute('data-no-translate','true');
  root.querySelector('.product-layout').before(deliveryNotice);

  function updateDeliveryNotice(plan){
    deliveryNotice.hidden=!active||!plan||plan.hidden||plan.available===false;
    if(deliveryNotice.hidden)return;
    const fast=fastDeliveryIds.has(p.id);
    const estimate=p.id==='veo-ultra-x20'?ui('ساعة إلى 48 ساعة','1–48 hours'):ui(fast?'٥–١٠ دقائق':'١٠ دقائق إلى ساعة',fast?'5–10 minutes':'10 minutes to 1 hour');
    const followUp=encodeURIComponent(ui('أرغب في تأكيد الدفع ووقت تجهيز طلب ','Please confirm payment and preparation time for ')+p.name+' — '+(plan.name||plan.duration||''));
    deliveryNotice.innerHTML=
      '<summary><span class="delivery-estimate-label">'+ui('وقت التسليم المتوقع بعد تأكيد الدفع','Estimated delivery after payment confirmation')+'</span><strong>'+estimate+'</strong></summary>'+
      '<div class="delivery-notice-body">'+
        '<div class="delivery-drive" aria-hidden="true"><span class="delivery-drive-halo"></span><div class="delivery-truck"><span class="delivery-trails"></span><span class="delivery-cargo"><img src="/master-store-logo.svg" alt="" width="94" height="32" loading="lazy"></span><span class="delivery-cab"><i></i></span><span class="delivery-bumper"></span><span class="delivery-wheel wheel-rear"></span><span class="delivery-wheel wheel-front"></span><span class="delivery-carton"><i></i></span></div><span class="delivery-road"></span><span class="delivery-arrived">✓</span></div>'+
        '<div class="delivery-copy">'+
          '<p>'+ui('المدة تقديرية وتعتمد على توفر الباقة وطريقة التفعيل.','Timing is estimated and depends on plan availability and activation method.')+'</p>'+
          '<a href="https://wa.me/201500950624?text='+followUp+'" target="_blank" rel="noopener noreferrer">'+ui('تابع تجهيز طلبك على واتساب','Follow up on WhatsApp')+'</a>'+
        '</div>'+
      '</div>';
  }
  function selectedPlan(){
    const r=radios.find(x=>x.checked);
    return r?plans[Number(r.value)]||null:null;
  }

  function planTier(product,plan){
    const explicit=(plan.planType||'').trim();
    if(explicit)return explicit;
    const source=((plan.name||'')+' '+(product.name||'')).trim();
    const tiers=['Pro Lite','Premium','Professional','Business','Essentials','Enterprise','Team','Scale','Hobby','Starter','Plus','Pro','Basic'];
    const found=tiers.find(t=>source.toLowerCase().includes(t.toLowerCase()));
    if(found)return found;
    if(/عائلي|family/i.test(source))return 'Family';
    if(/مشترك|shared/i.test(source))return 'Shared';
    if(/خاص|private/i.test(source))return 'Private';
    const cleaned=(plan.name||'')
      .replace(/\d+\s*(?:أيام?|يوم|شهور?|شهر|سنوات?|سنة)/g,'')
      .replace(/[—-]+/g,' ')
      .trim();
    return cleaned || 'Standard';
  }

  function subscriptionType(plan){
    const explicit=(plan.accountType||'').trim();
    if(explicit)return explicit;
    const account=(plan.account||'').trim();
    const activation=(plan.activation||'').trim();
    const source=account+' '+activation;
    if(/مشترك/i.test(source))return 'مشترك';
    if(/عائلي|مشاركة عائلية|دعوات عائلية/i.test(source))return 'عائلي';
    if(/بدون حساب|خدمة ملف|ملف واحد/i.test(source))return 'خدمة بدون حساب';
    if(/حساب العميل|الشخصي|حساب شخصي|بريد العميل|بريدك|البريد الشخصي/i.test(source))return 'على حسابك الشخصي';
    if(/حساب خاص/i.test(source))return 'حساب خاص';
    if(/حساب جاهز|بيانات دخول|إيميل وكلمة مرور|احتفظ بالبيانات|احتفظ بإعدادات/i.test(source))return 'حساب جاهز';
    if(/دعوة/i.test(source))return 'دعوة للحساب/الفريق';
    if(/حسب المتوفر|حسب العرض/i.test(source))return 'يُحدد حسب المتوفر';
    return account || 'يُحدد قبل الدفع';
  }

  function subscriptionFeatures(product,plan){
    return window.MasterProductFeatures.list(product,plan,isEn(),tr);
  }


  const openedGifts=new Map();
  let giftAudio=null;
  function playGiftChime(){
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      giftAudio=giftAudio||new Audio();
      if(giftAudio.state==='suspended')giftAudio.resume().catch(()=>{});
      const now=giftAudio.currentTime;
      [523.25,659.25,783.99,1046.5].forEach((frequency,i)=>{
        const oscillator=giftAudio.createOscillator(),volume=giftAudio.createGain(),start=now+i*.085;
        oscillator.type='sine';oscillator.frequency.value=frequency;
        volume.gain.setValueAtTime(0,start);volume.gain.linearRampToValueAtTime(.055,start+.02);volume.gain.exponentialRampToValueAtTime(.001,start+.45);
        oscillator.connect(volume);volume.connect(giftAudio.destination);oscillator.start(start);oscillator.stop(start+.48);oscillator.onended=()=>{oscillator.disconnect();volume.disconnect();};
      });
    }catch{/* The gift still opens if sound is unavailable. */}
  }
  function premiumGifts(plan){
    if(p.status!=='available'||plan.available===false||(!plan.gifts?.length&&!(Number(plan.price)>=2000)))return '';
    const state=openedGifts.get(plans.indexOf(plan))||new Set();
    const gifts=plan.gifts?.length?plan.gifts.map(gift=>({...gift,duration:ui(gift.duration,gift.durationEn||gift.duration)})):[{id:'google',logo:'gemini',name:'Google AI Pro',duration:ui('١٨ شهر','18 months')},{id:'canva',logo:'canva',name:'Canva Pro',duration:ui('٣ سنين','3 years')}];
    return '<section class="premium-gifts gift-duo" aria-label="'+ui('هدايا الباقة','Plan gifts')+'"><div class="gift-duo-heading"><div><small>'+ui('مجانًا مع اشتراكك','Included free')+'</small><h3>'+ui('هدايا خاصة مع الباقة','Gifts included with your plan')+'</h3></div></div><p class="gift-duo-intro">'+ui('افتح الصندوقين واكتشف هدايا اشتراكك.','Unwrap both boxes to discover your gifts.')+'</p><div class="gift-duo-grid">'+gifts.map((gift,i)=>{
      const open=state.has(gift.id);
      return '<div class="gift-present '+(open?'is-unwrapped':'')+'"><button type="button" class="present-trigger" data-gift="'+gift.id+'" aria-expanded="'+open+'" aria-controls="gift-'+gift.id+'" aria-label="'+ui((open?'إغلاق':'فتح')+' الهدية '+(i+1),(open?'Close':'Open')+' gift '+(i+1))+'"><span class="present-number" aria-hidden="true">'+(i+1)+'</span><span class="present-stage" aria-hidden="true"><span class="present-halo"></span><span class="present-body"></span><span class="present-lid"><span class="present-bow left"></span><span class="present-bow right"></span></span><span class="present-prize"><img src="logos/'+gift.logo+'.svg" alt="" width="44" height="44"></span><span class="present-star star-a">✦</span><span class="present-star star-b">✧</span><span class="present-star star-c">✦</span></span><span class="present-caption">'+ui('الهدية '+(i+1),'Gift '+(i+1))+'</span><span class="present-action">'+ui(open?'هديتك جاهزة':'افتح هديتك',open?'Your gift is ready':'Unwrap your gift')+'</span></button><div class="present-reveal" id="gift-'+gift.id+'" '+(open?'':'inert')+'><div class="present-reveal-inner"><strong>'+gift.name+'</strong><span>'+gift.duration+'</span><small>'+ui('مجانًا','FREE')+'</small></div></div></div>';
    }).join('')+'</div><p class="gift-duo-note">'+ui('الهديتان مشمولتان بدون تكلفة إضافية.','Both gifts included at no extra charge.')+'</p></section>';
  }

  function checkoutCurrencyNote(plan){
    if(!plan||plan.hidden||plan.available===false)return '';
    const verifiedPrice=MasterStore.checkoutPlanMoney(plan);
    if(!verifiedPrice)return ui('السلة هتأكد المبلغ بالجنيه المصري.','The cart will confirm the amount in Egyptian pounds.');
    return MasterStore.getMarket().currency==='EGP'
      ?ui('الدفع في السلة بالجنيه المصري.','Checkout is in Egyptian pounds.')
      :ui('المعروض بعملتك تقديري. سعر الباقة في السلة ','The displayed amount is an estimate. Cart price ')+verifiedPrice;
  }

  function refreshBuyingHelp(){
    const markup=window.MasterSEO?.buyingHelpMarkup(p,isEn());
    if(!markup)return;
    const existing=root.querySelector('#product-buying-help');
    if(existing)existing.outerHTML=markup;
    else root.querySelector('.product-layout').insertAdjacentHTML('afterend',markup);
  }

  const contact=document.createElement('a');
  contact.className='plan-contact';
  contact.target='_blank';
  contact.rel='noopener noreferrer';
  contact.innerHTML='<img src="/master/logos/whatsapp.svg" width="20" height="20" alt=""><span></span>';
  overview.append(contact);
  const support=document.querySelector('.support-fab');
  const generalSupport=support?.href;

  const trustStrip=document.createElement('section');
  trustStrip.id='productTrustStrip';
  trustStrip.className='product-trust-strip';
  trustStrip.setAttribute('data-no-translate','true');
  const cartFeedbackEl=root.querySelector('#cartFeedback');
  if(cartFeedbackEl)cartFeedbackEl.insertAdjacentElement('afterend',trustStrip);
  else root.querySelector('.summary-card')?.append(trustStrip);

  function updateTrustStrip(plan){
    trustStrip.hidden=!active||!plan||plan.hidden||plan.available===false;
    if(trustStrip.hidden)return;
    const fast=fastDeliveryIds.has(p.id);
    const speed=p.id==='veo-ultra-x20'
      ?ui('تجهيز خلال ١–٤٨ ساعة','Setup in 1–48 hours')
      :ui(fast?'تسليم سريع خلال ٥–١٠ دقائق':'تجهيز خلال ١٠ دقائق إلى ساعة',fast?'Fast delivery in 5–10 minutes':'Setup in 10 minutes to 1 hour');
    const warrantyText=String(plan.warranty||'');
    const noWarranty=/بدون ضمان|no warranty/i.test(warrantyText)||!warrantyText.trim();
    const warrantyPoint=noWarranty
      ?ui('شروط التفعيل والضمان موضحة بالتفصيل أدناه','Activation & warranty terms listed clearly below')
      :ui('ضمان مكتوب وموثق طوال مدة الضمان الموضحة','Written warranty included as stated on this plan');
    trustStrip.innerHTML=
      '<ul>'+
        '<li>✓ '+speed+'</li>'+
        '<li>✓ '+warrantyPoint+'</li>'+
        '<li>✓ '+ui('دفع عبر إنستاباي · محفظة كاش · Binance','Pay via InstaPay · Cash Wallet · Binance')+'</li>'+
      '</ul>'+
      '<a class="product-trust-stories" href="/#customer-stories">'+ui('شوف لقطات محادثات وتسليم عملائنا الحقيقية ←','See real customer chats & deliveries →')+'</a>';
  }

  function updateContact(plan,planName){
    if(overview.hidden){
      if(support)support.href=generalSupport;
      return;
    }
    const message=[
      ui('أهلًا ماستر ستور، أرغب في طلب الباقة:','Hi Master Store, I would like to order:'),
      planName.startsWith(p.name)?planName:p.name+' — '+planName,
      tr(plan.duration,'duration'),
      MasterStore.planMoney(plan),
      planUrl(),
      ui('ممكن بيانات الدفع (إنستاباي / محفظة كاش) ووقت التفعيل؟','Please share payment details and activation time.')
    ].filter(Boolean).join('\n');
    contact.href='https://wa.me/201500950624?text='+encodeURIComponent(message);
    contact.querySelector('span').textContent=ui('اطلب مباشرة على واتساب','Order directly on WhatsApp');
    if(support)support.href=contact.href;
  }

  function renderDetails(){
    const plan=selectedPlan();
    updateDeliveryNotice(plan);
    updateOverview(plan);
    updateTrustStrip(plan);
    shareStatus.textContent='';shareInput.hidden=true;
    planActions.hidden=!plan;copyPlan.textContent=ui('نسخ رابط الباقة','Copy plan link');askPlan.textContent=ui('اسأل المساعد عن الباقة','Ask about this plan');shareInput.setAttribute('aria-label',ui('رابط الباقة المختارة','Selected plan link'));
    const planName=plan?tr(plan.name||plan.duration,'planName'):'';
    updateContact(plan,planName);
    const viewSelectedLabel=ui('عرض الباقة المختارة: ','View selected plan: ')+planName;
    selectedLink.hidden=!plan;if(plan)selectedLink.textContent=viewSelectedLabel;
    summaryPlanPrice.hidden=!plan;
    const wholesaleLink=root.querySelector('.wholesale-plan-link');
    wholesaleLink.hidden=!active||!plan||plan.hidden||plan.available===false;
    if(!wholesaleLink.hidden){
      const request=new URLSearchParams({wholesaleProduct:p.id,wholesalePlan:String(plans.indexOf(plan))});
      wholesaleLink.href='/?'+request+'#wholesale';
      wholesaleLink.textContent=ui('اطلب كمية للتوزيع','Request a bulk quote');
    }
    if(!plan){planNotices.replaceChildren();planTerms.replaceChildren();planFeatures.innerHTML=window.MasterProductGuides?MasterProductGuides.render(p.id,isEn(),location.pathname+location.search,{product:p,catalog:MasterCatalog.products,translate:tr,featuresFor:plan=>subscriptionFeatures(p,plan)}):'';return;}
    const buy=document.getElementById('buyBtn');if(buy)buy.disabled=plan.available===false;
    const mobilePrice=document.getElementById('mobilePlanPrice');
    if(mobilePrice)mobilePrice.textContent=plan.available===false
      ?ui('غير متاح','Unavailable')
      :(MasterStore.planMoney(plan)||ui('السعر في السلة','Price in cart'));
    const mobileBuy=document.getElementById('mobileBuyBtn');
    if(mobileBuy){
      mobileBuy.textContent=ui('شراء الآن','Buy now');
      mobileBuy.disabled=plan.available===false;
    }
    const mobilePlanJump=root.querySelector('.mobile-plan-jump');
    if(mobilePlanJump){
      mobilePlanJump.setAttribute('aria-label',viewSelectedLabel);
      mobilePlanJump.title=planName;
      mobilePlanJump.firstElementChild.textContent=planName;
    }
    const snapshot=root.querySelector('#tierSnapshot');
    const field=(title,value)=>'<div><dt>'+title+'</dt><dd>'+MasterStore.escapeHtml(value)+'</dd></div>';
    snapshot.innerHTML='<dl>'+field(ui('المدة','Duration'),tr(plan.duration||'يُؤكد قبل الدفع','duration'))+
      field(ui('الحساب','Account'),tr(plan.accountType||plan.account||subscriptionType(plan),plan.accountType?'accountType':'account'))+
      field(ui('الضمان','Warranty'),tr(plan.warranty||'يُؤكد قبل الدفع','warranty'))+'</dl>';
    const currencyNote=checkoutCurrencyNote(plan);
    summaryPlanPrice.innerHTML='<span>'+ui('سعر الباقة','Plan price')+'</span><strong>'+
      (plan.available===false?ui('غير متاح','Unavailable'):MasterStore.escapeHtml(MasterStore.planMoney(plan)))+
      '</strong>'+previousStorePriceMarkup(plan)+(currencyNote?'<small class="checkout-currency-note" data-no-translate="true">'+MasterStore.escapeHtml(currencyNote)+'</small>':'');
    const notes=[...(p.notes||[]),...(plan.notes||[])];
    const features=subscriptionFeatures(p,plan);
    const comparableOfficial=!!plan.officialPrice&&plan.priceComparison?.status!=='unavailable';
    const showBefore=(!plan.officialPrice&&plan.oldPrice)||comparableOfficial;
    const saving=Math.max(0,showBefore?MasterStore.planAmount(plan,'oldPrice')-MasterStore.planAmount(plan):0);
    planNotices.innerHTML=
      (plan.promotionEndsAt&&Date.now()<Date.parse(plan.promotionEndsAt)?'<div class="notice" role="note">'+ui('⏳ عرض 48 ساعة: 430ج بدل 450ج · حتى 28 أكتوبر 2026، الساعة 8:15 صباحًا بتوقيت مصر. الاشتراك سنة كاملة: 300 كريدت إجماليًا + 5 يوميًا.','⏳ 48-hour offer: EGP 430 instead of 450 · Ends 28 October 2026 at 8:15 AM Egypt time. One-year subscription: 300 total credits plus 5 daily.')+'</div>':'')+
      (p.id==='elevenlabs'&&plan.offerEndsAt?'<div class="notice" role="note">'+ui('⏰ عرض مؤقت: مهلة الحجز 24 ساعة فقط. مدة الاشتراك شهر كامل.','⏰ Limited-time offer: book within 24 hours. Subscription lasts one full month.')+'</div>':'');
    planTerms.innerHTML=
      '<dl class="details-list">'+
        ((!plan.hideOfficialPrice&&showBefore)?'<div><dt>'+(comparableOfficial?(plan.priceComparison?.priceLabel?MasterStore.escapeHtml(ui(plan.priceComparison.priceLabel,plan.priceComparison.priceLabelEn||plan.priceComparison.priceLabel)):(plan.priceComparison?.referenceLabel?ui('سعر Plus المستقل للمقارنة','Standalone Plus reference price'):ui('السعر الرسمي','Official price'))):ui('السعر قبل العرض','Before discount'))+'</dt><dd>'+(saving?'<del>'+MasterStore.planMoney(plan,'oldPrice')+'</del>':MasterStore.planMoney(plan,'oldPrice'))+(saving?' <strong class="saving">'+(plan.officialPrice?ui('توفير','Save'):ui('وفر','Save'))+' '+MasterStore.formatCurrency(saving,MasterStore.getMarket().currency)+'</strong>':'')+'</dd></div>':'')+
        discountDetail(plan)+
        '<div><dt>'+ui('نوع الباقة','Plan tier')+'</dt><dd>'+MasterStore.escapeHtml(tr(planTier(p,plan),'planName'))+'</dd></div>'+
        '<div><dt>'+ui('المدة','Duration')+'</dt><dd>'+MasterStore.escapeHtml(tr(plan.duration||'غير محددة','duration'))+'</dd></div>'+
        '<div><dt>'+ui('نوع الاشتراك','Subscription type')+'</dt><dd>'+MasterStore.escapeHtml(tr(subscriptionType(plan),'accountType'))+'</dd></div>'+
        '<div><dt>'+ui('طريقة الحساب','Account method')+'</dt><dd>'+MasterStore.escapeHtml(tr(plan.account||'يُؤكد قبل الدفع','account'))+'</dd></div>'+
        '<div><dt>'+ui('التفعيل','Activation')+'</dt><dd>'+MasterStore.escapeHtml(tr(plan.activation||'يُؤكد قبل الدفع','activation'))+'</dd></div>'+
        '<div><dt>'+ui('الضمان','Warranty')+'</dt><dd>'+MasterStore.escapeHtml(tr(plan.warranty||'غير محدد','warranty'))+'</dd></div>'+
        (plan.credits?'<div><dt>'+ui('الرصيد','Credits')+'</dt><dd>'+MasterStore.escapeHtml(tr(plan.credits,'credits'))+'</dd></div>':'')+
      '</dl>'+
      (notes.length?'<div class="plan-notes"><b>'+ui('ملاحظات مهمة','Important notes')+'</b><ul>'+notes.map(n=>'<li>'+MasterStore.escapeHtml(tr(n,'note'))+'</li>').join('')+'</ul></div>':'');
    planTerms.insertAdjacentHTML('beforeend','<p class="plan-policy-link"><strong>'+ui('قبل الدفع: ','Before payment: ')+'</strong>'+ui('راجع مدة الضمان ونوع الحساب المكتوبين أعلاه؛ مدة الاشتراك ليست دائمًا مدة الضمان.','Check the warranty period and account type above; the subscription term is not always the warranty term.')+' <a href="/master/warranty.html">'+ui('اقرأ سياسة الضمان والاسترداد','Read warranty and refund policy')+'</a></p>');
    planTerms.insertAdjacentHTML('beforeend',premiumGifts(plan));
    planTerms.querySelectorAll('.present-trigger').forEach(button=>button.addEventListener('click',()=>{
      const present=button.closest('.gift-present'),open=present.classList.toggle('is-unwrapped'),id=button.dataset.gift;
      button.setAttribute('aria-expanded',String(open));
      button.setAttribute('aria-label',ui((open?'إغلاق':'فتح')+' الهدية '+(id==='google'?1:2),(open?'Close':'Open')+' gift '+(id==='google'?1:2)));
      present.querySelector('.present-reveal').inert=!open;
      button.querySelector('.present-action').textContent=ui(open?'هديتك جاهزة':'افتح هديتك',open?'Your gift is ready':'Unwrap your gift');
      const index=plans.indexOf(plan),state=openedGifts.get(index)||new Set();if(open){state.add(id);playGiftChime();}else state.delete(id);openedGifts.set(index,state);
    }));
    if(p.id==='gemini-coursera-bundle'){
      planTerms.insertAdjacentHTML('afterbegin',"<section class=\"bundle-inclusions\"><div class=\"bundle-primary-detail\"><span class=\"bundle-label\">الاشتراك الأساسي</span><h3>Coursera Plus</h3><p>١٢ شهرًا من الكورسات · حساب جاهز</p><span class=\"bundle-guarantee\">✓ ضمان كامل لكورسيرا</span></div><div class=\"bundle-gift-details\"><span class=\"bundle-label\">هدايا مشمولة مجانًا</span><div class=\"bundle-gift-row\"><img src=\"logos/gemini.svg?v=20261027-hq1\" alt=\"\"><div><strong>Gemini</strong><p>٣ شهور على إيميلك</p></div><span class=\"bundle-free-tag\">مجانًا</span></div><div class=\"bundle-gift-row\"><img src=\"logos/canva.svg\" alt=\"\"><div><strong>Canva Pro</strong><p>٣ سنين على إيميلك</p></div><span class=\"bundle-free-tag\">مجانًا</span></div></div><p class=\"bundle-total-note\">الاشتراك والهدايا معًا بـ٤٩٩ج · بدون تكلفة إضافية للهدايا</p></section>");
    }
    planFeatures.innerHTML=features.length?'<div class="plan-features"><b>'+ui('مميزات الاشتراك','Subscription features')+'</b><ul>'+features.map(n=>'<li>'+MasterStore.escapeHtml(n)+'</li>').join('')+'</ul></div>':'';
    if(p.id==='grammarly'&&plans.indexOf(plan)===5&&active&&plan.available!==false&&Number(plan.checkoutPriceEGP??plan.price)===320){
      const posters=['official-egp','offer','official-usd'];
      const links=posters.map((version,index)=>{
        const src='/images/grammarly-offer/'+version+'.webp';
        const alt=ui('بوستر عرض Grammarly Pro رقم ','Grammarly Pro offer poster ')+(index+1);
        return '<a href="'+src+'"><img src="'+src+'" alt="'+alt+'" width="1254" height="1254" loading="lazy" decoding="async"></a>';
      }).join('');
      planFeatures.insertAdjacentHTML('beforeend','<div class="plan-features"><b>'+ui('صور العرض الشهري','Monthly offer posters')+'</b><div class="product-offer-posters">'+links+'</div></div>');
    }
    if(window.MasterProductGuides)planFeatures.insertAdjacentHTML('beforeend',MasterProductGuides.render(p.id,isEn(),location.pathname+location.search,{product:p,catalog:MasterCatalog.products,translate:tr,featuresFor:plan=>subscriptionFeatures(p,plan)}));
    const extra=planFeatures.querySelector('.plan-features');
    if(extra&&extra.querySelectorAll('li').length>3){
      const details=document.createElement('details');
      details.className='feature-fold';
      const heading=document.createElement('summary');
      heading.textContent=ui('عرض كل المميزات','View all features')+' ('+extra.querySelectorAll('li').length+')';
      extra.before(details);
      details.append(heading,extra);
    }
  }
  radios.forEach(r=>r.onchange=()=>{shareStatus.textContent='';shareInput.hidden=true;const url=new URL(location.href);url.searchParams.set('plan',r.value);history.replaceState(history.state,'',url);renderDetails();});
  renderDetails();
  refreshBuyingHelp();
  if(active&&plans.some(plan=>!plan.hidden&&plan.available!==false))window.MasterFunnel?.mark('product_view');
  window.MasterPlanComparison?.mount({root,product:p});
  if(window.MasterLocale)window.MasterLocale.apply(); // re-translate dynamic product content

  function refreshLocalizedProductPrices(){
    const categoryEl=document.querySelector('.product-title .eyebrow');
    const descEl=document.querySelector('.product-title p');
    const statusEl=document.querySelector('.product-hero>.status');
    if(categoryEl)categoryEl.textContent=p.category==='AI Tools'?ui('أدوات الذكاء الاصطناعي','AI Tools'):tr(p.category,'category');
    if(descEl)descEl.textContent=tr(p.description||'','description');
    updateIntroToggle();
    if(statusEl)statusEl.textContent=tr(statusLabel(p.status),'status');
    document.querySelectorAll('.plan-option').forEach(label=>{
      const plan=plans[Number(label.querySelector('input[name=plan]')?.value)];
      if(!plan)return;
      const name=label.querySelector('span b');
      const meta=label.querySelector('span small');
      const price=label.querySelector('strong');
      if(name)name.textContent=tr(plan.name||plan.duration,'planName');
      if(meta)meta.textContent=tr(planTier(p,plan),'planName');
      label.querySelectorAll('.plan-quick-facts,.plan-selection-state,.plan-unavailable-state').forEach(el=>el.remove());
      label.querySelector('span')?.insertAdjacentHTML('beforeend',planFactsMarkup(plan));
      const oldSaving=label.querySelector('.plan-saving');
      if(oldSaving)oldSaving.remove();
      const holder=label.querySelector('span');
      if(holder)holder.insertAdjacentHTML('beforeend',planSavingMarkup(plan));
      if(price)(label.querySelector('.plan-price-tag')||price).outerHTML=planPriceMarkup(plan);
    });
    const help=root.querySelector('.plan-choice-help');if(help)help.textContent=ui('قارن المدة وطريقة الحساب والضمان، ثم اختار الباقة لعرض تفاصيلها.','Compare duration, account type and warranty, then select a plan for its full details.');
    renderDetails();
    const back=root.querySelector('.back-link');
    if(back)back.textContent=ui('← كل المنتجات','← All products');
    const buy=document.getElementById('buyBtn');
    if(buy)buy.textContent=ui('شراء الآن','Buy now');
    updateProductMetadata();
    refreshBuyingHelp();
    refreshWindowsGuide();
    Locale?.apply();
  }
  document.addEventListener('masterstore:localechange',refreshLocalizedProductPrices);

  const instant=root.querySelector('#buyBtn');
  const addOnly=root.querySelector('#addOnly');
  let leaving=false;
  function syncActions(){
    const plan=selectedPlan();
    const valid=active&&plan&&!plan.hidden&&plan.available!==false;
    const index=plans.indexOf(plan);
    const inCart=valid&&window.MasterCart?.read().some(line=>line.product_id===p.id&&line.plan_index===index);
    for(const button of [instant,root.querySelector('#mobileBuyBtn')]){
      if(!button)continue;
      button.disabled=!valid||leaving;
      button.textContent=!valid?ui('غير متاح','Unavailable'):inCart?ui('راجع السلة','View cart'):ui('كمّل للسلة','Go to cart');
    }
    if(addOnly){
      addOnly.disabled=!valid||leaving||!!inCart;
      addOnly.textContent=inCart?ui('✓ في السلة','✓ In cart'):ui('أضف للسلة','Add to cart');
    }
    const message=root.querySelector('#cartFeedback');
    if(message)message.textContent='';
  }
  async function choose(goToCart){
    const plan=selectedPlan();
    if(leaving||!active||!plan||plan.hidden||plan.available===false)return;
    const index=plans.indexOf(plan);
    const message=root.querySelector('#cartFeedback');
    try{
      const cart=window.MasterCart;
      if(!cart)throw Error(ui('تعذر فتح السلة. حدّث الصفحة.','Cart unavailable. Reload this page.'));
      let markPromise=null;
      if(!cart.read().some(line=>line.product_id===p.id&&line.plan_index===index)){
        cart.add(p.id,index);
        markPromise=window.MasterFunnel?.mark('plan_choice');
      }
      leaving=goToCart;
      syncActions();
      if(goToCart){
        if(markPromise)await Promise.race([markPromise,new Promise(resolve=>setTimeout(resolve,200))]);
        location.href='/master/cart.html';
        return;
      }
      message.textContent=ui('اتضافت الباقة. تقدر تعدّل العدد من السلة.','Added. You can change the quantity in your cart.');
      showToast(message.textContent);
    }catch(error){
      leaving=false;
      syncActions();
      message.textContent=error.message;
      message.scrollIntoView({block:'center'});
    }
  }
  instant?.addEventListener('click',()=>choose(true));
  addOnly?.addEventListener('click',()=>choose(false));
  window.addEventListener('pageshow',()=>{leaving=false;syncActions();});
  window.addEventListener('storage',syncActions);
  document.addEventListener('masterstore:localechange',syncActions);
  document.addEventListener('masterstore:assistant-cart-add',syncActions);
  radios.forEach(r=>r.addEventListener('change',syncActions));
  syncActions();
})();

(function cursorOfferTimer(){
 const end=Date.parse('2026-10-13T11:32:00Z');
 const mount=()=>{
  const page=new URLSearchParams(location.search).get('id')==='cursor-pro';
  const root=page?document.querySelector('#productPage .product-hero'):document.querySelector('[data-product-id="cursor-pro"]');
  if(!root||root.querySelector('[data-cursor-offer]'))return;
  const box=document.createElement('div');box.dataset.cursorOffer='';box.setAttribute('role','timer');box.setAttribute('aria-live','off');box.style.cssText='color:#c62828;font-size:11px;line-height:1.8;margin:10px 0;text-align:center';
  const update=()=>{const en=document.documentElement.lang==='en';let s=Math.max(0,Math.floor((end-Date.now())/1000));const h=Math.floor(s/3600);s%=3600;const m=Math.floor(s/60);s%=60;box.textContent=end>Date.now()?(en?'Monthly offer EGP 300 · '+h+' hours : '+m+' minutes : '+s+' seconds left':'عرض الشهر 300ج · متبقي '+h+' ساعة : '+m+' دقيقة : '+s+' ثانية'):(en?'The EGP 300 monthly offer has ended':'انتهى عرض الشهر بـ300ج');};
  root.append(box);update();if(Date.now()<end)setInterval(update,1000);
 };
 mount();const root=document.getElementById('productPage')||document.getElementById('grid');if(root)new MutationObserver(mount).observe(root,{childList:true});
})();
