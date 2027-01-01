'use strict';
const assert=require('node:assert/strict');
const ai=require('../lib/whatsapp-ai.cjs');
const review=require('../lib/whatsapp-review.cjs');
const user=content=>({role:'user',content});
const bot=content=>({role:'assistant',content});
const ask=(text,history=[])=>ai.generateWhatsAppReply({text,history,env:{},fetcher:async()=>({ok:true,json:async()=>[]})});
(async()=>{
  for(const text of ['تم إلغاء الموضوع','تم رد المبلغ','بلغت الإدارة','كلمت المزوّد','بعت للدعم','تم تحويل طلبك','المورد وافق','فلوسك هترجع','تم تأكيد الدفع','تم استرداد المبلغ','order cancelled']){
    assert.ok(review.check(text,[],[],'https://example.test'),text);
  }
  for(const text of ['التأكيد محتاج مراجعة','هسيب المحادثة لموظف','تقدر تتابع طلبك','لسه مفيش تأكيد بالموافقة'])assert.equal(review.unsupported(text),'');
  const plan={warranty:'ضمان كامل',account:'حساب جاهز',devices:2,credits:'حوالي 500 كريدت'};
  for(const [text,kind] of [['بدون ضمان','warranty'],['يشتغل على ٣ أجهزة','devices'],['الرصيد ١٬٦٠٠ كريدت','credits'],['بيتفعل على إيميلك الشخصي','account'],['ضمان كامل على جهازين و500 كريدت','']])assert.equal(review.terms(text,plan),kind,text);
  assert.equal(review.terms('ضمان كامل',{warranty:'بدون ضمان'}),'warranty');
  assert.equal(review.conversation('ممكن تبعتلي رقم الطلب؟','متابعة',[user('رقم الطلب MS-12345'),user('متابعة')]),'repeat_order');
  assert.equal(review.conversation('ميزانيتك كام؟','طب وبعدين',[user('ميزانيتي ٢٠٠'),user('طب وبعدين')]),'repeat_budget');
  assert.equal(review.conversation('ميزانيتك كام؟','طب وبعدين',[user('ميزانيتي ٢٠٠'),user('موضوع جديد'),user('طب وبعدين')]),'');
  const prior=[user('الخدمة مش شغالة خالص'),user('بتاع 45 الف كريدت')];
  for(const q of ['شوف نرجعلو 300ج حتي','عايز ارجع فلوسي','الغي البتاع دا مش هكلمك تاني والله','عايز الغي الطلب','وقف البوت','حاولنا كتير ومش شغال نهائي','عايز اكلم موظف']){
    const r=await ask(q,prior);
    assert.ok(r.setHandoff,q);
    assert.doesNotMatch(r.text,/رقم الطلب|تم إلغاء|بلّغت|https|شراء|خصم/);
    assert.equal(review.unsupported(r.text),'');
  }
  assert.match((await ask('شوف نرجعلو 300ج حتي',prior)).text,/استرجاع/);
  for(const q of ['إيه سياسة الاسترداد؟','مش عايز استرداد','لو دفعت امتى التفعيل؟','شيل التاني'])assert.equal(ai.isHandoffRequest(q),false,q);
  for(const prev of [user('رقم الطلب ١٢٣٤٥'),bot('ابعت رقم الطلب هنا')])assert.doesNotMatch((await ask('انا دفعت',[prev])).text,/رقم الطلب/);
  assert.match((await ask('انا دفعت')).text,/رقم الطلب/);
  assert.ok((await ask('إلغاء الإعلانات')).setOptOut);
  console.log('PASS: unverified actions, handoff, repeated questions, exact terms and reset.');
})().catch(e=>{console.error(e);process.exitCode=1});
