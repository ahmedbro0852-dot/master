'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),output=path.join(root,'_site');
const publicFiles=new Set(require('./public-assets.json'));
const rootFile=name=>publicFiles.has(name);
const assetFile=name=>/\.(?:html|css|js|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)$/i.test(name)||['LICENSE','supabase-LICENSE','ATTRIBUTION.md'].includes(name);
const directories=['logos','images','assets','vendor','products','categories'];
function copyTree(from,to){fs.mkdirSync(to,{recursive:true});for(const entry of fs.readdirSync(from,{withFileTypes:true})){if(entry.isSymbolicLink())continue;const source=path.join(from,entry.name),target=path.join(to,entry.name);if(entry.isDirectory())copyTree(source,target);else if(entry.isFile()&&assetFile(entry.name))fs.copyFileSync(source,target);}}

const earlyLocale='<script src="/assets/early-locale.js"></script><style>html.store-localizing body{visibility:hidden}html.store-localizing body:before{content:"MASTER STORE";visibility:visible;position:fixed;inset:0;display:grid;place-items:center;background:#f4f8ff;color:#1854ba;font:bold 18px system-ui;letter-spacing:2px;z-index:9999}</style>';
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
  html=html.replace(/(locale\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(app\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(cart\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20270102-cro2')
    .replace(/(account\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(store-faq\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(fresh-offers\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(subscription-troubleshooting\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(categories-modern\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261127-discovery1-all1')
    .replace(/(site-updates\.css\?v=)[^"']+/g,(_,prefix)=>prefix+'20270102-cro2')
    .replace(/(cart-experience\.css\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-ux2')
    .replace(/(store-assistant\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261229-pay4')
    .replace(/(product-page\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20270102-cro1')
    .replace(/(storefront-funnel\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20270102-cro1')
    .replace(/(\/assets\/buy-flow\.css)(?:\?v=[^"']+)?/g,'$1?v=20270102-cro3')
    .replace(/(shop-start\.css\?v=)[^"']+/g,(_,prefix)=>prefix+'20270102-cro2')
    .replace(/(service-guides\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-qa1')
    .replace(/(catalog-live\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-stock1')
    .replace(/(site-updates\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261230-qa1')
    .replace(/(\/assets\/rewards\.js)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2')
    .replace(/(\/assets\/rewards\.css)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2')
    .replace(/(\/assets\/subscriptions\.js)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2')
    .replace(/(\/assets\/subscriptions\.css)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2')
    .replace(/(\/assets\/mascot\/mascot\.js)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2')
    .replace(/(\/assets\/mascot\/mascot\.css)(?:\?v=[^"']+)?/g,'$1?v=20261230-ux2');
  if (/<(?:main|body|section)\b[^>]*class="[^"]*\b(?:storefront-hero|product-page|categories-page|seo-landing|cart-shell|channel-detail-page|policy-page|tracking-page|common-problems-page)\b/.test(html) && !html.includes('/assets/storefront-reading.css')) {
    html = html.replace('</head>', '<link rel="stylesheet" href="/assets/storefront-reading.css?v=20261229-pay4">\n</head>');
  }
  fs.writeFileSync(file,html);
 }
 const builtAccount=path.join(output,'account.js');
 if(fs.existsSync(builtAccount)){
  fs.writeFileSync(builtAccount,fs.readFileSync(builtAccount,'utf8').replace(/master-store-logo\.png\?v=[^"']+/g,'/assets/storefront-logo-480.webp'));
 }
 const catalogPath=path.join(output,'catalog.js'),source=fs.readFileSync(catalogPath,'utf8'),start=source.indexOf('['),end=source.indexOf('\n];',start);
 if(start<0||end<0)throw Error('Unexpected catalog structure');
 const original=JSON.parse(source.slice(start,end+2)),compact=JSON.stringify(original);
 const result=source.slice(0,start)+compact+source.slice(end+2);
 // Confirm the published catalog retains identical records; never change prices or account terms.
 if(JSON.stringify(JSON.parse(result.slice(start,start+compact.length)))!==compact)throw Error('Catalog integrity failure');
 fs.writeFileSync(catalogPath,result);

 // Safely compact pretty-printed JSON payload in product-guide-profiles.js.
 const guidesPath=path.join(output,'product-guide-profiles.js');
 let guidesBefore=0,guidesAfter=0;
 if(fs.existsSync(guidesPath)){
  const gs=fs.readFileSync(guidesPath,'utf8');guidesBefore=Buffer.byteLength(gs);
  const gStart=gs.indexOf('return {'),gEnd=gs.lastIndexOf('};');
  if(gStart>0&&gEnd>gStart){
   const jsonSlice=gs.slice(gStart+7,gEnd+1);
   const gCompact=JSON.stringify(JSON.parse(jsonSlice));
   const gOut=gs.slice(0,gStart+7)+gCompact+gs.slice(gEnd+1);
   if(JSON.stringify(JSON.parse(gOut.slice(gStart+7,gStart+7+gCompact.length)))!==gCompact)throw Error('Guides integrity failure');
   fs.writeFileSync(guidesPath,gOut);guidesAfter=Buffer.byteLength(gOut);
  }
 }

 // Safe CSS minification across _site (strips comments and excess whitespace while preserving calc() and strings).
 let cssBefore=0,cssAfter=0;
 function minifyCssFile(fp){
  const raw=fs.readFileSync(fp,'utf8');cssBefore+=Buffer.byteLength(raw);
  const out=raw.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\r?\n+/g,' ').replace(/\s{2,}/g,' ').replace(/\s*([{};,])\s*/g,'$1').replace(/;}/g,'}').trim();
  fs.writeFileSync(fp,out);cssAfter+=Buffer.byteLength(out);
 }
 function walkCss(dir){
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   const p=path.join(dir,e.name);
   if(e.isDirectory()&&e.name!=='vendor')walkCss(p);
   else if(e.isFile()&&e.name.endsWith('.css'))minifyCssFile(p);
  }
 }
 walkCss(output);
 console.log('Performance: local Alexandria variable fonts; catalog '+Buffer.byteLength(source)+' → '+Buffer.byteLength(result)+' bytes; guides '+guidesBefore+' → '+guidesAfter+' bytes; CSS '+cssBefore+' → '+cssAfter+' bytes.');
}

function prepare(){fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output);for(const entry of fs.readdirSync(root,{withFileTypes:true}))if(entry.isFile()&&!entry.name.startsWith('.')&&rootFile(entry.name))fs.copyFileSync(path.join(root,entry.name),path.join(output,entry.name));for(const name of directories)if(fs.existsSync(path.join(root,name)))copyTree(path.join(root,name),path.join(output,name));const logo=Buffer.from(fs.readFileSync(path.join(root,'scripts/storefront-logo.webp.b64'),'utf8').trim(),'base64');if(logo.toString('ascii',0,4)!=='RIFF'||logo.toString('ascii',8,12)!=='WEBP'||logo.length>40000)throw Error('Invalid optimized logo');fs.mkdirSync(path.join(output,'assets'),{recursive:true});fs.writeFileSync(path.join(output,'assets','storefront-logo-480.webp'),logo);optimizeStorefront();const mascotOffers=path.join('assets','mascot','offers.json');if(fs.existsSync(path.join(root,mascotOffers)))fs.copyFileSync(path.join(root,mascotOffers),path.join(output,mascotOffers));fs.writeFileSync(path.join(output,'.nojekyll'),'');return output;}
if(require.main===module){prepare();console.log('Prepared public storefront assets in _site; server modules, SQL, tests and configuration excluded.');}
module.exports={prepare,rootFile,assetFile,directories};
