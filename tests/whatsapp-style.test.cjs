'use strict';
const assert=require('node:assert/strict');
const {generateWhatsAppReply}=require('../lib/whatsapp-ai.cjs');
const plan='/products/capcut-pro.html?plan=1';
const rows=[{product_id:'capcut-pro',plan_index:1,max_quantity:5,price_piasters:18000,available:true}];
const fetcher=async url=>({ok:true,json:async()=>url.includes('master_store_plans')?rows:[]});
let calls=0;
async function send(history,text,match,avoid){
  const r=await generateWhatsAppReply({history,text,env:{},settings:{ai_provider:'catalog_only'},fetcher,
    issueOffer:async()=>{calls++;throw Error('unexpected coupon')}});
  console.log(text,'=>',r.text);
  assert.match(r.text,match);
  if(avoid)assert.doesNotMatch(r.text,avoid);
  history.push({role:'user',content:text},{role:'assistant',content:r.text});
}
const start=()=>[{role:'assistant',content:plan}];
(async()=>{
  const h=start();
  await send(h,'مستعجل',/180/);
  await send(h,'والسعر؟',/^180 جنيه$/);
  await send(h,'أنا قلقان من الضمان',/ضمان/,/https|خصم/);
  await send(h,'مش جاهز أدفع',/وقتك/,/https|خصم/);
  await send(h,'خلاص قررت اخدها',/capcut-pro.html\?plan=1/);
  await send(start(),'لو طلبت ٤ حسابات بكام؟',/648 جنيه بدل 720/);
  await send(start(),'سعر ٥ حسابات؟',/810 جنيه بدل 900/);
  await send(start(),'لو طلبت ٣ حسابات فيه خصم؟',/4 حسابات/,/5%|WAMS/);
  await send(start(),'خصم الشهر الرابع؟',/3 شهور مدفوعة متتالية/,/WAMS/);
  const b=start();
  await send(b,'مفيش خصم؟',/4 حسابات/);
  await send(b,'معايا ١٧٠ جنيه',/170/);
  await send(b,'لسه غالي',/فاكر حدود/,/كام|WAMS/);
  for(const t of ['متردد بس هدفع 170 جنيه لو ارتحت','قلقان ومعايا 170 جنيه وهدفع','معايا 170 جنيه وهدفع بشرط نتفق','معايا 170 جنيه وهدفع بس هستنى'])
    await send([...b],t,/./,/WAMS/);
  await send([],'خلاص قررت اخدها',/أنهي/,/https/);
  assert.equal(calls,0);
})().catch(e=>{console.error(e);process.exitCode=1});
