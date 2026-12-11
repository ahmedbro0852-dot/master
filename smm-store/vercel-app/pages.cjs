const fs = require('node:fs');
const paymentBrands=require('./payment-brands.json');

const routes = {
  'top': '/', platforms: '/platforms', services: '/services', 'my-orders': '/orders',
  'customer-tools': '/account', topup: '/add-funds', refill: '/refill',
  support: '/support', 'request-history': '/requests', instructions: '/instructions',
  policies: '/policies', help: '/faq'
};

module.exports = function writePages(source) {
  const main = source.match(/<main id="top" class="wrap">([\s\S]*?)<\/main>/);
  if (!main) throw Error('Store page template is missing its main region');
  const sections = {};
  // The order form has its own summary section, so split the top-level regions by their indentation.
  const top = [...main[1].matchAll(/^    <section (?:id="([^"]+)"|class="(hero)")/gm)];
  for(const [index,match] of top.entries())sections[match[1]||match[2]]=main[1].slice(match.index,top[index+1]?.index??main[1].length).trim();
  for(const name of ['hero','platforms','services','my-orders','customer-tools','instructions','policies','help'])if(!sections[name])throw Error('Missing '+name+' section');

  const article = id => {
    const found=sections['customer-tools'].match(new RegExp('<article id="'+id+'"[\\s\\S]*?<\\/article>'));
    if(!found)throw Error('Missing '+id+' form');
    return found[0];
  };
  const label=(title,note)=>'<header class="page-intro"><a href="/">الرئيسية</a><h1>'+title+'</h1><p>'+note+'</p></header>';
  const iconPaths={
  "followers": "<circle cx=\"9\" cy=\"8\" r=\"3\"/><path d=\"M3 20v-2a6 6 0 0 1 12 0v2m4-13v6m-3-3h6\"/>",
  "views": "<path d=\"M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "reactions": "<path d=\"M20 5a5 5 0 0 0-8 2 5 5 0 0 0-8-2c-4 4-1 8 8 15 9-7 12-11 8-15Z\"/>",
  "orders": "<rect x=\"4\" y=\"5\" width=\"16\" height=\"16\" rx=\"3\"/><path d=\"M8 3v4m8-4v4M8 12h8m-8 4h5\"/>",
  "add-funds": "<path d=\"M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5\"/>",
  "refill": "<path d=\"M20 10a8 8 0 1 0 0 6m0-12v6h-6\"/>",
  "support": "<path d=\"M3 13v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-3\"/><rect x=\"3\" y=\"10\" width=\"4\" height=\"7\" rx=\"2\"/><rect x=\"17\" y=\"10\" width=\"4\" height=\"7\" rx=\"2\"/>",
  "requests": "<path d=\"M3 5h18v13h-9l-5 4v-4H3zM7 9h10m-10 4h6\"/>",
  "order": "<path d=\"M4 5h3l3 11h9l3-8H8\"/><circle cx=\"11\" cy=\"20\" r=\"1\"/><circle cx=\"18\" cy=\"20\" r=\"1\"/>"
};
  const icon=name=>'<svg class="section-symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+iconPaths[name]+'</svg>';
  const card=(url,title,text)=>'<a class="card quick-link" href="'+url+'">'+icon(url.slice(1))+'<strong>'+title+'</strong><span>'+text+'</span></a>';
  const shell=(title,note,body)=>label(title,note)+body;
  const write=(name,title,body,script='')=>{
    let page=source.replace(main[0],'<main id="top" class="wrap '+(name==='index'?'home-main':'page-main')+'">'+body+'</main>');
    page=page.replace(/href="#([a-z-]+)"/g,(attr,id)=>routes[id]?'href="'+routes[id]+'"':attr);
    page=page.replace('<body class="studio">','<body class="studio studio-'+name+'">');
    page=page.replace('<a href="/'+(name==='index'?'':name)+'">','<a aria-current="page" href="/'+(name==='index'?'':name)+'">');
    page=page.replace(/<title>[^<]+<\/title>/,'<title>'+title+' | MASTER SMM</title>');
    if(name!=='index')page=page.replace(/\s*<script src="\/mascot\/mascot\.js"[^>]*><\/script>/,'');
    if(script)page=page.replace('</body>','  <script src="'+script+'" defer></script>\n</body>');
    fs.writeFileSync('public/'+name+'.html',page);
  };
  const mainPlatforms=[['Instagram','إنستجرام','instagram'],['TikTok','تيك توك','tiktok'],['Facebook','فيسبوك','facebook'],['YouTube','يوتيوب','youtube'],['Telegram','تيليجرام','telegram'],['X','إكس','x']];
  const platformLinks=mainPlatforms.map(([id,name,image])=>'<a class="home-platform" href="/services?platform='+id+'"><img src="/social/'+image+'.webp" width="42" height="42" alt=""><strong>'+name+'</strong></a>').join('');
  const platforms='<section class="hero-platforms"><h2>اختار المنصة</h2><div class="studio-platform-grid">'+platformLinks+'</div></section>';
  const landing='<section class="studio-lead"><div class="lead-copy"><h1>باقات السوشيال ميديا</h1><p>اختار منصتك وشوف سعر الكمية اللي محتاجها. هتلاقي وقت التنفيذ وشروط إعادة التعبئة في تفاصيل كل باقة.</p><div class="studio-commands"><a class="primary" href="/services">تصفّح كل الباقات</a><a href="/orders">تابع طلباتك</a></div></div>'+platforms+'</section>';
  const packageTypes=[['followers','متابعون ومشتركون','للحسابات والصفحات والقنوات'],['views','مشاهدات ووصول','للفيديوهات والريلز والمنشورات'],['reactions','إعجابات وتفاعل','للمنشورات ومقاطع الفيديو']];
  const packages='<section class="package-picker"><h2>تصفح حسب نوع الباقة</h2><div>'+packageTypes.map(([type,title,note])=>'<a href="/services?type='+type+'">'+icon(type)+'<div><strong>'+title+'</strong><small>'+note+'</small></div><b aria-hidden="true">‹</b></a>').join('')+'</div></section>';
  write('index','خدمات السوشيال',landing+packages+'<div class="home-account-links">'+
    '<section class="studio-tools"><h2>الحساب والدعم</h2><div class="quick-grid">'+
    card('/orders','طلباتي','تابع حالة التنفيذ وموعد التسليم')+card('/add-funds','إضافة الأموال','اختار وسيلة الدفع وقدّم طلب شحن')+
    card('/refill','إعادة التعبئة','اطلب تعويض النقص للباقة المشمولة')+card('/support','المساعدة','ابعت رقم الطلب وتابع رد الدعم')+'</div></section></div>');
  write('services','كتالوج الخدمات',shell('كتالوج الخدمات','ابحث حسب المنصة ونوع الخدمة، وافتح تفاصيل أي خدمة قبل تجهيز الطلب.',sections.services.replace('<div class="catalog-tools">','<div id="filters" class="filters" aria-label="تصفية حسب المنصة"></div><div class="catalog-tools">')));
  const orderForm=sections.services.match(/<aside id="order">[\s\S]*?<\/aside>/)[0];
  write('order','طلب جديد','<div class="order-page"><nav class="service-breadcrumb"><a href="/">الرئيسية</a><span aria-hidden="true">‹</span><a href="/services">كتالوج الخدمات</a></nav>'+orderForm+'</div>');
  write('platforms','المنصات',shell('المنصات','اختار منصة عشان تشوف خدماتها المتاحة.', '<div id="platform-directory" class="quick-grid" aria-live="polite"></div>'),'/platforms.js');
  write('orders','طلباتي',shell('طلباتي','راجع الحالة والكمية والمبلغ والموعد التقديري. سجل الضيف متاح في نفس المتصفح.','<div class="tracking-bar"><a class="secondary orders-signin" href="/login?next=orders">تسجيل الدخول</a><button type="button" id="refresh-orders">تحديث الحالة</button></div><section id="my-orders" aria-label="طلباتي"><div id="order-list" class="catalog" aria-live="polite"></div></section>'),'/account.js');
  write('account','حسابي',shell('حسابي','سجّل الدخول لمتابعة طلبات حسابك من أي جهاز. طلبات الضيف هتلاقيها في المتصفح اللي طلبت منه.', '<section class="card account-session" aria-labelledby="account-session-title"><h2 id="account-session-title">حالة الحساب</h2><p id="account-session-status" role="status">جاري التحقق من الحساب…</p><div id="account-guest" class="order-actions"><a class="primary" href="/login?next=account">تسجيل الدخول</a><a class="secondary" href="/login?mode=signup">إنشاء حساب جديد</a></div><form id="account-signout" method="post" action="/logout" hidden><button type="submit" class="secondary">تسجيل الخروج</button></form></section><div class="quick-grid">'+card('/orders','طلباتي','حالة الطلب والموعد')+card('/requests','سجل المراجعات','التعبئة والدعم وإضافة الأموال')+card('/order','طلب جديد','اختار الخدمة وسجّل طلبك')+card('/add-funds','إضافة الأموال','اطلب شحن وراجع طرق الدفع')+card('/refill','إعادة التعبئة','راجع طلب لو العدد نزل')+card('/support','المساعدة','ابعت سؤال أو تابع الرد')+'</div>'),'/account.js');
  const paymentOptions=paymentBrands.map(({name,src,market,flag})=>{
    const marker=flag
      ? '<img class="payment-flag" src="/flags/'+flag+'.svg" width="20" height="15" alt="" loading="lazy">'
      : '<span aria-hidden="true">🌐</span>';
    return '<label class="payment-method"><input type="radio" name="note" value="'+name+'"><img class="payment-logo" src="'+src+'" width="140" height="64" alt="" loading="lazy"><span dir="ltr">'+name+'</span><span class="payment-market">'+marker+market+'</span></label>';
  }).join('');
  const methods='<fieldset class="payment-fieldset"><legend>وسيلة الدفع المفضّلة (اختياري)</legend><div class="payment-options">'+paymentOptions+'</div></fieldset>';
  const fundForm=article('topup')
    .replace('المبلغ بالدولار</label>','<img class="payment-flag" src="/flags/us.svg" width="20" height="15" alt=""> المبلغ بالدولار الأمريكي <bdi>USD</bdi></label>')
    .replace('for="topup-amount"','for="topup-amount" class="fund-amount-label"')
    .replace(/<label for="topup-note">[^<]*<\/label>\s*<input id="topup-note"[^>]*>/,methods);
  const amountChoices='<div class="amount-choices" role="group" aria-label="مبالغ شحن سريعة">'+[5,10,25,50].map(value=>'<button type="button" data-topup-value="'+value+'" dir="ltr">'+value+' USD</button>').join('')+'</div>';
  write('add-funds','إضافة الأموال',shell('إضافة الأموال','قدّم طلب شحن، وبعد رد المتجر اتبع تعليمات الدفع اللي توصلك.',
    '<div class="flow-grid">'+fundForm.replace('<fieldset',amountChoices+'<fieldset')+
    '<aside class="flow-notes"><h2>الخطوات</h2><ol><li>حدّد مبلغ الشحن بالدولار ووسيلة الدفع المناسبة.</li><li>تابع رد المتجر في سجل المراجعات قبل التحويل.</li><li>خلي معاك مرجع الدفع. ابعته للدعم مع رقم طلب الشحن بعد تأكيد طريقة التحويل.</li></ol><p>توفر وسيلة الدفع والرسوم وسعر التحويل بيتأكدوا في الرد.</p><a class="text-link" href="/requests">فتح سجل المراجعات</a></aside></div>'));
  write('refill','إعادة التعبئة',shell('إعادة التعبئة','اطلب مراجعة الطلب لو الكمية نزلت بعد التسليم.', '<div class="flow-grid">'+article('refill')+'<aside class="flow-notes"><h2>بيانات المراجعة</h2><ol><li>انسخ رقم الطلب من «طلباتي».</li><li>اكتب العدد الحالي ووقت ملاحظتك للنقص.</li><li>تابع القرار في سجل المراجعات. الأهلية حسب شروط نفس الباقة.</li></ol><a class="text-link" href="/requests">فتح سجل المراجعات</a></aside></div>'));
  write('support','المساعدة',shell('المساعدة','اكتب المشكلة ورقم الطلب لو سؤالك عن خدمة أو تنفيذ.', '<div class="flow-grid">'+article('support')+'<aside class="flow-notes"><h2>معلومات تساعدنا نراجع الطلب</h2><ul><li>رقم الطلب واسم المنصة.</li><li>وصف واضح للمشكلة ومتى ظهرت.</li><li>تابع الرد من نفس المتصفح في سجل المراجعات.</li></ul><a class="text-link" href="/requests">فتح سجل المراجعات</a></aside></div>'));
  write('requests','سجل المراجعات',shell('سجل التعبئة والدعم والشحن','تابع الردود وحالة كل طلب مراجعة من نفس المتصفح.', '<div class="request-toolbar"><label for="request-kind">نوع المراجعة</label><select id="request-kind"><option value="">كل المراجعات</option><option value="support">المساعدة</option><option value="refill">إعادة التعبئة</option><option value="topup">شحن الرصيد</option></select><button type="button" id="refresh-requests">تحديث السجل</button></div><div id="request-list" class="catalog" aria-live="polite"></div>'));
  write('instructions','تعليمات الطلب',shell('تعليمات الطلب','راجع متطلبات الرابط والكمية ووقت المراجعة قبل ما تسجّل طلبك.',sections.instructions));
  write('policies','السياسات',shell('سياسات المتجر','طريقة المراجعة والتنفيذ والتعويض والدفع والمتابعة.',sections.policies));
  write('faq','الأسئلة الشائعة',shell('الأسئلة الشائعة','إجابات سريعة قبل الطلب وبعده.',sections.help));
  write('service','تفاصيل الخدمة','<nav class="service-breadcrumb" aria-label="مسار الصفحة"><a href="/services">الخدمات</a><span aria-hidden="true">‹</span><span aria-current="page">تفاصيل الخدمة</span></nav><article id="service-details" class="service-details" aria-busy="true"><p role="status">جاري تحميل التفاصيل…</p></article>','/service.js');
};
