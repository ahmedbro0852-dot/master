/* Shared public SEO data for static pages and client navigation. */
(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.MasterSEO=value;})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const origin='https://master-pi-six.vercel.app';
const social=typeof module==='object'&&module.exports?require('./social-links.js'):window.MasterSocialLinks;
const profileLinks=[social?.facebook,social?.whatsappChannel].filter(Boolean);
const categories=[
 {name:'محادثة ومساعد ذكي',slug:'ai-chat-assistants',title:'اشتراكات الذكاء الاصطناعي والمساعدات الذكية',description:'قارن اشتراكات ChatGPT وGemini وSuper Grok وغيرها من المساعدات الذكية. تعرف على الباقات المتاحة وأسعار المتجر بالجنيه المصري وطرق التفعيل والضمان قبل الشراء.'},
 {name:'الفيديو',slug:'video-tools',title:'اشتراكات أدوات الفيديو والمونتاج',description:'قارن باقات توليد الفيديو بالذكاء الاصطناعي والأفاتار والمونتاج. راجع مدة الاشتراك وطريقة التفعيل والضمان لكل خدمة قبل الطلب.'},
 {name:'الصور والتصميم',slug:'image-design-tools',title:'اشتراكات أدوات الصور والتصميم',description:'تصفح أدوات توليد الصور وتعديلها والتصميم وموارد الصور والقوالب. اختر الخدمة حسب استخدامك وراجع الباقات والتفعيل والضمان.'},
 {name:'الصوت',slug:'voice-audio-tools',title:'اشتراكات أدوات التعليق الصوتي والصوت',description:'اكتشف خدمات التعليق الصوتي وتحويل النص إلى صوت والإملاء وتلخيص الاجتماعات. راجع حدود الرصيد ومدة كل باقة وتفاصيل التفعيل.'},
 {name:'البرمجة والمواقع',slug:'coding-website-tools',title:'اشتراكات أدوات البرمجة وبناء المواقع',description:'باقات مساعدي كتابة الكود وبناء المواقع والتطبيقات والاستضافة وأدوات المطورين. قارن الاستخدامات ومدة الاشتراك وطريقة التسليم.'},
 {name:'الكتابة والبحث',slug:'writing-research-tools',title:'اشتراكات أدوات الكتابة والبحث',description:'تصفح مساعدي البحث والكتابة والتدقيق وإعادة الصياغة وفحص التشابه. راجع الرصيد وحدود الاستخدام وشروط كل باقة قبل طلبها.'},
 {name:'التعليم',slug:'education-learning',title:'اشتراكات التعليم والكورسات وتعلم اللغات',description:'باقات الكورسات وتعلم اللغات وأدوات المعلمين والاختبارات. راجع مدة الاشتراك ونوع الحساب والتفعيل والضمان لكل خدمة.'},
 {name:'العمل والإنتاجية',slug:'productivity-windows',title:'اشتراكات الإنتاجية وتفعيل ويندوز',description:'خدمات المستندات وملفات PDF والاجتماعات والعروض التقديمية وإدارة العمل، مع نسخ ويندوز المتاحة. راجع تفاصيل الباقات والتفعيل.'},
 {name:'الترفيه',slug:'entertainment',title:'اشتراكات الترفيه والخدمات الرقمية',description:'استعرض خدمات الترفيه الرقمية المتاحة في المتجر. قارن مدد الباقات ونوع الحساب وطريقة التفعيل والضمان قبل إتمام الطلب.'},
 {name:'الحماية والاتصالات',slug:'security-internet',title:'اشتراكات VPN والحماية والإنترنت',description:'خدمات VPN والخصوصية وعروض الإنترنت المتاحة. راجع عدد الأجهزة والمدة وشروط الأهلية والتفعيل لكل عرض قبل الدفع.'}
];
const productUrl=p=>origin+'/products/'+encodeURIComponent(p.id)+'.html';
const categoryUrl=c=>origin+'/categories/'+c.slug+'.html';
function categoryFor(p,groups={}){
 const tags=p.categories||[p.category];
 const found=categories.filter(c=>tags.includes(c.name)||(groups[c.name]||[]).some(x=>tags.includes(x)));
 if(found.length)return found;
 if(p.id.startsWith('windows-'))return categories.filter(c=>c.slug==='productivity-windows');
 const fallback={'التصميم':'image-design-tools','الإنتاجية':'productivity-windows','VPN والحماية':'security-internet','الاتصالات والإنترنت':'security-internet','البرمجة وتطوير المواقع':'coding-website-tools','الترفيه':'entertainment','التعليم':'education-learning'};
 return categories.filter(c=>c.slug===fallback[p.category]);
}
const indexable=p=>!p.redirectTo&&p.status!=='soon'&&(p.plans||[]).some(x=>!x.hidden);
const searchTitles={
 "heygen":"HeyGen Creator | اشتراك فيديو وأفاتار | ماستر ستور",
 "coursera":"Coursera Plus | اشتراكات شهر وسنة | ماستر ستور",
 "grammarly":"Grammarly Premium | اشتراكات شهرية وسنوية | ماستر ستور",
 "picsart":"Picsart Pro | اشتراك خاص حتى سنة | ماستر ستور",
 "vercel-pro":"Vercel Pro | اشتراك شهر على حسابك | ماستر ستور",
 "hostinger":"Hostinger Unlimited | استضافة سنة | ماستر ستور",
 "cursor-grok-x-bundle":"Cursor Pro + Grok + X Premium+ | ماستر ستور",
 "jam-team":"Jam Team | اشتراك سنوي لتوثيق الأخطاء | ماستر ستور",
 'chatgpt-plus':"اشتراك ChatGPT Plus في مصر | الباقات والضمان | ماستر ستور",
 'chatgpt-go':'اشتراك ChatGPT Go | ماستر ستور',
 'gemini-pro':'اشتراك Gemini Pro (جيميني برو) | ماستر ستور',
 'canva-pro':"اشتراك Canva Pro (كانفا برو) | ماستر ستور",
 'capcut-pro':'اشتراك CapCut Pro في مصر | الباقات والكريدت | ماستر ستور',
 'gamma-plus':'اشتراك Gamma للعروض التقديمية | ماستر ستور',
 'elevenlabs':'اشتراك ElevenLabs للتعليق الصوتي | ماستر ستور',
 'perplexity-pro':'اشتراك Perplexity Pro للبحث | ماستر ستور',
 'lovable-pro':'اشتراك Lovable لبناء المواقع | ماستر ستور',
 'grok':'اشتراك Super Grok (سوبر جروك) | ماستر ستور',
 'adobe-express':'اشتراك Adobe Express Premium | ماستر ستور',
 'adobe-cc':'اشتراك Adobe Creative Cloud Pro في مصر | ماستر ستور'
};
function productTitle(p){if(Object.hasOwn(searchTitles,p.id))return searchTitles[p.id];return (p.id.startsWith('windows-')?'تفعيل '+p.name:(p.id==='turnitin'?'فحص ملف ':p.id==='we-gold-discount'?'تفعيل ':'اشتراك ')+p.name+' — المميزات والباقات')+' | ماستر ستور';}
const searchDescriptions={
  "jam-team": "اشتراك Jam Team لمدة 12 شهرًا بدعوة إلى الفريق. راجع تفاصيل المقعد والتفعيل والضمان قبل الطلب.",
  "cursor-grok-x-bundle": "قارن تفاصيل باقة Cursor Pro وGrok وX Premium+ الشهرية على حسابك الشخصي، وطريقة الربط والضمان قبل الطلب.",
  "hostinger": "استضافة Hostinger Unlimited لمدة سنة على بريدك الشخصي بضمان 12 شهرًا. راجع حدود الخطة والسعر والتفعيل.",
  "vercel-pro": "اشتراك Vercel Pro لمدة شهر على حسابك الشخصي بضمان شهر. راجع تفاصيل التفعيل وحدود الاستخدام والسعر.",
  "picsart": "باقات Picsart Pro بحساب خاص من أسبوع حتى سنة. قارن مدة الاشتراك والرصيد والضمان والسعر قبل الطلب.",
  "grammarly": "قارن اشتراكات Grammarly Premium من شهر إلى سنة، مع تفاصيل التفعيل والضمان وحدود أدوات الكتابة قبل الطلب.",
  "coursera": "قارن باقات Coursera Plus المستقلة الشهرية والسنوية التابعة لمؤسسة. راجع نوع الوصول والضمان والدورات المشمولة.",
  "heygen": "قارن باقات HeyGen Creator الشهرية لإنشاء فيديوهات بالأفاتار، وراجع رصيد الكريدت ومدة الضمان لكل باقة.",
  "chatgpt-plus": "قارن باقات اشتراك شات جي بي تي بلس في مصر. تعرّف على الفرق بين تفعيل ChatGPT Plus على حسابك الشخصي والحساب الخاص الجاهز، وراجع السعر والضمان لكل باقة.",
  "capcut-pro": "قارن باقات اشتراك كاب كات برو في مصر، من الحساب الجاهز إلى التفعيل على إيميلك. راجع رصيد الكريدت والمدة والسعر والضمان لكل باقة CapCut Pro.",
  "adobe-cc": "قارن باقات Adobe Creative Cloud Pro في مصر حسب نوع الحساب والمدة والضمان. راجع تفاصيل التفعيل والتطبيقات المتاحة والسعر لكل باقة.",
  "google-ai-plus": "اشتراك Google AI Plus على حسابك الشخصي بعد التحقق من الأهلية. راجع مدة الباقة والسعر الحالي وشروط الضمان قبل الدفع.",
  "canva-pro": "اشتراك Canva Pro للتصميم والعروض التقديمية. راجع الباقة والتفعيل على البريد الشخصي والسعر وشروط الضمان قبل الطلب.",
  "gemini-pro": "قارن باقات Google Gemini Pro للذكاء الاصطناعي، وراجع مدة الاشتراك وطريقة التفعيل والأهلية والسعر والضمان قبل الطلب.",
  "lovable-pro": "اشتراك Lovable Pro لمدة سنة على حسابك الشخصي لبناء المواقع والتطبيقات بالذكاء الاصطناعي. راجع الرصيد والسعر والضمان.",
  "chatgpt-go": "قارن باقات ChatGPT Go المتاحة وراجع مدة الاشتراك ونوع الحساب والسعر وطريقة التفعيل والضمان قبل الطلب."
};
function productDescription(p,english=false){if(!english&&Object.hasOwn(searchDescriptions,p.id))return searchDescriptions[p.id];const profiles=typeof module==='object'&&module.exports?require('./product-guide-profiles.js'):globalThis.MasterProductGuideProfiles;return shortDescription(profiles?.[p.id]?.[english?'introEn':'intro']||(english?p.descriptionEn:p.description)||p.name);}
const buyingQuestions={
 'chatgpt-plus': [
  ['هل أقدر أفعّل ChatGPT Plus على حسابي الحالي؟','اختر باقة التفعيل أو التجديد على حسابك لو عايز تفضل تستخدم حسابك الحالي. الحساب الخاص الجاهز بيكون حسابًا منفصلًا يُسلّم لك لاستخدامك وحدك.','Can I activate ChatGPT Plus on my current account?','Choose personal-account activation or renewal to keep using your current account. The ready private option is a separate account supplied for your own use.'],
  ['إيه اللي أراجعه قبل الطلب؟','راجع نوع الحساب وطريقة التسليم والضمان المكتوب لكل باقة. السعر الموضح للباقة المختارة، وإجمالي السلة بالجنيه المصري.','What should I check before ordering?','Check the account type, delivery method and warranty for the selected plan. The cart total is quoted in Egyptian pounds.']
 ],
 'capcut-pro': [
  ['إيه الفرق بين باقة ٢٠٠٠ كريدت وباقة التفعيل على إيميلي؟','باقة ٢٠٠٠ كريدت الشهرية تُسلّم بحساب جاهز. باقة الشهر على إيميلك تُفعّل على حسابك وبها ٥٠٠ كريدت على الأقل. راجع حالة التوفر والضمان بجانب كل اسم.','How do the 2,000-credit and personal-email plans differ?','The monthly 2,000-credit plan uses a ready account. The monthly personal-email plan is activated on your account and includes at least 500 credits. Check each option’s availability and warranty.'],
  ['هل كل باقات CapCut Pro فيها نفس الكريدت؟','رصيد أدوات الذكاء الاصطناعي يختلف حسب الباقة. لو الفيديوهات المعتمدة على الكريدت مهمة لك، اختار باقة موضح فيها الرصيد واتأكد من حدود الاستخدام قبل الطلب.','Do all CapCut Pro plans have the same credits?','AI-tool credits vary by plan. If you need credit-based video features, choose a plan that states the allowance and check its usage limits before ordering.']
 ],
 'adobe-cc': [
  ['إيه الفرق بين الحساب الجاهز والتفعيل على حسابي؟','الحساب الخاص الجاهز يُسلّم كحساب مستقل. لو عايز تشتغل من حساب Adobe الحالي، راجع خيار التفعيل على حسابك الشخصي وتفاصيله قبل الطلب.','How does a ready Adobe account differ from personal-account activation?','A ready private account is delivered as a separate account. To keep using your existing Adobe account, review the personal-account activation option and its terms before ordering.'],
  ['هل مدة الضمان نفس مدة اشتراك Adobe؟','مدة الضمان مكتوبة لكل باقة بشكل مستقل. لو محتاج تطبيقًا معينًا أو رصيدًا لأدوات الذكاء الاصطناعي، اتأكد من الصلاحيات الموضحة للباقة اللي هتطلبها.','Does the Adobe warranty last as long as the subscription?','Warranty is listed separately for each plan. If you need a specific app or AI-credit allowance, check the selected plan’s included access before ordering.']
 ]
};
function buyingHelpMarkup(p,english=false){
 const questions=buyingQuestions[p.id];
 if(!questions)return '';
 const escape=value=>String(value).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 const terms=questions.map(([ar,answer,en,answerEn])=>'<div><dt>'+escape(english?en:ar)+'</dt><dd>'+escape(english?answerEn:answer)+'</dd></div>').join('');
 return '<section class="product-buying-help" id="product-buying-help" aria-labelledby="buying-help-title" data-no-translate="true"><h2 id="buying-help-title">'+(english?'Questions before ordering':'أسئلة قبل الطلب')+'</h2><dl>'+terms+'</dl></section>';
}
function image(p){const candidate=p.logoUrl&&!p.logoUrl.startsWith('data:')?p.logoUrl:p.logo?'logos/'+encodeURIComponent(p.logo)+'.svg':'master-store-logo.png';try{const u=new URL(candidate,origin+'/');return u.protocol==='https:'?u.href:origin+'/master-store-logo.png';}catch{return origin+'/master-store-logo.png';}}
function shortDescription(text){return String(text||'').replace(/\s+/g,' ').trim().slice(0,220);}
function offers(p,rows,now=Date.now()){
 if(!Array.isArray(rows))return [];
 return (p.plans||[]).flatMap((plan,i)=>{
  if(plan.hidden)return [];
  const row=rows.find(x=>x.product_id===p.id&&Number(x.plan_index)===i),price=Number(row?.price_piasters);
  if(!row||!Number.isSafeInteger(price)||price<=0)return [];
  const expired=plan.offerEndsAt&&now>=Date.parse(plan.offerEndsAt);
  return [{'@type':'Offer',name:plan.name,url:productUrl(p)+'?plan='+i,price:(price/100).toFixed(2),priceCurrency:'EGP',availability:'https://schema.org/'+(row.available===true&&!expired?'InStock':'OutOfStock'),seller:{'@id':origin+'/#store'}}];
 });
}
function productGraph(p,groups,rows){
 const url=productUrl(p),category=categoryFor(p,groups)[0],list=[{name:'ماستر ستور',url:origin+'/'}];
 if(category)list.push({name:category.name,url:categoryUrl(category)});list.push({name:p.name,url});
 const offerList=offers(p,rows),entity={'@type':offerList.length?'Product':'Service','@id':url+'#product',name:p.name,description:productDescription(p),url,image:image(p)};
 if(offerList.length){entity.sku=p.id;entity.offers=offerList;}
 else entity.provider={'@id':origin+'/#store'};
 return {'@context':'https://schema.org','@graph':[
  {'@type':'Organization','@id':origin+'/#store',name:'MASTER STORE',alternateName:'ماستر ستور',url:origin+'/',logo:origin+'/master-store-logo.png'},
  {'@type':'WebPage','@id':url+'#page',url,name:productTitle(p),inLanguage:'ar',mainEntity:{'@id':url+'#product'}},
  {'@type':'BreadcrumbList','@id':url+'#breadcrumbs',itemListElement:list.map((x,i)=>({'@type':'ListItem',position:i+1,name:x.name,item:x.url}))},entity
 ]};
}
const homeGraph={'@context':'https://schema.org','@graph':[
 {'@type':'WebSite','@id':origin+'/#website',name:'MASTER STORE',alternateName:['ماستر ستور','Master Store'],url:origin+'/',inLanguage:'ar'},
 {'@type':'Organization','@id':origin+'/#store',name:'MASTER STORE',alternateName:'ماستر ستور',url:origin+'/',logo:origin+'/master-store-logo.png',sameAs:profileLinks}
]};
return {origin,categories,categoryFor,categoryUrl,productUrl,productTitle,productDescription,buyingHelpMarkup,image,indexable,shortDescription,offers,productGraph,homeGraph};
});
