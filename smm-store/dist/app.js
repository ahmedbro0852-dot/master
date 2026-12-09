const items=[
{platform:'TikTok',name:'مشاهدات فيديو',units:700,min:100,max:10000000,hosts:['tiktok.com']},
{platform:'Instagram',name:'مشاهدات فيديو',units:100,min:100,max:1000000,hosts:['instagram.com']},
{platform:'Facebook',name:'مشاهدات فيديو ١٠ ثواني',units:1300,min:100,max:10000000,hosts:['facebook.com','fb.watch']},
{platform:'Telegram',name:'مشاهدات منشور قناة',units:100,min:100,max:1000000,hosts:['t.me']},
{platform:'YouTube',name:'مشاهدات فيديو',units:3700,min:100,max:1000000,hosts:['youtube.com','youtu.be']},
{platform:'X',name:'مشاهدات منشور',units:100,min:100,max:1000000,hosts:['x.com','twitter.com']}
];
const byId=id=>document.getElementById(id);
const service=byId('service'),qty=byId('qty'),url=byId('url'),summary=byId('summary'),status=byId('status');
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:5}).format(n);
const number=new Intl.NumberFormat('ar-EG');
const quote=(item,amount)=>Math.ceil(item.units*5*amount/2000)/10000;
function render(platform){byId('catalog').replaceChildren(); for(const [index,item] of items.entries()){if(platform&&platform!==item.platform)continue;const card=document.createElement('article');card.className='card';card.innerHTML='<span class="platform"></span><h3></h3><strong dir="ltr"></strong><p>سعر تقديري لكل ١٬٠٠٠</p><button type="button">اختيار الخدمة</button>';card.querySelector('span').textContent=item.platform;card.querySelector('h3').textContent=item.name;card.querySelector('strong').textContent=money(quote(item,1000));card.querySelector('button').onclick=()=>{service.value=index;choose();byId('order').scrollIntoView({block:'start'});url.focus({preventScroll:true});};byId('catalog').append(card);}}
for(const platform of ['',...new Set(items.map(item=>item.platform))]){const btn=document.createElement('button');btn.type='button';btn.textContent=platform||'الكل';btn.setAttribute('aria-pressed',String(!platform));btn.onclick=()=>{for(const other of byId('filters').children)other.setAttribute('aria-pressed',String(other===btn));render(platform);};byId('filters').append(btn);}
items.forEach((item,index)=>service.add(new Option(item.platform+' · '+item.name,index)));
function refresh(){const item=items[service.value], amount=qty.valueAsNumber;byId('price').textContent=qty.validity.valid?money(quote(item,amount)):'—';summary.hidden=true;status.textContent='';}
function choose(){const item=items[service.value];qty.min=item.min;qty.max=item.max;qty.value=1000;byId('range').textContent='الكمية من '+number.format(item.min)+' إلى '+number.format(item.max);url.setCustomValidity('');refresh();}
service.onchange=choose;qty.oninput=refresh;url.oninput=()=>{url.setCustomValidity('');refresh();};
byId('orderForm').onsubmit=event=>{event.preventDefault();const item=items[service.value];const target=new URL(url.value);if(target.protocol!=='https:'||!item.hosts.some(host=>target.hostname===host||target.hostname.endsWith('.'+host))){url.setCustomValidity('أدخل رابط HTTPS من نفس المنصة المختارة');url.reportValidity();return;}byId('details').value=['طلب MASTER STORE',item.platform+' — '+item.name,'الكمية: '+qty.value,'الرابط: '+target.href,'الإجمالي التقريبي: '+byId('price').textContent].join(String.fromCharCode(10));summary.hidden=false;};
byId('copy').onclick=async()=>{try{await navigator.clipboard.writeText(byId('details').value);status.textContent='تم نسخ ملخص الطلب';}catch{byId('details').select();status.textContent='حدّدنا النص للنسخ من جهازك';}};
byId('download').onclick=()=>{const objectUrl=URL.createObjectURL(new Blob([byId('details').value],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=objectUrl;a.download='master-store-order.txt';a.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);};
render('');choose();
