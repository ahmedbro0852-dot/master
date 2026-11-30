const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 const source=fs.readFileSync('catalog.js','utf8'),live=fs.readFileSync('catalog-live.js','utf8');
 const ctx={window:{},Date,fetch:async()=>{throw Error('offline')},setTimeout(){},document:{dispatchEvent(){}},CustomEvent:class {}};
 vm.runInNewContext(source,ctx);vm.runInNewContext(live,ctx);await ctx.window.MasterCatalogReady;
 const p=ctx.window.MasterCatalog.getProduct('lovable-pro');
 const visible=p.plans.map((x,i)=>({...x,index:i})).filter(x=>!x.hidden&&x.available!==false);
 assert.deepEqual(Array.from(visible,x=>x.index),[2]);
 assert.equal(p.plans[2].price,3000);
 assert.equal(p.plans[4].duration,'3 شهور');
 for(const i of [0,1,3,4]){assert.equal(p.plans[i].hidden,true);assert.equal(p.plans[i].available,false);}
 assert(!p.plans.some(x=>x.promotionEndsAt),'No stale Lovable promotion');
 const legacy=ctx.window.MasterCatalog.getProduct('lovable-lite');
 assert.equal(legacy.redirectTo.plan,2);
 assert.equal(legacy.plans[0].hidden,true);
 assert.equal(legacy.plans[0].available,false);
 assert.equal(ctx.window.MasterCatalog.startingPrice(p),'3,000 ج');
 console.log('PASS: the yearly Lovable Pro plan is the only active offer and old plan indices are preserved.');
})().catch(e=>{console.error(e);process.exitCode=1});
