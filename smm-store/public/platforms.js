(async()=>{
 const {t,pair,locale}=window.SMMText;
 const {icon,platformName}=window.SMMServiceBrand;
 const list=document.getElementById('platform-directory');
 try{
  const response=await fetch('/api/catalog');
  if(!response.ok)throw Error('catalog');
  const data=await response.json(), counts=new Map();
  for(const service of data.services)counts.set(service.platform,(counts.get(service.platform)||0)+1);
  const formatter=new Intl.NumberFormat(locale);
  for(const [platform,total] of counts){
   const link=document.createElement('a');link.className='card quick-link';link.href='/services?platform='+encodeURIComponent(platform);
   const name=document.createElement('strong');name.textContent=platformName(platform);
   const count=document.createElement('span');count.textContent=formatter.format(total)+pair(' خدمة',' services');link.append(icon(platform),name,count);list.append(link);
  }
 }catch{list.textContent=t('تعذّر تحميل المنصات. افتح كتالوج الخدمات وحاول تاني.');}
})();

