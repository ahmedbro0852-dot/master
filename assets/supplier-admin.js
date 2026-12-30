(function(){
'use strict';
const C=window.MasterCloud,E=window.MasterStore.escapeHtml;
const rpc=(op,args={})=>C.unwrap(C.client.rpc('ms_store_ops',{op,args}));
window.mountSupplierPanel=root=>{
 const box=document.createElement('details');box.id='supplier';box.className='rw';
 box.innerHTML='<summary>المخزون والتسليم التلقائي</summary><div></div>';
 root.querySelector('.crm-heading').after(box);
 const body=box.querySelector('div');
 let busy=false;
 async function render(note=''){
  await window.MasterCatalogReady;
  const {products,links,jobs}=await rpc('panel');
  if(!box.isConnected)return;
  const choices=window.MasterCatalog.products.filter(p=>!p.redirectTo&&!['capcut-pro','gamma-plus'].includes(p.id)).flatMap(p=>p.plans.map((a,i)=>({p,a,i}))).filter(({a})=>a&&!a.hidden&&a.available!==false);
  const fresh=products.filter(s=>s.units>0&&Date.now()-Date.parse(s.seen)<360000);
  const names={manual:'مراجعة يدوية',review:'يحتاج مراجعة قبل أي إعادة شراء',buying:'جارٍ الشراء · لا تنفذ يدويًا'};
  body.innerHTML='<p role="status">'+E(note)+'</p><button id="syncSupplier" type="button">تحديث مخزون المورد</button>'+
    '<p>الربط يفعّل الشراء من رصيد المورد للطلبات الجديدة المسجّلة بحساب، بعد تأكيد الدفع بالمحفظة أو باينانس. الكميات الأكبر من وحدة والمبالغ الأقل من الحد الأدنى تذهب للمراجعة. تأكد من تطابق المدة والضمان وطريقة التسليم.</p>'+
    '<h3>الباقات المربوطة · '+links.length+'</h3>'+
    links.map((m,i)=>'<article><bdi>'+E(m.product)+' · '+E(m.plan_name)+'</bdi> ← <bdi>'+E(m.title)+'</bdi> · '+(fresh.find(s=>s.sku===m.sku)?.units||0)+' متاح<button type="button" data-unlink="'+i+'">إيقاف الربط</button></article>').join('')+
    (fresh.length?'<form><label>باقة المتجر<select required name="tier"><option value="">اختر الباقة</option>'+choices.map(({p,a},i)=>'<option value="'+i+'">'+E([p.name,a.name,a.duration,a.warranty,a.accountType||a.account].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label><label>منتج المورد<select name="sku" required><option value="">اختر المنتج</option>'+fresh.map((s,i)=>'<option value="'+i+'">'+E(s.title)+' · $'+s.cost/1000+' · مخزون '+s.units+'</option>').join('')+'</select></label><label>أقل سعر بعد الخصم بالجنيه<input name="floor" required type="number" step=".01" min=".01"></label><button>مراجعة الربط</button></form>':'<p>لا توجد بيانات مخزون حديثة متاحة للربط. حدّث المخزون أولًا.</p>')+
    '<h3>طلبات قيد التنفيذ · آخر ١٠٠ بند</h3>'+jobs.map(j=>'<article><bdi>'+E(j.product)+' · '+E(j.plan)+'</bdi><p>'+E(names[j.phase]||j.phase)+' · '+E(j.reason||'')+'</p><bdi>'+E(j.id)+'</bdi></article>').join('');
  body.querySelector('#syncSupplier').onclick=()=>run(async()=>{
   const token=(await C.client.auth.getSession()).data?.session?.access_token;
   if(!token)throw Error();
   const r=await fetch('/api/toolorax-fulfill',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({mode:'sync'})});
   if(!r.ok)throw Error();
   return 'تم تحديث المخزون · '+(await r.json()).count+' منتج';
  });
  body.querySelectorAll('[data-unlink]').forEach(b=>b.onclick=()=>{
   const m=links[+b.dataset.unlink];
   if(confirm('إيقاف الربط للطلبات التالية؟ راجع أي طلب قيد التنفيذ.'))run(async()=>{await rpc('unlink',{product:m.product,tier:m.tier});return 'تم إيقاف الربط';});
  });
  const f=body.querySelector('form');
  if(f)f.onsubmit=e=>{
   e.preventDefault();const form=new FormData(f),{p,a,i}=choices[+form.get('tier')],s=fresh[+form.get('sku')],floor=Math.round(+form.get('floor')*100);
   if(!confirm(['تأكيد تطابق الباقة وتفعيل الشراء التلقائي من رصيد المورد؟',p.name,a.name,a.duration,a.warranty,s.title,'أقصى تكلفة بالدولار '+s.cost/1000,'أقل بيع بالجنيه '+floor/100].join('\n')))return;
   run(async()=>{await rpc('link',{product:p.id,tier:i,sku:s.sku,title:s.title,cost:s.cost,floor});return 'تم تفعيل الربط';});
  };
 }
 async function run(fn){
  if(busy)return;busy=true;body.inert=true;
  try{await render(fn?await fn():'');}
  catch{body.innerHTML='<p role="alert">تعذّر إتمام العملية. راجع اتصال المورد والباقة وسعرها قبل المحاولة من جديد.</p><button>إعادة تحميل اللوحة</button>';body.querySelector('button').onclick=()=>run();}
  finally{busy=false;body.inert=false;}
 }
 box.ontoggle=()=>{if(box.open)run();};
 if(location.hash==='#supplier'){box.open=true;box.scrollIntoView();}
};
})();
