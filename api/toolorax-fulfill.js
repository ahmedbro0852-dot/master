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

    const apiKey = process.env.MS_PRIMARY_LINK;
    if (!apiKey) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId, p_reason: 'supplier_key_missing', p_secret: bridgeSecret
      }, token);
      return res.status(503).json({ status: 'review', error: 'SUPPLIER_NOT_CONFIGURED' });
    }

    let supplierResponse;
    try {
      supplierResponse = await primary('order',{product_id:Number(claim.supplier_product_id),quantity:Number(claim.quantity)});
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
 catalog().then(()=>console.log('Supplier check Primary ready')).catch(e=>{console.log('Supplier check Primary',/^HTTP \d+$|^format$/.test(e.message)?e.message:'offline')});
}
