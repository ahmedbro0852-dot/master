const SUPABASE_URL = 'https://gmysuhoebcapigdidnnv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zHcukZ2xWD8RqrYu3i-Wzw_Kd4c8x-h';

async function supabaseRpc(name, args, token) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || 'SUPABASE_RPC_FAILED');
  return data;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['POST', 'GET'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: 'AUTH_REQUIRED' });
  const token = match[1];

  try {
    const identity = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(8000)
    });
    if (!identity.ok) return res.status(401).json({ error: 'AUTH_REQUIRED' });
    const user = await identity.json();
    if (!user || !user.id) return res.status(401).json({ error: 'AUTH_REQUIRED' });

    if(req.method==='POST'&&req.body?.mode==='personal')return await personalSupplier(req,res,token);
    if (req.method === 'GET') {
      const orderId = String(req.query?.order_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return res.status(400).json({ error: 'INVALID_ORDER' });
      const result = await supabaseRpc('master_store_get_toolorax_delivery', { p_order_id: orderId }, token);
      return res.status(200).json(result);
    }

    const orderId = String(req.body?.order_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return res.status(400).json({ error: 'INVALID_ORDER' });
    const bridgeSecret = process.env.TOOLORAX_BRIDGE_SECRET;
    if (!bridgeSecret) return res.status(503).json({ error: 'FULFILLMENT_NOT_CONFIGURED' });

    const claim = await supabaseRpc('master_store_claim_toolorax', {
      p_order_id: orderId, p_secret: bridgeSecret
    }, token);
    if (claim.status === 'delivered') return res.status(200).json(claim);
    if (claim.status !== 'purchase') return res.status(202).json(claim);

    const apiKey = process.env.TOOLORAX_API_KEY;
    if (!apiKey) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId, p_reason: 'supplier_key_missing', p_secret: bridgeSecret
      }, token);
      return res.status(503).json({ status: 'review', error: 'SUPPLIER_NOT_CONFIGURED' });
    }

    let supplierResponse;
    try {
      supplierResponse = await fetch('https://toolorax.shop/shop-api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shop-API-Key': apiKey },
        body: JSON.stringify({ product_id: claim.supplier_product_id, quantity: claim.quantity }),
        signal: AbortSignal.timeout(18000)
      });
    } catch (_) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId, p_reason: 'supplier_result_unknown_timeout', p_secret: bridgeSecret
      }, token);
      return res.status(202).json({ status: 'review', message: 'Supplier result is being checked; no retry was made to avoid duplicate charging.' });
    }

    const supplierData = await supplierResponse.json().catch(() => ({}));
    if (!supplierResponse.ok || supplierData.ok !== true ||
        typeof supplierData.order_code !== 'string' ||
        !Array.isArray(supplierData.delivered_keys) ||
        supplierData.delivered_keys.length < Number(claim.quantity) ||
        supplierData.delivered_keys.some(value => typeof value !== 'string' || !value.trim())) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId,
        p_reason: 'supplier_rejected_or_incomplete_' + String(supplierResponse.status),
        p_secret: bridgeSecret
      }, token);
      return res.status(202).json({ status: 'review', message: 'Supplier did not return a complete delivery. Manual review required.' });
    }

    const saved = await supabaseRpc('master_store_complete_toolorax', {
      p_order_id: orderId,
      p_supplier_order_code: supplierData.order_code,
      p_delivery_payload: supplierData.delivered_keys,
      p_secret: bridgeSecret
    }, token);
    if (saved.status !== 'delivered') {
      return res.status(202).json({ status: 'review', message: 'Supplier fulfilled the order; saving delivery needs review.' });
    }
    return res.status(200).json({
      status: 'delivered', order_id: orderId,
      supplier_order_code: supplierData.order_code,
      delivery_payload: supplierData.delivered_keys
    });
  } catch (_) {
    return res.status(503).json({ error: 'FULFILLMENT_UNAVAILABLE' });
  }
};

const crypto = require('node:crypto');
const personalId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function deliveryKey(id) {
 return crypto.hkdfSync('sha256',process.env.TOOLORAX_BRIDGE_SECRET,id,'master-owner-delivery-v1',32);
}
function seal(id,items){
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',deliveryKey(id),iv);
 return Buffer.concat([iv,cipher.update(JSON.stringify(items),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
function readDelivery(id,blob){
 const buf=Buffer.from(blob,'base64'),dec=crypto.createDecipheriv('aes-256-gcm',deliveryKey(id),buf.subarray(0,12));
 dec.setAuthTag(buf.subarray(-16));
 return JSON.parse(Buffer.concat([dec.update(buf.subarray(12,-16)),dec.final()]).toString('utf8'));
}
function mills(v){
 if(typeof v!=='number'&&typeof v!=='string'||!/^\d+(\.\d+)?$/.test(String(v)))return null;
 const n=Number(v)*1000;
 return Number.isSafeInteger(Math.round(n))&&Math.abs(n-Math.round(n))<1e-6?Math.round(n):null;
}
async function personalSupplier(req,res,token){
 const {action,id,product,cost,title}=req.body||{};
 const rpc=(op,args={})=>supabaseRpc('ms_personal_supplier',{op,args},token);
 const send=(state,extra={})=>res.status(200).json({state,...extra});
 const account=await rpc('list');
 if(account?.state!=='owner')return res.status(403).json({error:'OWNER_ONLY'});
 if(action==='history')return send('owner',{orders:account.orders});
 if(action==='read'&&personalId.test(id)){
  const v=await rpc('read',{id});
  if(v.state!=='delivered'||!v.sealed)return send('review');
  return send('delivered',{items:readDelivery(id,v.sealed)});
 }
 if(!['catalog','buy'].includes(action))return send('invalid');
 const key=process.env.TOOLORAX_API_KEY?.trim();
 if(!process.env.TOOLORAX_BRIDGE_SECRET||process.env.VERCEL_ENV!=='production')return send('offline');
 const url='https://toolorax.shop/shop-api/v1';
 const headers={'X-Shop-API-Key':key,Accept:'application/json','Content-Type':'application/json'};
 async function get(path){
  if(!key)throw Error();
  const j=await readSupplier('Toolorax',url,path,headers);if(j.ok!==true)throw Error('unavailable');return j;
 }
 const csxTask=action==='catalog'||req.body.supplier==='csx'?compareCSX():Promise.resolve({state:'skipped'});
 let products,balance,referenceRows=null;
 try{
  const [me,cat]=await Promise.all([get('/me').catch(()=>({balance:null})),get('/products')]);
  balance=funds(me.balance);
  if(!Array.isArray(cat.products)||!cat.products.length)throw Error();
  products=cat.products.filter(p=>Number(p.id)!==46&&!/cap\s*cut|كاب\s*كات/i.test(p.name||'')&&p.delivery_type==='Text'&&Number.isSafeInteger(Number(p.id))&&Number(p.id)>0&&typeof p.name==='string'&&p.name.trim()).map(p=>{
    const cost=mills(p.unit_price),stock=Number(p.stock_count);
    const available=p.in_stock===true&&Number.isSafeInteger(stock)&&stock>=1&&Number(p.min_qty)<=1&&(Number(p.max_qty)===0||Number(p.max_qty)>=1);
    return {product:Number(p.id),title:p.name.trim().slice(0,250),cost,stock:available?stock:0,canBuy:available&&cost>0&&cost<=balance};
  });
 }catch{
  products=[];balance=null;
  if(action==='buy'&&req.body.supplier!=='csx')return send('offline');
  referenceRows=await recentPrices(token).catch(()=>[]);
 }
 const csx=await csxTask;
 const cheaper=cheaperPlans(referenceRows||products,csx);
 if(action==='catalog'){
  const unverified=referenceRows&&csx.state==='ready'?csx.offers.filter(x=>!x.plan.creditPlan&&!referenceRows.some(r=>r.product===x.plan.source&&r.title===x.plan.oldName&&r.cost>0)).map(({plan,cost,stock})=>({product:1000000000+Number(plan.id),service:plan.id,source:plan.source,title:'CSxStore · '+plan.name+' · '+plan.terms,cost,stock,canBuy:false,unverified:true})):[];
  return send('catalog',{products:[...cheaper,...unverified,...products],balance,referenceMode:referenceRows?(referenceRows.length?'recent':'unavailable'):'direct',csx:{state:csx.state,balance:csx.balance}});
 }
 if(!personalId.test(id)||typeof id!=='string'||req.body.confirm!==true||!Number.isSafeInteger(product)||!Number.isSafeInteger(cost))return send('invalid');
 const item=(req.body.supplier==='csx'?cheaper:products).find(p=>p.product===product);
 if(!item?.canBuy||item.cost!==cost||item.title!==title)return send('changed');
 const hold=await rpc('reserve',{id,product:item.source||product,cost,title});
 if(hold.state!=='reserved')return send('duplicate');
 let purchase;
 try{
  if(item.service){purchase=await buyCSX(item,id)}else{
  const r=await fetch(url+'/orders',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(11000),body:JSON.stringify({product_id:product,quantity:1})});
  purchase=await r.json();
  if(!r.ok)throw Error("unknown");}
  if(purchase.ok!==true||typeof purchase.order_code!=='string'||!purchase.order_code.trim()||!Array.isArray(purchase.delivered_keys)||!purchase.delivered_keys.length||!purchase.delivered_keys.every(x=>typeof x==='string'&&x.trim()))throw Error('unknown');
  const saved=await rpc('save',{id,reference:purchase.order_code,sealed:seal(id,purchase.delivered_keys)});
  if(saved.state==='delivered')return send('delivered',{reference:purchase.order_code,items:purchase.delivered_keys});
 }catch{}
 await rpc('review',{id}).catch(()=>{});
 return send('review');
}

// Only compare explicitly matched durations. Distinct IDs isolate purchase history.
const csxURL='https://api.cssx.store/api/v1';
const matchedPlans=[
 {creditPlan:true,id:'3',name:'Capcut Pro 30D 1600 Credits',terms:'شهر · 1600 كريدت'},
 {source:28,oldName:'Amazon Prime Video 6 Month',id:'29',name:'Amazon Prime 6 Month',terms:'حساب جاهز · ضمان شهر'},
 {source:23,oldName:'Apple Music 5 Month (1 Month Warranty)',id:'187',name:'Apple Music 5M',terms:'رابط تفعيل خلال 24 ساعة · ضمان شهر بعد التفعيل'}
];
function csxHeaders(){
 return {'X-API-Key':process.env.CSX_API_KEY.trim(),Accept:'application/json','Content-Type':'application/json'};
}
async function compareCSX(){
 if(!process.env.CSX_API_KEY?.trim())return {state:'unconfigured'};
 const read=path=>readSupplier('CSX',csxURL,path,csxHeaders());
 try{
  const [wallet,cat]=await Promise.all([read('/me'),read('/products')]);
  const balance=funds(wallet.wallet_balance);
  if(wallet.success!==true||!Array.isArray(cat.services)||balance===null){report('CSX','response',wallet.success!==true?'wallet unavailable':balance===null?'wallet format':'catalog format');throw Error()}
  const offers=[];
  for(const plan of matchedPlans){
   const rows=cat.services.filter(x=>String(x.service_id)===plan.id);
   const x=rows[0];
   if(rows.length!==1||x.name?.trim()!==plan.name||x.type!=='account'||x.requires_activation_email||x.auto_activation||x.manual_activation)continue;
   const cost=mills(x.price),stock=Number(x.stock);
   if(!cost||!Number.isSafeInteger(stock)||stock<0)continue;
   offers.push({plan,cost,stock});
  }
  return {state:'ready',balance,offers};
 }catch{return {state:'offline'}}
}
function cheaperPlans(products,csx){
 if(csx.state!=='ready')return [];
 const result=[];
 for(const {plan,cost,stock} of csx.offers){
  if(plan.creditPlan){
   if(stock>0&&!products.some(p=>p.product===1000000003))result.push({product:1000000003,service:plan.id,creditPlan:true,title:'CSxStore · '+plan.name+' · '+plan.terms,cost,stock,canBuy:csx.balance>=cost});
   continue;
  }
  const other=products.find(x=>x.product===plan.source&&x.title===plan.oldName);
  if(!other?.cost||cost>=other.cost||!stock)continue;
  const product=1000000000+Number(plan.id);
  if(products.some(p=>p.product===product))continue;
  result.push({product,service:plan.id,source:plan.source,title:'CSxStore · '+plan.name+' · '+plan.terms,cost,stock,canBuy:csx.balance>=cost,oldCost:other.cost});
 }
 return result;
}
async function buyCSX(item,id){
 const r=await fetch(csxURL+'/order',{method:'POST',headers:{...csxHeaders(),'Idempotency-Key':'master-personal-'+id},redirect:'error',signal:AbortSignal.timeout(11000),body:JSON.stringify({service_id:item.service,quantity:1})});
 const j=await r.json();
 if(!r.ok||j.success!==true||typeof j.order_id!=='string'||!j.order_id.trim()||String(j.service_id)!==item.service||Number(j.quantity)!==1||mills(j.total_cost)!==item.cost||!Array.isArray(j.products)||j.products.length!==1)throw Error('review');
 return {ok:true,order_code:'CSX-'+j.order_id,delivered_keys:j.products};
}

// Diagnostics never include credentials, balances or response bodies.
function report(provider,path,status){
 if(require.main===module) console.log('Supplier check',provider,path,status);
}
function funds(n){
 if(!['number','string'].includes(typeof n)||!/^\d+(\.\d+)?$/.test(String(n)))return null;
 const [whole,fraction='']=String(n).split('.');
 const value=Number(whole)*1000+Number(fraction.padEnd(3,'0').slice(0,3));
 return Number.isSafeInteger(value)?value:null;
}
async function readSupplier(provider,base,path,headers){
 for(let attempt=0;attempt<2;attempt++){
  let status='network';
  try{
   const r=await fetch(base+path,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500)});
   status='HTTP '+r.status;
   if(r.ok){
    status='invalid JSON';
    const json=await r.json();
    report(provider,path,'OK');
    return json;
   }
   if(r.status<500&&r.status!==408){report(provider,path,status);break}
  }catch(e){if(e.name==='TimeoutError')status='timeout'}
  report(provider,path,status);
  if(!attempt)await new Promise(resolve=>setTimeout(resolve,350));
 }
 throw Error('supplier unavailable');
}
if(require.main===module&&process.env.VERCEL_ENV==='production'){
 const tool=async()=>{
  const key=process.env.TOOLORAX_API_KEY?.trim();
  if(!key)return report('Toolorax','config','absent');
  const read=path=>readSupplier('Toolorax','https://toolorax.shop/shop-api/v1',path,{'X-Shop-API-Key':key,Accept:'application/json'});
  const [me,cat]=await Promise.all([read('/me'),read('/products')]);
  report('Toolorax','catalog',me.ok===true&&funds(me.balance)!==null&&cat.ok===true&&Array.isArray(cat.products)&&cat.products.length?'ready':'format');
 };
 Promise.allSettled([tool(),compareCSX().then(x=>{
  report('CSX','catalog',x.state);
  if(x.state==='ready')report('CSX','1600',x.offers.some(y=>y.plan.creditPlan&&y.stock>0)?'available':'not confirmed');
 })]).catch(()=>{});
}

async function recentPrices(token){
 const r=await fetch('https://siiqrxtnxqcdnqrexczr.supabase.co/functions/v1/owner-pair-prices',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error();
 const rows=await r.json();
 return rows.filter(x=>Date.parse(x.synced_at)>Date.now()-300000&&Date.parse(x.synced_at)<=Date.now()+5000).map(x=>({product:Number(x.id),title:x.name.trim(),cost:mills(x.unit_price)}));
}
