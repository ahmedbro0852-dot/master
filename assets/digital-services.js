// Catalog IDs link to the existing checkout. Other entries are quote requests or linked department stores.
(()=>{
  const groups=[
    {
      slug:'esim',
      title:'شرائح السفر eSIM|Travel eSIM',
      ids:'',
      extras:'شريحة eSIM السعودية (بيانات سفر)|Saudi Arabia travel eSIM;شريحة eSIM الإمارات|UAE travel eSIM;شريحة eSIM تركيا|Turkey travel eSIM;شريحة eSIM أوروبا|Europe travel eSIM;شريحة eSIM أمريكا|USA travel eSIM;شريحة eSIM مصر|Egypt travel eSIM;شريحة eSIM عالمية|Global travel eSIM',
      path:'M5 2h10l4 4v16H5zM9 11h6v7H9z',
      aliases:'esim e-sim شريحة شرائح سفر بيانات تجوال نت انترنت دولي انترنت سفر سيم كارد travel sim roaming data',
      hint:'الدولة، حجم البيانات (مثل 5GB أو 10GB) ومدة السفر|Destination, data pack (e.g. 5GB/10GB) and trip days'
    },
    {
      slug:'social',
      title:'خدمات السوشيال ميديا|Social media & SMM',
      ids:'',
      extras:'إنستجرام (متابعين ولايكات ومشاهدات)|Instagram (followers, likes & views);تيك توك (متابعين ومشاهدات ولايف)|TikTok (followers, views & live);يوتيوب (مشتركين ومشاهدات وساعات)|YouTube (subscribers, views & hours);تيليجرام (أعضاء ومشاهدات وتفاعلات)|Telegram (members, views & reactions);فيسبوك (متابعين وتفاعلات وبث)|Facebook (followers, likes & live);واتساب (أعضاء قنوات وتفاعلات)|WhatsApp (channel members & reactions);X / تويتر وسناب شات ولينكدإن|X / Twitter, Snapchat & LinkedIn;متجر السوشيال المتكامل (SMM Panel)|Full SMM panel services',
      path:'M18 5a3 3 0 10-2.8 4l-6.4 3.2a3 3 0 000 1.6l6.4 3.2a3 3 0 10.9-1.8L9.7 12a3 3 0 000-.4l6.4-3.2A3 3 0 0018 5z',
      aliases:'سوشيال ميديا متابعين مشاهدات لايكات تفاعل تعليقات شير انستجرام انستغرام تيك توك يوتيوب فيسبوك تيليجرام تلجرام واتساب سناب تويتر smm followers views likes subscribers',
      hint:'المنصة، الكمية المطلوبة، ورابط الحساب أو المنشور العام فقط (بدون كلمة مرور)|Platform, quantity and public profile/post link only (no password)',
      deptUrl:'/master/social-services.html',
      deptLabel:'تصفح 100 باقة سوشيال بأسعارها ↗|Browse 100 priced social packages ↗'
    },
    {
      slug:'ai',
      title:'الذكاء الاصطناعي|AI tools',
      ids:'chatgpt-plus chatgpt-go chatgpt-business gemini-pro google-ai-plus grok claude-pro perplexity-pro leonardo-ai kling heygen runway-pro veo-extension veo-ultra-x20 veo-api-45k manus hedra higgsfield-pro muse-ai elevenlabs dreamina',
      extras:'توليد الصور والفيديو|Image and video generation;دبلجة وصوت|Dubbing and voice;أرصدة API|API credits;Midjourney',
      path:'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
      aliases:'شات جي بي تي جيميني كلود جروك ذكاء اصطناعي chatgpt gemini claude grok ai',
      hint:'اسم الأداة والمدة أو عدد الأرصدة|Tool, term or credits'
    },
    {
      slug:'design',
      title:'التصميم والمونتاج|Design & video',
      ids:'adobe-cc adobe-express canva-pro canva-business-admin capcut-pro freepik envato figma picsart alight-motion-premium storyblocks photoroom-max',
      extras:'Filmora;قوالب مرخّصة|Licensed templates;Motion Array;Adobe Substance 3D',
      path:'M4 20l1-6L17 2l5 5-12 12zM14 5l5 5',
      aliases:'كانفا ادوبي كاب كات تصميم مونتاج فيجما فري بيك canva adobe capcut figma',
      hint:'الخطة والمدة وعدد الأجهزة|Plan, term and devices'
    },
    {
      slug:'games',
      title:'شحن الألعاب|Game top-ups',
      ids:'',
      extras:'PUBG Mobile;Free Fire;eFootball / PES;Mobile Legends;Blood Strike;Fortnite;Roblox;FC Mobile;Call of Duty;Clash of Clans;Genshin Impact;Valorant',
      path:'M13 2L4 14h7l-1 8 10-13h-8z',
      aliases:'ببجي فري فاير بيس روبلوكس فورتنايت فالورانت شحن العاب شدات جواهر كوينز pubg free fire efootball roblox fortnite valorant uc diamonds',
      hint:'الدولة، السيرفر والكمية، بدون بيانات دخول|Country, server and amount. No credentials',
      deptUrl:'https://master-game-blond.vercel.app',
      deptLabel:'تصفح متجر شحن الألعاب (49 لعبة) ↗|Browse Game Top-ups store (49 games) ↗',
      deptExternal:true
    },
    {
      slug:'passes',
      title:'الألعاب والاشتراكات|Games & passes',
      ids:'',
      extras:'Xbox Game Pass;PlayStation Plus;Minecraft;EA Play;Ubisoft+;مفاتيح ألعاب أصلية|Game keys;ألعاب سحابية|Cloud gaming',
      path:'M7 6h10q4 0 5 12-1 4-6-2H8q-5 6-6 2Q3 6 7 6ZM6 11h4m-2-2v4m7-2h.1m2 2h.1',
      aliases:'ماين كرافت جيم باس بلايستيشن اكس بوكس العاب xbox playstation minecraft ea play',
      hint:'المنصة وبلد الحساب والمدة|Platform, country and duration',
      deptUrl:'https://master-game-blond.vercel.app',
      deptLabel:'تصفح متجر الألعاب والباقات ↗|Browse games & passes store ↗',
      deptExternal:true
    },
    {
      slug:'cards',
      title:'البطاقات الرقمية|Gift cards',
      ids:'',
      extras:'Steam;Apple / iTunes;Google Play;Amazon;PlayStation;Xbox;Nintendo;Razer Gold;بطاقات متاجر|Store gift cards',
      path:'M2 5h20v14H2zM2 10h20M6 15h4',
      aliases:'ستيم ابل جوجل بلاي امازون بطاقات رقمية ريزر جولد ايتونز steam apple itunes google play amazon razer gold gift card',
      hint:'بلد المتجر وقيمة البطاقة والعملة|Store country, amount and currency',
      deptUrl:'https://master-game-blond.vercel.app',
      deptLabel:'تصفح متجر الشحن والبطاقات ↗|Browse top-ups & gift cards ↗',
      deptExternal:true
    },
    {
      slug:'apps',
      title:'شحن التطبيقات والموبايل|Apps, live & mobile',
      ids:'telegram-premium discord',
      extras:'TikTok Coins;BIGO Live;Likee;Yalla Ludo;Tango;IMO;Telegram Stars;شحن رصيد موبايل وإنترنت (مصر والخليج)|Mobile credit & data top-up',
      path:'M6 2h12v20H6zM11 18h2M9 6l6 3-6 3z',
      aliases:'تيك توك تيليجرام ديسكورد لايف كوينز يلا لودو فودافون كاش شحن رصيد باقات انترنت موبايلي زين tiktok coins bigo telegram stars mobile credit',
      hint:'بلد الحساب أو الشبكة والكمية المطلوبة|Account country or mobile operator and amount'
    },
    {
      slug:'security',
      title:'الحماية والخصوصية|Security & VPN',
      ids:'avast-premium kaspersky-premium norton-360-premium mcafee-total-protection nordvpn surfshark expressvpn proton-vpn hma-vpn',
      extras:'ESET;Bitdefender;Malwarebytes;مدير كلمات المرور|Password manager',
      path:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
      aliases:'انتي فيروس حماية خصوصية في بي ان vpn antivirus kaspersky nordvpn surfshark',
      hint:'نظام التشغيل والمدة وعدد الأجهزة|OS, term and devices'
    },
    {
      slug:'software',
      title:'الأنظمة والبرامج|Software & OS',
      ids:'windows-pro microsoft-365 visio-professional ilovepdf autodesk-apps',
      extras:'Microsoft Office;Windows Server;استعادة الملفات|File recovery;صيانة الكمبيوتر|PC utilities',
      path:'M2 3h20v14H2zM8 21h8M12 17v4',
      aliases:'ويندوز اوفيس برامج تفعيل microsoft office windows visio autocad',
      hint:'الإصدار وعدد الأجهزة|Edition and devices'
    },
    {
      slug:'cloud',
      title:'التخزين السحابي|Cloud storage',
      ids:'icloud',
      extras:'Google One;OneDrive;Dropbox;MEGA;pCloud;نسخ احتياطي|Cloud backup',
      path:'M6 19a5 5 0 010-10 7 7 0 0113 1 4.5 4.5 0 010 9z',
      aliases:'جوجل درايف اي كلاود تخزين سحابي مساحة icloud google one dropbox onedrive',
      hint:'المساحة والمدة|Storage and duration'
    },
    {
      slug:'hosting',
      title:'الاستضافة والسيرفرات|Hosting & servers',
      ids:'hostinger vercel-pro railway-hobby supabase-pro',
      extras:'VPS;RDP;WordPress;استضافة مواقع|Web hosting;Telegram Bots;Discord Bots;Minecraft Server;حجز دومين|Domain registration',
      path:'M3 3h18v7H3zM3 14h18v7H3zM7 6h1M7 17h1',
      aliases:'دومين سيرفر استضافة هوستنج بوتات vps rdp hosting domain hostinger vercel',
      hint:'المواصفات والمدة|Specifications and duration'
    },
    {
      slug:'business',
      title:'الشركات والبريد|Business & email',
      ids:'zoom notion linear-business miro-pro granola-business',
      extras:'بريد باسم الشركة|Business email;Google Workspace;Microsoft 365 Business;Zoho Mail;CRM;إدارة الفواتير|Invoicing',
      path:'M2 5h20v14H2zM2 5l10 8L22 5',
      aliases:'ايميل شركات زوم نوشن بريد رسمي workspace zoom notion email',
      hint:'عدد المستخدمين والمدة|Users and duration'
    },
    {
      slug:'education',
      title:'التعليم والطلاب|Education',
      ids:'coursera coursera-plus-trial-7d udemy-personal duolingo grammarly skillshare elsa wordwall quizlet-plus quizizz kahoot-plus-gold scispace-premium consensus readwise-reader',
      extras:'DataCamp;LinkedIn Learning;تلخيص المحاضرات|Lecture summaries;مراجع علمية|Research tools',
      path:'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7',
      aliases:'كورسيرا يوديمي دولينجو تعليم كورسات طلاب coursera udemy duolingo grammarly',
      hint:'الخطة والمدة المطلوبة|Plan and duration'
    },
    {
      slug:'streaming',
      title:'الترفيه والمشاهدة|Streaming',
      ids:'amazon-prime-video tod-mobile youtube',
      extras:'Shahid VIP;Disney+;OSN+;Crunchyroll',
      path:'M2 4h20v16H2zM10 8l6 4-6 4z',
      aliases:'شاهد ديزني يوتيوب برايم ترفيه افلام مسلسلات shahid disney youtube prime osn',
      hint:'المنصة والمدة وعدد الشاشات|Platform, term and screens'
    },
    {
      slug:'music',
      title:'الموسيقى والصوتيات|Music & audio',
      ids:'spotify brainfm scribd-premium',
      extras:'Anghami Plus;Apple Music;YouTube Music;Deezer;Audible',
      path:'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0M20 16a3 3 0 11-6 0 3 3 0 016 0',
      aliases:'سبوتيفاي انغامي اغاني موسيقى صوتيات spotify anghami apple music deezer',
      hint:'الباقة والمدة ونوع الحساب|Plan, term and account type'
    },
    {
      slug:'marketing',
      title:'التسويق والتجارة|Marketing & commerce',
      ids:'ehunt-elite linkedin-premium customerio-essentials posthog-scale',
      extras:'SEO;Semrush;Ahrefs;Shopify;جدولة المنشورات|Post scheduling;تحليل المنافسين|Competitor analysis;تسويق بالبريد|Email marketing;إنشاء الإعلانات|Ad creation',
      path:'M3 20h18M5 16v-4M12 16V9M19 16V5M3 8l7-5',
      aliases:'تسويق تجارة الكترونية سيو شوبيفاي لينكد ان marketing seo shopify semrush linkedin',
      hint:'الأداة أو الخدمة والمدة المطلوبة|Tool or service and duration'
    },
    {
      slug:'dev',
      title:'البرمجة والمطورين|Development',
      ids:'cursor-pro replit-core lovable-pro factory-pro gumloop framer-pro magic-patterns jam-team',
      extras:'GitHub Copilot;Bolt;v0;n8n;بناء المواقع والتطبيقات|App and site builders',
      path:'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
      aliases:'برمجة مطورين كيرسور لوفابل فريمير كود coding developer cursor lovable bolt copilot n8n',
      hint:'الخطة والمدة المطلوبة|Plan and duration'
    }
  ];
  const by=id=>document.getElementById(id);
  const root=by('digital-services'), form=by('ds-form');
  if(!root||!form)return;
  const search=by('ds-search'),grid=by('ds-groups'),picker=by('ds-service'),details=by('ds-details');
  const drafts=groups.map(()=>({item:'',details:''}));
  let lang=0,active=0;
  const t=s=>s.split('|')[lang]||s.split('|')[0];
  const arNum=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
  const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u0300-\u036f\u064b-\u065f._+/-]/g,'').replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
  const compact=s=>norm(s).replace(/ /g,'');
  const synonyms={'شريحة':'eSIM','شرائح':'eSIM','شريحه سفر':'eSIM','شريحة سفر':'eSIM','نت سفر':'eSIM','تجوال':'eSIM','انترنت دولي':'eSIM','متابعين':'Social','مشاهدات':'Social','لايكات':'Social','سوشيال':'Social','انستجرام':'Instagram','انستغرام':'Instagram','فيسبوك':'Facebook','واتساب':'WhatsApp','سناب':'Snapchat','ببجي':'PUBG','فري فاير':'Free Fire','بيس':'eFootball','شدات':'PUBG','جواهر':'Free Fire','فورتنايت':'Fortnite','روبلوكس':'Roblox','ماين كرافت':'Minecraft','شاهد':'Shahid','كانفا':'Canva','سبوتيفاي':'Spotify','ستيم':'Steam','ويندوز':'Windows','اوفيس':'Office','تيك توك':'TikTok','شات جي بي تي':'ChatGPT','كلود':'Claude','جيميني':'Gemini','كاب كات':'CapCut','بلايستيشن':'PlayStation','يوتيوب':'YouTube','اكس بوكس':'Xbox','ديسكورد':'Discord','تيليجرام':'Telegram','ادوبي':'Adobe','ديزني':'Disney','هوستنج':'Hostinger','استضافة':'Hosting','سيرفر':'VPS'};
  const synEntries=Object.entries(synonyms).map(([k,v])=>[norm(k),compact(v)]);
  function queryTokens(raw){
    const n=norm(raw);
    if(!n)return [];
    const exact=synEntries.find(([k])=>k===n);
    if(exact)return [exact[1]];
    return n.split(' ').filter(Boolean).map(w=>{
      const hit=synEntries.find(([k])=>k===w);
      return hit?hit[1]:w;
    });
  }
  function services(i){
    const g=groups[i];
    const links=g.ids.split(' ').filter(Boolean).map(id=>window.MasterCatalog?.getProduct(id))
      .filter(p=>p&&!p.redirectTo&&!p.hidden).map(p=>({id:p.id,key:p.id,name:p.name}));
    const requests=g.extras.split(';').map((name,j)=>({name,key:'quote-'+j}));
    return [...links,...requests];
  }
  function groupMatches(g,i,tokens){
    if(!tokens.length)return true;
    const hay=compact([g.title,g.slug,g.aliases,g.extras,g.ids,...services(i).map(p=>p.name)].join(' '));
    return tokens.every(tok=>hay.includes(tok));
  }
  function sync(){
    const item=picker.selectedOptions[0],link=by('ds-existing');
    if(!item)return;
    const g=groups[active];
    drafts[active].item=item.value;
    if(item.dataset.id){
      link.hidden=false;
      link.href='/products/'+encodeURIComponent(item.dataset.id)+'.html';
      link.removeAttribute('target');
      link.removeAttribute('rel');
      link.textContent=t('عرض الباقات والتوفر ↗|View plans and availability ↗');
    }else if(g.deptUrl){
      link.hidden=false;
      link.href=g.deptUrl;
      if(g.deptExternal){link.target='_blank';link.rel='noopener noreferrer';}
      else{link.removeAttribute('target');link.removeAttribute('rel');}
      link.textContent=t(g.deptLabel);
    }else{
      link.hidden=true;
      link.removeAttribute('href');
      link.removeAttribute('target');
      link.removeAttribute('rel');
    }
    by('ds-note').textContent=t(g.title);
    by('ds-submit').textContent=t('استفسر على واتساب ↗|Ask on WhatsApp ↗');
  }
  function selectGroup(i,tokens=[]){
    active=i;
    const g=groups[i];
    Array.from(grid.children).forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.dataset.group===i)));
    const all=services(i),matches=tokens.length?all.filter(p=>{
      const hay=compact(p.name+' '+p.key);
      return tokens.every(tok=>hay.includes(tok));
    }):all;
    const items=(matches.length?matches:all).slice();
    items.push({key:'other',name:'خدمة أخرى|Other service'});
    picker.replaceChildren(...items.map(p=>{
      const o=new Option(t(p.name)+(p.id?'':t(' — استعلام| — inquiry')),p.key);
      if(p.id)o.dataset.id=p.id;
      return o;
    }));
    if(items.some(p=>p.key===drafts[i].item))picker.value=drafts[i].item;
    details.value=drafts[i].details;
    details.placeholder=t(g.hint||'الخطة والمدة والكمية المطلوبة|Plan, duration and quantity');
    form.hidden=false;
    sync();
  }
  function draw(){
    const tokens=queryTokens(search.value);
    const buttons=[];
    groups.forEach((g,i)=>{
      if(!groupMatches(g,i,tokens))return;
      const btn=document.createElement('button');
      btn.type='button';btn.dataset.group=i;btn.dataset.slug=g.slug;
      btn.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+g.path+'"/></svg>';
      btn.append(t(g.title));
      btn.onclick=()=>{selectGroup(i,tokens);if(form.getBoundingClientRect().bottom>window.innerHeight)form.scrollIntoView({block:'nearest'})};
      buttons.push(btn);
    });
    grid.replaceChildren(...buttons);
    by('ds-empty').hidden=!!buttons.length;
    form.hidden=!buttons.length;
    if(buttons.length)selectGroup(buttons.some(b=>+b.dataset.group===active)?active:+buttons[0].dataset.group,tokens);
  }
  function openDept(slug,queryText=''){
    const idx=groups.findIndex(g=>g.slug===slug);
    if(search){search.value=queryText;}
    if(idx>=0)active=idx;
    draw();
    if(idx>=0&&!queryText)selectGroup(idx,[]);
    root.scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  }
  function updateMainBridge(){
    const mainSearch=by('search');
    const bridge=by('ds-bridge');
    const jump=by('ds-jump');
    const raw=mainSearch?.value?.trim()||'';
    const tokens=queryTokens(raw);
    const matched=tokens.length?groups.map((g,i)=>({g,i})).filter(({g,i})=>groupMatches(g,i,tokens)):[];
    if(jump){
      if(matched.length){
        jump.textContent=t(matched[0].g.title)+(matched.length>1?' (+'+(matched.length-1)+')':'')+' ↗';
        jump.onclick=e=>{e.preventDefault();openDept(matched[0].g.slug,raw);};
      }else{
        jump.textContent=t('كل الخدمات والشحن|Services & top-ups');
        jump.onclick=null;
      }
      jump.hidden=false;
    }
    if(!bridge)return;
    if(!raw||!matched.length){
      bridge.hidden=true;
      bridge.replaceChildren();
      return;
    }
    const showInBridge=matched.filter(({g})=>['esim','social','games','passes','cards','apps','hosting','cloud','security','software','business','streaming','music'].includes(g.slug))
      .concat(matched.filter(({g})=>!['esim','social','games','passes','cards','apps','hosting','cloud','security','software','business','streaming','music'].includes(g.slug)));
    const top=showInBridge.slice(0,4);
    const head=document.createElement('strong');
    head.textContent=t('متاح في أقسام المتجر الشامل:|Available in Master Store departments:');
    const row=document.createElement('div');
    row.className='ds-bridge-links';
    top.forEach(({g})=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent=t(g.title)+' ↗';
      btn.onclick=()=>openDept(g.slug,raw);
      row.append(btn);
    });
    if(matched.some(({g})=>g.slug==='social')){
      const a=document.createElement('a');
      a.href='/master/social-services.html';
      a.textContent=t('باقات السوشيال بالأسعار (100 خدمة) ↗|Priced social packages (100 services) ↗');
      row.append(a);
    }
    if(matched.some(({g})=>['games','passes','cards'].includes(g.slug))){
      const a=document.createElement('a');
      a.href='https://master-game-blond.vercel.app';
      a.target='_blank';a.rel='noopener noreferrer';
      a.textContent=t('متجر شحن الألعاب (49 لعبة) ↗|Game Top-ups Store (49 games) ↗');
      row.append(a);
    }
    bridge.replaceChildren(head,row);
    bridge.hidden=false;
  }
  function applyHashDept(){
    const h=location.hash||'';
    const q=h.includes('?dept=')?new URLSearchParams(h.split('?')[1]).get('dept'):'';
    if(q&&groups.some(g=>g.slug===q))openDept(q,'');
  }
  function render(){
    lang=(window.MasterLocale?.getState()?.language||document.documentElement.lang)==='ar'?0:1;
    root.dir=lang?'ltr':'rtl';
    by('ds-title').textContent=lang?'Explore '+groups.length+' departments':'دليل الخدمات الشامل · '+arNum(groups.length)+' قسم';
    by('ds-bulk').textContent=t('طلبات الجملة ←|Wholesale →');
    by('ds-label').textContent=t('اختار الخدمة|Select a service');
    by('ds-extra').textContent=t('تفاصيل الطلب|Request details');
    by('ds-empty').textContent=t('مفيش نتيجة. جرّب اسم تاني أو امسح البحث.|No match. Try another name or clear the search.');
    search.placeholder=t('ابحث عن قسم أو خدمة: eSIM، PUBG، متابعين، Canva…|Search any department or service: eSIM, PUBG, followers, Canva…');
    search.setAttribute('aria-label',search.placeholder);
    by('ds-help').textContent=t('الاستعلام عن السعر والتوفر فقط. راجع الرسالة قبل إرسالها ولا تكتب كلمات مرور أو أكواد.|Quotes only. Review the message before sending. Never include passwords or codes.');
    root.hidden=false;
    draw();
    updateMainBridge();
  }
  document.addEventListener('click',e=>{
    const trigger=e.target.closest?.('[data-ds-dept]');
    if(!trigger)return;
    const slug=trigger.dataset.dsDept;
    if(!groups.some(g=>g.slug===slug))return;
    e.preventDefault();
    openDept(slug,'');
  });
  search.oninput=draw;
  details.oninput=()=>drafts[active].details=details.value;
  picker.onchange=sync;
  by('search')?.addEventListener('input',updateMainBridge);
  by('heroCatalogSearch')?.addEventListener('input',updateMainBridge);
  document.addEventListener('masterstore:searchreset',updateMainBridge);
  window.addEventListener('hashchange',applyHashDept);
  form.onsubmit=e=>{
    e.preventDefault();
    const item=picker.selectedOptions[0];
    if(!item||form.hidden)return;
    const msg=['MASTER STORE',t('استعلام عن السعر والتوفر|Price and availability inquiry'),t(groups[active].title),item.textContent,details.value.trim()].join('\n');
    window.open('https://wa.me/201500950624?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  };
  document.addEventListener('masterstore:localechange',render);
  render();
  applyHashDept();
})();