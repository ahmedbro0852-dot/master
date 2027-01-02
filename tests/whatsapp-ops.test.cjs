const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {verify}=require('../lib/whatsapp-settlement.cjs');
const key=crypto.randomBytes(32).toString('hex');
const data={timestamp:1000,reference:'WA-123456789',receipt:'TX-3456',amount:12300,currency:'EGP',status:'settled'};
data.signature=crypto.createHmac('sha256',key).update(Object.values(data).join('\n')).digest('hex');
assert.equal(verify(data,key,1000000).amount,12300);
for(const edit of [{amount:1},{currency:'USD'},{status:'pending'},{signature:''},{reference:'WA-000000000'}])assert.equal(verify({...data,...edit},key,1000000),null);
assert.equal(verify(data,key,1400000),null);
const {processJob,restartReason}=require('../whatsapp-worker/operations.cjs');
assert.equal(restartReason('connected',0,400000,false),'heartbeat_stalled');
assert.equal(restartReason('reconnecting',301000,0,false),'reconnect_stalled');
for(const s of ['banned_warning','qr_pending','disconnected'])assert.equal(restartReason(s,999999,999999,false),'');
assert.equal(restartReason('connected',0,999999,true),'');
(async()=>{
 const job={type:'renew',sub:'test',phone:'201000000000',product:'Test',until_date:'2027-01-03'};
 let ready=false,sent=[],out=[];
 const deps={rpc:async(op,args)=>{if(op==='ops_claim')return job;if(op==='ops_ready')return {ready};if(op==='ops_finish')out.push(args);},busy:()=>false,normalize:x=>x,send:async(p,t)=>sent.push(t)};
 await processJob(deps);assert.equal(sent.length,0);assert.equal(out.at(-1).ok,false);
 ready=true;await processJob({...deps,busy:()=>true});assert.equal(sent.length,0);
 await processJob(deps);assert.match(sent[0],/2027-01-03/);assert.equal(out.at(-1).ok,true);
 Object.assign(job,{type:'daily',day:'2026-12-31',paid:30000,cost:16000,net:14000,losses:{السعر:2}});
 await processJob(deps);assert.match(sent[1],/140.00/);assert.doesNotMatch(sent[1],/201000000000/);
 await assert.rejects(processJob({...deps,send:async()=>{throw Error('offline')}}));assert.equal(out.at(-1).ok,false);
 let remReady=false,remSent=[],remOut=[],remBusy=false;
 const remJob={type:'payment_reminder',phone:'201505457807',day:'2026-12-31',body:'تذكير يومي بخصوص المبلغ المستحق سداده'};
 const remDeps={rpc:async(op,args)=>{if(op==='ops_claim')return remJob;if(op==='ops_ready'){assert.equal(args.type,'payment_reminder');assert.equal(args.phone,'201505457807');return {ready:remReady};}if(op==='ops_finish')remOut.push(args);},busy:()=>remBusy,normalize:x=>x,send:async(p,t)=>{remSent.push({p,t});return 'wamid-rem-1';}};
 remBusy=true;await processJob(remDeps);assert.equal(remSent.length,0);assert.equal(remOut.at(-1).ok,false);assert.equal(remOut.at(-1).skipped,true);
 remBusy=false;remReady=false;await processJob(remDeps);assert.equal(remSent.length,0);assert.equal(remOut.at(-1).skipped,true);
 remReady=true;await processJob(remDeps);assert.equal(remSent.length,1);assert.equal(remSent[0].p,'201505457807');assert.match(remSent[0].t,/تذكير يومي/);assert.equal(remOut.at(-1).ok,true);assert.equal(remOut.at(-1).ext,'wamid-rem-1');
 await assert.rejects(processJob({...remDeps,send:async()=>{throw Error('rem_offline')}}));assert.equal(remOut.at(-1).ok,false);assert.notEqual(remOut.at(-1).skipped,true);
 console.log('PASS signed settlement, guarded reminders, payment_reminder, owner report and watchdog');
})().catch(e=>{console.error(e);process.exitCode=1});
const ai=require('../lib/whatsapp-ai.cjs');
const rows=[{product_id:'elevenlabs',plan_index:1,price_piasters:125000,available:true},{product_id:'capcut-pro',plan_index:2,price_piasters:30000,available:true}];
const fetcher=async url=>({ok:true,json:async()=>url.includes('master_store_plans')?rows:[]});
const list=[{role:'assistant',content:'/products/elevenlabs.html?plan=1\n/products/capcut-pro.html?plan=2'}];
const ask=(text,history=list)=>ai.generateWhatsAppReply({text,history,settings:{ai_provider:'catalog_only'},fetcher,env:{}});
(async()=>{
 const conditional=await ask('لو حولت دلوقتي يبقى اتفعل؟');
 assert.match(conditional.text,/مش تأكيد/);assert.equal(conditional.setHandoff,false);
 const chosen=await ask('معايا ٣٢٠ جنيه انهي تنفع؟');
 assert.equal(chosen.leadProductId,'capcut-pro');assert.doesNotMatch(chosen.text,/1250/);
 const compare=await ask('انهي ارخص وفرق كام؟');assert.match(compare.text,/950 جنيه/);
 const both=await ask('السعر والضمان؟');assert.match(both.text,/1250/);assert.match(both.text,/300/);assert.match(both.text,/الضمان/);
 const angry=[{role:'user',content:'ردك غلط'},{role:'assistant',content:'ممكن توضح؟'}];
 assert.equal((await ask('مش فاهمني',angry)).setHandoff,true);
 angry.push({role:'user',content:'ابدأ من جديد'});
 assert.equal((await ask('مش فاهمني',angry)).setHandoff,false);
 assert.equal((await ask('وقف')).setOptOut,true);
 console.log('PASS: budget, comparison, compound questions, complaint reset and opt-out');
})().catch(e=>{console.error(e);process.exitCode=1});
(async()=>{
 const cc=[{product_id:'capcut-pro',plan_index:1,price_piasters:18000,available:true},rows[1]];
 const history=[{role:'assistant',content:'https://master-pi-six.vercel.app/products/capcut-pro.html?plan=1'}];
 const reply=await ai.generateWhatsAppReply({text:'كام جهاز والضمان والكريدت؟',history,settings:{ai_provider:'catalog_only'},env:{},fetcher:async u=>({ok:true,json:async()=>u.includes('master_store_plans')?cc:[]})});
 assert.match(reply.text,/عدد الأجهزة: 2/);assert.match(reply.text,/ضمان كامل/);assert.match(reply.text,/حوالي 500/);
 const {capcutCheckoutLinks}=require('../whatsapp-worker/index.js');
 const link=await capcutCheckoutLinks(reply.text,async()=>({ok:true,text:async()=>'<html>old</html>'}));
 assert.match(link,/github\.io\/master\/products\/capcut-pro\.html\?plan=1/);
 console.log('PASS CapCut device limit, warranty and checkout during rollout');
})().catch(e=>{console.error(e);process.exitCode=1});

const {recentCustomerInbound}=require('../whatsapp-worker/index.js');
const now=Date.parse('2027-01-08T00:00:00Z');
assert.equal(recentCustomerInbound('2027-01-01T02:00:00.001+02:00',now),true);
for(const at of ['2027-01-01T02:00:00+02:00','2026-12-31T23:59:59Z','2027-01-09T00:00:00Z',null,undefined,'invalid']){
  assert.equal(recentCustomerInbound(at,now),false);
}
