(() => {
 const platforms={Facebook:'facebook',Instagram:'instagram',TikTok:'tiktok',YouTube:'youtube',Telegram:'telegram',X:'x',Spotify:'spotify',Twitch:'twitch',Threads:'threads',SoundCloud:'soundcloud',Pinterest:'pinterest',Reddit:'reddit'};
 const levels={standard:'قياسية',high:'عالية',premium:'ممتازة',economy:'اقتصادية'};
 const number=new Intl.NumberFormat('ar-EG');
 function icon(platform){
  if(platforms[platform]){
   const image=document.createElement('img');
   image.className='platform-logo';image.src='/social/'+platforms[platform]+'.webp';image.width=32;image.height=32;image.alt='';image.loading='lazy';
   return image;
  }
  const glyph=document.createElement('span');glyph.className='platform-glyph';glyph.textContent=platform?.slice(0,2)||'+';glyph.setAttribute('aria-hidden','true');return glyph;
 }
 function duration(minutes){
  if(!Number.isFinite(minutes)||minutes<1)return 'يُحدد بعد المراجعة';
  if(minutes>=1440){
   const days=Math.floor(minutes/1440),hours=Math.round((minutes%1440)/60);
   if(hours===24)return 'حوالي '+number.format(days+1)+' يوم';
   return 'حوالي '+number.format(days)+' يوم'+(hours?' و'+number.format(hours)+' ساعة':'');
  }
  if(minutes>=60){
   const hours=Math.floor(minutes/60),remaining=minutes%60;
   return 'حوالي '+number.format(hours)+' ساعة'+(remaining?' و'+number.format(remaining)+' دقيقة':'');
  }
  return 'حوالي '+number.format(minutes)+' دقيقة';
 }
 function refill(details={},compact=false){
  if(details.refill===false)return 'غير متاحة';
  if(details.refill!==true)return compact?'تحتاج تأكيد':'تحتاج تأكيد حسب شروط الخدمة';
  if(details.lifetime)return 'متاحة مدى الحياة حسب شروط الباقة';
  if(details.refillDays)return 'متاحة · '+number.format(details.refillDays)+' يوم';
  return compact?'متاحة':'متاحة حسب شروط الباقة';
 }
 const displayQuantity=service=>Math.min(service.max,Math.max(1000,service.min));
 const quote=(service,amount)=>Math.ceil((service.saleUnits??service.units*2.5)*amount/1000)/10000;
 function priceLabel(service){
  return service.min===1&&service.max===1?'سعر الباقة':'المبلغ لكل '+number.format(displayQuantity(service));
 }
 window.SMMServiceBrand={icon,duration,refill,displayQuantity,quote,priceLabel,quality:key=>levels[key]||'قياسية'};
})();
