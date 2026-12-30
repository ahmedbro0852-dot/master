const SUPABASE_URL = 'https://gmysuhoebcapigdidnnv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zHcukZ2xWD8RqrYu3i-Wzw_Kd4c8x-h';

async function supabaseRpc(name, args, token) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, ...(token?{Authorization:'Bearer '+token}:{}), 'Content-Type': 'application/json' },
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
  if(req.method==='POST'&&req.body?.mode==='worker'){
    try{return await runQueue(req,res);}catch{return res.status(503).json({error:'WORKER_UNAVAILABLE'});}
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
    const rpc=(op,args={})=>supabaseRpc('ms_store_ops',{op,args,worker:workerKey()||null},token);
    if(req.method==='POST'&&req.body?.mode==='sync'){
      if(!workerKey())return res.status(503).json({status:'offline'});
      await supabaseRpc('ms_store_ops',{op:'panel'},token);
      const {rows}=await stockSnapshot();
      await rpc('sync',{rows});
      return res.status(200).json({status:'synced',count:rows.length});
    }
    const id=String((req.method==='GET'?req.query:req.body)?.order_id||'');
    if(!/^[a-f0-9-]{36}$/i.test(id))return res.status(400).json({error:'INVALID_ORDER'});
    if(!workerKey()||!process.env.TOOLORAX_BRIDGE_SECRET)return res.status(503).json({status:'offline'});
    if(req.method==='GET'){
      const result=await rpc('read',{id});
      if(result.status!=='delivered')return res.status(202).json({status:'review'});
      return res.status(200).json({status:'delivered',delivery_payload:readDelivery(id,result.blob)});
    }
    const result=await fulfill(id,rpc);
    return res.status(result.status==='delivered'?200:202).json(result);
  } catch (_) {
    return res.status(503).json({ error: 'FULFILLMENT_UNAVAILABLE' });
  }
};

const crypto = require('node:crypto');
const personalId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const workerKey=()=>process.env.VERCEL_ENV==='production'&&process.env.MS_STORE_WORKER_V1;
function workerAuth(req){
 const key=workerKey(),stamp=String(req.body?.stamp||''),sig=req.headers['x-store-job'];
 if(!key||!/^\d{10}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>60||!/^\w{64}$/.test(sig||''))return false;
 const expected=crypto.createHmac('sha256',key).update('store-ops:'+stamp).digest('hex');
 return crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(sig));
}
function stockRows(products){
 return products.flatMap(p=>{
  const sku=Number(p.id),title=String(p.name||'').trim(),cost=mills(p.unit_price),count=Number(p.stock_count);
  if(!Number.isSafeInteger(sku)||sku<1||sku===46||!title||/cap\s*cut|كاب\s*كات/i.test(title)||!cost||p.delivery_type!=='Text')return [];
  const available=p.in_stock===true&&Number.isSafeInteger(count)&&count>0&&Number(p.min_qty)<=1&&(Number(p.max_qty)===0||Number(p.max_qty)>=1);
  return [{sku,title,cost,units:available?Math.min(count,2147483647):0}];
 });
}
async function supplierRequest(path,order){
 const key=process.env.TOOLORAX_API_KEY?.trim();
 if(!key)throw Error('not configured');
 return fetch('https://toolorax.shop/shop-api/v1/'+path,{
  method:order?'POST':'GET',redirect:'error',cache:'no-store',
  headers:{'X-Shop-API-Key':key,Accept:'application/json','Content-Type':'application/json'},
  body:order?JSON.stringify(order):undefined,signal:AbortSignal.timeout(order?22000:8500)
 });
}
async function directCatalog(){
 const [account,list]=await Promise.all([supplierRequest('me'),supplierRequest('products')]);
 if(!account.ok||!list.ok)throw Error('HTTP '+account.status+'/'+list.status);
 const me=await account.json(),feed=await list.json();
 const products=feed.products||feed.data?.products||feed.data;
 const balance=me.balance??me.data?.balance;
 if(feed.ok===false||me.ok===false||!Array.isArray(products)||funds(balance)===null)throw Error('format');
 return {products,balance};
}
async function stockSnapshot(){
 let cat,direct=false;
 try{cat=await directCatalog();direct=true;}catch(e){if(require.main===module)console.log('Store direct feed',/^HTTP [0-9]{3}\/[0-9]{3}$|^format$|^not configured$/.test(e.message)?e.message:'offline');cat=await catalog();}
 const rows=stockRows(cat.products);
 if(!rows.length)throw Error('empty');
 return {rows,balance:funds(cat.balance),direct};
}
async function fulfill(id,rpc,snapshot,buy=primary){
 const claim=await rpc('claim',{id});
 if(claim.status!=='purchase')return {status:claim.status||'review'};
 let reason='stock_check';
 try{
  const {rows,balance,direct}=snapshot||await stockSnapshot();
  const item=rows.find(x=>x.sku===claim.sku);
  if(!item||item.title!==claim.title||item.cost>claim.ceiling||item.units<1||claim.quantity!==1||item.cost>balance)throw Error();
  reason='supplier_response';
  const order={product_id:item.sku,quantity:1};
  const response=direct?await supplierRequest('orders',order):await buy('order',order);
  const result=await response.json();
  if(!response.ok||result.ok!==true||typeof result.order_code!=='string'||!result.order_code.trim()||!Array.isArray(result.delivered_keys)||result.delivered_keys.length!==1||typeof result.delivered_keys[0]!=='string'||!result.delivered_keys[0].trim())throw Error();
  reason='save_delivery';
  const saved=await rpc('finish',{id,ref:result.order_code,blob:seal(id,result.delivered_keys)});
  if(saved.status!=='delivered')throw Error();
  return {status:'delivered',delivery_payload:result.delivered_keys};
 }catch{
  await rpc('fail',{id,reason}).catch(()=>{});
  return {status:'review'};
 }
}
async function runQueue(req,res){
 if(!workerAuth(req)||!process.env.TOOLORAX_BRIDGE_SECRET)return res.status(403).json({error:'DENIED'});
 const rpc=(op,args={})=>supabaseRpc('ms_store_ops',{op,args,worker:workerKey()});
 const next=await rpc('next');
 const snapshot=await stockSnapshot();
 await rpc('sync',{rows:snapshot.rows});
 if(next.id)await fulfill(next.id,rpc,snapshot);
 return res.status(200).json({ok:true});
}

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
 if(req.body.supplier&&req.body.supplier!=='toolorax')return send('invalid');
 if(!process.env.TOOLORAX_BRIDGE_SECRET||process.env.VERCEL_ENV!=='production')return send('offline');
 let products,balance;
 try{
  const cat=await catalog();
  balance=funds(cat.balance);
  if(!Array.isArray(cat.products)||!cat.products.length)throw Error();
  products=cat.products.filter(p=>Number(p.id)!==46&&!/cap\s*cut|كاب\s*كات/i.test(p.name||'')&&p.delivery_type==='Text'&&Number.isSafeInteger(Number(p.id))&&Number(p.id)>0&&typeof p.name==='string'&&p.name.trim()).map(p=>{
    const cost=mills(p.unit_price),stock=Number(p.stock_count);
    const available=p.in_stock===true&&Number.isSafeInteger(stock)&&stock>=1&&Number(p.min_qty)<=1&&(Number(p.max_qty)===0||Number(p.max_qty)>=1);
    return {product:Number(p.id),title:p.name.trim().slice(0,250),cost,stock:available?stock:0,canBuy:available&&cost>0&&cost<=balance};
  });
 }catch{
  return send('offline');
 }
 if(action==='catalog')return send('catalog',{products,balance});
 if(!personalId.test(id)||typeof id!=='string'||req.body.confirm!==true||!Number.isSafeInteger(product)||!Number.isSafeInteger(cost))return send('invalid');
 const item=products.find(p=>p.product===product);
 if(!item?.canBuy||item.cost!==cost||item.title!==title)return send('changed');
 const hold=await rpc('reserve',{id,product,cost,title});
 if(hold.state!=='reserved')return send('duplicate');
 let purchase;
 try{
  const r=await primary('order',{product_id:product,quantity:1});
  purchase=await r.json();
  if(!r.ok)throw Error("unknown");
  if(purchase.ok!==true||typeof purchase.order_code!=='string'||!purchase.order_code.trim()||!Array.isArray(purchase.delivered_keys)||!purchase.delivered_keys.length||!purchase.delivered_keys.every(x=>typeof x==='string'&&x.trim()))throw Error('unknown');
  const saved=await rpc('save',{id,reference:purchase.order_code,sealed:seal(id,purchase.delivered_keys)});
  if(saved.state==='delivered')return send('delivered',{reference:purchase.order_code,items:purchase.delivered_keys});
 }catch{}
 await rpc('review',{id}).catch(()=>{});
 return send('review');
}

function funds(n){
 if(!['number','string'].includes(typeof n)||!/^\d+(\.\d+)?$/.test(String(n)))return null;
 const [whole,fraction='']=String(n).split('.');
 const value=Number(whole)*1000+Number(fraction.padEnd(3,'0').slice(0,3));
 return Number.isSafeInteger(value)?value:null;
}
async function primary(action,args={}){
 const payload=JSON.stringify({action,...args,time:Date.now(),nonce:crypto.randomUUID()});
 const signature=crypto.createHmac('sha256',process.env.MS_PRIMARY_LINK).update(payload).digest('hex');
 return fetch('https://master-global-telegram.vercel.app/api/telegram',{method:'POST',headers:{'Content-Type':'application/json','x-ms-primary':signature},body:JSON.stringify({payload}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(action==='order'?24000:14000)});
}
async function catalog(){
 const r=await primary('catalog');
 if(!r.ok)throw Error('HTTP '+r.status);
 const j=await r.json();
 if(j.ok!==true||!Array.isArray(j.products)||!j.products.length||funds(j.balance)===null)throw Error('format');
 return j;
}
if(require.main===module&&process.env.VERCEL_ENV==='production'){
 stockSnapshot().then(async x=>{
  console.log('Store stock feed',x.direct?'direct ready':'bridge ready');
  try{
   if(!workerKey())throw Error();
   await supabaseRpc('ms_store_ops',{op:'sync',args:{rows:x.rows},worker:workerKey()});
   console.log('Store stock sync ready');
  }catch{console.log('Store stock sync unavailable');}
 }).catch(()=>console.log('Store stock feed unavailable'));
}
