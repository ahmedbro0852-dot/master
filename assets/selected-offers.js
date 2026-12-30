// Public retail offers only. Orders require stock confirmation in WhatsApp.
(()=>{
  const items=[
    ["MS6201","Spotify Premium",14,4,"","a",120,"ضمان 4 أيام فقط|4-day warranty only"],
    ["MS6202","Canva Pro",2,1,"دعوة فريق تُستخدم مرة واحدة|Single-use team invite","s",15,"استبدال خلال 10 أيام من التسليم عند توقف المزايا دون سوء استخدام أو قيود على الحساب|10-day replacement for lost access, excluding misuse or account restrictions"],
    ["MS6203","Veo 3",1,1,"45 ألف كريدت • جهاز واحد • تطبيق أو إضافة متصفح عبر وسيط|45K credits • One device • Third-party app or browser extension","a",390,"ضمان 25 يومًا|25-day warranty"],
    ["MS6204","Duolingo Super",12,1,"اختر دورة لغة للتفعيل|Choose a language course to activate","a",90,1],
    ["MS6205","Scribd Premium",11,2,"فترة تجريبية • تنزيل مستندين فقط طوال المدة|Trial • Two downloads in total","check",110,0],
    ["MS6206","Grammarly Pro",11,-21,"تغيير البريد المسجل يلغي الضمان|Changing the registered email voids the warranty","a",100,0],
    ["MS6207","Apple Music",14,5,"لحساب هندي جديد فقط • يلزم وسيلة دفع صالحة بالهند • الرابط صالح 24 ساعة|New Indian accounts only • Valid Indian payment method required • Link valid for 24 hours","link",220,"الضمان حتى التفعيل فقط|Activation warranty only"],
    ["MS6101","CapCut Pro",2,3,"شخصي|Personal","a",680,1],
    ["MS6102","Spotify Premium",14,1,"","a",385,1],
    ["MS6103","Veo 3.1",1,1,"500 كريدت|500 credits","a",445,1],
    ["MS6104","Surfshark VPN",7,12,"","a",1270,1],
    ["MS6105","Kahoot Gold",12,1,"200 مشارك|200 participants","u",850,1],
    ["MS6106","iCloud",9,3,"2 TB","s",850,1],
    ["MS6107","Zoom Pro",11,6,"100 مشارك|100 participants","a",1680,0],
    ["MS6108","Seedance AI",1,1,"500 كريدت|500 credits","a",445,1],
    ["MS6109","Microsoft Copilot",11,1,"","a",490,1],
    ["MS6110","Quizlet Plus Unlimited",12,12,"","u",725,1],
    ["MS6111","Adobe All Apps",2,-7,"","a",490,1],
    ["MS6112","Gemini Pro",1,3,"Antigravity + Flow","s",1485,1],
    ["MS6113","YouTube Premium",13,1,"","s",220,1],
    ["MS6114","ExpressVPN",7,1,"","a",385,1],
    ["MS6115","Notion Plus",11,12,"","a",680,1],
    ["MS6116","n8n Starter",16,12,"","a",2980,0],
    ["MS6117","CapCut Pro",2,6,"شخصي|Personal","a",890,1],
    ["MS6118","CapCut Pro",2,12,"شخصي|Personal","a",1400,1],
    ["MS6119","Spotify Premium",14,6,"","u",1110,1],
    ["MS6120","Spotify Premium",14,12,"","u",1065,1],
    ["MS6121","Surfshark VPN",7,-7,"Android / iOS / PC","a",186,1],
    ["MS6122","Surfshark VPN",7,2,"10 أجهزة|10 devices","a",850,1],
    ["MS6123","Gemini Pro",1,6,"Antigravity + Flow","s",2320,1],
    ["MS6124","iCloud",9,6,"2 TB","s",1575,1],
    ["MS6125","iCloud",9,12,"2 TB","s",2760,1],
    ["MS6126","Kahoot One Event",12,1,"800 مشارك|800 participants","u",1150,1],
    ["MS6127","Kahoot Silver",12,1,"100 مشارك|100 participants","u",635,1],
    ["MS6128","NordVPN",7,-3,"","a",161,1],
    ["MS6129","Hotspot Shield VPN",7,-7,"","a",186,1],
    ["MS6130","IPVanish VPN",7,-7,"","a",186,1],
    ["MS6131","ExpressVPN",7,12,"Android / iOS / PC","a",845,1],
    ["MS6132","Adobe All Apps",2,-14,"","a",685,1],
    ["MS6133","Adobe All Apps",2,4,"مسبق الدفع|Prepaid","a",4340,1],
    ["MS6134","Duolingo Super",12,12,"عائلي • 5 مقاعد|Family • 5 seats","a",3590,0],
    ["MS6135","Meitu SVIP+",2,-7,"","a",186,1],
    ["MS6136","Xingtu SVIP",2,-7,"","a",330,1],
    ["MS6137","Wink VIP+",2,-7,"","a",186,1],
    ["MS6138","Meshy AI Premium",2,1,"","a",1960,1],
    ["MS6139","YouTube Premium",13,6,"","s",1270,1],
    ["MS6140","YouTube Premium",13,12,"","s",1575,1],
    ["MS6141","Gemini Plus",1,1,"400 GB","s",250,1],
    ["MS6142","Gemini Plus",1,12,"400 GB","s",845,1],
    ["MS6143","Kling AI",1,1,"66 كريدت|66 credits","a",58,1],
    ["MS6144","Veo 3.1",1,1,"1,000 كريدت|1,000 credits","a",750,1],
    ["MS6145","Veo 3.1",1,1,"2,700 كريدت|2,700 credits","a",1455,1],
    ["MS6146","Veo 3.1",1,1,"4,000 كريدت|4,000 credits","a",1975,1],
    ["MS6147","Veo 3.1",1,1,"12,000 كريدت|12,000 credits","a",5890,1],
    ["MS6148","Seedance AI",1,1,"1,000 كريدت|1,000 credits","a",750,1],
    ["MS6149","Seedance AI",1,1,"2,700 كريدت|2,700 credits","a",1455,1],
    ["MS6150","Seedance AI",1,1,"4,000 كريدت|4,000 credits","a",1975,1],
    ["MS6151","Seedance AI",1,1,"12,000 كريدت|12,000 credits","a",5105,1],
    ["MS6152","Muse AI",1,1,"100 فيديو|100 videos","a",161,1],
    ["MS6153","Muse AI",1,1,"300 فيديو|300 videos","a",330,1],
    ["MS6154","Muse AI",1,1,"500 فيديو|500 videos","a",445,1],
    ["MS6155","Muse AI",1,1,"1,000 فيديو|1,000 videos","a",750,1],
    ["MS6156","Muse AI",1,1,"2,700 فيديو|2,700 videos","a",1455,1],
    ["MS6157","Muse AI",1,1,"4,000 فيديو|4,000 videos","a",1975,1],
    ["MS6158","Muse AI",1,1,"12,000 فيديو|12,000 videos","a",5105,1],
    ["MS6159","Cursor Pro API",16,-1,"400 محادثة|400 chats","api",385,1],
    ["MS6160","Cursor Pro API",16,-7,"400 محادثة يوميًا|400 chats/day","api",725,1],
    ["MS6161","Cursor Pro API",16,-30,"13,000 محادثة|13,000 chats","api",1775,1],
    ["MS6162","Cursor Pro API",16,-30,"30,000 محادثة|30,000 chats","api",3745,1],
    ["MS6163","Cursor Pro API",16,-30,"400 محادثة يوميًا|400 chats/day","api",1490,1],
    ["MS6164","Cursor Pro API",16,-30,"700 محادثة|700 chats","api",765,1],
    ["MS6165","Cursor Pro API",16,-30,"1,300 محادثة|1,300 chats","api",1025,1],
    ["MS6166","Cursor Pro API",16,-30,"6,500 محادثة|6,500 chats","api",1490,1],
    ["MS6167","Claude API",1,1,"رصيد استخدام $10|Usage credit $10","api",161,1],
    ["MS6168","Claude API",1,1,"رصيد استخدام $20|Usage credit $20","api",200,1],
    ["MS6169","Claude API",1,1,"رصيد استخدام $30|Usage credit $30","api",220,1],
    ["MS6170","Claude API",1,1,"رصيد استخدام $50|Usage credit $50","api",365,1],
    ["MS6171","Claude API",1,1,"رصيد استخدام $100|Usage credit $100","api",585,1],
    ["MS6172","Claude API",1,1,"رصيد استخدام $200|Usage credit $200","api",855,1],
    ["MS6173","Claude API",1,1,"رصيد استخدام $300|Usage credit $300","api",1535,1],
    ["MS6174","Claude API",1,1,"رصيد استخدام $500|Usage credit $500","api",1970,1],
    ["MS6175","Claude API",1,1,"رصيد استخدام $1000|Usage credit $1000","api",3950,1],
    ["MS6176","Claude API",1,3,"رصيد استخدام $10|Usage credit $10","api",385,1],
    ["MS6177","Claude API",1,3,"رصيد استخدام $20|Usage credit $20","api",490,1],
    ["MS6178","Claude API",1,3,"رصيد استخدام $50|Usage credit $50","api",635,1],
    ["MS6179","Claude API",1,3,"رصيد استخدام $100|Usage credit $100","api",1450,1],
    ["MS6180","Claude API",1,3,"رصيد استخدام $200|Usage credit $200","api",2055,1],
    ["MS6181","DeepSeek API",1,1,"رصيد استخدام $10|Usage credit $10","api",186,1],
    ["MS6182","DeepSeek API",1,1,"رصيد استخدام $20|Usage credit $20","api",220,1],
    ["MS6183","DeepSeek API",1,1,"رصيد استخدام $30|Usage credit $30","api",275,1],
    ["MS6184","DeepSeek API",1,1,"رصيد استخدام $50|Usage credit $50","api",390,1],
    ["MS6185","DeepSeek API",1,1,"رصيد استخدام $100|Usage credit $100","api",635,1],
    ["MS6186","DeepSeek API",1,1,"رصيد استخدام $200|Usage credit $200","api",1105,1],
    ["MS6187","DeepSeek API",1,1,"رصيد استخدام $500|Usage credit $500","api",1970,1],
    ["MS6188","DeepSeek API",1,1,"رصيد استخدام $1000|Usage credit $1000","api",3150,1],
    ["MS6189","DeepSeek API",1,3,"رصيد استخدام $10|Usage credit $10","api",280,1],
    ["MS6190","DeepSeek API",1,3,"رصيد استخدام $20|Usage credit $20","api",385,1],
    ["MS6191","DeepSeek API",1,3,"رصيد استخدام $50|Usage credit $50","api",685,1],
    ["MS6192","DeepSeek API",1,3,"رصيد استخدام $100|Usage credit $100","api",980,1],
    ["MS6193","DeepSeek API",1,3,"رصيد استخدام $200|Usage credit $200","api",1775,1],
    ["MS6194","Qwen API",1,1,"رصيد استخدام $10|Usage credit $10","api",186,1],
    ["MS6195","Qwen API",1,1,"رصيد استخدام $30|Usage credit $30","api",275,1],
    ["MS6196","Qwen API",1,1,"رصيد استخدام $50|Usage credit $50","api",390,1],
    ["MS6197","Qwen API",1,1,"رصيد استخدام $100|Usage credit $100","api",685,1],
    ["MS6198","MiniMax",1,0,"1M كريدت|1M credits","code",1490,1],
    ["MS6199","MiniMax",1,0,"3M كريدت|3M credits","code",3155,1],
    ["MS6200","MiniMax",1,0,"300K كريدت|300K credits","code",725,1]
  ];
  const el=id=>document.getElementById('msx-'+id);
  const section=document.getElementById('selected-offers');
  if(!section)return;
  const names={1:'الذكاء الاصطناعي|AI',2:'التصميم والمونتاج|Design',7:'الحماية والخصوصية|Security',9:'التخزين السحابي|Storage',11:'الشركات والإنتاجية|Business',12:'التعليم|Learning',13:'المشاهدة|Streaming',14:'الموسيقى|Music',16:'البرمجة|Development'};
  const types={check:'تأكيد طريقة التسليم قبل الدفع|Confirm delivery method before payment',link:'رابط تفعيل|Activation link',a:'حساب جاهز|Ready account',u:'تفعيل على حسابك|Account activation',s:'مقعد بدعوة|Invitation seat',api:'رصيد عبر وسيط API|Third-party API access',code:'كود استرداد|Redeem code'};
  const aliases={Apple:'آبل ميوزك ابل ميوزك',Canva:'كانفا',Scribd:'سكريبد سكرابيد',Grammarly:'جرامرلي غرامرلي',CapCut:'كاب كات',Spotify:'سبوتيفاي',Zoom:'زوم',Claude:'كلود',DeepSeek:'ديب سيك',Kahoot:'كاهوت',Gemini:'جيميني',Veo:'فيو',Seedance:'سيدانس',YouTube:'يوتيوب',Adobe:'أدوبي',Kling:'كلينج',Cursor:'كيرسور',iCloud:'اي كلاود',Duolingo:'دولينجو',Notion:'نوشن',Microsoft:'مايكروسوفت',Surfshark:'سيرف شارك',Muse:'ميوز',Quizlet:'كويزليت'};
  const logos={Canva:'canva-pro',Scribd:'scribd-premium',Grammarly:'grammarly',CapCut:'capcut-pro',Spotify:'spotify',Zoom:'zoom',Claude:'claude-pro',Kahoot:'kahoot-plus-gold',Gemini:'gemini-pro',Veo:'veo-extension',YouTube:'youtube',Adobe:'adobe-cc',Kling:'kling',Cursor:'cursor-pro',iCloud:'icloud',Duolingo:'duolingo',Notion:'notion',Surfshark:'surfshark',Muse:'muse-ai',Quizlet:'quizlet-plus',NordVPN:'nordvpn',ExpressVPN:'expressvpn'};
  let en=false,limit=8;
  const t=s=>s.split('|')[en?1:0]||s.split('|')[0];
  const txt=(tag,v,cls='')=>{const x=document.createElement(tag);x.textContent=v;x.className=cls;return x};
  const norm=s=>s.toLowerCase().normalize('NFKD').replace(/[\s._,\u0300-\u036f\u064b-\u065f-]/g,'');
  function period(n){
    if(n===0)return t('حسب الرصيد|Credit pack');
    if(n<0)return en?-n+(-n===1?' day':' days'):-n+(-n===1?' يوم':-n<11?' أيام':' يوم');
    return en?n+(n===1?' month':' months'):n===1?'شهر':n===2?'شهرين':n<=10?n+' شهور':n+' شهر';
  }
  function price(value){
    const l=window.MasterLocale,m=l?.currentMarket?.();
    if(m&&m.currency!=='EGP'&&l.convertEGP&&l.formatCurrency)return l.formatCurrency(l.convertEGP(value,m.code),m.currency);
    return value.toLocaleString('en-US')+t(' ج.م| EGP');
  }
  function matches(row,q){
    const [id,b,c,n,s,m]=row;
    return norm([id,b,names[c],aliases[b.split(' ')[0]]||'',s,types[m],period(n)].join('|')).includes(norm(q));
  }
  function card(row){
    const [id,b,c,n,s,m,v,fw]=row;
    const a=txt('article','','msx-tile'),top=txt('div','','msx-line');
    const first=b.split(' ')[0],symbol=txt('span',first.slice(0,2).toUpperCase(),'msx-symbol');
    const icon=window.MasterCatalog?.getProduct(logos[first])?.logoUrl;
    if(icon&&/^\/?logos\//.test(icon)){
      const img=document.createElement('img');img.alt='';img.loading='lazy';img.width=30;img.height=30;
      img.onerror=()=>symbol.textContent=first.slice(0,2).toUpperCase();img.src='/'+icon.replace(/^\//,'');symbol.replaceChildren(img);
    }
    top.append(symbol,txt('small',period(n)));
    const heading=txt('h3',b);heading.dir='ltr';
    const detail=[t(s),t(types[m])].filter(Boolean).join(' · ');
    const warranty=typeof fw==='string'?t(fw):fw?t(n?'ضمان طوال المدة|Full-term warranty':'تأكيد شروط استخدام الكود|Confirm redemption terms'):t('تأكيد الضمان قبل الدفع|Confirm warranty before payment');
    const bottom=txt('div','','msx-line');
    const link=txt('a',t('اطلب ↗|Order ↗'));
    const message=['MASTER STORE • '+id,b,period(n),detail,warranty,price(v),t('ممكن تأكيد التوفر وشروط التفعيل قبل الدفع؟|Please confirm availability and activation terms before payment.')].join('\n');
    link.href='https://wa.me/201500950624?text='+encodeURIComponent(message);
    link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',t('اطلب عبر واتساب |Order via WhatsApp ')+b+' '+period(n)+' '+t(s));
    bottom.append(txt('strong',price(v)),link);
    a.append(top,heading,txt('p',detail),txt('small',warranty),bottom);
    return a;
  }
  const expand=el('expand'),mainSearch=document.getElementById('search');
  let compact=!!expand && location.hash!=='#selected-offers';
  function layout(){
    if(!expand)return;
    section.classList.toggle('msx-preview',compact);
    expand.setAttribute('aria-expanded',String(!compact));
    expand.textContent=compact?t('كل العروض ←|View all →'):t('تصغير العرض|Collapse');
  }
  function openOffers(){
    compact=false;section.hidden=false;layout();
    section.scrollIntoView({block:'start',behavior:'instant'});
  }
  if(expand){
    expand.onclick=()=>{if(compact)openOffers();else{compact=true;layout();section.scrollIntoView({block:'start'})}};
    const sync=()=>{
      const q=mainSearch.value.trim();
      section.hidden=!!q&&!items.some(row=>matches(row,q));
      compact=!q&&location.hash!=='#selected-offers';
      layout();filter(q);el('list').scrollLeft=0;
    };
    mainSearch.addEventListener('input',sync);
    mainSearch.addEventListener('change',sync);
    window.addEventListener('hashchange',()=>{if(location.hash==='#selected-offers')openOffers()});
    window.addEventListener('load',()=>{if(location.hash==='#selected-offers')openOffers()},{once:true});
  }
  function draw(reset=true){
    if(reset)limit=8;
    const filter=el('category').value,order=el('sort').value;
    const found=items.filter(r=>(!filter||String(r[2])===filter)&&matches(r,el('query').value));
    if(order)found.sort((a,b)=>Number(order)*(a[6]-b[6]));
    el('list').replaceChildren(...found.slice(0,limit).map(card));
    el('count').textContent=found.length?t('عدد النتائج |Results ')+found.length:t('لا توجد نتائج. جرّب اسم خدمة أخرى.|No results. Try another service.');
    el('more').hidden=limit>=found.length;
    el('more').textContent=t('عرض المزيد|Show more');
    el('reset').textContent=t('مسح الفلاتر|Clear filters');
  }
  function filter(q='',cat=''){
    el('query').value=q;el('category').value=cat;el('sort').value='';draw();
  }
  function render(){
    en=(window.MasterLocale?.getState()?.language||document.documentElement.lang)!=='ar';
    section.dir=en?'ltr':'rtl';
    const prev=el('category').value,order=el('sort').value;
    el('title').textContent=t('١٠٧ عروض مختارة|107 selected offers');
    el('description').textContent=t('الطلب عبر واتساب. أكّد التوفر والضمان قبل الدفع. باقات API عبر وسيط ورصيدها للاستخدام فقط.|Order via WhatsApp. Confirm availability and warranty before paying. API packs are third-party usage credits.');
    el('query').placeholder=t('ابحث في العروض باسم الخدمة|Search selected offers');
    el('query').setAttribute('aria-label',el('query').placeholder);
    el('category').replaceChildren(new Option(t('كل الأقسام|All departments'),''),...Object.entries(names).map(([k,v])=>new Option(t(v),k)));
    el('category').value=prev;
    el('sort').replaceChildren(new Option(t('مختارات المتجر|Featured'),''),new Option(t('الأقل سعرًا|Lowest price'),'1'),new Option(t('الأعلى سعرًا|Highest price'),'-1'));
    el('sort').value=order;
    layout();section.hidden=false;draw(false);
    for(const pair of [['search','jump'],['ds-search','dirjump']]){
      const input=document.getElementById(pair[0]),link=el(pair[1]);
      if(!link)continue;
      const refresh=()=>{
        const q=input?.value||'',count=items.filter(r=>matches(r,q)).length;
        link.hidden=!count;link.textContent=q?t('عروض مطابقة|Matching offers')+' ('+count+') ↗':t('١٠٧ عروض مختارة ↗|107 selected offers ↗');
        link.onclick=()=>{filter(q);if(expand)openOffers()};
      };
      if(input&&!link.dataset.bound){input.addEventListener('input',refresh);link.dataset.bound='1'}
      refresh();
    }
  }
  el('query').oninput=()=>draw();el('category').onchange=el('sort').onchange=()=>draw();
  el('more').onclick=()=>{limit+=8;draw(false)};
  el('reset').onclick=()=>filter();
  document.addEventListener('masterstore:localechange',render);
  render();
  if(expand&&location.hash==='#selected-offers')openOffers();
})();