'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {due,remaining,renew,calendar}=require('../assets/subscriptions.js');
const now='2026-12-30';
assert.equal(remaining('2027-01-02',now),3);
assert.equal(remaining('2028-03-01','2028-02-28'),2);
assert.equal(remaining('2026-02-30',now),null);
for(const [date,expected] of [['2026-12-29',false],[now,true],['2027-01-02',true],['2027-01-03',false],[null,false]]){
 assert.equal(due({lifecycle:'active',ends_on:date},now),expected);
 assert.equal(due({lifecycle:'active',warranty_ends_on:date},now),expected);
 assert.equal(due({lifecycle:'cancelled',ends_on:date},now),false);
}
assert.equal(renew({product_id:'chatgpt-go',plan_index:0}),'products/chatgpt-go.html?plan=0');
assert.equal(renew({product_id:'../../admin'}),'index.html#products');
assert.match(calendar('2026-12-31','test'),/DTEND;VALUE=DATE:20270101/);
assert.match(calendar('2026-12-31','test'),/TRIGGER:-P3D/);
(async()=>{
 const calls=[],select={value:'4'},button={},msg={},form={querySelector:k=>({button,select,span:msg}[k])};
 const panel={isConnected:true,querySelectorAll:()=>[{querySelector:k=>k==='form'?form:null}]};
 const window={MasterStore:{escapeHtml:s=>s.replaceAll('<','&lt;')},MasterCloud:{unwrap:async p=>p,client:{rpc:(key,args)=>{
 calls.push([key,args]);return key==='ms_my_subscription_dates'?[{order_id:'a',stars:3,lifecycle:'active',ends_on:'2030-01-01',warranty_ends_on:'2029-01-01'}]:true;
 }}}};
 const document={documentElement:{lang:'ar'},createElement:()=>panel,getElementById:()=>null};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../assets/subscriptions.js','utf8'),{window,document,location:{hash:''},Intl,Date});
 const root={querySelector:()=>({after(){}})};
 await window.MasterSubscriptions.mount(root,[{status:'pending'}]);assert.equal(calls.length,0);
 await window.MasterSubscriptions.mount(root,[{id:'a',product:'<test>',plan:'Premium',status:'completed',product_id:'demo',plan_index:2},{status:'pending',product:'private'}]);
 assert(!panel.innerHTML.includes('private'));assert(panel.innerHTML.includes('&lt;test>'));assert(panel.innerHTML.includes('value="3" selected'));assert(panel.innerHTML.includes('demo.html?plan=2'));assert(panel.innerHTML.includes('الضمان'));
 await form.onsubmit({preventDefault(){}});
 assert.equal(calls[1][0],'ms_buyer_score');assert.equal(calls[1][1].oid,'a');assert.equal(calls[1][1].score,4);assert.equal(button.disabled,false);
 console.log('PASS: account-only order dates, boundaries, renewal link, calendar and simulated review');
})().catch(e=>{console.error(e);process.exitCode=1});
