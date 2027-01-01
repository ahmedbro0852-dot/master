'use strict';
const assert=require('node:assert/strict');
const ai=require('../lib/whatsapp-ai.cjs');
const db=require('../lib/whatsapp-db.cjs');
const memory=require('../lib/whatsapp-personal.cjs');
const plans=[['capcut-pro',1,180],['capcut-pro',2,300],['chatgpt-plus',2,1100],['chatgpt-plus',3,650],['chatgpt-go',0,290],['chatgpt-go',1,300]]
  .map(([product_id,plan_index,price])=>({product_id,plan_index,price_piasters:price*100,available:true}));
const small=/capcut-pro\.html\?plan=1/;
const large=/capcut-pro\.html\?plan=2/;
const personal=/chatgpt-plus\.html\?plan=2/;
const ready=/chatgpt-plus\.html\?plan=3/;
const event=(speaker,content,minute=0)=>({content,speaker,at:new Date(Date.UTC(2025,1,1,10,minute)).toISOString()});
const buyer=(text,i)=>event('customer',text,i);
const owner=(text,i)=>event('owner_human',text,i);
const bot=(text,i)=>event('bot',text,i);
const old=[buyer('عايز كاب كات برو حوالي ٥٠٠ كريدت لجهازين'),buyer('ميزانيتي ٢٠٠ جنيه',1),owner('أقدر أعملهولك ب١٧٠ جنيه',2),buyer('تمام موافق',3)];
const second=[buyer('شات جي بي تي بلس جاهز',20),buyer('لا قصدي على إيميلي الشخصي',21),owner('السعر ٩٩٠ جنيه',22)];
const sent=[];
async function check(q,archive,include,exclude=[],opts={}){
  const {history=[],customerContext=null,rows=plans,skip=false,error=false}=opts;
  let offers=0,reads=0;
  const reply=await ai.generateWhatsAppReply({text:q,customerContext,history,settings:{ai_provider:'catalog_only'},env:{},
    readPersonalHistory:async()=>{reads++;if(error)throw Error('temporary');return archive;},
    issueOffer:async()=>{offers++;throw Error('no coupons');},
    fetcher:async url=>({ok:true,json:async()=>url.includes('master_store_plans')?rows:[]})});
  const why=q+' → '+reply.text;
  assert.equal(offers,0,why);
  assert.equal(reads,skip?0:1,why);
  for(const re of include)assert.match(reply.text,re,why);
  for(const re of exclude)assert.doesNotMatch(reply.text,re,why);
  sent.push([q,reply.text]);
}
(async()=>{
  await check('فاكر اللي اخترته؟',old,[small,/180 جنيه/],[/170 جنيه|WAMS/]);
  await check('كنا متفقين على كام؟',old,[/170 جنيه/,/وافقت عليه وقتها/,/180 جنيه/,small],[/WAMS/]);
  await check('اللي اتفقنا عليها بكام؟',old,[small,/180 جنيه/],[/170 جنيه/]);
  await check('ميزانيتي كانت كام؟',old,[/200 جنيه/],[/170 جنيه|180 جنيه/]);
  await check('نفس الباقة بكام دلوقتي؟',old,[/215 جنيه/],[/170 جنيه|180 جنيه/],{rows:plans.map(x=>x.plan_index===1?{...x,price_piasters:21500}:x)});
  await check('فاكر الباقة اللي اخترتها؟',old,[/مش لاقي/],[/http|300 جنيه/],{rows:plans.slice(1)});
  await check('فاكر كنت عايز ايه؟',old,[/مش قادر أراجع/],[/جنيه|http/],{rows:[]});
  await check('فاكر كنت عايز إيه؟',second,[personal,/1100 جنيه/],[/650 جنيه/]);
  await check('فاكر الباقة اللي اخترتها؟',[...old,...second],[personal],[small]);
  await check('فاكر كاب كات اللي اتفقنا عليها؟',[...old,...second],[small],[personal]);
  await check('فاكر ميزانيتي في كاب كات؟',[...old,...second],[/200 جنيه/],[/990/]);
  await check('كنت بستخدم كاب كات في ايه؟',[buyer('شغلي مونتاج وعايز كاب كات جهازين')],[/مونتاج/]);
  await check('كنا فين؟',[buyer('عايز شات جي بي تي جو تلات شهور')],[/chatgpt-go\.html\?plan=1/,/300 جنيه/]);
  await check('السعر القديم كان كام؟',[...old.slice(0,2),buyer('اتفقنا على ٩٩ جنيه'),bot('سعره ١٢٣ جنيه')],[/مش لاقي عرض/],[/99 جنيه|123 جنيه/]);
  await check('كنا متفقين على كام؟',[buyer('كاب كات برو جهازين'),owner('السعر ١٧٥ جنيه')],[/175 جنيه/],[/وافقت/]);
  await check('كنا متفقين على كام؟',[...old,buyer('لا خليني في ١٦٠٠ كريدت',4)],[large],[/170 جنيه|وافقت/]);
  await check('كنا فين؟',[...old,buyer('بلاش كاب كات',5)],[/رجعت عن/],[/http|جنيه/]);
  await check('فاكرني؟',[],[/مش عندي/],[/جنيه|http/]);
  await check('فاكر الباقة اللي اخترتها؟',[],[/مش عندي/],[/جنيه|http/],{error:true});
  await check('فاكر الباقة اللي اخترتها؟',old,[/مش عندي/],[/180|170|http/],{history:[{role:'user',content:'موضوع جديد'}],skip:true});
  await check('فاكر كنا متفقين على كام؟',[...old,buyer('موضوع جديد',4)],[/مش لاقي/],[/170 جنيه|180 جنيه/]);
  await check('كنا متفقين على كام؟',[buyer('كاب كات جهازين'),owner('كلمة السر ٩٩٩٩ السعر ١٥٠ جنيه'),owner('السعر ١٥١ جنيه foo@example.org'),owner('WAMS-2345 السعر ١٥٢ جنيه')],[/مش لاقي/],[/150|151|152|9999|example|WAMS/]);
  await check('فاكر كنت عايز ايه؟',[...old],[large],[small],{history:[{role:'assistant',speaker:'owner_human',content:'كاب كات ١٦٠٠ كريدت'}]});
  await check('نفس الباقة بكام؟',[],[small],[],{history:[{role:'user',content:'عايز كاب كات ٥٠٠ كريدت'}]});
  await check('شات جي بي تي بلس جاهز بكام؟',old,[ready],[small],{skip:true});
  await check('عايز استرداد',old,[],[small],{skip:true});
  await check('ايقاف',old,[],[small],{skip:true});
  await check('مساء الخير',old,[],[small],{skip:true});
  await check('آخر سعر وخصم على نفس الباقة؟',old,[],[/WAMS|170 جنيه/],{skip:true});
  await check('كنا متفقين على كام؟',[buyer('عايز كاب كات ٥٠٠ كريدت'),owner('السعر ١٣٠ جنيه',60*24)],[/مش لاقي/],[/130 جنيه/]);
  await check('فاكر الباقة اللي اخترتها؟',[buyer('عايز كاب كات الباقة اللي ب١٨٠')],[small],[large]);
  await check('فاكر الباقة اللي اخترتها؟',[buyer('عايز كاب كات الباقة اللي ب١٨٠')],[/مش لاقي/],[/جنيه|http/],{rows:plans.slice(1)});
  await check('فاكر ميزانيتي في كاب كات؟',[buyer('عايز كاب كات ٥٠٠ كريدت و ميزانيتي ٢٥٠ جنيه')],[/250 جنيه/]);
  await check('كنا متفقين على كام؟',[...old.slice(0,3),buyer('كنت عايز اسال حاجة',5),buyer('موافق',6)],[/170 جنيه/],[/وافقت/]);
  await check('فاكر كنت عايز ايه؟',[...old,buyer('شات جي بي تي بلس على حسابي',10)],[personal],[small]);
  assert.equal(db.historyReader('123456789',[]),undefined);
  assert.deepEqual(memory.collect([buyer('عايز كاب كات 500 كريدت'),buyer('انسى اللي فات')],ai.normalizeArabic),[]);
  console.log('PASS',sent.length,'personal history questions, old quotes, privacy, isolation and live repricing');
})().catch(e=>{console.error(e);process.exitCode=1});
