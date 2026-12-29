'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),output=path.join(root,'_site');
const publicFiles=new Set(require('./public-assets.json'));
const rootFile=name=>publicFiles.has(name);
const assetFile=name=>/\.(?:html|css|js|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)$/i.test(name)||['LICENSE','supabase-LICENSE','ATTRIBUTION.md'].includes(name);
const directories=['logos','images','assets','vendor','products','categories'];
function copyTree(from,to){fs.mkdirSync(to,{recursive:true});for(const entry of fs.readdirSync(from,{withFileTypes:true})){if(entry.isSymbolicLink())continue;const source=path.join(from,entry.name),target=path.join(to,entry.name);if(entry.isDirectory())copyTree(source,target);else if(entry.isFile()&&assetFile(entry.name))fs.copyFileSync(source,target);}}

const earlyLocale="<script>// Embedded before styles so language and writing direction are ready for first paint.\n(function chooseStoreLanguage(){\n const html=document.documentElement;\n let pref={};\n try{pref=JSON.parse(localStorage.getItem('masterStoreLocaleV1'))||{};}catch{}\n const supported=['ar','en','es','fr','ru'];\n const query=new URLSearchParams(location.search).get('lang');\n const explicit=supported.includes(query)?query:null;\n const manual=supported.includes(pref.manualLanguage)?pref.manualLanguage:null;\n const tags=[...(navigator.languages||[]),navigator.language].filter(Boolean);\n const languages=tags.map(tag=>tag.toLowerCase().split(/[-_]/)[0]);\n const device=languages.find(l=>supported.includes(l));\n const region=(tags[0]||'').match(/[-_]([a-z]{2})(?:-|$)/i)?.[1]?.toUpperCase();\n const fallback=Object.entries({\n  ar:'EG SA AE KW QA OM BH IQ JO LY SY YE LB PS SD DZ MA TN MR',\n  es:'ES MX AR CO PE CL BO EC UY PY VE CU GT HN SV DO CR NI PA PR',\n  fr:'FR MC SN CI BF ML NE BJ GA CD CG GN TG',\n  ru:'RU BY'\n }).find(([,countries])=>countries.split(' ').includes(region))?.[0];\n const chosen=explicit||manual||device||fallback||html.dataset.productLanguage||'en';\n html.lang=chosen;\n html.dir=chosen==='ar'?'rtl':'ltr';\n html.dataset.shopLanguage=chosen;\n if(chosen!=='ar'){\n   html.classList.add('store-localizing');\n   setTimeout(()=>html.classList.remove('store-localizing'),850);\n }\n})();\n</script><style>html.store-localizing body{visibility:hidden}html.store-localizing body:before{content:\"MASTER STORE\";visibility:visible;position:fixed;inset:0;display:grid;place-items:center;background:#f4f8ff;color:#1854ba;font:bold 18px system-ui;letter-spacing:2px;z-index:9999}</style>";
function optimizeStorefront(){
 const font=require('./alexandria-fonts.json'),dir=path.join(output,'assets','fonts');fs.mkdirSync(dir,{recursive:true});
 for(const [name,encoded] of Object.entries(font.fonts)){
  if(!/^alexandria-[a-z-]+\.woff2$/.test(name))throw Error('Unexpected font asset');
  const bytes=Buffer.from(encoded,'base64');if(bytes.toString('ascii',0,4)!=='wOF2')throw Error('Invalid font');
  fs.writeFileSync(path.join(dir,name),bytes);
 }
 fs.writeFileSync(path.join(dir,'alexandria.css'),font.css);
 fs.writeFileSync(path.join(dir,'OFL.txt'),font.license);
 const pages=[
  ...[...publicFiles].filter(file=>file.endsWith('.html')).map(file=>path.join(output,file)),
  ...['products','categories'].flatMap(dir=>fs.readdirSync(path.join(output,dir))
    .filter(file=>file.endsWith('.html')).map(file=>path.join(output,dir,file)))
 ];
 for(const file of pages){
  if(!fs.existsSync(file))continue;
  let html=fs.readFileSync(file,'utf8');
  if(/<script[^>]+src=["']\/?locale\.js/.test(html)){
    html=html.replace(/<meta charset=["']utf-8["']\s*\/?>/i,'').replace(/<head\b[^>]*>/i,head=>head+'<meta charset="utf-8">'+earlyLocale);
  }
  const localFonts=html.replace(/<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\/css2\?family=Alexandria:wght@[^"]+"[^>]*>/g,
    '<link rel="stylesheet" href="/assets/fonts/alexandria.css">');
  if(localFonts!==html)html=localFonts.replace(/<link\b[^>]*rel="preconnect"[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\s*/g,'');
  html=html.replace(/(locale\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261229-device1')
    .replace(/(app\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261229-resume1');
  if (/<(?:main|body|section)\b[^>]*class="[^"]*\b(?:storefront-hero|product-page|categories-page|seo-landing|cart-shell|channel-detail-page)\b/.test(html) && !html.includes('/assets/storefront-reading.css')) {
    html = html.replace('</head>', '<link rel="stylesheet" href="/assets/storefront-reading.css?v=20261201-restored-hero3">\n</head>');
  }
  fs.writeFileSync(file,html);
 }
 const catalogPath=path.join(output,'catalog.js'),source=fs.readFileSync(catalogPath,'utf8'),start=source.indexOf('['),end=source.indexOf('\n];',start);
 if(start<0||end<0)throw Error('Unexpected catalog structure');
 const original=JSON.parse(source.slice(start,end+2)),compact=JSON.stringify(original);
 const result=source.slice(0,start)+compact+source.slice(end+2);
 // Confirm the published catalog retains identical records; never change prices or account terms.
 if(JSON.stringify(JSON.parse(result.slice(start,start+compact.length)))!==compact)throw Error('Catalog integrity failure');
 fs.writeFileSync(catalogPath,result);
 console.log('Performance: local Alexandria variable fonts; catalog '+Buffer.byteLength(source)+' → '+Buffer.byteLength(result)+' bytes.');
}

function prepare(){fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output);for(const entry of fs.readdirSync(root,{withFileTypes:true}))if(entry.isFile()&&!entry.name.startsWith('.')&&rootFile(entry.name))fs.copyFileSync(path.join(root,entry.name),path.join(output,entry.name));for(const name of directories)if(fs.existsSync(path.join(root,name)))copyTree(path.join(root,name),path.join(output,name));const logo=Buffer.from(fs.readFileSync(path.join(root,'scripts/storefront-logo.webp.b64'),'utf8').trim(),'base64');if(logo.toString('ascii',0,4)!=='RIFF'||logo.toString('ascii',8,12)!=='WEBP'||logo.length>40000)throw Error('Invalid optimized logo');fs.mkdirSync(path.join(output,'assets'),{recursive:true});fs.writeFileSync(path.join(output,'assets','storefront-logo-480.webp'),logo);optimizeStorefront();const mascotOffers=path.join('assets','mascot','offers.json');if(fs.existsSync(path.join(root,mascotOffers)))fs.copyFileSync(path.join(root,mascotOffers),path.join(output,mascotOffers));fs.writeFileSync(path.join(output,'.nojekyll'),'');return output;}
if(require.main===module){prepare();console.log('Prepared public storefront assets in _site; server modules, SQL, tests and configuration excluded.');}
module.exports={prepare,rootFile,assetFile,directories};
