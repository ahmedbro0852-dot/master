'use strict';
const assert = require('node:assert/strict');
const ai = require('../lib/whatsapp-ai.cjs');
const context = require('../lib/whatsapp-context.cjs');

const rows = [
  ['chatgpt-go',0,290],['chatgpt-go',1,300],['chatgpt-plus',2,1100],['chatgpt-plus',3,650],
  ['capcut-pro',1,180],['capcut-pro',2,300],['grok-cursor-premium',0,400]
].map(([product_id,plan_index,price])=>({product_id,plan_index,price_piasters:price*100,available:true}));
const user = content=>({role:'user', content});
const bot = content=>({role:'assistant', speaker:'bot', content});
const human = content=>({...bot(content),speaker:'owner_human'});
const go = '/products/chatgpt-go.html?plan=0';
const plus = '/products/chatgpt-plus.html?plan=2';
const ready = '/products/chatgpt-plus.html?plan=3';
const small = '/products/capcut-pro.html?plan=1';
const large = '/products/capcut-pro.html?plan=2';
const wrong = '/products/grok-cursor-premium.html?plan=0';
const mock = async url => ({ok:true,json:async()=>url.includes('master_store_plans') ? rows : []});
const reply = (text,history=[],options={})=>ai.generateWhatsAppReply({
  text, history, env:{},fetcher:mock,settings:{ai_provider:'catalog_only'},...options
});
const only = (r, url) => {
  assert.deepEqual(context.tierLinks(r.text),[url],r.text);
  assert.equal(r.leadProductId,url.split('/')[2].split('.')[0]);
};
(async()=>{
  const start = 'chat gpt go شخصى هلى ايميلى شهر بكام';
  const noPersonal = await reply(start);
  assert.equal(noPersonal.leadProductId,'chatgpt-go');
  assert.equal(noPersonal.hasCheckoutLink,false);
  assert.match(noPersonal.text,/مش لاقي.*إيميلك/);
  only(await reply('ياريت',[user(start),bot(noPersonal.text)]),go);
  const history = [user(start),bot(go),user('الى ب ٤٠٠ دة جو على ايميلى'),human('البلس موجود علي ميلك بس بنفس السعر الرسمي')];
  const switchText = 'يعنى بلس على ايميلى ب٤٠٠';
  const corrected = await reply(switchText,history);
  only(corrected,plus);
  assert.match(corrected.text,/1100 جنيه/);
  assert.doesNotMatch(corrected.text,/400|650|جاهز|Grok/);
  history.push(user(switchText),bot(wrong));
  only(await reply('ياريت',history),plus);
  const parts = ['لا فى لخبطه','دلوقتى سؤالى..البلس على ايميلى الشخصى بكام'];
  const merged = parts.join('\n');
  const withBatch = [...history,...parts.map(user)];
  assert.deepEqual(context.mergeTurn(withBatch,merged),[...history,user(merged)]);
  const hybrid = {settings:{ai_provider:'gemini'},env:{GEMINI_API_KEY:'mock'}};
  only(await reply(merged,withBatch,hybrid),plus);
  const after = [...history,user(merged),bot(plus),user('انستا باي؟'),human('اه متاح')];
  only(await reply('طب الضمان؟',after),plus);
  only(await reply('طب لو جاهز',after),ready);
  only(await reply('لا مش عايز حساب جاهز',[user('ChatGPT Plus'),bot(ready)]),plus);
  only(await reply('طب بكام؟',[user('كاب كات'),bot(small),human('شات جي بي تي بلس على حسابك')]),plus);
  only(await reply('بكام؟',[user('كاب كات'),bot(small),human('اللي بـ٣٠٠ متاح')]),large);
  const caps = [user('كاب كات بكام'),bot(small+'\n'+large)];
  only(await reply('اللي ب١٨٠',caps),small);
  assert.equal((await reply('اللي ب٤٠٠',caps)).hasCheckoutLink,false);
  only(await reply('لا بلس مش جو على ايميلي',[user(start),bot(go)]),plus);
  only(await reply('باقة الـ٥٠٠ كريدت',caps),small);
  only(await reply('الـ ١٦٠٠ كريدت',caps),large);
  const chosen = [...caps,user('اللي ب١٨٠'),bot(small),user('ينفع انستا باي؟'),human('متاح')];
  const devices = await reply('كام جهاز؟',chosen);
  only(devices,small);
  assert.match(devices.text,/عدد الأجهزة: 2/);
  only(await reply('هاخدها',chosen),small);
  only(await reply('لا قصدي chat gpt plus على ايميلي',chosen),plus);
  assert.equal((await reply('بلس بكام؟')).intent,'clarify_plan');
  assert.equal((await reply('الحساب الجاهز بكام')).intent,'clarify_plan');
  const reset = await reply('بكام؟',[...chosen,user('موضوع جديد')],{customerContext:{
    subscriptions:[{product:'CapCut Pro'}],memory:{focus:{product:'capcut-pro',urls:[small]}}
  }});
  assert.equal(reset.hasCheckoutLink,false);
  const gone = await reply('على ايميلي بكام؟',[user('ChatGPT Plus'),bot(ready)],{
    fetcher:async()=>({ok:true,json:async()=>rows.filter(r=>r.price_piasters!==110000)})
  });
  assert.doesNotMatch(gone.text,/650|1100|https/);
  const offline = await reply('بلس على ايميلى بكام',history,{fetcher:async()=>{throw Error('offline')}});
  assert.doesNotMatch(offline.text,/جنيه|https/);
  let model;
  const result = await reply('هل ينفع استخدمه بره مصر؟',after,{
    ...hybrid,fetcher:async(url,opts)=>{
      if(!url.includes('generativelanguage')) return mock(url);
      model = JSON.parse(opts.body);
      return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'السعر 650 جنيه '+ready}]}}]})};
    }
  });
  assert.match(JSON.stringify(model.contents),/رد صاحب المتجر/);
  assert.match(model.systemInstruction.parts[0].text,/"activeSelection":\{"product":"chatgpt-plus"/);
  assert.equal(result.replyMode,'catalog');
  only(result,plus);
  console.log('PASS: WhatsApp corrections, owner messages, interrupted selections, plan validation, reset and AI fallback.');
})().catch(e=>{console.error(e);process.exitCode=1});
