'use strict';
const assert = require('node:assert/strict');
const ai = require('../lib/whatsapp-ai.cjs');
const worker = require('../whatsapp-worker/index.js');
const rows = [['chatgpt-go',0,290], ['chatgpt-plus',3,650],['capcut-pro',1,180]]
  .map(([product_id,plan_index,price])=>({product_id,plan_index,price_piasters:price*100,available:true}));
const fetcher = async()=>({ok:true,json:async()=>rows});
(async()=>{
  for(const text of ['اعمل حملة إعلانية لكاب كات','اعمل حمله اعلانيه لكاب كات','حملة: كاب كات','جهزلي اعلان عن كاب كات','حملة CapCut Pro']){
    const cmd = worker.parseOwnerCommand(text);
    assert.equal(cmd?.kind,'campaign_draft');
    const draft = await ai.ownerCampaignDraft(cmd.payload, fetcher);
    assert.match(draft,/180 جنيه/);
    assert.match(draft,/whatsapp-admin\.html#campaigns\?product=capcut-pro/);
    assert.doesNotMatch(draft,/chatgpt|650|290/i);
  }
  const info = await ai.ownerCampaignDraft('',fetcher);
  assert.match(info,/whatsapp-admin\.html#campaigns/);
  assert.doesNotMatch(info,/جنيه/);
  assert.equal(worker.parseOwnerCommand('مش عايز حملات اعلانية'),null);
  assert.equal(worker.parseOwnerCommand('علم: حملة كاب كات').kind,'teach_add');
  const offline = await ai.ownerCampaignDraft('كاب كات',async()=>{throw Error('offline')});
  assert.doesNotMatch(offline,/جنيه/);
  const plus = await ai.generateCampaignVariants({productId:'chatgpt-plus',fetcher,env:{}});
  assert.match(plus.offerUrl,/chatgpt-plus.html\?plan=3/);
  assert.ok(plus.variants.every(v=>v.includes('650 جنيه') && !v.includes('290')));
  const bad = await ai.generateCampaignVariants({
    productId:'chatgpt-plus',settings:{ai_provider:'gemini'},env:{GEMINI_API_KEY:'mock'},
    fetcher:async url=>url.includes('generativelanguage')?{ok:true,json:async()=>({
      candidates:[{content:{parts:[{text:JSON.stringify(Array(3).fill('عرض 290 جنيه '+plus.offerUrl))}]}}]
    })}:fetcher(url)
  });
  assert.equal(bad.mode,'template');
  assert.deepEqual(bad.variants,plus.variants);
  console.log('PASS: owner-only campaign draft parsing, selected offer, unavailable data and invalid AI price fallback.');
})().catch(err=>{console.error(err);process.exitCode=1;});
