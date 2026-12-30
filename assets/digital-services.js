// Catalog IDs link to the existing checkout. Other entries are quote requests only.
(()=>{
  const groups=[
    ["الذكاء الاصطناعي|AI tools","chatgpt-plus chatgpt-go chatgpt-business gemini-pro google-ai-plus grok claude-pro perplexity-pro leonardo-ai kling heygen runway-pro veo-extension veo-ultra-x20 veo-api-45k manus hedra higgsfield-pro muse-ai elevenlabs dreamina","توليد الصور والفيديو|Image and video generation;دبلجة وصوت|Dubbing and voice;أرصدة API|API credits;Midjourney","M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"],
    ["التصميم والمونتاج|Design & video","adobe-cc adobe-express canva-pro canva-business-admin capcut-pro freepik envato figma picsart alight-motion-premium storyblocks photoroom-max","Filmora;قوالب مرخّصة|Licensed templates;Motion Array;Adobe Substance 3D","M4 20l1-6L17 2l5 5-12 12zM14 5l5 5"],
    ["شحن الألعاب|Game top-ups","","PUBG Mobile;Free Fire;Fortnite;Roblox;Mobile Legends;FC Mobile;Call of Duty;Clash of Clans;Genshin Impact;Valorant","M13 2L4 14h7l-1 8 10-13h-8z"],
    ["الألعاب والاشتراكات|Games & passes","","Xbox Game Pass;PlayStation Plus;Minecraft;EA Play;Ubisoft+;مفاتيح ألعاب أصلية|Game keys;ألعاب سحابية|Cloud gaming","M7 6h10q4 0 5 12-1 4-6-2H8q-5 6-6 2Q3 6 7 6ZM6 11h4m-2-2v4m7-2h.1m2 2h.1"],
    ["البطاقات الرقمية|Gift cards","","Steam;Apple;Google Play;Amazon;PlayStation;Xbox;Nintendo;بطاقات متاجر|Store gift cards","M2 5h20v14H2zM2 10h20M6 15h4"],
    ["شحن التطبيقات واللايفات|Apps & live streams","telegram-premium discord","TikTok Coins;BIGO Live;Likee;Yalla Ludo;Tango;IMO;Telegram Stars","M6 2h12v20H6zM11 18h2M9 6l6 3-6 3z"],
    ["الحماية والخصوصية|Security & VPN","avast-premium kaspersky-premium norton-360-premium mcafee-total-protection nordvpn surfshark expressvpn proton-vpn hma-vpn","ESET;Bitdefender;Malwarebytes;مدير كلمات المرور|Password manager","M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6"],
    ["الأنظمة والبرامج|Software & OS","windows-pro microsoft-365 visio-professional ilovepdf autodesk-apps","Microsoft Office;Windows Server;استعادة الملفات|File recovery;صيانة الكمبيوتر|PC utilities","M2 3h20v14H2zM8 21h8M12 17v4"],
    ["التخزين السحابي|Cloud storage","icloud","Google One;OneDrive;Dropbox;MEGA;pCloud;نسخ احتياطي|Cloud backup","M6 19a5 5 0 010-10 7 7 0 0113 1 4.5 4.5 0 010 9z"],
    ["الاستضافة والسيرفرات|Hosting & servers","hostinger vercel-pro railway-hobby supabase-pro","VPS;RDP;WordPress;استضافة مواقع|Web hosting;Telegram Bots;Discord Bots;Minecraft Server;حجز دومين|Domain registration","M3 3h18v7H3zM3 14h18v7H3zM7 6h1M7 17h1"],
    ["الشركات والبريد|Business & email","zoom notion linear-business miro-pro granola-business","بريد باسم الشركة|Business email;Google Workspace;Microsoft 365 Business;Zoho Mail;CRM;إدارة الفواتير|Invoicing","M2 5h20v14H2zM2 5l10 8L22 5"],
    ["التعليم والطلاب|Education","coursera coursera-plus-trial-7d udemy-personal duolingo grammarly skillshare elsa wordwall quizlet-plus quizizz kahoot-plus-gold scispace-premium consensus readwise-reader","DataCamp;LinkedIn Learning;تلخيص المحاضرات|Lecture summaries;مراجع علمية|Research tools","M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7"],
    ["الترفيه والمشاهدة|Streaming","amazon-prime-video tod-mobile youtube","Shahid VIP;Disney+;OSN+;Crunchyroll","M2 4h20v16H2zM10 8l6 4-6 4z"],
    ["الموسيقى والصوتيات|Music & audio","spotify brainfm scribd-premium","Anghami Plus;Apple Music;YouTube Music;Deezer;Audible","M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0M20 16a3 3 0 11-6 0 3 3 0 016 0"],
    ["التسويق والتجارة|Marketing & commerce","ehunt-elite linkedin-premium customerio-essentials posthog-scale","SEO;Semrush;Ahrefs;Shopify;جدولة المنشورات|Post scheduling;تحليل المنافسين|Competitor analysis;تسويق بالبريد|Email marketing;إنشاء الإعلانات|Ad creation","M3 20h18M5 16v-4M12 16V9M19 16V5M3 8l7-5"],
    ["البرمجة والمطورين|Development","cursor-pro replit-core lovable-pro factory-pro gumloop framer-pro magic-patterns jam-team","GitHub Copilot;Bolt;v0;n8n;بناء المواقع والتطبيقات|App and site builders","M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18"]
  ];
  const by=id=>document.getElementById(id);
  const root=by('digital-services'), form=by('ds-form');
  if(!root||!form)return;
  const search=by('ds-search'),grid=by('ds-groups'),picker=by('ds-service'),details=by('ds-details');
  const drafts=groups.map(()=>({item:'',details:''}));
  let lang=0,active=0;
  const t=s=>s.split('|')[lang]||s.split('|')[0];
  const norm=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\s._+/-]/g,'').replace(/ة/g,'ه');
  const hints=[
    'اسم الأداة والمدة أو عدد الأرصدة|Tool, term or credits',
    'الخطة والمدة وعدد الأجهزة|Plan, term and devices',
    'الدولة، السيرفر والكمية، بدون بيانات دخول|Country, server and amount. No credentials',
    'المنصة وبلد الحساب والمدة|Platform, country and duration',
    'بلد المتجر وقيمة البطاقة والعملة|Store country, amount and currency',
    'بلد الحساب والكمية أو المدة|Account country, quantity or term',
    'نظام التشغيل والمدة وعدد الأجهزة|OS, term and devices',
    'الإصدار وعدد الأجهزة|Edition and devices',
    'المساحة والمدة|Storage and duration',
    'المواصفات والمدة|Specifications and duration',
    'عدد المستخدمين والمدة|Users and duration'
  ];
  const aliases=['شات جي بي تي جيميني كلود','كانفا ادوبي كاب كات','ببجي فري فاير روبلوكس فورتنايت','ماين كرافت جيم باس بلايستيشن','ستيم ابل جوجل بلاي امازون','تيك توك تيليجرام ديسكورد','انتي فيروس','ويندوز اوفيس','جوجل درايف','دومين سيرفر','ايميل','كورسيرا يوديمي','شاهد ديزني','سبوتيفاي انغامي','تسويق تجارة الكترونية','برمجة مطورين'];
  const synonyms={'ببجي':'PUBG','فري فاير':'Free Fire','فورتنايت':'Fortnite','روبلوكس':'Roblox','ماين كرافت':'Minecraft','شاهد':'Shahid','كانفا':'Canva','سبوتيفاي':'Spotify','ستيم':'Steam','ويندوز':'Windows','اوفيس':'Office','تيك توك':'TikTok','شات جي بي تي':'ChatGPT','كلود':'Claude','جيميني':'Gemini','كاب كات':'CapCut','بلايستيشن':'PlayStation','يوتيوب':'YouTube','اكس بوكس':'Xbox','ديسكورد':'Discord','تيليجرام':'Telegram','ادوبي':'Adobe','ديزني':'Disney'};
  function services(i){
    const g=groups[i];
    const links=g[1].split(' ').filter(Boolean).map(id=>window.MasterCatalog?.getProduct(id))
      .filter(p=>p&&!p.redirectTo&&!p.hidden).map(p=>({id:p.id,key:p.id,name:p.name}));
    const requests=g[2].split(';').map((name,j)=>({name,key:'quote-'+j}));
    return [...links,...requests];
  }
  function sync(){
    const item=picker.selectedOptions[0],link=by('ds-existing');
    if(!item)return;
    drafts[active].item=item.value;
    link.hidden=!item.dataset.id;
    if(!link.hidden){
      link.href='/products/'+encodeURIComponent(item.dataset.id)+'.html';
      link.textContent=t('عرض الباقات والتوفر ↗|View plans and availability ↗');
    }else link.removeAttribute('href');
    by('ds-note').textContent=t(groups[active][0]);
    by('ds-submit').textContent=t('استفسر على واتساب ↗|Ask on WhatsApp ↗');
  }
  function selectGroup(i,filter=''){
    active=i;
    Array.from(grid.children).forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.dataset.group===i)));
    const all=services(i),matches=all.filter(p=>norm(p.name+' '+p.key).includes(filter));
    const items=matches.length?matches:all;
    items.push({key:'other',name:'خدمة أخرى|Other service'});
    picker.replaceChildren(...items.map(p=>{
      const o=new Option(t(p.name)+(p.id?'':t(' — استعلام| — inquiry')),p.key);
      if(p.id)o.dataset.id=p.id;
      return o;
    }));
    if(items.some(p=>p.key===drafts[i].item))picker.value=drafts[i].item;
    details.value=drafts[i].details;
    details.placeholder=t(hints[i]||'الخطة والمدة والكمية المطلوبة|Plan, duration and quantity');
    form.hidden=false;
    sync();
  }
  function draw(){
    const key=Object.keys(synonyms).find(k=>norm(k)===norm(search.value));
    const term=norm(key?synonyms[key]:search.value);
    const buttons=[];
    groups.forEach(([title,ids,extras,path],i)=>{
      const keywords=[title,aliases[i],extras,ids,...services(i).map(p=>p.name)].join('|');
      if(term&&!norm(keywords).includes(term))return;
      const btn=document.createElement('button');
      btn.type='button';btn.dataset.group=i;
      btn.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
      btn.append(t(title));
      btn.onclick=()=>{selectGroup(i,term);if(form.getBoundingClientRect().bottom>window.innerHeight)form.scrollIntoView({block:'nearest'})};
      buttons.push(btn);
    });
    grid.replaceChildren(...buttons);
    by('ds-empty').hidden=!!buttons.length;
    form.hidden=!buttons.length;
    if(buttons.length)selectGroup(buttons.some(b=>+b.dataset.group===active)?active:+buttons[0].dataset.group,term);
  }
  function render(){
    lang=(window.MasterLocale?.getState()?.language||document.documentElement.lang)==='ar'?0:1;
    root.dir=lang?'ltr':'rtl';
    by('ds-title').textContent=t('دليل الخدمات · ١٦ قسم|Explore 16 departments');
    if(by('ds-jump')){
      by('ds-jump').textContent=t('كل الخدمات والشحن|Services & top-ups');
      by('ds-jump').hidden=false;
    }
    by('ds-bulk').textContent=t('طلبات الجملة ←|Wholesale →');
    by('ds-label').textContent=t('اختار الخدمة|Select a service');
    by('ds-extra').textContent=t('تفاصيل الطلب|Request details');
    by('ds-empty').textContent=t('مفيش نتيجة. جرّب اسم تاني أو امسح البحث.|No match. Try another name or clear the search.');
    search.placeholder=t('ابحث عن قسم أو منتج مثل PUBG أو Canva|Search departments or products, e.g. PUBG or Canva');
    search.setAttribute('aria-label',search.placeholder);
    by('ds-help').textContent=t('الاستعلام عن السعر والتوفر فقط. راجع الرسالة قبل إرسالها ولا تكتب كلمات مرور أو أكواد.|Quotes only. Review the message before sending. Never include passwords or codes.');
    root.hidden=false;
    draw();
  }
  search.oninput=draw;
  details.oninput=()=>drafts[active].details=details.value;
  picker.onchange=sync;
  form.onsubmit=e=>{
    e.preventDefault();
    const item=picker.selectedOptions[0];
    if(!item||form.hidden)return;
    const msg=['MASTER STORE',t('استعلام عن السعر والتوفر|Price and availability inquiry'),t(groups[active][0]),item.textContent,details.value.trim()].join('\n');
    window.open('https://wa.me/201500950624?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  };
  document.addEventListener('masterstore:localechange',render);
  render();
})();