(function(){
  'use strict';

  const PREF_KEY='masterStoreLocaleV1';
  const FX_KEY='masterStoreFxV1';
  const FX_URL='https://open.er-api.com/v6/latest/EGP';
  const COUNTRY_URL='https://ipapi.co/country/';

  // USD/EUR/PLN fallback checked 8 Oct 2026 (provider snapshot 7 Oct); other rates from 22 Sep. Live rates refresh in the browser.
  const FALLBACK_RATES={
    EGP:1, AED:0.07073, LYD:0.122014, SAR:0.072222, KWD:0.005927,
    QAR:0.070104, BHD:0.007241, OMR:0.007405, JOD:0.013655,
    IQD:25.134273, MAD:0.183035, DZD:2.571678, TND:0.056325, USD:0.019131, EUR:0.016997, PLN:0.074314
  };

  const MARKETS={
    EG:{code:'EG',flag:'🇪🇬',nameAr:'مصر',nameEn:'Egypt',currency:'EGP'},
    LY:{code:'LY',flag:'🇱🇾',nameAr:'ليبيا',nameEn:'Libya',currency:'LYD'},
    AE:{code:'AE',flag:'🇦🇪',nameAr:'الإمارات',nameEn:'UAE',currency:'AED'},
    SA:{code:'SA',flag:'🇸🇦',nameAr:'السعودية',nameEn:'Saudi Arabia',currency:'SAR'},
    KW:{code:'KW',flag:'🇰🇼',nameAr:'الكويت',nameEn:'Kuwait',currency:'KWD'},
    QA:{code:'QA',flag:'🇶🇦',nameAr:'قطر',nameEn:'Qatar',currency:'QAR'},
    BH:{code:'BH',flag:'🇧🇭',nameAr:'البحرين',nameEn:'Bahrain',currency:'BHD'},
    OM:{code:'OM',flag:'🇴🇲',nameAr:'عُمان',nameEn:'Oman',currency:'OMR'},
    JO:{code:'JO',flag:'🇯🇴',nameAr:'الأردن',nameEn:'Jordan',currency:'JOD'},
    IQ:{code:'IQ',flag:'🇮🇶',nameAr:'العراق',nameEn:'Iraq',currency:'IQD'},
    MA:{code:'MA',flag:'🇲🇦',nameAr:'المغرب',nameEn:'Morocco',currency:'MAD'},
    DZ:{code:'DZ',flag:'🇩🇿',nameAr:'الجزائر',nameEn:'Algeria',currency:'DZD'},
    TN:{code:'TN',flag:'🇹🇳',nameAr:'تونس',nameEn:'Tunisia',currency:'TND'},
    INTL:{code:'INTL',flag:'🌍',nameAr:'دولي',nameEn:'International',currency:'USD'}
  };

  const DECIMALS={EGP:0,IQD:0,KWD:3,BHD:3,OMR:3,JOD:3,TND:3};
  const AUTO_PRICE_BUFFER=1.05;
  const NON_EGYPT_PRICE_INCREASE=1.05;
  function increaseForeignPrice(amount,currency){
    return Number((Number(amount)*NON_EGYPT_PRICE_INCREASE).toFixed(decimalCount(currency)));
  }
  const SYMBOLS_AR={EGP:'ج.م',LYD:'د.ل',AED:'د.إ',SAR:'ر.س',KWD:'د.ك',QAR:'ر.ق',BHD:'د.ب',OMR:'ر.ع',JOD:'د.أ',IQD:'د.ع',MAD:'د.م',DZD:'د.ج',TND:'د.ت',USD:'$'};
  const SYMBOLS_EN={EGP:'EGP',LYD:'LYD',AED:'AED',SAR:'SAR',KWD:'KWD',QAR:'QAR',BHD:'BHD',OMR:'OMR',JOD:'JOD',IQD:'IQD',MAD:'MAD',DZD:'DZD',TND:'TND',USD:'$'};

  const exactArToEn={
    "اشتراك IPTV بسيرفر عربي يُحدد عشوائيًا حسب التوفر؛ لا تختار اسم سيرفر بعينه.":"IPTV access on an Arabic-content server assigned according to availability; a specific server name cannot be selected.",
    "مدة الوصول سنة أو أكثر حسب تاريخ انتهاء السيرفر المستلَم.":"Access lasts one year or longer, depending on the delivered server expiry date.",
    "قنوات عربية ورياضية وترفيهية ضمن قائمة السيرفر المتاحة.":"Arabic, sports and entertainment channels from the available server list.",
    "متابعة الدوريات الإنجليزي والإيطالي والإسباني والتركي والمصري والسعودي عبر القنوات المشمولة.":"Follow English, Italian, Spanish, Turkish, Egyptian and Saudi football leagues through the included channels.",
    "تعليق عربي للمباريات على القنوات التي توفره؛ اللغة تتبع البث المختار.":"Arabic match commentary on channels that offer it; language depends on the selected broadcast.",
    "التشغيل على الهاتف أو التلفزيون أو الرسيفر المتوافق مع Xtream Codes والمتصل بالإنترنت.":"Watch on a phone, TV or receiver that supports Xtream Codes and has an internet connection.",
    "يلزم تطبيق أو مشغّل IPTV متوافق؛ الاشتراك واشتراك التطبيق إن وجد خدمتان منفصلتان.":"A compatible IPTV player is required; service access and any paid player licence are separate.",
    "سرعة 4 ميجابت/ثانية قد تناسب بعض الجودات المنخفضة؛ الجودة الأعلى تحتاج سرعة واستقرارًا أكبر.":"A 4 Mbps connection may suit some lower-quality streams; higher quality requires more speed and stability.",
    "المشاهدة تستهلك باقة الإنترنت مثل خدمات الفيديو؛ الاستهلاك يتغير مع معدل البث والجودة والمدة.":"Viewing uses your internet allowance like other video services; usage varies with bitrate, quality and viewing time.",
    "اسم السيرفر وتاريخ انتهاء الوصول يُؤكدان عند التسليم؛ عبارة سنة أو أكثر لا تعني اشتراكًا مدى الحياة.":"The server name and access expiry date are confirmed at delivery; one year or longer does not mean lifetime access.",
    "القنوات والبطولات والتعليق العربي حسب قائمة السيرفر والبث؛ راجع القناة أو المباراة المطلوبة قبل الدفع.":"Channels, competitions and Arabic commentary depend on the server list and broadcast; confirm any required channel or match before payment.",
    "4 ميجابت/ثانية ليست 4 ميجابايت/ثانية، وليست ضمانًا لتشغيل Full HD أو 4K.":"4 Mbps is not 4 MB/s and does not guarantee Full HD or 4K playback.",
    "عدد الشاشات المتزامنة وشروط الضمان يُؤكدان مع الدعم قبل الدفع؛ لا يُفترض تشغيل عدة أجهزة معًا.":"Confirm simultaneous-screen limits and warranty terms with support before payment; multi-device simultaneous viewing is not assumed.",
    "بيانات الدخول: رابط السيرفر واسم المستخدم وكلمة المرور، وتُضاف داخل خيار Xtream Codes في المشغّل المتوافق.":"Login details consist of the server URL, username and password, entered under Xtream Codes in a compatible player.",
    "اشتراك IPTV على سيرفر عربي يُحدد عشوائيًا، لمدة سنة أو أكثر حسب السيرفر المستلَم، بسعر 350 جنيه. تشغيل عبر Xtream Codes على الأجهزة المتوافقة، مع قنوات عربية ورياضية وتعليق عربي حسب البث.":"IPTV access on an assigned Arabic-content server for one year or longer depending on the delivered server, for EGP 350. Use Xtream Codes on compatible devices, with Arabic and sports channels and Arabic commentary where supplied.",
    "12 شهر أو أكثر حسب السيرفر المستلَم":"12 months or longer depending on the delivered server",
    "تسليم رابط السيرفر واسم المستخدم وكلمة المرور لإضافتها داخل مشغّل يدعم Xtream Codes.":"Receive the server URL, username and password to add to a player supporting Xtream Codes.",
    "بيانات وصول لسيرفر عربي يُحدد عشوائيًا":"Access credentials for an assigned Arabic-content server",
    "يُؤكد مع الدعم قبل الدفع":"Confirm with support before payment",
    "سيرفر عربي عشوائي — سنة أو أكثر":"Assigned Arabic-content server — one year or longer",
    'العروض':'Offers','طريقة الطلب':'How to order','ليه MASTER STORE؟':'Why MASTER STORE?',
    'حل المشاكل':'Troubleshooting',
    'دليل حل المشكلات':'Troubleshooting guide',
    'الاشتراكات خارج مصر':'International subscriptions (Arabic)',
    'مقارنة اشتراكات ChatGPT Plus وGo وGemini':'Compare ChatGPT Plus, ChatGPT Go, and Gemini','مقارنة اشتراكات ChatGPT Plus و Go و Gemini':'Compare ChatGPT Plus, ChatGPT Go, and Gemini',
    'Canva Pro أم CapCut Pro؟ اختيار اشتراك التصميم والمونتاج':'Canva Pro or CapCut Pro? Choose a design or video editing subscription',
    'عن ماستر ستور والتواصل':'About Master Store and contact information',
    '🎁 عرض طلباتي المستلمة من واتساب':'🎁 View orders delivered via WhatsApp',
    'روابط سريعة للاشتراكات ودليل المساعدة':'Subscription and help links',
    'دور على خدمتك...':'Search for a service...',
    'البحث عن اشتراك':'Find a subscription',
    'ابحث عن خدمة أو اشتراك':'Search for a service or subscription',
    'اقتراحات البحث':'Search suggestions',
    'ضمان لمدة شهر':'One-month warranty',
    'Pro — دعوة عائلية — شهر على إيميلك':'Pro — family invitation — one month on your email',
    'طلباتي':'My orders','حسابي':'My account','حسابي ومحفظتي':'My account & wallet','افتح حسابك ←':'Open your account →','حسابك في MASTER STORE':'Your MASTER STORE account','طلباتك ورصيدك معاك في أي وقت.':'Your orders and balance, anytime.','سجل الدخول، اشحن محفظتك بعد تأكيد التحويل، وادفع من رصيدك.':'Sign in, top up after transfer verification, and pay with your balance.','تصفح العروض':'Browse offers','خدمة العملاء':'Customer support','واتساب':'WhatsApp',
    'اختار الباقة':'Choose a plan','تفاصيل الباقة':'Plan details','تفاصيل داخل المنتج':'See product details',
    'غير متاح حاليًا':'Currently unavailable','غير متوفر':'Unavailable','متاح':'Available',
    'مميزات الاشتراك':'Subscription features','السعر':'Price','السعر قبل العرض':'Before discount',
    'المدة':'Duration','نوع الحساب':'Account type','التفعيل':'Activation','الضمان':'Warranty','الرصيد':'Credits',
    'ملاحظات مهمة':'Important notes','اطلب الباقة':'Order plan','إتمام الطلب':'Checkout',
    'بيانات التواصل':'Contact details','الاسم':'Name','رقم واتساب':'WhatsApp number',
    'البريد الإلكتروني':'Email','الكمية':'Quantity','طريقة الدفع المفضلة':'Preferred payment method',
    'إرسال الطلب على واتساب':'Send order on WhatsApp','طلباتك':'Your orders','سجل الطلبات':'Order history',
    'رقم الطلب':'Order ID','الإجمالي':'Total','متابعة الطلب على واتساب':'Track order on WhatsApp',
    'تعديل البيانات':'Edit details','يبدأ من':'From','كل المنتجات':'All products',
    'العودة للمنتجات':'Back to products','المنتج غير موجود':'Product not found',
    'جاري تحميل المنتج...':'Loading product...','تأكيد الطلب':'Confirm order',
    'اختار خدمتك':'Choose your service','حدد الباقة':'Choose a plan','أرسل الطلب':'Send your order',
    'تصفح العروض وافتح الخدمة المناسبة ليك.':'Browse offers and open the service that fits you.',
    'راجع السعر والمدة وطريقة التفعيل والضمان قبل الطلب.':'Review price, duration, activation and warranty before ordering.',
    'اكتب بيانات التواصل، وفريق الدعم يتابع معاك على واتساب.':'Enter your contact details and support will follow up on WhatsApp.',
    'تفاصيل واضحة':'Clear details','ضمان مكتوب':'Written warranty','دعم مباشر':'Direct support',
    'اختيارات كتير':'More choices','طرق دفع متعددة':'Multiple payment methods','متابعة أسهل':'Easy order tracking',
    'أسعار منافسة':'Competitive pricing','ضمان واضح':'Clear warranty','طلب سريع':'Fast ordering',
    'نوع الباقة':'Plan tier','نوع الاشتراك':'Subscription type','طريقة الحساب':'Account method',
    'غير محددة':'Not specified','يُؤكد قبل الدفع':'Confirmed before payment','بانتظار التأكيد':'Pending confirmation',
    'بيانات التواصل':'Contact details','خصوصية بياناتك':'Your privacy',
    'مفيش نتيجة مطابقة.':'No matching results.','اختار منتج':'Choose a product',
    'لسه مفيش طلبات محفوظة.':'No saved orders yet.',
    'شوف الباقات':'View plans',
    'الخدمة غير متاحة للطلب حاليًا.':'This service is currently unavailable for ordering.',
    'بعد إرسال الطلب، فريق الدعم هيتواصل معاك لتأكيد التوفر وبيانات الدفع.':'After you send the order, support will confirm availability and payment details.',
    'اختار الباقة المناسبة وسيب الباقي علينا.':'Choose the right plan and we will handle the rest.',
    'اشتراكات وخدمات رقمية بأسعار مميزة ودعم مباشر قبل وبعد الطلب.':'Digital subscriptions and services at competitive prices with direct support before and after ordering.',
    'رقم الطلب هو أسرع طريقة للمتابعة مع خدمة العملاء.':'Your order ID is the fastest way to follow up with customer support.',
    'الأسماء والعلامات التجارية مملوكة لأصحابها.':'Names and trademarks belong to their respective owners.',
    'الأسماء والعلامات التجارية مملوكة لأصحابها، ولا تعني عرض المنتجات وجود شراكة رسمية مع الشركات المالكة.':'Names and trademarks belong to their respective owners. Product listings do not imply an official partnership.',
    'تعديل بيانات التواصل':'Edit contact details',
    'حدّث البيانات المستخدمة في متابعة طلباتك.':'Update the contact details used to follow up on your orders.',
    'إلغاء':'Cancel',
    'حفظ التعديلات':'Save changes',
    'لسه ماعملتش طلب':'No orders yet',
    'اختار الخدمة المناسبة، ولما ترسل أول طلب هتقدر ترجع هنا لمتابعته بسهولة.':'Choose a service and your first order will appear here for easy tracking.',
    'بيانات الطلبات محفوظة على المتصفح الحالي لتسهيل المتابعة، لذلك قد لا تظهر تلقائيًا عند استخدام جهاز مختلف.':'Order data is stored in this browser for easier tracking and may not appear automatically on another device.',
    'الأكثر طلبًا':'Most requested',
    'عروض مختارة':'Selected offers',
    'عروض مختارة بتوفير كبير':'Selected offers with great savings',
    'تفاصيل الضمان داخل كل باقة':'Warranty details are listed in each plan',
    'متابعة سريعة على واتساب':'Quick follow-up on WhatsApp',
    'اختار الباقة وأرسل طلبك خلال دقائق':'Choose a plan and send your order in minutes',
    'السعر والمدة ونوع الحساب والتفعيل موجودين قبل إرسال الطلب.':'Review price, duration, account type and activation before ordering.',
    'تفاصيل الضمان بتظهر مع الباقة عشان تعرف حقوقك بوضوح.':'Warranty details are listed with each plan so you know your coverage.',
    'فريق الدعم متاح على واتساب لمتابعة الطلب والاستفسارات.':'Support is available on WhatsApp for orders and questions.',
    'كتالوج يضم أكثر من 60 خدمة بين AI وتصميم وتعليم وترفيه وVPN.':'Over 60 services for AI, design, education, entertainment and VPN.',
    'InstaPay وVodafone Cash وBinance / USDT حسب طريقة الدفع المناسبة ليك.':'Choose the payment method that suits you: InstaPay, Vodafone Cash or Binance / USDT.',
    'كل طلب له رقم واضح تقدر تستخدمه في المتابعة مع خدمة العملاء.':'Every order has an ID you can use to follow up with support.',
    'عرض سنوي':'Annual offer',
    '300 Credit + 5 يوميًا':'300 credits + 5 daily',
    'الطلبات والبيانات في هذه الصفحة محفوظة على هذا المتصفح فقط.':'Orders and details on this page are stored only in this browser.','طلبات الحساب ورصيد المحفظة محفوظة لحسابك. طلبات الضيوف محفوظة على الجهاز فقط.':'Account orders and wallet balance are saved to your account. Guest orders are stored on this device.'
  };
  exactArToEn['ضمان كامل لمدة سنة']='Full one-year warranty';
  exactArToEn['تسليم حساب جاهز خلال ساعتين إلى 3 ساعات.']='A ready account delivered within 2–3 hours.';
  Object.assign(exactArToEn,{"Premium — شهر — حساب جاهز — ضمان كامل لمدة شهر": "Premium — 1 month — ready account — full one-month warranty", "ضمان كامل لمدة شهر وفق شروط العرض وسياسة المتجر.": "A full one-month warranty under the offer terms and store policy.", "الضمان كامل طوال شهر الاشتراك.": "The warranty covers the entire subscription month.", "لا يتضمن وصف العرض تفعيل X Premium+ على حسابك الشخصي أو ضمان العلامة الزرقاء.": "This offer does not promise X Premium+ activation on your personal account or a blue checkmark.", "مقارنة التوفير الحالية تستخدم مرجع Premium الموحّدة البالغ 30 دولارًا قبل الضرائب وتحويل العملة المعتمد بالمتجر؛ طريقة التسليم والضمان تخصان عرض المتجر.": "The current saving reference is the unified Premium plan at USD 30 before tax, using the store’s currency conversion; delivery and warranty terms are those of this store offer."});
  exactArToEn['ضمان كامل لمدة شهر']='Full one-month warranty';
  exactArToEn['Plus — شهر — حساب خاص']='Plus — one month — private account';
  exactArToEn['تسليم بيانات حساب خاص.']='Private account credentials are delivered.';
  exactArToEn["باقات كورسيرا: 3 شهور، وOrg سنة، وPlus شهر، بضمان كامل."]="Coursera plans: 3 months, annual Org, and monthly Plus, with full warranty.";
exactArToEn["Org — سنة"]="Org — Annual";
exactArToEn["Plus — شهر"]="Plus — Monthly";
exactArToEn["حساب Org"]="Org account";
exactArToEn["اشتراك Coursera Org لمدة سنة."]="Coursera Org subscription for one year.";
exactArToEn["تفعيل اشتراك Coursera Plus لمدة شهر."]="Coursera Plus subscription for one month.";
exactArToEn["اشتراك Coursera Plus"]="Coursera Plus subscription";
exactArToEn["Plus تابع لـOrg — سنة — ضمان 4 شهور"]="Plus under an Org — Annual — 4-month warranty";
exactArToEn["Plus تابع لـOrg — سنة — ضمان كامل"]="Plus under an Org — Annual — Full warranty";
exactArToEn["Plus تابع لـOrg"]="Plus under an Org";
exactArToEn["Plus مستقل"]="Standalone Plus";
exactArToEn["Plus مستقل — شهر"]="Standalone Plus — Monthly";
exactArToEn["Plus مستقل غير تابع لـOrg"]="Standalone Plus, not linked to an Org";
exactArToEn["اشتراك Coursera Plus تابع لـOrg لمدة سنة."]="Coursera Plus under an Org for one year.";
exactArToEn["ضمان لمدة 4 شهور"]="4-month warranty";
exactArToEn["تشمل هدية Gemini لمدة 3 شهور وCanva Pro لمدة 3 سنين."]="Includes Gemini for 3 months and Canva Pro for 3 years as gifts.";
exactArToEn["مدة الاشتراك سنة، ومدة الضمان 4 شهور."]="One-year subscription with a 4-month warranty.";
exactArToEn["اشتراك Plus مستقل غير تابع لأي Org."]="Standalone Plus subscription, not linked to any Org.";
exactArToEn["ما معنى Org؟ اختصار لكلمة Organization، أي مؤسسة أو جهة. اشتراك Plus هنا تابع للمؤسسة، وتُدار عضويته وإمكانية الوصول من خلالها. تفاصيل مدة الاشتراك والضمان موضّحة في الباقة."]="What does Org mean? It is short for Organization. This Plus subscription is linked to an organization, which manages membership and access. The subscription term and warranty are shown in the plan.";
Object.assign(exactArToEn,{"باقة الأسبوع بدون كريدت لا تطابق باقة رسمية أسبوعية موثقة؛ لذلك لا تُعرض لها نسبة توفير.": "The weekly plan without credits has no verified matching official weekly plan, so no saving percentage is shown."});
Object.assign(exactArToEn,{"تسليم حساب Picsart Pro خاص جاهز للاستخدام: إيميل وكلمة مرور.": "Receive a private, ready-to-use Picsart Pro account with email and password.", "حساب خاص جاهز": "Private ready-to-use account", "خاص": "Private", "بدون كريدت": "No credits", "500 كريدت شهريًا": "500 credits per month", "تحرير الصور وتجهيز تصميمات للسوشيال ميديا باستخدام أدوات الحساب المتاحة.": "Edit photos and prepare social media designs using the tools available on the account.", "حساب خاص جاهز مع تسليم بيانات الدخول.": "Private ready-to-use account with login details provided.", "ضمان كامل طوال مدة الباقة المختارة.": "Full warranty throughout the selected plan term.", "باقة الأسبوع بدون كريدت؛ باقات الشهر و3 شهور و6 شهور والسنة تشمل 500 كريدت شهريًا.": "The weekly plan has no credits; the one-month, three-month, six-month and annual plans each include 500 credits per month.", "استهلاك الكريدت يختلف حسب الأداة والعملية؛ الرصيد لا يساوي عددًا ثابتًا من الصور.": "Credit use varies by tool and task; the balance does not represent a fixed number of images.", "Pro — خاص — 7 أيام": "Pro — Private — 7 days", "7 أيام": "7 days", "ضمان كامل طوال الأسبوع": "Full warranty throughout the week", "باقة الأسبوع لا تشمل كريدت.": "The weekly plan does not include credits.", "Pro — خاص — 1 شهر": "Pro — Private — 1 month", "1 شهر": "1 month", "ضمان كامل طوال الشهر": "Full warranty throughout the month", "Pro — خاص — 3 شهور": "Pro — Private — 3 months", "3 شهور": "3 months", "ضمان كامل لمدة 3 شهور": "Full warranty for 3 months", "Pro — خاص — 6 شهور": "Pro — Private — 6 months", "6 شهور": "6 months", "ضمان كامل لمدة 6 شهور": "Full warranty for 6 months", "Pro — خاص — 12 شهر": "Pro — Private — 12 months", "12 شهر": "12 months", "ضمان كامل لمدة سنة": "Full warranty for one year", "اشتراكات Picsart Pro بحساب خاص جاهز وضمان كامل، من أسبوع إلى سنة. الأسبوع بدون كريدت، والباقات الأخرى تشمل 500 كريدت شهريًا.": "Picsart Pro subscriptions with a private ready-to-use account and full warranty, from one week to one year. The weekly plan has no credits; the other plans each include 500 credits per month."});
Object.assign(exactArToEn,{
 'تم مد العرض ٣ أيام إضافية':'Offer extended by 3 days',
 'عرض جيمناي ١٨ شهر متاح حتى:':'18-month Gemini offer available until:',
 'تم مد العرض حتى ٢٩ أكتوبر':'Offer extended until 29 October',
 'تم مد فترة الاشتراك في العرض 3 أيام إضافية، حتى نهاية 29 أكتوبر 2026 بتوقيت مصر.':'The offer booking window has been extended by 3 days, until the end of 29 October 2026, Egypt time.'
});
Object.assign(exactArToEn,{"أفضل العروض": "Best offers", "🔥 أفضل العروض": "🔥 Best offers", "كل الخدمات": "All services", "تجارب العملاء": "Customer stories", "الأسئلة الشائعة": "Frequently asked questions", "الفيديو": "Video", "الصور والتصميم": "Images & design", "الصوت": "Audio", "البرمجة والمواقع": "Coding & websites", "العمل والإنتاجية": "Work & productivity", "الحماية والاتصالات": "Security & connectivity", "الكتابة والبحث": "Writing & research", "التعليم": "Education", "الترفيه": "Entertainment", "محادثة ومساعد ذكي": "Chat & AI assistants", "سوبر جروك + كورسيرا بلس": "SuperGrok + Coursera Plus", "ChatGPT للمعلمين K12": "ChatGPT for K12 teachers", "WE Gold — خصم الإنترنت المنزلي": "WE Gold — home internet discount", "ينتهي العرض قريبًا": "Offer ends soon", "يوم": "Days", "ساعة": "Hours", "دقيقة": "Minutes", "ثانية": "Seconds", "قبل فوات الأوان": "Before the offer ends", "آخر فرصة لعرض جيمناي ١٨ شهر:": "Last chance for the 18-month Gemini offer:", "٢٩ أكتوبر ٢٠٢٦": "29 October 2026", "، حتى نهاية اليوم بتوقيت مصر.": ", until the end of the day, Egypt time.", "انتهت مدة العرض · ٢٩ أكتوبر ٢٠٢٦": "Offer ended · 29 October 2026", "انتهى عرض الشهر بـ300ج": "The EGP 300 monthly offer has ended", "InstaPay وVodafone Cash وTaptap Send وCliQ وشام كاش وPayPal وBarq وBinance / USDT.": "InstaPay, Vodafone Cash, Taptap Send, CliQ, Sham Cash, PayPal, Barq and Binance / USDT.", "InstaPay و Vodafone Cash و Taptap Send و CliQ و شام كاش و PayPal و Barq و Binance / USDT.": "InstaPay, Vodafone Cash, Taptap Send, CliQ, Sham Cash, PayPal, Barq and Binance / USDT.", "InstaPay و Vodafone Cash و Taptap Send و CliQ و شام كاش و PayPal و Barq و Zain Cash وتحويل بنكي (فيزا فقط) و Binance / USDT.": "InstaPay, Vodafone Cash, Taptap Send, CliQ, Sham Cash, PayPal, Barq, Zain Cash, Bank transfer (Visa only) and Binance / USDT.", "وسائل الدفع": "Payment methods", "إنستاباي": "InstaPay", "فودافون كاش": "Vodafone Cash", "بينانس": "Binance", "تيثر": "Tether", "تاب تاب سند": "Taptap Send", "كليك · الأردن": "CliQ · Jordan", "شام كاش": "Sham Cash", "Sham Cash · سوريا": "Sham Cash · Syria", "باي بال": "PayPal", "برق · السعودية": "Barq · Saudi Arabia", "زين كاش · العراق": "Zain Cash · Iraq", "تحويل بنكي": "Bank transfer", "فيزا فقط": "Visa only", "بيانات التحويل وطريقة الدفع يتم تأكيدها مع الدعم بعد الطلب.": "Support confirms transfer details and payment instructions after ordering.", "تصفح أقسام ماستر ستور": "Browse Master Store categories", "دليل الاشتراكات والخدمات": "Subscriptions & services directory", "سياسة الضمان والاستبدال": "Warranty & replacement policy", "سياسات وشروط الاشتراك": "Subscription policies & terms", "سلة اشتراكاتك": "Your subscription cart", "كل ما تزود اشتراكات، الخصم يزيد تلقائيًا.": "Your discount increases automatically as you add subscriptions.", "قبل تأكيد الطلب، راجع ضمان الباقة و": "Before confirming, check the plan warranty and", "متابعة طلبك": "Track your order", "ابحث برقم الطلب، وراجع الحالة والتفاصيل أو تواصل مع الدعم.": "Search by order ID to review its status and details or contact support.", "بحث": "Search", "تحديث": "Refresh", "سجّل الدخول لعرض طلبات حسابك وحالتها الحالية ←": "Sign in to see your account orders and their current status →", "طلبات الضيف محفوظة على نفس الجهاز والمتصفح فقط. لو طلبك مش ظاهر، تواصل مع الدعم برقم الطلب.": "Guest orders are saved only in this browser on this device. If an order is missing, contact support with its order ID.", "التواصل مع الدعم": "Contact support", "الاشتراك الأساسي": "Main subscription", "١٢ شهرًا من الكورسات · حساب جاهز": "12 months of courses · ready-to-use account", "✓ ضمان كامل لكورسيرا": "✓ Full Coursera warranty", "هدايا مشمولة مجانًا": "Free gifts included", "٣ شهور على إيميلك": "3 months on your email", "٣ سنين على إيميلك": "3 years on your email", "مجانًا": "FREE", "الاشتراك والهدايا معًا بـ٤٩٩ج · بدون تكلفة إضافية للهدايا": "Subscription and gifts together for EGP 499 · gifts at no extra cost", "إغلاق": "Close", "الصور السابقة": "Previous photos", "الصور التالية": "Next photos", "فتح القائمة": "Open menu", "رقم الطلب / رقم الفاتورة": "Order ID / invoice number"});
Object.assign(exactArToEn,{"سياسة الضمان": "Warranty policy", "كل الاشتراكات والباقات ←": "All subscriptions & plans →", "اشتراكات الذكاء الاصطناعي والمساعدات الذكية": "AI & assistant subscriptions", "قارن اشتراكات ChatGPT وGemini وSuper Grok وغيرها من المساعدات الذكية. تعرف على الباقات المتاحة وأسعار المتجر بالجنيه المصري وطرق التفعيل والضمان قبل الشراء.": "Compare ChatGPT, Gemini, Super Grok, and other AI assistant subscriptions. Review available plans, store EGP prices, activation methods, and warranty before ordering.", "ماستر ستور": "Master Store", "ماستر ستور MASTER STORE": "Master Store", "كل الخدمات والباقات ←": "All services & plans →", "أقسام أخرى": "Other categories", "تفاصيل الباقات والتفعيل ←": "Plans & activation details →", "مسار التصفح": "Breadcrumbs", "أقسام الاشتراكات": "Subscription categories", "كل صفحات الخدمات": "All service pages", "خدمات من نفس القسم": "Related services", "متابعة الطلب": "Track order", "اشتراكات أدوات الفيديو والمونتاج": "Video & editing subscriptions", "قارن باقات توليد الفيديو بالذكاء الاصطناعي والأفاتار والمونتاج. راجع مدة الاشتراك وطريقة التفعيل والضمان لكل خدمة قبل الطلب.": "Compare AI video, avatar and editing plans. Review each service’s term, activation method and warranty before ordering.", "اشتراكات أدوات الصور والتصميم": "Image & design subscriptions", "تصفح أدوات توليد الصور وتعديلها والتصميم وموارد الصور والقوالب. اختر الخدمة حسب استخدامك وراجع الباقات والتفعيل والضمان.": "Browse image generation, editing, design, stock assets and templates. Choose a service and review its plans, activation and warranty.", "اشتراكات أدوات التعليق الصوتي والصوت": "Voice-over & audio subscriptions", "اكتشف خدمات التعليق الصوتي وتحويل النص إلى صوت والإملاء وتلخيص الاجتماعات. راجع حدود الرصيد ومدة كل باقة وتفاصيل التفعيل.": "Explore voice-over, text-to-speech, dictation and meeting summaries. Review credit limits, subscription terms and activation details.", "اشتراكات أدوات البرمجة وبناء المواقع": "Coding & website builder subscriptions", "باقات مساعدي كتابة الكود وبناء المواقع والتطبيقات والاستضافة وأدوات المطورين. قارن الاستخدامات ومدة الاشتراك وطريقة التسليم.": "Compare coding assistants, website and app builders, hosting and developer tools, including subscription terms and delivery methods.", "اشتراكات أدوات الكتابة والبحث": "Writing & research subscriptions", "تصفح مساعدي البحث والكتابة والتدقيق وإعادة الصياغة وفحص التشابه. راجع الرصيد وحدود الاستخدام وشروط كل باقة قبل طلبها.": "Browse research, writing, proofreading, paraphrasing and similarity-checking tools. Review credits, usage limits and plan terms before ordering.", "اشتراكات التعليم والكورسات وتعلم اللغات": "Education, courses & language subscriptions", "باقات الكورسات وتعلم اللغات وأدوات المعلمين والاختبارات. راجع مدة الاشتراك ونوع الحساب والتفعيل والضمان لكل خدمة.": "Explore courses, language learning, teacher tools and test preparation. Review each service’s term, account type, activation and warranty.", "اشتراكات الإنتاجية وتفعيل ويندوز": "Productivity subscriptions & Windows activation", "خدمات المستندات وملفات PDF والاجتماعات والعروض التقديمية وإدارة العمل، مع نسخ ويندوز المتاحة. راجع تفاصيل الباقات والتفعيل.": "Find document, PDF, meeting, presentation and work management tools, plus Windows editions. Review plans and activation details.", "اشتراكات الترفيه والخدمات الرقمية": "Entertainment & digital subscriptions", "استعرض خدمات الترفيه الرقمية المتاحة في المتجر. قارن مدد الباقات ونوع الحساب وطريقة التفعيل والضمان قبل إتمام الطلب.": "Browse available entertainment subscriptions. Compare subscription terms, account types, activation and warranty before ordering.", "اشتراكات VPN والحماية والإنترنت": "VPN, security & internet subscriptions", "خدمات VPN والخصوصية وعروض الإنترنت المتاحة. راجع عدد الأجهزة والمدة وشروط الأهلية والتفعيل لكل عرض قبل الدفع.": "Explore VPN, privacy and internet offers. Review devices, subscription terms, eligibility and activation before payment."});
exactArToEn['الاتصالات والإنترنت']='Connectivity & internet';
Object.assign(exactArToEn,{"نكمل الطلب؟": "Ready to check out?", "أكد الطلب دلوقتي، أو ضيف الاشتراك للسلة وكمل اختيار باقي منتجاتك.": "Check out now, or add this subscription to your cart and keep shopping.", "تأكيد الطلب دلوقتي": "Check out now", "هكمل تسوّق — ضيف ده للسلة": "Keep shopping — add to cart", "شراء الآن": "Buy now", "← كل المنتجات": "← All products"});
exactArToEn['السلة']='Cart';
exactArToEn['التنقل الرئيسي']='Main navigation';
Object.assign(exactArToEn,{
  "Claude Pro: حساب جاهز لمدة 7 أيام بـ456 جنيه بضمان دخول 30 دقيقة فقط، أو شهر كامل بـ1,300 جنيه بضمان كامل، حساب جاهز أو تفعيل على إيميلك.": "Claude Pro: seven-day ready-made account for EGP 456 with a 30-minute login-only warranty, or one month for EGP 1,300 with full-term warranty, ready-made or on your email.",
  "باقات Google AI Plus: تفعيل 6 شهور على إيميلك أو حساب جاهز لمدة سنة بـ290 جنيه بدون ضمان. اختر الباقة لمعرفة شروطها.": "Google AI Plus: six-month activation on your own email or a ready-made one-year account for EGP 290 with no warranty. Select the plan to review its terms.",
  "باقات Kling AI لتوليد الفيديو: Standard لمدة شهر بضمان كامل ورصيد من 1,000 إلى 1,300 كريدت بسعر 16 دولارًا، أو حزمة 1,100 كريدت بسعر 700 جنيه وضمان 5 أيام. اختر الباقة لمراجعة الرصيد والمدة والضمان. باقة Standard الاقتصادية الجديدة: 725–850 كريديت لمدة شهر بـ456 جنيه، قيد تأكيد مدة الضمان قبل إتاحة الشراء.": "Kling AI video-generation offers: Standard for one month with a full warranty and 1,000–1,300 credits for USD 16, or a 1,100-credit package for EGP 700 with a five-day warranty. Select a plan to review credits, duration and coverage. New budget Standard offer: 725–850 credits for one month at EGP 456; warranty duration is pending confirmation before ordering.",
  "عرض Veo 4 Ultra X20 حسب تسمية المورد: شهر واحد بـ1,540 جنيه و25,000 كريديت مشترك. التفعيل على إيميلك خلال 1–48 ساعة؛ الضمان لباقة GG Ultra فقط.": "Veo 4 Ultra X20, supplier naming: one month for EGP 1,540 with 25,000 shared credits. Email activation in 1–48 hours; warranty covers the GG Ultra package only.",
  "Gemini Plus — حساب جاهز — 12 شهر": "Gemini Plus — 12 months — ready-made account",
  "سجّل الدخول من الهاتف المحمول خلال 30 دقيقة من استلام الحساب.": "Sign in on your mobile device within 30 minutes of receiving the account.",
  "بدون ضمان": "No warranty",
  "250 كريديت Google Flow حسب عرض المورد": "250 Google Flow credits per supplier offer",
  "Gemini AI Hydrogen وAntigravity Hydrogen حسب وصف المورد.": "Gemini AI Hydrogen and Antigravity Hydrogen, as described by the supplier.",
  "Google Flow — 250 كريديت وGoogle Flow Music حسب العرض.": "Google Flow — 250 credits and Google Flow Music, according to the offer.",
  "400 GB مساحة تخزين وNano Banana للصور حسب وصف المورد.": "400 GB storage and Nano Banana image tools, as stated by the supplier.",
  "الاشتراك لمدة 12 شهرًا بدون ضمان لاستمرار الوصول.": "Twelve months of advertised access; no ongoing access warranty.",
  "يجب تسجيل الدخول باستخدام الهاتف المحمول خلال 30 دقيقة من استلام الحساب؛ المورد لا يتحمل مسؤولية تعذر الدخول بعد المهلة.": "Sign in on a mobile device within 30 minutes of delivery; the supplier is not responsible for failed sign-in after that window.",
  "أسماء الأدوات ومقدار الرصيد والتخزين كما وردت من المورد؛ تُراجع فعليًا قبل الدفع.": "Tool names, credits and storage are supplier-stated; confirm actual entitlements before paying.",
  "Claude Pro — شهر — جاهز أو على إيميلك": "Claude Pro — one month — ready-made or on your email",
  "حساب جاهز أو على إيميلك": "Ready-made or on your email",
  "حساب جاهز أو تفعيل على إيميلك": "Ready-made or on your email",
  "اختر حسابًا جاهزًا أو التفعيل على إيميلك عند تأكيد الطلب.": "Choose a ready-made account or activation on your email when confirming the order.",
  "ضمان كامل لمدة شهر": "Full one-month warranty",
  "مدة الاشتراك والضمان شهر كامل.": "Subscription and warranty cover one full month.",
  "التفعيل على إيميلك أو حساب جاهز حسب اختيارك.": "Choose activation on your email or a ready-made account.",
  "Claude Pro — حساب جاهز — 7 أيام": "Claude Pro — 7 days — ready-made account",
  "الدخول إلى الحساب الجاهز عبر رمز OTP حسب تعليمات التسليم.": "Sign in with the supplied OTP instructions.",
  "ضمان تسجيل الدخول 30 دقيقة فقط — بدون ضمان استمرار": "30-minute login-only warranty — no ongoing access warranty",
  "إمكانية استخدام Claude Pro للكتابة والبرمجة وتحليل الملفات ضمن حدود الحساب.": "Use Claude Pro for writing, coding and file analysis within account limits.",
  "ضمان تسجيل الدخول فقط خلال 30 دقيقة من الشراء.": "Login-only warranty for 30 minutes after purchase.",
  "لا يوجد ضمان لاستمرار الاشتراك بعد تسجيل الدخول؛ مدة الوصول المعلنة 7 أيام.": "No warranty for ongoing access after sign-in; advertised access is seven days.",
  "Standard — شهر — 725–850 كريديت": "Standard — one month — 725–850 credits",
  "الدخول بالبريد الإلكتروني وكلمة المرور المستلمة ورابط OTP.": "Sign in with the supplied email, password and OTP link.",
  "مدة الضمان قيد التأكيد — غير متاح للشراء مؤقتًا": "Warranty duration pending confirmation — ordering temporarily disabled",
  "725–850 كريديت عشوائي حسب الحساب": "Random 725–850 credits depending on account",
  "رصيد عشوائي بين 725 و850 كريديت عند التسليم.": "Random delivered balance of 725–850 credits.",
  "تحويل النص والصور إلى فيديو ضمن حدود الحساب.": "Text-to-video and image-to-video within account limits.",
  "إنشاء مشاهد ومؤثرات ومقاطع قصيرة مناسبة للمحتوى والإعلانات.": "Create scenes, effects and short clips for content and advertising.",
  "تحقق من الرصيد والصلاحية فور الاستلام.": "Check credits and validity immediately upon receipt.",
  "استهلاك الرصيد حسب الموديل والإعدادات؛ راجعها قبل التوليد.": "Credit usage varies by model and settings; check before generating.",
  "عند توقف الحساب خلال فترة الضمان المؤكدة، يُحسب الاسترداد وفق الرصيد غير المستخدم فقط.": "If the account stops working during the confirmed warranty, the refund is based on unused credits only.",
  "مدة الضمان غير مؤكدة بسبب تضارب شروط المورد؛ لا يمكن شراء هذه الباقة حتى تأكيدها.": "Supplier warranty terms conflict; ordering is disabled until duration is confirmed.",
  "Ultra X20 — 25,000 Shared Credits — شهر": "Ultra X20 — 25,000 Shared Credits — one month",
  "تفعيل على إيميلك": "Activation on your email",
  "تفعيل على البريد الإلكتروني": "Activation on your email",
  "مدة تجهيز الطلب والتفعيل من ساعة إلى 48 ساعة.": "Order preparation and activation take 1–48 hours.",
  "يشمل باقة Google (GG) Ultra فقط؛ تُؤكد مدة الضمان قبل الدفع": "GG Ultra package only; confirm warranty duration before payment",
  "25,000 كريديت مشترك": "25,000 shared credits",
  "25,000 كريديت بنظام المشاركة وليس رصيدًا فرديًا مستقلًا.": "25,000 shared credits, not a separate personal credit allocation.",
  "إنشاء فيديو بالذكاء الاصطناعي ضمن الأدوات والحدود المتاحة للباقة.": "AI video creation within the tools and limits available to this package.",
  "اسم المنتج ومواصفاته حسب المورد. لا يوجد وعد بجودة أو نموذج محدد غير مؤكد.": "Product naming and details follow the supplier offer; unspecified model or resolution is not guaranteed.",
  "مدة التسليم من ساعة إلى 48 ساعة.": "Delivery takes 1–48 hours.",
  "تغيير البريد الإلكتروني مرة واحدة مجانًا؛ التغييرات التالية برسوم.": "One email change is supported free; later changes incur a fee.",
  "يُمنع استخدام أدوات للحصول على الكريديت بطرق احتيالية.": "Fraudulent credit acquisition tools are prohibited.",
  "الضمان يغطي GG Ultra فقط؛ تُؤكد مدته قبل الدفع.": "Warranty covers GG Ultra only; confirm its duration before payment."
});
const exactEnToAr=Object.fromEntries(Object.entries(exactArToEn).map(([a,e])=>[e,a]));


  const PRODUCT_DESC_EN={
    "alight-motion-premium":"A one-year mobile video editing and motion graphics subscription for EGP 700 with a full one-year warranty.",
    "canva-business-admin":"A one-month Canva admin account for EGP 350 with up to 100 members and full warranty throughout the subscription.",
    "prezi":"Prezi Plus for one month: a private, non-shared account at EGP 450, with full warranty throughout the month.",
    "hedra":"Official Hedra Basic subscription for one month at $20: a ready account with full warranty, prepared within 2–3 hours.",
    "adobe-express":"Adobe Express Premium for 12 months: activation on your email or a ready-made account for EGP 499 with a 6-month warranty, or a redemption link for your account without a payment card for EGP 200 with no warranty.",
    "academic-pro":"Review your documents before submission with Turnitin similarity reports and AI-content detection from Academi. One month of Pro on your personal account.",
"cursor-pro":"Cursor Pro for coding for one year at $135. A 100% discount activation code on your personal account requiring an accepted payment card.",
"higgsfield-pro":"Higgsfield for AI image and video creation. Choose one month of Plus for US$28: 1,200 credits, a ready-made account, and a 25-day warranty. Monthly Starter and annual Pro are also available, each with its own allowance and delivery method.",
"windows-pro":"Windows 7 through 11 in one place: choose from 22 editions, each EGP 265 with lifetime activation for the purchased version and full warranty.",
    "chatgpt-teachers-k12":"A ChatGPT plan for K12 teachers lasting two years at EGP 400, without warranty.",
    "chatgpt-go":"One month of ChatGPT Go for EGP 290, delivered as a ready-to-use account with email and password and full warranty throughout the month.",
    "chatgpt-plus":"Choose a ready private account or activation on your own account. Review each plan for its price and warranty.",
    "gemini-pro":"Google AI Pro on your personal email for 18 months with a one-month warranty, three-month activation, or a monthly family invitation with 1,000 shared family credits.",
    "claude-pro":"Choose seven days with a five-day warranty or one month with full warranty.",
    "perplexity-pro":"A ready private Perplexity Pro account with full warranty under the current store offer.",
    "lovable-pro":"Build websites and apps with AI using Lovable. Monthly and annual plans include one year of Pro Lite with 300 total credits plus 5 daily, personal-email activation and full warranty.",
    "lovable-lite":"One year of Lovable Pro Lite with 300 total credits plus 5 daily, personal-email activation without a card and full warranty.",
    "runway-pro":"A 12-month Runway Pro subscription activated on your account with a redemption code, with a 6-month warranty.",
    "wink-ai":"A ready account for Wink AI tools.",
    "grok":"Only the 3-month SuperGrok plan is available for $68: a ready private account delivered with email and password, with full warranty for the subscription. All other plans are out of stock.",
    "gamma-plus":"Gamma Plus, Workspaces, and monthly or annual Gamma Pro plans for AI presentations.",
    "gamma-account":"One Gamma account with 10 workspaces, each including 2,000 credits.",
    "elevenlabs":"ElevenLabs Creator plans, including one full year on your personal account for EGP 4,500 without a payment card.",
    "heygen":"A ready HeyGen account with 1,250 credits.",
    "canva-pro":"Activate Canva Pro on your personal email.",
    "figma":"A 12-month Figma subscription.",
    "freepik":"A ready Freepik account for one month.",
    "duolingo":"A one-year Duolingo subscription on your personal email.",
    "elsa":"ELSA Speak subscription for pronunciation and conversation practice.",
    "coursera":"Coursera Premium for one year with a ready-to-use account and a 15-day replacement warranty. Plus plans have their own terms.",
    "quizizz":"Quizizz subscription activated on the customer's email.",
    "wordwall":"Wordwall Pro subscription for one month or one year.",
    "turnitin":"One-file similarity check with a similarity report.",
    "microsoft-365":"A one-year Microsoft 365 subscription.",
    "notion":"Notion Plus and Business plans with different durations.",
    "linkedin-premium":"LinkedIn Premium on your personal account, subject to the chosen plan and duration.",
    "zoom":"Zoom Pro subscriptions with multiple durations, delivered as a ready account or activated on your email.",
    "stealth-writer":"Humanize and text rewriting service.",
    "icloud":"An iCloud storage offer with a total capacity of 4 TB.",
    "surfshark":"A two-month Surfshark coupon.",
    "nordvpn":"A three-month NordVPN subscription.",
    "proton-vpn":"A one-year Proton VPN account for one device.",
    "hma-vpn":"A short-term HMA VPN offer.",
    "expressvpn":"A short-term ExpressVPN subscription.",
    "spotify":"Activate Spotify Premium on the customer's personal account.",
    "youtube":"Activate YouTube Premium on your personal account.",
    "kling":"Currently out of stock.",
    "grammarly":"Grammarly Pro with advanced writing, grammar correction, rewriting, and AI-powered assistance available in the plan.",
    "quillbot":"QuillBot Premium plans for 1, 3, 6, or 12 months. The annual plan costs EGP 1,200, averaging EGP 100 per month.",
    "envato":"Envato Elements Premium for EGP 450: stock videos, photos, templates and design assets with portal access credentials and full warranty. The subscription term is confirmed before payment.",
    "motion-array":"Coming soon to MASTER STORE.",
    "murf":"Coming soon to MASTER STORE.",
    "discord":"Discord Nitro membership for EGP 400: access for 25–45 days, 2 Server Boosts, and a changeable account password. The account registration country is random.",
    "midjourney":"This service is currently unavailable.",
    "leonardo-ai":"Leonardo AI for image creation, editing, and upscaling: monthly Premium for EGP 950 with a ready account and full warranty, or 8,500 credits for EGP 550. Select a plan for its details.",
    "manus-pro":"A one-month Manus Pro account with 4,000 credits plus 1,000 bonus credits, a 20-day warranty, delivered with email and password.",
    "manus":"All Manus credit plans, monthly Pro, and annual Pro with activation on your personal account.",
    "gumloop":"Automate workflows and connect AI-powered tasks.",
    "magic-patterns":"Create interfaces and digital experiences from text prompts.",
    "factory-pro":"A plan for developers and teams building software with AI assistance.",
    "framer-pro":"Design and publish interactive websites quickly with less complexity.",
    "supabase-pro":"Database, authentication, and backend infrastructure for digital projects.",
    "railway-hobby":"A Hobby plan for running and deploying projects and applications.",
    "pangram-pro":"Professional tools for content analysis and text workflows.",
    "supercut-pro":"A Pro plan for content creation and editing tools.",
    "wispr-flow-pro":"Smart voice dictation and speech-to-text while you work.",
    "mobbin-team":"A reference library for UI and UX design.",
    "granola-business":"AI-assisted meeting notes, organization, and follow-up.",
    "jam-team":"Record, share, and collaborate on website issues with your team.",
    "readwise-reader":"Save, organize, and review articles, books, and notes.",
    "waking-up":"Full access to the Waking Up app.",
    "linear-business":"Project and task management for teams on the Business plan.",
    "posthog-scale":"Product analytics and user behavior tools on the Scale plan.",
    "customerio-essentials":"Messaging and automated customer communication tools."
  };
  Object.assign(PRODUCT_DESC_EN,{
    "coursera-plus-trial-7d":"Seven days of Coursera Plus trial access for EGP 80 as a MASTER STORE fulfilment fee. Explore 10,000+ eligible courses and programs. No course certificates can be earned during the free trial.",
    "udemy-personal":"One month of Udemy Personal Plan for EGP 150: access to thousands of curated high-rated courses (Udemy lists more than 26,000), exercises, tests, and downloadable completion certificates for eligible completed courses.",
    "muse-ai":"Ready-made Muse AI account: 1 billion tokens for EGP 100 or 30 billion tokens for EGP 250. No warranty. Confirm account validity and actual usage conditions at handover.",
    "autodesk-apps":"Autodesk applications covered by activation, including AutoCAD, 3ds Max, and Revit, for three years at EGP 500 with a one-year warranty. Confirm licence type, the application/version list and activation method before payment.",
    "kaspersky-premium":"Kaspersky Premium for one year on one device, for Windows, with Premium VPN, 300-day warranty. Check device compatibility, activation country and delivery before ordering.",
    "avast-premium":"Avast Premium Security + VPN for one year on one device at EGP 300, with Premium VPN, 320-day warranty. Check device compatibility, activation country and delivery before ordering.",
    "mcafee-total-protection":"McAfee Total Protection for one year on one device at EGP 450, one-year warranty. Check device compatibility, activation country and delivery before ordering.",
    "norton-360-premium":"Norton 360 Premium for one year on one device at EGP 750, one-year warranty. Check device compatibility, activation country and delivery before ordering.",
    "grok-cursor-premium":"Grok Premium + Cursor Premium for one month at EGP 850, with a ready-made account, email address, account and mailbox passwords, and a full one-month warranty. Combine idea discussion and content drafting with help writing, understanding and editing code.",
    "cursor-grok-x-bundle":"The X Subscription Premium: Cursor Pro, SuperGrok and X Premium+ benefits for one month at EGP 1,000, activated on your personal email and connected accounts with a full one-month warranty. Send your email after ordering to confirm accounts and activation steps.",
    "visio-professional":"Activate Microsoft Visio Professional for flowcharts, organisation charts and network diagrams on Windows. Choose 2016, 2019 or 2021 for EGP 380 per version, or LTSC 2024 for EGP 350, with an activation guide.",
    "higgsfield-pro":"Higgsfield for AI image and video creation. Choose one month of Plus for US$28: 1,200 credits, a ready-made account, and a 25-day warranty. Monthly Starter and annual Pro are also available, each with its own allowance and delivery method.",
    "chatgpt-go":"Choose a private ChatGPT Go account for one month with full warranty or three months without warranty.",
    "chatgpt-plus":"Compare monthly ChatGPT Plus plans by account type, from activation or renewal on your own account to a ready private account. See the selected plan for price and warranty.",
    "gemini-pro":"One month of Google AI Pro for EGP 80, activated by invitation on your personal email. Review credits and warranty before payment.",
    "google-ai-plus":"Google AI Plus: six-month activation on your own email or a ready-made one-year account for EGP 290 with no warranty. Select the plan to review its terms.",
    "claude-pro":"Claude Pro on a ready account for 7 days with a 5-day warranty, or one month with full warranty on a ready account or your own email.",
    "hostinger":"One year of Hostinger Unlimited hosting on your personal email, with unlimited websites within plan resources, one eligible free domain for the first year and a 12-month warranty.",
    "lovable-pro":"Build websites and apps with one year of Lovable Pro on your own account, with full warranty, 100 monthly credits and 5 daily credits.",
    "elevenlabs":"ElevenLabs Creator discounts: a ready-made one-month account for EGP 450 (was EGP 500), or three months of Creator activation on your own account for EGP 1,100 (was EGP 1,250). A separate one-month Pro workspace package remains available for EGP 450 with 50,000 credits, a 25-day warranty and no voice cloning. Delivery and warranty vary by plan.",
    "heygen":"HeyGen plans for digital-avatar videos. Creator for one month includes 600 credits, a ready-made account for EGP 950 and a 25-day warranty, alongside the separate listed 1,250-credit offer.",
    "capcut-pro":"One month of CapCut Pro with a ready-to-use account and full warranty. Choose around 500 credits on two devices or 1,600 credits.",
    "freepik":"Freepik on your personal email: one-month Essential for US$15, or one-month Premium for US$24 with 20,000 credits, each with a one-month warranty. A separate ready-account download-only Premium offer is also available.",
    "adobe-cc":"Compare Adobe Creative Cloud Pro plans by duration, activation method and warranty. App access, storage and credits depend on the selected plan.",
    "expressvpn":"ExpressVPN access plans include two years on a ready-made account for US$55 with a full warranty throughout the term, alongside the three-day Basic offer. Review the selected plan terms.",
    "kling":"Kling AI video-generation offers: Standard for one month with a full warranty and 1,000–1,300 credits for USD 16, or a 1,100-credit package for EGP 700 with a five-day warranty. Select a plan to review credits, duration and coverage. New budget Standard offer: 725–850 credits for one month at EGP 456; warranty duration is pending confirmation before ordering.",
    "quizlet-plus":"One month of Quizlet Plus Unlimited for US$3.50, supplied as a ready-made account with a full one-month warranty. Flashcards, unlimited Learn rounds, practice tests and ad-free studying within service limits.",
    "truecaller-gold":"One year of Truecaller Gold for US$14, supplied as a ready-made account with store warranty. Gold Caller ID, a Gold badge and Premium benefits available for your country and device. Confirm warranty duration and phone-number setup before payment.",
    "ehunt-elite":"EHunt Elite for researching Etsy products, keywords and shops. One month for US$27 on a ready-made account with a full one-month warranty. Study competitors and improve listings using available data.",
    "storyblocks":"One month of Storyblocks for US$16, with a private non-shared account and full warranty. Unlimited downloads of assets included in the plan; confirm library coverage and licence type before payment.",
    "magiclight-pro":"MagicLight Pro for making videos from stories, scripts and images. A one-month store offer with 47,000 credits, a ready-made account and a one-month warranty for EGP 1,599. Consumption depends on the model and generation type.",
    "skillshare":"One month of Skillshare for US$6 on a ready-made private, non-shared account with a full one-month warranty. Membership classes cover design, photography, video editing and other creative skills.",
    "vercel-pro":"One month of Vercel Pro for EGP 750, activated on your personal account with a full one-month warranty. Deploy websites and web apps, preview changes and monitor usage within Pro plan limits.",
    "veo-ultra-x20":"Veo 4 Ultra X20, supplier naming: one month for EGP 1,540 with 25,000 shared credits. Email activation in 1–48 hours; warranty covers the GG Ultra package only.",
    "xtream-iptv":"Xtream IPTV lets you play a server’s channel list over the internet using Xtream Codes credentials. This offer assigns an Arabic-content server for one year or longer depending on the delivered access expiry. Read the guide for the difference between server and player, setup steps and data usage.",
    "picsart":"Picsart Pro provides tools for photo editing and preparing posts, stories and ads. Choose a private account term for your project, and compare the weekly plan without credits with the other plans that include 500 credits per month.",
    "humanizeai-pro":"HumanizeAI.pro helps refine written style and explore smoother alternatives. Use it to review drafts, messages, and product descriptions while preserving your original meaning.",
    "supergrok-coursera-bundle":"This bundle combines SuperGrok for conversations and thinking support with Coursera Plus for structured learning. It suits someone who wants to discuss a topic while following a course with its own syllabus and assessments.",
    "king-cobra-iptv":"King Cobra IPTV provides access to the channel and content list included by its server offer. Start by checking your viewing device, a compatible player, and the content you need.",
    "dino-iptv":"Dino IPTV offers access to the server’s available streaming content with subscription terms shown in the selected plan. Its suitability depends on device compatibility and the current content list.",
    "ilovepdf":"iLovePDF helps organise, convert, and prepare PDF documents for sharing. It is useful for arranging documents, reducing file size, or producing a supported office-file format.",
    "bdf-egypt-pro":"BDF Egypt Pro unlocks Pro tools on the BDF Egypt PDF website. It is useful for repetitive document work that benefits from consistent settings or processing several files in the same way.",
    "bdf-egypt-ai":"BDF Egypt Pro AI provides a file allowance for the included AI-processing tools, with Pro permissions under the offer. Check the file count and how usage is measured.",
    "we-gold-discount":"The WE Gold offer concerns a discount code for the base home-internet bill of eligible customers. Its practical value depends on eligibility and which bill components qualify.",
    "humanizeai-standard":"HumanizeAI.com Standard has separate allowances for rewriting, writing, and checking. It suits people reviewing several texts who need to understand the allowance for each operation.",
    "replit-core":"Replit Core supports browser-based coding and running projects with plan-based AI assistance. It suits trying an idea in an environment connecting code and execution.",
    "miro-pro":"Miro is a shared visual board for ideas, maps, and notes. It helps teams see relationships between steps and problems rather than leaving them in separate messages.",
    "scispace-premium":"One month of SciSpace Premium for EGP 750 on a ready private account with a full one-month store warranty. Includes 1,200 SciSpace Agent credits and tools for literature review, paper analysis and academic writing.",
    "consensus":"Consensus subscription for searching peer-reviewed papers and synthesising research findings: available as a 1-month Pro private account (EGP 840) or a 3-month institutional private account (EGP 1,344) with 50 Deep Searches per month.",
    "dreamina":"Dreamina access with 8,600 credits for visual and video generation across two options: Advanced for 1 month (EGP 2,052) or US for 7 days (EGP 2,166), each with a 3-day warranty.",
    "tod-mobile":"One-month TOD Mobile subscription for EGP 120 for smartphone streaming of included sports, films and series.",
    "veo-extension":"Veo 3 Ultra browser-extension bundle via flowcreatorai.site on a ready account for 30 days with a full 30-day warranty: choose 45,000 credits (EGP 699) or Unlimited per provider policy (EGP 950).",
    "instagram-followers":"Instagram followers from random international regions priced per 1,000 followers (minimum order 100): choose no-refill (EGP 50) or 30, 60, 90 or 365-day refill options.",
    "chatgpt-business":"One-month ChatGPT Business Workspace seat on your email for EGP 720 with a 30-day warranty, usually activated within 24 hours.",
    "telegram-premium":"Telegram Premium sent as an official gift to your personal Telegram username for 3 months (EGP 1,200), 6 months (EGP 1,942) or 12 months (EGP 2,600), covered by full-term warranty.",
    "amazon-prime-video":"Private ready-made Amazon Prime Video account for EGP 150, offering 25–30 days of access with a 25-day store warranty to watch included films and series.",
    "scribd-premium":"One month of Scribd Premium for EGP 100 on a ready-made account with a 30-day warranty, providing document library access and 2 document downloads during the month.",
    "brainfm":"One month (30 days) of Brain.fm for EGP 100 on a ready account with a 30-day warranty, offering focus, work and relaxation audio tracks.",
    "photoroom-max":"Seven-day PhotoRoom Max ready-made account for EGP 75 with a 7-day warranty for background removal and e-commerce product photo editing.",
    "kahoot-plus-gold":"Seven-day Kahoot Plus Gold trial ready account for EGP 100 with a full 7-day warranty, running interactive quizzes and activities for up to 200 participants per plan limits.",
    "veo-api-45k":"45,000 video-generation credits on an independent third-party intermediary platform for one month at EGP 1,061 with a 25-day warranty—not a direct Google Ultra subscription.",
    "muse-video-studio":"Muse Video Studio API third-party video-generation access key for one month at EGP 636 with a 15-day warranty, rated up to 250 × 10-second 720p clips under standard credit consumption."
  });
  const CATEGORY_EN={
    "إنشاء الفيديو":"Video creation","إنشاء الصور":"Image creation","الصوت والموسيقى":"Audio & music","البرمجة وتطوير المواقع":"Coding & websites","الكتابة والبحث":"Writing & research","العروض التقديمية":"Presentations","AI Tools":"AI Tools","التصميم":"Design","التعليم":"Education",
    "الإنتاجية":"Productivity","VPN والحماية":"VPN & Security","الترفيه":"Entertainment"
  };
  const CATALOG_EXACT_EN={
    "ChatGPT Go — 3 شهور — حساب جاهز بدون ضمان":"ChatGPT Go \u2014 3 months \u2014 ready account without warranty",
    "LinkedIn Premium Career — 3 شهور بدون ضمان":"LinkedIn Premium Career \u2014 3 months without warranty",
    "كود تفعيل لمرة واحدة يتطلب بطاقة Visa.":"Single-use activation code. A Visa card is required.",
    "لازم يكون عمر الحساب شهر على الأقل ولم يسبق له الاشتراك في Premium.":"Your account must be at least one month old and must never have had Premium.",
    "الكود للاستخدام مرة واحدة، بدون ضمان أو استرداد.":"Single-use code. No warranty or refund.",
    "Claude Pro — حساب جاهز — 7 أيام بضمان 5 أيام":"Claude Pro \u2014 ready account \u2014 7 days with a 5-day warranty",
    "مدة الاشتراك 7 أيام، والضمان أول 5 أيام فقط.":"Access lasts 7 days. The warranty covers only the first 5 days.",

    "ChatGPT Plus — CDK — شهر":"ChatGPT Plus — CDK — 1 month",
    "ضمان طوال الشهر باستثناء حظر الحساب":"One-month warranty excluding account bans",
    "كود تفعيل CDK؛ تحقق من طريقة التفعيل الآمنة قبل الدفع. لا تشارك رموز جلسة تسجيل الدخول.":"CDK activation code. Confirm the secure activation process before payment. Never share login session tokens.",
    "تأكد من أهلية الحساب وطريقة الاسترداد قبل الشراء.":"Check account eligibility and the redemption process before purchase.",
    "Premium — سنة":"Premium \u2014 1 year",
    "Business Admin — شهر — حتى 100 عضو":"Business Admin \u2014 1 month \u2014 up to 100 members",
    "حساب أدمن جاهز":"Ready admin account",
    "ضمان سنة كاملة":"Full one-year warranty",
    "ضمان كامل طوال مدة الاشتراك":"Full warranty throughout the subscription",
    "سجّل الدخول ببيانات الحساب. لو واجهت مشكلة على آيفون، جرّب تسجيل الدخول أولًا على أندرويد، ثم اربط الحساب ببريد Gmail شخصي واستخدم تسجيل الدخول عبر Google على آيفون.":"Sign in with the account details. If iPhone sign-in fails, sign in on Android first, link a personal Gmail address, then use Google sign-in on iPhone.",
    "يُوصى بربط الحساب ببريد Gmail شخصي بعد أول تسجيل دخول. مشاكل البريد الأصلي بعد ذلك خارج تغطية الضمان.":"Link a personal Gmail address after first sign-in. Subsequent issues with the original email are outside warranty coverage.",
    "تستلم بريد الحساب وتعليمات استلام كود التحقق بعد الدفع. اختار تسجيل الدخول بالبريد الإلكتروني في Canva، ثم أدخل كود التحقق.":"After payment you receive the account email and verification instructions. Choose email sign-in in Canva and enter the verification code.",
    "تاريخ انتهاء الاشتراك ممكن يختلف يوم أو يومين.":"The subscription expiry date may vary by one or two days.",
    "تستلم لينك استرداد لتفعيل اشتراك 12 شهرًا على حساب Adobe الشخصي بدون إضافة بطاقة بنكية.":"Redeem a 12-month subscription on your personal Adobe account using the supplied link, with no payment card required.",
    "افتح لينك الاسترداد وسجّل الدخول بحساب Adobe الشخصي لتفعيل الاشتراك.":"Open the redemption link and sign in to your personal Adobe account to activate the subscription.",
    "لينك استرداد على حسابك":"Redemption link for your account",
    "Adobe Express Premium — لينك استرداد بدون بطاقة":"Adobe Express Premium — redemption link, no card required",
    "لينك تفعيل على حسابك":"Activation link for your account",
    "تسليم لينك لتفعيل اشتراك 12 شهرًا على حسابك الشخصي. يلزم وجود بطاقة لإتمام التفعيل.":"Receive a link to activate a 12-month subscription on your personal account. A card is required to complete activation.",
    "التفعيل يحتاج بطاقة يضيفها العميل بنفسه على صفحة Adobe.":"Activation requires a card, entered by the customer directly on Adobe’s page.",
    "هذه الباقة بدون ضمان لمدة اشتراك 12 شهرًا.":"This 12-month subscription has no warranty.",
    "راجع شروط التفعيل والتجديد وأي رسوم ظاهرة على صفحة Adobe قبل التأكيد.":"Review activation and renewal terms and any charges shown on Adobe’s page before confirming.",

    "Adobe Express Premium — سنة":"Adobe Express Premium — 1 year",
    "تفعيل على إيميلك أو حساب جاهز":"Your email or a ready-made account",
    "إيميل العميل أو حساب جاهز":"Customer email or a ready-made account",
    "تفعيل الاشتراك على إيميلك أو تسليم حساب جاهز، حسب اختيارك عند تأكيد الطلب.":"Activate on your email or receive a ready-made account, as selected when confirming the order.",
    "مدة الاشتراك 12 شهرًا، ومدة الضمان 6 شهور.":"The subscription lasts 12 months; the warranty lasts 6 months.",
    "12 شهرًا بالسعر الشهري الرسمي":"12 months at the official monthly rate",
    "المرجع يعادل 12 × 9.99 دولار بالسداد الشهري، وليس سعر خطة سنوية.":"Reference is 12 × USD 9.99 on monthly billing, not an annual-plan price.",

    "ChatGPT Plus — تفعيل أو تجديد على حسابك":"ChatGPT Plus — activation or renewal on your account",
    "تفعيل اشتراك Plus جديد أو تجديده على حسابك الشخصي.":"Activate a new Plus subscription or renew it on your personal account.",
    "SuperGrok — 3 شهور بضمان كامل":"SuperGrok — 3 months with full warranty",
    "3 أشهر بالسعر الشهري الرسمي":"3 months at the official monthly rate",
    "تقارير التشابه من Turnitin، أما تقارير كشف AI فمن أداة Academi الخاصة وليست تقرير Turnitin AI.":"Similarity reports come from Turnitin. AI reports use Academi’s own detector and are not Turnitin AI reports.",
    "بحسب Academi، لا تُضاف الملفات المفحوصة إلى مستودع Turnitin العالمي.":"According to Academi, checked files are not added to Turnitin’s global repository.",

    "متاح":"Available",
    "قريبًا":"Coming soon",
    "غير متوفر":"Unavailable",
    "ChatGPT Go — حساب جاهز":"ChatGPT Go — Ready-made account",
    "تسليم بيانات الحساب الجاهز: الإيميل وكلمة المرور.":"Receive the email and password for a ready-to-use account.",
    "ضمان كامل طوال الشهر":"Full warranty throughout the month",
    "حدود الاستخدام والأدوات حسب خطة ChatGPT Go.":"Tools and usage limits follow the ChatGPT Go plan.",
    "ChatGPT Plus — حساب جاهز":"ChatGPT Plus — Ready-made account",
    "ChatGPT Plus — على حسابك الشخصي":"ChatGPT Plus — On your personal account",
    "تسليم بيانات حساب جاهز.":"Delivery of ready-made account credentials.",
    "يتم تسليم حساب جاهز؛ لا يتم التفعيل على حساب العميل في هذه الباقة.":"A ready-made account is delivered; this plan does not activate your own account.",
    "الضمان يُؤكد قبل الدفع":"Warranty is confirmed before payment",
    "Creator — تفعيل على حسابك":"Creator — Activation on your account",
    "131 Credit شهريًا":"131 credits per month",
    "ChatGPT للمعلمين K12":"ChatGPT for K12 Teachers",
    "ChatGPT للمعلمين K12 — بدون ضمان":"ChatGPT for K12 Teachers — No warranty",
    "الباقة مخصصة للمعلمين K12؛ شروط الأهلية والتفعيل تُؤكد قبل الدفع.":"This plan is for K12 teachers; eligibility and activation requirements are confirmed before payment.",
    "مدة الباقة سنتان وبدون ضمان.":"The plan lasts two years and has no warranty.",
    "تسليم Gmail + كلمة المرور + بيانات التحقق الثنائي (2FA).":"Delivery: Gmail, password, and two-factor authentication (2FA) details.",
    "حساب خاص غير مشترك":"Private, non-shared account",
    "ChatGPT Plus — بدون ضمان":"ChatGPT Plus — No warranty",
    "بدون ضمان":"No warranty",
    "طريقة التفعيل تُؤكد قبل الدفع.":"Activation method is confirmed before payment.",
    "نوع الحساب يُؤكد قبل الدفع":"Account type is confirmed before payment",
    "هذه الباقة لمدة شهر وبدون ضمان.":"This plan lasts one month and has no warranty.",
    "2,250 Credit شهريًا":"2,250 credits per month",
    "رصيد كود التفعيل يُؤكد قبل الدفع":"Activation-code credits are confirmed before payment",
    "الرصيد الشهري يتجدد كل دورة فوترة، ولا ينتقل الرصيد غير المستخدم للشهر التالي.":"Monthly credits reset each billing cycle; unused credits do not roll over.",
    "مرجع المقارنة هو خطة Manus Pro الأساسية: 4,000 Credit شهريًا، بسعر معلن 17 دولارًا شهريًا عند الدفع السنوي؛ الإجمالي المحسوب 204 دولارات.":"Reference: entry-level Manus Pro with 4,000 monthly credits, advertised at $17/month billed annually; calculated total $204.",
    "اسم Pro يشمل مستويات رصيد مختلفة؛ رصيد كود المتجر يُؤكد قبل الدفع.":"Pro includes multiple credit tiers; confirm the store activation-code allowance before payment.",
    "ضمان كامل":"Full warranty",
    "حساب العميل الشخصي":"Customer's personal account",
    "حساب العميل":"Customer account",
    "حساب شخصي":"Personal account",
    "حساب خاص":"Private account",
    "حساب خاص جاهز":"Ready private account",
    "حساب جاهز":"Ready-made account",
    "بيانات دخول الحساب":"Account login credentials",
    "إيميل وكلمة مرور":"Email and password",
    "حسب المتوفر":"Subject to availability",
    "حسب العرض":"According to the offer",
    "تفعيل على حساب العميل.":"Activation on the customer's account.",
    "تفعيل على البريد الشخصي.":"Activation on your personal email.",
    "تفعيل على بريد العميل.":"Activation on the customer's email.",
    "تفعيل مباشر على حساب Lovable":"Direct activation on the Lovable account.",
    "تسليم حساب جاهز.":"Ready account delivery.",
    "تسليم حساب جاهز":"Ready account delivery.",
    "تسليم حساب.":"Account delivery.",
    "تسليم حساب":"Account delivery.",
    "تسليم حساب خاص.":"Private account delivery.",
    "تسليم حساب مشترك.":"Shared account delivery.",
    "دعوة أو حساب":"Invitation or account",
    "دعوة أو حساب.":"Invitation or account.",
    "دعوة إلى Team.":"Team invitation.",
    "تسليم أو تفعيل":"Delivery or activation",
    "شخصي أو جاهز":"Personal or ready-made account",
    "مشاركة عائلية":"Family sharing",
    "دعوة Apple ID عبر المشاركة العائلية.":"Apple ID invitation via Family Sharing.",
    "خدمة ملف — بدون حساب":"File service — no account required",
    "حساب فردي":"Individual account",
    "حساب جاهز — جهاز واحد":"Ready account — one device",
    "حساب واحد — الحد الأقصى للكمية 1":"One account — maximum quantity: 1",
    "حساب العميل الشخصي — بدون طلب كلمة مرور Gmail":"Customer's personal account — Gmail password is not requested",
    "احتفظ بالبيانات الأصلية":"Keep the original account details",
    "احتفظ بإعدادات الفريق":"Keep the original team settings",
    "احتفظ بالبيانات الأصلية عند استلام حساب جاهز":"Keep the original credentials when receiving a ready account",
    "غير محدد":"Not specified","غير محددة":"Not specified",
    "يُؤكد قبل الدفع":"Confirmed before payment","يُحدد قبل الدفع":"Confirmed before payment",
    "يُحدد حسب المتوفر":"Subject to availability",
    "على حسابك الشخصي":"On your personal account",
    "دعوة للحساب/الفريق":"Account/team invitation",
    "خدمة بدون حساب":"No-account service",
    "مشترك":"Shared","عائلي":"Family",
    "الخدمة غير متوفرة حاليًا.":"This service is currently unavailable.",
    "المخزون غير متوفر حاليًا.":"Currently out of stock.",
    "المخزون منتهٍ حاليًا.":"Currently out of stock.",
    "قريبًا في MASTER STORE.":"Coming soon to MASTER STORE.",
    "فحص ملف":"File check","ملف واحد":"One file",
    "اشتراك واحد":"Single subscription","بريد + كلمة مرور.":"Email and password.","اشتراك كامل":"Full subscription","خطة سنوية":"Annual plan","خطة شهر":"Monthly plan",
    "حساب Freepik":"Freepik account","كوبون شهرين":"2-month coupon",
    "عرض HMA":"HMA offer","عرض 10 أيام":"10-day offer",
    "300 Credit + 5 Credits يوميًا لمدة سنة":"300 credits + 5 daily credits for one year",
    "1,000 Credit شهريًا":"1,000 credits per month",
    "1,000 Credit شهريًا للحساب الرئيسي فقط":"1,000 credits per month for the main account only",
    "تفعيل على حسابك عبر كود استرداد.":"Activated on your account with a redemption code.",
    "تفعيل على حسابك الشخصي عبر كود تفعيل.":"Activated on your personal account with an activation code.",
    "20,000 Credit إجماليًا":"20,000 total credits",
    "Credits الخطة — العدد الدقيق يُؤكد قبل الدفع":"Plan credits — exact amount confirmed before payment",
    "لا يتم تخزين بيانات دخولك داخل الموقع.":"Your login credentials are not stored on this website.",
    "السعر خاص بعرض المتجر الحالي.":"This price applies to the current store offer.",
    "يفضل عدم تغيير كلمة المرور حتى لا تتأثر خدمة الدعم/الضمان.":"Avoid changing the password so support and warranty coverage are not affected.",
    "طريقة التسليم والضمان يتم تأكيدهما قبل التحويل.":"Delivery and warranty details are confirmed before payment.",
    "غيّر كلمة المرور فور الاستلام.":"Change the password immediately after delivery.",
    "لا يوجد ضمان لنسيان كلمة المرور.":"Password loss is not covered by warranty.",
    "لا يوجد اعتراض على عدم وجود Credits في باقة 7 أيام.":"The 7-day plan does not guarantee included credits.",
    "يمكن الاعتراض إذا كان الرصيد المتفق عليه غير موجود.":"Contact support if the agreed credit balance is missing.",
    "الخدمة لا تضمن درجة أكاديمية أو نتيجة معينة.":"The service does not guarantee a specific academic grade or result.",
    "بعد فتح/استخدام رابط التفعيل يُعتبر مستهلكًا ولا يمكن إعادة استخدامه.":"Once the activation link is opened or used, it is consumed and cannot be reused.",
    "لا يوجد ضمان 100% لتجاوز كل أدوات كشف المحتوى بالذكاء الاصطناعي.":"There is no 100% guarantee of bypassing every AI-content detector."
  };
  Object.assign(CATALOG_EXACT_EN,{
    "SuperGrok شهر + Coursera Plus شهر":"SuperGrok 1 month + Coursera Plus 1 month",
    "حسابات جاهزة للخدمتين":"Ready accounts for both services",
    "تسليم حسابات جاهزة للخدمتين: إيميل + كلمة مرور + طريقة الوصول لكود التحقق لكل حساب.":"Ready accounts for both services: email, password and verification-code access for each account.",
    "Pro — شهر · عرض 48 ساعة":"Pro — 1 month · 48-hour offer",
    "يُؤكد مع الدعم قبل الدفع":"Confirm with support before payment",
    "خطة البداية — شهر":"Starter plan — 1 month",
    "210 كريدت":"210 credits",
    "اشتراك فردي":"Individual subscription",
    "تسليم بيانات الدخول ورابط السيرفر بعد تأكيد الطلب والدفع.":"Login details and server link supplied after order and payment confirmation.",
    "اشتراك سنوي — 2,000 Credits":"Annual subscription — 2,000 Credits",
    "2,000 كريدت":"2,000 credits",
    "كود تفعيل بعد تأكيد الطلب والدفع.":"Activation code supplied after order and payment confirmation.",
    "Pro AI — 100 ملف":"Pro AI — 100 files",
    "100 ملف":"100 files",
    "Pro AI — 500 ملف":"Pro AI — 500 files",
    "500 ملف":"500 files",
    "Pro AI — 1000 ملف":"Pro AI — 1,000 files",
    "1000 ملف":"1,000 files",
    "كود خصم 50% على الفاتورة الأساسية":"50% discount code on base bill",
    "تفعيل على اشتراكك الحالي":"Activation on your existing subscription",
    "بعد تأكيد الأهلية والدفع، تستلم كود الخصم وصيغة طلبه كاملة لتفعيله.":"After confirming eligibility and payment, receive the discount code and full activation request wording.",
    "75,000 كلمة HumanizeAI شهريًا":"75,000 HumanizeAI words per month",
    "Pro — تفعيل على حسابك الشخصي":"Pro — activation on your personal account",
    "تفعيل على حسابك الشخصي":"Activation on your personal account",
    "تفعيل اشتراك Pro على حسابك الشخصي في Academi.cx.":"Activate Pro on your personal Academi.cx account.",
    "ChatGPT Go — CDK — شهر":"ChatGPT Go — CDK — 1 month",
    "تُؤكد شروط الضمان قبل الدفع":"Warranty terms confirmed before payment",
    "كود استرداد ورابط تفعيل؛ تحقق من مصدر الرابط وأهلية الحساب قبل الدفع.":"Redemption code and activation link; verify the link source and account eligibility before payment.",
    "Claude Pro — شهر — جاهز أو على إيميلك":"Claude Pro — 1 month — ready or on your email",
    "حساب جاهز أو تفعيل على إيميلك":"Ready account or email activation",
    "اختر حسابًا جاهزًا أو التفعيل على إيميلك عند تأكيد الطلب.":"Choose a ready-made account or activation on your email when confirming the order.",
    "الدخول إلى الحساب الجاهز عبر رمز OTP حسب تعليمات التسليم.":"Sign in to the ready account via an OTP code according to delivery instructions.",
    "تسليم حساب جاهز، وقد يطلب كود دخول أول مرة.":"Ready account delivered; first sign-in may require a login code.",
    "Pro — سنة كاملة":"Pro — 1 full year",
    "لا يحتوي على كريدت — اشتراك Pro فقط":"No credits included — Pro subscription only",
    "Pro — سنة — حسابك الشخصي":"Pro — 1 year — your personal account",
    "تفعيل على حسابك":"Activation on your account",
    "تفعيل على حسابك الشخصي في Lovable.":"Activate on your personal Lovable account.",
    "تسليم حساب جاهز خلال 5 دقائق":"Ready account delivered within 5 minutes",
    "شهر":"1 month",
    "حساب جاهز؛ التفاصيل تُؤكد قبل الدفع.":"Ready-made account; details confirmed before payment.",
    "Grok Plus — أسبوع — حساب خاص جاهز":"Grok Plus — 1 week — ready private account",
    "Plus — شهر — حساب خاص":"Plus — 1 month — private account",
    "تسليم بيانات حساب خاص.":"Private account login details supplied.",
    "Pro — شهر على إيميلك":"Pro — 1 month on your email",
    "ضمان 25 يومًا":"25-day warranty",
    "4,400–5,400 كريدت بحسب المورد":"4,400–5,400 credits depending on supplier",
    "تفعيل على حساب العميل بعد تأكيد طريقة التفعيل الآمنة مع الدعم.":"Activate on the customer account after confirming the secure activation method with support.",
    "تفعيل Gamma Pro على إيميلك الشخصي.":"Activate Gamma Pro on your personal email.",
    "Creator — اشتراك شهر":"Creator — 1-month subscription",
    "Basic — اشتراك رسمي":"Basic — official subscription",
    "تسليم حساب جاهز خلال ساعتين إلى 3 ساعات.":"Ready account delivered within 2 to 3 hours.",
    "تسليم حساب جاهز خلال 5–6 ساعات.":"Ready account delivered within 5–6 hours.",
    "Creator — شهر — 600 كريدت — ضمان 25 يومًا":"Creator — 1 month — 600 credits — 25-day warranty",
    "تسليم البريد الإلكتروني وكلمة المرور ومفتاح الإعداد.":"Receive the email, password and setup key.",
    "تفعيل على البريد الشخصي خلال وقت قصير.":"Activated on your personal email shortly.",
    "Canva Pro — دعوة فريق — شهر":"Canva Pro — team invite — 1 month",
    "حسابك داخل فريق":"Your account in a team",
    "ضمان 30 يوم":"30-day warranty",
    "رابط دعوة يستخدم مرة واحدة لحساب واحد.":"Single-use invite link for one account.",
    "Freepik Premium — تحميل فقط":"Freepik Premium — downloads only",
    "Premium — سنة — كود تفعيل (قيد التأكيد)":"Premium — 1 year — activation code (pending confirmation)",
    "كود تفعيل؛ شروط التفعيل والأهلية قيد التحقق.":"Activation code; terms and eligibility under review.",
    "Creative Cloud Pro — حساب خاص جاهز — شهر":"Creative Cloud Pro — ready private account — 1 month",
    "حساب خاص جاهز — مش Team ولا دعوة":"Ready private account — not Team or invite",
    "تسليم بيانات دخول حساب أدوبي جاهز خاص للاستخدام لمدة شهر، من دون دعوة أو الانضمام إلى Team. يُراجَع تاريخ انتهاء الاشتراك وشروط الفوترة قبل التسليم.":"Ready private Adobe account credentials for 1 month, no team invite required. Subscription expiry and billing status are checked before delivery.",
    "Creative Cloud Pro — تفعيل رسمي":"Creative Cloud Pro — official activation",
    "تفعيل رسمي على حسابك الشخصي":"Official activation on your personal account",
    "تفعيل رسمي على حسابك الشخصي.":"Official activation on your personal account.",
    "Creative Cloud Pro — حساب خاص جاهز 3 شهور":"Creative Cloud Pro — ready private account — 3 months",
    "4000 كريديت حسب العرض":"4,000 credits as stated in offer",
    "تسليم بيانات دخول حساب خاص جاهز للاستخدام؛ لا يحتاج قبول دعوة أو الانضمام إلى Team. يتم توضيح حالة الاشتراك أو الفترة التجريبية وتاريخ انتهائها قبل الدفع. التسليم السريع بالبريد الإلكتروني وكلمة المرور.":"Ready private account credentials; no team invite required. Subscription or trial status and expiry date are confirmed before payment. Fast email and password delivery.",
    "12 شهر — على إيميلك الشخصي":"12 months — on your personal email",
    "لينك تفعيل على حسابك الشخصي":"Activation link for your personal account",
    "تسليم لينك تفعّله مباشرة على حسابك الشخصي.":"Receive a link to redeem directly on your personal account.",
    "Plus تابع لـOrg — سنة — ضمان 4 شهور":"Organization Plus — 1 year — 4-month warranty",
    "اشتراك Coursera Plus تابع لـOrg لمدة سنة.":"One-year Organization-linked Coursera Plus subscription.",
    "Plus تابع لـOrg — سنة — ضمان كامل":"Organization Plus — 1 year — full warranty",
    "Plus مستقل — شهر":"Standalone Plus — 1 month",
    "تفعيل اشتراك Coursera Plus لمدة شهر.":"Activate Coursera Plus for one month.",
    "سنة":"1 year",
    "ترسل الملف المطلوب فحصه.":"Send the file you want checked.",
    "حساب جاهز أو تفعيل":"Ready account or activation",
    "تفعيل على البريد الشخصي أو حساب جاهز؛ قد يحتاج OTP.":"Personal email activation or ready account; OTP may be required.",
    "حساب شخصي أو جاهز؛ قد يتطلب OTP":"Personal or ready account; OTP may be required",
    "Business — 3 شهور — رابط تفعيل":"Business — 3 months — activation link",
    "مساحة العمل الخاصة بك":"Your own workspace",
    "3 شهور حسب المورد — قيد تأكيد الترخيص":"3 months per supplier — licence under confirmation",
    "رابط تفعيل لمساحة عمل لم تستخدم الترقية من قبل؛ يتطلب وسيلة دفع، تُراجع الشروط قبل التفعيل.":"Activation link for a workspace with no prior upgrade; requires a payment method, review terms before activation.",
    "كود استرداد للحصول على رابط عرض بقيمة 0 دولار، يتطلب بطاقة Visa صالحة.":"Redemption code for a USD 0 promo link; requires a valid Visa card.",
    "Premium Business Duo — شهران":"Premium Business Duo — 2 months",
    "ضمان شهرين":"2-month warranty",
    "تفعيل على حساب العميل؛ تؤكد طريقة التفعيل مع الدعم قبل الدفع.":"Activate on customer account; confirm activation method with support before payment.",
    "LinkedIn Learning Premium — شهران":"LinkedIn Learning Premium — 2 months",
    "ضمان التفعيل وتسجيل الدخول فقط":"Activation and sign-in warranty only",
    "تفعيل على حساب العميل بعد تأكيد الأهلية وطريقة التفعيل الآمنة.":"Activate on customer account after confirming eligibility and secure activation method.",
    "Sales Navigator Advanced — شهر (قيد التأكيد)":"Sales Navigator Advanced — 1 month (pending confirmation)",
    "ضمان شهر (حسب العرض المعلن، قيد التأكيد)":"1-month warranty (as advertised, pending confirmation)",
    "قيد التأكيد مع المورد قبل إتاحة الشراء.":"Pending confirmation with supplier before purchase opens.",
    "Zoom Pro — شهر (حساب جاهز)":"Zoom Pro — 1 month (ready account)",
    "Zoom Pro — سنة":"Zoom Pro — 1 year",
    "Zoom Pro — شهر على بريدك":"Zoom Pro — 1 month on your email",
    "ضمان 14 يوم":"14-day warranty",
    "تسليم بيانات دخول الحساب.":"Account login details supplied.",
    "Zoom Pro — وصول تجريبي 28 يوم":"Zoom Pro — 28-day trial access",
    "حساب جاهز — تجريبي":"Ready account — trial",
    "ضمان 28 يوم":"28-day warranty",
    "تجهيز حساب تجريبي؛ التنفيذ يحتاج انتظارًا ويُوضح قبل الدفع.":"Trial account provisioning; processing requires wait time confirmed before payment.",
    "50 عملية إعادة صياغة يوميًا":"50 paraphrases per day",
    "150 عملية إعادة صياغة يوميًا":"150 paraphrases per day",
    "تفعيل كوبون ويتطلب بطاقة.":"Coupon activation; card required.",
    "تسليم حساب جاهز — لا يحتاج بطاقة":"Ready account supplied — no card required",
    "تسليم بريد/حساب جاهز مع كود يقدمه المتجر عند الحاجة.":"Ready email/account delivered with a store-provided code when needed.",
    "تفعيل":"Activation",
    "رابط تفعيل على حساب العميل.":"Activation link on customer account.",
    "رابط تفعيل ويتطلب بطاقة.":"Activation link; card required.",
    "1,100 كريدت":"1,100 credits",
    "Kling AI — شهر — 750–1100 كريدت":"Kling AI — 1 month — 750–1,100 credits",
    "دخول مباشر بالبيانات المستلمة.":"Direct sign-in with supplied credentials.",
    "AI Pro — شهر — حساب جاهز — ضمان 20 يومًا":"AI Pro — 1 month — ready account — 20-day warranty",
    "ضمان 20 يومًا":"20-day warranty",
    "2000 طلب AI":"2,000 AI prompts",
    "تسليم تلقائي بعد تأكيد الدفع: بريد Outlook وبيانات الوصول إليه وكلمة مرور Grammarly.":"Automated delivery after payment confirmation: Outlook email, mailbox credentials and Grammarly password.",
    "شهرين":"2 months",
    "تفعيل سريع وتسليم التفاصيل بعد تأكيد الطلب.":"Fast activation and credential delivery after order confirmation.",
    "3 أشهر":"3 months",
    "6 أشهر":"6 months",
    "12 شهر — سنة كاملة":"12 months — 1 full year",
    "شهر — حساب خاص جاهز — ضمان كامل":"1 month — ready private account — full warranty",
    "تسليم بيانات الدخول للحساب مع ضمان كامل طوال الشهر.":"Account login details supplied with a full warranty throughout the month.",
    "Premium — شهر — حساب جاهز":"Premium — 1 month — ready account",
    "رصيد — 3,300 كرديت":"Credits — 3,300 credits",
    "3,300 كرديت":"3,300 credits",
    "تسليم حساب جاهز بالبريد الإلكتروني وكلمة المرور.":"Ready account supplied with email and password.",
    "رصيد — 4,000 كرديت":"Credits — 4,000 credits",
    "4,000 كرديت":"4,000 credits",
    "Pro شهر — 4,000 + 1,000 كرديت مجانًا":"Pro 1 month — 4,000 + 1,000 free credits",
    "4,000 كرديت + 1,000 كرديت مجانًا = 5,000 كرديت":"4,000 + 1,000 bonus credits = 5,000 credits",
    "تسليم حساب Pro جاهز بالبريد الإلكتروني وكلمة المرور.":"Ready Pro account supplied with email and password.",
    "Pro — سنة كاملة · 80 دولار":"Pro — 1 full year · USD 80",
    "4,000 كرديت شهريًا":"4,000 credits per month",
    "تفعيل اشتراك Pro السنوي على حسابك الشخصي.":"Activate annual Pro on your personal account.",
    "دعوة أو حساب جاهز.":"Invite or ready-made account.",
    "حساب أو Organization.":"Account or Organization.",
    "تفعيل على إيميلك أو تسليم حساب جاهز، حسب اختيارك.":"Email activation or ready account, your choice.",
    "Core — سنة كاملة":"Core — 1 full year",
    "رصيد استخدام 20 دولارًا شهريًا":"USD 20 monthly usage credit",
    "تفعيل Replit Core على إيميلك الشخصي.":"Activate Replit Core on your personal email.",
    "تفعيل اشتراك Miro على إيميلك الشخصي.":"Activate Miro on your personal email.",
    "Premium — شهر — حساب خاص":"Premium — 1 month — private account",
    "1,200 كريدت لـ SciSpace Agent خلال شهر الاشتراك":"1,200 SciSpace Agent credits during the subscription month",
    "تسليم سريع لبيانات الحساب الخاص بعد تأكيد الدفع.":"Fast delivery of private account details after payment confirmation.",
    "Pro — شهر":"Pro — 1 month",
    "تُؤكد حدود Pro قبل الدفع":"Pro limits confirmed before payment",
    "تُؤكد طريقة التفعيل والتسليم مع الدعم قبل الدفع.":"Activation and delivery method confirmed with support before payment.",
    "المؤسسات — 3 شهور — 50 Deep Search شهريًا":"Enterprise — 3 months — 50 Deep Search/mo",
    "حساب خاص تابع لمؤسسة":"Organization-linked private account",
    "50 بحث Deep Search شهريًا":"50 Deep Search queries per month",
    "Advanced — شهر — 8600 كريدت":"Advanced — 1 month — 8,600 credits",
    "دخول مباشر":"Direct sign-in",
    "8600 كريدت":"8,600 credits",
    "US — 7 أيام — 8600 كريدت":"US — 7 days — 8,600 credits",
    "يُؤكد نوع التسليم قبل الدفع":"Delivery type confirmed before payment",
    "Mobile — شهر — للموبايل فقط":"Mobile — 1 month — mobile only",
    "تُؤكد طريقة التفعيل قبل الدفع":"Activation method confirmed before payment",
    "لا ينطبق":"Not applicable",
    "45000 كريدت — 30 يوم":"45,000 credits — 30 days",
    "ضمان كامل لمدة 30 يوم":"Full 30-day warranty",
    "45000 كريدت":"45,000 credits",
    "Unlimited وفق سياسة المزوّد — 30 يوم":"Unlimited per provider policy — 30 days",
    "Unlimited وفق حدود المزوّد":"Unlimited per provider limits",
    "بدون تعويض — 1000 متابع":"No refill — 1,000 followers",
    "مدة التنفيذ تُؤكد قبل الدفع":"Delivery timeframe confirmed before payment",
    "رابط الحساب فقط":"Account link only",
    "التعويض حسب شروط الباقة والمزوّد":"Refill per plan and provider terms",
    "1000 متابع":"1,000 followers",
    "تعويض 30 يوم — 1000 متابع":"30-day refill — 1,000 followers",
    "تعويض 60 يوم — 1000 متابع":"60-day refill — 1,000 followers",
    "تعويض 90 يوم — 1000 متابع":"90-day refill — 1,000 followers",
    "تعويض سنة — 1000 متابع":"1-year refill — 1,000 followers",
    "ChatGPT Business — مقعد — شهر":"ChatGPT Business — 1 seat — 1 month",
    "مقعد في Workspace على بريدك":"Workspace seat on your email",
    "أرسل بريد ChatGPT الصحيح؛ التفعيل خلال 24 ساعة.":"Send your ChatGPT email; activated within 24 hours.",
    "ضمان 90 يوم":"90-day warranty",
    "هدية على اسم مستخدم Telegram؛ لا نحتاج كلمة المرور.":"Gifted to your Telegram username; no password required.",
    "ضمان 180 يوم":"180-day warranty",
    "ضمان 365 يوم":"365-day warranty",
    "Prime Video — 25–30 يومًا":"Prime Video — 25–30 days",
    "ضمان 25 يوم":"25-day warranty",
    "تسليم بيانات الدخول وتعليمات الاستخدام.":"Login details and usage instructions supplied.",
    "Scribd Premium — شهر":"Scribd Premium — 1 month",
    "تسليم بريد وكلمة مرور.":"Email and password supplied.",
    "تسليم حساب وفق تعليمات الطلب.":"Account delivered per order instructions.",
    "ضمان 7 يوم":"7-day warranty",
    "تسليم الحساب وتعليمات تسجيل الدخول.":"Account and sign-in instructions supplied.",
    "Kahoot Plus Gold — تجربة 7 أيام":"Kahoot Plus Gold — 7-day trial",
    "تسليم الحساب التجريبي.":"Trial account supplied.",
    "Ultra X20 — 25,000 Shared Credits — شهر":"Ultra X20 — 25,000 Shared Credits — 1 month",
    "تفعيل على البريد الإلكتروني":"Activation on your email",
    "تفعيل على إيميلك":"Activation on your email",
    "يشمل باقة Google (GG) Ultra فقط؛ تُؤكد مدة الضمان قبل الدفع":"Includes Google (GG) Ultra only; warranty duration confirmed before payment",
    "25,000 كريديت مشترك":"25,000 shared credits",
    "مدة تجهيز الطلب والتفعيل من ساعة إلى 48 ساعة.":"Order processing and activation take 1 to 48 hours.",
    "Substance 3D — 3 شهور — رابط تفعيل":"Substance 3D — 3 months — activation link",
    "حساب Adobe الخاص بك":"Your personal Adobe account",
    "غير محدد من المورد":"Not specified by supplier",
    "رابط تفعيل على حساب Adobe؛ شروط الأهلية قيد التأكيد.":"Activation link on your Adobe account; eligibility terms under review.",
    "45,000 Credits — شهر — منصة وسيطة":"45,000 Credits — 1 month — intermediary platform",
    "وصول لمنصة وسيطة":"Intermediary platform access",
    "يُسلّم الوصول إلى المنصة الوسيطة بعد تأكيد التوفر؛ لا تفعيل مباشر على Google.":"Access to the intermediary platform is supplied once confirmed; not directly activated on Google.",
    "250 فيديو × 10 ثوانٍ — شهر":"250 videos × 10 seconds — 1 month",
    "مفتاح وصول لمنصة طرف ثالث":"Third-party platform access key",
    "ضمان 15 يومًا":"15-day warranty",
    "تسليم الوصول إلى منصة Muse Video Studio؛ يُؤكد مع الدعم قبل الدفع.":"Muse Video Studio platform access supplied; confirm with support before payment.",
    "1 شهر":"1 month",
    "3 شهر":"3 months",
    "6 شهر":"6 months",
    "12 شهر":"12 months",
    "حساب جاهز أو على إيميلك":"Ready account or email activation"
  });
  Object.assign(exactArToEn,{"إنشاء مخططات انسيابية لتوضيح خطوات العمل واتخاذ القرار.": "Create flowcharts to explain workflows and decisions.", "رسم هياكل تنظيمية ومخططات شبكات باستخدام الأشكال والقوالب المتاحة في الإصدار.": "Build organisation charts and network diagrams using the shapes and templates available in your version.", "تنظيم الأشكال والموصلات وإضافة النصوص لتقديم العمليات بشكل واضح.": "Arrange shapes and connectors and add labels to communicate processes clearly.", "برنامج Visio لسطح مكتب Windows؛ الترخيص منفصل عن Windows وMicrosoft 365.": "Visio for Windows desktop; its licence is separate from Windows and Microsoft 365.", "اختر إصدار المفتاح المطابق للبرنامج المثبت؛ 2016 و2019 و2021 وLTSC 2024 اختيارات منفصلة.": "Match the key to the installed version; 2016, 2019, 2021 and LTSC 2024 are separate options.", "كل سعر يخص إصدارًا واحدًا مختارًا؛ لا يشمل تفعيل جميع الإصدارات معًا.": "Each price covers one selected version, not all versions together.", "عدد الأجهزة وإعادة التفعيل ونقل المفتاح وشروط الضمان تُؤكد مع الدعم قبل الدفع.": "Confirm the device limit, reactivation, key transfer and warranty terms with support before payment.", "التفعيل لا يمدد دورة دعم Microsoft ولا يمنح ترقية مجانية إلى إصدار أحدث.": "Activation does not extend Microsoft support or include a free upgrade to a newer version.", "راجع توافق إصدار Visio ومعمارية 32/64 بت مع Office الموجود على جهازك قبل التثبيت.": "Check Visio version and 32/64-bit compatibility with the Office installation on your device before installing.", "دليل طريقة التفعيل: https://tinyurl.com/OfficeActiveSystem": "Activation guide: https://tinyurl.com/OfficeActiveSystem", "إصدار ثابت — دفعة واحدة": "Fixed version — one-time purchase", "مفتاح تفعيل للإصدار المختار": "Activation key for the selected version", "تسليم مفتاح تفعيل Visio للإصدار المختار، مع دليل التفعيل ومتابعة خطوات التفعيل الهاتفي عند الحاجة.": "Receive a Visio key for the selected version, with an activation guide and help with telephone activation steps where required.", "يُؤكد مع الدعم قبل الدفع": "Confirm with support before payment"});
  Object.assign(exactArToEn,{"باقة Premium من The X Subscription لمدة شهر، تجمع مزايا Cursor Pro وSuperGrok وX Premium+.": "One month of The X Subscription Premium, combining Cursor Pro, SuperGrok and X Premium+ benefits.", "تفعيل على إيميلك الشخصي وحساباتك المرتبطة، مع ضمان كامل لمدة شهر.": "Activation on your personal email and connected accounts, with a full one-month warranty.", "Cursor: مساعدة في كتابة الكود وفهم المشروع ومراجعة التعديلات باستخدام النماذج المشمولة.": "Cursor: help with coding, understanding a project and reviewing changes using included models.", "Grok: محادثة وشرح وتلخيص وأدوات صوت وصور وفيديو ضمن حدود الباقة المتاحة.": "Grok: chat, explanations, summaries, voice, image and video tools within the available plan limits.", "Grok Bot ضمن Premium؛ استخدامه يُحتسب من نفس الرصيد المشترك.": "Grok Bot is included with Premium and draws from the same shared usage pool.", "مزايا X Premium+ على حساب X الشخصي بعد ربطه؛ العلامة الزرقاء حسب الأهلية ومراجعة X.": "X Premium+ benefits apply to your personal X account after linking; the blue checkmark depends on eligibility and X review.", "رصيد أسبوعي مشترك لاستخدام نماذج Grok عبر الخدمات المدعومة؛ راجع المتبقي وموعد التجديد داخل حسابك.": "A shared weekly pool covers Grok models across supported services; check remaining usage and reset time in your account.", "نماذج الشركات الأخرى داخل Cursor، مثل Claude وGPT، استخدام إضافي مدفوع وغير مشمول في الرصيد الأسبوعي.": "Third-party models in Cursor, such as Claude and GPT, are paid additional usage and are not included in the weekly pool.", "أرسل إيميلك الشخصي بعد الطلب لتأكيد الحساب المناسب وخطوات التفعيل.": "Send your personal email after ordering so support can confirm the correct account and activation steps.", "أكمل تسجيل الدخول والموافقة على الربط بنفسك داخل المواقع الرسمية عند الحاجة؛ لا ترسل كلمة المرور أو أكواد التحقق في الشات.": "Complete sign-in and account-linking approval yourself on official sites where needed; do not send passwords or verification codes in chat.", "ربط X الشخصي مطلوب لمزاياه؛ تشابه عناوين الإيميل وحده لا يربط الحسابات تلقائيًا.": "A personal X account must be linked for its benefits; matching email addresses alone do not connect accounts.", "هذه الباقة تخص Cursor للبرمجة، ولا تتضمن Coursera Plus أو كورسات كورسيرا.": "This bundle is for Cursor coding tools; it does not include Coursera Plus or Coursera courses.", "الرصيد ليس استخدامًا غير محدود؛ تختلف تكلفة الاستهلاك حسب الأداة والنموذج والعملية.": "Usage is not unlimited; consumption varies by tool, model and activity.", "شحن الرصيد الإضافي وAuto Top-up ليسا ضمن سعر الباقة؛ راجع إعدادات المصروفات قبل تفعيلهما.": "Additional usage credits and Auto Top-up are not included in the bundle price; review spending settings before enabling them.", "لو عندك اشتراك مدفوع حاليًا أو حساب عمل، راجع أهليته للربط مع الدعم قبل الدفع؛ توحيد الحسابات المكتمل دائم ولا يمكن التراجع عنه.": "If you already have a paid subscription or work account, confirm linking eligibility with support before payment; completed account unification is permanent.", "ضمان كامل لمدة شهر على التفعيل والوصول وفق سياسة المتجر؛ ظهور العلامة الزرقاء وطلبات تحقيق الدخل تخضع لقرارات X.": "Full one-month activation and access warranty under store policy; the blue checkmark and monetisation applications remain subject to X decisions.", "1 شهر": "1 month", "على إيميلك الشخصي وحساباتك المرتبطة": "On your personal email and connected accounts", "أرسل إيميلك بعد الطلب؛ نؤكد الحسابات وخطوات الربط ونفعّل باقة Premium لمدة شهر على حسابك الشخصي.": "Send your email after ordering; we confirm accounts and linking steps, then activate one month of Premium on your personal account.", "ضمان كامل لمدة شهر": "Full warranty for one month", "رصيد أسبوعي مشترك حسب حدود Premium": "Shared weekly allowance under Premium limits", "Premium — شهر على إيميلك": "Premium — 1 month on your email", "مرجع خطة Premium الموحّدة لمدة شهر: 30 دولار قبل الضرائب؛ السعر ليس مجموع اشتراكات منفصلة.": "Reference: one month of the unified Premium plan at $30 before taxes, not the sum of standalone subscriptions."});
  Object.assign(exactArToEn,{"Pro — شهر · مساحة عمل · 50 ألف كريدت": "Pro — 1 month · workspace · 50,000 credits", "حساب جاهز ضمن مساحة عمل": "Ready account in a workspace", "تسليم إيميل وكلمة مرور حساب ElevenLabs جاهز، مع الوصول إلى مساحة العمل.": "Receive the email and password for a ready ElevenLabs account with workspace access.", "ضمان لمدة 25 يومًا": "25-day warranty", "50,000 كريدت خلال الشهر": "50,000 credits during the month", "خطة Pro لمدة شهر واحد ضمن مساحة عمل.": "One month of Pro access within a workspace.", "50 ألف كريدت متاحة للاستخدام خلال مدة الاشتراك.": "50,000 credits available during the subscription term.", "حساب رسمي جاهز على منصة ElevenLabs.": "Official ready-to-use account on ElevenLabs.", "عضوية بدعوة في مساحة عمل، عبر حساب جاهز مرتبط بها.": "Workspace invite membership through a linked ready-to-use account.", "تسليم بيانات الدخول بصيغة: الإيميل | كلمة مرور حساب ElevenLabs.": "Login details supplied as: email | ElevenLabs account password.", "ضمان 25 يومًا؛ مدة الاشتراك شهر واحد.": "25-day warranty; the subscription lasts one month.", "استنساخ الصوت غير متاح في هذه الباقة.": "Voice cloning is not available with this plan.", "هذه باقة Pro بحصة 50 ألف كريدت داخل مساحة عمل؛ المميزات والرصيد تخص هذا العرض تحديدًا.": "This is a Pro workspace offer with a 50,000-credit allowance; features and credits are specific to this offer.", "مدة الاشتراك شهر، والضمان 25 يومًا فقط.": "The subscription lasts one month; warranty lasts 25 days only.", "استنساخ الصوت Voice Cloning غير متاح.": "Voice Cloning is not available.", "بيانات التسليم هي إيميل وكلمة مرور حساب ElevenLabs، وليست كلمة مرور الإيميل الشخصي للعميل.": "Delivery provides the ElevenLabs account email and password, not the password for the customer’s personal email.", "عدد دقائق الصوت الناتجة يختلف حسب النموذج والإعدادات؛ 50 ألف كريدت ليست عددًا ثابتًا من الدقائق.": "Generated audio duration depends on the model and settings; 50,000 credits do not represent a fixed number of minutes."});
  Object.assign(exactArToEn,{"تفعيل Freepik Essential لمدة شهر واحد.": "One month of Freepik Essential activation.", "تفعيل خاص على إيميلك الشخصي.": "Private activation on your personal email.", "تستخدم حسابك الشخصي؛ ليست باقة حساب جاهز مشترك.": "Use your personal account; this is not a shared ready-account offer.", "ضمان لمدة شهر طوال مدة الاشتراك.": "One-month warranty throughout the subscription term.", "الأدوات ورصيد AI وحدود التنزيل حسب خطة Essential المفعّلة؛ تُراجع قبل الطلب.": "Tools, AI credits and download limits follow the activated Essential plan; review them before ordering.", "السعر الأساسي 15 دولار؛ يظهر المقابل المحلي حسب تحويل المتجر.": "Base price is US$15; your local-currency equivalent follows the store conversion.", "هذه باقة Essential على حسابك الشخصي؛ شروط Premium للتحميل فقط تخص باقة أخرى.": "This is Essential on your personal account; the download-only Premium terms belong to a different offer.", "عدد كريدت AI وحدود التنزيل والمزايا المتاحة تُؤكد قبل الدفع؛ لا يُفترض توليد أو تحميل غير محدود.": "Confirm AI credits, download limits and available features before payment; unlimited generation or downloads are not implied.", "Essential — شهر على إيميلك الخاص": "Essential — 1 month on your personal email", "حسابك الشخصي على إيميلك الخاص": "Your personal account on your own email", "تفعيل اشتراك Freepik Essential لمدة شهر على إيميلك الشخصي.": "Activate one month of Freepik Essential on your personal email.", "ضمان لمدة شهر": "One-month warranty"});
  Object.assign(exactArToEn,{"اشتراك Freepik Premium لمدة شهر واحد.": "One month of Freepik Premium.", "20 ألف كريدت لاستخدام أدوات الذكاء الاصطناعي خلال الشهر.": "20,000 credits for AI tools during the month.", "تفعيل خاص على إيميلك وحسابك الشخصي.": "Private activation on your email and personal account.", "ضمان لمدة شهر طوال مدة الاشتراك.": "One-month warranty throughout the subscription term.", "استخدام أدوات Premium المتاحة وفق رصيد الباقة وإعدادات كل أداة.": "Use available Premium tools within the plan allowance and each tool’s settings.", "السعر الأساسي 24 دولار؛ يظهر المقابل المحلي حسب تحويل المتجر.": "The base price is US$24; the local equivalent follows the store conversion.", "20 ألف كريدت خلال شهر الاشتراك؛ ليست عددًا ثابتًا من الصور أو مقاطع الفيديو.": "20,000 credits during the subscription month, not a fixed number of images or videos.", "استهلاك الكريدت يختلف حسب الأداة والنموذج والجودة والإعدادات.": "Credit consumption varies by tool, model, quality and settings.", "هذه باقة Premium برصيد AI على حسابك الشخصي؛ باقة Premium للتحميل فقط بحساب جاهز اختيار آخر مستقل.": "This is Premium with AI credits on your personal account; ready-account download-only Premium is a separate offer.", "Premium — شهر · 20 ألف كريدت · على إيميلك": "Premium — 1 month · 20,000 credits · on your email", "حسابك الشخصي على إيميلك الخاص": "Your personal account on your own email", "تفعيل اشتراك Freepik Premium لمدة شهر على إيميلك الشخصي، مع 20 ألف كريدت.": "Activate one month of Freepik Premium on your personal email with 20,000 credits.", "20,000 كريدت خلال الشهر": "20,000 credits during the month"});
  Object.assign(exactArToEn,{"اشتراك Gemini Pro بدعوة عائلية لمدة شهر على إيميلك الشخصي بسعر 80 جنيه مع 1,000 كريدت وضمان شهر، أو تفعيل مباشر لمدة 3 شهور بسعر 200 جنيه وضمان 3 شهور.": "Gemini Pro: a one-month family invitation on your personal email for EGP 80 with 1,000 credits and a one-month warranty, or direct three-month activation for EGP 200 with a three-month warranty.", "انتهى عرض Gemini Pro لمدة 18 شهر وأصبح غير متاح للطلبات الجديدة.": "The 18-month Gemini Pro offer has ended and is unavailable for new orders.", "Pro — دعوة عائلية — شهر على إيميلك": "Pro — family invitation — 1 month on your email", "إرسال دعوة عائلية إلى إيميلك الشخصي لتفعيل Gemini Pro لمدة شهر.": "A family invitation is sent to your personal email to activate Gemini Pro for one month.", "حسابك الشخصي ضمن مجموعة عائلية": "Your personal account within a family group", "دعوة عائلية على إيميلك الشخصي": "Family invitation on your personal email", "ضمان لمدة شهر": "One-month warranty", "1,000 كريدت خلال الشهر ضمن رصيد العائلة المشترك": "1,000 credits during the month within the shared family allowance", "اشتراك Gemini Pro لمدة شهر واحد عبر دعوة عائلية.": "One month of Gemini Pro through a family invitation.", "التفعيل على حساب Google المرتبط بإيميلك الشخصي.": "Activation on the Google account linked to your personal email.", "1,000 كريدت ضمن رصيد مجموعة العائلة؛ الرصيد مشترك وليس حصة مستقلة لكل عضو.": "1,000 credits in the family group allowance; credits are pooled, not a separate allocation for each member.", "ضمان لمدة شهر طوال مدة الاشتراك.": "One-month warranty throughout the subscription term.", "محادثة وكتابة وبحث وتحليل ملفات وفق أدوات وحدود Pro المتاحة لحسابك.": "Chat, write, research and analyse files within Pro tools and limits available to your account.", "تُقبل الدعوة من إيميلك الشخصي، ويُراجع توافق بلد الحساب وأهلية الانضمام للعائلة قبل الدفع.": "Accept the invitation from your personal email; confirm account-country compatibility and family-joining eligibility before payment.", "رصيد AI للعائلة مشترك، ويتأثر استخدامه باستهلاك المجموعة والأداة المختارة.": "Family AI credits are shared; available usage depends on group consumption and the selected tool.", "لا ترسل كلمة مرور Google أو أكواد التحقق في الشات؛ افتح الدعوة وسجّل الدخول بنفسك داخل Google.": "Do not send your Google password or verification codes in chat; open the invitation and sign in yourself on Google.", "Pro — تفعيل مباشر — 3 شهور على إيميلك": "Pro — direct activation — 3 months on your email", "تفعيل Gemini Pro لمدة 3 شهور مباشرة على إيميلك الشخصي.": "Directly activate three months of Gemini Pro on your personal email.", "حساب Google الشخصي على إيميلك": "Your personal Google account and email", "تفعيل مباشر على حسابك": "Direct activation on your account", "ضمان لمدة 3 شهور": "Three-month warranty", "اشتراك Gemini Pro لمدة 3 شهور.": "Three months of Gemini Pro.", "تفعيل مباشر على حسابك وإيميلك الشخصي.": "Direct activation on your personal account and email.", "ضمان 3 شهور يغطي مدة الاشتراك.": "A three-month warranty covers the subscription term.", "المساعدة في الكتابة والبحث والمذاكرة وتحليل الملفات ضمن حدود Pro.": "Help with writing, research, study and file analysis within Pro limits.", "يُراجع وضع الاشتراك الحالي وأهلية حساب Google قبل التفعيل.": "Your current subscription and Google account eligibility are checked before activation.", "الرصيد وحدود الأدوات تُراجع داخل الحساب حسب التفعيل المتاح.": "Check credits and tool limits in the account for the activated membership.", "أكمل أي تسجيل دخول أو موافقة مطلوبة بنفسك داخل Google؛ لا ترسل كلمة المرور أو أكواد التحقق في الشات.": "Complete any required sign-in or approval yourself on Google; do not send passwords or verification codes in chat.", "اشتراك Google AI Plus على إيميلك الشخصي: 6 شهور بسعر 150 جنيه أو 12 شهر بسعر 220 جنيه. راجع تفاصيل التفعيل والضمان قبل الدفع.": "Google AI Plus on your personal email: six months for EGP 150 or twelve months for EGP 220. Review activation and warranty details before payment.", "Plus — 6 شهور على إيميلك": "Plus — 6 months on your email", "تفعيل Google AI Plus لمدة 6 شهور على إيميلك الشخصي.": "Activate 6 months of Google AI Plus on your personal email.", "مدة وشروط الضمان تُؤكد مع الدعم قبل الدفع": "Confirm the warranty term and conditions with support before payment", "اشتراك Google AI Plus لمدة 6 شهور.": "6 months of Google AI Plus.", "مزايا Gemini والأدوات المؤهلة وفق حدود باقة Plus المتاحة لحسابك.": "Gemini and eligible tool benefits within Plus limits available to your account.", "استخدام إيميلك الشخصي دون تسليم حساب جاهز بديل.": "Use your personal email without receiving a replacement ready account.", "هذا عرض Google AI Plus؛ حدود الميزات والتخزين والرصيد تُراجع حسب الباقة والحساب قبل الدفع.": "This is Google AI Plus; review feature, storage and credit limits for the plan and account before payment.", "لم تُحدد مدة ضمان لهذا العرض؛ تُؤكد مع الدعم قبل الدفع.": "No warranty term has been specified for this offer; confirm it with support before payment.", "Plus — 12 شهر على إيميلك": "Plus — 12 months on your email", "تفعيل Google AI Plus لمدة 12 شهر على إيميلك الشخصي.": "Activate 12 months of Google AI Plus on your personal email.", "اشتراك Google AI Plus لمدة 12 شهر.": "12 months of Google AI Plus."});
  Object.assign(exactArToEn,{"Pro — 3 شهور — حساب خاص جاهز": "Pro — 3 months — ready private account", "تسليم بريد حساب Lovable خاص جاهز، مع طريقة الحصول على كود الدخول.": "Receive the email for a ready private Lovable account and instructions for obtaining its sign-in code.", "حساب Lovable خاص جاهز للاستخدام": "Ready-to-use private Lovable account", "حساب خاص جاهز": "Ready private account", "ضمان كامل طوال مدة الاشتراك — 3 شهور": "Full warranty throughout the three-month subscription", "100 كريدت شهريًا + 5 كريدت يوميًا": "100 credits per month + 5 credits per day", "اشتراك Lovable Pro لمدة 3 شهور بحساب خاص جاهز.": "Three months of Lovable Pro on a ready private account.", "100 كريدت تتجدد شهريًا طوال مدة الاشتراك.": "100 credits refresh each month throughout the subscription.", "5 كريدت يوميًا كحصة يومية منفصلة.": "A separate daily allowance of 5 credits.", "تسليم البريد وطريقة الوصول إلى كود الدخول للحساب.": "Receive the account email and instructions for accessing its sign-in code.", "ضمان كامل طوال مدة الاشتراك لمدة 3 شهور.": "Full warranty for the complete three-month subscription term.", "إنشاء وتعديل مواقع وتطبيقات بالأوامر النصية ضمن رصيد الباقة.": "Build and edit websites and apps with text prompts within the plan allowance.", "الرصيد الشهري والرصيد اليومي حصتان منفصلتان؛ 100 كريدت هي حصة كل شهر وليست إجمالي الثلاثة شهور.": "Monthly and daily credits are separate allowances; 100 credits applies to each month, not the entire three-month term.", "هذه الباقة تُسلّم بحساب خاص جاهز؛ اتبع تعليمات الوصول إلى كود الدخول عند التسليم.": "This offer supplies a ready private account; follow the sign-in-code instructions provided at delivery.", "حدود التوليد واستهلاك الكريدت تتغير حسب نوع التعديل وتعقيد المشروع.": "Generation limits and credit consumption vary with the type of change and project complexity.", "باقات Lovable لبناء المواقع والتطبيقات بالذكاء الاصطناعي. متاح Pro لمدة 3 شهور بحساب خاص جاهز بسعر 1050 جنيه، مع 100 كريدت شهريًا + 5 يوميًا وضمان كامل، إلى جانب الباقات الشهرية والسنوية الموضحة.": "Lovable plans for building websites and apps with AI. Three months of Pro on a ready private account costs EGP 1,050, with 100 monthly credits plus 5 daily and a full warranty, alongside the listed monthly and annual offers.", "Plus — شهر — حساب خاص جاهز — ضمان 25 يومًا": "Plus — 1 month — ready private account — 25-day warranty", "تسليم بيانات حساب ChatGPT Plus خاص جاهز للاستخدام.": "Receive login details for a ready-to-use private ChatGPT Plus account.", "حساب ChatGPT Plus خاص جاهز وغير مشترك": "Ready private, non-shared ChatGPT Plus account", "ضمان لمدة 25 يومًا": "25-day warranty", "اشتراك ChatGPT Plus لمدة شهر على حساب خاص جاهز.": "One month of ChatGPT Plus on a ready private account.", "حساب خاص وغير مشترك مع عملاء آخرين.": "A private account not shared with other customers.", "تسليم بيانات الدخول إلى حساب Plus الجاهز.": "Receive login details for the ready Plus account.", "ضمان 25 يومًا من مدة الاشتراك.": "Warranty covers 25 days of the subscription.", "الكتابة والبحث وتحليل الملفات والصور حسب أدوات وحدود Plus المتاحة.": "Writing, research, file and image analysis within available Plus tools and limits.", "مدة الاشتراك شهر، ومدة الضمان 25 يومًا.": "The subscription lasts one month; warranty lasts 25 days.", "هذه الباقة بحساب خاص جاهز، ولا تتطلب تفعيل Plus على حسابك الشخصي.": "This offer supplies a ready private account and does not activate Plus on your personal account.", "حدود الأدوات والنماذج تخضع لخطة Plus وتوافرها على الحساب.": "Tool and model limits depend on Plus and availability on the account.", "باقات ChatGPT Plus لمدة شهر: حساب بدون ضمان بـ320 جنيه، أو حساب خاص جاهز بضمان 25 يومًا بـ700 جنيه، أو تفعيل وتجديد على حسابك الشخصي بـ1100 جنيه. راجع طريقة التسليم وضمان الباقة المختارة.": "Monthly ChatGPT Plus offers: a no-warranty account for EGP 320, a ready private account with a 25-day warranty for EGP 700, or activation and renewal on your personal account for EGP 1,100. Review the delivery method and warranty of your chosen plan.", "Unlimited — سنة على إيميلك": "Unlimited — 1 year on your email", "تفعيل Hostinger Unlimited لمدة سنة على حساب مرتبط ببريدك الشخصي.": "Activate one year of Hostinger Unlimited on an account linked to your personal email.", "حساب Hostinger على بريدك الشخصي": "Hostinger account on your personal email", "تفعيل على إيميلك الشخصي": "Activation on your personal email", "ضمان لمدة 12 شهرًا": "12-month warranty", "اشتراك Hostinger Unlimited لمدة سنة كاملة.": "A full year of Hostinger Unlimited.", "استضافة عدد غير محدود من مواقعك ضمن حدود موارد الخطة.": "Host an unlimited number of your websites within the plan’s resource limits.", "نطاق واحد مجاني للسنة الأولى حسب الأهلية وتوافر الاسم والامتداد.": "One free domain for the first year, subject to eligibility and name and extension availability.", "التفعيل على بريدك الشخصي وحسابك في Hostinger.": "Activation on your personal email and Hostinger account.", "ضمان اشتراك لمدة 12 شهرًا.": "A 12-month subscription warranty.", "السعر المعروض لإجمالي السنة؛ يظهر المقابل حسب عملة المتجر المختارة.": "The displayed price covers the full year; the equivalent follows your selected store currency.", "Unlimited يخص عدد المواقع؛ التخزين والمعالج والذاكرة وقواعد البيانات تخضع لحدود الاستضافة.": "Unlimited refers to website count; storage, CPU, memory and databases remain subject to hosting limits.", "يشمل العرض نطاقًا واحدًا مؤهلًا مجانًا للسنة الأولى، وليس نطاقًا مجانيًا لكل موقع.": "The offer includes one eligible free domain for the first year, not a free domain for every website.", "تُراجع أهلية النطاق والامتدادات المشمولة قبل التسجيل؛ رسوم التجديد بعد السنة الأولى تُؤكد منفصلة.": "Check domain eligibility and included extensions before registration; renewal charges after the first year are confirmed separately.", "ضمان المتجر لمدة 12 شهرًا يتعلق بالاشتراك وفق سياسة المتجر.": "The store’s 12-month warranty covers subscription access under store policy.", "أكمل إعداد الحساب وأي تحقق مطلوب داخل Hostinger بنفسك؛ لا ترسل كلمة المرور أو أكواد التحقق في الشات.": "Complete account setup and any required verification yourself on Hostinger; do not send passwords or verification codes in chat.", "استضافة Hostinger Unlimited لمدة سنة على بريدك الشخصي، مع مواقع غير محدودة ضمن موارد الخطة، ونطاق واحد مجاني للسنة الأولى وضمان 12 شهرًا.": "One year of Hostinger Unlimited hosting on your personal email, with unlimited websites within plan resources, one eligible free domain for the first year and a 12-month warranty."});
  Object.assign(exactArToEn,{
  "Grok Premium + Cursor Premium في باقة واحدة لمدة شهر.": "Grok Premium + Cursor Premium together for one month.",
  "Grok لمناقشة الأفكار وشرح الأسئلة وتنظيم مسودات المحتوى.": "Use Grok to discuss ideas, explain questions and organise content drafts.",
  "Cursor للمساعدة في كتابة الأكواد وفهم ملفات المشروع وتعديلها داخل محرر البرمجة.": "Use Cursor to help write code, understand project files and make changes inside the coding editor.",
  "حساب جاهز؛ يشمل التسليم البريد الإلكتروني وكلمة مرور الحساب وكلمة مرور البريد.": "Ready-made account; delivery includes the email address, account password and mailbox password.",
  "ضمان لمدة 28 يومًا وفق شروط العرض وسياسة المتجر.": "A 28-day warranty under the offer terms and store policy.",
  "المزايا وحدود الاستخدام حسب فئة Premium المفعّلة؛ لا يوجد وعد باستخدام غير محدود.": "Features and usage limits follow the activated Premium tier; unlimited usage is not promised.",
  "الرصيد المشمول في Premium الموحّدة مشترك بين استخدامات Grok المدعومة وCursor ويتجدد أسبوعيًا.": "The unified Premium allowance is shared across supported Grok activity and Cursor, with a weekly reset.",
  "نماذج الشركات الأخرى داخل Cursor والرصيد الإضافي ليست ضمن سعر الباقة وتُحاسب منفصلًا.": "Third-party models in Cursor and additional credits are outside this offer and billed separately.",
  "هذه باقة حساب جاهز، وليست تفعيلًا على إيميلك الشخصي؛ يختلف عرضها عن باقة Cursor + Grok + X الموجودة بالمتجر.": "This is a ready-made account offer, not activation on your personal email; it differs from the store’s Cursor + Grok + X offer.",
  "مدة الاشتراك شهر، ومدة الضمان 28 يومًا؛ المدتان منفصلتان.": "The subscription lasts one month and the warranty lasts 28 days; these are separate periods.",
  "لا يتضمن وصف العرض تفعيل X Premium+ على حسابك الشخصي أو ضمان العلامة الزرقاء.": "This offer does not promise X Premium+ activation on your personal account or a blue checkmark.",
  "راجع نوع الخطة وموعد الانتهاء والرصيد المتبقي بعد الاستلام؛ لا نعد بعدد طلبات أو كريدت غير مذكور.": "Check the plan, expiry date and remaining allowance on receipt; no unspecified request or credit quota is promised.",
  "تسليم كلمات المرور يخص الحساب والبريد الجاهزين المورَّدين؛ لا ترسل كلمة مرور بريدك الشخصي أو كود تحققك في الشات.": "Delivered passwords belong to the supplied account and mailbox; do not send your personal mailbox password or verification codes in chat.",
  "حسابات الخدمات وطريقة استعمالها تخضع لشروط المزود؛ ماستر ستور لا يدّعي شراكة رسمية مع Grok أو Cursor.": "Service accounts and their use are subject to provider terms; Master Store does not claim an official partnership with Grok or Cursor.",
  "مقارنة التوفير الحالية تستخدم مرجع Premium الموحّدة البالغ 30 دولارًا قبل الضرائب وتحويل العملة المعتمد بالمتجر؛ طريقة التسليم والضمان تخصان عرض المتجر.": "The current saving reference is the unified Premium plan at USD 30 before tax, using the store’s currency conversion; delivery and warranty terms are those of this store offer.",
  "Premium — شهر — حساب جاهز — ضمان 28 يومًا": "Premium — 1 month — ready account — 28-day warranty",
  "حساب جاهز مع البريد وكلمات مرور الحساب والبريد": "Ready account with email, account password and mailbox password",
  "حساب جاهز": "Ready-made account",
  "تسليم البريد الإلكتروني وكلمة مرور الحساب وكلمة مرور البريد، مع خطوات الدخول إلى Grok وCursor.": "Receive the email address, account password and mailbox password, with Grok and Cursor sign-in instructions.",
  "ضمان لمدة 28 يومًا": "28-day warranty",
  "رصيد Premium الموحّدة المشترك حسب الحدود الظاهرة بالحساب": "Shared unified Premium allowance, subject to limits shown in the account"
});
  Object.assign(exactArToEn,{"مدة الاشتراك شهر كامل؛ يظهر السعر الحالي وسعر المتجر السابق في ملخص الباقة.": "One full month; the plan summary shows the current price and the previous store price."});
  Object.assign(exactArToEn,{
  "اشتراك Google AI Pro «Gemini Pro» لمدة 18 شهرًا.": "Google AI Pro (Gemini Pro) for 18 months.",
  "تفعيل الاشتراك على حساب Google المرتبط بإيميلك الشخصي.": "Activation on the Google account linked to your personal email.",
  "ضمان لمدة شهر واحد؛ مدة الضمان مستقلة عن مدة الاشتراك البالغة 18 شهرًا.": "A one-month warranty; coverage is separate from the 18-month subscription term.",
  "المساعدة في الكتابة والبحث والمذاكرة وتحليل الملفات ضمن أدوات وحدود Pro المتاحة لحسابك.": "Help with writing, research, study and file analysis within the Pro tools and limits available to your account.",
  "الرصيد وحدود أدوات الصور والفيديو والتخزين تُراجع داخل الحساب بعد التفعيل؛ لا يُنقل رصيد باقة أخرى تلقائيًا.": "Check credits, image/video limits and storage in the activated account; another plan’s allowance is not automatically included.",
  "يُراجع وضع الاشتراك الحالي وأهلية حساب Google قبل التفعيل.": "Your current subscription and Google account eligibility are checked before activation.",
  "الاشتراك 18 شهرًا، والضمان شهر واحد فقط وفق شروط العرض وسياسة المتجر.": "The subscription lasts 18 months; the warranty lasts only one month under the offer terms and store policy.",
  "لا يتضمن العرض عددًا محددًا من الكريدت أو دعوات عائلية إضافية.": "This offer does not specify a credit quota or include additional family invitations.",
  "أكمل أي تسجيل دخول أو موافقة مطلوبة بنفسك داخل Google؛ لا ترسل كلمة المرور أو أكواد التحقق في الشات.": "Complete any required sign-in or approval yourself on Google; do not send passwords or verification codes in chat.",
  "عرض الـ18 شهرًا المتاح حاليًا سعره 300 جنيه وضمانه شهر واحد؛ الباقتان القديمتان بسعر 200 و250 جنيه انتهتا وغير متاحتين.": "The currently available 18-month offer is EGP 300 with a one-month warranty; the older EGP 200 and EGP 250 offers have ended and remain unavailable.",
  "Pro — 18 شهرًا على إيميلك — ضمان شهر": "Pro — 18 months on your email — 1-month warranty",
  "18 شهر": "18 months",
  "تفعيل Google AI Pro «Gemini Pro» لمدة 18 شهرًا على إيميلك الشخصي.": "Activate Google AI Pro (Gemini Pro) for 18 months on your personal email.",
  "حساب Google الشخصي على إيميلك": "Personal Google account on your email",
  "على إيميلك الشخصي": "On your personal email",
  "ضمان لمدة شهر واحد": "One-month warranty"
});
  Object.assign(exactArToEn,{
  "مكافحة الفيروسات وحماية الأجهزة": "Antivirus and device security",
  "Kaspersky Premium لمدة سنة لجهاز واحد.": "Kaspersky Premium for one year on one device.",
  "حماية من البرمجيات الضارة والتصيد ضمن المزايا المدعومة للنسخة المفعّلة.": "Protection against malware and phishing within the features supported by the activated version.",
  "ضمان 300 يوم وفق شروط العرض وسياسة المتجر.": "300-day warranty under the offer terms and store policy.",
  "يشمل عرض المتجر VPN Premium؛ التوفر والبلدان المدعومة تُراجع قبل الدفع.": "This store offer includes Premium VPN; confirm supported countries and availability before payment.",
  "ترخيص لجهاز يعمل بنظام Windows؛ لا يشمل تفعيل أنظمة أخرى.": "For a Windows device; activation on other operating systems is not included.",
  "اشتراك لمدة سنة على جهاز واحد؛ مدة الضمان موضحة بشكل مستقل.": "One-year access on one device; the warranty period is stated separately.",
  "طريقة التسليم ونوع الترخيص وبلد التفعيل تُؤكد مع الدعم قبل الدفع.": "Confirm delivery method, licence type and activation country with support before payment.",
  "لا ترسل كلمات المرور أو أكواد التحقق في المحادثة؛ أكمل تسجيل الدخول المطلوب داخل موقع المزود بنفسك.": "Do not send passwords or verification codes in chat; complete any required provider sign-in yourself.",
  "الحماية تقلل المخاطر ولا تضمن منع كل هجمة؛ حدّث النظام واحتفظ بنسخة احتياطية من ملفاتك.": "Protection reduces risk but cannot guarantee blocking every attack; update your system and keep backups.",
  "سنة — جهاز واحد — Windows": "1 year — 1 device — Windows",
  "تفعيل لجهاز واحد": "Activation for one device",
  "طريقة التسليم والتفعيل تُؤكد مع الدعم قبل الدفع.": "Confirm delivery and activation with support before payment.",
  "ضمان 300 يوم": "300-day warranty",
  "Avast Premium Security + VPN لمدة سنة لجهاز واحد.": "Avast Premium Security + VPN for one year on one device.",
  "ضمان 320 يوم وفق شروط العرض وسياسة المتجر.": "320-day warranty under the offer terms and store policy.",
  "نظام التشغيل والإصدار المدعومان يُؤكدان قبل الدفع؛ لا تفترض أن كل ترخيص يعمل على Windows وMac وأندرويد وآيفون معًا.": "Confirm the supported operating system and version before payment; do not assume a licence covers Windows, Mac, Android and iPhone together.",
  "VPN جزء من عرض المتجر المحدد؛ لا تعني تسمية Premium Security وحدها أن كل نسخة من المزود تشمل VPN.": "VPN is part of this specific store offer; the Premium Security name alone does not mean every provider edition includes VPN.",
  "على iPhone تركز أدوات الحماية على الروابط والخصوصية؛ لا تقوم بفحص النظام والتطبيقات الأخرى مثل برامج Windows.": "On iPhone, security tools focus on links and privacy rather than scanning the system and other apps as on Windows.",
  "سنة — جهاز واحد": "1 year — 1 device",
  "ضمان 320 يوم": "320-day warranty",
  "McAfee Total Protection لمدة سنة لجهاز واحد.": "McAfee Total Protection for one year on one device.",
  "ضمان لمدة سنة وفق شروط العرض وسياسة المتجر.": "One-year warranty under the offer terms and store policy.",
  "ضمان لمدة سنة": "One-year warranty",
  "Norton 360 Premium لمدة سنة لجهاز واحد.": "Norton 360 Premium for one year on one device."
});
  Object.assign(exactArToEn,{
  "وصول إلى تطبيقات Autodesk المشمولة بالتفعيل لمدة 3 سنوات، بما فيها 3ds Max.": "Access to the Autodesk applications covered by the activation for three years, including 3ds Max.",
  "3ds Max للنمذجة والتحريك والإظهار ثلاثي الأبعاد ضمن النسخة المتاحة.": "3ds Max for 3D modelling, animation and rendering within the available edition.",
  "ضمان لمدة سنة واحدة وفق شروط العرض وسياسة المتجر.": "One-year warranty under the offer terms and store policy.",
  "نوع الترخيص وطريقة التفعيل وقائمة التطبيقات والإصدارات المتاحة تُؤكد قبل الدفع.": "Confirm licence type, activation method and the available application/version list before payment.",
  "مدة عرض المتجر 3 سنوات، والضمان سنة واحدة فقط.": "The store offer lasts three years, with only a one-year warranty.",
  "وصف «كل التطبيقات» يخص التطبيقات المشمولة بالتفعيل؛ خدمات السحابة والإضافات المدفوعة وأرصدة الرندر ليست مضمونة ما لم تُذكر صراحة.": "“All applications” refers to the applications covered by activation; cloud services, paid add-ons and rendering credits are not guaranteed unless expressly listed.",
  "لم يحدد العرض هل الترخيص تجاري أم تعليمي؛ يُؤكد نوعه وأهليته للاستخدام المطلوب قبل الدفع. إذا كان تعليميًا، يخضع لأهلية وشروط Autodesk التعليمية ولا يُعرض كرخصة عمل تجاري.": "The offer does not specify commercial or education licensing; confirm the licence and eligibility for your intended use before payment. Educational access is subject to Autodesk eligibility and education terms and is not sold as a commercial-use licence.",
  "عدد الأجهزة وطريقة التسليم والبريد المستخدم للتفعيل تُؤكد مع الدعم قبل الدفع.": "Confirm device count, delivery method and activation email with support before payment.",
  "نزّل البرامج من Autodesk وراجع متطلبات كل تطبيق وإصداره؛ 3ds Max له متطلبات Windows الخاصة به.": "Download from Autodesk and check each application/version’s requirements; 3ds Max has its own Windows requirements.",
  "اشتراك Kling AI لمدة شهر واحد.": "One month of Kling AI.",
  "رصيد عند التسليم من 1,000 إلى 1,300 كريدت للاستخدام خلال مدة الاشتراك.": "Delivered balance ranges from 1,000 to 1,300 credits for use during the subscription term.",
  "ضمان كامل لمدة شهر وفق سياسة المتجر.": "Full one-month warranty under the store policy.",
  "إنشاء فيديو من وصف نصي أو صورة ضمن أدوات وحدود الخطة المفعّلة.": "Generate video from text or an image within the activated plan’s tools and limits.",
  "استهلاك الكريدت يختلف حسب النموذج والجودة والمدة؛ الرصيد ليس عددًا ثابتًا من الفيديوهات.": "Credit usage varies by model, quality and duration; credits do not represent a fixed video count.",
  "الحد الأدنى عند التسليم 1,000 كريدت؛ الوصول إلى 1,300 يعتمد على الرصيد الفعلي للحساب ولا يُضمن 1,300 لكل طلب.": "At least 1,000 credits on delivery; up to 1,300 depends on the account’s actual balance, so 1,300 is not guaranteed for every order.",
  "طريقة التفعيل ونوع الحساب يُؤكدان مع الدعم قبل الدفع.": "Confirm activation method and account type with support before payment.",
  "لا يوجد وعد برصيد يومي إضافي أو استخدام غير محدود أو جودة محددة لم تُذكر في العرض.": "No additional daily allowance, unlimited usage or unspecified output quality is promised.",
  "نمذجة وتصميم ثلاثي الأبعاد": "3D modelling and design",
  "تطبيقات Autodesk + 3ds Max — 3 سنوات": "Autodesk applications + 3ds Max — 3 years",
  "تطبيقات Autodesk المشمولة": "Included Autodesk applications",
  "نوع الحساب وطريقة التفعيل يُؤكدان قبل الدفع": "Confirm account type and activation before payment",
  "تُؤكد قائمة التطبيقات ونوع الترخيص وطريقة التفعيل مع الدعم قبل الدفع.": "Confirm the application list, licence type and activation method with support before payment.",
  "36 شهر": "36 months",
  "ضمان لمدة سنة": "One-year warranty",
  "شهر — 1,000 إلى 1,300 كريدت — ضمان كامل": "1 month — 1,000 to 1,300 credits — full warranty",
  "Kling AI — رصيد 1,000–1,300": "Kling AI — 1,000–1,300 credits",
  "من 1,000 إلى 1,300 كريدت خلال الشهر": "1,000 to 1,300 credits during the month",
  "طريقة التفعيل والتسليم تُؤكد مع الدعم قبل الدفع.": "Confirm activation and delivery with support before payment.",
  "ضمان كامل لمدة شهر": "Full one-month warranty"
});
  Object.assign(exactArToEn,{"نوع الحساب يُؤكد قبل الدفع":"Confirm account type before payment"});
  Object.assign(exactArToEn,{"Plus — شهر — 1,200 كريدت — حساب جاهز": "Plus — 1 month — 1,200 credits — ready-made account", "1,200 كريدت خلال الشهر": "1,200 credits during the month", "تسليم حساب Higgsfield Plus جاهز للاستخدام.": "Receive a ready-to-use Higgsfield Plus account.", "ضمان لمدة 25 يومًا": "25-day warranty", "اختر Starter الشهرية أو Plus الشهرية أو Pro السنوية لعرض شروط الباقة المحددة.": "Choose monthly Starter, monthly Plus, or annual Pro to see the selected tier terms.", "السعر الشهري المباشر قبل الضرائب": "Direct monthly billing before taxes", "مقارنة بسعر Plus الرسمي 59 دولارًا عند الدفع الشهري، وليس ما يعادل الشهر في الاشتراك السنوي. عرض المتجر بحساب جاهز وضمان 25 يومًا.": "Compared with the official US$59 Plus monthly price, not the annual-billing monthly equivalent. The store offer is a ready-made account with a 25-day warranty.", "اشتراك Higgsfield Plus لمدة شهر واحد.": "One month of Higgsfield Plus.", "1,200 كريدت للاستخدام خلال شهر الاشتراك.": "1,200 credits to use during the subscription month.", "حساب جاهز للاستخدام بعد استلام بيانات الدخول.": "A ready-made account, usable after receiving its login details.", "ضمان لمدة 25 يومًا من بداية التفعيل.": "A 25-day warranty from activation.", "أدوات لإنشاء الصور والفيديو بالذكاء الاصطناعي ضمن النماذج والحدود المتاحة في Plus.": "AI image and video tools within the models and limits available in Plus.", "استهلاك الكريدت يختلف حسب النموذج ومدة الفيديو وإعدادات الجودة؛ لا يوجد عدد ثابت مضمون من المقاطع.": "Credit usage varies by model, video length, and quality settings; no fixed number of videos is guaranteed.", "مدة الاشتراك شهر، ومدة الضمان 25 يومًا.": "The subscription lasts one month; the warranty lasts 25 days.", "هذه باقة بحساب جاهز؛ ليست تفعيلًا على بريدك الشخصي.": "This offer is delivered as a ready-made account, not activated on your personal email.", "المزايا وحدود الاستخدام حسب باقة Plus المفعّلة، ولا تشمل وعدًا بتوليد غير محدود أو رصيد يومي إضافي.": "Features and usage limits follow the activated Plus tier; unlimited generation and extra daily credits are not promised."});
  Object.assign(exactArToEn,{"Plus — شهر — حساب خاص جاهز — ضمان شهر":"Plus — 1 month — ready private account — one-month warranty","ضمان كامل لمدة شهر":"Full one-month warranty","ضمان كامل طوال شهر الاشتراك.":"Full warranty throughout the subscription month.","مدة الاشتراك والضمان شهر كامل.":"The subscription and warranty both last one full month.","Standard — شهر — 1,000 إلى 1,300 كريدت — ضمان شهر":"Standard — 1 month — 1,000–1,300 credits — one-month warranty","حساب Kling AI بخطة Standard":"Kling AI account on the Standard plan","تسليم بيانات حساب Kling AI بخطة Standard.":"Receive login details for a Kling AI Standard account.","اشتراك Kling AI Standard لمدة شهر واحد.":"One month of Kling AI Standard.","حساب بخطة Standard؛ يُؤكد مع الدعم إن كان خاصًا أو مشتركًا قبل الدفع.":"The account uses Standard; confirm whether it is private or shared with support before payment.","Pro Lite — سنة — رابط تفعيل":"Pro Lite — 1 year — activation link","حسابك الشخصي على بريدك":"Your own account on your email","300 كريدت إجماليًا + 5 كريدت يوميًا لمدة سنة":"300 total credits + 5 daily credits for one year","اشتراك Lovable Pro Lite لمدة 12 شهرًا.":"A 12-month Lovable Pro Lite subscription.","رابط تفعيل على بريدك الشخصي، بدون بطاقة.":"An activation link for your personal email; no card required.","300 كريدت إجماليًا، بالإضافة إلى 5 كريدت يوميًا.":"300 total credits, plus 5 daily credits.","إنشاء وتعديل مواقع وتطبيقات بالأوامر النصية ضمن رصيد الباقة.":"Build and edit websites and apps with text prompts within the plan allowance.","ضمان كامل وفق شروط عرض المتجر.":"Full warranty under the store offer terms.","300 كريدت هي الرصيد الإجمالي، وليست حصة تتجدد كل شهر.":"The 300 credits are a total allowance, not a monthly renewal.","الكريدت اليومي حصة منفصلة؛ راجع تجدد الرصيد داخل الحساب.":"Daily credits are a separate allowance; check renewal in your account.","التسليم رابط تفعيل لحسابك الشخصي، وليس حسابًا جاهزًا.":"Delivery is an activation link for your own account, not a ready-made account.","اشتراك Quizlet Plus Unlimited لمدة شهر.":"One month of Quizlet Plus Unlimited.","حساب جاهز يُسلّم ببيانات الدخول.":"A ready-made account supplied with login details.","بطاقات تعليمية للمراجعة وتنظيم المصطلحات والمعلومات.":"Flashcards for revision and organising terms and information.","جولات Learn غير محدودة ووصول كامل للاختبارات التدريبية حسب الباقة.":"Unlimited Learn rounds and complete access to practice tests under the plan.","مذاكرة بدون إعلانات، مع حلول كتب دراسية ضمن حدود الخدمة.":"Ad-free studying and textbook solutions within service limits.","Unlimited يخص مزايا الباقة المحددة؛ قد تُطبق حدود يومية أمنية على حلول الكتب.":"Unlimited refers to the specified plan features; security-related daily limits may apply to textbook solutions.","حلول الكتب المتاحة تخص الكتب الإنجليزية المدعومة، ولا تعني توفير حل لكل كتاب أو سؤال.":"Textbook solutions cover supported English-language textbooks, not every book or question.","هذا العرض لحساب جاهز لمدة شهر، وليس تفعيلًا على بريدك الشخصي.":"This offer supplies a ready-made account for one month, rather than activation on your personal email.","Plus Unlimited — شهر — حساب جاهز":"Plus Unlimited — 1 month — ready-made account","تسليم بيانات الدخول إلى حساب Quizlet Plus Unlimited جاهز.":"Receive login details for a ready-made Quizlet Plus Unlimited account.","لم يتأكد سعر رسمي مطابق للدفع الشهري؛ السعر السنوي المقسّم على 12 لا يُستخدم كمرجع لشهر مستقل.":"A matching official monthly-billing price was not verified; an annual price divided by 12 is not a standalone monthly reference.","اشتراك Truecaller Gold لمدة 12 شهرًا.":"A 12-month Truecaller Gold subscription.","حساب جاهز يُسلّم ببيانات الدخول مع ضمان المتجر.":"A ready-made account supplied with login details and store warranty.","هوية اتصال ذهبية وشارة Gold ضمن الأجهزة والبلدان المدعومة.":"Gold Caller ID and a Gold badge on supported devices and in supported countries.","مزايا Premium، ومنها إزالة الإعلانات وحظر المكالمات المزعجة حسب توفرها.":"Premium benefits, including no ads and spam blocking where available.","مدة الضمان وطريقة ربط الحساب برقم هاتفك تُؤكدان قبل الدفع.":"Confirm the warranty duration and how the account connects to your phone number before payment.","المميزات تختلف حسب البلد ونظام التشغيل وإصدار التطبيق.":"Features vary by country, operating system and app version.","التسليم حساب جاهز؛ تأكد من توافقه مع جهازك ورقمك قبل الطلب.":"Delivery is a ready-made account; confirm compatibility with your device and number before ordering.","Gold — سنة — حساب جاهز":"Gold — 1 year — ready-made account","تسليم بيانات حساب Truecaller Gold جاهز؛ تُؤكد طريقة ربط رقم الهاتف قبل الدفع.":"Receive login details for a ready-made Truecaller Gold account; confirm phone-number setup before payment.","ضمان المتجر — المدة تُؤكد قبل الدفع":"Store warranty — confirm duration before payment","الأسعار الرسمية تختلف حسب البلد والمنصة؛ لم يتأكد مرجع 22 دولارًا لنفس الباقة والمنطقة، لذلك لا تُعرض نسبة توفير رسمية.":"Official prices vary by country and platform; a US$22 reference for the same tier and region was not verified, so no official saving percentage is shown."});
  Object.assign(exactArToEn,{"تحديد المتصل وحظر الإزعاج":"Caller ID and spam blocking"});
  Object.assign(exactArToEn,{"Creator — شهر — 600 كريدت — ضمان 15 يومًا": "Creator — 1 month — 600 credits — 15-day warranty", "تسليم بيانات الدخول إلى حساب Creator جاهز للاستخدام.": "Receive login details for a ready-to-use Creator account.", "ضمان لمدة 15 يومًا": "15-day warranty", "600 كريدت خلال شهر الاشتراك": "600 credits during the subscription month", "تسليم بيانات حساب HeyGen Creator جاهز للاستخدام.": "Receive login details for a ready-to-use HeyGen Creator account.", "اشتراك HeyGen Creator لمدة شهر واحد.": "One month of HeyGen Creator.", "600 كريدت للاستخدام في أدوات التوليد المدعومة.": "600 credits for supported generation tools.", "حساب جاهز يُسلّم ببيانات الدخول، مع ضمان 15 يومًا.": "A ready-made account supplied with login details and a 15-day warranty.", "تحويل النص إلى فيديو يقدمه أفاتار رقمي، للشروحات والعروض والمحتوى التسويقي.": "Present scripts through digital avatars for explainers, presentations and marketing videos.", "تصدير حتى 1080p وإزالة علامة HeyGen ضمن مزايا Creator المتاحة.": "Export up to 1080p and remove HeyGen branding within available Creator features.", "مدة الاشتراك شهر، ومدة الضمان 15 يومًا فقط.": "The subscription lasts one month; warranty covers only 15 days.", "600 كريدت هي رصيد هذه الباقة؛ لا تُخلط مع باقة 1,250 كريدت.": "This tier contains 600 credits; keep it separate from the 1,250-credit offer.", "استهلاك الرصيد يختلف حسب الأداة والنموذج ومدة الفيديو؛ لا يوجد عدد ثابت مضمون من الدقائق.": "Usage varies by tool, model and video duration; no fixed number of minutes is guaranteed.", "مرجع Creator هو 29 دولارًا للشهر قبل الضرائب، برصيد 600 كريدت. عرض المتجر بحساب جاهز وضمان 15 يومًا؛ التحويل للجنيه حسب سعر المتجر.": "Creator is US$29 per month before tax with 600 credits. The store offer is a ready-made account with a 15-day warranty; EGP conversion uses the store rate.", "سنتان — حساب جاهز — ضمان كامل": "2 years — ready-made account — full warranty", "تسليم بيانات الدخول إلى حساب ExpressVPN جاهز للاستخدام.": "Receive login details for a ready-to-use ExpressVPN account.", "ضمان كامل طوال مدة الاشتراك — سنتان": "Full warranty throughout the two-year subscription", "تسليم بيانات حساب ExpressVPN جاهز مع إرشادات الدخول.": "Receive a ready-made ExpressVPN account with sign-in instructions.", "اشتراك ExpressVPN لمدة سنتين كاملتين، 24 شهرًا.": "ExpressVPN for two full years, or 24 months.", "حساب جاهز مع بيانات الدخول وإرشادات الاستخدام.": "A ready-made account with login details and usage instructions.", "ضمان كامل طوال مدة الاشتراك.": "Full warranty throughout the subscription term.", "تشفير اتصال الإنترنت واستخدام خوادم VPN المتاحة للحساب.": "Encrypt internet traffic and use the VPN servers available to the account.", "استخدام التطبيق الرسمي على الأجهزة المتوافقة وفق حدود الخطة المفعّلة.": "Use the official app on compatible devices within the activated tier limits.", "عدد الأجهزة المتزامنة والمستوى المفعّل يُؤكدان قبل الدفع.": "Confirm the activated tier and simultaneous-device limit before payment.", "العرض لمدة 24 شهرًا؛ لا يتضمن وعدًا بشهور مجانية إضافية أو تجديد تلقائي مجاني.": "The offer covers 24 months; it does not promise additional free months or free automatic renewal.", "ميزات مثل IP مخصص أو أدوات إضافية لا تُفترض من اسم ExpressVPN وحده.": "Dedicated IP or extra tools are not implied by the ExpressVPN name alone.", "لم يُحدد المستوى المفعّل، والعروض الرسمية الحالية قد تشمل أشهرًا إضافية؛ لذلك لا تُعرض نسبة توفير غير مطابقة.": "The activated tier is unspecified and current official offers may include extra months, so no mismatched saving percentage is shown.", "Elite — شهر — حساب جاهز": "Elite — 1 month — ready-made account", "تسليم بيانات الدخول إلى حساب Elite جاهز للاستخدام.": "Receive login details for a ready-to-use Elite account.", "ضمان كامل لمدة شهر": "Full one-month warranty", "تسليم بيانات الدخول إلى حساب EHunt Elite جاهز.": "Receive login details for a ready-made EHunt Elite account.", "اشتراك EHunt Elite لمدة شهر على حساب جاهز.": "One month of EHunt Elite on a ready-made account.", "ضمان كامل طوال شهر الاشتراك.": "Full warranty throughout the subscription month.", "البحث عن منتجات Etsy وتحليل اتجاهاتها ومقارنة القوائم.": "Research Etsy products, analyse trends and compare listings.", "تحليل الكلمات المفتاحية والوسوم للمساعدة في تحسين ظهور القوائم.": "Analyse keywords and tags to help improve listing visibility.", "تحليل المتاجر والمنافسين ومتابعة البيانات المتاحة ضمن Elite.": "Analyse shops and competitors and track data available under Elite.", "هذه باقة EHunt لأدوات Etsy، وليست اشتراك EHunt AI المنفصل.": "This is the EHunt Etsy-tools plan, not the separate EHunt AI subscription.", "البيانات والتحليلات أدوات للمساعدة في القرار، ولا تضمن مبيعات أو ترتيبًا محددًا.": "Data and analytics support decisions; they do not guarantee sales or rankings.", "حدود البحث والتصدير والربط حسب خطة Elite المفعّلة؛ أرصدة EHunt AI المنفصلة غير مشمولة ما لم تُذكر.": "Search, export and connection limits follow the activated Elite plan; separate EHunt AI credits are not included unless expressly stated.", "مرجع Elite بالسداد الشهري 59.99 دولارًا، وليس ما يعادل الشهر عند الالتزام السنوي. عرض المتجر 27 دولارًا بحساب جاهز وضمان شهر.": "The Elite monthly-billing reference is US$59.99, not the annual-billing monthly equivalent. The store offer is US$27 for a ready-made account with a one-month warranty.", "تحميل غير محدود — شهر — حساب خاص": "Unlimited downloads — 1 month — private account", "تسليم بيانات الدخول إلى حساب Storyblocks جاهز للاستخدام.": "Receive login details for a ready-to-use Storyblocks account.", "تسليم بيانات الدخول إلى حساب Storyblocks خاص.": "Receive login details for a private Storyblocks account.", "اشتراك Storyblocks لمدة شهر على حساب خاص غير مشترك.": "One month of Storyblocks on a private, non-shared account.", "تحميل غير محدود من مكتبة الموارد التي تشملها الباقة المفعّلة.": "Unlimited downloads from the stock library covered by the activated plan.", "موارد جاهزة تساعد على تجهيز المونتاج والإعلانات والمحتوى المرئي.": "Stock resources for video editing, advertising and visual content.", "التحميل غير المحدود يخص الموارد المشمولة بالخطة؛ لا يعني توليد AI غير محدود.": "Unlimited downloads apply to included stock assets, not unlimited AI generation.", "نطاق المكتبة ونوع الترخيص يُراجعان قبل الدفع؛ لا تُفترض مكتبة الصوت أو باقة أعمال من هذا العرض.": "Confirm library coverage and licence type before payment; audio-library access or a business plan is not implied.", "ترخيص الموارد يرتبط بصاحب الحساب المرخّص؛ تأكد من أنه يغطي اسمك وطريقة استخدامك قبل استخدام الملفات تجاريًا.": "Asset licensing is tied to the licensed account owner; confirm it covers your name and intended use before using files commercially.", "لم يُحدد اسم الخطة الرسمية ونطاق المكتبة والترخيص، لذلك لا يُستخدم سعر باقة مختلفة لحساب خصم.": "The official tier, library coverage and licence are unspecified, so a different plan price is not used to calculate savings.", "Pro — شهر — 47,000 كريدت — حساب جاهز": "Pro — 1 month — 47,000 credits — ready-made account", "تسليم بيانات الدخول إلى حساب Pro جاهز للاستخدام.": "Receive login details for a ready-to-use Pro account.", "ضمان لمدة شهر": "One-month warranty", "47,000 كريدت خلال شهر الاشتراك": "47,000 credits during the subscription month", "تسليم بيانات حساب MagicLight Pro جاهز للاستخدام.": "Receive login details for a ready-to-use MagicLight Pro account.", "اشتراك MagicLight Pro لمدة شهر على حساب جاهز.": "One month of MagicLight Pro on a ready-made account.", "رصيد عرض المتجر 47,000 كريدت خلال الشهر.": "The store offer contains 47,000 credits during the month.", "ضمان لمدة شهر، مع تسليم بيانات الدخول للحساب.": "One-month warranty with account login details supplied.", "تحويل القصص والنصوص إلى مشاهد فيديو وتعديل ترتيبها ضمن أدوات الخطة.": "Turn stories and scripts into video scenes and edit their sequence within plan tools.", "توليد مشاهد من النصوص أو الصور وتصدير حتى 1080p ضمن الأدوات المدعومة.": "Generate scenes from text or images and export up to 1080p within supported tools.", "47,000 كريدت هي حصة عرض المتجر؛ لا تعني عددًا ثابتًا من دقائق الفيديو.": "47,000 credits are the store-offer allowance, not a fixed number of video minutes.", "الاستهلاك يختلف حسب النموذج وطول المشهد ونوع التوليد؛ راجع تكلفة العملية داخل الحساب.": "Consumption varies by model, scene length and generation type; check each operation cost in the account.", "مرجع Pro الرسمي بـ44 دولارًا للشهر يظهر حاليًا برصيد 33,300؛ رصيد 47,000 يظهر مع الفوترة السنوية. المقارنة في السعر الشهري فقط وليست تطابقًا لحزمة الرصيد.": "Official Pro at US$44 per month currently lists 33,300 credits; 47,000 appears with annual billing. The comparison concerns monthly price, not an identical credit package.", "مرجع Pro بالسداد الشهري 44 دولارًا قبل الضرائب وبرصيد 33,300 كريدت عند المراجعة. عرض المتجر 47,000 كريدت بحساب جاهز وضمان شهر؛ المقارنة في السعر فقط، ولا تُستخدم قيمة 22 دولارًا المشروطة بالدفع السنوي.": "The monthly Pro reference is US$44 before tax with 33,300 credits at review. The store offer contains 47,000 credits on a ready-made account with a one-month warranty; this is a price comparison only, not the US$22 annual-billing equivalent."});
  Object.assign(exactArToEn,{"حساب خاص جاهز وغير مشترك":"Ready-made private, non-shared account"});
  Object.assign(exactArToEn,{"الخدمات الإبداعية":"Creative services","كل الاشتراكات":"All subscriptions"});
  Object.assign(exactArToEn,{"شهر — حساب خاص جاهز — ضمان كامل": "1 month — ready private account — full warranty", "تسليم بيانات الدخول إلى حساب Skillshare خاص جاهز.": "Receive login details for a ready-made private Skillshare account.", "اشتراك Skillshare لمدة شهر على حساب خاص جاهز وغير مشترك.": "One month of Skillshare on a ready-made private, non-shared account.", "تسليم بيانات الدخول للحساب مع ضمان كامل طوال الشهر.": "Account login details supplied with a full warranty throughout the month.", "وصول إلى الدورات المشمولة بعضوية Skillshare في التصميم والتصوير والمونتاج ومهارات إبداعية أخرى.": "Access to classes included in Skillshare membership in design, photography, video editing and other creative skills.", "التعلم حسب وقتك من الكمبيوتر أو تطبيق الهاتف.": "Learn at your own pace on desktop or the mobile app.", "دروس ومشاريع تطبيقية تساعدك على تجربة المهارات التي تتعلمها.": "Lessons and practical projects to help you try the skills you learn.", "التسليم حساب خاص جاهز لمدة شهر، وليس تفعيلًا على بريدك الشخصي.": "Delivery is a ready-made private account for one month, not activation on your personal email.", "العرض الرسمي الظاهر 13.99 دولارًا للشهر هو ما يعادل الشهر عند دفع 167.88 دولارًا سنويًا؛ ليس سعر شراء شهر مستقل.": "The displayed official US$13.99 monthly amount is the equivalent when paying US$167.88 annually, not the price of a standalone month.", "توفر الدورات واللغات والترجمات والتنزيل داخل التطبيق يخضع للخدمة والحساب المفعّل.": "Classes, languages, subtitles and in-app downloads depend on service and activated-account availability.", "مرجع 13.99 دولارًا للشهر مشروط بدفع 167.88 دولارًا سنويًا. لا نعرضه كسعر رسمي لشراء شهر مستقل أو كسعر سابق للمتجر.": "The US$13.99 monthly equivalent requires a US$167.88 annual payment. It is not displayed as the official price for a standalone month or as a previous store price."});
  const EXTRA_AR_EN={"تابعنا على فيسبوك":"Follow us on Facebook","قناة عروض واتساب":"WhatsApp offers channel","التسوق":"Shopping","ابحث عن خدمة أو اشتراك":"Search for a service or subscription","ابحث عن خدمة...":"Search services…","ابحث عن قسم أو خدمة...":"Search categories…","الأقسام":"Categories","أقسام المتجر":"Store categories","البحث في الأقسام والخدمات":"Search categories and services","روابط مساعدة":"Helpful links","عرض تفعيل ChatGPT Plus على حسابك الشخصي":"ChatGPT Plus personal-account activation offer","اشتراكات وخدمات رقمية مع تفاصيل الباقات والضمان قبل الطلب.":"Digital subscriptions and services with clear plan details and warranty before ordering.","سياسات المتجر والضمان والاسترداد":"Store policies, warranty & refunds","هتراجع السلة وطريقة الدفع قبل تأكيد الطلب.":"Review your cart and payment method before confirming.","مراحل الطلب":"Order steps","الصفحة غير موجودة":"Page not found","الرابط الذي فتحته غير متاح أو تم نقله. تقدر ترجع للصفحة الرئيسية وتتصفح الاشتراكات المتاحة أو تتواصل مع الدعم.":"The link you opened is unavailable or has moved. Return to the homepage to browse available subscriptions or contact support.","العودة إلى المتجر":"Back to store","تصفح الأقسام":"Browse categories","تواصل مع الدعم":"Contact support","سوبر جروك + كورسيرا بلس":"SuperGrok + Coursera Plus","WE Gold — خصم الإنترنت المنزلي":"WE Gold — Home Internet Discount","Veo 3 Ultra — باقة إضافة المتصفح":"Veo 3 Ultra — Browser Extension Bundle","متابعون إنستجرام — دول عشوائية":"Instagram Followers — Random Regions","Veo3 API — منصة وسيطة":"Veo3 API — Intermediary Platform"};
  Object.assign(exactArToEn,EXTRA_AR_EN);
  Object.assign(CATALOG_EXACT_EN,{"سوبر جروك + كورسيرا بلس":"SuperGrok + Coursera Plus","WE Gold — خصم الإنترنت المنزلي":"WE Gold — Home Internet Discount","Veo 3 Ultra — باقة إضافة المتصفح":"Veo 3 Ultra — Browser Extension Bundle","متابعون إنستجرام — دول عشوائية":"Instagram Followers — Random Regions","Veo3 API — منصة وسيطة":"Veo3 API — Intermediary Platform","باقة مجمّعة تضم SuperGrok لمدة شهر وCoursera Plus لمدة شهر بسعر 1399 جنيه. حسابات جاهزة، مع ضمان كامل طوال الشهر وتسليم الإيميل وكلمة المرور وطريقة الوصول لكود التحقق لكل حساب.":"A bundle combining SuperGrok for 1 month and Coursera Plus for 1 month for EGP 1,399. Ready-to-use accounts with full warranty throughout the month and email, password, and verification code access instructions delivered for each account.","السعر يشمل اشتراك SuperGrok لشهر واشتراك Coursera Plus لشهر معًا.":"Price includes both a 1-month SuperGrok subscription and a 1-month Coursera Plus subscription.","تُسلّم بيانات الدخول وطريقة الوصول لكود التحقق لكل حساب ضمن تفاصيل الطلب.":"Login credentials and verification code access instructions for each account are delivered in your order details.","الضمان كامل طوال مدة الاشتراك: شهر.":"Full warranty throughout the 1-month subscription.",
  "يشمل قنوات beIN SPORTS والقنوات العربية والعالمية ومحتوى المشاهدة عند الطلب.":"Includes beIN SPORTS channels, Arabic and international channels, and on-demand content.",
  "الجودة تختلف حسب بث القناة والجهاز وسرعة الإنترنت.":"Quality depends on channel broadcast, device, and internet speed.",
  "تشغيل عبر تطبيق متوافق؛ تكلفة التطبيق إن وجدت منفصلة.":"Played via a compatible app; any paid app cost is separate.",
  "يشمل العرض 2,000 كريدت؛ تفاصيل استخدامها وتجددها تُؤكد قبل الدفع.":"Includes 2,000 credits; usage and renewal details are confirmed before payment.",
  "باقة الأدوات لا تشمل رصيد Pro AI؛ باقات الذكاء الاصطناعي متاحة بشكل منفصل.":"The tools plan does not include Pro AI credits; AI plans are available separately.",
  "افتح موقعنا: https://bdf-egypt.vercel.app":"Open our site: https://bdf-egypt.vercel.app",
  "رصيد الملفات منفصل عن الاشتراك الزمني للأدوات.":"File credits are separate from time-based tool subscriptions.",
  "موقع الخدمة: https://bdf-egypt.vercel.app":"Service site: https://bdf-egypt.vercel.app",
  "يشترط الاشتراك في WE Gold ومرور 5 شهور أو أكثر؛ تُراجع الأهلية مع الدعم قبل الدفع.":"Requires an active WE Gold plan for 5+ months; eligibility is checked with support before payment.",
  "الأمثلة تحسب الخصم على الفاتورة الأساسية فقط؛ لا تشمل الضرائب أو الإضافات أو أي رسوم أخرى.":"Examples calculate the discount on the base bill only, excluding taxes, add-ons, or other fees.",
  "السعر 700 جنيه لشراء كود العرض، وليس قيمة فاتورة الإنترنت.":"The EGP 700 price is for the promo code itself, not your internet bill amount.",
  "مدة الخصم واستمراره مرتبطة بشروط العرض وأهلية الاشتراك.":"Discount duration and continuation depend on offer terms and subscription eligibility.",
  "صيغة طلب الكود كاملة وشروط الضمان تُؤكد مع الدعم قبل الدفع.":"Full code request format and warranty terms are confirmed with support before payment.",
  "لا تتطلب الباقة بطاقة دفع وفق عرض المتجر.":"No payment card is required under this store offer.",
  "مدة الاشتراك والضمان شهر كامل.":"Subscription duration and warranty are both one full month.",
  "التفعيل على إيميلك أو حساب جاهز حسب اختيارك.":"Activated on your email or provided as a ready account, according to your choice.",
  "الاشتراك لمدة سنة كاملة (12 شهرًا).":"Subscription lasts one full year (12 months).",
  "تسليم إيميل وباسورد لحساب خاص.":"Email and password delivered for a private account.",
  "الباقة تشمل Pro فقط ولا تتضمن أي كريدت.":"This plan includes Pro access only and does not include extra credits.",
  "ضمان كامل طوال مدة الاشتراك.":"Full warranty throughout the subscription duration.",
  "السعر 450 جنيه للاشتراك لمدة شهر واحد.":"Price is EGP 450 for a one-month subscription.",
  "الحساب خاص وغير مشترك، بضمان كامل طوال الشهر.":"Private, non-shared account with a full one-month warranty.",
  "العرض بدون إنترنت ومزايا تسجيل Prezi Video المذكورة تحتاج تطبيق الكمبيوتر.":"Offline viewing and listed Prezi Video recording features require the desktop app.",
  "لـ Upgrade كامل قد يلزم تزويد الدعم بكلمة المرور، ويتم التنفيذ خلال 3 أيام.":"A full upgrade may require sharing your password with support and takes up to 3 days.",
  "لا تترك أي Workspace بدون إذن لأن ذلك قد يفقدك صلاحيات العرض.":"Do not leave any Workspace without permission, as that may revoke your offer access.",
  "مدة الاشتراك شهر، والضمان 25 يومًا.":"Subscription duration is one month, with a 25-day warranty.",
  "الرصيد عند التسليم من 4,400 إلى 5,400 كريدت بحسب وصف المورد.":"Starting credits on delivery range from 4,400 to 5,400 according to the supplier description.",
  "لا ترسل كلمة المرور أو رموز التحقق؛ يتم تأكيد طريقة التفعيل الآمنة قبل الدفع.":"Do not send your password or verification codes; safe activation steps are confirmed before payment.",
  "مدة الاشتراك شهر كامل ويشمل 131 ألف كريديت.":"Subscription duration is one full month and includes 131,000 credits.",
  "السعر الأساسي 20 دولارًا لمدة شهر واحد.":"Base rate is $20 for one month.",
  "استهلاك الكريدت يختلف حسب النموذج وإعدادات التوليد.":"Credit usage varies by model and generation settings.",
  "مدة الاشتراك شهر، ومدة الضمان 25 يومًا فقط.":"Subscription duration is one month, and warranty coverage is 25 days only.",
  "الضمان لا يشمل مخالفة سياسات الاستخدام.":"Warranty does not cover usage policy violations.",
  "دعوة فريق وليست اشتراك Pro فرديًا مستقلًا.":"Delivered as a team invite rather than a standalone individual Pro subscription.",
  "تأكد من الحساب قبل قبول الدعوة؛ الرابط المستخدم لا يُعاد استخدامه.":"Verify your account before accepting the invite; used invite links cannot be reused.",
  "يفضل عدم تغيير كلمة المرور في الحسابات الجاهزة إلا على مسؤوليتك.":"It is recommended not to change passwords on ready accounts; any change is at your own risk.",
  "يشمل تحميل الموارد فقط؛ لا يشمل أدوات أو توليد الذكاء الاصطناعي.":"Includes asset downloads only; does not include AI tools or AI generation.",
  "الشراء غير متاح حتى تأكيد شروط الكود وإمكانية إعادة بيعه.":"Orders are unavailable until code terms and resale eligibility are confirmed.",
  "450 جنيه مصري مقابل حساب جاهز خاص لمدة شهر، وليس دعوة على إيميل العميل أو مقعد Team.":"EGP 450 for a private one-month ready account, not an email invite or Team seat.",
  "ضمان MASTER STORE كامل طوال الشهر وفق شروط الضمان المعلنة في المتجر.":"Full MASTER STORE one-month warranty under stated store warranty terms.",
  "يشمل التطبيقات والميزات المتاحة فعليًا بحسب نوع وحالة حساب Adobe عند التسليم.":"Includes apps and features actually active for the supplied Adobe account type and status at delivery.",
  "يتحقق العميل من صلاحية الوصول وتاريخ انتهاء الاشتراك وحالة الفوترة أو التجربة والتجديد قبل الاستلام.":"The customer should check access validity, end date, and trial/billing/renewal status upon delivery.",
  "السعر 550 جنيه للمدة المعلنة (3 شهور)، أي نحو 183.33 جنيه شهريًا كمقارنة حسابية فقط، وليس دفعًا شهريًا.":"EGP 550 covers the listed 3-month period (about EGP 183.33/month for comparison only, not monthly billing).",
  "الحساب خاص وجاهز للاستخدام، وليس اشتراك Team أو دعوة على حسابك الشخصي.":"Private ready-to-use account, not a Team seat or personal-email invite.",
  "الضمان من MASTER STORE لمدة 20 يوم فقط، وهو أقصر من مدة الوصول المعلنة.":"MASTER STORE warranty is 20 days only, which is shorter than the advertised access period.",
  "الصورة المعروضة من Adobe توضح وجود Free Trial لمدة 91 يومًا؛ قد تكون مدة الوصول فترة تجريبية وليست اشتراكًا مدفوعًا لثلاثة أشهر. يُوضَّح وضع كل حساب قبل الدفع.":"Shown Adobe billing details indicate a 91-day Free Trial rather than a paid 3-month plan; each account's status is clarified before payment.",
  "قد توجد وسيلة دفع مرتبطة بالحساب، وقد يتم تجديد الاشتراك برسوم بعد انتهاء التجربة إن لم يُلغ؛ يجب مراجعة صفحة الفوترة والتجديد والإلغاء قبل الاستخدام.":"A payment method may be attached and could auto-renew after the trial if not canceled; check billing and renewal settings before use.",
  "تختلف ميزات AI وعدد الأرصدة المتاحة حسب شروط Adobe وحالة الحساب عند التسليم.":"Available AI features and credits depend on Adobe terms and account status at delivery.",
  "مدة الاشتراك 12 شهر.":"Subscription duration is 12 months.",
  "السعر 120 جنيه فقط.":"Price is EGP 120 only.",
  "تستلم لينك وتفعّله مباشرة على حسابك الشخصي المرتبط بإيميلك.":"You receive an activation link to apply directly to your personal email-linked account.",
  "تشمل هدية Gemini لمدة 3 شهور وCanva Pro لمدة 3 سنين.":"Includes a 3-month Gemini gift and a 3-year Canva Pro gift.",
  "مدة الاشتراك سنة، ومدة الضمان 4 شهور.":"Subscription duration is 1 year, with a 4-month warranty.",
  "نسبة التوفير مقارنة بسعر Plus المستقل السنوي، وليست سعرًا رسميًا لباقة Org.":"Savings are calculated against the standalone annual Plus price, not an official Org rate.",
  "ما معنى Org؟ اختصار لكلمة Organization، أي مؤسسة أو جهة. اشتراك Plus هنا تابع للمؤسسة، وتُدار عضويته وإمكانية الوصول من خلالها. تفاصيل مدة الاشتراك والضمان موضّحة في الباقة.":"What does Org mean? Short for Organization. Here, Coursera Plus is managed through an organization, with term and warranty detailed in the plan.",
  "اشتراك Plus مستقل غير تابع لأي Org.":"Standalone Plus subscription not tied to any Organization.",
  "لم تُؤكد أهلية الكود لإعادة البيع بعد؛ لا يُقبل الطلب حاليًا.":"Code resale eligibility is not confirmed yet; orders are currently paused.",
  "عضو واحد، ويلزم التحقق من شروط البطاقة وأي تجديد محتمل.":"Single member only; check card terms and any possible auto-renewal.",
  "يجب أن يكون عمر الحساب شهرًا على الأقل ولم يسبق له الاشتراك في أي Premium.":"Account must be at least 1 month old with no prior Premium subscription.",
  "كود لمرة واحدة وليس حسابًا جاهزًا؛ لا ضمان بعد التفعيل ولا استرداد عند عدم الأهلية أو تعذر الدفع أو التفعيل.":"One-time code, not a ready account; no post-activation warranty or refund if ineligible or unable to redeem.",
  "راجع التجديد التلقائي والسعر بعد انتهاء العرض قبل التأكيد.":"Review auto-renewal and post-promo pricing before confirming.",
  "التفعيل يدوي بعد تأكيد التوفر.":"Activated manually after availability is confirmed.",
  "يُؤكد توافق الحساب مع العرض إذا سبق له الاشتراك في Premium.":"Account eligibility is verified before payment if it has previously used Premium.",
  "الضمان للتفعيل وتسجيل الدخول فقط، وليس طوال الشهرين.":"Warranty covers activation and initial sign-in only, not the full 2 months.",
  "أكد توافق حسابك قبل الدفع؛ لا ترسل كلمة المرور أو رموز التحقق.":"Confirm account eligibility before paying; do not share your password or verification codes.",
  "وصف المورد يشير إلى Career لمدة شهرين، وهو متعارض مع اسم العرض. الشراء متوقف حتى التأكيد.":"Supplier notes indicate 2-month Career instead of the listed title; orders are paused pending confirmation.",
  "لا ترسل كلمة المرور أو رموز التحقق.":"Do not send your password or verification codes.",
  "قد تعمل بعض الحسابات شهرًا كاملًا أو تتوقف بعد نحو 14 يومًا؛ الضمان الكامل يغطي العرض حسب شروط المتجر.":"Some accounts run a full month while others may reset around 14 days; full store warranty covers replacements per policy.",
  "قد يُطلب تحقق عند أول دخول؛ اتبع تعليمات التسليم.":"Verification may be requested on first login; follow the delivery instructions.",
  "هذه باقة تجريبية؛ السعر مقابل توفير الحساب والخدمة.":"Trial-tier plan; price covers account provisioning and service.",
  "ليست تجديدًا مدفوعًا عاديًا ولا تسليمًا فوريًا مضمونًا.":"Not a standard paid renewal and instant delivery is not guaranteed.",
  "لا نضمن 1100 لكل حساب؛ عدد الفيديوهات يعتمد على النموذج والإعدادات.":"1,100 videos are not guaranteed per account; actual count depends on model and settings.",
  "الضمان 28 يومًا، وليس شهرًا كاملًا.":"Warranty is 28 days, not a full 30-day month.",
  "يمنع تغيير إعدادات الحساب؛ المخالفة تلغي الضمان.":"Changing account settings is prohibited and voids the warranty.",
  "حساب عادي على الخطة المجانية (Free)، بدون اشتراك Pro.":"Standard account on the Free plan, without a Pro subscription.",
  "السعر مقابل الحساب والرصيد المتاح، وليس اشتراك Pro.":"Price covers the account and included credit balance, not a Pro plan.",
  "1,000 كرديت هدية مشمولة في السعر.":"1,000 bonus credits are included in the price.",
  "مدة الاشتراك شهر واحد، والضمان 20 يوم.":"Subscription duration is one month, with a 20-day warranty.",
  "سعر الباقة السنوية 80 دولارًا، ويظهر ما يعادله حسب عملة المتجر.":"Annual plan price is $80, shown in its equivalent store currency.",
  "4,000 كرديت تتجدد شهريًا طوال مدة الاشتراك.":"4,000 credits renew monthly throughout the subscription term.",
  "موارد الذكاء الاصطناعي والنشر حسب حدود خطة Core؛ الاستهلاك الإضافي ليس مشمولًا بسعر الاشتراك.":"AI resources and deployments follow Core plan limits; overage usage is not included.",
  "مدة الاشتراك والضمان شهر واحد (30 يومًا) من تاريخ التسليم.":"Both subscription and warranty last one month (30 days) from delivery.",
  "الرصيد 1,200 كريدت مخصص لاستخدام SciSpace Agent؛ ليس رصيدًا غير محدود.":"The 1,200 credits apply to SciSpace Agent usage and are not unlimited.",
  "تخضع أدوات الذكاء الاصطناعي والحدود المعلنة لتوافر المميزات في الحساب.":"Listed AI tools and allowances depend on feature availability in the account.",
  "حد 50 بحث شهريًا خاص بباقة المؤسسات؛ لا يُعمم على Pro.":"The 50-search monthly cap applies to institutional plans, not Pro.",
  "راجع الدراسة الأصلية قبل الاقتباس أو اعتماد النتائج.":"Review the source study before citing or relying on results.",
  "مدة الضمان 3 أيام ولا تساوي مدة الاشتراك.":"Warranty lasts 3 days and does not cover the full subscription term.",
  "استخدام الصور أو تغيير النماذج والإعدادات يغيّر عدد الفيديوهات.":"Using reference images or changing models and settings alters the number of videos.",
  "تقدير المورد: نحو 34 فيديو Seedance 2.0 بدقة 720p ومدة 15 ثانية عند تخصيص الرصيد لها؛ الاستهلاك الفعلي حسب الإعدادات.":"Supplier estimate: ~34 Seedance 2.0 videos (720p, 15s) when full credits are allocated; actual yield varies by settings.",
  "لا يُعرض كباقة تلفزيون أو كاشتراك يدعم البث إلى الشاشة.":"Not offered as a TV plan or with smart-TV casting support.",
  "المحتوى يخضع للمنطقة والحقوق المتاحة.":"Content availability depends on region and licensing rights.",
  "تُؤكد سياسة الاستخدام وحدود الباقة والنماذج المتاحة قبل الدفع.":"Usage policy, plan limits, and available models are confirmed before payment.",
  "Unlimited وصف المزوّد وليس ضمان استخدام بلا قيود.":"Unlimited reflects the provider label rather than a promise of uncapped usage.",
  "الحد الأدنى 100 متابع؛ الأسعار المعروضة لكل 1000.":"Minimum order is 100 followers; listed rates are per 1,000.",
  "تُؤكد الجودة والتوفر وشروط التعويض قبل الدفع.":"Quality, availability, and refill terms are confirmed before payment.",
  "دول عشوائية؛ لا يمكن تحديد دولة.":"Random global accounts; country targeting is not available.",
  "لا ضمان للتفاعل أو المبيعات أو ثبات العدد دائمًا.":"No guarantee of engagement, sales, or permanent retention.",
  "مقعد داخل فريق، وليس ملكية مساحة العمل بالكامل أو حساب Plus فرديًا.":"A seat inside a team workspace, not full workspace ownership or an individual Plus plan.",
  "تحقق من البريد قبل الإرسال؛ تغيير البريد وفق شروط الدعم.":"Double-check your email before submitting; email changes follow support policy.",
  "الضمان لا يشمل تبديل الحساب للتحايل على حدود الاستخدام أو الخروج من الفريق بنفسك.":"Warranty excludes account swaps to bypass usage limits or leaving the team yourself.",
  "متاح بالطلب؛ موعد التنفيذ والتوفر يُؤكد قبل الدفع.":"Available on request; fulfillment timing and availability are confirmed before payment.",
  "أرسل اسم المستخدم الصحيح، ولا ترسل كلمة المرور.":"Send your exact username only; never share your password.",
  "ضمان 25 يومًا؛ الصلاحية قد تقل عن 30 يومًا.":"25-day warranty; actual validity may be slightly under 30 days.",
  "لا تغيّر المنطقة أو وسيلة الدفع ولا تكرر الدخول بسرعة.":"Do not change region or payment method, and avoid rapid repeated logins.",
  "توفر المحتوى يختلف حسب المنطقة.":"Content catalog varies by region.",
  "ليس تنزيلًا غير محدود؛ لا يشمل وعدًا بعضوية Everand أو جميع الكتب الصوتية.":"Not unlimited downloads; does not guarantee Everand access or all audiobooks.",
  "خدمة صوتية وليست علاجًا أو وعدًا بنتيجة صحية.":"Audio focus service, not medical treatment or health advice.",
  "الاستخدام والرصيد وفق الباقة المفعّلة؛ لا نَعِد بعدد توليدات غير مذكور.":"Usage and credits match the activated plan; unstated generation counts are not promised.",
  "سعر الخدمة مقابل تجهيز الحساب التجريبي، وليس سعر الاشتراك الرسمي.":"Service fee covers provisioning the trial account, not the official retail price.",
  "اسم المنتج ومواصفاته حسب المورد. لا يوجد وعد بجودة أو نموذج محدد غير مؤكد.":"Product title and specs reflect supplier details; no unconfirmed model or quality is guaranteed.",
  "مدة التسليم من ساعة إلى 48 ساعة.":"Delivery time ranges from 1 to 48 hours.",
  "تغيير البريد الإلكتروني مرة واحدة مجانًا؛ التغييرات التالية برسوم.":"One email change is included free; additional changes incur a fee.",
  "يُمنع استخدام أدوات للحصول على الكريديت بطرق احتيالية.":"Using automated or fraudulent tools to obtain credits is strictly prohibited.",
  "الضمان يغطي GG Ultra فقط؛ تُؤكد مدته قبل الدفع.":"Warranty covers GG Ultra access only; exact duration is confirmed before payment.",
  "لا شراء حتى تأكيد صلاحية الترخيص وشروط الضمان.":"Orders remain paused until license validity and warranty terms are confirmed.",
  "لا يُضمن عدد ثابت من الفيديوهات؛ الاستهلاك حسب العمليات.":"A fixed number of videos is not guaranteed; usage depends on operations.",
  "المنصة مستقلة؛ لا يُعرض المنتج كاشتراك Google رسمي.":"Independent intermediary platform; not an official Google subscription.",
  "بعض النماذج تستهلك ضعف الرصيد؛ لا يُسترد الرصيد المنتهي.":"Some models consume double credits; expired credits are non-refundable.",
  "خدمة وسيطة مستقلة؛ لا تدّعي الانتساب إلى Meta أو Google.":"Independent intermediary service; not affiliated with Meta or Google.",
  "اشتراك سنوي   2,000 Credits":"Annual subscription — 2,000 Credits",
  "ChatGPT Go   CDK   شهر":"ChatGPT Go — CDK — 1 month",
  "Plus مستقل":"Standalone Plus",
  "Kling AI   شهر   750–1100 كريدت":"Kling AI — 1 month — 750–1,100 credits",
  "المؤسسات":"Enterprise",
  "Unlimited وفق سياسة المزوّد":"Unlimited per provider policy",
  "بدون تعويض":"No refill",
  "تعويض 30 يوم":"30-day refill",
  "تعويض 60 يوم":"60-day refill",
  "تعويض 90 يوم":"90-day refill",
  "تعويض سنة":"1-year refill",
  "Prime Video   25–ًا":"Prime Video — 25-day",
  "Substance 3D      رابط تفعيل":"Substance 3D — Activation link",
  "45,000 Credits   شهر   منصة وسيطة":"45,000 Credits — 1 month — Intermediary platform",
  "250 فيديو × 10 ثوانٍ   شهر":"250 videos × 10 seconds — 1 month"});
  for(const [arKey,enVal] of Object.entries(EXTRA_AR_EN)){if(!exactEnToAr[enVal])exactEnToAr[enVal]=arKey;}
  Object.assign(exactArToEn,{
  "Pro — شهر — على حسابك الشخصي": "Pro — one month — on your personal account",
  "تفعيل على حسابك الشخصي": "Activation on your personal account",
  "حسابك الشخصي في Vercel": "Your personal Vercel account",
  "تفعيل خطة Vercel Pro لمدة شهر على حسابك الشخصي.": "Activate Vercel Pro for one month on your personal account.",
  "ضمان كامل لمدة شهر": "Full one-month warranty",
  "التفعيل على حسابك الشخصي؛ حدد فريق أو مساحة العمل المقصودة قبل تنفيذ الطلب.": "Activation is on your personal account; confirm the intended team or workspace before fulfilment.",
  "السعر يخص اشتراك Pro الأساسي لمدة شهر. الاستهلاك الإضافي والمقاعد الإضافية والإضافات المدفوعة تُحاسب بشكل منفصل لدى Vercel وليست مشمولة في سعر المتجر.": "The price covers the base Pro subscription for one month. Extra usage, additional paid seats and paid add-ons are billed separately by Vercel and are not included in the store price.",
  "حدود الاستخدام والرصيد المتاح وشروط التجديد تتبع الخطة المفعلة؛ راجع لوحة Usage وBilling في حسابك.": "Usage limits, available credit and renewal terms follow the activated plan; check Usage and Billing in your account.",
  "مرجع السعر الرسمي 20 دولارًا هو رسم Pro الأساسي الشهري قبل الضرائب، وليس استضافة غير محدودة.": "The official US$20 reference is the monthly base Pro platform fee before tax, not unlimited hosting."
});
  for(const [arKey,enVal] of Object.entries(exactArToEn)){if(!exactEnToAr[enVal])exactEnToAr[enVal]=arKey;}
  // Translate the purchased plan's terms before falling back to general help text.
  const planFactsEn = {
    "ضمان كامل لمدة شهر": "Full one-month warranty",
    "ضمان كامل لمدة 12 شهرًا": "Full 12-month warranty",
    "ضمان لمدة 20 يومًا": "20-day warranty",
    "ضمان كامل لمدة شهر على الحسابين": "Full one-month warranty for both accounts",
    "ضمان 5 أيام": "5-day warranty",
    "20 يوم من المتجر": "20-day store warranty",
    "ضمان لمدة 4 شهور": "4-month warranty",
    "ضمان كامل لمدة سنة": "Full one-year warranty",
    "ضمان كامل لمدة 4 شهور": "Full 4-month warranty",
    "ضمان كامل لمدة 3 شهور": "Full 3-month warranty",
    "ضمان كامل طوال مدة الاشتراك (30 يومًا)": "Full warranty throughout the 30-day subscription",
    "ضمان كامل طوال مدة الاشتراك — 3 شهور": "Full warranty throughout the 3-month subscription",
    "شروط الضمان تُؤكد قبل الدفع": "Confirm warranty terms before payment",
    "يُؤكد مع الدعم قبل الدفع": "Confirm with support before payment",
    "حسب الرصيد": "Depends on the available credits",
    "شهر": "One month",
    "شهر واحد": "One month",
    "رصيد استخدام": "Usage credits",
    "1 شهر لكل اشتراك": "1 month per subscription",
    "مدى الحياة وفق شروط العرض": "Lifetime access under the offer terms",
    "حسب العرض المتوفر": "Depends on the available offer",
    "اشتراكك في BDF Egypt": "Your BDF Egypt subscription",
    "اشتراك مستقل للعميل": "Standalone subscription for the customer",
    "رصيد AI في BDF Egypt": "BDF Egypt AI credits",
    "على إيميلك الشخصي": "On your personal email",
    "حساب جاهز — بريد وباسورد": "Ready account with email and password",
    "حساب جاهز خاص": "Ready private account",
    "Plus تابع لـOrg": "Plus under an organization",
    "حسابات جاهزة": "Ready accounts",
    "اشتراكك الحالي في WE Gold": "Your existing WE Gold subscription",
    "حسابك الشخصي على إيميلك": "Your personal account, on your email",
    "Plus مستقل غير تابع لـOrg": "Standalone Plus account",
    "حسابك الشخصي": "Your personal account",
    "على إيميلك أو حساب جاهز": "On your email or as a ready account"
  };

  function catalogText(value,kind,productId,keepOriginal=false){
    if(state.language==='en'&&productId==='coursera'){
      const premium={"Coursera Premium لمدة سنة بحساب جاهز وضمان استبدال 15 يوم. باقات Plus لها مدد وضمانات مختلفة حسب اختيارك.":"Coursera Premium for one year with a ready-to-use account and a 15-day replacement warranty. Plus plans have their own terms.","Premium — سنة — استبدال 15 يوم":"Premium — 1 year — 15-day replacement","افتح Coursera واختار تسجيل الدخول بالبيانات المستلمة. اتأكد من ظهور الاشتراك وراجع الدعم قبل تغيير بيانات الحساب.":"Open Coursera and select Log in. Use the details provided, check your subscription and contact support before changing account details.","ضمان استبدال لمدة 15 يوم فقط":"15-day replacement warranty only","سعر البيع 3.60 دولار. السلة تحاسب بالجنيه المصري.":"Sale price USD 3.60. Checkout is in Egyptian pounds.","مدة الاشتراك سنة. لو الاشتراك توقف خلال أول 15 يوم من الاستلام، تواصل مع الدعم لمراجعة الاستبدال. بعد المدة دي ضمان الاستبدال بينتهي.":"The subscription lasts one year. If access stops within 15 days of delivery, contact support for a replacement review. Replacement coverage ends after day 15.","ابعت رقم الطلب ووصف المشكلة وصورة الخطأ بعد إخفاء بيانات الدخول وأكواد التحقق.":"Send the order number, a description and a screenshot of the error. Hide all login details and verification codes."};
      if(Object.hasOwn(premium,value))return premium[value];
    }
    const raw=String(value??"");
    if(state.language==="en"&&["duration","warranty","account","accountType"].includes(kind)&&Object.hasOwn(planFactsEn,raw))return planFactsEn[raw];
    if(state.language==="en"&&['coursera-plus-trial-7d','udemy-personal'].includes(productId)){
      const product=window.MasterCatalog?.getProduct(productId);
      if(kind==="description")return product?.descriptionEn||PRODUCT_DESC_EN[productId]||raw;
      const plan=product?.plans?.[0];
      const pairs=[[product?.features,product?.featuresEn],[product?.notes,product?.notesEn],[plan?.features,plan?.featuresEn],[plan?.notes,plan?.notesEn]];
      for(const [ar,en] of pairs){const i=(ar||[]).indexOf(raw);if(i!==-1&&en?.[i])return en[i];}
      const terms={"Coursera Plus Trial — تجربة 7 أيام":"Coursera Plus Trial — 7 days","Udemy Personal — شهر":"Udemy Personal — one month","7 أيام":"7 days","1 شهر":"1 month","Free Trial Access":"Free Trial Access","وصول تجريبي":"Trial access","نوع الحساب يحدد قبل الشراء":"Account type confirmed before purchase","نوع الحساب يُؤكد قبل الشراء":"Account type confirmed before purchase","اشتراك Udemy Personal":"Udemy Personal subscription","شروط الضمان تُؤكد مع الدعم قبل الدفع":"Warranty terms confirmed with support before payment","تُوضح طريقة تفعيل أو تسليم التجربة قبل إتمام الطلب.":"Trial activation or delivery method is explained before checkout.","طريقة تفعيل أو تسليم حساب Udemy Personal يوضحها الدعم قبل الشراء.":"Support confirms Udemy Personal account activation or delivery before checkout."};
      if(terms[raw])return terms[raw];
    }

    if(state.language==="en"&&productId==="gemini-pro"){
      const gemini=window.MasterCatalog?.getProduct("gemini-pro");
      if(kind==="description")return gemini?.descriptionEn||PRODUCT_DESC_EN["gemini-pro"]||raw;
      const plan=gemini?.plans?.[4];
      for(const [ar,en] of [[gemini?.notes,gemini?.notesEn],[plan?.features,plan?.featuresEn],[plan?.notes,plan?.notesEn]]){
        const index=(ar||[]).indexOf(raw);
        if(index!==-1&&en?.[index])return en[index];
      }
      const replacements={"Pro — سنتين (24 شهرًا) — تفعيل على حسابك":"Pro — two years (24 months) — on your account","24 شهر":"24 months","حساب Google الشخصي الخاص بالعميل":"Customer's own Google account","تفعيل على حسابك الشخصي — يتطلب بيانات الدخول":"Direct activation on your account — login required","يلزم تسليم بيانات تسجيل الدخول إلى حساب Google الشخصي بطريقة آمنة بعد إتمام الطلب لإجراء التفعيل.":"Google account login details are required through a secure handover after ordering to complete activation."};
      return replacements[raw]||exactArToEn[raw]||raw;
    }

    if(state.language==="en"&&productId==="google-ai-plus"){
      const plus=window.MasterCatalog?.getProduct("google-ai-plus");
      if(kind==="description")return plus?.descriptionEn||PRODUCT_DESC_EN["google-ai-plus"]||raw;
      const current=plus?.plans?.[0];
      for(const [ar,en] of [[current?.features,current?.featuresEn],[current?.notes,current?.notesEn]]){
        const index=(ar||[]).indexOf(raw);
        if(index!==-1&&en?.[index])return en[index];
      }
      const terms={"Google AI Plus — 6 شهور — تفعيل مباشر على إيميلك":"Google AI Plus — 6 months — direct email activation","تفعيل اشتراك Google AI Plus الرسمي لمدة 6 شهور مباشرة على إيميل Google الشخصي، بعد التحقق من أهلية الحساب.":"Direct activation of the official Google AI Plus subscription for six months on your Google account after verifying eligibility."};
      if(terms[raw])return terms[raw];
    }

    if(state.language==="en"&&productId==="chatgpt-go"){
      const go=window.MasterCatalog?.getProduct("chatgpt-go");
      if(kind==="description")return go?.descriptionEn||PRODUCT_DESC_EN["chatgpt-go"]||raw;
      const plan=go?.plans?.find(x=>x.duration==="3 شهور");
      const pairs=[[plan?.features,plan?.featuresEn],[plan?.notes,plan?.notesEn]];
      for(const [arabic,english] of pairs){const i=(arabic||[]).indexOf(raw);if(i!==-1&&english?.[i])return english[i];}
      const terms={"ChatGPT Go — 3 شهور — حساب جاهز":"ChatGPT Go — 3 months — ready account","3 شهور":"3 months","حساب خاص جاهز للاستخدام":"Ready private account","تسليم البريد وكلمة المرور وبيانات التحقق اللازمة للدخول إلى الحساب.":"Email, password and any required sign-in verification details are provided.","ضمان استبدال 70 يوم من MASTER STORE":"70-day MASTER STORE replacement warranty"};
      if(terms[raw])return terms[raw];
    }

    if(state.language==="en"&&["lovable-pro","lovable-lite","replit-core","grok"].includes(productId)){
      const product=window.MasterCatalog?.getProduct(productId);
      if(kind==="description"&&product?.descriptionEn)return product.descriptionEn;
      for(const plan of product?.plans||[]){
        if(raw===plan.credits&&plan.featuresEn?.length){const index=(plan.features||[]).indexOf(raw);if(index>=0&&plan.featuresEn[index])return plan.featuresEn[index];}
        for(const [ar,en] of [[plan.features,plan.featuresEn],[plan.notes,plan.notesEn]]){const i=(ar||[]).indexOf(raw);if(i>=0&&en?.[i])return en[i];}
      }
    }


    if(state.language==="en"&&productId==="muse-ai"){
      const product=window.MasterCatalog?.getProduct("muse-ai");
      if(kind==="description")return product?.descriptionEn||PRODUCT_DESC_EN["muse-ai"]||raw;
      const pairs=[[product?.features,product?.featuresEn],[product?.notes,product?.notesEn],...(product?.plans||[]).flatMap(plan=>[[plan.features,plan.featuresEn],[plan.notes,plan.notesEn]])];
      for(const [arabic,english] of pairs){const index=(arabic||[]).indexOf(raw);if(index!==-1&&english?.[index])return english[index];}
      const terms={"Muse AI — مليار توكن — حساب جاهز":"Muse AI — 1 billion tokens — ready account","Muse AI — 30 مليار توكن — حساب جاهز":"Muse AI — 30 billion tokens — ready account","حساب جاهز / رصيد توكنات":"Ready account / token allocation","الصلاحية تُؤكد قبل الدفع":"Validity confirmed before payment","حساب جاهز للاستخدام":"Ready-to-use account","حساب جاهز":"Ready account","تسليم بيانات الدخول إلى حساب جاهز للاستخدام.":"Login credentials for a ready-to-use account are delivered.","بدون ضمان":"No warranty"};
      if(terms[raw])return terms[raw];
    }

    const catDesc=kind==="description"?window.MasterCatalog?.getProduct(productId)?.descriptionEn:null;
    if(state.language==="en"&&["autodesk-apps","kling","higgsfield-pro","chatgpt-go","quizlet-plus","truecaller-gold","heygen","expressvpn","ehunt-elite","storyblocks","magiclight-pro","skillshare","vercel-pro"].includes(productId)){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&["kaspersky-premium", "avast-premium", "mcafee-total-protection", "norton-360-premium"].includes(productId)){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&["lovable-pro","chatgpt-plus","capcut-pro","adobe-cc","hostinger","grok-cursor-premium"].includes(productId)){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&["gemini-pro","google-ai-plus"].includes(productId)){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&productId==="freepik"){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&productId==="elevenlabs"){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&productId==="cursor-grok-x-bundle"){if(catDesc)return catDesc;if(exactArToEn[raw])return exactArToEn[raw];}
    if(state.language==="en"&&productId==="visio-professional"&&catDesc)return catDesc;
    if(state.language==="en"&&productId==="visio-professional"&&exactArToEn[raw])return exactArToEn[raw];
    if(state.language==="en"&&productId==="xtream-iptv"&&exactArToEn[raw])return exactArToEn[raw];
    if(state.language==="en"&&productId==="picsart"&&exactArToEn[raw])return exactArToEn[raw];
    if(state.language==="en"&&productId==="capcut-pro"){const capcut={"شهر — حوالي 500 كريدت (جهازين)":"1 month — approx. 500 credits (2 devices)", "حوالي 500 كريدت":"Approx. 500 credits", "الباقة لجهازين، والرصيد حوالي 500 كريدت.":"This plan supports two devices with approximately 500 credits.", "7 أيام": "7 days", "شهر": "1 month", "1 شهر": "1 month", "شهر — 1600 Credits": "1 month — 1,600 credits", "3 شهور": "3 months", "6 شهور": "6 months", "سنة": "1 year", "12 شهر": "12 months", "Pro — شهر — 2000 كريدت": "Pro — 1 month — 2,000 credits", "Pro — شهر على إيميلك — 500 كريدت على الأقل": "Pro — 1 month on your email — at least 500 credits", "قد لا يوجد Credits أو تكون قليلة": "Credits may be absent or limited", "عادةً 500 Credit": "Usually 500 credits", "يتغير عادةً بين 500–1000": "Usually varies between 500 and 1,000 credits", "500–1000 Credit شهريًا": "500–1,000 credits per month", "2000 كريدت": "2,000 credits", "500 كريدت على الأقل": "At least 500 credits", "على إيميلك الشخصي": "On your personal email", "بريد + كلمة مرور؛ قد يطلب كود دخول.": "Email and password; a login code may be required.", "تسليم حساب CapCut Pro جاهز بإيميل وكلمة مرور.": "Receive a ready-to-use CapCut Pro account with email and password.", "تفعيل اشتراك CapCut Pro لمدة شهر على إيميلك الشخصي.": "Activate one month of CapCut Pro on your personal email.", "ضمان كامل لمدة شهر": "Full warranty for one month", "ضمان لمدة شهر": "One-month warranty"};if(capcut[raw])return capcut[raw];}
    if(state.language==="en"&&["humanizeai-pro","lovable-pro"].includes(productId)){const copy={"HumanizeAI.pro لتحسين صياغة النصوص وجعلها أكثر سلاسة ووضوحًا. اختار Standard أو Lite لمدة شهر، بحساب جاهز يُسلّم بإيميل وباسورد، وضمان كامل طوال الشهر.": "HumanizeAI.pro refines text for clearer, more natural writing. Choose Standard or Lite for one month, delivered as a ready-to-use account with email and password and full warranty throughout the month.", "عدد الكلمات وحدود الاستخدام وحجم الملفات حسب الباقة؛ تُراجع قبل الدفع.": "Word allowances, usage limits and file sizes depend on the plan; review them before payment.", "اسم الباقة المختارة ومدة الشهر وطريقة التسليم موضّحة في ملخص طلبك.": "Your order summary identifies the selected plan, one-month duration and delivery method.", "اشتراك Standard لمدة شهر كامل.": "One full month on the Standard plan.", "تسليم بيانات الدخول: الإيميل وكلمة المرور لحساب جاهز.": "Receive the email and password for a ready-to-use account.", "ضمان كامل على الاشتراك طوال الشهر.": "Full subscription warranty throughout the month.", "مميزات وحدود الاستخدام الخاصة بخطة Standard.": "Features and usage limits of the Standard plan.", "اشتراك Lite لمدة شهر كامل.": "One full month on the Lite plan.", "مميزات وحدود الاستخدام الخاصة بخطة Lite.": "Features and usage limits of the Lite plan.", "ابنِ مواقع وتطبيقات بمساعدة الذكاء الاصطناعي مع Lovable. باقات شهرية وسنوية في صفحة واحدة، منها Pro لمدة شهر برصيد 100 كريدت + 5 يوميًا بسعر 300 جنيه، وPro Lite لمدة سنة بسعر 450 جنيه.": "Build websites and apps with AI using Lovable. Monthly and annual plans include one year of Pro Lite with 300 total credits plus 5 daily, personal-email activation and full warranty.", "100 كريدت شهريًا + 5 كريدت بناء يوميًا": "100 monthly credits + 5 daily build credits", "الرصيد الشهري والرصيد اليومي حصتان منفصلتان.": "Monthly and daily credits are separate allowances.", "الكريدت اليومي يتجدد يوميًا ولا يتراكم لليوم التالي.": "Daily credits reset each day and do not roll over to the next day.", "اشتراك Lovable Pro لمدة شهر.": "One month of Lovable Pro.", "100 كريدت شهريًا + 5 كريدت بناء يوميًا.": "100 monthly credits plus 5 daily build credits.", "إنشاء وتعديل مواقع وتطبيقات باستخدام الأوامر النصية.": "Create and edit websites and apps using text prompts."};if(copy[raw])return copy[raw];}
    if(state.language==="en"&&productId==="humanizeai-pro"){const text={"اشتراك HumanizeAI.pro لمدة شهر بخطتي Standard وLite، حسابات جاهزة بضمان كامل طوال الشهر.": "HumanizeAI.pro monthly Standard and Lite subscriptions. Ready-to-use accounts with full warranty throughout the month.", "الخدمة على humanizeai.pro، وهي منفصلة عن HumanizeAI.com.": "This service is on humanizeai.pro and is separate from HumanizeAI.com.", "عدد الكلمات وحدود الاستخدام حسب الباقة؛ تُراجع قبل الدفع.": "Word allowances and usage limits depend on the plan; review them before payment.", "تسليم إيميل وكلمة مرور لحساب جاهز للاستخدام.": "Receive the email and password for a ready-to-use account.", "ضمان كامل طوال مدة الاشتراك: شهر.": "Full warranty throughout the one-month subscription.", "حساب جاهز للاستخدام على HumanizeAI.pro.": "Ready-to-use account on HumanizeAI.pro.", "Standard — شهر": "Standard — 1 month", "اشتراك Standard لمدة شهر كامل.": "Standard subscription for one full month.", "Lite — شهر": "Lite — 1 month", "اشتراك Lite لمدة شهر كامل.": "Lite subscription for one full month."};if(text[raw])return text[raw];}
    const windowsEditionText={"يلزم تطابق الإصدار المثبت على الجهاز مع نسخة المفتاح.": "The installed edition must match the product key edition.", "انتهى دعم Microsoft القياسي لهذا الإصدار؛ التفعيل لا يمدد الدعم الأمني.": "Microsoft standard support for this release has ended; activation does not extend security support.", "تتطلب النسخة جهازًا متوافقًا مع متطلبات Windows 11.": "A device compatible with Windows 11 requirements is required.", "تفعيل Windows لا يشمل اشتراك Office أو Microsoft 365.": "Windows activation does not include Office or Microsoft 365."};
    if(state.language==="en"&&productId?.startsWith("windows-")){
      if(kind==="description"&&window.MasterCatalog?.getProduct(productId)?.descriptionEn)return window.MasterCatalog.getProduct(productId).descriptionEn;
      if(windowsEditionText[raw])return windowsEditionText[raw];
    }
    const discordText={"Nitro — عضوية 25–45 يومًا": "Nitro — 25–45 day membership", "25–45 يومًا": "25–45 days", "تسليم بيانات الدخول للحساب؛ يمكن تغيير كلمة المرور.": "Receive account login details; the password can be changed.", "حساب ببلد تسجيل عشوائي": "Account registered in a random country", "عضوية على حساب جاهز": "Membership on a ready account", "مدة الوصول ضمن نطاق 25–45 يومًا حسب الحساب المستلم.": "Access lasts between 25 and 45 days depending on the delivered account.", "يشمل العرض تعزيزين للسيرفر (2 Server Boosts).": "The offer includes 2 Server Boosts.", "بلد تسجيل الحساب عشوائي.": "The account registration country is random."};
    if(state.language==="en"&&productId==="discord"&&discordText[raw])return discordText[raw];
    if(state.language==="en"&&productId==="leonardo-ai"&&raw==="تسليم بيانات حساب Leonardo AI جاهز للاستخدام.")return "Receive a ready-to-use Leonardo AI account.";
    const envatoText={"Premium — وصول عبر بوابة": "Premium — portal access", "غير محددة في العرض — تُؤكد قبل الدفع": "Not specified in the offer — confirm before payment", "تسليم اسم مستخدم وكلمة مرور لبوابة وصول تحوّل إلى موقع Envato.": "Receive a username and password for a portal that redirects to Envato.", "بيانات دخول لبوابة وصول": "Access portal credentials", "وصول عبر بوابة": "Portal access", "ضمان كامل وفق تفاصيل العرض": "Full warranty under the offer details", "مدة الاشتراك غير محددة في العرض المرفق؛ تُؤكد مع الدعم قبل الدفع.": "The attached offer does not specify the subscription term; confirm it before payment.", "تأكيد حدود التحميل وإمكانية إصدار ترخيص باسم العميل لكل مشروع قبل الدفع.": "Confirm download limits and whether a project license can be issued in the customer’s name before payment.", "الترخيص الدائم للمشروعات المسجلة والمكتملة وفق شروط Envato لا يعني اشتراكًا دائمًا أو تنزيلات مستمرة بعد انتهاء الوصول.": "Perpetual licensing for registered, completed projects under Envato terms does not mean lifetime access or ongoing downloads after access ends."};
    if(state.language==="en"&&productId==="envato"&&envatoText[raw])return envatoText[raw];
    if(state.language==="en"&&productId==="leonardo-ai"&&raw==="8,500 كريدت")return "8,500 credits";
    if(state.language!=="en"||!raw)return raw;
    if(kind==="description"&&["veo-ultra-x20","claude-pro"].includes(productId))return window.MasterCatalog?.getProduct(productId)?.descriptionEn||PRODUCT_DESC_EN[productId]||raw;
    if(kind==="description"&&PRODUCT_DESC_EN[productId])return PRODUCT_DESC_EN[productId];
    if(kind==="category")return CATEGORY_EN[raw]||exactArToEn[raw]||raw;
    const windowsText={"مدى الحياة للإصدار المشترى":"Lifetime for the purchased version","التفعيل باستخدام مفتاح المنتج.":"Activate using the product key.","مفتاح تفعيل":"Activation key","مفتاح منتج":"Product key","يُؤكد مع الدعم قبل الدفع":"Confirmed with support before payment","اختار الإصدار المطابق لنسخة Windows Pro المثبتة على جهازك.":"Select the version matching Windows Pro installed on your device.","مفتاح تفعيل لنسخة Windows Pro.":"Product key for Windows Pro.","اختيار Windows 11 Pro أو Windows 10 Pro.":"Choose Windows 11 Pro or Windows 10 Pro.","تفعيل دائم للإصدار المشترى.":"Permanent activation for the purchased version.","دفعة واحدة بدون اشتراك شهري.":"One-time payment, no monthly subscription."};
    if(productId?.startsWith("windows-")&&windowsText[raw])return windowsText[raw];
    const annualCodeText={"SuperGrok — شهر حساب خاص":"SuperGrok — monthly private account","تسليم حساب جاهز بإيميل وباسورد.":"A ready account delivered with email and password.","حساب خاص جاهز":"Ready private account","ضمان كامل طوال مدة الاشتراك":"Full warranty throughout the subscription","حساب العميل الشخصي":"Your personal account","Plus — سنة بكود تفعيل":"Plus — annual activation code","تسليم كود خصم 100% لتفعيل سنة على حسابك؛ يتطلب إضافة بطاقة دفع مقبولة.":"Receive a 100% discount code to activate one year on your account; an accepted payment card is required.","كود تفعيل على حسابك الشخصي":"Activation code on your personal account","السعر 135 دولار للكود؛ خصم 100% يخص رسوم التفعيل عند استخدام الكود.":"The code costs $135; the 100% discount applies to the activation charge when redeeming it.","Creator — سنة على حسابك":"Creator — annual on your account","تفعيل سنة كاملة على حسابك الشخصي بدون بطاقة دفع.":"Activate a full year on your personal account without a payment card.","Pro — سنة بكود تفعيل":"Pro — annual activation code","تسليم كود لتفعيل الاشتراك مباشرة على بريدك الشخصي.":"Receive a code to activate the subscription directly on your personal email."};
    if(annualCodeText[raw])return annualCodeText[raw];
    if(CATALOG_EXACT_EN[raw])return CATALOG_EXACT_EN[raw];
    let s=raw
      .replace(/(\d+)\s*أيام?/g,(_,n)=>Number(n)===1?"1 day":`${n} days`)
      .replace(/(\d+)\s*يوم(?:ًا|اً)?/g,(_,n)=>Number(n)===1?"1 day":`${n} days`)
      .replace(/(\d+)\s*شهور?/g,(_,n)=>Number(n)===1?"1 month":`${n} months`)
      .replace(/(\d+)\s*شهر(?:ًا|اً)?/g,(_,n)=>Number(n)===1?"1 month":`${n} months`)
      .replace(/(\d+)\s*سنوات?/g,(_,n)=>Number(n)===1?"1 year":`${n} years`)
      .replace(/(\d+)\s*سنة/g,(_,n)=>Number(n)===1?"1 year":`${n} years`)
      .replace(/حساب خاص/g,"Private account")
      .replace(/حساب مشترك/g,"Shared account")
      .replace(/حساب جاهز/g,"Ready account")
      .replace(/حساب العميل/g,"Customer account")
      .replace(/البريد الشخصي/g,"personal email")
      .replace(/بريد العميل/g,"customer email")
      .replace(/بدون بطاقة/g,"no card required")
      .replace(/ضمان كامل/g,"Full warranty")
      .replace(/شهريًا/g,"per month")
      .replace(/يوميًا/g,"daily")
      .replace(/لكل حساب/g,"for each account")
      .replace(/دعوات عائلية/g,"family invitations")
      .replace(/العائلي/g,"Family")
      .replace(/عرض/g,"Offer");
    if(!/[\u0600-\u06FF]/.test(s))return s;
    if(keepOriginal)return raw;
    const fallback={
      planName:"Standard plan",
      duration:"Selected subscription term",
      activation:"Activation or delivery details are confirmed before payment.",
      account:"Account type is confirmed before payment.",
      accountType:"Account type is confirmed before payment.",
      warranty:"Warranty details are confirmed before payment.",
      credits:"Plan credits are confirmed before payment.",
      note:"Important usage terms apply; confirm the details with support before payment.",
      feature:"Premium feature included with the selected plan.",
      status:"Unavailable"
    };
    return fallback[kind]||s.replace(/[\u0600-\u06FF]+/g,"").replace(/\s{2,}/g," ").trim()||"Details confirmed before payment.";
  }

  let state={market:'EG',language:'ar',rates:{...FALLBACK_RATES},rateSource:'fallback'};
  let applying=false;

  function safeJSON(value,fallback){try{return JSON.parse(value) ?? fallback;}catch{return fallback;}}
  function getPref(){try{return safeJSON(localStorage.getItem(PREF_KEY),{}) || {};}catch{return {};}}
  function savePref(extra){
    const prev=getPref();
    try{localStorage.setItem(PREF_KEY,JSON.stringify({...prev,market:state.market,language:state.language,...extra}));}catch{}
  }
  function marketFromCountry(code){
    const c=String(code||'').trim().toUpperCase();
    return MARKETS[c]?c:'INTL';
  }
  function inferCountry(){
    const locale=(navigator.languages&&navigator.languages[0])||navigator.language||'';
    const m=locale.match(/[-_]([A-Za-z]{2})$/);
    return m?m[1].toUpperCase():'';
  }
  function currentMarket(){return MARKETS[state.market]||MARKETS.INTL;}
  // Store USD/EGP rate supplied on 23 October 2026.
  const STORE_USD_EGP=56;
  function currencyRate(currency){if(currency==='USD')return 1/STORE_USD_EGP;return Number(state.rates[currency]||FALLBACK_RATES[currency]||1);}
  function decimalCount(currency){return DECIMALS[currency]??2;}

  function formatCurrency(amount,currency,language){
    const n=Number(amount)||0;
    const digits=decimalCount(currency);
    const formatted=n.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
    const lang=language||state.language;
    const symbol=(lang==='ar'?SYMBOLS_AR:SYMBOLS_EN)[currency]||currency;
    if(currency==='USD') return '$'+formatted;
    return lang==='ar'?formatted+' '+symbol:symbol+' '+formatted;
  }

  function convertEGP(value,marketCode){
    const market=MARKETS[marketCode||state.market]||MARKETS.INTL;
    return Number(value||0)*currencyRate(market.currency);
  }

  function smartStep(amount,currency){
    const n=Math.abs(Number(amount)||0);
    if(currency==='EGP')return 1;
    if(currency==='IQD'){
      if(n<1000)return 50;
      if(n<10000)return 100;
      return 500;
    }
    if(['KWD','BHD','OMR','JOD'].includes(currency)){
      if(n<2)return 0.025;
      if(n<10)return 0.05;
      if(n<50)return 0.10;
      return 0.25;
    }
    if(currency==='TND'){
      if(n<5)return 0.10;
      if(n<20)return 0.25;
      if(n<100)return 0.50;
      return 1;
    }
    if(n<5)return 0.25;
    if(n<20)return 0.50;
    if(n<100)return 1;
    if(n<500)return 5;
    return 10;
  }

  function roundUpSmart(amount,currency){
    const n=Number(amount)||0;
    if(n<=0)return 0;
    const step=smartStep(n,currency);
    const rounded=Math.ceil((n-1e-9)/step)*step;
    return Number(rounded.toFixed(decimalCount(currency)));
  }

  function autoMarketAmount(value,marketCode){
    const market=MARKETS[marketCode||state.market]||MARKETS.INTL;
    if(market.code==='EG')return Number(value)||0;
    const currentPrice=roundUpSmart(convertEGP(value,market.code)*AUTO_PRICE_BUFFER,market.currency);
    return increaseForeignPrice(currentPrice,market.currency);
  }

  function money(value){
    const market=currentMarket();
    return formatCurrency(autoMarketAmount(value,market.code),market.currency);
  }

  // Increase existing non-Egypt prices by 5%, including manual prices; keep EGP unchanged.
  function planAmount(plan,key){
    if(!plan)return 0;
    const k=key||'price';
    // Explicit currency prices are final; other currencies keep existing rules.
    const currencyPrice=plan.currencyPrices?.[currentMarket().currency];
    if(k==='price'&&currencyPrice!=null&&Number.isFinite(Number(currencyPrice))&&Number(currencyPrice)>=0)return Number(currencyPrice);
    if(k==='price'&&Number(plan.basePriceUSD)>0){
      if(currentMarket().currency==='USD')return Number(plan.basePriceUSD);
      return Math.round(Number(plan.basePriceUSD)*currencyRate(currentMarket().currency)/currencyRate('USD'));
    }
    if(k==='oldPrice'&&plan.officialPrice){
      const ref=plan.officialPrice;
      const amount=Number(ref.amount);
      if(!(amount>0)||!currencyRate(ref.currency))return 0;
      return Number((amount*currencyRate(currentMarket().currency)/currencyRate(ref.currency)).toFixed(decimalCount(currentMarket().currency)));
    }
    const table=k==='oldPrice'?plan.marketOldPrices:plan.marketPrices;
    if(table&&table[state.market]!=null){
      const amount=Number(table[state.market])||0;
      return state.market==='EG'?amount:increaseForeignPrice(amount,currentMarket().currency);
    }
    return autoMarketAmount(plan[k]||0,state.market);
  }
  function planMoney(plan,key){
    if(plan.wholePrice){
      const market=currentMarket();
      const n=Math.round(planAmount(plan,key)).toLocaleString('en-US');
      const symbol=(state.language==='ar'?SYMBOLS_AR:SYMBOLS_EN)[market.currency]||market.currency;
      return market.currency==='USD'?'$'+n:n+' '+symbol;
    }
    return formatCurrency(planAmount(plan,key),currentMarket().currency);
  }

  function t(key){
    const dict={
      ar:{
        market:'الدولة والعملة',language:'اللغة',auto:'تلقائي',
        localPayment:'طريقة دفع محلية — بعد التأكيد',ordersPrivacy:'العملة محفوظة وقت الطلب'
      },
      en:{
        market:'Country & currency',language:'Language',auto:'Auto',
        localPayment:'Local payment method — confirmed by support',ordersPrivacy:'Currency saved at checkout'
      }
    };
    return (dict[state.language]&&dict[state.language][key])||key;
  }

  function emit(){
    document.dispatchEvent(new CustomEvent('masterstore:localechange',{detail:getState()}));
  }
  function getState(){
    const m=currentMarket();
    return {market:m.code,currency:m.currency,language:state.language,rates:{...state.rates},rateSource:state.rateSource};
  }

  const extraCodes=['es','fr','ru'];
  const forced=(typeof location!=='undefined'&&typeof URLSearchParams!=='undefined')?new URLSearchParams(location.search).get('lang'):null;
  const initialLang=(typeof document!=='undefined'&&document.documentElement?.dataset?.shopLanguage)||forced||getPref().manualLanguage||(typeof navigator!=='undefined'&&navigator.language?navigator.language.split('-')[0]:'ar');
  let extra=extraCodes.includes(initialLang)?initialLang:'';
  const labels={"your subscriptions in one place": ["Tus suscripciones en un solo lugar", "Tous vos abonnements au même endroit", "Все подписки в одном месте"], "compare prices, durations and warranties before you choose.": ["Compara precios, duración y garantías antes de elegir.", "Comparez les prix, les durées et les garanties avant de choisir.", "Сравните цены, сроки и гарантии перед покупкой."], "search for a service...": ["Buscar un servicio…", "Rechercher un service…", "Найти сервис…"], "search": ["Buscar", "Rechercher", "Поиск"], "search services": ["Buscar servicios", "Rechercher des services", "Поиск сервисов"], "search results": ["Resultados", "Résultats", "Результаты"], "shop by category": ["Comprar por categoría", "Parcourir par catégorie", "По категориям"], "home": ["Inicio", "Accueil", "Главная"], "categories": ["Categorías", "Catégories", "Категории"], "account": ["Cuenta", "Compte", "Аккаунт"], "my account": ["Mi cuenta", "Mon compte", "Мой аккаунт"], "cart": ["Carrito", "Panier", "Корзина"], "help": ["Ayuda", "Aide", "Помощь"], "store": ["Tienda", "Boutique", "Магазин"], "all": ["Todo", "Tout", "Все"], "all subscriptions": ["Todas las suscripciones", "Tous les abonnements", "Все подписки"], "store picks": ["Nuestra selección", "Notre sélection", "Выбор магазина"], "all categories": ["Todas las categorías", "Toutes les catégories", "Все категории"], "available": ["Disponible", "Disponible", "В наличии"], "available only": ["Solo disponibles", "Disponibles uniquement", "Только в наличии"], "unavailable": ["No disponible", "Indisponible", "Недоступно"], "currently unavailable": ["Agotado", "Actuellement indisponible", "Сейчас недоступно"], "favorites": ["Favoritos", "Favoris", "Избранное"], "best sellers first": ["Más vendidos primero", "Meilleures ventes", "Сначала популярные"], "best seller": ["Más vendido", "Meilleure vente", "Хит продаж"], "store order": ["Recomendados", "Sélection de la boutique", "По умолчанию"], "price: low to high": ["Precio ascendente", "Prix croissant", "Сначала дешевле"], "price: high to low": ["Precio descendente", "Prix décroissant", "Сначала дороже"], "sort services": ["Ordenar", "Trier", "Сортировка"], "help me choose · budget, warranty and duration": ["Ayúdame a elegir · Precio, garantía y duración", "Aidez-moi à choisir · Budget, garantie et durée", "Помощь с выбором · Бюджет, гарантия и срок"], "category": ["Categoría", "Catégorie", "Категория"], "max price": ["Precio máximo", "Prix maximum", "Максимальная цена"], "any price": ["Cualquier precio", "Tous les prix", "Любая цена"], "any": ["Cualquiera", "Tous", "Любой"], "full": ["Completa", "Complète", "Полная"], "none": ["Sin garantía", "Sans garantie", "Без гарантии"], "month": ["Mes", "Mois", "Месяц"], "year": ["Año", "An", "Год"], "show matches": ["Ver resultados", "Voir les résultats", "Показать варианты"], "↑ back to filters": ["↑ Volver a los filtros", "↑ Retour aux filtres", "↑ К фильтрам"], "clear filters ×": ["Quitar filtros ×", "Effacer les filtres ×", "Сбросить фильтры ×"], "from": ["Desde", "À partir de", "От"], "alternative": ["Alternativa", "Alternative", "Альтернатива"], "details & order": ["Ver detalles", "Voir les détails", "Подробнее"], "buy now": ["Comprar", "Acheter", "Купить"], "compare plans": ["Comparar planes", "Comparer les offres", "Сравнить тарифы"], "review this plan": ["Ver plan", "Voir cette offre", "Посмотреть тариф"], "← all products": ["← Todos los productos", "← Tous les produits", "← Все товары"], "choose a plan": ["Elige un plan", "Choisir une offre", "Выберите тариф"], "plan price": ["Precio del plan", "Prix de l’offre", "Цена тарифа"], "plan details": ["Detalles del plan", "Détails de l’offre", "Условия тарифа"], "view plan details": ["Ver detalles del plan", "Voir les détails de l’offre", "Условия тарифа"], "✓ selected plan": ["✓ Plan elegido", "✓ Offre sélectionnée", "✓ Выбранный тариф"], "duration": ["Duración", "Durée", "Срок"], "warranty": ["Garantía", "Garantie", "Гарантия"], "full warranty": ["Garantía completa", "Garantie complète", "Полная гарантия"], "no warranty": ["Sin garantía", "Sans garantie", "Без гарантии"], "full one-month warranty": ["Garantía completa de un mes", "Garantie complète d’un mois", "Полная гарантия на месяц"], "ready account": ["Cuenta lista", "Compte prêt à l’emploi", "Готовый аккаунт"], "ready-made account": ["Cuenta lista", "Compte prêt à l’emploi", "Готовый аккаунт"], "private account": ["Cuenta privada", "Compte privé", "Личный аккаунт"], "ready private account": ["Cuenta privada lista", "Compte privé prêt à l’emploi", "Готовый личный аккаунт"], "on your own email": ["En tu correo", "Sur votre adresse e-mail", "На вашу почту"], "activation": ["Activación", "Activation", "Активация"], "subscription type": ["Tipo de suscripción", "Type d’abonnement", "Тип подписки"], "account method": ["Tipo de cuenta", "Type de compte", "Тип аккаунта"], "important notes": ["Notas importantes", "Remarques importantes", "Важно"], "subscription features": ["Características", "Fonctionnalités", "Возможности подписки"], "confirm before payment": ["Confirmar antes de pagar", "À confirmer avant paiement", "Уточните до оплаты"], "after payment": ["Tras el pago", "Après paiement", "После оплаты"], "estimated delivery after payment confirmation": ["Entrega estimada tras confirmar el pago", "Délai estimé après confirmation du paiement", "Срок доставки после подтверждения оплаты"], "add to cart": ["Añadir al carrito", "Ajouter au panier", "В корзину"], "view cart": ["Ver carrito", "Voir le panier", "Открыть корзину"], "✓ in cart": ["✓ En el carrito", "✓ Dans le panier", "✓ В корзине"], "copy plan link": ["Copiar enlace", "Copier le lien", "Копировать ссылку"], "read full description": ["Leer más", "Lire la suite", "Подробнее"], "show less": ["Ver menos", "Réduire", "Свернуть"], "your cart is empty": ["Tu carrito está vacío", "Votre panier est vide", "Ваша корзина пуста"], "your subscriptions": ["Tus suscripciones", "Vos abonnements", "Ваши подписки"], "review plans and quantities before continuing.": ["Revisa los planes y las cantidades.", "Vérifiez les offres et les quantités.", "Проверьте тарифы и количество."], "quantity": ["Cantidad", "Quantité", "Количество"], "remove": ["Eliminar", "Supprimer", "Удалить"], "＋ add another subscription": ["＋ Añadir otra suscripción", "＋ Ajouter un abonnement", "＋ Добавить подписку"], "order summary": ["Resumen del pedido", "Récapitulatif", "Состав заказа"], "subtotal": ["Subtotal", "Sous-total", "Промежуточный итог"], "quantity discount": ["Descuento por cantidad", "Remise sur quantité", "Скидка за количество"], "total": ["Total", "Total", "Итого"], "continue to contact & payment": ["Datos y pago", "Coordonnées et paiement", "Контакты и оплата"], "continue": ["Continuar", "Continuer", "Продолжить"], "contact and payment": ["Contacto y pago", "Coordonnées et paiement", "Контакты и оплата"], "name": ["Nombre", "Nom", "Имя"], "email": ["Correo electrónico", "Adresse e-mail", "Электронная почта"], "whatsapp number": ["Número de WhatsApp", "Numéro WhatsApp", "Номер WhatsApp"], "payment method": ["Método de pago", "Mode de paiement", "Способ оплаты"], "payment": ["Pago", "Paiement", "Оплата"], "store balance": ["Saldo", "Solde", "Баланс магазина"], "review order": ["Revisar pedido", "Vérifier la commande", "Проверить заказ"], "review your order": ["Revisa tu pedido", "Vérifiez votre commande", "Проверьте заказ"], "submit order": ["Enviar pedido", "Envoyer la commande", "Оформить заказ"], "confirm and submit order": ["Confirmar y enviar pedido", "Confirmer et envoyer", "Подтвердить и отправить заказ"], "submitting the order does not complete payment.": ["Enviar el pedido no completa el pago.", "L’envoi de la commande ne finalise pas le paiement.", "Отправка заказа не означает оплату."], "back to cart": ["Volver al carrito", "Retour au panier", "Вернуться в корзину"], "pay from balance": ["Pagar con saldo", "Payer avec le solde", "Оплатить с баланса"], "edit contact or payment": ["Editar datos o pago", "Modifier les coordonnées ou le paiement", "Изменить контакты или оплату"], "rate your completed order": ["Valora tu pedido completado", "Évaluez votre commande terminée", "Оцените выполненный заказ"], "choose rating": ["Elegir puntuación", "Choisir une note", "Выберите оценку"], "save rating": ["Guardar valoración", "Enregistrer la note", "Сохранить оценку"], "customer support": ["Atención al cliente", "Service client", "Поддержка"], "language": ["Idioma", "Langue", "Язык"], "country & currency": ["País y moneda", "Pays et devise", "Страна и валюта"], "video": ["Vídeo", "Vidéo", "Видео"], "images & design": ["Imágenes y diseño", "Images et design", "Изображения и дизайн"], "audio": ["Audio", "Audio", "Аудио"], "coding & websites": ["Programación y sitios web", "Code et sites web", "Программирование и сайты"], "writing & research": ["Redacción e investigación", "Rédaction et recherche", "Тексты и исследования"], "education": ["Educación", "Éducation", "Образование"], "work & productivity": ["Trabajo y productividad", "Travail et productivité", "Работа и продуктивность"], "entertainment": ["Entretenimiento", "Divertissement", "Развлечения"], "security & communications": ["Seguridad y comunicación", "Sécurité et communication", "Защита и связь"], "ai tools": ["Herramientas de IA", "Outils d’IA", "Инструменты ИИ"], "design": ["Diseño", "Design", "Дизайн"], "productivity": ["Productividad", "Productivité", "Продуктивность"], "catalog": ["Catálogo", "Catalogue", "Каталог"], "security & connectivity": ["Seguridad y conectividad", "Sécurité et connectivité", "Защита и связь"], "all services": ["Todos los servicios", "Tous les services", "Все сервисы"], "best offers": ["Mejores ofertas", "Meilleures offres", "Лучшие предложения"], "social services": ["Redes sociales", "Réseaux sociaux", "Соцсети"], "more": ["Más", "Plus", "Ещё"], "offers": ["Ofertas", "Offres", "Предложения"], "category guide": ["Guía de categorías", "Guide des catégories", "Категории"], "account type": ["Tipo de cuenta", "Type de compte", "Тип аккаунта"], "ready-made private account": ["Cuenta privada lista", "Compte privé prêt à l’emploi", "Готовый личный аккаунт"], "price in cart": ["Precio en el carrito", "Prix dans le panier", "Цена в корзине"], "popular": ["Popular", "Populaire", "Популярное"], "popular searches": ["Búsquedas populares", "Recherches populaires", "Частые запросы"]};
  function localLabel(input){
    if(!extra||!input)return input;
    const idx=extraCodes.indexOf(extra);
    const text=input.trim();
    const lookup=key=>labels[key.toLowerCase()]?.[idx];
    let output=lookup(text);
    if(!output&&text.length<210){
      output=text.replace(/^(Compare plans|Favorites|Max price|View plan details|Choose a plan|Details & order|From|After payment|Warranty|Alternative|Pay from balance|Confirm and submit order)(?=[ (:·≈↓→])/i,key=>lookup(key)||key)
        .replace(/^(\d+) services$/,(_,n)=>n+' '+['servicios','services','сервисов'][idx])
        .replace(/\b(Full one-month warranty|Full warranty|No warranty|Ready-made private account|Ready private account|Ready-made account|Ready account|Private account|On your own email)\b/gi,key=>lookup(key)||key)
        .replace(/\b(\d+) (months?|days?|years?|hours?|weeks?)\b/gi,(_,n,unit)=>{
          const forms={month:['mes|meses','mois|mois','месяц|месяца|месяцев'],day:['día|días','jour|jours','день|дня|дней'],year:['año|años','an|ans','год|года|лет'],hour:['hora|horas','heure|heures','час|часа|часов'],week:['semana|semanas','semaine|semaines','неделя|недели|недель']};
          const k=idx===2?(n%100>=11&&n%100<=14?2:n%10===1?0:n%10>=2&&n%10<=4?1:2):Number(n)!==1?1:0;
          return n+' '+forms[unit.toLowerCase().replace(/s$/,'')][idx].split('|')[k];
        });
    }
    return output&&output!==text?input.replace(text,()=>output):input;
  }
  function localizeTree(root){
    if(!extra||!root?.isConnected)return;
    const skip='script,style,textarea,code,pre,[contenteditable],.assistant-user,#languageSelect,#marketSelect,.home-only-ar,.service-name,.cart-success';
    function translate(node){
      if(!node.parentElement||node.parentElement.closest(skip)||!node.data.trim())return;
      const value=localLabel(node.data);
      if(value!==node.data)node.data=value;
    }
    if(root.nodeType===3)return translate(root);
    if(root.nodeType!==1||root.closest(skip))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walker.nextNode())translate(walker.currentNode);
    for(const el of [root,...root.querySelectorAll('[placeholder],[aria-label]')]){
      for(const attr of ['placeholder','aria-label']){
        const raw=el.getAttribute(attr),value=localLabel(raw);
        if(value!==raw)el.setAttribute(attr,value);
      }
    }
  }
  function observeLocale(){
    if(!extra)return;
    localizeTree(document.body);
    const observer=new MutationObserver(records=>{
      const nodes=new Set();
      for(const r of records){
        if(r.type==='childList')for(const n of r.addedNodes)nodes.add(n);
        else nodes.add(r.target);
      }
      for(const n of nodes)localizeTree(n);
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label']});
  }

  function updateDocumentDirection(){
    const en=state.language==='en';
    const lang=extra||(en?'en':'ar'),dir=en?'ltr':'rtl';
    if(document.documentElement.lang!==lang)document.documentElement.lang=lang;
    if(document.documentElement.dir!==dir)document.documentElement.dir=dir;
    const page=location.pathname.split('/').pop()||'index.html';
    const titles={'index.html':['ماستر ستور | الاشتراكات والخدمات الرقمية','MASTER STORE | Digital subscriptions & services'],'categories.html':['الأقسام | MASTER STORE','Categories | MASTER STORE'],'cart.html':['سلة اشتراكاتك | ماستر ستور','Your cart | MASTER STORE'],'account.html':['حسابك | ماستر ستور','Your account | MASTER STORE'],'track.html':['متابعة الطلب | ماستر ستور','Track your order | MASTER STORE'],'warranty.html':['سياسات وشروط الاشتراك | MASTER STORE','Subscription policies & terms | MASTER STORE'],'404.html':['الصفحة غير موجودة | ماستر ستور','Page not found | MASTER STORE']};
    if(titles[page])document.title=titles[page][en?1:0];
    else if(document.querySelector('.notfound-code'))document.title=titles['404.html'][en?1:0];
  }

  function translateExactText(root){
    if(!root)return;
    const map=state.language==='en'?exactArToEn:exactEnToAr;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        const p=node.parentElement;
        if(!p||p.closest('[data-no-translate],.assistant-user,[contenteditable="true"]')||['SCRIPT','STYLE','NOSCRIPT','TEXTAREA'].includes(p.tagName))return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(node=>{
      const raw=node.nodeValue;
      const trimmed=raw.trim();
      if(!trimmed||!map[trimmed])return;
      const lead=(raw.match(/^\s*/)||[''])[0];
      const tail=(raw.match(/\s*$/)||[''])[0];
      node.nodeValue=lead+map[trimmed]+tail;
    });
  }

  function translateContent(root){
    if(!root)return;
    if(root.nodeType===Node.TEXT_NODE)root=root.parentElement;
    if(!root||root.nodeType!==Node.ELEMENT_NODE||root.closest?.('script,style,textarea,[contenteditable="true"],[data-no-translate],.assistant-user'))return;
    translateExactText(root);
    const map=state.language==='en'?exactArToEn:exactEnToAr;
    for(const el of [root,...root.querySelectorAll('[aria-label],[placeholder],[title],[alt]')]){
      for(const attr of ['aria-label','placeholder','title','alt']){
        const value=el.getAttribute?.(attr);
        if(value&&map[value])el.setAttribute(attr,map[value]);
      }
    }
  }

  function watchTranslations(){
    const pending=new Set();let scheduled=false;
    const observer=new MutationObserver(records=>{
      if(state.language!=='en')return;
      for(const record of records){
        if(record.type==='childList')for(const node of record.addedNodes)pending.add(node);
        else pending.add(record.target);
      }
      if(scheduled||!pending.size)return;
      scheduled=true;queueMicrotask(()=>{
        scheduled=false;const roots=[...pending];pending.clear();
        for(const root of roots)if(root.isConnected)translateContent(root);
      });
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder','title','alt']});
  }

  function setText(selector,ar,en){
    const el=document.querySelector(selector),value=state.language==='en'?en:ar;
    if(el&&el.textContent!==value)el.textContent=value;
  }
  function setHTML(selector,ar,en){
    const el=document.querySelector(selector),value=state.language==='en'?en:ar;
    if(el&&el.innerHTML!==value)el.innerHTML=value;
  }

  function applyStaticTranslations(){
    const en=state.language==='en';
    if(document.body.classList.contains('seo-landing')){
      document.querySelectorAll('.seo-service-card[data-product-id]').forEach(card=>{
        const id=card.dataset.productId,p=card.querySelector('p');
        if(p){if(!p.dataset.descriptionAr)p.dataset.descriptionAr=p.textContent;p.textContent=en?catalogText(p.dataset.descriptionAr,'description',id):p.dataset.descriptionAr;}
      });
      const count=document.querySelector('.seo-landing main>.seo-intro:last-of-type');
      if(count){const n=document.querySelectorAll('.seo-service-card').length;count.textContent=en?n+' services · Open a service to review current plans, prices and availability.':n+' خدمة · افتح صفحة الخدمة لمراجعة الباقات والأسعار والتوفر الحالي.';}
    }
    const offer=document.querySelector('.offer-bar');
    if(offer){
      const a=offer.querySelector('a');
      const href=a?a.getAttribute('href'):'#products';
      offer.innerHTML=(en?'Digital subscriptions and new offers ':'اشتراكات رقمية وعروض متجددة ')+
        '<a href="'+href+'">'+(en?'Browse offers':'تصفح العروض')+'</a>';
    }
    document.querySelectorAll('.topbar nav a').forEach(a=>{
      const href=a.getAttribute('href')||'';
      if(href.includes('#products'))a.textContent=en?'Offers':'العروض';
      else if(href.includes('services.html'))a.textContent=en?'Services':'الخدمات';
      else if(href.includes('#how'))a.textContent=en?'How to order':'طريقة الطلب';
      else if(href.includes('#terms')){if(en)a.textContent='Why MASTER STORE?';else a.innerHTML='ليه <bdi dir="ltr">MASTER STORE</bdi>؟';}
    });
    const account=document.querySelector('.account-link');
    if(account)account.textContent=account.dataset.authenticated==='false'?(en?'Sign in':'تسجيل الدخول'):(en?'My account':'حسابي');
    const menu=document.querySelector('.menu');
    if(menu)menu.setAttribute('aria-label',en?'Open menu':'فتح القائمة');
    const search=document.getElementById('search');
    if(search)search.placeholder=en?'Search services…':'ابحث عن خدمة...';
    const deptUtil=document.querySelector('.store-dept-utility');
    if(deptUtil)deptUtil.setAttribute('aria-label',en?'Helpful links':'روابط مساعدة');
    const plusOffer=document.querySelector('.home-plus-offer');
    if(plusOffer)plusOffer.setAttribute('aria-label',en?'ChatGPT Plus personal-account activation offer':'عرض تفعيل ChatGPT Plus على حسابك الشخصي');
    const catGrid=document.querySelector('.cat-grid');
    if(catGrid)catGrid.setAttribute('aria-label',en?'Store categories':'أقسام المتجر');

    if(document.querySelector('.hero-v2')){
      setHTML('.hero-copy h1','اشتراكات رقمية<br><em>في مكان واحد</em>','Subscriptions<br><em>in one place</em>');
      setText('.hero-copy > p','اختار من اشتراكات الذكاء الاصطناعي والتصميم والتعليم والترفيه، وراجع السعر والضمان لكل باقة قبل الطلب.','Shop AI, design, education and entertainment subscriptions. Check each plan’s price and warranty before ordering.');
      const facts=document.querySelectorAll('.hero-facts > div');
      const count=window.MasterCatalog?.products?.filter(p=>!p.redirectTo).length;
      const countLabel=count?String(count):'65+';
      if(facts[0])facts[0].innerHTML='<strong data-catalog-count>'+countLabel+'</strong><span>'+(en?'services in the catalog':'خدمة في الكتالوج')+'</span>';
      if(facts[1])facts[1].innerHTML=en?'<strong>Written warranty</strong><span>See each plan’s terms</span>':'<strong>ضمان مكتوب</strong><span>حسب تفاصيل كل باقة</span>';
      if(facts[2])facts[2].innerHTML=en?'<strong>Direct support</strong><span>before and after ordering</span>':'<strong>دعم مباشر</strong><span>قبل وبعد الطلب</span>';
      setText('#products .eyebrow','العروض والخدمات','Offers & services');
      setText('#products h2','اختار اشتراكك','Choose your subscription');
      setText('#products .section-sub','كل التفاصيل المهمة موجودة داخل صفحة الخدمة.','All important details are available on each service page.');
    }
    const how=document.querySelector('#how');
    if(how){
      setText('#how .eyebrow','طلب سهل وسريع','Fast & simple ordering');
      setText('#how h2','3 خطوات وتكون خلصت','Done in 3 steps');
    }
    const terms=document.querySelector('#terms');
    if(terms){
      setText('#terms .eyebrow','تجربة أفضل','A better experience');
      const termsHeading=document.querySelector('#terms h2');
      if(termsHeading){
        if(en)termsHeading.textContent='Why MASTER STORE?';
        else termsHeading.innerHTML='ليه <bdi dir="ltr">MASTER STORE</bdi>؟';
      }
      setText('#terms .section-sub','كل حاجة مصممة عشان تختار وتطلب وأنت فاهم التفاصيل.','Everything is designed so you can choose and order with clear details.');
      const termsCards=terms.querySelectorAll('.terms-grid article p, .value-grid article p');
      if(termsCards[3])termsCards[3].textContent=en?'Subscriptions across AI, design, education, entertainment, security, social media services, and the freelancers directory.':'اشتراكات الذكاء الاصطناعي والتصميم والتعليم والترفيه والحماية، وخدمات السوشيال ميديا ودليل المستقلين.';
      if(termsCards[4]){
        if(en)termsCards[4].textContent='InstaPay, Vodafone Cash, Taptap Send, CliQ, Sham Cash, PayPal, Barq, Zain Cash, Bank transfer (Visa only), and Binance / USDT.';
        else termsCards[4].innerHTML='<bdi dir="ltr">InstaPay</bdi> و <bdi dir="ltr">Vodafone Cash</bdi> و <bdi dir="ltr">Taptap Send</bdi> و <bdi dir="ltr">CliQ</bdi> وشام كاش و <bdi dir="ltr">PayPal</bdi> و <bdi dir="ltr">Barq</bdi> و <bdi dir="ltr">Zain Cash</bdi> وتحويل بنكي (فيزا فقط) و <bdi dir="ltr">Binance / USDT</bdi>.';
      }
    }

    if(document.querySelector('.account-page')){
      setText('.account-head .eyebrow','MASTER STORE','MASTER STORE');
      setText('.account-head h1','حسابك، طلباتك، ورصيدك.','Your account, orders, and balance.');
      setText('.account-head p','كل تفاصيلك في مكان واحد. تابع طلباتك واشحن محفظتك بسهولة.','Everything in one place. Track orders and top up your wallet.');
    }

    const fab=document.querySelector('.support-fab');
    if(fab){
      const span=fab.querySelector('span'),b=fab.querySelector('b');
      if(span)span.textContent=en?'Customer support':'خدمة العملاء';
      if(b)b.textContent=en?'WhatsApp':'واتساب';
    }
  }

  function updateSwitcher(){
    const marketSelect=document.getElementById('marketSelect');
    const languageSelect=document.getElementById('languageSelect');
    if(marketSelect){
      marketSelect.innerHTML=Object.values(MARKETS).map(m=>
        '<option value="'+m.code+'">'+m.flag+' '+(state.language==='en'?m.nameEn:m.nameAr)+' · '+m.currency+'</option>'
      ).join('');
      marketSelect.value=state.market;
      marketSelect.setAttribute('aria-label',t('market'));
      marketSelect.title=t('market');
    }
    if(languageSelect){
      languageSelect.innerHTML='<option value="ar">العربية</option><option value="en">English</option><option value="es">Español</option><option value="fr">Français</option><option value="ru">Русский</option><option value="auto">Auto · تلقائي</option>';
      languageSelect.value=extra||state.language;
      languageSelect.setAttribute('aria-label',t('language'));
      languageSelect.title=t('language');
    }
  }

  function bindSwitcher(wrap){
    if(!wrap||wrap.dataset.bound==='1')return;
    const market=wrap.querySelector('#marketSelect');
    const language=wrap.querySelector('#languageSelect');
    if(market)market.addEventListener('change',e=>setMarket(e.target.value,true));
    if(language)language.addEventListener('change',e=>setLanguage(e.target.value));
    wrap.dataset.bound='1';
  }

  function injectSwitcher(){
    let wrap=document.getElementById('marketSwitcher');
    if(!wrap){
      const header=document.querySelector('.topbar');
      if(!header)return;
      wrap=document.createElement('div');
      wrap.className='market-switcher';
      wrap.id='marketSwitcher';
      wrap.innerHTML='<select id="marketSelect"></select><select id="languageSelect"></select>';
      const account=header.querySelector('.account-link');
      header.insertBefore(wrap,account||header.querySelector('.menu')||null);
    }
    bindSwitcher(wrap);
    updateSwitcher();
  }

  function apply(){
    if(applying)return;
    applying=true;
    updateDocumentDirection();
    injectSwitcher();
    updateSwitcher();
    applyStaticTranslations();
    translateContent(document.body);
    applying=false;
  }

  function setMarket(code,manual){
    const next=MARKETS[code]?code:'INTL';
    if(next===state.market&&manual){
      savePref({manualMarket:true,detectedAt:Date.now()});
      return;
    }
    state.market=next;
    savePref({manualMarket:!!manual,detectedAt:Date.now()});
    apply();
    emit();
  }
  function setLanguage(lang){
    if(!['auto','ar','en',...extraCodes].includes(lang))return;
    const manualLanguage=lang==='auto'?null:lang;
    savePref({manualLanguage,displayLocale:extraCodes.includes(lang)?lang:''});
    if(extra||extraCodes.includes(lang)||forced||lang==='auto'){
      const url=new URL(location.href);
      url.searchParams.delete('lang');
      if(manualLanguage&&getPref().manualLanguage!==lang)url.searchParams.set('lang',lang);
      location.replace(url.href);return;
    }
    state.language=lang;
    document.documentElement.dataset.shopLanguage=lang;
    savePref({manualLanguage});
    apply();
    emit();
  }

  async function loadRates(){
    const cached=safeJSON(localStorage.getItem(FX_KEY),null);
    if(cached&&cached.rates&&Date.now()-Number(cached.at||0)<12*60*60*1000){
      state.rates={...FALLBACK_RATES,...cached.rates};
      state.rateSource='cache';
    }
    try{
      const res=await fetch(FX_URL,{cache:'no-store'});
      const data=await res.json();
      if(data&&data.result==='success'&&data.rates){
        const previousRates=JSON.stringify(state.rates);
        state.rates={...FALLBACK_RATES,...data.rates};
        state.rateSource='live';
        localStorage.setItem(FX_KEY,JSON.stringify({at:Date.now(),rates:data.rates}));
        if(previousRates!==JSON.stringify(state.rates))emit();
      }
    }catch(_){}
  }

  async function detectMarket(){
    const pref=getPref();
    if(pref.manualMarket&&MARKETS[pref.market])return;
    if(pref.market&&MARKETS[pref.market]&&Date.now()-Number(pref.detectedAt||0)<24*60*60*1000){
      state.market=pref.market;
      return;
    }
    let country=inferCountry();
    try{
      const res=await Promise.race([
        fetch(COUNTRY_URL,{cache:'no-store'}),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),2500))
      ]);
      if(res&&res.ok){
        const text=(await res.text()).trim().toUpperCase();
        if(/^[A-Z]{2}$/.test(text))country=text;
      }
    }catch(_){}
    const latest=getPref();
    if(latest.manualMarket&&MARKETS[latest.market])return;
    const previousMarket=state.market,previousLanguage=state.language;
    state.market=marketFromCountry(country);
    savePref({manualMarket:false,detectedAt:Date.now()});
    if(previousMarket!==state.market||previousLanguage!==state.language){apply();emit();}
  }

  function init(){
    const pref=getPref();
    if(pref.market&&MARKETS[pref.market])state.market=pref.market;
    else if(inferCountry())state.market=marketFromCountry(inferCountry());
    state.language=initialLang==='ar'?'ar':'en';
    if(forced&&[...extraCodes,'ar','en'].includes(forced))savePref({manualLanguage:forced});
    apply();
    loadRates();
    detectMarket();
  }

  window.MasterLocale={
    MARKETS,getState,currentMarket,money,convertEGP,autoMarketAmount,formatCurrency,planAmount,planMoney,
    catalogText,setMarket,setLanguage,t,apply,text:value=>state.language==='en'?(exactArToEn[value]||value):(exactEnToAr[value]||value)
  };

  // Scripts are loaded at the end of <body>, so initialize immediately.
  // This makes the selected market/language available before app.js/product-page.js render.
  init();
  watchTranslations();
  if(typeof document!=='undefined'){
    observeLocale();
    document.documentElement.classList.remove("store-localizing");
  }
  if(typeof location!=='undefined'&&/(?:^|\.)vercel\.app$/i.test(location.hostname)&&!/\/(?:admin|management|invoice)(?:\.html)?$/i.test(location.pathname)&&typeof document!=='undefined'&&document.head&&!document.querySelector('script[src*="/_vercel/insights/"]')){
    window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};
    const vaScript=document.createElement('script');
    vaScript.defer=true;
    vaScript.src='/_vercel/insights/script.js';
    document.head.appendChild(vaScript);
  }
})();
