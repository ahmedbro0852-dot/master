// Quote requests are separate from paid catalog items and never create orders.
(()=>{
  const $=key=>document.getElementById('ds-'+key);
  const root=document.getElementById('digital-services');
  if(!root || !$('form'))return;
  const groups=[
    ['شرائح السفر|Travel eSIM','M5 2h10l4 4v16H5zM9 11h6v7H9z',
      ['الدولة|Destination','السعودية|Saudi Arabia','الإمارات|UAE','تركيا|Turkey','أوروبا|Europe','وجهة أخرى|Other destination'],
      ['حجم البيانات|Data','1 GB','3 GB','5 GB','10 GB','20 GB','50 GB'],
      ['الوجهة وعدد أيام السفر|Destination and trip length','مثال، السعودية ٧ أيام|e.g. Saudi Arabia, 7 days']],
    ['الحماية وVPN|Security & VPN','M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
      ['الخدمة|Service','VPN','مكافحة الفيروسات|Antivirus','حماية وVPN|Antivirus and VPN'],
      ['المدة|Duration','شهر|1 month','٣ شهور|3 months','سنة|1 year'],
      ['النظام وعدد الأجهزة|OS and devices','مثال، جهازين أندرويد|e.g. 2 Android devices'],['avast-premium','Avast Premium + VPN']],
    ['الاستضافة|Hosting','M3 3h18v7H3zM3 14h18v7H3zM7 6h1M7 17h1',
      ['نوع الاستضافة|Hosting type','WordPress','VPS','موقع إلكتروني|Website','بوت تيليجرام|Telegram bot'],
      ['المدة|Duration','شهر|1 month','٣ شهور|3 months','سنة|1 year'],
      ['المواصفات المطلوبة|Requirements','مثال، ذاكرة ٤ جيجا|e.g. 4 GB RAM'],['hostinger','Hostinger Unlimited']],
    ['بريد الشركات|Business email','M2 4h20v16H2zM2 5l10 8L22 5',
      ['المساحة لكل بريد|Storage per mailbox','1 GB','5 GB','10 GB','25 GB'],
      ['الدومين|Domain','عندي دومين|I have a domain','محتاج دومين|I need a domain'],
      ['عدد الحسابات والمدة|Mailboxes and duration','مثال، ٥ حسابات لمدة سنة|e.g. 5 mailboxes for 1 year']],
    ['الألعاب والشحن|Games & top-ups','M7 6h10q4 0 5 12-1 4-6-2H8q-5 6-6 2Q3 6 7 6ZM6 11h4m-2-2v4m7-2h.1m2 2h.1',
      ['المنتج|Product','PUBG Mobile','Free Fire','Mobile Legends','Steam','PlayStation','Xbox','شحن موبايل|Mobile credit','باقة إنترنت|Mobile data','تطبيق آخر|Other app'],
      ['الدولة أو منطقة الحساب|Country or account region','مصر|Egypt','السعودية|Saudi Arabia','الإمارات|UAE','أمريكا|USA','منطقة أخرى|Other region'],
      ['الفئة أو الشبكة والكمية|Pack, operator or quantity','مثال، ٣٢٥ شدة أو فودافون ١٠٠ ج|e.g. 325 UC or Vodafone EGP 100']]
  ];
  let active=0,lang=0;
  const drafts=groups.map(()=>[0,0,'']);
  const t=s=>s.split('|')[lang]||s.split('|')[0];
  function render(){
    lang=(window.MasterLocale?.getState()?.language||document.documentElement.lang)==='ar'?0:1;
    root.dir=lang?'ltr':'rtl';
    $('title').textContent=t('الخدمات الرقمية والشحن|Digital services and top-ups');
    $('jump').textContent=t('شرائح eSIM والشحن|eSIM and top-ups');
    $('bulk').textContent=t('طلب جملة ←|Wholesale →');
    $('groups').replaceChildren(...groups.map(([title,path],i)=>{
      const btn=document.createElement('button');
      btn.type='button';btn.setAttribute('aria-pressed',String(i===active));
      btn.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
      btn.append(t(title));
      btn.onclick=()=>{active=i;render();$('groups').children[i].focus({preventScroll:true})};
      return btn;
    }));
    const group=groups[active],draft=drafts[active];
    $('note').textContent=t('استعلام عن السعر والتوفر|Price and availability inquiry');
    $('existing').hidden=!group[5];
    if(group[5]){
      $('existing').href='/products/'+group[5][0]+'.html';
      $('existing').textContent=t('تفاصيل |View ')+group[5][1]+' ↗';
    }
    $('fields').replaceChildren(...group.slice(2,5).map(([label,...items],i)=>{
      const field=document.createElement(i===2?'input':'select'),wrap=document.createElement('label');
      if(i===2){
        field.required=true;field.maxLength=100;field.pattern='.*\\S.*';field.dir='auto';
        field.placeholder=t(items[0]);field.value=draft[i];
        field.oninput=()=>draft[i]=field.value;
      }else{
        items.forEach(v=>field.add(new Option(t(v))));
        field.selectedIndex=draft[i];field.onchange=()=>draft[i]=field.selectedIndex;
      }
      wrap.append(t(label),field);return wrap;
    }));
    $('help').textContent=t('هتراجع الرسالة على واتساب قبل إرسالها. بدون دفع أو حجز. ما تكتبش بيانات الدخول.|Review the message in WhatsApp. No payment or reservation. Never include login details.');
    $('submit').textContent=t('اطلب عرض سعر على واتساب ↗|Get a WhatsApp quote ↗');
    root.hidden=$('jump').hidden=false;
  }
  $('form').onsubmit=e=>{
    e.preventDefault();
    const group=groups[active];
    const lines=Array.from($('fields').querySelectorAll('select,input'),(field,i)=>t(group[i+2][0])+' — '+field.value.trim());
    const msg=['MASTER STORE',t('طلب سعر وتوفر — |Quote request — ')+t(group[0]),...lines].join('\n');
    window.open('https://wa.me/201500950624?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  };
  document.addEventListener('masterstore:localechange',render);
  render();
})();