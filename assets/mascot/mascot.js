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


  const widget = document.createElement('aside');
  widget.className = 'store-mascot';
  widget.dir = 'rtl';
  widget.hidden = true;
  widget.setAttribute('aria-label', 'عرض من MASTER STORE');
  widget.innerHTML = [
    '<div class="mascot-message">',
    '<button type="button" class="mascot-close" aria-label="إخفاء عروض الروبوت في الجلسة">×</button>',
    '<p class="mascot-offer"></p><p class="mascot-comment"></p>',
    '<a class="mascot-cta"></a>',
    '</div><div class="mascot-visual">',
    '<button type="button" class="mascot-character" aria-label="خلّي روبوت ماستر يرد عليك">',
    '<canvas class="mascot-canvas" aria-hidden="true" hidden></canvas>',
    '<img class="mascot-robot" width="520" height="520" alt="«روبوت ماستر ستور»">',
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
    { label: 'متابع', pattern: followers, icon: '👀' },
    { label: 'مشاهدة', pattern: views, icon: '🎬' },
    { label: 'إعجاب', pattern: likes, icon: '💙' }
  ];
  const jokes = [
    'على مهلك، اللوحة عليها ضمان ضد الوقوع… إن شاء الله 😄',
    'أنا حافظ السعر. بس لو سألتني في جدول الضرب هعمل إعادة تشغيل 🤖',
    'خلاص هاقعد شوية… الدوام طويل يا جماعة 😅'
  ];
  const masterOffers = [
    { title: 'بتجهّز تصميم أو فيديو؟ أدوات الاشتراك موجودة في MASTER STORE 🎨', board: 'عروض ماستر', cta: 'شوف الاشتراكات', href: master+'/' },
    { title: 'بتذاكر أو بتجهّز مشروع؟ شوف أدوات الدراسة والإنتاجية في ماستر 📚', board: 'أدوات ماستر', cta: 'تصفّح المتجر', href: master+'/' }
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

  function setOffer() {
    if (!offers.length) return;
    const offer = offers[offerIndex++ % offers.length];
    try{localStorage.setItem(cursorKey,String(offerIndex%offers.length));}catch{}
    offerText.textContent = offer.title;
    board.textContent = offer.board;
    board.dir = offer.board.startsWith('$') ? 'ltr' : 'rtl';
    cta.textContent = offer.cta;
    cta.href = offer.href;
    comment.textContent = '';
  }

  const editing = () => document.activeElement?.matches('input, textarea, select, [contenteditable=true]');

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
        comment.textContent = movingLeft ? 'هسند اللوحة الناحية التانية 👣' : 'استراحة روبوت خمس ثواني 😄';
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
    comment.textContent = jokes[jokeIndex++ % jokes.length];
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
    try { nextShowAt=Number(sessionStorage.getItem(nextShowKey)); } catch {}
    if (!Number.isFinite(nextShowAt)||nextShowAt<=0||nextShowAt>Date.now()+300000) setNextShow();
    scheduleShow();
  }

  if (mode==='smm'||mode==='master') {
    const endpoint=mode==='smm'?'/api/master-mascot-offers':'/assets/mascot/offers.json';
    fetch(endpoint,{credentials:'omit'}).then(r=>{
      if(!r.ok)throw Error('offers');
      return r.json();
    }).then(data=>{
      const prices=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
      offers=(Array.isArray(data.offers)?data.offers:[]).filter(offer=>
        typeof offer.name==='string'&&typeof offer.duration==='string'&&
        Number.isFinite(offer.price)&&offer.price>0&&
        /^\/products\/[a-z0-9-]+\.html\?plan=\d+$/.test(offer.path)
      ).map(offer=>{
        const price=prices.format(offer.price)+' ج';
        return {title:offer.name+' · '+offer.duration+' · '+price,board:price,cta:'شوف الباقة',href:mode==='smm'?master+offer.path:offer.path};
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
        const key=item.platform+'|'+category.label;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push({item,category});
      }
      const queues=[...groups.values()].map(group=>group.sort((a,b)=>a.item.saleUnits-b.item.saleUnits));
      for(let rank=0;offers.length<50&&queues.some(queue=>queue.length>rank);rank++){
        for(const queue of queues){
          if(!queue[rank]||offers.length===50)continue;
          const {item,category}=queue[rank],price=prices.format(item.saleUnits/10000);
          offers.push({title:'١٬٠٠٠ '+category.label+' على '+item.platform+' · '+price+' '+category.icon,board:price,cta:'شوف تفاصيل الباقة',href:smm+'/service?id='+encodeURIComponent(item.id)});
        }
      }
      if (offers.length) ready();
    }).catch(()=>{});
  }
})();
