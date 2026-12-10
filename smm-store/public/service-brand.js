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
 window.SMMServiceBrand={icon,platformName,platformAliases,duration,refill,audienceValue,describeService,displayQuantity,quote,priceLabel,quality:key=>levels[key]||'قياسية'};
})();

