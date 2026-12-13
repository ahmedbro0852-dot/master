import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { randomBytes } from 'node:crypto';
import adminPage from '../vercel-app/admin.generated.mjs';
import { hostsFor, supplierCall, encryptKey, decryptKey, supplierItems, supplierRefill } from '../vercel-app/supplier.generated.mjs';

const adminScript=fs.readFileSync(new URL('../worker/admin.js',import.meta.url),'utf8');
const serviceMeta=JSON.parse(fs.readFileSync(new URL('../vercel-app/service-meta.json',import.meta.url),'utf8'));
const serviceEstimates=JSON.parse(fs.readFileSync(new URL('../vercel-app/service-estimates.json',import.meta.url),'utf8'));
const cookieName='__Host-smm-session';
const root=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_PUBLISHABLE_KEY;
const fields='id,service_id,quantity,price_units,state,created_at,due_at,smm_catalog(id,platform,label)';
const csrfOrigin='https://master-store-smm.vercel.app';
const originAllowed=req=>req.headers.origin===csrfOrigin;
const states={confirm:['pending','confirmed'],send:['confirmed','sent'],finish:['sent','completed'],cancel:['pending','canceled']};

function reply(res,status,body,type='application/json; charset=utf-8',referrerPolicy='no-referrer'){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy',referrerPolicy);
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 res.setHeader('Content-Type',type);
 return res.status(status).send(type.startsWith('application/json')?JSON.stringify(body):body);
}
function redirect(res,location){res.setHeader('Cache-Control','no-store');res.setHeader('Location',location);return res.status(303).end();}
const loginPages={admin:'/admin',account:'/account',orders:'/orders',order:'/order'};
const loginDestination=value=>typeof value==='string'&&Object.hasOwn(loginPages,value.replace(/^\//,''))?loginPages[value.replace(/^\//,'')]:'/account';
const sessionAttributes='Path=/; HttpOnly; Secure; SameSite=Lax';
const error=(res,status,message)=>reply(res,status,{error:message});
function readCookie(req,name){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.split('=')[1];}
const trendServiceOffset=100000000;
const guestCookie='__Host-smm-guest';
async function supa(path,token,options={}){
 const response=await fetch(root+path,{
  method:options.method??'GET',
  headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),...(options.data?{'Content-Type':'application/json'}:{}),...options.headers},
  body:options.data?JSON.stringify(options.data):undefined,
  signal:AbortSignal.timeout(15000)
 });
 const data=await response.json().catch(()=>null);
 return {ok:response.ok,status:response.status,data};
}
const rest=(path,token,options)=>supa('/rest/v1/'+path,token,options);

const authForm=(next,notice='',signup=false)=>`<!doctype html>
<html dir="rtl" lang="ar">
<head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${signup?'إنشاء حساب جديد':'تسجيل الدخول'} | MASTER SMM</title>
 <link rel="icon" href="/smm-icon.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/smm-design.css">
 <script src="/language.js" defer></script><script src="/signin.js" defer></script>
</head>
<body class="signin-page">
 <header class="wrap signin-header">
  <a href="/"><img src="/smm-mark.svg" width="148" height="49" alt="MASTER SMM"></a>
  <nav aria-label="الحساب والمتجر"><a href="/">الرئيسية</a> <button type="button" data-store-language aria-label="Language / اللغة">EN</button></nav>
 </header>
 <main class="wrap signin-layout">
  <section class="signin-intro">
   <h1>حسابك في MASTER SMM</h1>
   <p>تابع طلباتك وحالة التنفيذ من أي جهاز باستخدام حسابك في MASTER SMM.</p>
   <a href="/services">تصفّح الخدمات</a>
  </section>
  <section class="card signin-card" aria-labelledby="signin-title">
   <h2 id="signin-title">${signup?'إنشاء حساب جديد':'تسجيل الدخول'}</h2>
   <a class="secondary" href="/login?google=start&amp;next=${next}">المتابعة باستخدام Google</a>
   <form method="post" action="/login">
    <input type="hidden" name="next" value="${next}">
    ${signup?'<input type="hidden" name="mode" value="signup">':''}
    <label for="email">البريد الإلكتروني</label>
    <input id="email" name="email" type="email" dir="ltr" autocomplete="${signup?'email':'username'}" required maxlength="254">
    <label for="password">كلمة السر</label>
    <div class="password-control"><input id="password" name="password" type="password" dir="ltr" autocomplete="${signup?'new-password':'current-password'}" ${signup?'minlength="8"':''} required maxlength="512"><button type="button" id="toggle-password" aria-controls="password" hidden>إظهار كلمة السر</button></div>
    ${notice?'<p class="signin-error" role="alert">'+notice+'</p>':''}
    <button type="submit" class="primary">${signup?'إنشاء حساب جديد':'تسجيل الدخول'}</button>
   </form>
   <div class="signin-links"><a href="/login?next=${next}${signup?'':'&amp;mode=signup'}">${signup?'تسجيل الدخول':'إنشاء حساب جديد'}</a> · <a href="/login?mode=recover">استعادة كلمة المرور</a></div>
  </section>
 </main>
</body></html>`;
function recoveryForm(stage,notice=''){
 const title=stage==='recover'?'استعادة كلمة المرور':'اختيار كلمة سر جديدة';
 const field=stage==='recover'?'<label for="email">البريد الإلكتروني</label><input id="email" name="email" type="email" dir="ltr" autocomplete="email" maxlength="254" required>':'<label for="password">كلمة السر الجديدة</label><input id="password" name="password" type="password" dir="ltr" minlength="8" maxlength="512" autocomplete="new-password" required>';
 return authForm('/account').replace(/<section class="card signin-card"[\s\S]*?<\/section>/,'<section class="card signin-card"><h2>'+title+'</h2><form method="post" action="/login"><input type="hidden" name="mode" value="'+stage+'">'+field+(notice?'<p role="status">'+notice+'</p>':'')+'<button class="primary">'+(stage==='recover'?'إرسال رابط الاستعادة':'حفظ كلمة السر')+'</button></form><a href="/login">تسجيل الدخول</a></section>');
}
function loginData(body){return typeof body==='string'?Object.fromEntries(new URLSearchParams(body)):body??{};}
const validId=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
function shape(row){
 const {smm_catalog:service,...fields}=row;
 return {...fields,service_id:-row.service_id,service_label:service?service.platform+' · '+publicLabel(service.label):undefined};
}
function publicLabel(label){
 return label.split('|').filter(part=>!/(?:\bsupplier\b|\bprovider\b|المورد)/i.test(part)).map(part=>part.replace(/\bauto[\s._-]*smo(?:\.com)?\b|\btrend[\s._-]*sphere[\s._-]*pro(?:\.com)?\b/gi,'').trim()).filter(Boolean).join(' | ')||'خدمة سوشيال ميديا';
}
const kinds=[['audience',/follower|subscrib|member|متابع/i],['views',/view|play|impression|watch|reach|مشاهد/i],['interaction',/like|comment|share|save|react|repost|إعجاب|تعليق/i]];
const minutes={day:1440,hour:60,minute:1,second:1/60};
function serviceFeatures(row){
 const fresh=serviceMeta[row.id];
 const hash=createHash('sha256').update(row.label).digest('hex').slice(0,12);
 const meta=fresh?.labelHash===hash?fresh:{};
 const fromName=supplierRefill(row.label);
 const terms=row.refill_terms?.refill!=null?row.refill_terms:meta.refill!=null?meta:fromName;
 const observed=Array.from((meta.average??'').matchAll(/(\d+)\s+(day|hour|minute|second)s?/gi)).reduce((sum,m)=>sum+Number(m[1])*minutes[m[2].toLowerCase()],0);
 const kind=kinds.find(([,pattern])=>pattern.test(row.label))?.[0]??'other';
 const related=serviceEstimates[row.platform+':'+kind]??serviceEstimates['platform:'+row.platform]??serviceEstimates['kind:'+kind];
 const quality=/\b(?:premium|vip)\b/i.test(row.label)?'premium':/\b(?:hq|high.quality)\b/i.test(row.label)?'high':/\b(?:economy|low.cost|budget|cheap(?:est)?)\b/i.test(row.label)?'economy':'standard';
 return {refill:terms.refill??null,refillDays:terms.refillDays??null,lifetime:terms.lifetime===true,
    estimatedMinutes:observed>0?Math.max(1,Math.round(observed)):related??serviceEstimates.global??null,
    estimateBasis:observed>0?'service':related?'similar':'general',quality};
}
function publicService(row){
 return {id:-row.id,platform:row.platform,name:publicLabel(row.label),saleUnits:row.price_units,min:row.minimum,max:row.maximum,hosts:hostsFor(row.platform),details:serviceFeatures(row)};
}

export default async function handler(req,res){
 const route=req.query?.r;
 const method=req.method;
 const token=readCookie(req,cookieName);
 if(route==='whatsapp-inquiry'){
  const origin=req.headers.origin;
  if(origin!=='https://master-pi-six.vercel.app')return error(res,403,'مصدر الطلب غير مسموح.');
  res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(method==='OPTIONS')return res.status(204).end();
  if(method!=='POST')return error(res,405,'طريقة الطلب غير مدعومة.');
  const {id,service,quantity,price,target,message}=req.body??{};
  if(!validId(id)||typeof service!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(service)||!Number.isSafeInteger(quantity)||quantity<1||quantity>2147483647||typeof price!=='number'||!Number.isFinite(price)||price<0||price>=10000000000||Math.abs(price*100-Math.round(price*100))>1e-5||typeof target!=='string'||target.length>1000||typeof message!=='string'||!message.trim()||message.length>2500)return error(res,400,'راجع تفاصيل الطلب.');
  let link;try{link=new URL(target);}catch{return error(res,400,'الرابط غير صالح.');}
  if(link.protocol!=='https:'||link.username||link.password)return error(res,400,'الرابط غير صالح.');
  try{
   const result=await rest('rpc/smm_whatsapp_inquiry',null,{method:'POST',data:{p_secret:process.env.SMM_GUEST_GATEWAY,p_id:id,p_service:service,p_quantity:quantity,p_price:price,p_target:link.href,p_message:message}});
   if(!result.ok||result.data!==id)return error(res,result.data?.code==='23505'?409:503,'تعذر حفظ طلب واتساب. حاول مرة أخرى.');
   return reply(res,201,{id,state:'pending_contact'});
  }catch{return error(res,503,'تعذر حفظ طلب واتساب. حاول مرة أخرى.');}
 }
 if(method!=='GET'&&!originAllowed(req))return error(res,403,'الطلب لازم ييجي من موقع المتجر.');
 try{
  if(route==='login'){
   if(method==='GET'){
    const next=loginDestination(req.query?.next);
    if(req.query?.mode==='recover')return reply(res,200,recoveryForm('recover'),'text/html; charset=utf-8','same-origin');
    if(req.query?.mode==='change'&&readCookie(req,'__Host-smm-recovery'))return reply(res,200,recoveryForm('change'),'text/html; charset=utf-8','same-origin');
    if(req.query?.mode==='reset'){
     const verifier=readCookie(req,'__Host-smm-verifier')||'';
     const code=req.query?.code;
     if(typeof code==='string'&&validId(code)&&/^[A-Za-z0-9_-]{43}$/.test(verifier)){
      const exchange=await supa('/auth/v1/token?grant_type=pkce',null,{method:'POST',data:{auth_code:code,code_verifier:verifier}});
      if(exchange.ok&&exchange.data?.access_token){
       res.setHeader('Set-Cookie',['__Host-smm-verifier=; '+sessionAttributes+'; Max-Age=0','__Host-smm-recovery='+exchange.data.access_token+'; '+sessionAttributes+'; Max-Age=300']);
       return redirect(res,'/login?mode=change');
      }
     }
     return reply(res,400,recoveryForm('recover','اطلب رابط جديد وافتحه من نفس المتصفح.'),'text/html; charset=utf-8','same-origin');
    }
    if(req.query?.google==='start'){
     const verifier=randomBytes(32).toString('base64url');
     res.setHeader('Set-Cookie','__Host-smm-google='+verifier+'.'+next.slice(1)+'; '+sessionAttributes+'; Max-Age=600');
     const params=new URLSearchParams({provider:'google',redirect_to:csrfOrigin+'/login?google=callback',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'s256'});
     return redirect(res,root+'/auth/v1/authorize?'+params);
    }
    if(req.query?.google==='callback'){
     const [verifier,destination]=(readCookie(req,'__Host-smm-google')??'').split('.');
     const clear='__Host-smm-google=; '+sessionAttributes+'; Max-Age=0';
     res.setHeader('Set-Cookie',clear);
     const code=req.query?.code;
     if(/^[A-Za-z0-9_-]{43}$/.test(verifier)&&typeof code==='string'&&validId(code)){
      const result=await supa('/auth/v1/token?grant_type=pkce',null,{method:'POST',data:{auth_code:code,code_verifier:verifier}});
      if(result.ok&&result.data?.access_token){
       res.setHeader('Set-Cookie',[clear,cookieName+'='+result.data.access_token+'; '+sessionAttributes+'; Max-Age='+Math.min(3600,Number(result.data.expires_in)||3600)]);
       return redirect(res,loginDestination(destination));
      }
     }
     return reply(res,400,authForm(loginDestination(destination),'تعذّر تسجيل الدخول بجوجل. جرّب تاني.'),'text/html; charset=utf-8','same-origin');
    }
    if(token){
     const session=await supa('/auth/v1/user',token).catch(()=>null);
     if(session?.ok&&session.data?.email_confirmed_at)return redirect(res,next);
    }
    return reply(res,200,authForm(next,'',req.query?.mode==='signup'),'text/html; charset=utf-8','same-origin');
   }
   if(method!=='POST')return error(res,405,'طريقة الطلب غير مدعومة.');
   const body=loginData(req.body);
   const next=loginDestination(body.next);
   if(body.mode==='recover'){
    if(typeof body.email!=='string'||!body.email.trim()||body.email.length>254)return reply(res,400,recoveryForm('recover','راجع البريد الإلكتروني.'),'text/html; charset=utf-8','same-origin');
    const verifier=randomBytes(32).toString('base64url');
    const result=await supa('/auth/v1/recover?redirect_to='+encodeURIComponent(csrfOrigin+'/login?mode=reset'),null,{method:'POST',data:{email:body.email.trim(),code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'s256'}});
    if(result.ok)res.setHeader('Set-Cookie','__Host-smm-verifier='+verifier+'; '+sessionAttributes+'; Max-Age=3600');
    return reply(res,result.ok?200:result.status===429?429:400,recoveryForm('recover',result.ok?'لو الإيميل مسجّل، راجع بريدك وافتح الرابط من نفس المتصفح.':'تعذّر إرسال الرابط. جرّب بعد شوية.'),'text/html; charset=utf-8','same-origin');
   }
   if(body.mode==='change'){
    const recovery=readCookie(req,'__Host-smm-recovery');
    if(!recovery)return redirect(res,'/login?mode=recover');
    if(typeof body.password!=='string'||body.password.length<8||body.password.length>512)return reply(res,400,recoveryForm('change','كلمة السر لازم تكون ٨ أحرف على الأقل.'),'text/html; charset=utf-8','same-origin');
    const result=await supa('/auth/v1/user',recovery,{method:'PUT',data:{password:body.password}});
    if(!result.ok)return reply(res,400,recoveryForm('recover','تعذّر تغيير كلمة السر. اطلب رابط جديد.'),'text/html; charset=utf-8','same-origin');
    res.setHeader('Set-Cookie','__Host-smm-recovery=; '+sessionAttributes+'; Max-Age=0');
    return redirect(res,'/login');
   }
   if(typeof body.email!=='string'||typeof body.password!=='string'||body.email.length>254||body.password.length>512)return reply(res,400,authForm(next,'راجع بيانات الدخول.'),'text/html; charset=utf-8','same-origin');
   if(body.mode==='signup'){
    if(body.password.length<8)return reply(res,400,authForm(next,'كلمة السر لازم تكون ٨ أحرف على الأقل.',true),'text/html; charset=utf-8','same-origin');
    const signup=await supa('/auth/v1/signup?redirect_to='+encodeURIComponent(csrfOrigin+'/login'),null,{method:'POST',data:{email:body.email.trim().toLowerCase(),password:body.password}});
    const notice=signup.ok?'لو الإيميل جديد، راجع الوارد لتأكيد الحساب. لو عندك حساب، سجّل الدخول أو استعد كلمة المرور.':'تعذّر التسجيل حاليًا. راجع البيانات أو جرّب بعد شوية.';
    return reply(res,signup.ok?200:signup.status===429?429:400,authForm(next,notice,!signup.ok),'text/html; charset=utf-8','same-origin');
   }
   const login=await supa('/auth/v1/token?grant_type=password',null,{method:'POST',data:{email:body.email.trim().toLowerCase(),password:body.password}});
   if(!login.ok||!login.data?.access_token)return reply(res,401,authForm(next,'تعذر تسجيل الدخول. تأكد من الإيميل وكلمة السر وتفعيل الحساب.'),'text/html; charset=utf-8','same-origin');
   res.setHeader('Set-Cookie',cookieName+'='+login.data.access_token+'; '+sessionAttributes+'; Max-Age='+Math.min(3600,Number(login.data.expires_in)||3600));
   return redirect(res,next);
  }
  if(route==='logout'&&method==='POST'){
   res.setHeader('Set-Cookie',cookieName+'=; '+sessionAttributes+'; Max-Age=0');
   return redirect(res,'/account');
  }
  if(route==='service'&&method==='GET'){
   const id=String(req.query?.id??'');
   if(!/^-?[1-9]\d{0,8}$/.test(id))return error(res,400,'رقم الخدمة غير صالح.');
   const result=await rest('smm_catalog?id=eq.'+Math.abs(Number(id))+'&active=eq.true&select=id,platform,label,price_units,minimum,maximum,refill_terms');
   if(!result.ok)return error(res,503,'تعذّر تحميل تفاصيل الخدمة.');
   const row=result.data?.[0];
   if(!row)return error(res,404,'الخدمة غير متاحة دلوقتي.');
   return reply(res,200,publicService(row));
  }
  if(route==='catalog'&&method==='GET'){
   let rows=[];
   for(let offset=0;offset<20000;offset+=500){
    const result=await rest('smm_catalog?active=eq.true&select=id,platform,label,price_units,minimum,maximum,refill_terms&order=platform,price_units,id&offset='+offset+'&limit=500');
    if(!result.ok||!Array.isArray(result.data))return error(res,503,'الكتالوج غير متاح دلوقتي.');
    rows.push(...result.data);if(result.data.length<500)break;
   }
   return reply(res,200,{services:rows.map(publicService)});
  }
  const session=token?await supa('/auth/v1/user',token):null;
  const authenticated=Boolean(session?.ok&&session.data?.email_confirmed_at);
  if(route==='session'&&method==='GET'){
   if(session?.status>=500)return error(res,503,'تعذر قراءة الحساب دلوقتي.');
   return reply(res,200,authenticated?{signedIn:true,email:session.data.email}:{signedIn:false});
  }
  if(!['orders','requests'].includes(route)&&!authenticated){
   if(route==='admin'&&method==='GET')return redirect(res,'/login?next=admin');
   return error(res,403,'الصفحة مخصصة لصاحب المتجر.');
  }
  if(['admin','admin.js','admin-orders','supplier','admin-requests'].includes(route)){
   const admin=await rest('smm_admins?select=user_id&limit=1',token);
   if(!admin.ok||!admin.data?.length)return error(res,403,'الصفحة مخصصة لصاحب المتجر.');
   if(route==='admin'&&method==='GET')return reply(res,200,adminPage,'text/html; charset=utf-8');
   if(route==='admin.js'&&method==='GET')return reply(res,200,adminScript,'text/javascript; charset=utf-8');
   if(route==='admin-orders'&&method==='GET'){
    const result=await rest('smm_orders?select='+fields+',target&order=created_at.desc&limit=100',token);
    if(!result.ok)return error(res,503,'تعذر تحميل الطلبات.');
    const orders=result.data.map(shape);
    const providers=Object.fromEntries(orders.map(row=>{
     const id=-row.service_id;
     return [row.service_id,{name:id>=trendServiceOffset?'TrendSpherePro':'AutoSMO',id:id>=trendServiceOffset?id-trendServiceOffset:id}];
    }));
    const inquiries=await rest('smm_whatsapp_inquiries?select=id,service_ref,quantity,listed_price_egp,target,message,state,created_at&order=created_at.desc&limit=100',token);
    return reply(res,200,{orders,services:Object.fromEntries(orders.map(row=>[row.service_id,row.service_label])),providers,whatsappInquiries:inquiries.ok?inquiries.data:null});
   }
   if(route==='admin-orders'&&method==='PATCH'){
    const {id,action,supplierMinutes}=req.body??{};
    if(!validId(id)||!Object.hasOwn(states,action))return error(res,400,'راجع بيانات الطلب.');
    const [from,state]=states[action],data={state};
    if(action==='confirm'){
     if(!Number.isInteger(supplierMinutes)||supplierMinutes<1||supplierMinutes>43200)return error(res,400,'أدخل مدة المورد بالدقائق.');
     data.due_at=new Date(Date.now()+(supplierMinutes+Math.max(120,Math.ceil(supplierMinutes/2)))*60000).toISOString();
    }
    const updated=await rest('smm_orders?id=eq.'+id+'&state=eq.'+from,token,{method:'PATCH',data,headers:{Prefer:'return=representation'}});
    return updated.ok&&updated.data?.length?reply(res,200,{ok:true}):error(res,409,'حالة الطلب اتغيّرت أو الطلب مش موجود.');
   }
   if(route==='admin-requests'&&method==='GET'){
    const result=await rest('smm_service_requests?select=id,kind,related_order,amount_cents,note,response,state,created_at&order=created_at.desc&limit=100',token);
    return result.ok?reply(res,200,{requests:result.data}):error(res,503,'تعذر تحميل طلبات الدعم.');
   }
   if(route==='admin-requests'&&method==='PATCH'){
    const {id,state,response}=req.body??{};
    if(!validId(id)||!['reviewed','closed'].includes(state)||typeof response!=='string'||response.length>1200)return error(res,400,'راجع الرد وحالة الطلب.');
    const result=await rest('smm_service_requests?id=eq.'+id,token,{method:'PATCH',data:{state,response},headers:{Prefer:'return=representation'}});
    return result.ok&&result.data?.length?reply(res,200,{ok:true}):error(res,404,'الطلب غير متاح.');
   }
   if(route==='supplier'&&method==='POST'){
    const supplied=req.body?.key;
    if(req.body?.provider==='trendsphere'){
     if(supplied!==undefined&&(typeof supplied!=='string'||!/^\S{12,245}$/.test(supplied)||/^[*•]+$/.test(supplied)))return error(res,400,'الصق مفتاح TrendSpherePro الكامل.');
     const existing=supplied?null:await rest('smm_provider?select=encrypted_key&id=eq.2',token);
     if(existing&&!existing.ok)return error(res,503,'تعذر قراءة إعدادات المورد.');
     const encrypted=existing?.data?.[0]?.encrypted_key;
     const providerKey=supplied||(encrypted&&await decryptKey(process.env,encrypted));
     if(!providerKey)return error(res,400,'أدخل مفتاح TrendSpherePro الأول.');
     let available;
     try{
      const [balance,services]=await Promise.all([supplierCall(providerKey,'balance','trendsphere'),supplierCall(providerKey,'services','trendsphere')]);
      if(String(balance.currency).toUpperCase()!=='USD'||!Array.isArray(services))throw Error();
      available=supplierItems(services).filter(item=>item.id<trendServiceOffset&&item.max<=2147483647);
      if(!available.length)throw Error();
     }catch{return error(res,502,'تعذر التحقق من مفتاح TrendSpherePro أو قراءة خدماته بالدولار.');}
     if(supplied){
      const saved=await rest('smm_provider?on_conflict=id',token,{method:'POST',data:{id:2,encrypted_key:await encryptKey(process.env,providerKey)},headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
      if(!saved.ok)return error(res,503,'تعذر حفظ مفتاح TrendSpherePro.');
     }
     if(req.body?.publish===true){
      const rows=available.map(({id,platform,label,price,min,max,refillTerms})=>({id:trendServiceOffset+id,platform,label,price_units:price,minimum:min,maximum:max,refill_terms:refillTerms}));
      const synced=await rest('rpc/smm_sync_trendsphere_catalog',token,{method:'POST',data:{services:rows}});
      if(!synced.ok)return error(res,503,'تعذر نشر خدمات TrendSpherePro.');
      return reply(res,200,{count:available.length,published:synced.data});
     }
     return reply(res,200,{count:available.length});
    }
    if(req.body?.provider!==undefined&&req.body.provider!=='autosmo')return error(res,400,'المورد غير مدعوم.');
    if(supplied!==undefined&&(typeof supplied!=='string'||!/^\S{12,245}$/.test(supplied)||/^[*•]+$/.test(supplied)))return error(res,400,'الصق مفتاح AutoSMO الكامل.');
    const existing=supplied?null:await rest('smm_provider?select=encrypted_key&id=eq.1',token);
    const encrypted=existing?.data?.[0]?.encrypted_key;
    const providerKey=supplied||(encrypted&&await decryptKey(process.env,encrypted));
    if(!providerKey)return error(res,400,'أدخل مفتاح AutoSMO الأول.');
    let rows;
    try{
     const [balance,services]=await Promise.all([supplierCall(providerKey,'balance'),supplierCall(providerKey,'services')]);
     if(String(balance.currency).toUpperCase()!=='USD'||!Array.isArray(services))throw Error();
     rows=supplierItems(services).map(({id,platform,label,price,min,max,refillTerms})=>({id,platform,label,price_units:price,minimum:min,maximum:max,refill_terms:refillTerms}));
     if(!rows.length)throw Error();
    }catch{return error(res,502,'تعذر التحقق من مفتاح AutoSMO أو جلب كتالوجه.');}
    const saved=await rest('rpc/smm_replace_catalog',token,{method:'POST',data:{services:rows,credential:supplied?await encryptKey(process.env,providerKey):null}});
    return saved.ok?reply(res,200,{count:saved.data}):error(res,503,'تعذر حفظ كتالوج المورد.');
   }
  }
  const guest=readCookie(req,guestCookie);
  const knownGuest=typeof guest==='string'&&/^[a-f0-9]{64}$/.test(guest);
  const guestOrders=(guestToken,order={})=>rest('rpc/smm_guest_orders',null,{method:'POST',data:{p_secret:process.env.SMM_GUEST_GATEWAY,p_guest:guestToken,...order}});
  if(route==='requests'&&['GET','POST'].includes(method)){
   if(method==='GET'&&!knownGuest)return reply(res,200,{requests:[]});
   const guestToken=knownGuest?guest:randomBytes(32).toString('hex');
   const data={p_secret:process.env.SMM_GUEST_GATEWAY,p_guest:guestToken};
   if(method==='POST'){
    const {kind,order,amountCents,note}=req.body??{};
    if(!['support','refill','topup'].includes(kind)||typeof note!=='string'||note.length>1200
       ||(order!==undefined&&!validId(order))||(kind==='refill'&&!order)
       ||(kind==='support'&&!note.trim())
       ||(kind==='topup'&&(!Number.isInteger(amountCents)||amountCents<1||amountCents>1000000000)))
     return error(res,400,'راجع البيانات المطلوبة.');
    Object.assign(data,{p_kind:kind,p_order:order??null,p_amount:kind==='topup'?amountCents:null,p_note:note.trim(),p_customer:authenticated?session.data.id:null});
   }
   const result=await rest('rpc/smm_service_requests_gateway',null,{method:'POST',data});
   if(!result.ok){
    if(result.data?.code==='23505')return error(res,409,'فيه طلب تعبئة مفتوح للطلب ده.');
    if(result.data?.code==='42501')return error(res,403,'راجع إن رقم الطلب يخصك في قسم طلباتي.');
    return error(res,503,'تعذر تسجيل أو عرض الطلب.');
   }
   if(!knownGuest)res.setHeader('Set-Cookie',guestCookie+'='+guestToken+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=15552000');
   return reply(res,method==='POST'?201:200,{requests:result.data});
  }
  if(route==='orders'&&method==='GET'){
   if(session?.status>=500)return error(res,503,'تعذر تحميل طلباتك.');
   const [account,local]=await Promise.all([
    authenticated?rest('smm_orders?select='+fields+'&customer=eq.'+session.data.id+'&order=created_at.desc&limit=50',token):null,
    knownGuest?guestOrders(guest):null
   ]);
   if((account&&!account.ok)||(local&&!local.ok))return error(res,503,'تعذر تحميل طلباتك.');
   const orders=[...(account?.data??[]),...(local?.data??[])].map(shape);
   orders.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
   return reply(res,200,{orders});
  }
  if(route==='orders'&&method==='POST'){
   if(session?.status>=500)return error(res,503,'تعذر التحقق من الحساب دلوقتي.');
   const {id,serviceId,quantity,target}=req.body??{};
   if(!validId(id)||!Number.isSafeInteger(serviceId)||serviceId>=0||!Number.isSafeInteger(quantity)||typeof target!=='string'||target.length>1000)return error(res,400,'راجع بيانات الطلب.');
   const service=await rest('smm_catalog?id=eq.'+(-serviceId)+'&active=eq.true&select=platform,minimum,maximum');
   const item=service.data?.[0];
   let link;
   try{link=new URL(target);}catch{return error(res,400,'رابط الخدمة غير صالح.');}
   if(!item||quantity<item.minimum||quantity>item.maximum||link.protocol!=='https:'||link.username||link.password||!hostsFor(item.platform).some(h=>link.hostname===h||link.hostname.endsWith('.'+h)))return error(res,400,'راجع المنصة والكمية والرابط.');
   if(!authenticated){
    const guestToken=knownGuest?guest:randomBytes(32).toString('hex');
    const result=await guestOrders(guestToken,{p_id:id,p_service:-serviceId,p_quantity:quantity,p_target:link.href});
    if(!result.ok||!result.data?.length)return error(res,400,'تعذر حفظ الطلب. حاول مرة تانية.');
    if(!knownGuest)res.setHeader('Set-Cookie',guestCookie+'='+guestToken+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=15552000');
    return reply(res,201,shape(result.data[0]));
   }
   const inserted=await rest('smm_orders',token,{method:'POST',data:{id,service_id:-serviceId,quantity,target:link.href},headers:{Prefer:'return=minimal'}});
   if(!inserted.ok&&inserted.status!==409)return error(res,400,'تعذر حفظ الطلب. راجع السعر والكمية.');
   const result=await rest('smm_orders?select='+fields+'&id=eq.'+id+'&customer=eq.'+session.data.id,token);
   return result.ok&&result.data?.length?reply(res,201,shape(result.data[0])):error(res,409,'تعذر تأكيد حفظ الطلب.');
  }
  return error(res,404,'الصفحة غير موجودة.');
 }catch{return error(res,503,'حصلت مشكلة مؤقتة. جرّب مرة تانية.');}
}
