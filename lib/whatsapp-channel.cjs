'use strict';
const { randomInt } = require('node:crypto');
const ai = require('./whatsapp-ai.cjs');
const url = ai.WHATSAPP_CHANNEL_URL;
const invite = new URL(url).pathname.match(/^\/channel\/([a-zA-Z0-9]+)$/)?.[1];
const canPost = role => role==='OWNER' || role==='ADMIN';

function parseCommand(raw) {
  const s=ai.normalizeArabic(raw).replace(/[!؟?،.]/g,' ').replace(/\s+/g,' ').trim();
  if (/^(?:(?:حاله|ربط|وصل) )?(?:ال)?قناه(?: العروض| عروض)?$/.test(s)) return {kind:'channel_status'};
  const confirm=s.match(/^تاكيد (?:نشر|النشر)(?: (?:علي |في )?القناه)? (\d{6})$/);
  if (confirm) return {kind:'channel_publish',payload:confirm[1]};
  if (/^(?:الغاء|الغي) (?:نشر|النشر)(?: القناه)?$/.test(s)) return {kind:'channel_cancel'};
  const draft=s.match(/^(?:عرض|حمله|اعلان) (?:للقناه|القناه|لقناه العروض)(?: العروض)?[ :]*([^\n]{0,140})$/)
    || s.match(/^انشر(?: عرض)? (.{1,140}) (?:علي |في )(?:ال)?قناه(?: العروض)?$/);
  return draft ? {kind:'channel_draft',payload:draft[1].trim()} : null;
}

// Resolve only the store's canonical invite. Never accept a destination from a chat or model.
async function lookup(socket) {
  if (!invite || !socket?.newsletterMetadata) throw Error('unavailable');
  const meta=await socket.newsletterMetadata('invite',invite);
  const id=meta?.id;
  if (!/^\d+@newsletter$/.test(id || '')) throw Error('unavailable');
  const code=meta.thread_metadata?.invite || meta.invite;
  if (code && code!==invite) throw Error('mismatch');
  let role=meta.viewer_metadata?.role;
  if (!role) {
    const details=await socket.newsletterMetadata('jid',id);
    if (details?.id===id) role=details.viewer_metadata?.role;
  }
  return {id, role:role || 'UNKNOWN',canPublish:canPost(role)};
}

function offersChannel({makePost=ai.channelOffer,now=Date.now}={}) {
  let current=null, info=null, inFlight=null;
  const drafts=new Map();
  function reset(socket) {
    current=socket;
    info=null;
    inFlight=null;
    drafts.clear();
  }
  function status() {
    return {linked:!!info, canPublish:!!info?.canPublish};
  }
  async function check(socket) {
    if (!socket || socket!==current) return null;
    if (inFlight) return inFlight;
    let timer;
    const request=Promise.race([
      lookup(socket),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),12000);})
    ]).catch(()=>null).finally(()=>clearTimeout(timer));
    inFlight=request;
    const result=await request;
    if (current!==socket || request!==inFlight) return null;
    info=result;
    inFlight=null;
    return info;
  }
  async function handle(socket,actor,cmd) {
    if (!actor || socket!==current || !socket) return 'واتساب مش متصل حاليًا.';
    if (cmd.kind==='channel_cancel') {
      drafts.delete(actor);
      return 'تم مسح مسودة القناة.';
    }
    let pending;
    if (cmd.kind==='channel_publish') {
      pending=drafts.get(actor);
      if (!pending || pending.code!==cmd.payload || now()>=pending.expires) return 'التأكيد غير صالح أو انتهى. اطلب مسودة جديدة بأمر «عرض القناة كاب كات».';
      drafts.delete(actor); // Consume before any await, including a second delivery of the same command.
    } else if (cmd.kind==='channel_draft') drafts.delete(actor);
    const live=await check(socket);
    if (!live || current!==socket) return 'تعذر التحقق من اتصال قناة العروض دلوقتي. جرّب «حالة القناة» بعد شوية.\n'+url;
    if (!live.canPublish) return 'لقيت قناة العروض، لكن ما قدرتش أتأكد من صلاحية النشر. تأكد إن رقم البوت مشرف أو مالك للقناة.\n'+url;
    if (cmd.kind==='channel_status') return 'قناة العروض متصلة وصلاحية النشر متاحة ✅\n'+url+'\nللمعاينة اكتب «عرض القناة كاب كات».';
    if (cmd.kind!=='channel_draft' && !pending) return 'اكتب «عرض القناة» واسم المنتج.';
    const offer=await makePost(pending?.request || cmd.payload).catch(()=>null);
    if (!offer?.text || current!==socket) return 'تعذر تحديد باقة متاحة بالسعر الحالي. اكتب «عرض القناة» واسم منتج واحد متاح.';
    if (!pending) {
      const code=String(randomInt(100000,1000000));
      drafts.set(actor,{code, ...offer, request:cmd.payload, id:live.id, expires:now()+600000});
      return ['*معاينة فقط — قناة العروض*',offer.text,'للنشر خلال ١٠ دقائق ابعت «تأكيد نشر '+code+'» أو «إلغاء النشر».'].join('\n\n');
    }
    if (pending.id!==live.id || pending.text!==offer.text || now()>=pending.expires) return 'التفاصيل اتغيرت أو انتهت المهلة. اطلب معاينة جديدة قبل النشر.';
    try {
      const sent=await socket.sendMessage(live.id,{text:pending.text});
      if (sent?.key?.server_id) return 'واتساب أكّد نشر العرض على القناة.\n'+url;
    } catch { /* Never retry an ambiguous send. */ }
    return 'واتساب ما أكّدش النشر. راجع القناة قبل أي محاولة تانية.\n'+url;
  }
  return {reset,check,status,handle};
}
module.exports={parseCommand,offersChannel};
