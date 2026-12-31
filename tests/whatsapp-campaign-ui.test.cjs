// Isolated UI test with mocked RPC calls and no live auth.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || (require('node:fs').existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),args:['--no-sandbox']});
try{
const page=await browser.newPage();page.setDefaultTimeout(3500);
const errors=[];page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html',body:'<div id="waRoot"></div>'}));
await page.goto('http://localhost/whatsapp-admin.html#campaigns?product=capcut-pro');
await page.evaluate(()=>{
  window.opsCalls=[];
  window.MasterCloud={ready:true,user:async()=>({}),unwrap:async p=>p,client:{
    auth:{getSession:async()=>({data:{}}),onAuthStateChange:()=>{}},
    rpc:async(key,{op,args})=>{
      window.opsCalls.push({op,args});
      if(op==='audience_preview')return {total_found:4,eligible_count:args.product_id?0:4,excluded_optout:0,excluded_cooldown:0,sample:[]};
      if(op==='create_campaign')return {title:args.title,total_targets:4,status:'draft'};
      return {settings:{},campaigns:[],workers:[],threads:[]}
    }
  }};
});
await page.addScriptTag({path:'catalog.js'});await page.addScriptTag({path:'whatsapp-admin.js'});
const field=k=>page.locator('#waCampaignForm [name="'+k+'"]');
await field('title').waitFor();assert.equal(await field('product_id').inputValue(),'capcut-pro');
await field('title').fill('عرض تجريبي');await field('variant_1').fill('عرض {product} {link}');await field('variant_2').fill('');await field('variant_3').fill('');
await field('audience_product').fill('غير موجود');const submit=page.locator('#waCampaignForm [type=submit]');
await submit.click();await page.locator('#waAudiencePreview [role=alert]').waitFor();assert.equal(await page.evaluate(()=>opsCalls.some(c=>c.op==='create_campaign')),false);
await field('audience_product').fill('');await page.click('#waPreviewAudienceBtn');await page.locator('#waAudiencePreview b').first().waitFor();
assert.equal(await field('title').inputValue(),'عرض تجريبي');assert.equal(await field('variant_1').inputValue(),'عرض {product} {link}');
await submit.click();await page.waitForFunction(()=>opsCalls.some(c=>c.op==='create_campaign'));
const out=await page.evaluate(()=>opsCalls.filter(c=>c.op==='create_campaign').map(c=>c.args));assert.equal(out.length,1);assert.equal(out[0].start_now,false);assert.equal(out[0].product_id,'');assert.equal(out[0].segment,'previous_buyers');assert.match(out[0].offer_url,/capcut-pro/);assert.deepEqual(out[0].message_variants,['عرض CapCut Pro {link}']);
await field('segment').selectOption('custom_list');await field('custom_list').fill('201000000000، عميل');await page.click('#waPreviewAudienceBtn');
assert.equal((await page.evaluate(()=>opsCalls.filter(c=>c.op==='audience_preview').at(-1).args.custom_list))[0].name,'عميل');
assert.deepEqual(errors,[]);console.log('PASS: isolated Chromium campaign form, empty audience, preview retains offer + edits, draft, Arabic custom CSV');
} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
