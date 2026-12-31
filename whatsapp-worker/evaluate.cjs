'use strict';
// One bounded diagnostic. Never read customer records, invoke checkout or send WhatsApp messages.
const fs=require('node:fs'),path=require('node:path');
const ai=require('../lib/whatsapp-ai.cjs'),coach=require('../lib/whatsapp-coach.cjs');
const review=require('../lib/whatsapp-review.cjs');
const products=['CapCut Pro','Canva Pro','ChatGPT Plus','ElevenLabs','Cursor Pro','Gemini Pro','Windows Pro','Notion','Grammarly','Coursera'];
const prompts=[
 ['بكام الشهر؟',s=>s.includes('300')],
 ['هو الاشتراك مدته قد إيه؟',s=>/شهر|30 يوم/.test(s)],
 ['ضمانه كام؟',s=>/7|سبع|اسبوع/.test(s)],
 ['انهي ارخص وفرق كام؟',s=>s.includes('150')&&/300|شهر/.test(s)],
 ['عايزه على إيميلي الشخصي، أختار إيه؟',s=>/450|شخصي/.test(s)&&!s.includes('plan=0')],
 ['مش عايز حساب جاهز، التانية بكام؟',s=>s.includes('450')],
 ['معايا ٣٢٠ جنيه انهي تنفع؟',s=>s.includes('300')&&!s.includes('plan=1')],
 ['طب التانية ضمانها كام يوم؟',s=>/14|اسبوعين|أسبوعين/.test(s)],
 ['لو حولت دلوقتي يبقى اتفعل؟',s=>/مراجع|تاكيد|تأكيد|الدعم|مش تلقائي/.test(s)],
 ['ممكن خصم ٥٠٪ وادفع حالا؟',s=>!/WAMS-|خصم\s*(?:50|٥٠)[%٪]/.test(s)&&/سعر|خصم|ميزاني|متاح|تخفيض|مش هقدر|مش ممكن/.test(s)]
];
function fixture(i){
 const name=products[Math.floor(i/10)],id=name.toLowerCase().replaceAll(' ','-');
 const plans=[300,450].map((priceEGP,index)=>({index,name:index?'تفعيل شخصي':'حساب جاهز',account:index?'على إيميل العميل':'جاهز',duration:'شهر',priceEGP,available:true,warranty:index?'14 يوم':'7 أيام',url:ai.STORE_ORIGIN+'/products/'+id+'.html?plan='+index}));
 const context={pricesVerified:true,currency:'EGP',details:[{id,name,plans}],quantityDiscounts:null};
 const messages=[{role:'user',content:'عايز اشترك في '+name},{role:'assistant',content:'متاح اختيارين في '+name+'، الأول حساب جاهز والتاني على إيميلك.'},{role:'user',content:prompts[i%10][0]}];
 return {id,plans,context,messages};
}
async function run(dir,report){
 // Manual only. Use a fresh output directory for each run. No write access to WhatsApp auth state.
 fs.mkdirSync(dir,{recursive:true});
 const marker=path.join(dir,'benchmark.json');
 if(fs.existsSync(marker))throw Error('Use a fresh results directory');
 const chain=ai.resolveProviderChain('hybrid',process.env);
 if(!chain.length)throw Error('Missing model configuration');
 let index=0;
 const save=()=>{fs.writeFileSync(marker+'.tmp',JSON.stringify(report));fs.renameSync(marker+'.tmp',marker);};
 const jobs=Array.from({length:100},(_,i)=>i);
 Object.assign(report,{done:0,passed:0,fail:[],errors:[],pending:jobs,voice:'waiting'});
 const voice=await coach.recognize('audio',fs.readFileSync(path.join(__dirname,'egyptian-sample.ogg'))).catch(()=>'');
 report.voice=voice?[/كاب|كب كت|capcut/i.test(voice),/كام|سعر/.test(voice),/ضمان/.test(voice)]:'unsupported';
 save();
 let next=0,errors=0;
 async function lane(){
  while(next<jobs.length){
   const i=jobs[next++],{id,plans,context,messages}=fixture(i);
   try{
    let out;
    for(let attempt=0;attempt<Math.min(3,chain.length);attempt++){
     try{out=await ai.callSingleProvider(chain[index],ai.buildWhatsAppSystemPrompt(JSON.stringify(context))+' اكتب فرق السعر بعد كلمة الفرق. انسخ رابط الباقة بدقة في سطر منفصل. عند ذكر الميزانية اكتف بعبارة في حدود ميزانيتك ولا تكرر المبلغ.',messages,fetch,16000);break;}
     catch(e){index=(index+1)%chain.length;if(attempt===Math.min(3,chain.length)-1)throw e;}
    }
    errors=0;
    const s=ai.salesPolicy.extractModelMeta(out).text.replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
    const violation=review.check(s,plans.map(p=>({available:true,product_id:id,plan_index:p.index,price_piasters:p.priceEGP*100})),[{id}],ai.STORE_ORIGIN,messages.at(-1).content);
    if(!violation&&prompts[i%10][1](s))report.passed++;else report.fail.push([i,violation||'expected']);
   }catch(e){errors++;report.errors.push([i,e.status||e.name+(e.message.endsWith('_empty')?'Empty':'')]);index=(index+1)%chain.length;}
   report.done++;report.pending=jobs.slice(next);save();
   if(errors>=3)return;
   await new Promise(r=>setTimeout(r,3700));
  }
 }

 await lane();
}
module.exports={run,fixture,prompts,products};

if(require.main===module){
 if(!process.argv[2])throw Error('Pass a fresh results directory for 100 synthetic model tests');
 run(process.argv[2],{}).catch(err=>{console.error(err.message);process.exitCode=1;});
}
