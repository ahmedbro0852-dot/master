(() => {
  const script = document.currentScript;
  const mode = script?.dataset.store;
  if (!['master', 'smm'].includes(mode)) return;
  const assetBase = new URL('.', script.src);
  const smm = 'https://master-store-smm.vercel.app';
  const master = 'https://master-pi-six.vercel.app';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const displayTime = 20000;
  const interval = () => 180000 + Math.floor(Math.random() * 120001);
  const storageKey = 'master-mascot-hidden';
  const nextShowKey = 'master-mascot-next';
  let hidden = false;
  try { hidden = sessionStorage.getItem(storageKey) === 'yes'; } catch {}
  if (hidden) return;

  let audioContext, lastTone = 0, nextShowAt = 0;

  function enableAudio() {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine) return;
    try {
      audioContext ||= new AudioEngine();
      if (audioContext.state === 'suspended') audioContext.resume().catch(()=>{});
    } catch {}
  }

  function chime(kind) {
    if (document.hidden || audioContext?.state!=='running' || Date.now()-lastTone<750) return;
    lastTone=Date.now();
    const notes=kind==='show'?[587.33,783.99]:[659.25];
    for (const [index,note] of notes.entries()){
      const start=audioContext.currentTime+index*.095;
      const oscillator=audioContext.createOscillator(), volume=audioContext.createGain();
      oscillator.type='sine';
      oscillator.frequency.value=note;
      volume.gain.setValueAtTime(.0001,start);
      volume.gain.exponentialRampToValueAtTime(.035,start+.018);
      volume.gain.exponentialRampToValueAtTime(.0001,start+.15);
      oscillator.connect(volume);volume.connect(audioContext.destination);
      oscillator.start(start);oscillator.stop(start+.16);
    }
  }

  document.addEventListener('pointerdown',enableAudio,{once:true,passive:true});
  document.addEventListener('keydown',enableAudio,{once:true});


  const isEn = () => (window.MasterLocale?.getState?.().language || (document.documentElement.lang === 'en' ? 'en' : 'ar')) === 'en';
  const t = (ar, en) => (isEn() ? en : ar);

  const widget = document.createElement('aside');
  widget.className = 'store-mascot';
  widget.dir = isEn() ? 'ltr' : 'rtl';
  widget.hidden = true;
  widget.setAttribute('aria-label', t('عرض من MASTER STORE', 'Offer from MASTER STORE'));
  widget.innerHTML = [
    '<div class="mascot-message">',
    '<button type="button" class="mascot-close" aria-label="', t('إخفاء عروض الروبوت في الجلسة', 'Hide mascot offers for this session'), '">×</button>',
    '<p class="mascot-offer"></p><p class="mascot-comment"></p>',
    '<a class="mascot-cta"></a>',
    '</div><div class="mascot-visual">',
    '<button type="button" class="mascot-character" aria-label="', t('خلّي روبوت ماستر يرد عليك', 'Tap Master Store mascot'), '">',
    '<canvas class="mascot-canvas" aria-hidden="true" hidden></canvas>',
    '<img class="mascot-robot" width="520" height="520" alt="', t('«روبوت ماستر ستور»', 'MASTER STORE mascot'), '">',
    '<span class="mascot-board" aria-hidden="true"></span>',
    '</button></div>'
  ].join('');
  const img = widget.querySelector('img');
  img.src = new URL('mascot.webp', assetBase).href;
  const character = widget.querySelector('.mascot-character');
  const close = widget.querySelector('.mascot-close');
  const offerText = widget.querySelector('.mascot-offer');
  const comment = widget.querySelector('.mascot-comment');
  const board = widget.querySelector('.mascot-board');
  const cta = widget.querySelector('.mascot-cta');
  const canvas = widget.querySelector('.mascot-canvas');
  let model, modelLoading = false;
  function startModel(){
    if(model){model.start();return;}
    if(modelLoading)return;
    modelLoading=true;
    const loader=document.createElement('script');
    loader.src=new URL('model.js',assetBase).href;
    loader.onload=()=>{
      canvas.hidden=false;
      model=window.MasterMascot3D?.mount(canvas,board);
      if(!model){canvas.hidden=true;return;}
      character.classList.add('mascot-is-3d');
      if(shown&&!document.hidden)model.start();
    };
    document.head.append(loader);
  }

  const likes = /\blikes?\b|إعجاب|لايك/i;
  const followers = /\bfollowers?\b|متابع/i;
  const views = /\bviews?\b|مشاهد/i;
  const categories = [
    { labelAr: 'متابع', labelEn: 'followers', pattern: followers, icon: '👀' },
    { labelAr: 'مشاهدة', labelEn: 'views', pattern: views, icon: '🎬' },
    { labelAr: 'إعجاب', labelEn: 'likes', pattern: likes, icon: '💙' }
  ];
  const jokes = [
    ['على مهلك، اللوحة عليها ضمان ضد الوقوع… إن شاء الله 😄', 'Take it easy, this sign has a drop-proof warranty… hopefully 😄'],
    ['أنا حافظ السعر. بس لو سألتني في جدول الضرب هعمل إعادة تشغيل 🤖', 'I memorized the price. Ask me multiplication and I might reboot 🤖'],
    ['خلاص هاقعد شوية… الدوام طويل يا جماعة 😅', 'Let me sit for a moment… long shift today 😅']
  ];
  const durEn = {
    'شهر':'1 month','1 شهر':'1 month','شهران':'2 months','شهرين':'2 months','3 شهور':'3 months','٣ شهور':'3 months',
    '4 شهور':'4 months','6 شهور':'6 months','6 شهر':'6 months','سنة':'1 year','12 شهر':'12 months',
    'سنتان':'2 years','سنتين':'2 years','3 سنين':'3 years','3 سنوات':'3 years','36 شهر':'36 months',
    '7 أيام':'7 days','مدى الحياة':'Lifetime','أسبوع':'1 week','حسب الرصيد':'By credits',
    'الصلاحية تُؤكد قبل الدفع':'Confirm term before paying','إصدار ثابت — دفعة واحدة':'One-time release',
    '12 شهر أو أكثر حسب السيرفر المستلَم':'12+ months per server',
    'مدى الحياة للإصدار المشترى':'Lifetime for edition','مدى الحياة وفق شروط العرض':'Lifetime per offer terms'
  };
  const masterOffers = [
    {
      type: 'static',
      titleAr: 'بتجهّز تصميم أو فيديو؟ أدوات الاشتراك موجودة في MASTER STORE 🎨',
      titleEn: 'Working on design or video? Creative subscriptions are ready on MASTER STORE 🎨',
      boardAr: 'عروض ماستر', boardEn: 'MASTER',
      ctaAr: 'شوف الاشتراكات', ctaEn: 'Browse plans',
      href: master+'/'
    },
    {
      type: 'static',
      titleAr: 'بتذاكر أو بتجهّز مشروع؟ شوف أدوات الدراسة والإنتاجية في ماستر 📚',
      titleEn: 'Studying or shipping a project? Explore study & productivity tools on MASTER STORE 📚',
      boardAr: 'أدوات ماستر', boardEn: 'TOOLS',
      ctaAr: 'تصفّح المتجر', ctaEn: 'Explore store',
      href: master+'/'
    }
  ];
  let offers = [];
  const cursorKey='mascot-ad-cursor-v2-'+mode;
  let offerIndex=0;
  try {offerIndex=Math.max(0,Number(localStorage.getItem(cursorKey))||0);}catch{}
  let jokeIndex = 0;
  let shown = false;
  let movingLeft = false;
  let lastUserInput = Date.now();
  let showTimer, endTimer, motionTimer, remaining = displayTime, startedAt = 0;
  let currentOffer = null, commentState = { kind: 'none', index: 0, otherSide: false };

  function renderOffer(entry) {
    if (!entry) return;
    const en = isEn();
    if (entry.type === 'product') {
      const prod = window.MasterCatalog?.getProduct?.(entry.pid);
      let name = entry.name;
      if (en) {
        const parts = entry.name.split(' · ');
        const prodEn = prod?.nameEn || window.MasterLocale?.catalogText?.(parts[0], 'name', entry.pid) || parts[0];
        if (parts.length > 1) {
          const rawPlan = parts.slice(1).join(' · ');
          const planEn = window.MasterLocale?.catalogText?.(rawPlan, 'planName', entry.pid, true) || rawPlan;
          name = prodEn + ' · ' + planEn;
        } else {
          name = prodEn;
        }
      }
      const trDur = en ? (durEn[entry.duration] || window.MasterLocale?.catalogText?.(entry.duration, 'duration', entry.pid) || entry.duration) : entry.duration;
      const dur = en && trDur === entry.duration ? (durEn[entry.duration] || trDur) : trDur;
      const price = window.MasterStore?.planMoney
        ? window.MasterStore.planMoney({ price: entry.price })
        : (window.MasterLocale?.planMoney
          ? window.MasterLocale.planMoney({ price: entry.price })
          : (new Intl.NumberFormat(en ? 'en-US' : 'ar-EG', { maximumFractionDigits: 2 }).format(entry.price) + (en ? ' EGP' : ' ج')));
      const skipDur = dur && name.toLowerCase().includes(dur.toLowerCase());
      offerText.textContent = name + (skipDur ? '' : ' · ' + dur) + ' · ' + price;
      board.textContent = price;
      board.dir = en || /^[A-Z$€£\d]/.test(price) ? 'ltr' : 'rtl';
      cta.textContent = en ? 'View plan' : 'شوف الباقة';
      cta.href = entry.href;
    } else if (entry.type === 'smm') {
      offerText.textContent = en
        ? ('1,000 ' + entry.category.labelEn + ' on ' + entry.platform + ' · ' + entry.price + ' ' + entry.category.icon)
        : ('١٬٠٠٠ ' + entry.category.labelAr + ' على ' + entry.platform + ' · ' + entry.price + ' ' + entry.category.icon);
      board.textContent = entry.price;
      board.dir = 'ltr';
      cta.textContent = en ? 'View plan details' : 'شوف تفاصيل الباقة';
      cta.href = entry.href;
    } else {
      offerText.textContent = en ? entry.titleEn : entry.titleAr;
      board.textContent = en ? entry.boardEn : entry.boardAr;
      board.dir = en ? 'ltr' : 'rtl';
      cta.textContent = en ? entry.ctaEn : entry.ctaAr;
      cta.href = entry.href;
    }
  }

  function syncLocale() {
    const en = isEn();
    widget.dir = en ? 'ltr' : 'rtl';
    widget.setAttribute('aria-label', en ? 'Offer from MASTER STORE' : 'عرض من MASTER STORE');
    close.setAttribute('aria-label', en ? 'Hide mascot offers for this session' : 'إخفاء عروض الروبوت في الجلسة');
    character.setAttribute('aria-label', en ? 'Tap Master Store mascot' : 'خلّي روبوت ماستر يرد عليك');
    img.alt = en ? 'MASTER STORE mascot' : '«روبوت ماستر ستور»';
    if (currentOffer) renderOffer(currentOffer);
    if (commentState.kind === 'joke') {
      const pair = jokes[commentState.index % jokes.length];
      comment.textContent = en ? pair[1] : pair[0];
    } else if (commentState.kind === 'motion') {
      comment.textContent = commentState.otherSide
        ? (en ? 'Resting the sign on the other side 👣' : 'هسند اللوحة الناحية التانية 👣')
        : (en ? 'Quick 5-second robot break 😄' : 'استراحة روبوت خمس ثواني 😄');
    }
  }

  function setOffer() {
    if (!offers.length) return;
    currentOffer = offers[offerIndex++ % offers.length];
    try{localStorage.setItem(cursorKey,String(offerIndex%offers.length));}catch{}
    commentState = { kind: 'none', index: 0, otherSide: false };
    comment.textContent = '';
    renderOffer(currentOffer);
  }

  const editing = () => Boolean(document.documentElement.hasAttribute('data-mobile-editing') || document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select, [contenteditable=true]'));

  function endLater() {
    if (editing() || !shown || document.hidden || widget.matches(':hover') || widget.contains(document.activeElement)) return;
    clearTimeout(endTimer);
    startedAt = Date.now();
    endTimer = setTimeout(() => hide(false), remaining);
  }

  function pause() {
    if (!startedAt) return;
    clearTimeout(endTimer);
    remaining = Math.max(0,remaining-(Date.now()-startedAt));
    startedAt = 0;
  }

  function hide(permanent) {
    shown = false;
    widget.hidden = true;
    model?.stop();
    clearTimeout(endTimer);
    clearTimeout(motionTimer);
    clearTimeout(showTimer);
    startedAt = 0;
    if (permanent) {
      hidden = true;
      try { sessionStorage.setItem(storageKey,'yes'); } catch {}
      return;
    }
    scheduleShow();
  }

  function scheduleMotion() {
    if (!shown || reducedMotion.matches) return;
    motionTimer = setTimeout(() => {
      if (!document.hidden && !widget.matches(':hover') && !widget.contains(document.activeElement) && Date.now()-lastUserInput>4200) {
        movingLeft = !movingLeft;
        widget.classList.toggle('mascot-other-side', movingLeft);
        character.classList.toggle('mascot-sitting', !movingLeft);
        model?.sit(!movingLeft);
        commentState = { kind: 'motion', index: 0, otherSide: movingLeft };
        comment.textContent = movingLeft
          ? t('هسند اللوحة الناحية التانية 👣', 'Resting the sign on the other side 👣')
          : t('استراحة روبوت خمس ثواني 😄', 'Quick 5-second robot break 😄');
      }
      scheduleMotion();
    }, 5600);
  }

  function show() {
    if (hidden || shown || !offers.length) return;
    if (document.hidden || editing()) {
      showTimer = setTimeout(show,8000);
      return;
    }
    syncLocale();
    setOffer();
    movingLeft = false;
    widget.classList.remove('mascot-other-side');
    character.classList.remove('mascot-sitting');
    widget.hidden = false;
    remaining = displayTime;
    shown = true;
    startModel();
    model?.sit(false);
    setNextShow();
    chime('show');
    endLater();
    scheduleMotion();
  }

  character.addEventListener('click', () => {
    enableAudio();
    chime('tap');
    model?.wave();
    const idx = jokeIndex++ % jokes.length;
    commentState = { kind: 'joke', index: idx, otherSide: movingLeft };
    comment.textContent = isEn() ? jokes[idx][1] : jokes[idx][0];
    if (!reducedMotion.matches && typeof character.animate==='function') {
      character.animate([{transform:'translateY(0)'},{transform:'translateY(-12px) rotate(-5deg)'},{transform:'translateY(0)'}],
        {duration:420,easing:'ease-out'});
    }
  });
  close.addEventListener('click', () => hide(true));
  widget.addEventListener('pointerenter',pause);
  widget.addEventListener('pointerleave',endLater);
  widget.addEventListener('focusin',pause);
  widget.addEventListener('focusout',()=>setTimeout(endLater,0));
  document.addEventListener('masterstore:localechange',syncLocale);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){pause();model?.stop();}
    else if(shown){model?.start();endLater();}
  });
  document.addEventListener('focusin',()=>{if(editing())pause();});
  document.addEventListener('focusout',()=>setTimeout(endLater,0));
  for (const type of ['pointerdown','scroll','keydown']) {
    document.addEventListener(type,()=>{lastUserInput=Date.now();}, {passive:true});
  }

  function setNextShow() {
    nextShowAt=Date.now()+interval();
    try { sessionStorage.setItem(nextShowKey,String(nextShowAt)); } catch {}
  }

  function scheduleShow() {
    showTimer=setTimeout(show,Math.max(1000,nextShowAt-Date.now()));
  }

  function ready() {
    document.body.append(widget);
    syncLocale();
    try { nextShowAt=Number(sessionStorage.getItem(nextShowKey)); } catch {}
    if (!Number.isFinite(nextShowAt)||nextShowAt<=0||nextShowAt>Date.now()+300000) setNextShow();
    scheduleShow();
  }

  if (mode==='smm'||mode==='master') {
    const endpoint=mode==='smm'?'/api/master-mascot-offers':'/master/assets/mascot/offers.json';
    fetch(endpoint,{credentials:'omit'}).then(r=>{
      if(!r.ok)throw Error('offers');
      return r.json();
    }).then(data=>{
      offers=(Array.isArray(data.offers)?data.offers:[]).filter(offer=>
        typeof offer.name==='string'&&typeof offer.duration==='string'&&
        Number.isFinite(offer.price)&&offer.price>0&&
        /^\/products\/[a-z0-9-]+\.html\?plan=\d+$/.test(offer.path)
      ).map(offer=>{
        const pid=(offer.path.match(/^\/products\/([a-z0-9-]+)\.html/)||[])[1]||'';
        return {type:'product',pid,name:offer.name,duration:offer.duration,price:offer.price,href:mode==='smm'?master+offer.path:offer.path};
      });
      if(!offers.length)offers=masterOffers;
    }).catch(()=>{offers=masterOffers;}).finally(ready);
  } else {
    fetch('/api/smm-mascot-catalog',{credentials:'omit'}).then(r=>{
      if (!r.ok) throw Error('catalog');
      return r.json();
    }).then(data=>{
      if (!Array.isArray(data.services)) return;
      const prices=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4});
      const groups=new Map();
      for(const item of data.services){
        if(!(item.id<0&&item.min<=1000&&item.max>=1000&&Number.isFinite(item.saleUnits)&&item.saleUnits>0))continue;
        const category=categories.find(group=>group.pattern.test(item.name));
        if(!category||/refill\s+only|test\s+only|renewal/i.test(item.name))continue;
        const named=item.name.match(/\b(Instagram|Facebook|TikTok|YouTube|Telegram|Twitter|Spotify)\b/i);
        if(named&&named[1].toLowerCase()!==item.platform.toLowerCase()&&!(item.platform==='X'&&/twitter/i.test(named[1])))continue;
        const key=item.platform+'|'+category.labelAr;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push({item,category});
      }
      const queues=[...groups.values()].map(group=>group.sort((a,b)=>a.item.saleUnits-b.item.saleUnits));
      for(let rank=0;offers.length<50&&queues.some(queue=>queue.length>rank);rank++){
        for(const queue of queues){
          if(!queue[rank]||offers.length===50)continue;
          const {item,category}=queue[rank],price=prices.format(item.saleUnits/10000);
          offers.push({type:'smm',category,platform:item.platform,price,href:smm+'/service?id='+encodeURIComponent(item.id)});
        }
      }
      if (offers.length) ready();
    }).catch(()=>{});
  }
})();
