const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync('catalog.js','utf8'),sandbox);
vm.runInNewContext(fs.readFileSync('product-features.js','utf8'),sandbox);
const products=sandbox.window.MasterCatalog.products.filter(p=>!p.redirectTo);
const support=require('../subscription-troubleshooting.js'),common=require('../common-problems.js');
const Guides=require('../product-guides.js'),Windows=require('../windows-guide.js');
const catalog=sandbox.window.MasterCatalog;
const capcut=catalog.getProduct('capcut-pro');
const replacement=catalog.getProduct('capcut-ultra').redirectTo;
assert.equal(replacement.id,capcut.id);
assert.equal(replacement.plan,2);
assert.equal(capcut.plans.filter(p=>!p.hidden&&p.available!==false).length,2);
assert.equal(capcut.plans[1].price,180);
assert.equal(capcut.plans[1].devices,2);
assert.equal(capcut.plans[1].duration,'1 شهر');
assert.match(capcut.plans[1].credits,/حوالي 500/);
assert.match(capcut.plans[1].warranty,/ضمان كامل لمدة شهر/);
assert.match(capcut.plans[2].credits,/1,600/);
assert(!capcut.plans[2].hidden&&capcut.plans[2].available===true);
assert.equal(products.length,122,'catalog product count changed; review full support coverage');
for (const [id, index, price, available] of [['hostinger',0,1971.2,true],['telegram-premium',1,1942,true],['kaspersky-premium',0,1295,true],['gamma-plus',2,640,true],['linkedin-premium',1,850,true],['linkedin-premium',2,500,true],['linkedin-premium',3,1600,false],['notion',3,1116,false],['adobe-express',2,104,false],['adobe-substance-3d',0,649,false],['veo-api-45k',0,1061,true],['muse-video-studio',0,636,true]]) {
 const plan=catalog.getProduct(id).plans[index];assert.equal(plan.price,price,id+' offer price');assert.equal(plan.available,available,id+' offer status');
}
const veo=catalog.getProduct('veo-ultra-x20');
assert.equal(veo.plans[0].price,1540);assert.match(veo.plans[0].credits,/25,000.*مشترك/);assert.match(veo.plans[0].activation,/48/);
assert.equal(catalog.getProduct('claude-pro').plans[0].price,1300);assert.equal(catalog.getProduct('claude-pro').plans[1].price,380);
assert.equal(catalog.getProduct('google-ai-plus').plans[2].price,290);
assert.equal(catalog.getProduct('adobe-cc').plans[2].price,550);
const budgetKling=catalog.getProduct('kling').plans[3];assert.equal(budgetKling.price,456);assert.equal(budgetKling.available,false);assert.match(budgetKling.warranty,/قيد التأكيد/);
assert.equal(common.problems.length,120,'common problems library must contain 120 entries');
assert.equal(new Set(common.problems.map(p=>p.id)).size,120,'common problem IDs must be unique');
assert(common.categories.length>=12,'expected broad support categories');
for(const p of common.problems){
 assert(p.question&&p.answer&&p.questionEn&&p.answerEn,'missing bilingual problem '+p.id);
 assert(common.categories.some(c=>c[0]===p.category),'unknown category for problem '+p.id);
}
let rendered=0,issues=0;
for(const product of products){
 const html=product.id==='windows-pro'?Windows.render(false,product):Guides.render(product.id,false,undefined,{
  product,catalog:products,
  featuresFor:plan=>sandbox.window.MasterProductFeatures.list(product,plan,false,x=>String(x||''))
 });
 assert(html.includes('id="subscription-troubleshooting"'),product.id+' has no product troubleshooting');
 const count=(html.match(/data-troubleshooting-issue=/g)||[]).length;
 assert(count>=5,product.id+' should have at least five product-specific fixes');
 const en=product.id==='windows-pro'?Windows.render(true,product):Guides.render(product.id,true,undefined,{product,catalog:products});
 assert(en.includes('id="subscription-troubleshooting"'),product.id+' missing English troubleshooting');
 rendered++;issues+=count;
}
assert(fs.readFileSync('common-problems.html','utf8').includes('id="commonProblemsApp"'));
assert(fs.readFileSync('scripts/public-assets.json','utf8').includes('"common-problems.js"'));
assert(fs.readFileSync('scripts/build-seo.cjs','utf8').includes("origin+'/common-problems.html'"));
console.log('PASS: '+common.problems.length+' bilingual common fixes; '+rendered+' of '+products.length+' product pages include '+issues+' tailored troubleshooting entries in Arabic and English.');
for(const [id,index,price,warranty] of [
 ['chatgpt-go',0,290,/كامل/],['chatgpt-go',1,300,/بدون ضمان/],
 ['chatgpt-plus',0,300,/بدون ضمان/],['chatgpt-plus',2,1100,/كامل/],
 ['chatgpt-plus',3,650,/كامل/],['chatgpt-business',0,720,/30/],
 ['linkedin-premium',0,232,/بدون ضمان/],['linkedin-premium',1,850,/شهرين/], ['linkedin-premium',2,500,/التفعيل وتسجيل الدخول/], ['linkedin-premium',3,1600,/قيد التأكيد/],
 ['claude-pro',1,380,/5 أيام/]
]){
 const plan=catalog.getProduct(id).plans[index];
 assert.equal(plan.price,price,id+' plan '+index);
 assert.match(plan.warranty,warranty);
}
assert.equal(catalog.getProduct('chatgpt-plus').plans[0].hidden,true);
vm.runInNewContext(fs.readFileSync('social-services-data.js','utf8'),sandbox);
const views=sandbox.window.MasterSocialServices.find(s=>s.id==='tiktok-views');
const offer=views.packages.find(x=>x.quantity===100000);
assert.equal(offer.price,400);assert.equal(offer.refillDays,30);assert.equal(offer.deliveryHours,1);
assert.equal(views.refillDays,0);
