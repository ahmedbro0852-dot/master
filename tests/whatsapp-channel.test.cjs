'use strict';
const assert=require('node:assert/strict');
const {offersChannel}=require('../lib/whatsapp-channel.cjs');
const {parseOwnerCommand}=require('../whatsapp-worker/index.js');
const ai=require('../lib/whatsapp-ai.cjs');
const url=require('../social-links.js').whatsappChannel;
const invite=url.split('/').at(-1);
const rows=[{product_id:'capcut-pro',plan_index:1,price_piasters:18000,available:true},
  {product_id:'capcut-pro',plan_index:2,price_piasters:30000,available:true}];
const fetcher=async endpoint=>({ok:true,json:async()=>endpoint.includes('master_store_plans')?rows:[]});
(async()=>{
  let time=0,role='OWNER',id='9999@newsletter',code=invite;
  const sent=[];
  const socket={
    newsletterMetadata:async(type,key)=>{
      assert.equal(type,'invite');
      assert.equal(key,invite);
      return {id,thread_metadata:{invite:code},viewer_metadata:{role}};
    },
    sendMessage:async(to,msg)=>{sent.push({to,msg});return {key:{server_id:'123'}};}
  };
  const channel=offersChannel({makePost:r=>ai.channelOffer(r,fetcher),now:()=>time});
  channel.reset(socket);
  const run=(s,actor='self')=>channel.handle(socket,actor,parseOwnerCommand(s));
  const confirm=draft=>draft.match(/تأكيد نشر \d{6}/)[0];
  assert.match(await run('حالة القناة'),/متصلة/);
  assert.deepEqual(channel.status(),{linked:true,canPublish:true});
  let draft=await run('عرض القناة كاب كات');
  assert.match(draft,/180 جنيه/);
  assert.doesNotMatch(draft,/\{name\}|\{product\}/);
  await run(confirm(draft),'other');
  await run('إلغاء النشر');
  await run(confirm(draft));
  draft=await run('انشر كاب كات على القناة');
  time+=600001;
  await run(confirm(draft));
  draft=await run('عرض القناة كاب كات');
  rows[0].price_piasters=19000;
  await run(confirm(draft));
  draft=await run('عرض القناة كاب كات');
  role='SUBSCRIBER';
  assert.match(await run(confirm(draft)),/مشرف/);
  assert.equal(channel.status().canPublish,false);
  role='ADMIN';
  code='wrong-invite';
  await run('حالة القناة');
  assert.equal(channel.status().linked,false);
  code=invite;
  id='9999@s.whatsapp.net';
  await run('حالة القناة');
  assert.equal(channel.status().linked,false);
  id='9999@newsletter';
  assert.equal(sent.length,0);
  draft=await run('عرض القناة كاب كات 1600 كريدت');
  assert.match(draft,/300 جنيه/);
  await Promise.all([run(confirm(draft)),run(confirm(draft))]);
  assert.equal(sent.length,1);
  assert.equal(sent[0].to,id);
  assert.match(sent[0].msg.text,/300 جنيه/);
  assert.doesNotMatch(sent[0].msg.text,/تأكيد نشر|معاينة/);
  channel.reset(null);
  assert.equal(channel.status().linked,false);
  for (const text of ['قناة العروض','لينك قناة العروض','ممكن رابط قناة الواتساب؟','اتابع العروض فين؟']) {
    const reply=await ai.generateWhatsAppReply({text,fetcher,env:{}});
    assert.equal(reply.intent,'offers_channel');
    assert.ok(reply.text.includes(url));
  }
  const stop=await ai.generateWhatsAppReply({text:'مش عايز عروض',fetcher,env:{}});
  assert.equal(stop.setOptOut,true);
  console.log('PASS: official invite, role, preview, expiry, actor, price change, one-time publish on fake socket, customer link and opt-out');
})().catch(err=>{console.error(err);process.exitCode=1;});
