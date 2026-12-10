(() => {
 const platforms={Facebook:'facebook',Instagram:'instagram',TikTok:'tiktok',YouTube:'youtube',Telegram:'telegram',X:'x',Spotify:'spotify',Twitch:'twitch',Threads:'threads',SoundCloud:'soundcloud',Pinterest:'pinterest',Reddit:'reddit'};
 const levels={standard:'قياسية',high:'عالية',premium:'ممتازة',economy:'اقتصادية'};
 const {t,pair,locale}=window.SMMText;
 const platformAliases={Instagram:'إنستجرام انستجرام انستغرام انستا',TikTok:'تيك توك تيكتوك',Facebook:'فيسبوك فيس بوك',YouTube:'يوتيوب',Telegram:'تيليجرام تليجرام',X:'إكس تويتر اكس',Spotify:'سبوتيفاي',Twitch:'تويتش',Threads:'ثريدز',Pinterest:'بنترست',Reddit:'ريديت',SoundCloud:'ساوند كلاود'};
 const arabicPlatforms={...Object.fromEntries(Object.entries(platformAliases).map(([id,aliases])=>[id,aliases.split(' ')[0]])),TikTok:'تيك توك',SoundCloud:'ساوند كلاود'};
 const platformName=platform=>pair(arabicPlatforms[platform]||platform,platform);
 const number=new Intl.NumberFormat(locale);
 function icon(platform){
  if(platforms[platform]){
   const image=document.createElement('img');
   image.className='platform-logo';image.src='/social/'+platforms[platform]+'.webp';image.width=32;image.height=32;image.alt='';image.loading='lazy';
   return image;
  }
  const glyph=document.createElement('span');glyph.className='platform-glyph';glyph.textContent=platform?.slice(0,2)||'+';glyph.setAttribute('aria-hidden','true');return glyph;
 }
 function duration(minutes){
  if(!Number.isFinite(minutes)||minutes<1)return pair('يُحدد بعد المراجعة','Estimated after review');
  if(minutes>=1440){
   const days=Math.floor(minutes/1440),hours=Math.round((minutes%1440)/60);
   if(hours===24)return pair('حوالي ','About ')+number.format(days+1)+pair(' يوم',' days');
   return pair('حوالي ','About ')+number.format(days)+pair(' يوم',' days')+(hours?pair(' و',' and ')+number.format(hours)+pair(' ساعة',' hr'):'');
  }
  if(minutes>=60){
   const hours=Math.floor(minutes/60),remaining=minutes%60;
   return pair('حوالي ','About ')+number.format(hours)+pair(' ساعة',' hr')+(remaining?pair(' و',' and ')+number.format(remaining)+pair(' دقيقة',' min'):'');
  }
  return pair('حوالي ','About ')+number.format(minutes)+pair(' دقيقة',' min');
 }
 function refill(details={}){
  if(details.refill===false)return t('بدون إعادة تعبئة');
  if(details.refill!==true)return null;
  if(details.lifetime)return t('إعادة تعبئة مدى الحياة');
  if(details.refillDays)return pair('إعادة تعبئة ','Refill for ')+number.format(details.refillDays)+pair(' يوم',' days');
  return t('إعادة تعبئة');
 }
 const regionNames=new Intl.DisplayNames([locale],{type:'region',fallback:'none'});
 const audienceCountries=[
  ['EG',/\begypt(?:ian)?\b|مصر/iu],['SA',/\bsaudi(?: arabia| arabian)?\b|السعودية/iu],
  ['AE',/\b(?:uae|united arab emirates|emirati)\b|الإمارات/iu],['OM',/\boman(?:i)?\b|عمان|عُمان/iu],
  ['QA',/\bqatar(?:i)?\b|قطر/iu],['KW',/\bkuwait(?:i)?\b|الكويت/iu],
  ['JO',/\bjordan(?:ian)?\b|الأردن/iu],['IQ',/\biraq(?:i)?\b|العراق/iu],
  ['MA',/\bmorocc(?:o|an)\b|المغرب/iu],['DZ',/\balgeria(?:n)?\b|الجزائر/iu],
  ['US',/\b(?:usa|united states)\b|الولايات المتحدة/iu],['GB',/\b(?:uk|united kingdom)\b|بريطانيا/iu],
  ['FR',/\bfrance\b|فرنسا/iu],['DE',/\bgermany\b|ألمانيا/iu],['DK',/\bdenmark\b|الدنمارك/iu],
  ['TR',/\b(?:turkey|türkiye)\b|تركيا/iu],['IN',/\bindia(?:n)?\b|الهند/iu],
  ['BR',/\bbrazil(?:ian)?\b|البرازيل/iu],['PK',/\bpakistan(?:i)?\b|باكستان/iu],
  ['ID',/\bindonesia(?:n)?\b|إندونيسيا/iu],['NG',/\bnigeria(?:n)?\b|نيجيريا/iu]
 ];
 function audience(name=''){
  const text=name.normalize('NFKC');
  if(/\b(?:arab countries|arabic countries|arab audience)\b|دول عربية/iu.test(text))return 'دول عربية';
  const flags=text.match(/\p{Regional_Indicator}{2}/gu)||[];
  const codes=new Set(flags.map(flag=>Array.from(flag,c=>String.fromCharCode(c.codePointAt(0)-0x1F1E6+65)).join('')));
  for(const [code,pattern] of audienceCountries)if(pattern.test(text))codes.add(code);
  const countries=[...codes].filter(code=>code!=='ZZ').map(code=>regionNames.of(code)).filter(Boolean);
  if(countries.length)return countries.join('، ');
  if(/\b(?:worldwide|global|world\s*wide|ww)\b|عالمي/iu.test(text))return 'جمهور عالمي';
  if(/\b(?:europe|european|eu)\b|أوروبا/iu.test(text))return 'أوروبا';
  if(/\b(?:mixed|mix|random)\s+(?:audience|followers|members|viewers)\b|\b(?:global|country|countries)\s+mix\b|جمهور عشوائي/iu.test(text))return '🌐';
  return 'بدون تحديد دولة';
 }

 // Translate catalog terminology while preserving the original service and its specifications.
 const titleTerms=[
  [/\b(?:life\s*time|lifetime)\s+guarantee\b/gi,'ضمان مدى الحياة'],
  [/\b(\d+)\s*days?\s+guarantee\b/gi,'ضمان $1 يوم'],
  [/\bno\s+guarantee\b/gi,'بدون ضمان'],
  [/\binstagram\s+real\s+followers\b/gi,'متابعون حقيقيون لإنستجرام'],
  [/\bfacebook\s+(page\s*(?:\/|or)\s*profile|page|profile)\s+followers\b/gi,(_,target)=>'متابعون '+(/^page$/i.test(target)?'لصفحة':/^profile$/i.test(target)?'لملف شخصي':'لصفحة أو ملف شخصي')+' على فيسبوك'],
  [/\bfacebook\s+story\s+react(?:ions?)?\b/gi,'تفاعل مع قصص فيسبوك'],
  [/\btelegram\s+channel\s+members\b/gi,'أعضاء لقناة تيليجرام'],
  [/\b(instagram|facebook|tiktok|youtube|telegram)\s+(followers?|likes?|views?|comments?|subscribers?|members?|shares?|saves?)\b/gi,(_,platform,type)=>{
   const labels={follower:'متابعون',like:'إعجابات',view:'مشاهدات',comment:'تعليقات',subscriber:'مشتركون',member:'أعضاء',share:'مشاركات',save:'عمليات حفظ'};
   return labels[type.toLowerCase().replace(/s$/,'')]+' على '+platformName(Object.keys(arabicPlatforms).find(key=>key.toLowerCase()===platform.toLowerCase()));
  }],
  [/\b(?:life\s*time|lifetime)\s+refill\b/gi,'إعادة تعبئة مدى الحياة'],
  [/\b(\d+)\s*(?:days?|d)\s+refill\b/gi,'إعادة تعبئة $1 يوم'],
  [/\brefill\s+(\d+)\s*(?:days?|d)\b/gi,'إعادة تعبئة $1 يوم'],
  [/\b(?:no|without)\s+refill\b/gi,'بدون إعادة تعبئة'],
  [/\brefill[\s-]*button\s+active\b/gi,'زر إعادة التعبئة متاح'],
  [/\brefill[\s-]*available\b/gi,'إعادة التعبئة متاحة'],
  [/\b(?:non[\s-]?drop|no\s+drop|drop[\s-]?free)\b/gi,'بدون نقص'],
  [/\blow\s+drop\b/gi,'نقص قليل'],
  [/\bprofile\s+visits?\b/gi,'زيارات الملف الشخصي'],
  [/\b(?:story|stories)\s+views?\b/gi,'مشاهدات القصص'],
  [/\breel\s*\/\s*video\b/gi,'ريلز أو فيديو'],
  [/\b(?:all\s+links|any\s+link)\b/gi,'كل أنواع الروابط'],
  [/\b(?:old|aged)\s+accounts?\b/gi,'حسابات قديمة'],
  [/\b(?:new|fresh)\s+accounts?\b/gi,'حسابات جديدة'],
  [/\b(?:h\.?q\.?|high\s+quality)\b/gi,'جودة عالية'],
  [/\b(?:lq|low\s+quality)\b/gi,'جودة منخفضة'],
  [/\b(?:start(?:\s+time)?|starts\s+in)\s*[:=-]?\s*(\d+(?:\s*[-–]\s*\d+)?)\s*(?:h|hrs?|hours?)\b/gi,'يبدأ خلال $1 ساعة'],
  [/\b(?:start(?:\s+time)?|starts\s+in)\s*[:=-]?\s*(\d+(?:\s*[-–]\s*\d+)?)\s*(?:m|min|minutes?)\b/gi,'يبدأ خلال $1 دقيقة'],
  [/(\d(?:[\d.,– -]*\d)?\s*[km]?)\s*(?:\/(?:day|d)\b|per\s+day\b)/gi,'$1 يوميًا'],
  [/(\d)\s*k\b/gi,'$1 ألف'],[/(\d)\s*m\b/gi,'$1 مليون'],
  [/\b(\d+)\s*days?\b/gi,'$1 يوم'],[/\b(\d+)\s*hours?\b/gi,'$1 ساعة'],
  [/\b(\d+)\s*seconds?\b/gi,'$1 ثانية'],
  [/\b(?:max(?:imum)?\s+unlimited|unlimited)\b/gi,'بلا حد'],
  [/\bengagement\s+packages?\b/gi,'باقة تفاعل'],
  [/\b(?:facebook|fb)\b/gi,'فيسبوك'],[/\b(?:instagram|insta|ig)\b/gi,'إنستجرام'],
  [/\b(?:tik\s*tok|tt)\b/gi,'تيك توك'],[/\b(?:you\s*tube|yt)\b/gi,'يوتيوب'],
  [/\b(?:telegram|tg)\b/gi,'تيليجرام'],[/\btwitter\b/gi,'إكس'],[/\bspotify\b/gi,'سبوتيفاي'],
  [/\bmax(?:imum)?\b/gi,'بحد أقصى'],[/\bmin(?:imum)?\b/gi,'بحد أدنى'],
  [/\bfollowers?\b/gi,'متابعين'],[/\bsubscribers?\b/gi,'مشتركين'],[/\bmembers?\b/gi,'أعضاء'],
  [/\b(?:views?|impressions?)\b/gi,'مشاهدات'],[/\b(?:plays?|streams?)\b/gi,'تشغيلات'],[/\breach\b/gi,'وصول'],
  [/\blikes?\b/gi,'إعجابات'],[/\b(?:reactions?|react|engagement)\b/gi,'تفاعل'],
  [/\bcomments?\b/gi,'تعليقات'],[/\brepl(?:y|ies)\b/gi,'ردود'],
  [/\b(?:shares?|reposts?)\b/gi,'مشاركات'],[/\bsaves?\b/gi,'عمليات حفظ'],
  [/\btraffic\b/gi,'زيارات'],[/\bclicks?\b/gi,'نقرات'],
  [/\bpages?\b/gi,'صفحة'],[/\bprofiles?\b/gi,'ملف شخصي'],[/\bchannels?\b/gi,'قناة'],
  [/\bposts?\b/gi,'منشور'],[/\b(?:story|stories)\b/gi,'قصة'],[/\breels?\b/gi,'ريلز'],
  [/\bvideos?\b/gi,'فيديو'],[/\btweets?\b/gi,'تغريدة'],[/\bcustom\b/gi,'مخصص'],
  [/\b(?:instant|immediate)\b/gi,'بداية فورية'],[/\b(?:fast(?:er|est)?|high\s+speed)\b/gi,'سريع'],
  [/\bslow\b/gi,'بطيء'],[/\bretention\b/gi,'مدة المشاهدة'],[/\b(?:life\s*time|lifetime)\b/gi,'مدى الحياة'],
  [/\brefill\b/gi,'إعادة تعبئة'],[/\b(?:real|genuine)\b/gi,'حقيقي'],[/\borganic\b/gi,'عضوي'],
  [/\b(?:worldwide|global)\b/gi,'عالمي'],[/\b(?:arab(?:ic)?|mena)\b/gi,'عربي'],
  [/\b(?:mixed|mix|random)\b/gi,'مختلط'],[/\b(?:premium|vip)\b/gi,'مميز'],
  [/\bstandard\b/gi,'قياسي'],[/\b(?:cheapest|cheap)\b/gi,'اقتصادي'],[/\bnew\b/gi,'جديد'],
  [/\b(?:bot\s+start|start\s+bot)\b/gi,'تشغيل البوت'],[/\bcancel\s+button\b/gi,'زر إلغاء'],
  [/\b(?:sad|love|angry|wow|haha|care)\b/gi,reaction=>({sad:'حزين',love:'أحببته',angry:'غاضب',wow:'أدهشني',haha:'أضحكني',care:'أدعمه'})[reaction.toLowerCase()]],
  [/\bor\b/gi,'أو']
 ];
 function serviceName(name=''){
  if(locale==='en-US')return name;
  let title=name.normalize('NFKC');
  for(const [code,pattern] of audienceCountries){
   const country=regionNames.of(code);
   if(country)title=title.replace(pattern,country);
  }
  for(const [pattern,translation] of titleTerms)title=title.replace(pattern,translation);
  return title.replace(/\s{2,}/g,' ').trim();
 }
 function audienceValue(name){
  const label=audience(name);
  const value=document.createElement('span');
  value.textContent=t(label);
  if(label==='🌐'){
   value.setAttribute('role','img');
   value.setAttribute('aria-label',t('جمهور عشوائي'));
   value.title=t('جمهور عشوائي');
  }
  return value;
 }
 const describeServiceText=name=>{
  if(/follower|subscri|\bmembers?\b|متابع/i.test(name))return ['زيادة عدد المتابعين أو المشتركين على المنصة المختارة.','استخدم رابط الحساب أو القناة العامة المستهدفة.'];
  if(/view|play|impression|watch|reach|مشاهد/i.test(name))return ['خدمة مشاهدات أو وصول للمحتوى حسب اسم الباقة.','استخدم رابط الفيديو أو المنشور العام المطلوب.'];
  if(/like|comment|share|save|react|repost|إعجاب|تعليق/i.test(name))return ['خدمة تفاعل للمنشور حسب نوع الباقة.','استخدم رابط المنشور أو الفيديو العام المستهدف.'];
  return ['الخدمة بتتنفّذ حسب الباقة ومعرّف الخدمة الظاهرين هنا.','استخدم الرابط العام المطلوب في اسم الباقة من نفس المنصة.'];
 };
 const describeService=name=>describeServiceText(name).map(t);
 const displayQuantity=service=>Math.min(service.max,Math.max(1000,service.min));
 const quote=(service,amount)=>Math.ceil((service.saleUnits??service.units*2.5)*amount/1000)/10000;
 function priceLabel(service){
  return service.min===1&&service.max===1?pair('سعر الباقة','Package price'):pair('المبلغ لكل ','Price per ')+number.format(displayQuantity(service));
 }
 window.SMMServiceBrand={icon,serviceName,platformName,platformAliases,duration,refill,audienceValue,describeService,displayQuantity,quote,priceLabel,quality:key=>levels[key]||'قياسية'};
})();

