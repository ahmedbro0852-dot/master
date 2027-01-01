'use strict';
const assert=require('node:assert/strict');
const {generateWhatsAppReply:ask}=require('../lib/whatsapp-ai.cjs');
const coach=require('../lib/whatsapp-coach.cjs');
const journey=require('../lib/whatsapp-journey.cjs');
const review=require('../lib/whatsapp-review.cjs');
const rows=[['capcut-pro',1,180],['capcut-pro',2,300],['chatgpt-plus',2,1100],['chatgpt-plus',3,650],
  ['chatgpt-go',0,290],['chatgpt-go',1,300]].map(([product_id,plan_index,price])=>({product_id,plan_index,price_piasters:price*100,available:true}));
const product='capcut-pro';
const small='/products/capcut-pro.html?plan=1',large=small.slice(0,-1)+'2';
const card={product,url:small,at:'2025-01-01',budget:200,concern:'price',stage:'negotiating',source:'human'};
const other={product:'chatgpt-plus',url:'/products/chatgpt-plus.html?plan=3',budget:700};
const fetcher=async url=>({ok:true,json:async()=>url.includes('master_store_plans')?rows:[]});
let total=0;
function chat(ctx={journey:[card]}) {
  const history=[];
  let offers=0;
  return {
    manual(content){history.push({role:'assistant',content,speaker:'owner_human'});},
    async send(text,match,avoid,intent){
      const result=await ask({text,history:history.slice(-28),env:{},settings:{ai_provider:'catalog_only'},customerContext:ctx,fetcher,
        issueOffer:async()=>{offers++;throw Error('unexpected coupon');}});
      history.push({role:'user',content:text},{role:'assistant',content:result.text});
      const fail=text+' → '+result.text;
      if(match)assert.match(result.text,match,fail);
      if(avoid)assert.doesNotMatch(result.text,avoid,fail);
      if(intent)assert.equal(result.intent,intent,fail);
      assert.equal(offers,0,fail);
      return result;
    }
  };
}
const choose=['فاكر الباقة اللي اخترتها؟','كنا فين؟','سعرها كام؟','سعره دلوقتي؟','فاكر كنا بنتكلم في ايه؟','نفس الباقة بكام؟','فاكر احنا اتفقنا على ايه؟','ارجع للي كنا بنتكلم فيه','اللي اتفقنا عليها بكام؟','نرجع لنفس الاشتراك'];
const variants=[
  ['غالي شوية','مفيش خصم؟','خصم','اقصى خصم','أقل سعر','فوق ميزانيتي','تنزل السعر؟','غالي','اخر سعر','ممكن خصم ٢٠٪'],
  ['خايف','قلقان','متردد','محتار','مش مطمن','مش واثق','خايف ادفع','قلقان من الدفع','خايف احول','انا متردد'],
  ['هفكر شوية','مش دلوقتي','لا شكرا','خلاص مش هكمل','مش هشتري دلوقتي','سيبني افكر','غالي هفكر','مش جاهز دلوقتي','لسه بفكر','خلاص خليني افكر'],
  ['جاهز ادفع','جاهز للدفع','هشتريها','عاوز اشتريها','يلا نطلب','هات لينك الشراء','نكمل الطلب','كمل الطلب','هطلبها','تمام جاهز ادفع دلوقتي'],
  ['سعرها كام','سعره','سعرها','بكام','السعر','السعر كام','بكام دي','بكام دي تاني','سعرها دلوقتي','طب بكام'],
  ['مستعجل','انا مستعجل','اختصر','بسرعه','من الاخر','اختصر السعر','بسرعه لو سمحت','مستعجل السعر كام','اختصر لو سمحت','طيب اختصر'],
  ['موضوع جديد','ابدأ من جديد','انسى اللي فات','انسي اللي فات','ابدا من جديد','ابدأ من الأول','موضوع جديد!','انسى اللي فات.','ابدأ من جديد؟','موضوع جديد.'],
  ['انا دفعت','حولت','مشكلة في الدفع','ايصال التحويل','بعت الفلوس','عايز اكلم موظف','حولني للدعم','طلب استرداد','دفعت خلاص','تم التحويل'],
  ['ميزانيتي كانت كام','فاكر ميزانيتي','ميزانيتي كام؟','كنت قايلك معايا كام','طب ميزانيتي كام','طب فاكر ميزانيتي','طيب ميزانيتي كانت كام','فاكر ميزانيتي؟','فاكر ميزانيتي كام','كنت قايلك اخري كام'],
  ['مش فاهمني','بتكرر نفس الكلام','متضايق','زهقت','انت نسيت','ردك غلط','مش ده قصدي','قولتلك قبل كده','مش بتفهم','مش مركز']
];
(async()=>{
const failures=[];
for(const [i,inputs] of variants.entries())for(const [j,text] of inputs.entries()){
  try {
    const c=chat();
    await c.send(choose[j],/180/,/650|1100/);
    if(i===0){await c.send(text,/180/,/WAMS/);await c.send('يمكن هشتري لو نزلت لـ١٧٠',null,/WAMS/);}
    if(i===1)await c.send(text,/حقك/,/http|خصم/);
    if(i===2)await c.send(text,null,/http|خصم|؟/,'pause');
    if(i===3)await c.send(text,/plan=1/,/plan=2/,'checkout');
    if(i===4){c.manual('تمام خلينا في '+large);await c.send(text,/300/,/180/);}
    if(i===5)await c.send(text,/180/,/http|خصم/);
    if(i===6){await c.send(text,null,null,'reset');await c.send('سعره كام',null,/180|300/);}
    if(i===7)assert.ok((await c.send(text,null,/شراء الآن/)).setHandoff);
    if(i===8)await c.send(text,/200/,/خصم|WAMS/);
    if(i===9){await c.send(text,/حقك/,/http/);assert.ok((await c.send('مش فاهمني')).setHandoff);}
    total++;
  } catch(e){failures.push([i,j,e.message.slice(0,136)]);}
}
console.log(total,'/100 multi-turn sessions',failures.slice(0,15));
assert.equal(total,100);
const switched=chat({journey:[other,card]});
await switched.send('سعره كام',/650/);
await switched.send('نرجع لكاب كات اللي اتفقنا عليها بكام؟',/180/,/650/);
await switched.send('والضمان؟',/ضمان كامل/);
await chat({journey:[]}).send('سعرها كام؟',null,/180|300/);
await chat({journey:[{...card,url:small+'9'}]}).send('فاكر الباقة اللي اخترتها',/توفرها/,/180|300/);
assert.equal(coach.describe('ميزانيتي ٢٠٠ جنيه',{text:small}).budget,200);
assert.equal(coach.describe('معايا ٠١٠٠٠٠٠٠٠٠٠',{text:small}).budget,undefined);
assert.match(journey.guidance('', ['purpose']),/هيستخدمه/);
assert.doesNotMatch(journey.guidance('', ['ignored']),/هيستخدمه|ignored/);
assert.equal(review.conversation('تمام https://test.invalid','من غير لينك',[]),'unwanted_link');
assert.equal(review.conversation('شراء الآن','هفكر',[]),'pressure');
assert.equal(review.conversation('WAMS-000000000000000000000','خصم',[]),'voucher');
})().catch(e=>{console.error(e);process.exitCode=1});
