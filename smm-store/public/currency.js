(() => {
  const {locale,t,pair}=window.SMMText;
  const localCurrencies=new Intl.DisplayNames([locale],{type:"currency"});
  const units = {
    EGP: 'الجنيه المصري', USD: 'الدولار الأمريكي', SAR: 'الريال السعودي',
    AED: 'الدرهم الإماراتي', OMR: 'الريال العُماني', QAR: 'الريال القطري',
    KWD: 'الدينار الكويتي', BHD: 'الدينار البحريني', JOD: 'الدينار الأردني',
    EUR: 'اليورو', GBP: 'الجنيه الإسترليني'
  };
  const select = document.getElementById('store-currency');
  const flag = document.getElementById('store-currency-flag');
  const optionFlags = {EGP:'🇪🇬', USD:'🇺🇸'};
  const flagCountries = {EGP:'eg', USD:'us', SAR:'sa', JOD:'jo'};
  const rateStatus = document.getElementById('currency-status');
  const key = 'master-smm-display-currency';
  const cacheKey = 'master-smm-fx-cache-v1';
  const cacheLife = 36 * 60 * 60 * 1000;
  const maxAge = 72 * 60 * 60 * 1000;
  const formatters = new Map();
  let active = 'EGP', rates = { USD: 1 }, sourceTime = 0, cacheTime = 0, updateFailed = false;

  function read(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function save(key,value) {
    try { localStorage.setItem(key,value); } catch {}
  }
  const saved = read(key);
  if (Object.hasOwn(units,saved)) active=saved;

  function verifiedRates(table) {
    const entries=Object.keys(units).map(code=>[code,Number(table?.[code])]);
    if(entries.some(([,rate])=>!Number.isFinite(rate)||rate<=0) || Number(table.USD)!==1)return null;
    return Object.fromEntries(entries);
  }
  try {
    const savedRates=JSON.parse(read(cacheKey));
    if(savedRates&&Date.now()-savedRates.cacheTime<maxAge&&Date.now()-savedRates.sourceTime<maxAge){
      const table=verifiedRates(savedRates.rates);
      if(table){rates=table;sourceTime=savedRates.sourceTime;cacheTime=savedRates.cacheTime;}
    }
  } catch {}

  function displayCode() { return rates[active] ? active : 'USD'; }
  function formatUSD(base) {
    if(!Number.isFinite(base))return '—';
    const code=displayCode(),value=base*rates[code];
    const precision=code==='USD'||Math.abs(value)<0.01?5:undefined;
    const id=code+(precision?'small':'');
    if(!formatters.has(id)){
      const opts={style:'currency',currency:code};
      if(precision)opts.maximumFractionDigits=precision;
      formatters.set(id,new Intl.NumberFormat(locale,opts));
    }
    return formatters.get(id).format(value);
  }
  const formatBase=amount=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:5}).format(amount);

  function updateFlag(image, code) {
    if(!image)return;
    const country=flagCountries[code];
    image.hidden=!country;
    if(country)image.src='/flags/'+country+'.svg';
    else image.removeAttribute('src');
  }

  function announce() {
    if(select)for(const option of select.options){
      const code=option.value;
      option.textContent=[code===active?null:optionFlags[code],pair(units[code],localCurrencies.of(code))+' · '+code].filter(Boolean).join(' ');
    }
    updateFlag(flag,active);
    if(rateStatus){
      if(active==='USD')rateStatus.textContent=t('عرض الأسعار بالدولار الأمريكي.');
      else if(!rates[active])rateStatus.textContent=t(updateFailed?'تعذّر تحديث أسعار الصرف. السعر المعروض بالدولار.':'جاري تحميل سعر الصرف؛ السعر المعروض مؤقتًا بالدولار.');
      else rateStatus.textContent=pair('التحويل تقديري · تحديث ','Estimated exchange rate · updated ')+new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Cairo'}).format(sourceTime);
    }
    document.dispatchEvent(new Event('smm:currency'));
  }
  window.SMMCurrency={formatUSD,formatBase,displayCode,updateFlag};
  if(select){
    select.replaceChildren(...Object.entries(units).map(([code,name])=>new Option(name+' · '+code,code)));
    select.value=active;
    select.addEventListener('change',()=>{
      if(!Object.hasOwn(units,select.value))return;
      active=select.value;save(key,active);announce();
    });
  }

  async function updateRates() {
    if(cacheTime&&Date.now()-cacheTime<cacheLife)return;
    try{
      const response=await fetch('https://open.er-api.com/v6/latest/USD',{credentials:'omit',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw Error('currency source');
      const data=await response.json();
      const table=verifiedRates(data.rates),timestamp=Number(data.time_last_update_unix)*1000;
      if(data.result!=='success'||data.base_code!=='USD'||!table||!Number.isFinite(timestamp)||timestamp<=0||Date.now()-timestamp>maxAge||timestamp-Date.now()>3600000)throw Error('currency data');
      rates=table;sourceTime=timestamp;cacheTime=Date.now();
      save(cacheKey,JSON.stringify({rates,sourceTime,cacheTime}));
    }catch{updateFailed=true;}
    announce();
  }
  announce();
  updateRates();
})();
