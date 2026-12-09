const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const invalid=()=>json({error:'راجع بيانات الطلب وحاول مرة تانية.'},400);
const price=(item,quantity)=>Math.ceil((item.saleUnits ?? item.units*2.5)*quantity/1000);
const isAdmin=(request,env)=>Boolean(env.ORDER_ADMIN_EMAIL&&request.headers.get('oai-authenticated-user-id'))&&request.headers.get('oai-authenticated-user-email')?.toLowerCase()===env.ORDER_ADMIN_EMAIL.toLowerCase();
const publicFields='id,service_id,quantity,price_units,state,created_at,due_at';
const adminPage=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>إدارة الطلبات | MASTER STORE</title><link rel="stylesheet" href="/style.css"><main class="wrap"><h1>إدارة الطلبات</h1><p><a href="/">الخدمات</a></p><p>التأكيد يحدد موعد التنفيذ التقديري. علّم الطلب «أُرسل للمورد» بعد إرساله يدويًا في حساب المورد.</p><section class="card"><h2>ربط AutoSMO</h2><form id="supplier-form"><label for="supplier-key">مفتاح AutoSMO</label><input id="supplier-key" type="password" autocomplete="off" required><button type="submit" class="primary">ربط واستيراد الخدمات</button></form><button type="button" id="supplier-sync">تحديث كتالوج المورد</button><p id="supplier-status" role="status"></p></section><p id="message" role="status"></p><section id="orders"></section></main><script src="/admin.js" defer></script></html>`;
export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  const method=request.method;
  try{
    if(method==='GET'&&path!=='/admin.js'&&Object.hasOwn(assets,path))return new Response(assets[path][1],{headers:{'Content-Type':assets[path][0],'X-Content-Type-Options':'nosniff'}});
    if(path==='/api/catalog'&&method==='GET'){
      let services=await supplierCatalog(env);
      if(!services.length&&env.AUTOSMO_API_KEY){
        const synced=await syncSupplier(env);
        if(!synced.ok){ const {diagnostic}=await synced.json();return json({services:publicCatalog.map(clientService),source:"public_snapshot",diagnostic}); }
        services=await supplierCatalog(env);
      }
      return json({services:services.length?services:publicCatalog.map(clientService),source:services.length?"supplier_api":"public_snapshot"});
    }
    if(path==='/admin'||path==='/admin.js'||path.startsWith('/api/admin/')){
      if(path==='/admin'&&method==='GET'&&!request.headers.get('oai-authenticated-user-id'))return new Response(null,{status:302,headers:{Location:'/signin-with-chatgpt?return_to=%2Fadmin','Cache-Control':'no-store'}});
      if(!isAdmin(request,env))return json({error:'صفحة إدارة الطلبات مخصصة لصاحب المتجر.'},403);
      if(path==='/admin.js'&&method==='GET')return new Response(assets[path][1],{headers:{'Content-Type':assets[path][0],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
      if(path==='/admin'&&method==='GET')return new Response(adminPage,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
      if(path==='/api/admin/supplier'&&method==='POST'){
        const {key}=await request.json();
        if(key!==undefined&&(typeof key!=='string'||!/^\S{12,256}$/.test(key)))return invalid();
        return syncSupplier(env,key);
      }
      if(path==='/api/admin/orders'&&method==='GET'){
        const {results}=await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 100').all();
        const {results: serviceRows}=await env.DB.prepare('SELECT id,platform,label FROM supplier_services').all();
        const services=Object.fromEntries(items.map((item,index)=>[index,item.platform+' · '+item.name]));
        for(const item of [...publicCatalog,...serviceRows])services[-item.id]=item.platform+' · '+item.label+' (#'+item.id+')';
        return json({orders:results,services});
      }
      if(path==='/api/admin/orders'&&method==='PATCH'){
        const {id,action,supplierMinutes}=await request.json();
        const states={confirm:['pending','confirmed'],send:['confirmed','sent'],finish:['sent','completed'],cancel:['pending','canceled']};
        if(typeof id!=='string'||!Object.hasOwn(states,action))return invalid();
        const [from,to]=states[action];
        let due=null;
        if(action==='confirm'){
          if(!Number.isInteger(supplierMinutes)||supplierMinutes<1||supplierMinutes>43200)return invalid();
          due=new Date(Date.now()+(supplierMinutes+Math.max(120,Math.ceil(supplierMinutes/2)))*60000).toISOString();
        }
        const update=await env.DB.prepare('UPDATE orders SET state=?,due_at=COALESCE(?,due_at) WHERE id=? AND state=?').bind(to,due,id,from).run();
        return update.meta.changes?json({ok:true}):json({error:'حالة الطلب اتغيّرت. حدّث الصفحة.'},409);
      }
    }
    if(path==='/api/orders'&&method==='POST'){
      const customer=request.headers.get('oai-authenticated-user-id');
      if(!customer)return json({error:'سجّل دخولك عشان تحفظ الطلب.'},401);
      const {id,serviceId,quantity,target}=await request.json();
      const item=await lookupService(env,serviceId);
      if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!item||!Number.isInteger(quantity)||quantity<item.min||quantity>item.max||typeof target!=='string'||target.length>1000)return invalid();
      let link;
      try{link=new URL(target);}catch{return invalid();}
      if(link.protocol!=='https:'||link.username||link.password||!item.hosts.some(host=>link.hostname===host||link.hostname.endsWith('.'+host)))return invalid();
      const created=new Date().toISOString();
      await env.DB.prepare('INSERT INTO orders (id,customer,service_id,quantity,target,price_units,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,customer,serviceId,quantity,link.href,price(item,quantity),created).run();
      const order=await env.DB.prepare('SELECT '+publicFields+' FROM orders WHERE id=? AND customer=?').bind(id,customer).first();
      return order?json(order,201):invalid();
    }
    if(path==='/api/orders'&&method==='GET'){
      const customer=request.headers.get('oai-authenticated-user-id');
      if(!customer)return json({error:'سجّل الدخول لعرض طلباتك.'},401);
      const {results}=await env.DB.prepare('SELECT '+publicFields+' FROM orders WHERE customer=? ORDER BY created_at DESC LIMIT 50').bind(customer).all();
      const liveIds=[...new Set(results.map(order=>order.service_id).filter(id=>id<0))];
      const labels=new Map(publicCatalog.map(item=>[-item.id,item.platform+' · '+item.label]));
      if(liveIds.length){
        const {results: live}=await env.DB.prepare('SELECT id,platform,label FROM supplier_services WHERE id IN ('+liveIds.map(()=>'?').join(',')+')').bind(...liveIds.map(id=>-id)).all();
        for(const item of live)labels.set(-item.id,item.platform+' · '+item.label);
      }
      return json({orders:results.map(order=>({...order,service_label:labels.get(order.service_id)}))});
    }
    return json({error:'الصفحة غير موجودة.'},404);
  }catch(error){
    console.error(error.name);
    return json({error:'حصلت مشكلة مؤقتة. جرّب مرة تانية.'},503);
  }
}};
