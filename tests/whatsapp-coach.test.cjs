'use strict';
const assert = require('node:assert/strict');
const ai = require('../lib/whatsapp-ai.cjs');
const coach = require('../lib/whatsapp-coach.cjs');
const env = { AI_API_KEY:'test',AI_BASE_URL:'https://mock.invalid/v1' };
const fetcher = async url => {
  if (!url.includes('master_store_plans')) throw Error('offline');
  return {ok:true,json:async()=>[{product_id:'capcut-pro',plan_index:2,price_piasters:36500,available:true}]};
};
async function run() {
  const focus=coach.describe('بكام',{text:'300 جنيه /products/capcut-pro.html?plan=2'});
  const ask=(text,ctx={},history=[])=>ai.generateWhatsAppReply({text,customerContext:ctx,history,settings:{ai_provider:'catalog_only'},fetcher,env:{}});
  const ctx={memory:{focus}};
  assert.match((await ask('سعره بكام؟',ctx)).text,/365 جنيه/);
  assert.doesNotMatch((await ask('سعره بكام؟')).text,/365 جنيه/);
  assert.doesNotMatch((await ask('سعره بكام؟',ctx,[{role:'user',content:'ابدأ من جديد'}])).text,/365 جنيه/);
  assert.equal((await ask('ابدأ من جديد',ctx)).intent,'reset');
  assert.equal(coach.describe('عايز ادفع',{text:'',setHandoff:true}).stage,'support');
  assert.equal(coach.describe('هاخدها',{text:'',intent:'checkout'}).stage,'ready');
  assert.ok(coach.describe('انت نسيت',{text:'x'}).flag);
  assert.equal(await coach.recognize('audio',Buffer.from('OggS'),env,async(url,opts)=>{
    assert.match(url,/audio\/transcriptions$/);
    assert.equal(opts.body.get('file').type,'audio/ogg');
    return {ok:true,json:async()=>({text:'سعر كاب كات'})};
  }),'سعر كاب كات');
  const receipt=await coach.recognize('image',Buffer.from([255,216,255]),env,async()=>({ok:true,json:async()=>({choices:[{message:{content:'RECEIPT'}}]})}));
  assert.equal((await ask(receipt)).setHandoff,true);
  assert.equal(await coach.recognize('audio',Buffer.from('OggS'),env,async()=>({ok:false})), '');
  await assert.rejects(coach.bounded([Buffer.alloc(12)],10),/media_limit/);
  console.log('PASS: conversation isolation, reset, live price, review flags, voice, receipt and size limits');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
