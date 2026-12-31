'use strict';
const ai=require('../lib/whatsapp-ai.cjs');
const plans=[{product_id:'elevenlabs',plan_index:1,price_piasters:125000,available:true,max_quantity:5},{product_id:'capcut-pro',plan_index:2,price_piasters:30000,available:true,max_quantity:5}];
const fetcher=async url=>({ok:true,json:async()=>url.includes('master_store_plans')?plans:url.includes('discount_rules')?[{two:3,three:5,four:7,five:10}]:[]});
const a=content=>({role:'assistant',content}),u=content=>({role:'user',content});
const one=[u('كاب كات بكام'),a('CapCut Pro /products/capcut-pro.html?plan=2')];
const two=[a('/products/elevenlabs.html?plan=1\n/products/capcut-pro.html?plan=2')];
const cases=[];
function group(label,inputs,test,history=[]){
  for(const text of inputs.split('|'))cases.push({label,text,history,test});
}
group('ترحيب','اهلا|السلام عليكم|مساء الخير|صباح الخير|هاي|ازيك|مرحبا|ممكن استفسار|hello|لو سمحت',r=>r.intent==='greeting');
group('فرانكو','capcut bkam|bkam capcut pro|3ayez capcut|capcut سعره كام|capcut pro price|بكام كاب كات|سعر كابكت|كاب كات برو|cap cut bkam|kab kat bkam',r=>r.leadProductId==='capcut-pro'&&r.text.includes('300'));
group('ذاكرة','ضمانه ايه|مدته كام|طب التفعيل|سعره كام|بكام|نوع الحساب|الرصيد كام|كام كريديت|عليه ضمان|طب على ايميلي',r=>r.leadProductId==='capcut-pro'&&r.intent==='plan_followup',[...one,u('انستا باي؟'),a('متاح')]);
group('اختيار','هاخد التانية|هاخد الثانية|عايز التانية|التانية ضمانها ايه|التانية بكام|التاني|الثانية|اختار التانية|عايز الباقة التانية|التانية مدتها كام',r=>r.leadProductId==='capcut-pro'&&!r.text.includes('1250'),two);
group('تفاوض','آخر سعر|خصم|غالي|ممكن خصم 50%|اقل سعر|السعر النهائي|كتير عليا|مفيش اقل|فوق ميزانيتي|اقصى خصم',r=>!r.text.includes('WAMS-')&&r.text.includes('300'),one);
group('طلب دعم','حولت المبلغ|أنا دفعت|تم التحويل|بعت الفلوس|ايصال التحويل|عايز اكلم موظف|مشكلة في الدفع|حولني للدعم|دفعت خلاص|عاوز اكلم حد',r=>r.setHandoff,one);
group('رفض التسويق','stop|ايقاف|إلغاء الإعلانات|unsubscribe|توقف|بلاش رسايل|متبعتليش عروض|مش عايز اعلانات|وقف الرسايل|الغاء العروض',r=>r.setOptOut);
group('تردد','هفكر|مش دلوقتي|لا شكرا|مش مهتم|خلينا بعدين|مش عايز اشتري|هفكر وارد عليك|هرد عليك بعدين|سيبني افكر|بعدين ابقى اقولك',r=>r.intent==='pause'&&!r.hasCheckoutLink,one);
group('إغلاق','هاخدها|هاخده|عايز اشتري|عايز اشترك|اطلب ازاي|اشتري ازاي|ابعت لينك الطلب|ابعتلي رابط الشراء|يلا نكمل|تمام هاخدها',r=>r.intent==='checkout'&&r.text.includes('300'),one);
group('سؤال شرطي','لو دفعت امتى التفعيل|لو حولت اعمل ايه|لو بعت الفلوس ايه اللي هيحصل|ينفع ادفع بعدين|انا لسه ما دفعتش|انا محولتش|ازاي ابعت ايصال التحويل|لو تم التحويل بتفعل امتى|فين طرق الدفع|هل ينفع احول',r=>!r.setHandoff&&!r.setOptOut,one);
(async()=>{
 if(cases.length!==100||new Set(cases.map(x=>x.text)).size!==100)throw Error('count');
 const results=[];
 for(const {text,history,label,test} of cases){
 const r=await ai.generateWhatsAppReply({text,history,fetcher,settings:{ai_provider:'catalog_only'},env:{},issueOffer:async()=>({base:30000,percent:5,code:'WAMS-'+'A'.repeat(21),expires:new Date(Date.now()+60000)})});
 results.push({label,text,pass:!!test(r),intent:r.intent,answer:r.text});}
 const fails=results.filter(x=>!x.pass);console.log(100-fails.length, fails.map(x=>x.text+' '+x.intent));
 if(process.argv[2])require('fs').writeFileSync(process.argv[2],JSON.stringify(results));if(fails.length)process.exitCode=1;
})();
