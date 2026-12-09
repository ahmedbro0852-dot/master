const fs=require('node:fs');
const html=fs.readFileSync('dist/index.html','utf8').replace('جهّز ملخص الطلب','سجّل الطلب').replace('الملخص جاهز للمشاركة مع المتجر. حالة الطلب تتأكد بعد إرساله للمتجر.','الطلب اتسجل. راجع حالة التنفيذ والموعد من طلباتك.');
let client=fs.readFileSync('dist/app.js','utf8');
const items=client.slice(0,client.indexOf('const byId'));
client=fs.readFileSync('worker/catalog.js','utf8');
client=items+client.replace(/byId\('orderForm'\)\.onsubmit=.*?;\n/s,fs.readFileSync('worker/submit.js','utf8')+'\n')+fs.readFileSync('worker/tracking.js','utf8')+'\n'+fs.readFileSync('worker/requests.js','utf8');
const files={'/':['text/html;charset=utf-8',html],'/style.css':['text/css;charset=utf-8',fs.readFileSync('dist/style.css','utf8')],'/app.js':['text/javascript;charset=utf-8',client],'/admin.js':['text/javascript;charset=utf-8',fs.readFileSync('worker/admin.js','utf8')]};
fs.mkdirSync('dist/server',{recursive:true});
fs.writeFileSync('dist/server/index.js',items+'\nconst assets='+JSON.stringify(files)+';\nconst publicCatalog='+fs.readFileSync('worker/public-catalog.json','utf8')+';\n'+fs.readFileSync('worker/supplier.mjs','utf8')+'\n'+fs.readFileSync('worker/runtime.mjs','utf8'));
