const platforms=[
 ['Instagram',/instagram/i,['instagram.com']],
 ['TikTok',/tiktok/i,['tiktok.com']],
 ['Facebook',/facebook/i,['facebook.com','fb.watch']],
 ['YouTube',/youtube/i,['youtube.com','youtu.be']],
 ['Telegram',/telegram/i,['t.me','telegram.me']],
 ['X',/twitter|^x\b/i,['x.com','twitter.com']],
 ['Spotify',/spotify/i,['spotify.com']],
 ['Twitch',/twitch/i,['twitch.tv']],
 ['Threads',/threads/i,['threads.net','threads.com']],
 ['SoundCloud',/soundcloud/i,['soundcloud.com']],
 ['Pinterest',/pinterest/i,['pinterest.com','pin.it']],
 ['Reddit',/reddit/i,['reddit.com','redd.it']]
];
const hostsFor=platform=>platforms.find(entry=>entry[0]===platform)?.[2]??[];
async function supplierCall(key,action,provider='autosmo'){
 const endpoint=provider==='trendsphere'?'https://trendspherepro.com/api/v2':'https://autosmo.com/api/v2';
 const response=await fetch(endpoint,{method:'POST',body:new URLSearchParams({key,action}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('upstream '+action+' HTTP '+response.status);
 let data;
 try{data=await response.json();}catch{throw Error('upstream '+action+' returned non-JSON');}
 if(data.error)throw Error('upstream API error');
 return data;
}
const bytes=value=>Uint8Array.from(atob(value),char=>char.charCodeAt(0));
const base64=value=>btoa(String.fromCharCode(...new Uint8Array(value)));
async function encryptionKey(env){
 return crypto.subtle.importKey('raw',bytes(env.SUPPLIER_KEY_ENCRYPTION),'AES-GCM',false,['encrypt','decrypt']);
}
async function encryptKey(env,key){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await encryptionKey(env),new TextEncoder().encode(key));
 return base64(iv)+'.'+base64(encrypted);
}
async function decryptKey(env,value){
 const [iv,encrypted]=value.split('.');
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},await encryptionKey(env),bytes(encrypted));
 return new TextDecoder().decode(raw);
}
function supplierRefill(label,flag){
 const text=label.normalize('NFKC');
 const noRefill=/\b(?:no[\s_-]+refill|refill\s*[:=]\s*(?:no|none|not available)|without refill|NR)\b/i.test(text);
 const days=text.match(/\b(\d{1,4})\s*(?:days?|d)\s*(?:auto[- ]?)?\s*refill\b|\brefill\s*[:=~-]?\s*(\d{1,4})\s*(?:days?|d)\b/i);
 const lifetime=/\blifetime\s*(?:auto[- ]?)?refill\b|\brefill\s*[:=~-]?\s*lifetime\b/i.test(text);
 const stated=flag===true||flag==='true'||flag===1||flag==='1'?true:flag===false||flag==='false'||flag===0||flag==='0'?false:null;
 const refill=stated??(noRefill?false:lifetime||days?true:null);
 return {refill,refillDays:refill===true&&days?Number(days[1]||days[2])||null:null,lifetime:refill===true&&lifetime};
}
function supplierItems(raw){
 const output=new Map();
 for(const row of raw){
  const platform=platforms.find(entry=>entry[1].test(String(row.category??'')))??platforms.find(entry=>entry[1].test(String(row.name??'')));
  const id=Number(row.service),rate=Number(row.rate),min=Number(row.min),max=Number(row.max);
  if(!platform||row.type!=='Default'||!Number.isSafeInteger(id)||id<1||!Number.isFinite(rate)||rate<=0||rate>100000||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min||typeof row.name!=='string'||!row.name.trim())continue;
  output.set(id,{id,platform:platform[0],label:row.name.trim().slice(0,250),price:Math.ceil(rate*25000-1e-9),min,max,refillTerms:supplierRefill(row.name,row.refill)});
 }
 return [...output.values()];
}
async function syncSupplier(env,newKey){
 const settings=await env.DB.prepare('SELECT encrypted_key FROM supplier_config WHERE id=1').first();
 const key=newKey||(settings&&await decryptKey(env,settings.encrypted_key))||env.AUTOSMO_API_KEY;
 if(!key)return json({error:'أدخل مفتاح AutoSMO الأول.'},400);
 let catalog;
 try{
  const [balance,services]=await Promise.all([supplierCall(key,'balance'),supplierCall(key,'services')]);
  if(String(balance.currency).toUpperCase()!=='USD')throw Error('unexpected currency');
  if(!Array.isArray(services))throw Error('unexpected catalog format');
  catalog=supplierItems(services);
  if(!catalog.length)throw Error('empty supported catalog');
 }catch(error){const message=error instanceof Error?error.message:''; const diagnostic=/^(upstream (balance|services) (HTTP [0-9]{3}|returned non-JSON)|upstream API error|unexpected currency|unexpected catalog format|empty supported catalog)$/.test(message)?message:'supplier network unavailable';return json({diagnostic,error:'تعذر التحقق من حساب AutoSMO أو جلب خدماته. راجع المفتاح وجرب تاني.'},502);}
 const queries=[env.DB.prepare('UPDATE supplier_services SET active=0')];
 for(let index=0;index<catalog.length;index+=300){
  const rows=JSON.stringify(catalog.slice(index,index+300));
  queries.push(env.DB.prepare(
   "INSERT INTO supplier_services (id,platform,label,price_units,minimum,maximum,active) SELECT value->>'$.id',value->>'$.platform',value->>'$.label',value->>'$.price',value->>'$.min',value->>'$.max',1 FROM json_each(?) WHERE true ON CONFLICT(id) DO UPDATE SET platform=excluded.platform,label=excluded.label,price_units=excluded.price_units,minimum=excluded.minimum,maximum=excluded.maximum,active=1"
  ).bind(rows));
 }
 if(newKey)queries.push(env.DB.prepare('INSERT INTO supplier_config (id,encrypted_key) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET encrypted_key=excluded.encrypted_key').bind(await encryptKey(env,key)));
 await env.DB.batch(queries);
 return json({count:catalog.length});
}
function clientService(row){
 return {id:-row.id,platform:row.platform,name:row.label,saleUnits:row.price_units,min:row.minimum,max:row.maximum,hosts:hostsFor(row.platform)};
}
async function supplierCatalog(env){
 const {results}=await env.DB.prepare('SELECT id,platform,label,price_units,minimum,maximum FROM supplier_services WHERE active=1 ORDER BY platform,price_units,id').all();
 return results.map(clientService);
}
async function lookupService(env,id){
 if(!Number.isSafeInteger(id))return null;
 if(id>=0)return items[id];
 const row=await env.DB.prepare('SELECT id,platform,label,price_units,minimum,maximum FROM supplier_services WHERE id=? AND active=1').bind(-id).first();
 if(row)return clientService(row);
 const total=await env.DB.prepare('SELECT COUNT(*) AS count FROM supplier_services WHERE active=1').first();
 const fallback=!total.count&&publicCatalog.find(item=>item.id===-id);
 return fallback?clientService(fallback):null;
}
