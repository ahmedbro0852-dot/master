(() => {
 const translations = {
  'فتح قائمة المتجر':'Open store menu','إغلاق القائمة':'Close menu','القائمة':'Menu','قائمة المتجر':'Store menu','أقسام متجر SMM':'Store sections',
  'الرئيسية':'Home','طلب جديد':'New order','كتالوج الخدمات':'Service catalog','المنصات':'Platforms','الخدمات':'Services','الخدمات والحساب':'Services and account',
  'طلباتي':'My orders','حسابي':'My account','إضافة الأموال':'Add funds','إعادة التعبئة':'Refill','المساعدة':'Support','سجل المراجعات':'Request history','سجل الدعم والشحن':'Support and funding history','الرصيد والدعم':'Funds and support',
  'دليل الاستخدام':'Help center','تعليمات الطلب':'Order instructions','السياسات':'Policies','سياسات المتجر':'Store policies','الأسئلة الشائعة':'FAQ','أعلى الصفحة':'Back to top','حقوق الشعارات':'Logo credits',
  'اختار المنصة اللي محتاجها':'Choose a platform','ابحث وقارن الأسعار والكميات':'Search and compare prices and quantities','تابع حالة الطلب ووقت التنفيذ':'Track status and delivery time',
  'طلباتك على نفس المتصفح ودخول اختياري':'Browser order history and optional sign-in','سجّل مبلغ الشحن ووسيلة الدفع المفضلة':'Submit a funding amount and payment preference',
  'اطلب مراجعة لو العدد قل بعد التنفيذ':'Request a review if the count drops','ابعت سؤال أو بلّغ عن مشكلة':'Ask a question or report a problem','شوف الردود وحالة طلبات المراجعة':'View replies and request status',
  'خطوات اختيار الخدمة وإرسال الرابط':'Choose a service and enter a link','الدفع والتنفيذ والتعويض والخصوصية':'Payment, delivery, refills and privacy','إجابات سريعة قبل الطلب':'Answers before you order',
  'اختار الخدمة وراجع تفاصيلها قبل إرسال الطلب.':'Choose a service and review its details before sending an order.','منصات الخدمات':'Service platforms','التصنيف':'Category','الخدمة':'Service','وصف الخدمة':'Service description','تفاصيل الخدمة':'Service details',
  'رابط المنشور أو القناة':'Post, profile or channel link','الرابط المطلوب':'Required link','الكمية':'Quantity','إجمالي الطلب':'Order total','التحويل تقديري. بيتأكد المبلغ قبل الدفع.':'Currency conversions are estimates. The amount is confirmed before payment.',
  'سجّل الطلب':'Submit order','راجع طلبك':'Review your order','الرابط':'Link','الإجمالي التقديري':'Estimated total','تعديل الطلب':'Edit order','تأكيد وإرسال الطلب':'Confirm and submit',
  'الطلب اتسجل. راجع حالة التنفيذ والموعد من طلباتك.':'Order submitted. Check its status and estimated delivery in My orders.','نسخ الملخص':'Copy summary','تنزيل الملخص':'Download summary','ملخص الطلب':'Order summary',
  'الدولة أو الجمهور':'Country or audience','السرعة التقريبية':'Estimated speed','بدون إعادة تعبئة':'No refill','إعادة تعبئة':'Refill','إعادة تعبئة مدى الحياة':'Lifetime refill','بدون تحديد دولة':'No country specified','جمهور عشوائي':'Mixed audience','جمهور عالمي':'Worldwide audience','دول عربية':'Arab countries','أوروبا':'Europe',
  'جاري تحميل التفاصيل…':'Loading details…','الوصف':'Description','المطلوب':'Requirements','شروط إعادة التعبئة':'Refill terms','طريقة الطلب':'How to order','جهّز الطلب':'Prepare order','زيادة الكمية':'Increase quantity','تقليل الكمية':'Decrease quantity',
  'وقت التنفيذ تقديري. موعد طلبك بيتحدد بعد مراجعة المتجر.':'Delivery time is an estimate. Your order is scheduled after review.',
  'زيادة عدد المتابعين أو المشتركين على المنصة المختارة.':'Increase followers or subscribers on the selected platform.','استخدم رابط الحساب أو القناة العامة المستهدفة.':'Use the public profile or channel link.',
  'خدمة مشاهدات أو وصول للمحتوى حسب اسم الباقة.':'Views or reach for the selected content, as described by the package.','استخدم رابط الفيديو أو المنشور العام المطلوب.':'Use the public video or post link.',
  'خدمة تفاعل للمنشور حسب نوع الباقة.':'Post engagement based on the selected package.','استخدم رابط المنشور أو الفيديو العام المستهدف.':'Use the public post or video link.',
  'الخدمة بتتنفّذ حسب الباقة ومعرّف الخدمة الظاهرين هنا.':'This service is fulfilled according to the package shown.','استخدم الرابط العام المطلوب في اسم الباقة من نفس المنصة.':'Use the public link from the platform specified in the package.',
  'خلّي الرابط متاح للعرض طول فترة التنفيذ.':'Keep the link public during delivery.','تابع الطلب بعد تسجيله في «طلباتي».':'Track the order under My orders after submission.',
  'قيد المراجعة':'Under review','مؤكد':'Confirmed','جاري التنفيذ':'In progress','مكتمل':'Completed','ملغي':'Canceled','مراحل الطلب':'Order progress','نسخ رقم الطلب':'Copy order reference','تم النسخ':'Copied','انسخ الرقم الظاهر':'Copy the displayed reference','لسه مفيش طلبات.':'No orders yet.',
  'المتجر':'Store','البريد الإلكتروني':'Email','كلمة السر':'Password','إنشاء حساب أو إدارة حساب MASTER STORE':'Create or manage your MASTER STORE account','حالة الحساب':'Account status','جاري التحقق من الحساب…':'Checking your account…','بتتصفح كضيف. تسجيل الدخول اختياري.':'Browsing as a guest. Signing in is optional.','تسجيل الدخول':'Sign in','تسجيل الخروج':'Sign out','إنشاء حساب أو استعادة كلمة المرور':'Create account or reset password',
  'تابع طلبات الحساب وطلبات الضيف من نفس المتصفح.':'Track account and guest orders in the same browser.','حالة الطلب والموعد':'Order status and estimated delivery','التعبئة والدعم وإضافة الأموال':'Refill, support and funding','اختار الخدمة وسجّل طلبك':'Choose a service and submit your order',
  'راجع الحالة والكمية والمبلغ والموعد التقديري. سجل الضيف متاح في نفس المتصفح.':'Review status, quantity, cost and estimated delivery. Guest history is available in the same browser.',
  'عملة العرض':'Display currency','السعر من الأقل':'Lowest price first','السعر من الأعلى':'Highest price first','الترتيب':'Sort by','الافتراضي':'Default','ابحث عن خدمة':'Search services','نوع الخدمة':'Service type','كل الأنواع':'All types',
  'متابعون ومشتركون':'Followers and subscribers','مشاهدات ووصول':'Views and reach','إعجابات وتفاعل':'Likes and reactions','تعليقات':'Comments','مشاركات وحفظ':'Shares and saves','كل المنصات':'All platforms','التالي':'Next','السابق':'Previous','اختيار الخدمة':'Select service',
  'ابحث حسب المنصة ونوع الخدمة، وافتح تفاصيل أي خدمة قبل تجهيز الطلب.':'Filter by platform and service type, and review the service details before ordering.',
  'مفيش خدمات مطابقة. جرّب كلمة بحث أو نوع خدمة مختلف.':'No matching services. Try a different search term or service type.','داكن':'Dark','فاتح':'Light',
  'اتسجل الطلب وهو قيد المراجعة.':'Order submitted for review.','عرض الأسعار بالدولار الأمريكي.':'Prices are shown in US dollars.','جاري تحميل سعر الصرف؛ السعر المعروض مؤقتًا بالدولار.':'Loading exchange rates. Prices are temporarily shown in USD.','تعذّر تحديث أسعار الصرف. السعر المعروض بالدولار.':'Exchange rates are unavailable. Prices are shown in USD.',
  'المبلغ بالدولار الأمريكي':'Amount in US dollars','المبلغ التقريبي بعملة العرض':'Estimated amount in display currency','وسيلة الدفع المفضّلة (اختياري)':'Preferred payment method (optional)','سجّل طلب الشحن':'Submit funding request','شحن الرصيد':'Add funds','الخطوات':'Steps','فتح سجل المراجعات':'Open request history',
  'قدّم طلب شحن، وبعد رد المتجر اتبع تعليمات الدفع اللي توصلك.':'Submit a funding request and follow the payment instructions in the store’s reply.',
  'حدّد مبلغ الشحن بالدولار ووسيلة الدفع المناسبة.':'Enter a USD amount and select a payment method.','تابع رد المتجر في سجل المراجعات قبل التحويل.':'Wait for the store’s reply in Request history before transferring funds.',
  'خلي معاك مرجع الدفع. ابعته للدعم مع رقم طلب الشحن بعد تأكيد طريقة التحويل.':'Keep the payment reference and share it with support alongside your funding request number.',
  'توفر وسيلة الدفع والرسوم وسعر التحويل بيتأكدوا في الرد.':'The reply confirms payment availability, fees and exchange rate.','رقم الطلب (اختياري)':'Order reference (optional)','رقم الطلب':'Order reference','رسالتك':'Your message','إرسال للدعم':'Send to support','تم الرد':'Answered','مغلق':'Closed',
  'لسه مفيش طلبات دعم أو شحن.':'No support or funding requests yet.','اتسجل طلبك وهو قيد المراجعة.':'Your request was submitted for review.','تابع الردود وحالة كل طلب مراجعة من نفس المتصفح.':'Track replies and review requests from the same browser.'
 };
 let english=false;
 try{english=localStorage.getItem('master-smm-language')==='en';}catch{}
 const locale=english?'en-US':'ar-EG';
 const t=value=>english?(translations[value]??value):value;
 const pair=(ar,en)=>english?en:ar;
 window.SMMText={t,pair,locale};
 if(english){
  document.documentElement.lang='en';
  document.documentElement.dir='ltr';
  document.title=document.title.split(' | ').map(t).join(' | ');
  const nodes=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let word=nodes.nextNode();word;word=nodes.nextNode()){
   if(word.parentElement.closest('script,style'))continue;
   const original=word.nodeValue;
   const translated=t(original.trim());
   if(translated!==original.trim())word.nodeValue=original.replace(original.trim(),translated);
  }
  for(const element of document.querySelectorAll('[aria-label],[placeholder]'))for(const attr of ['aria-label','placeholder']){
   const value=element.getAttribute(attr);
   if(value)element.setAttribute(attr,t(value));
  }
 }
 for(const button of document.querySelectorAll('[data-store-language]')){
  button.textContent=pair('EN','عربي');
  button.addEventListener('click',()=>{
   try{localStorage.setItem('master-smm-language',english?'ar':'en');}catch{return;}
   location.reload();
  });
 }

})();
