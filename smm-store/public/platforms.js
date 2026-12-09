(async()=>{
 const list=document.getElementById('platform-directory');
 try{
  const response=await fetch('/api/catalog');
  if(!response.ok)throw Error('catalog');
  const data=await response.json(), counts=new Map();
  for(const service of data.services)counts.set(service.platform,(counts.get(service.platform)||0)+1);
  const formatter=new Intl.NumberFormat('ar-EG');
  for(const [platform,total] of counts){
   const link=document.createElement('a');link.className='card quick-link';link.href='/services?platform='+encodeURIComponent(platform);
   const name=document.createElement('strong');name.textContent=platform;
   const count=document.createElement('span');count.textContent=formatter.format(total)+' خدمة';link.append(window.SMMServiceBrand.icon(platform),name,count);list.append(link);
  }
 }catch{list.textContent='تعذّر تحميل المنصات. افتح كتالوج الخدمات وحاول تاني.';}
})();
