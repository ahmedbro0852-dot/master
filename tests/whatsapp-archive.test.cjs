const assert=require('node:assert/strict');
const {enqueueHistoryImport,archivedBody}=require('../whatsapp-worker/index.js');
assert.equal(archivedBody({viewOnceMessage:{message:{imageMessage:{caption:'hidden'}}}}),'');
assert.match(archivedBody({audioMessage:{}}),/صوتية/);
const samples=Array.from({length:5010},(_,i)=>({key:{id:String(i),remoteJid:'201234567890@s.whatsapp.net',fromMe:i%2===1},message:{conversation:i===0?'وقف':'سؤال'},messageTimestamp:1700000000+i}));
samples.push({...samples[0],key:{id:'broadcast',remoteJid:'1234567890@broadcast'}});
const seen=[];
(async()=>{
 const r=await enqueueHistoryImport(null,samples,5000,async(op,args)=>{
   assert.equal(op,'import_history');assert(args.messages.length<=200);seen.push(...args.messages);return {inserted:args.messages.length};
 });
 assert.equal(r.inserted,5010);
 assert.equal(seen.at(-1).metadata.history_stop,true);
 assert.equal(seen[0].direction,'outbound');
 console.log('PASS: all 5010 records, oldest refusal, direct chats only, media placeholders');
})().catch(e=>{console.error(e);process.exitCode=1});
