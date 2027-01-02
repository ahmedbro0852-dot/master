'use strict';

function dailyReport(job){
 const egp=v=>v==null?'غير محسوب':(Number(v)/100).toFixed(2)+' ج.م';
 const losses=Object.entries(job.losses||{}).map(([k,v])=>k+' '+v).join('، ');
 return [
   '*متابعة المتجر | '+job.day+'*',
   'عملاء واتساب '+job.leads+' · طلبات مدفوعة بكل القنوات '+job.orders,
   'قيمة الطلبات المدفوعة '+egp(job.paid),
   'التكاليف المسجلة '+egp(job.cost)+' · صافي المعروف '+egp(job.net),
   'طلبات بدون تكلفة '+job.missing+' (مستبعدة من الصافي)',
   'رفض صريح حسب آخر رسالة (تقديري) — '+(losses||'لا يوجد'),
   'ردود للمراجعة '+job.review+' · رسائل تعذر إرسالها '+job.failed,
   'اشتراكات بتنتهي خلال ٣ أيام من تاريخ التقرير '+job.due
 ].join('\n');
}

async function processJob({rpc,send,normalize,busy,sign=t=>t}){
 const job=await rpc('ops_claim',{});
 if(!['daily','renew','payment_reminder'].includes(job?.type))return;
 const phone=normalize(job.phone);
 const result={type:job.type,day:job.day,sub:job.sub,until_date:job.until_date,...(job.type==='payment_reminder'?{phone}:{}),ok:false};
 try{
   if(!phone||!/^\d{10,15}$/.test(phone))return;
   let body;
   if(job.type==='daily')body=dailyReport(job);
   else if(job.type==='payment_reminder'){
     if(busy(phone)){
       result.skipped=true;
       return;
     }
     body=String(job.body||'').trim().slice(0,1500);
     if(!body)return;
     const check=await rpc('ops_ready',{type:'payment_reminder',phone,day:job.day});
     if(!check?.ready||busy(phone)){
       result.skipped=true;
       return;
     }
     result.body=body=sign(body);
   }else{
     if(busy(phone)||!job.product||!/^\d{4}-\d{2}-\d{2}$/.test(job.until_date))return;
     const product=job.product.slice(0,100).replace(/[\r\n]/g,' ');
     if(/https?:|www\.|@|\d{8}/i.test(product))return;
     body='زي ما طلبت، بنفكّرك إن اشتراك '+product+' بينتهي يوم '+job.until_date+'. لو حابب تجدّد ابعت لنا، ولو مش حابب تذكيرات تانية اكتب وقف.';
     const check=await rpc('ops_ready',{sub:job.sub,phone,until_date:job.until_date});
     if(!check?.ready||busy(phone))return;
     result.body=body=sign(body);
   }
   result.ext=await send(phone,body);
   result.ok=true;
 }finally{
   // A delivery with ambiguous acknowledgement stays claimed. Never replay it.
   await rpc('ops_finish',result);
 }
}

function restartReason(state,unhealthyMs,heartbeatAgeMs,relink){
 if(relink||['qr_pending','banned_warning','disconnected'].includes(state))return '';
 if(state==='reconnecting'&&unhealthyMs>=300000)return 'reconnect_stalled';
 if(heartbeatAgeMs>=360000)return 'heartbeat_stalled';
 return '';
}
module.exports={dailyReport,processJob,restartReason};
