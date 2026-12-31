'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
// Only a trusted merchant adapter can attest final settlement. Never accept media or customer text.
function verify(body,key,now=Date.now()){
 const {timestamp,reference,receipt,amount,currency,status,signature}=body;
 if(!key||key.length<32||!Number.isSafeInteger(timestamp)||Math.abs(now/1000-timestamp)>300||
    typeof reference!=='string'||!/^WA-[a-z0-9-]{8,60}$/i.test(reference)||
    typeof receipt!=='string'||!/^[a-z0-9._-]{5,100}$/i.test(receipt)||
    !Number.isSafeInteger(amount)||amount<1||currency!=='EGP'||status!=='settled'||
    typeof signature!=='string'||!/^([a-f0-9]{64})$/i.test(signature))return null;
 const digest=createHmac('sha256',key).update([timestamp,reference,receipt,amount,currency,status].join('\n')).digest();
 return timingSafeEqual(digest,Buffer.from(signature,'hex'))?{reference,receipt,amount}:null;
}
module.exports={verify};
