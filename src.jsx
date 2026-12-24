import React,{memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {quoteCents,videoCapacity,money} from './lib/pricing.mjs';
import {estimatedProgress,progressStage} from './lib/progress.mjs';
import {submissionId,clearSubmissionId} from './lib/submission.mjs';
import {loadDraft,saveDraft,clearDraft} from './lib/draft.mjs';
import {createRoot} from 'react-dom/client';
import StudioCat from './StudioCat.jsx';

const ICON_PATHS={
 plus:<path d="M12 5v14M5 12h14"/>,
 grid:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
 video:<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></>,
 image:<><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/></>,
 lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
 refresh:<><path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></>,
 cloud:<path d="M6 18a4 4 0 0 1-1-8 7 7 0 0 1 13-2 5 5 0 0 1 0 10H6z"/>,
 arrow:<path d="M18 12H6m5-5-5 5 5 5"/>,
 check:<path d="m5 12 4 4L19 6"/>,
 key:<><circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-3-3 3-3m-6 0 3-3"/></>,
 copy:<><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></>,
 sparkle:<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/>,
 reuse:<><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>
};

const Icon=memo(function Icon({name,size=18,className=''}){
 return <svg className={className||undefined} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON_PATHS[name]||ICON_PATHS.plus}</svg>;
});

const brandFor=model=>/seedance/i.test(model)?{logo:'bytedance-color.svg',name:'ByteDance'}:/grok/i.test(model)?{logo:'grok.svg',name:'xAI'}:{logo:'google-color.svg',name:'Google'};
const ModelLogo=memo(function ModelLogo({model,size=28}){
 const b=brandFor(model);
 return <img className="model-logo" src={'/models/'+b.logo} width={size} height={size} alt={b.name} decoding="async"/>;
});

const videoJob=j=>j.payload?.output?.type==='video'||(j.payload?.output?.type!=='image'&&!/nano|banana|seedream|gpt.?image/i.test(j.model||''));
const isActiveStatus=s=>s==='submitting'||s==='queued'||s==='processing';

const PROMPT_PRESETS=[
 {label:'إعلان منتج',text:'لقطة إعلانية سينمائية لزجاجة عطر فاخرة على رخام أبيض، أشعة شمس ذهبية ناعمة وحركة كاميرا دائرية بطيئة'},
 {label:'طبيعة وبحر',text:'شروق الشمس فوق البحر الأبيض المتوسط، أمواج هادئة بضوء ذهبي دافئ وتصوير جوي سلس بزاوية واسعة'},
 {label:'أجواء القاهرة',text:'شارع تاريخي في القاهرة وقت الغروب، إضاءة فوانيس دافئة وحركة كاميرا ناعمة للأمام بتفاصيل سينمائية'},
 {label:'قهوة صباحية',text:'لقطة قريبة لفنجان قهوة ساخن يتصاعد منه البخار بجانب نافذة مطيرة، إضاءة طبيعية ناعمة وعزل خلفية سينمائي'}
];

const MODEL_NOTES={
 '720p':'سريع واقتصادي للتجارب والمشاهد اليومية',
 '1080p':'دقة عالية وتفاصيل أوضح للنشر الاحترافي'
};

const JOURNEY_STEPS=['استلام الطلب','إنشاء الفيديو','جاهز للمشاهدة'];
const PROVIDER_QUOTA_CODES=new Set(['insufficient_credits','model_not_in_plan','daily_limit_reached','plan_expired']);

async function api(action,body,params=''){
 const init={
  method:body?'POST':'GET',
  ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),
  ...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(25000)}:{})
 };
 const r=await fetch('/api/studio?action='+action+params,init);
 const x=await r.json().catch(()=>({}));
 if(!r.ok){const e=Error(x.error||'تعذر إكمال الطلب');e.status=r.status;throw e;}
 return x;
}

// Kick off initial public catalog and quiet session checks before React finishes mounting.
const bootCatalogPromise=typeof window!=='undefined'?api('catalog').catch(e=>({__err:e})):null;
const bootSessionPromise=typeof window!=='undefined'?api('session').catch(e=>({__err:e})):null;

const WaitJourney=memo(function WaitJourney({job}){
 const [now,setNow]=useState(Date.now),[paused,pause]=useState(false);
 useEffect(()=>{
  if(['failed','canceled','succeeded'].includes(job.status))return;
  const tick=()=>{if(!document.hidden)setNow(Date.now());};
  const id=setInterval(tick,1000);
  document.addEventListener('visibilitychange',tick);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick);};
 },[job.status]);
 const percent=estimatedProgress(job,now),done=percent===100;
 if(percent===null)return null;
 const step=done?3:job.status==='processing'?2:1;
 return <section className={'wait-journey '+(done?'done ':'')+(paused?'paused':'')} aria-label="متابعة إنشاء الفيديو"><div className="journey-top"><div><span className="journey-kicker">{done?'فيديوك جاهز':'شوية إبداع بيتجهّز'}</span><h3>{progressStage(job)}</h3></div><div className="journey-percent"><b>{percent}<span>%</span></b><small>{done?'جاهز للمشاهدة':'تقدّم تقديري'}</small></div></div><div className="journey-track" role="progressbar" aria-label="التقدم التقديري لإنشاء الفيديو" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}><i aria-hidden="true"/></span></div>{!done&&<StudioCat paused={paused} stage={job.status}/>}<div className="journey-steps">{JOURNEY_STEPS.map((label,i)=><span key={label} className={i<step?'reached':i===step?'next':''}><i>{i<step?<Icon name="check" size={11}/>:i+1}</i>{label}</span>)}</div><div className="journey-note"><p>{done?'الفيديو جاهز! تقدر تشوفه وتنزّله من تحت.':'النسبة تقديرية وليست قياسًا مباشرًا من النموذج. هنوصل 100% لما الفيديو يبقى جاهز فعلًا. تقدر تقفل الموقع وترجع له في أي وقت.'}</p>{!done&&<button type="button" onClick={()=>pause(x=>!x)}>{paused?'تشغيل الحركة':'إيقاف الحركة'}</button>}</div></section>;
});

const StudioHero=memo(function StudioHero(){
 return <section className="intro"><span className="eyebrow"><span className="hero-live-dot" aria-hidden="true"/>MASTER / VIDEO STUDIO</span><h1>فكرتك تستاهل <em>فيديو.</em></h1><p>اكتب المشهد، اختار النموذج، واستلم الفيديو في مكتبتك. كل أدواتك في مكان واحد.</p><div className="intro-notes"><span><Icon name="check" size={14}/> تكلفة واضحة قبل البدء</span><span><Icon name="lock" size={14}/> مكتبة خاصة بك</span></div><div className="hero-art" aria-hidden="true"><div className="hero-screen"><div className="hero-play"><Icon name="video" size={27}/></div><div className="hero-screen-bar"/></div><div className="hero-chip"><Icon name="check" size={14}/> من فكرة لفيديو</div></div></section>;
});

const modelLabel=m=>!m?'اختار نموذج':m.resolution&&m.display_name?.includes(m.resolution)?m.display_name:`${m.display_name} · ${m.resolution}`;
const SHOWCASE_PROMPT='شروق الشمس فوق البحر الأبيض المتوسط، ضوء طبيعي ذهبي وحركة أمواج هادئة وتصوير سينمائي سلس بزاوية واسعة';

const StatsBar=memo(function StatsBar({account,capacity,selected,duration,modelCount}){
 return <><div className="stats"><div><span className="metric-icon"><Icon name="key"/></span><small>رصيدك المتاح</small><strong>{account?<bdi dir="ltr">{money(account.balance_cents)}</bdi>:'—'}</strong></div><div><span className="metric-icon"><Icon name="video"/></span><small>فيديوهات بالإعدادات الحالية</small><strong>{capacity??'—'} <span className="stat-sub">{selected?<><bdi dir="ltr">{modelLabel(selected)}</bdi> · {duration} ثوانٍ</>:<>اختار نموذج · {duration} ثوانٍ</>}</span></strong></div><div><span className="metric-icon"><Icon name="grid"/></span><small>نماذج الفيديو</small><strong>{modelCount||'—'} <span className="stat-sub">خيار جودة متاح</span></strong></div></div><div className="storagebar"><span><Icon name="cloud" size={16}/> <bdi dir="ltr">{(account?.storage_used/1048576||0).toFixed(1)} / 500</bdi> ميجابايت لمساحتك</span><span>دخول محفوظ · طلباتك تكمل حتى لو قفلت الموقع</span></div></>;
});

const ModelCards=memo(function ModelCards({list,selectedId,duration,account,catalogStale,modelsReady,onSelect}){
 return <section className="models-section" aria-label="نماذج إنشاء الفيديو"><div className="sectionhead"><div><h2>اختار نموذجك</h2><p>كل نموذج له أسلوبه وجودته. اختار المناسب لفكرتك وميزانيتك.</p></div><span>{!modelsReady?'جارٍ تحميل النماذج…':catalogStale?'القائمة المحفوظة':'خيارات الجودة المتاحة'}</span></div><div className="model-cards" role="group" aria-label="اختيار نموذج الفيديو">{!modelsReady&&!list.length?<><div className="model-card model-skeleton" aria-hidden="true"><span className="sk-avatar"/><div className="sk-lines"><span className="sk-line lg"/><span className="sk-line md"/><span className="sk-line sm"/></div></div><div className="model-card model-skeleton" aria-hidden="true"><span className="sk-avatar"/><div className="sk-lines"><span className="sk-line lg"/><span className="sk-line md"/><span className="sk-line sm"/></div></div></>:list.map(m=>{const isSelected=selectedId===m.model_id;const cardDuration=isSelected?duration:m.duration_default;const cardCost=quoteCents(m,cardDuration);const canAfford=account&&cardCost!==null&&account.balance_cents>=cardCost;const note=MODEL_NOTES[m.resolution]||'جودة متوازنة لإنشاء الفيديو';return <button type="button" key={m.model_id} aria-pressed={isSelected} className={'model-card '+(isSelected?'selected':'')} onClick={()=>onSelect(m.model_id)}><div className="model-card-main"><ModelLogo model={m.api_name} size={38}/><span className="model-card-text"><b><bdi dir="ltr">{m.display_name}</bdi></b><small><bdi dir="ltr">{brandFor(m.api_name).name}</bdi> <span className="model-quality"><bdi dir="ltr">{m.resolution}</bdi></span>{m.start_image_supported&&<span className="model-feature-pill">صورة لفيديو</span>}</small><span className="model-note">{note}</span></span></div><div className="model-card-price"><span className="card-rate"><bdi dir="ltr">{money(cardCost)}</bdi> <span className="card-rate-meta">{cardDuration} ثوانٍ · <bdi dir="ltr">{m.resolution}</bdi></span></span>{account&&<span className={'card-budget '+(canAfford?'affordable':'unaffordable')}>{cardCost===null?'السعر غير متاح':canAfford?`يكفي ${videoCapacity(account.balance_cents,cardCost)} فيديو`:'رصيدك لا يكفي'}</span>}</div>{isSelected&&<span className="model-check"><Icon name="check" size={12}/></span>}</button>;})}</div></section>;
});

const PreviewSidebar=memo(function PreviewSidebar({onTryPrompt}){
 return <div className="rightcol"><div className="preview-card"><div className="preview-head"><span><Icon name="video"/> من الاستوديو</span><span className="sample-label">مشهد مقترح</span></div><div className="preview-stage"><img src="/ocean-preview.svg" width="640" height="360" alt="معاينة مشهد شروق الشمس على البحر من استوديو ماستر" decoding="async"/><div className="preview-stage-overlay"><span className="preview-stage-badge"><bdi dir="ltr">Veo 3.1 · 720p / 1080p</bdi></span><button type="button" className="preview-try-btn" onClick={()=>onTryPrompt(SHOWCASE_PROMPT)}><Icon name="sparkle" size={15}/> جرّب وصف هذا المشهد</button></div></div><div className="preview-caption"><div><h3>شوف الفكرة لما تبقى فيديو.</h3><p>شروق على البحر، ضوء طبيعي وحركة هادئة.</p></div><span><bdi dir="ltr">720p</bdi><br/><small><bdi dir="ltr">Veo 3.1</bdi></small></span></div></div><div className="workflow-card"><h3>من الفكرة للنتيجة</h3><ol><li><span>01</span><div><b>صف المشهد</b><p>اكتب التفاصيل اللي عايز تشوفها أو اختار فكرة جاهزة.</p></div></li><li><span>02</span><div><b>اضبط اختياراتك</b><p>النموذج والمقاس والجودة المناسبة لميزانيتك.</p></div></li><li><span>03</span><div><b>استلم عملك</b><p>تابع التقدم واحفظ النتيجة في مكتبتك الخاصة.</p></div></li></ol></div><div className="account user-help"><h3>كل حاجة واضحة من البداية</h3><div><Icon name="check"/><p><b>رصيدك تحت سيطرتك</b><span>كل فيديو له تكلفته حسب النموذج والجودة والمدة. عدد الفيديوهات المعروض مرتبط بإعداداتك الحالية، وليس عددًا ثابتًا لكل النماذج.</span></p></div><div><Icon name="cloud"/><p><b>كمّل يومك عادي</b><span>الفيديو بيكمل ويتحفظ حتى لو قفلت الموقع.</span></p></div><div><Icon name="lock"/><p><b>فيديوهاتك ليك</b><span>هتلاقيها في «فيديوهاتي» لما ترجع بنفس الكود.</span></p></div></div></div>;
});

const JobCard=memo(function JobCard({j,busy,onUpdate,onCopy,onReuse}){
 const statusText=({submitting:'مسجّل في قائمة الانتظار — يبدأ تلقائيًا',queued:'في الانتظار',processing:'جارٍ التوليد',succeeded:'اكتمل',failed:j.refunded?'فشل — تم رد الرصيد':'فشل التوليد',canceled:j.refunded?'ملغي — تم رد الرصيد':'تم إلغاء الطلب'})[j.status]||j.status;
 const errCode=j.error?.code;
 const errMessage=PROVIDER_QUOTA_CODES.has(errCode)?'رصيد أو خطة مزوّد التوليد غير كافية لهذا النموذج حاليًا. جرّب بعد توفر رصيد لدى الخدمة أو اختار نموذجًا آخر.':errCode==='content_policy'?'لم يُقبل الوصف أو الصورة بسبب سياسة المحتوى. عدّل الوصف وتجنب العناصر الحساسة وجرّب مرة أخرى.':errCode==='account_under_review'?'أحد حسابات مزوّد التوليد قيد المراجعة المؤقتة حاليًا. يمكنك إعادة المحاولة فورًا.':'تعذّر إنشاء الفيديو. جرّب نموذجًا أو وصفًا آخر بعد مراجعة الحالة.';
 return <article className="job"><div className="sectionhead"><strong className="job-model"><ModelLogo model={j.model} size={23}/><bdi dir="ltr">{j.model}</bdi></strong><span className={"job-status status-"+j.status}>{statusText}</span></div>{!['failed','canceled'].includes(j.status)&&<WaitJourney job={j}/>}<p className="job-prompt">{j.prompt}</p>{(j.error||['failed','canceled'].includes(j.status))&&<p className="error">{errMessage}{j.refunded?' تكلفة المحاولة رجعت لرصيدك بالكامل.':' لو حالة الرصيد غير واضحة، تواصل مع الدعم برقم الطلب.'}</p>}{j.output?.url&&<video src={j.output.url} controls preload="metadata" playsInline/>}<div className="job-actions">{j.output?.url&&<a className="job-download" href={j.output.url} target="_blank" rel="noreferrer">فتح الفيديو وتنزيله ↗</a>}{j.status!=='failed'&&j.status!=='canceled'&&<button type="button" disabled={busy} onClick={()=>onUpdate(j.id)}>↻ تحديث الحالة</button>}{j.prompt&&<button type="button" className="job-secondary-btn" onClick={()=>onCopy(j.prompt)}><Icon name="copy" size={14}/> نسخ الوصف</button>}{j.prompt&&<button type="button" className="job-secondary-btn" onClick={()=>onReuse(j)}><Icon name="reuse" size={14}/> إعادة الاستخدام</button>}</div><p className="job-archive-note"><small>{j.stored?'☁ محفوظ سحابيًا':j.status==='succeeded'?'نتيجة جاهزة. الحفظ السحابي قد يتطلب تحديثًا.':'الطلب محفوظ على السيرفر ويكمل حتى بعد إغلاق الموقع'}</small></p><details className="job-details"><summary>تفاصيل الطلب</summary><small>رقم الطلب: <span dir="ltr">{j.id}</span></small><small>التكلفة: <bdi dir="ltr">{money(j.cost_cents)}</bdi></small>{j.created_at&&<small>تاريخ الإنشاء: {new Date(j.created_at).toLocaleString('ar-EG')}</small>}</details></article>;
});

function App(){
 const initialDraft=useRef(null);
 if(initialDraft.current===null)initialDraft.current=loadDraft()||{};
 const saved=initialDraft.current;
 const [account,A]=useState(null),[models,M]=useState([]),[modelsReady,MR]=useState(false),[model,S]=useState(saved.model||''),[prompt,P]=useState(saved.prompt||''),[ratio,R]=useState(saved.ratio||'landscape'),[duration,D]=useState(saved.duration||8),[image,I]=useState(saved.imageUrl||''),[imageMode,IM]=useState(!!saved.imageMode),[fileName,FN]=useState(''),[imageInfo,II]=useState(''),[uploading,UP]=useState(false),[dragging,DG]=useState(false),[jobs,J]=useState([]),[jobFilter,JF]=useState('all'),[error,E]=useState(''),[toast,Toast]=useState(''),[busy,B]=useState(false),[refreshing,RF]=useState(false),[code,C]=useState(''),[tab,U]=useState('create'),[login,Q]=useState(false),[ready,Ready]=useState(false),[catalogStale,CS]=useState(false),[online,Online]=useState(()=>typeof navigator==='undefined'||navigator.onLine!==false);
 const submitting=useRef(false),refreshingRef=useRef(false),loadingModelsRef=useRef(false),toastTimer=useRef(null);

 const list=useMemo(()=>models.filter(m=>m.media_type==='video'),[models]);
 const selected=useMemo(()=>list.find(m=>m.model_id===model),[list,model]);
 const cost=quoteCents(selected,duration);
 const capacity=videoCapacity(account?.balance_cents,cost);
 const standardCost=useMemo(()=>quoteCents(list.find(m=>m.api_name==='veo-3.1'&&m.resolution==='720p'),8),[list]);
 const videoModelCount=useMemo(()=>new Set(list.map(m=>m.model_id)).size,[list]);
 const active=useMemo(()=>jobs.filter(j=>isActiveStatus(j.status)),[jobs]);
 const filteredJobs=useMemo(()=>{
  if(jobFilter==='all')return jobs;
  if(jobFilter==='active')return jobs.filter(j=>isActiveStatus(j.status));
  if(jobFilter==='succeeded')return jobs.filter(j=>j.status==='succeeded');
  return jobs.filter(j=>j.status==='failed'||j.status==='canceled');
 },[jobs,jobFilter]);

 const notify=useCallback(msg=>{
  if(toastTimer.current)clearTimeout(toastTimer.current);
  Toast(msg);
  toastTimer.current=setTimeout(()=>Toast(''),2800);
 },[]);

 const refresh=useCallback(async(resume=false,bootPayload=null)=>{
  if(refreshingRef.current&&!bootPayload)return;
  refreshingRef.current=true;
  if(!bootPayload)RF(true);
  try{
   const a=bootPayload||await api('session');
   if(a?.__err)throw a.__err;
   if(a?.authenticated===false){A(null);J([]);return;}
   A(a);
   const vj=(a.jobs||[]).filter(videoJob);
   J(vj);
   if(resume&&vj.some(j=>isActiveStatus(j.status)))U('jobs');
  }catch(e){
   if(e.status===401){A(null);J([]);}
   else E('الاتصال انقطع مؤقتًا. حسابك محفوظ؛ جرّب التحديث.');
  }finally{
   Ready(true);
   refreshingRef.current=false;
   RF(false);
  }
 },[]);

 const loadModels=useCallback(async(bootPayload=null)=>{
  if(loadingModelsRef.current&&!bootPayload)return;
  loadingModelsRef.current=true;
  try{
   const x=bootPayload||await api('catalog');
   if(x?.__err)throw x.__err;
   M(x.models||[]);
   CS(!!x.stale);
   if(x.stale)E('بنستعرض آخر قائمة محفوظة للنماذج. إنشاء فيديو جديد هيتاح لما يرجع اتصال مزوّد التوليد.');
   else E('');
  }catch{
   CS(true);
   E('تعذّر تحميل النماذج حاليًا. فيديوهاتك السابقة محفوظة.');
  }finally{
   MR(true);
   loadingModelsRef.current=false;
  }
 },[]);

 useEffect(()=>{
  (async()=>{
   const [catRes,sesRes]=await Promise.all([bootCatalogPromise||api('catalog').catch(e=>({__err:e})),bootSessionPromise||api('session').catch(e=>({__err:e}))]);
   await Promise.all([loadModels(catRes),refresh(true,sesRes)]);
  })();
  return()=>{if(toastTimer.current)clearTimeout(toastTimer.current);};
 },[loadModels,refresh]);

 useEffect(()=>{if(!catalogStale)return;const timer=setInterval(()=>{if(!document.hidden)loadModels()},90000);return()=>clearInterval(timer)},[catalogStale,loadModels]);
 useEffect(()=>{if(list.length&&!list.some(m=>m.model_id===model))S(list[0].model_id)},[list,model]);
 useEffect(()=>{
  if(!selected)return;
  if(!selected.start_image_supported){IM(false);I('');FN('');II('');}
  if(Array.isArray(selected.duration_options)&&!selected.duration_options.includes(duration))D(selected.duration_default||8);
  if(Array.isArray(selected.aspect_ratios)&&!selected.aspect_ratios.includes(ratio))R(selected.aspect_ratios[0]);
 },[selected,duration,ratio]);

 // Save prompt and controls between refreshes or browser restarts. Uploaded
 // frames are deliberately excluded from browser storage.
 useEffect(()=>{
  const timer=setTimeout(()=>saveDraft({prompt,model,ratio,duration,imageMode,image}),450);
  return()=>clearTimeout(timer);
 },[prompt,model,ratio,duration,imageMode,image]);

 useEffect(()=>{
  const offline=()=>Online(false);
  const reconnect=()=>{Online(true);loadModels();refresh();};
  window.addEventListener('offline',offline);window.addEventListener('online',reconnect);
  return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',reconnect);}
 },[loadModels,refresh]);

 useEffect(()=>{
  if(!login)return;
  const onKey=e=>{if(e.key==='Escape')Q(false);};
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[login]);

 // The background worker polls the supplier. Browsers refresh the account once,
 // only while a pending job is visible, instead of requesting every job separately.
 useEffect(()=>{
  if(!active.length)return;
  let inFlight=false,disposed=false;
  async function sync(){
   if(disposed||document.hidden||inFlight)return;
   inFlight=true;
   try{
    const a=await api('account');
    if(!disposed){A(a);J((a.jobs||[]).filter(videoJob));}
   }catch(e){
    if(!disposed&&e.status===401){A(null);J([]);}
    else if(!disposed){E('الاتصال انقطع مؤقتًا؛ طلبك محفوظ وبيكمل في الخلفية.');}
   }finally{inFlight=false;}
  }
  const first=setTimeout(sync,10000);
  const timer=setInterval(sync,30000);
  document.addEventListener('visibilitychange',sync);
  return()=>{disposed=true;clearTimeout(first);clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
 },[active.length]);

 async function activate(e){
  e.preventDefault();
  const normalized=String(code||'').replace(/\s+/g,'').toUpperCase();
  if(!/^MF-[A-F0-9]{6}-[A-F0-9]{6}-[A-F0-9]{6}$/.test(normalized)){
   E('صيغة الكود غير مكتملة — يجب أن تكون على شكل MF-XXXXXX-XXXXXX-XXXXXX');
   return;
  }
  B(true);E('');
  try{
   const x=await api('login',{code:normalized});
   A(x);
   const vj=(x.jobs||[]).filter(videoJob);
   J(vj);
   C('');Q(false);
   notify('تم تفعيل الكود بنجاح');
   if(vj.some(j=>isActiveStatus(j.status)))U('jobs');
  }catch(e){E(e.message);}finally{B(false);}
 }

 async function processImageFile(file){
  if(!file)return;
  E('');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){E('اختار صورة JPG أو PNG أو WebP');return;}
  if(file.size>20*1024*1024){E('الصورة كبيرة جدًا. اختار صورة أقل من 20 ميجابايت');return;}
  UP(true);
  try{
   const bitmap=await createImageBitmap(file);
   const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));
   canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   bitmap.close();
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.86));
   if(!blob||blob.size>3*1024*1024)throw Error('تعذر تجهيز الصورة. جرّب صورة أصغر');
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
   I(data);FN(file.name);II(`${canvas.width}×${canvas.height} · ${Math.round(blob.size/1024)} KB`);IM(true);
   notify('تم تجهيز صورة البداية');
  }catch(e){E(e.message||'تعذر قراءة الصورة؛ جرّب صورة أخرى');}finally{UP(false);}
 }

 function chooseImage(event){const file=event.target.files?.[0];event.target.value='';processImageFile(file);}
 function onDropImage(event){event.preventDefault();DG(false);const file=event.dataTransfer?.files?.[0];processImageFile(file);}

 async function generate(e){
  e.preventDefault();
  if(!online){E('أنت غير متصل بالإنترنت. مسودتك محفوظة على الجهاز، وارجع أرسل لما الاتصال يرجع.');return;}
  if(catalogStale){E('النماذج مش متزامنة مع مزوّد التوليد؛ حدث الصفحة الأول.');return;}
  if(!account){Q(true);return;}
  if(uploading||(imageMode&&!image)||submitting.current)return;
  submitting.current=true;B(true);E('');
  try{
   const input={model_id:model,prompt,duration,ratio,image:imageMode?image:'',creation_mode:imageMode?'image':'text'};
   // Reuse the same UUID if the previous network response was lost.
   const id=await submissionId(input);
   const x=await api('generate',{id,...input});
   clearSubmissionId();
   J(old=>[x,...old.filter(j=>j.id!==x.id)]);
   U('jobs');window.scrollTo({top:0,behavior:'smooth'});
   notify('تم استلام طلب الفيديو وبدأ التجهيز');
   await refresh();
  }catch(e){
   // Definitive validation failures did not reserve a video.
   if([400,401,402,403].includes(e.status))clearSubmissionId();
   E(e.message+' — لو الاتصال انقطع، تأكد من «فيديوهاتي» أولًا. إعادة إرسال نفس البيانات هتستخدم رقم الطلب السابق لحماية رصيدك.');
   await refresh();
  }finally{B(false);submitting.current=false;}
 }

 async function logout(){await api('logout',{});clearSubmissionId();clearDraft();P('');I('');FN('');II('');IM(false);A(null);J([]);notify('تم تسجيل الخروج');}
 const updateJob=useCallback(async id=>{B(true);E('');try{await api('status',null,'&id='+id);await refresh();notify('تم تحديث حالة الطلب');}catch(e){E(e.message);}finally{B(false);}},[refresh,notify]);
 const copyPrompt=useCallback(async text=>{try{await navigator.clipboard.writeText(text);notify('تم نسخ الوصف');}catch{E('تعذر النسخ التلقائي؛ يمكنك النسخ يدويًا.');}},[notify]);
 const reuseJob=useCallback(job=>{P(job.prompt||'');U('create');window.scrollTo({top:0,behavior:'smooth'});notify('تم نسخ الوصف للمحرر');},[notify]);
 const tryShowcasePrompt=useCallback(text=>{P(text);notify('تم تجهيز وصف مشهد الشروق في المحرر');document.querySelector('.workspace textarea')?.focus();},[notify]);
 const handleRefresh=useCallback(()=>{refresh();loadModels();},[refresh,loadModels]);
 const handlePromptKeyDown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.currentTarget.form?.requestSubmit();}};

 const submitLabel=!online?'اتصل بالإنترنت لإرسال الفيديو':!modelsReady?'جارٍ تحميل النماذج…':catalogStale?'جاري استعادة اتصال النماذج…':uploading?'جارٍ تجهيز الصورة…':imageMode&&!image?'ارفع صورة البداية أولًا':busy?'جارٍ الإرسال…':cost===null?'السعر غير متاح حاليًا':!account?'ادخل بكودك وابدأ':cost>account.balance_cents?'الرصيد لا يكفي لهذا النموذج':active.length?'انتظر اكتمال طلبك الحالي':'إنشاء الفيديو';

 return <div className="shell"><aside><a className="brand" href="/" aria-label="ماستر فلو — الرئيسية"><img src="/logo.svg" width="44" height="44" alt=""/><span>MASTER<span className="brandflow">FLOW STUDIO</span></span></a><p className="navlabel">مساحة العمل</p><button type="button" className={tab==='create'?'nav active':'nav'} onClick={()=>U('create')}><Icon name="plus"/> فيديو جديد</button><button type="button" className={tab==='jobs'?'nav active':'nav'} onClick={()=>U('jobs')}><Icon name="grid"/> فيديوهاتي <b>{jobs.length}</b></button><div className="asidefoot"><span className="dot"/> متاح للجميع<br/><small>ادخل بكودك. وابدأ الإبداع.</small></div></aside><main><header><span>الاستوديو / <strong>{tab==='create'?'إنشاء فيديو':'فيديوهاتي'}</strong></span><div className="headeractions">{account?<><span>{account.label}</span><button type="button" className="code-switch-shortcut" onClick={()=>{E('');Q(true)}}><Icon name="key" size={15}/> كود آخر</button><button type="button" onClick={logout}>خروج</button></>:<button type="button" onClick={()=>{E('');Q(true)}}><Icon name="key"/> {ready?'إدخال الكود':'استعادة الحساب…'}</button>}<button type="button" className={refreshing?'refreshing':''} onClick={handleRefresh} disabled={refreshing}><Icon name="refresh" className={refreshing?'spin':''}/> تحديث</button></div></header><StudioHero/><StatsBar account={account} capacity={capacity} selected={selected} duration={duration} modelCount={videoModelCount}/><section className="code-access-panel" id="code-access" aria-labelledby="code-access-title"><div className="code-access-panel-heading"><span className="code-access-panel-icon"><Icon name="key" size={22}/></span><div><div className="code-access-badges"><span className="code-access-eyebrow">مكان تفعيل الأكواد</span>{!account&&<span className="code-access-trial-pill">تجربة مجانية</span>}</div><h2 id="code-access-title">{account?'عندك كود جديد؟ فعّله هنا':'هنا مكان إدخال كود الفيديوهات'}</h2><p>{account?'حتى لو فعّلت كود قبل كده، تقدر تدخل كود تاني من هنا مباشرة.':<>معاك كود من <bdi dir="ltr">MASTER STORE</bdi>؟ اكتبه مرة واحدة للوصول لرصيدك وفيديوهاتك، من غير إنشاء حساب جديد.</>}</p></div></div><form className="code-access-form" onSubmit={activate}><label htmlFor="studio-code-input">كود التفعيل</label><div className="code-access-fields"><input id="studio-code-input" type="text" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="MF-XXXXXX-XXXXXX-XXXXXX" value={code} onChange={e=>{C(e.target.value);if(error)E('')}} dir="ltr" aria-describedby="code-access-help"/><button type="submit" disabled={busy}><Icon name="check" size={17}/>{busy?'جارٍ التحقق…':account?'تفعيل كود آخر':'تفعيل الكود'}</button></div><small id="code-access-help">{account?'كل كود له رصيده وفيديوهاته المستقلة. تقدر ترجع لكودك الأول في أي وقت؛ فيديوهاتك القديمة مش هتتمسح.':'دخولك هيفضل محفوظ على الجهاز تلقائيًا. احتفظ بالكود علشان تفتح نفس الحساب على أي جهاز.'}</small></form></section>{!online&&<div role="status" className="network-banner"><Icon name="cloud" size={18}/><span><b>أنت غير متصل بالإنترنت</b> — هنحتفظ بوصف الفيديو وإعداداته على جهازك. التوليد هيحتاج اتصال لما ترجع.</span></div>}{error&&<div role="alert" className="error error-dismissible"><span>{error}</span><button type="button" className="error-close" aria-label="إغلاق التنبيه" onClick={()=>E('')}>×</button></div>}
 {tab==='create'?<><ModelCards list={list} selectedId={selected?.model_id} duration={duration} account={account} catalogStale={catalogStale} modelsReady={modelsReady} onSelect={S}/><div className="workspace"><form onSubmit={generate}><div className="sectionhead"><h2>جهّز الفيديو بتاعك</h2><span className="step-tag">إعدادات المشروع</span></div><div className="creation-modes" role="group" aria-label="طريقة إنشاء الفيديو"><button type="button" aria-pressed={!imageMode} className={!imageMode?'selected':''} onClick={()=>IM(false)}><Icon name="video"/>وصف لفيديو</button><button type="button" aria-pressed={imageMode} className={imageMode?'selected':''} disabled={!selected?.start_image_supported} onClick={()=>IM(true)}><Icon name="image"/>صورة لفيديو</button></div>{imageMode&&selected?.start_image_supported&&<section className="upload-section" aria-label="صورة البداية للفيديو">{image?<div className="reference-preview"><img src={image} alt="معاينة صورة البداية" onError={()=>{if(!image.startsWith('data:'))E('تعذر تحميل الصورة من الرابط — تأكد أنه رابط صورة HTTPS مباشر وصالح.')}}/><div><b>{fileName||'صورة البداية جاهزة'}</b><span>{imageInfo?`جاهزة للتوليد (${imageInfo})`:'هنحرّك الصورة حسب وصفك'}</span><button type="button" onClick={()=>{I('');FN('');II('')}}>إزالة الصورة</button></div></div>:<label className={'upload-dropzone '+(uploading?'preparing ':'')+(dragging?'dragging':'')} onDragOver={e=>{e.preventDefault();DG(true)}} onDragLeave={()=>DG(false)} onDrop={onDropImage}><Icon name="image" size={30}/><b>{uploading?'بنجهّز صورتك…':dragging?'سيب الصورة هنا لرفعها فورًا':'اسحب صورة هنا أو اضغط لرفعها من جهازك'}</b><span><bdi dir="ltr">JPG · PNG · WebP</bdi> — تجهيز تلقائي للمقاس المناسب</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} disabled={uploading} aria-label="رفع صورة البداية من الجهاز"/></label>}<details className="image-link-alternative"><summary>أو استخدم رابط صورة</summary><input type="url" value={image.startsWith('data:')?'':image} onChange={e=>{I(e.target.value);FN('');II('')}} placeholder="https://…" dir="ltr" aria-label="رابط صورة البداية"/></details><p>اختار صورة واضحة، وبعدها اكتب الحركة اللي عايزها في الفيديو.</p></section>}<div className="prompt-presets" aria-label="أفكار جاهزة للوصف"><span className="presets-label"><Icon name="sparkle" size={13}/> أفكار جاهزة:</span>{PROMPT_PRESETS.map(p=><button key={p.label} type="button" className="preset-chip" onClick={()=>{P(p.text);notify('تم تطبيق فكرة: '+p.label)}}>{p.label}</button>)}</div><label>{imageMode?'وصف الحركة في الفيديو':'وصف المشهد'}<textarea value={prompt} onChange={e=>P(e.target.value)} onKeyDown={handlePromptKeyDown} maxLength={selected?.prompt_max||4000} required placeholder={imageMode?'مثال: حرّك الكاميرا ببطء للأمام، حركة طبيعية خفيفة وإضاءة صباحية ناعمة…':'مثال: لقطة قريبة لفنجان قهوة على مكتب بجوار النافذة، إضاءة صباحية طبيعية وحركة كاميرا بطيئة…'}/></label><div className="prompt-meta"><span className="kbd-hint">للإرسال السريع: <kbd dir="ltr">Ctrl + Enter</kbd></span><span className="counter">{prompt.length} / {selected?.prompt_max||4000}</span></div><div className="draft-toolbar"><span><Icon name="check" size={13}/> مسودتك بتتحفظ تلقائيًا على الجهاز</span><button type="button" onClick={()=>{clearDraft();P('');I('');FN('');II('');IM(false);notify('تم مسح المسودة')}}>مسح المسودة</button></div><label><span className="selected-model-label"><ModelLogo model={selected?.api_name||'veo'} size={20}/> النموذج والجودة</span><select value={model} onChange={e=>S(e.target.value)}>{!list.length?<option value="">جارٍ تحميل النماذج…</option>:list.map(m=><option key={m.model_id} value={m.model_id}>{modelLabel(m)}</option>)}</select></label><div className="row"><label>مقاس العمل<select value={ratio} onChange={e=>R(e.target.value)}>{(selected?.aspect_ratios||['landscape','portrait']).map(v=><option key={v} value={v}>{v==='landscape'?'أفقي 16:9':'رأسي 9:16'}</option>)}</select></label><label>المدة<select value={duration} onChange={e=>D(Number(e.target.value))}>{(selected?.duration_options||[8]).map(d=><option key={d} value={d}>{d} ثوانٍ</option>)}</select></label></div><div className="cost"><span>تكلفة الفيديو من رصيدك</span><b><bdi dir="ltr">{money(cost)}</bdi></b></div><div className="consumption-box" aria-live="polite"><div><span>عدد الفيديوهات برصيدك الحالي</span><b>{capacity===null?'سجّل الدخول لمعرفة العدد':`${capacity} فيديو`}</b></div>{account&&cost!==null&&<div><span>الرصيد بعد إنشاء فيديو واحد</span><b>{cost>account.balance_cents?'الرصيد غير كافٍ':<bdi dir="ltr">{money(account.balance_cents-cost)}</bdi>}</b></div>}<p>العدد بيتغير مع النموذج والجودة والمدة. {standardCost!==null&&<>مثال: رصيد <bdi dir="ltr">{money(30)}</bdi> يكفي {videoCapacity(30,standardCost)} فيديو <bdi dir="ltr">Veo 720p</bdi>، مدة 8 ثوانٍ للفيديو، بسعر <bdi dir="ltr">{money(standardCost)}</bdi> الحالي.</>}</p>{account&&cost!==null&&cost>account.balance_cents&&<div className="budget-warning">اختار نموذجًا أو جودة أقل تكلفة؛ الإعدادات دي تتجاوز رصيدك.</div>}</div><p className="hint">هتعرف تكلفة الفيديو قبل ما تبدأ. ولو الطلب فشل، تكلفته بترجع لرصيدك تلقائيًا.</p><button className="generate" disabled={busy||uploading||!online||catalogStale||!modelsReady||(imageMode&&!image)||!ready||!selected||cost===null||(!!account&&(cost>account.balance_cents||active.length>0))}>{submitLabel}</button></form><PreviewSidebar onTryPrompt={tryShowcasePrompt}/></div></>:<section className="jobsection"><div className="sectionhead"><h2>فيديوهاتي</h2><span>كل فيديوهاتك محفوظة في مكان واحد</span></div><div className="resume-note"><Icon name="cloud"/><div><b>تقدر تقفل الموقع وتكمّل يومك.</b><p>طلبك يكمل ويتحفظ تلقائيًا. لما ترجع هتلاقي نفس الحساب وآخر حالة للطلب.</p></div></div>{account&&jobs.length>1&&<div className="job-filters" role="tablist" aria-label="تصفية الفيديوهات">{[['all','الكل',jobs.length],['active','قيد التنفيذ',active.length],['succeeded','مكتمل',jobs.filter(j=>j.status==='succeeded').length],['failed','فشل / ملغي',jobs.filter(j=>j.status==='failed'||j.status==='canceled').length]].map(([k,lbl,cnt])=><button key={k} type="button" role="tab" aria-selected={jobFilter===k} className={jobFilter===k?'active':''} onClick={()=>JF(k)}>{lbl} <b>{cnt}</b></button>)}</div>}{!account?<div className="empty"><h3>ادخل بكودك لعرض فيديوهاتك</h3><button type="button" onClick={()=>Q(true)}>تفعيل الكود</button></div>:!jobs.length?<div className="empty">✦<h3>أول فكرة مستنياك</h3><p>أنشئ أول فيديو، وتابع تقدمه واستلمه هنا.</p><button type="button" onClick={()=>U('create')}>فيديو جديد</button></div>:!filteredJobs.length?<div className="empty"><h3>لا توجد فيديوهات في هذا القسم</h3><button type="button" onClick={()=>JF('all')}>عرض كل الفيديوهات</button></div>:filteredJobs.map(j=><JobCard key={j.id} j={j} busy={busy} onUpdate={updateJob} onCopy={copyPrompt} onReuse={reuseJob}/>)}</section>}<footer>MASTER FLOW STUDIO <span>مساحتك لإنشاء الفيديو · مقدّم من <bdi dir="ltr">MASTER STORE</bdi></span></footer></main><nav className="mobile-bottom-nav" aria-label="التنقل الرئيسي"><button type="button" className={tab==='create'?'selected':''} onClick={()=>{U('create');window.scrollTo({top:0,behavior:'smooth'})}}><Icon name="plus" size={20}/><span>فيديو جديد</span></button><button type="button" className={tab==='jobs'?'selected':''} onClick={()=>{U('jobs');window.scrollTo({top:0,behavior:'smooth'})}}><span className="mobile-library-icon"><Icon name="grid" size={20}/>{active.length>0&&<i/>}</span><span>فيديوهاتي {jobs.length>0&&<b>{jobs.length}</b>}</span></button></nav>{toast&&<div className="studio-toast" role="status" aria-live="polite"><Icon name="check" size={15}/> {toast}</div>}{login&&<div className="modal" role="dialog" aria-modal="true" aria-labelledby="login-title" onClick={e=>{if(e.target===e.currentTarget)Q(false)}}><form onSubmit={activate}><button type="button" className="close" aria-label="إغلاق" onClick={()=>Q(false)}>×</button><span className="eyebrow">MASTER / ACCESS</span><h2 id="login-title">{account?'استخدم كود تاني':'ادخل بكودك، وبس.'}</h2><p>{account?'اكتب الكود الجديد علشان تفتح حسابه. حسابك القديم وفيديوهاته هيفضلوا محفوظين، وكل كود له رصيد مستقل.':'من غير إيميل أو كلمة مرور. أدخل كودك مرة واحدة وهيفضل محفوظ تلقائيًا على جهازك.'}</p><label>كود الدخول<input autoFocus required autoComplete="on" autoCapitalize="characters" spellCheck={false} value={code} onChange={e=>{C(e.target.value);if(error)E('')}} placeholder="MF-XXXXXX-XXXXXX-XXXXXX" dir="ltr"/></label>{error&&<p className="error">{error}</p>}<button className="generate" disabled={busy}>{busy?'جارٍ التحقق…':account?'تفعيل الكود الجديد':'دخول إلى حسابي'}</button><p className="hint">دخولك محفوظ حتى بعد قفل المتصفح. احتفظ بالكود لنفسك لاستخدامه على جهاز تاني.</p></form></div>}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);

