// Isolated UI test with mocked RPC calls and no live auth.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || (require('node:fs').existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),args:['--no-sandbox']});
try{
const page=await browser.newPage();page.setDefaultTimeout(3500);
const errors=[];page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html',body:'<div id="waRoot"></div>'}));
await page.goto('http://localhost/whatsapp-admin.html#simulator');
await page.evaluate(()=>{
  window.opsCalls=[];
  window.MasterCloud={ready:true,user:async()=>({}),unwrap:async p=>p,client:{
    auth:{getSession:async()=>({data:{}}),onAuthStateChange:()=>{}},
    rpc:async(key,{op,args,action})=>{
      if(key==='ms_wa_playbook')return [{tactic:'purpose',manual:3,paid:1,decision:action==='list'?'pending':action}];
      window.opsCalls.push({op,args});
      return {settings:{},campaigns:[],workers:[],threads:[]}
    }
  }};
});
await page.addScriptTag({path:'catalog.js'});await page.addScriptTag({path:'whatsapp-admin.js'});
await page.locator('#waSimForm').waitFor();
assert.ok(!await page.evaluate(()=>opsCalls.some(c=>c.op==='simulate')));
await page.click('[data-wa-tab="connection"]');
await page.click('#waLearn');
for(const [action,expected] of [['approved','معتمد'],['pending','للمراجعة'],['dismissed','مستبعد'],['pending','للمراجعة']]){
  await page.click('[data-decision="'+action+'"]');
  assert.match(await page.innerText('#waLearnRows'),new RegExp(expected));
}
assert.deepEqual(errors,[]);console.log('PASS: review, approve, disable, dismiss and restore with mock admin');
} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
