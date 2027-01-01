'use strict';

// Reconstruct the customer's working list from this conversation only. Never trust
// prices, availability or checkout URLs copied from a previous message.
const store = require('./store-assistant.cjs');
const context = require('./whatsapp-context.cjs');
const byId = new Map(store.products.map(p=>[p.id,p]));
const ordinal = /(?:^| )(?:و|لل|ب)?(?:ال)?(اولي?|تاني|ثاني|تالت|ثالث|رابع|اخير)(?:ه)?(?= |$)/g;
const removal = /(?:^| )و?(?:شيل|احذف|الغي|استبعد|بلاش|مش عايز|سيبك من)(?! (?:ال)?(?:لينك|رابط|روابط|خصم|حساب|جاهز|ايميلي))(?: |$)/;
const addition = /(?:^| )و?(?:زود|ضيف|اضف|حط معاهم|رجع)(?: |$)/;
const groups = /مع بعض|(?:^| )سوا(?= |$)|كلهم|كل واحد|لكل واحد|الاجمالي|اجمالي|مجموع|الباقي|الباقيين|الاتنين|التلاته|الثلاثه|التلات منتجات|اللينكات|الروابط|بينهم|كل ده|كل دول|اختياراتي|باختياراتنا|اللي فاضل/;
const total = /مع بعض|(?:^| )سوا(?= |$)|كلهم بكام|بكام كلهم|اجمالي|مجموع|الباقي بكام|بكام الباقي|(?:التلاته|الثلاثه|الاتنين) بكام|بكام (?:التلاته|الثلاثه|الاتنين)|كل ده بكام/;
const question = /سعر|بكام|بكم|ضمان|جهاز|تفعيل|كريد|الرصيد|تكلف|نوع الحساب|مدت|لينك|رابط|تمن|فرق|ارخص|اوفر|اغلي|قارن|اختار|هاخد|هشتري|غير|بدل|خلي|قصدي|اقصد/;
const issues = /مش شغال|مش راضي|مش بيفتح|استرجاع|استرداد|فلوسي|مشكله|مش فاهمني|ردك غلط|مش هشتري|هفكر|مش دلوقتي|مش مهتم|سيبني افكر|خايف|مستعجل|فشل|اتخصم/;
const special = /خصم|تنزل|اخر سعر|تخفيض|كوبون|غالي علي|فاصل|نهائي/;
const changed = /خلي|غير|بدل|عايز|اقصد|قصدي|اختار|هاخد/;
const splitParts = /\s*(?:[،,؛+&\n]|\band\b|\s+و(?!يندوز|ندوز)(?=\S|\s))\s*/u;
const plural = /التلاته|الثلاثه|التلات منتجات|الاتنين|كلهم|الباقي|اختياراتي|بينهم|مع بعض|اجمالي|المجموع|الروابط|اللينكات/;
const clean = raw=>raw.replace(/[،,.؟?!\n]+/g,' ').replace(/\s+/g,' ').trim();
const pathId = url=>url.split('/')[2].split('.')[0];
const unique = xs=>[...new Set(xs)];

function indexes(s,size){
  const words=s.replace(/(?:^| )(?:و)?(?:رقم|الاختيار|المنتج|اختيار|منتج) (?:رقم )?([1-4])(?= |$)/g,
    (_,n)=>' '+['','الاول','التاني','التالت','الرابع'][n]);
  return unique(Array.from(words.matchAll(ordinal),m=>{
    if(m[1]==='اخير')return size-1;
    return /اول/.test(m[1])?0:/تاني|ثاني/.test(m[1])?1:/تالت|ثالث/.test(m[1])?2:3;
  }));
}
function filterFor(part){
  const s=context.words(part).replace(/ بدل (?:ال)?(?:جاهز|حسابي|ايميلي|الحساب الجاهز).*$/,'');
  const f=context.constraints(s);
  if(/ميزاني|معايا|اخري|خصم|اجمالي/.test(s)) f.price=0;
  if(/نوع الحساب|جاهز ولا|ولا جاهز|ولا علي ايميلي|كام جهاز/.test(s)) f.account=null;
  return Object.fromEntries(Object.entries(f).filter(([,v])=>v));
}
function revise(old,chunk){
  const incoming=filterFor(chunk);
  if(!Object.keys(incoming).length)return old;
  const {account,months}=old.filters;
  // Never carry the price/credit count of a different plan into the new choice.
  const retain=incoming.price||incoming.credits?{}:{account,months};
  return {id:old.id,filters:{...retain,...incoming}};
}

function parseParts(raw,list){
  const fragments=raw.split(splitParts).filter(Boolean);
  if(fragments.length>14)return [];
  const parts=[];
  for(const chunk of fragments){
    const words=context.words(chunk.replace(/((?:بدل|غير) (?:ال)?(?:اولي?|تاني|ثاني|تالت|ثالث|اخير)ه? )ب(?=[^\d ]{3})/,'$1'));
    if(!words)continue;
    const matches=context.identify(words,{products:list.map(x=>byId.get(x.id))});
    if(matches?.length===1){
      parts.push({id:matches[0].id,chunk});
    } else if(parts.length && !matches?.length && !indexes(words,list.length).length && Object.keys(filterFor(chunk)).length) {
      parts.at(-1).chunk+=' '+chunk;
    }
  }
  return parts;
}

function advance(state,raw){
  // A self-correction replaces the abandoned fragment, including its ordinal.
  if(state.active && /(?:قصدي|اقصد) (?:ال|رقم )/.test(raw))raw=raw.split(/(?:قصدي|اقصد) /).at(-1);
  const s=clean(raw);
  if(issues.test(s))return null;
  const {list}=state;
  const refs=indexes(s,list.length);
  const parts=parseParts(raw,list);
  const ids=unique(parts.map(p=>p.id));
  const remove=removal.test(s), add=addition.test(s);
  const group=groups.test(s);
  const clauses=raw.split(splitParts).map(clean).filter(Boolean);
  const edits=clauses.map(part=>({part,positions:indexes(part,list.length)})).filter(x=>x.positions.length);
  if(state.active && edits.length>1 && !ids.length && edits.every(e=>removal.test(e.part)||Object.keys(filterFor(e.part)).length)){
    if(edits.some(e=>e.positions.length!==1 || !list[e.positions[0]]) || refs.length!==edits.length)
      return {ask:'ممكن تحدد تعديل كل منتج برقمه في القائمة؟'};
    // All ordinals refer to the list as shown before the first change.
    const deleted=new Set();
    for(const {part,positions:[i]} of edits){
      if(removal.test(part))deleted.add(i);
      else list[i]=revise(list[i],part);
    }
    state.list=list.filter((_,i)=>!deleted.has(i));
    if(deleted.size)state.recent.clear();
    state.focus=null;
    if(!state.list.length){state.active=false;return {ask:'تمام، شلت الاختيارات من المقارنة.'};}
    return {s,targets:state.list.map((_,i)=>i),remove:deleted.size>0};
  }
  const count=/التلاته|الثلاثه|التلات منتجات/.test(s)?3:/الاتنين/.test(s)?2:null;
  if(count && ids.length>=2 && !add && !remove && !refs.length && ids.length!==count)
    return {ask:'محتاج أتأكد من أسماء المنتجات كلها قبل ما أحسب المجموع. ممكن تكتب كل منتج في سطر؟'};
  if(state.active && remove && add){
    const change=clauses.find(x=>addition.test(x)),drop=clauses.find(x=>removal.test(x));
    const adding=change?parseParts(change,list):[];
    const dropping=drop?parseParts(drop,list):[];
    const pos=drop?indexes(drop,list.length):[];
    const n=pos.length?pos[0]:list.findIndex(x=>x.id===dropping[0]?.id);
    if(!list[n] || adding.length!==1 || pos.length>1 || dropping.length>1 || list.some(x=>x.id===adding[0].id))
      return {ask:'تقصد أستبدل أنهي منتج بإيه؟'};
    list[n]=revise({id:adding[0].id,filters:{}},adding[0].chunk);
    state.focus=null;
    state.recent.clear();
    return {s,targets:list.map((_,i)=>i),remove:true};
  }
  let targets=[];
  if(ids.length>=2 && !remove && !add){
    const next=parts.map(({id,chunk})=>revise(list.find(x=>x.id===id)||{id,filters:{}},chunk));
    if(ids.length!==next.length || ids.length>4)return {ask:'خلينا نحدد باقة واحدة لكل منتج ونقارن لحد أربع منتجات في المرة. تحب نبدأ بأنهي منتجات؟'};
    if(list.length>ids.length && ids.every(id=>list.some(x=>x.id===id)) && !/بس$|فقط$|خلينا في/.test(s)){
      targets=next.map(item=>list.findIndex(x=>x.id===item.id));
      targets.forEach((n,i)=>list[n]=next[i]);
    }else{
      state.list=next;
      targets=next.map((_,n)=>n);
    }
    state.active=true;
  }else{
    // Two prices may be two tiers of the same product. A generic "between them"
    // stays with the ordinary tier resolver unless the customer grouped the products.
    if(!state.active && group && state.recent.size>=2 && !ids.length &&
       /اجمالي|المجموع|مع بعض|التلاته|الثلاثه|التلات منتجات|كلهم|الروابط|اللينكات/.test(s)){
      if((count && count!==state.recent.size) || state.recent.size>4)return {ask:'تقصد أنهي منتجات بالظبط؟ اكتبلي أساميهم عشان أحسبهم صح.'};
      state.list=Array.from(state.recent.values());
      state.active=true;
      state.focus=null;
      return {targets:state.list.map((_,n)=>n),s};
    }
    if(!state.active)return null;
    if(refs.some(i=>i<0||i>=list.length))return {ask:'القائمة الحالية فيها '+list.length+' بس. تقصد أنهي منتج؟'};
    const named=ids.map(id=>list.findIndex(x=>x.id===id));
    if(add && ids.length){
      for(const {id,chunk} of parts){
        const n=list.findIndex(x=>x.id===id);
        if(n>=0)list[n]=revise(list[n],chunk);
        else if(list.length<4)list.push(revise({id,filters:{}},chunk));
        else return {ask:'هنقارن أربع منتجات في المرة. تحب نستبدل أنهي منتج؟'};
      }
      targets=list.map((_,n)=>n);
    }else if(remove){
      const drop=refs.length?refs:named;
      if(!drop.length||drop.some(n=>n<0))return {ask:'أنهي منتج تحب أشيله من المقارنة؟'};
      state.list=list.filter((_,n)=>!drop.includes(n));
      state.recent.clear();
      if(!state.list.length){state.active=false;return {ask:'تمام، شلت الاختيارات من المقارنة.'};}
      targets=state.list.map((_,n)=>n);
    }else if(ids.length && named[0]<0){
      if(refs.length===1 && /بدل|خلي|غير/.test(s)){
        list[refs[0]]=revise({id:ids[0],filters:{}},parts[0].chunk);
        targets=list.map((_,n)=>n);
      }else{
        state.active=false;
        state.list=[];
        state.recent.clear();
        return null;
      }
    }else{
      if(!list.length)return null;
      const f=filterFor(s);
      const filters=Object.keys(f).length;
      if(refs.length && named.length && !refs.includes(named[0]))return {ask:'الاسم والترتيب مختلفين. تقصد '+byId.get(list[refs[0]].id).name+' ولا '+byId.get(ids[0]).name+'؟'};
      if(!refs.length && !named.length && group && count && list.length!==count)
        return {ask:'تقصد أنهي منتجات؟ عندي في المقارنة '+list.map(x=>byId.get(x.id).name).join('، ')+'.'};
      if(!refs.length && !named.length && special.test(s) && state.focus==null)
        return {ask:'بتسأل عن خصم على أنهي باقة؟ إجمالي السلة النهائي بيظهر قبل تأكيد الطلب.'};
      if(!refs.length && !named.length && !group && !question.test(s) && !filters && !/^(هاخدها|اشتريها|عايزها)$/.test(s))return null;
      if(!refs.length && !named.length && /ميزانيتي|معايا/.test(s))return null;
      targets=refs.length?refs:named.length?named:group?list.map((_,n)=>n):state.focus!=null?[state.focus]:[];
      if(!targets.length && /^(?:طب |طيب )?(?:ال)?(?:سعر|ضمان|اسعار|مقارنه|الفرق|قارن)/.test(s))targets=list.map((_,n)=>n);
      if(!targets.length)return {ask:'تقصد أنهي منتج من دول؟ '+list.map((x,n)=>(n+1)+') '+byId.get(x.id).name).join('، ')};
      if(filters && targets.length===1)list[targets[0]]=revise(list[targets[0]],s);
      if(filters && targets.length>1 && changed.test(s))return {ask:'عايز تغيّر باقة أنهي منتج بالظبط؟'};
    }
  }
  state.focus=targets.length===1?targets[0]:null;
  if((remove||add||changed.test(s)) && group && targets.length===1)targets=state.list.map((_,n)=>n);
  return {targets,s,remove};
}

function observe(state,message){
  const urls=context.tierLinks(message.content).filter(url=>byId.has(pathId(url)));
  const items=urls.map(url=>({id:pathId(url),url,filters:{}}));
  if(!items.length)return;
  const ids=unique(items.map(x=>x.id));
  if(items.length!==ids.length)return;
  for(const item of items){
    state.recent.set(item.id,item);
    const n=state.list.findIndex(x=>x.id===item.id);
    if(n>=0){
      state.list[n]=item;
      if(message.speaker==='owner_human' && items.length===1)state.focus=n;
    }
  }
  if(items.length>=3 && items.length<=4 && (!state.active||message.speaker==='owner_human')){
    state.list=items;
    state.active=true;
    state.focus=null;
  }
}

function answer({messages,rows,origin,normalize}){
  if(!messages.length)return null;
  const raw=normalize(messages.at(-1).content);
  const multiple=splitParts.test(raw);
  if(issues.test(raw))return null;
  const prior=messages.slice(0,-1);
  if(!multiple && !plural.test(raw) && !prior.some(m=>m.role==='assistant'
      ? context.tierLinks(m.content).length>=3 || (m.speaker==='owner_human' && splitParts.test(m.content))
      : splitParts.test(m.content) || plural.test(normalize(m.content))))return null;
  const state={list:[],recent:new Map(),focus:null,active:false};
  for(const m of prior){
    if(m.role==='user'||m.speaker==='owner_human'&&!context.tierLinks(m.content).length)advance(state,normalize(m.content));
    if(m.role==='assistant')observe(state,m);
  }
  const request=advance(state,raw);
  if(!request)return null;
  const say=(text,intent='plan_followup',leadProductId=null)=>({text,intent,leadProductId,hasCheckoutLink:text.includes('/products/')});
  const ask=text=>say(text,'clarify_plan');
  if(request.ask)return ask(request.ask);
  const {s,targets}=request;
  if(!rows?.length)return ask('مش قادر أراجع الأسعار والتوفر دلوقتي، خلينا نتأكد قبل ما نحسب الإجمالي.');
  if(special.test(s))return ask('تحب تراجع سعر أنهي باقة بالتحديد؟ الخصم على السلة بيتحدد قبل تأكيد الطلب.');
  const products=targets.map(n=>byId.get(state.list[n].id));
  const details=JSON.parse(store.contextFor(products,rows,{messages:[]})).details;
  const chosen=details.map((product,i)=>{
    const item=state.list[targets[i]];
    const valid=product.plans.filter(p=>p.available && p.priceEGP);
    const candidates=valid.filter(p=>item.url ? p.url===item.url :
      (!item.filters.price||item.filters.price===p.priceEGP) && context.matches(p,item.filters));
    return {n:targets[i]+1,product,plan:candidates.length===1?candidates[0]:null,candidates,valid};
  });
  const missing=chosen.filter(x=>!x.plan);
  const linksOnly=/لينك|روابط|رابط/.test(s)&&/بس|فقط|لوحد/.test(s)&&!/من غير|بدون/.test(s);
  const plain=/(?:من غير|بدون|بلاش|مش عايز) (?:ال)?(?:لينك|رابط|روابط)/.test(s);
  const checkout=/(?:^| )(?:هاخد|هشتري|هطلب|اشتري ازاي|كمل الطلب|عايز اشتري|عايز اطلب)/.test(s)
    && !/(?:^| )(?:لو|مش|ممكن|لسه|بفكر|يمكن)(?: |$)/.test(s);
  const single=chosen.length===1;
  const lead=single?chosen[0].product.id:null;
  if(!missing.length && linksOnly && !plain)return say(chosen.map(x=>origin+x.plan.url).join('\n'),'plan_followup',lead);
  const lines=chosen.map(({n,product,plan,candidates,valid})=>{
    const name=n+') *'+product.name+'*';
    if(!plan){
      if(!valid.length)return name+' — مش متاح حاليًا.';
      if(!candidates.length)return name+' — الاختيار ده مش متاح بالمواصفات دي. تحب تشوف الباقات المتاحة؟';
      return name+' — تختار أنهي باقة؟\n'+candidates.slice(0,4).map(p=>'• '+p.name+' بـ'+p.priceEGP+' جنيه').join('\n');
    }
    const fields=[];
    if(/ضمان|مضمون|قارن|ايه الفرق/.test(s))fields.push('الضمان: '+(plan.warranty||'غير محدد'));
    if(/جهاز|اجهزه/.test(s))fields.push('عدد الأجهزة: '+(plan.devices||'غير محدد'));
    if(/كريد|رصيد/.test(s)&&plan.credits)fields.push('الرصيد: '+plan.credits);
    if(/تفعيل/.test(s)&&plan.activation)fields.push('التفعيل: '+plan.activation);
    if((single||/قارن|نوع الحساب/.test(s))&&/ايميل|حساب|جاهز|قارن/.test(s)&&plan.account)fields.push('نوع الحساب: '+plan.account);
    const title=plan.name.startsWith(product.name)?plan.name.slice(product.name.length).replace(/^\s*—\s*/,''):plan.name;
    return [name+(title?' — '+title:'')+' · '+plan.priceEGP+' جنيه',...fields,!plain && origin+plan.url].filter(Boolean).join('\n');
  });
  if(!missing.length && !single){
    const prices=chosen.map(x=>Math.round(x.plan.priceEGP*100));
    if((total.test(s)||request.remove)&&!/الفرق بس|الفرق فقط/.test(s))lines.push('المجموع قبل أي خصم في السلة: '+prices.reduce((a,b)=>a+b,0)/100+' جنيه.');
    if(/فرق|ارخص|اوفر|اقل سعر/.test(s)){
      const diff=(Math.max(...prices)-Math.min(...prices))/100;
      const low=chosen.filter((_,i)=>prices[i]===Math.min(...prices)).map(x=>x.product.name).join(' و');
      lines.push(diff?'الأوفر في السعر '+low+'، والفرق '+(prices.length===2?'':'بين الأعلى والأقل ')+diff+' جنيه.':'السعر واحد.');
    }
  }
  if(checkout && !missing.length && !plain)lines.push('افتح '+(single?'رابط الباقة':'كل رابط')+' وضيف اختيارك للسلة، وراجع الإجمالي قبل ما تأكد الطلب.');
  return say(lines.join('\n\n'),missing.length?'clarify_plan':checkout&&!plain?'checkout':'plan_followup',lead);
}
module.exports={answer};
