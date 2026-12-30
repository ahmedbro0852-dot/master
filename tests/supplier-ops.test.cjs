'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx={module:{},require,process:{env:{TOOLORAX_BRIDGE_SECRET:'test-key'}},Buffer,AbortSignal};
vm.runInNewContext(fs.readFileSync('api/toolorax-fulfill.js','utf8')+';module.exports={stockRows,fulfill,readDelivery}',ctx);
const {stockRows,fulfill,readDelivery}=ctx.module.exports;
const example={delivery_type:'Text',name:'Example',id:1,unit_price:'1.50',stock_count:4,in_stock:true,min_qty:1,max_qty:5};
const rows=stockRows([example,{...example,id:46},{...example,id:2,delivery_type:'Manual'}]);
assert.equal(rows.length,1);assert.equal(rows[0].units,4);assert.equal(rows[0].cost,1500);
assert.equal(stockRows([{...example,in_stock:false}])[0].units,0);
(async()=>{
 const id='test',snapshot={rows,balance:2000};let buys=0,blob;
 const rpc=async(op,args)=>{
  if(op==='claim')return {status:'purchase',sku:1,title:'Example',quantity:1,ceiling:1500};
  if(op==='finish'){blob=args.blob;return {status:'delivered'};}
  return {status:'review'};
 };
 const buy=async()=>{buys++;return {ok:true,json:async()=>({ok:true,order_code:'mock',delivered_keys:['demo']})};};
 for(const state of ['manual','review'])await fulfill(id,async()=>({status:state}),snapshot,buy);
 for(const bad of [{balance:0},{rows:[]},{rows:[{...rows[0],cost:1501}]},{rows:[{...rows[0],title:'changed'}]}])assert.equal((await fulfill(id,rpc,{...snapshot,...bad},buy)).status,'review');
 assert.equal(buys,0);assert.equal((await fulfill(id,rpc,snapshot,buy)).status,'delivered');
 assert.equal(readDelivery(id,blob)[0],'demo');assert.equal(buys,1);
 assert.equal((await fulfill(id,rpc,snapshot,async()=>{buys++;throw Error('timeout');})).status,'review');
 assert.equal(buys,2);
 console.log('PASS: supplier inventory, payment gate, price cap, sealed delivery and no automatic repurchase');
})().catch(e=>{console.error(e);process.exitCode=1;});
