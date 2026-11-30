(() => {
'use strict';
const $=id=>document.getElementById(id), lang=$('mkLanguage'), field=$('mkSearch'), form=$('mkApplyForm'), grid=$('mkListings'), empty=$('mkEmpty'), count=$('mkCount');
const owner='201500950624', categories={editing:['مونتاج وفيديو','Video editing'],design:['تصميم وجرافيك','Graphic design'],coding:['برمجة ومواقع','Web & development'],marketing:['تسويق وإعلانات','Marketing'],writing:['كتابة وترجمة','Writing & translation'],voice:['تعليق صوتي وصوت','Voice & audio'],other:['خدمات أخرى','Other services']};
const en=()=>lang.value==='en', t=(a,b)=>en()?b:a;
const label=c=>categories[c]?.[en()?1:0]||c;
const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f]/g,'').replace(/[أإآ]/g,'ا').trim();
const phone=s=>String(s||'').replace(/[\s()+-]/g,'');
const validPhone=s=>/^[1-9]\d{7,14}$/.test(s);
const safeURL=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const wa=(p,message)=>'https://wa.me/'+p+'?text='+encodeURIComponent(message);
const list=(Array.isArray(window.MasterFreelancerListings)?window.MasterFreelancerListings:[]).filter(x=>x&&Object.hasOwn(categories,x.category)&&x.name&&x.title&&x.description&&validPhone(phone(x.phone)));
const featured=x=>Number.isFinite(Date.parse(x.featuredUntil))&&Date.parse(x.featuredUntil)>Date.now();
let selected='all';
function element(tag,value,cls){const el=document.createElement(tag);if(value)el.textContent=value;if(cls)el.className=cls;return el;}
function link(value,href,cls){const a=element('a',value,cls);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
function card(x){
const a=element('article');if(featured(x))a.append(element('span',t('مميز · إعلان مدفوع','Featured · paid placement'),'mk-badge'));
a.append(element('p',label(x.category)),element('h3',x.title),element('strong',x.name),element('p',x.description));
if(x.price)a.append(element('p',t('السعر يبدأ من: ','Starting from: ')+x.price));
const portfolio=safeURL(x.portfolio);if(portfolio)a.append(link(t('شاهد الأعمال','View portfolio'),portfolio,'mk-portfolio'),element('br'));
a.append(link(t('تواصل مع المستقل','Contact freelancer'),wa(phone(x.phone),t('مرحبًا، شفت خدمتك على MASTER STORE: ','Hi, I found your service on MASTER STORE: ')+x.title),'mk-primary'));return a;
}
function render(){
const q=norm(field.value), matching=list.filter(x=>(selected==='all'||x.category===selected)&&norm([x.name,x.title,x.description,...categories[x.category]].join(' ')).includes(q)).sort((a,b)=>Number(featured(b))-Number(featured(a)));
grid.replaceChildren(...matching.map(card));empty.hidden=matching.length>0;count.textContent=t(matching.length+' خدمة',matching.length+' services');
$('mkClientRequest').href=wa(owner,t('مرحبًا ماستر ستور، أبحث عن مستقل لخدمة: ','Hello Master Store, I am looking for a freelancer for: ')+(field.value.trim()||(selected==='all'?'':label(selected))));
}
function changeLanguage(){document.documentElement.lang=lang.value;document.documentElement.dir=en()?'ltr':'rtl';document.title=t('اعرض خدماتك | MASTER STORE','List your services | MASTER STORE');document.querySelectorAll('option[data-ar]').forEach(o=>o.textContent=o.dataset[lang.value]);try{localStorage.setItem('master-freelancer-language',lang.value);}catch{}render();}
try{if(localStorage.getItem('master-freelancer-language')==='en')lang.value='en';}catch{}
lang.addEventListener('change',changeLanguage);field.addEventListener('input',render);
$('mkFilters').addEventListener('click',e=>{const b=e.target.closest('button[data-category]');if(!b)return;selected=b.dataset.category;$('mkFilters').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render();});
document.querySelectorAll('[data-plan]').forEach(a=>a.addEventListener('click',()=>{$('mkPlan').value=a.dataset.plan;}));
form.addEventListener('input',e=>e.target.setCustomValidity?.(''));
form.addEventListener('submit',e=>{
e.preventDefault();const f=form.elements;for(const key of ['name','title','description'])if(!f[key].value.trim()){f[key].setCustomValidity(t('يرجى إدخال قيمة صحيحة','Enter a valid value'));f[key].reportValidity();return;}
const p=phone(f.phone.value);if(!validPhone(p)||f.phone.value.trim().startsWith('0')){f.phone.setCustomValidity(t('أدخل رقمًا دوليًا يبدأ بكود الدولة مثل +20','Enter an international number including country code'));f.phone.reportValidity();return;}
const url=f.portfolio.value.trim();if(url&&!safeURL(url)){f.portfolio.setCustomValidity(t('أدخل رابط HTTPS صالح','Enter a valid HTTPS URL'));f.portfolio.reportValidity();return;}
if(!f.consent.checked)return;
const message=['طلب نشر خدمة مستقل | MASTER STORE','الاسم: '+f.name.value.trim(),'التخصص: '+categories[f.category.value][0],'الخدمة: '+f.title.value.trim(),'الوصف: '+f.description.value.trim(),'السعر المبدئي: '+(f.price.value.trim()||'بالاتفاق'),'واتساب العام: +'+p,'رابط الأعمال: '+(url||'غير مضاف'),'نوع الظهور: '+(f.plan.value==='featured'?'مميز مدفوع — أطلب عرض سعر':'عادي مجاني عند الإطلاق'),'أوافق على نشر بيانات الخدمة ورقم التواصل بعد المراجعة.'].join('\n');
location.assign(wa(owner,message));
});
changeLanguage();
})();