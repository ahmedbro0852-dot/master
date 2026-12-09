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
async function supplierCall(key,action){
 const response=await fetch('https://autosmo.com/api/v2',{method:'POST',body:new URLSearchParams({key,action}),signal:AbortSignal.timeout(20000)});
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
function supplierItems(raw){
 const output=new Map();
 for(const row of raw){
  const platform=platforms.find(entry=>entry[1].test(String(row.category??'')))??platforms.find(entry=>entry[1].test(String(row.name??'')));
  const id=Number(row.service),rate=Number(row.rate),min=Number(row.min),max=Number(row.max);
  if(!platform||row.type!=='Default'||!Number.isSafeInteger(id)||id<1||!Number.isFinite(rate)||rate<=0||rate>100000||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min||typeof row.name!=='string'||!row.name.trim())continue;
  output.set(id,{id,platform:platform[0],label:row.name.trim().slice(0,250),price:Math.ceil(rate*25000-1e-9),min,max});
 }
 return [...output.values()];
}

export {hostsFor,supplierCall,encryptKey,decryptKey,supplierItems};
