'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),output=path.join(root,'_site');
const publicFiles=new Set(require('./public-assets.json'));
const rootFile=name=>publicFiles.has(name);
const assetFile=name=>/\.(?:html|css|js|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)$/i.test(name)||['LICENSE','supabase-LICENSE','ATTRIBUTION.md'].includes(name);
const directories=['logos','images','assets','vendor','products','categories'];
function copyTree(from,to){fs.mkdirSync(to,{recursive:true});for(const entry of fs.readdirSync(from,{withFileTypes:true})){if(entry.isSymbolicLink())continue;const source=path.join(from,entry.name),target=path.join(to,entry.name);if(entry.isDirectory())copyTree(source,target);else if(entry.isFile()&&assetFile(entry.name))fs.copyFileSync(source,target);}}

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
  const localFonts=html.replace(/<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\/css2\?family=Alexandria:wght@[^"]+"[^>]*>/g,
    '<link rel="stylesheet" href="/assets/fonts/alexandria.css">');
  if(localFonts!==html)html=localFonts.replace(/<link\b[^>]*rel="preconnect"[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\s*/g,'');
  html=html.replace(/(locale\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261127-plan-terms1')
    .replace(/(app\.js\?v=)[^"']+/g,(_,prefix)=>prefix+'20261201-collections1');
  if (/<(?:main|body|section)\b[^>]*class="[^"]*\b(?:storefront-hero|product-page|categories-page|seo-landing|cart-shell|channel-detail-page)\b/.test(html)) {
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

if(require.main===module)for(const page of ['products/chatgpt-plus.html','cart.html']){
 const html=fs.readFileSync(path.join(output,page),'utf8');
 const narrow=s=>s.replace(/\((min|max)-width\s*:\s*([0-9.]+)px\)/gi,(_,type,n)=>(type==='max'?375<=+n:375>=+n)?'(min-width:0px)':'(max-width:0px)').replace(/(\d+(?:\.\d+)?)vw/g,(_,n)=>(3.75*n)+'px');
 const phone=html.replace(/<link[^>]*href="\/?([a-z0-9.\/-]+\.css)[^"]*"[^>]*>/gi,(tag,name)=>{
 if(!fs.existsSync(path.join(output,name)))return tag;
 const file=name.replace(/\//g,'-');
 fs.writeFileSync(path.join(output,'phone-'+file),narrow(fs.readFileSync(path.join(output,name),'utf8')));
 return '<link rel="stylesheet" href="/phone-'+file+'">';
 }).replace(/<style[^>]*>[\s\S]*?<\/style>/g,narrow).replace('</head>','<style>html,body{width:375px!important;max-width:375px!important;margin:auto!important} .topbar,.mobile-order-bar,.mobile-shortcuts{width:375px!important;max-width:375px!important;margin-inline:auto!important}</style></head>');
 fs.writeFileSync(path.join(output,'phone-'+path.basename(page)),phone);
}