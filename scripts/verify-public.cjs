'use strict';
// Non-destructive deployment gate: validate the generated public tree, not customers or payments.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'_site'),base='https://master-pi-six.vercel.app';
const read=relative=>fs.readFileSync(path.join(out,relative),'utf8');
assert(fs.existsSync(out),'public build directory not found');
for(const name of ['index.html','cart.html','robots.txt','sitemap.xml','warranty.html','common-problems.html','products/chatgpt-plus.html','categories/video-tools.html'])
 assert(fs.existsSync(path.join(out,name)),name+' missing from output');
const xml=read('sitemap.xml');
const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
assert(urls.length>20,'sitemap unexpectedly short');
assert.equal(new Set(urls).size,urls.length,'sitemap has duplicate URLs');
assert(!urls.some(u=>/\/services\.html|\/admin\.html|\/management\.html|\/cart\.html|\/account\.html/.test(u)),'private or unavailable page in sitemap');
for(const address of urls){
 const url=new URL(address);
 assert.equal(url.origin,base,'off-site URL in sitemap');
 const relative=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
 assert(!relative.includes('..')&&!relative.startsWith('/'),'invalid sitemap path');
 assert(fs.existsSync(path.join(out,relative)),relative+' missing from published output');
 if(relative.startsWith('products/')||relative.startsWith('categories/')){
  const html=read(relative);
  assert(html.includes('rel="canonical" href="'+address+'"'),relative+' canonical URL mismatch');
  assert(/<h1(?:\s[^>]*)?>/.test(html),relative+' missing H1');
 }
 if(relative.startsWith('categories/'))assert(!read(relative).includes('href="/services.html"'),relative+' advertises unavailable services');
}
for(const legacy of ['services.html','creative-services.css','creative-services.js'])
 assert(!fs.existsSync(path.join(out,legacy)),legacy+' must not be published');
const home=read('index.html'),cart=read('cart.html'),plus=read('products/chatgpt-plus.html'),commonProblems=read('common-problems.html');
assert(home.includes('id="products"'),'homepage catalog missing');
assert(home.includes('href="/common-problems.html"'),'homepage help centre link missing');
assert(plus.includes('id="subscription-troubleshooting"'),'product-specific troubleshooting missing from subscription page');
assert(commonProblems.includes('id="commonProblemsApp"')&&commonProblems.includes('common-problems.js?v=20261115-support1'),'common problems app not linked');
assert(xml.includes(base+'/common-problems.html'),'common problems page missing from sitemap');
for(const file of ['common-problems.html','common-problems.css','common-problems.js','subscription-troubleshooting.js'])assert(fs.existsSync(path.join(out,file)),'help centre asset missing: '+file);
assert(home.includes('href="#social-market"')&&home.includes('id="youtube-channels"')&&home.includes('id="tiktok-pages"'),'channel listings and homepage shortcut missing');
const listings=[
 ['youtube-super-goal.html','@supergoal-w3d','1800',['youtube-channel','youtube-about']],
 ['tiktok-super-goal.html','@super.goal600','2000',['tiktok-profile']]
];
for(const [page,handle,price,photos] of listings){
 const detail=read(page);
 assert(home.includes('href="/'+page+'"')&&urls.includes(base+'/'+page),'channel detail not discoverable: '+page);
 assert(detail.includes('href="'+base+'/'+page+'"')&&detail.includes(handle)&&detail.includes(price),'channel detail metadata or inquiry is incomplete: '+page);
 assert(detail.includes('class="channel-ad-copy"')&&detail.includes('href="#channel-screenshots"')&&detail.includes('id="channel-screenshots"'),'channel description or gallery navigation missing: '+page);
 assert(detail.includes('property="og:image"')&&detail.includes('class="channel-source-link"')&&/class="channel-listings-note"[^>]*>[^]*?<time datetime="\d{4}-\d{2}-\d{2}">/.test(detail),'channel preview or dated statistics source missing: '+page);
 assert(detail.includes('id="channel-engagement"')&&detail.includes('href="#channel-engagement"')&&detail.includes('class="channel-video-table"')&&detail.includes('class="channel-emoji"'),'channel engagement details missing: '+page);
 assert(detail.includes('id="channel-transfer"')&&detail.includes('href="#channel-transfer"')&&detail.includes('class="channel-timing"'),'ownership information missing: '+page);
 for(const name of photos){
  const asset='assets/super-goal/'+name+'.webp';
  assert(detail.includes('/'+asset)&&fs.existsSync(path.join(out,asset)),'channel screenshot missing: '+name);
 }
}
assert(fs.existsSync(path.join(out,'channel-listings.css')),'listing styles missing from build');

const homeSections=[
 'id="products"',
 'id="search"',
 'id="shopCategory"',
 'id="grid"',
 'id="shopMore"',
 'class="storefront-picks"',
 'id="departments"',
 'id="social-market"',
 'id="best-offers"',
 'class="home-plus-offer"',
 'id="wholesale"',
 'id="request-subscription"',
 'id="customer-stories"',
 'id="how"',
 'class="store-follow"',
 'class="wallet-intro"'
].map(snippet=>home.indexOf(snippet));
assert(homeSections.every((position,i)=>position!==-1&&(!i||position>homeSections[i-1])),'homepage shopping flow sections out of order');
assert(!home.includes('class="confidence-strip"')&&!home.includes('class="home-avatar-row"'),'old duplicate homepage blocks restored');
assert(home.includes('homepage-refresh.css?v=20261213-quick-shop'),'new homepage layout CSS is not cache-busted');

// Regression gate: both account and checkout must ship the CSS they reference.
const mobileFix='mobile-checkout-account-fix.css';
assert(fs.existsSync(path.join(out,mobileFix)),mobileFix+' missing from public build');
assert(cart.includes('/'+mobileFix+'?v='),'cart missing mobile layout fix link');
assert(read('account.html').includes('/'+mobileFix+'?v='),'account missing mobile layout fix link');
// Category discovery is a working navigation destination, not a mockup.
const categoryPage=read('categories.html');
assert(categoryPage.includes('data-category-group="محادثة ومساعد ذكي"'),'AI assistant category missing');
assert((categoryPage.match(/data-category-group=/g)||[]).length===10,'category tile count changed');
assert(categoryPage.includes('/categories-modern.css?v=')&&categoryPage.includes('/categories-modern.js?v='),'category assets not linked');
for(const asset of ['categories-modern.css','categories-modern.js'])assert(fs.existsSync(path.join(out,asset)),'category asset missing: '+asset);
assert(categoryPage.includes('cat-hero-showcase')&&categoryPage.includes('id="categorySearch"'),'rich category hero or live search missing');
assert(categoryPage.includes('/categories-modern.css?v=20261127-discovery1'),'latest category styles not linked');
assert(categoryPage.includes('/categories-modern.js?v=20261127-discovery1'),'latest category interactions not linked');
assert(read('categories-modern.css').includes('.cat-art-logo'),'premium category artwork styling missing');
assert(read('categories-modern.js').includes('function filter()'),'category search functionality missing');
const trackingPage=read('track.html');
assert(trackingPage.includes('/tracking.css?v=')&&trackingPage.includes('id="trackingSupport"'),'tracking page assets missing');
assert(fs.existsSync(path.join(out,'tracking.css')),'tracking stylesheet not published');
for(const asset of ['categories-modern.js','tracking.js'])new (require('node:vm').Script)(read(asset),{filename:asset});
assert(home.includes('href="/categories.html"'),'homepage category entry missing');
assert(home.includes('id="wholesaleRequestForm"')&&home.includes('/wholesale-request.js?v='),'wholesale enquiry missing');
const hero=home.slice(home.indexOf('id="products"'),home.indexOf('id="departments"'));
assert(hero.includes('href="#departments"'),'hero department shortcut missing');
assert(hero.includes('class="ghost hero-wholesale-link" href="#wholesale"'),'direct wholesale shortcut missing');
const dept=home.slice(home.indexOf('id="departments"'),home.indexOf('id="best-offers"'));
for(const href of ['/categories.html','/social-services.html','#best-offers','#wholesale'])assert(dept.includes('href="'+href+'"'),'department shortcut missing: '+href);
assert.equal((dept.match(/class="store-dept(?: [^"]+)?" href=/g)||[]).length,5,'department hub should contain five primary cards');
assert(dept.includes('href="/freelancers.html"')&&categoryPage.includes('data-freelancer-category="true" href="/freelancers.html"'),'freelancer directory links missing');
for(const f of ['freelancers.html','freelancers.css','freelancers.js','freelancer-listings.js'])assert(fs.existsSync(path.join(out,f)),'freelancer asset missing: '+f);
const market=read('freelancers.html');assert(market.includes('id="mkApplyForm"')&&market.includes('name="consent" required')&&market.includes('id="mkListings"'),'marketplace application and consent missing');
for(const f of ['freelancers.js','freelancer-listings.js'])new (require('node:vm').Script)(read(f),{filename:f});
assert(fs.existsSync(path.join(out,'social-services.html')),'social department destination missing');
assert(home.indexOf('id="wholesale"')>home.indexOf('id="products"'),'wholesale enquiry must follow the catalogue');
assert(fs.existsSync(path.join(out,'wholesale-request.js')),'wholesale enquiry script missing from build');
assert(read('site-updates.js').includes("href:'/categories.html'"),'mobile category navigation missing');
assert(cart.includes('id="cartContent"')&&cart.includes('cart.js?v='),'cart checkout missing');
assert(cart.includes('site-nav.js?v=')&&!cart.includes('src="app.js?v='),'cart must load lightweight shared navigation');
assert(plus.includes('site-nav.js?v=')&&!plus.includes('src="app.js?v='),'product must load lightweight shared navigation');
assert(home.includes('src="app.js?v='),'homepage catalogue renderer must remain available');
assert(home.includes('rel="preconnect" href="https://gmysuhoebcapigdidnnv.supabase.co"'),'public price connection warm-up missing');
assert(fs.existsSync(path.join(out,'site-nav.js')),'shared navigation JS missing');
assert(!home.includes('id="visual-explore"')&&!home.includes('href="#visual-explore"'),'removed visual category explorer is still linked');
const lovableCatalog=read('catalog.js');
const lovableSandbox={window:{}};
require('node:vm').runInNewContext(lovableCatalog,lovableSandbox);
const lovable=lovableSandbox.window.MasterCatalog.getProduct('lovable-pro');
const lovableVisible=lovable.plans.map((plan,index)=>({plan,index})).filter(({plan})=>!plan.hidden&&plan.available!==false);
assert.deepEqual(Array.from(lovableVisible,({index})=>index),[2],'only the Lovable annual plan should be published');
assert.equal(lovable.plans[2].price,3000,'Lovable annual price');
assert.equal(lovable.plans[4].hidden,true,'ended Lovable plan hidden');
assert.equal(lovable.plans[4].available,false,'ended Lovable plan unavailable');
assert(home.includes('class="shelf-feature" href="/products/lovable-pro.html?plan=2"'),'Lovable annual plan missing from homepage');
assert(!home.includes('/products/lovable-pro.html?plan=4'),'expired Lovable offer linked on homepage');
assert(home.includes('id="search"')&&home.includes('id="catalogSearchSuggestions"'),'search entry points missing');
assert(home.includes('store-search.js?v=20261229-gallery2')&&home.includes('store-search.css?v=20261105-autocomplete1'),'live search scripts not wired');
for(const file of ['store-search.js','store-search.css','shop-start.css'])assert(fs.existsSync(path.join(out,file)),'missing search asset: '+file);

assert(!home.includes('store-visuals.css')&&!home.includes('visual-explore-card'),'deleted category artwork is not loaded');

const inv=read('invoice.html');assert(inv.includes('invoice.js?v=20261127-track-ref1')&&inv.includes('invoice.css?v=20261104-warranty1'),'warranty invoice assets missing');
const crm=read('management.html');
assert(crm.includes('crm-enhance.js?v=20261105-photos1')&&crm.includes('crm-enhance.css?v=20261105-photos1'),'CRM photo and follow-up UI not linked');
for(const entry of ['crm-enhance.js','crm-enhance.css'])assert(fs.existsSync(path.join(out,entry)),'CRM enhancement missing from public build: '+entry);
assert(crm.includes('management.js?v=20261105-photos1')&&crm.includes('management.css?v=20261104-workflow2'),'warranty CRM workflow files not deployed');
const adminPage=read('admin.html');
assert(adminPage.includes('admin-bulk-pricing.js?v=20261104-bulk-price1'),'bulk pricing module not linked');
for(const file of ['admin-control-center.js','admin-control-center.css','admin-bulk-pricing.js'])assert(fs.existsSync(path.join(out,file)),'advanced admin asset missing: '+file);
assert(adminPage.includes('admin-control-center.js?v=20261104-bulk-price1')&&adminPage.includes('admin-control-center.css?v=20261104-bulk-price1'),'admin control center not loaded');
assert(plus.includes('data-product-id="chatgpt-plus"'),'main product identifier missing');
assert(read('robots.txt').includes('Sitemap: '+base+'/sitemap.xml'),'robots.txt sitemap mismatch');
console.log('Verified '+urls.length+' published URLs, product canonical tags, available routes, cart and storefront.');

// Private delivery pages must publish the UI, never its database setup or an indexable receipt.
for(const name of ['delivery.html','delivery-admin.html']){
 assert(fs.existsSync(path.join(out,name)),name+' missing');
 assert(read(name).includes('noindex,nofollow,noarchive'),name+' missing privacy robots directive');
 assert(read(name).includes('name="referrer" content="no-referrer"'),name+' missing referrer protection');
 assert(!urls.some(url=>url.endsWith('/'+name)),name+' must not be indexed');
}
for(const name of ['delivery.js','delivery-admin.js','delivery.css'])assert(fs.existsSync(path.join(out,name)),name+' missing');
assert(!fs.existsSync(path.join(out,'db/delivery_links.sql')),'private delivery SQL leaked');
console.log('PASS: private delivery pages and assets published with noindex/referrer protection; database setup excluded.');

assert(home.includes('id="store-news"')&&home.includes('/store-news.js?v=2')&&fs.existsSync(path.join(out,'store-news.js')),'news strip missing');
assert(market.includes('مجاني 100%')&&!market.includes('id="mkPlan"')&&!read('freelancers.js').includes('featuredUntil'),'free-only marketplace required');
new (require('node:vm').Script)(read('store-news.js'),{filename:'store-news.js'});

const verificationPage=read('social-services.html');const verificationPreview=verificationPage.slice(verificationPage.indexOf('id="verification"'),verificationPage.indexOf('id="socialFilters"'));
assert(verificationPreview.includes('قريبًا')&&(verificationPreview.match(/class="verify-card"/g)||[]).length===13&&!verificationPreview.includes('type="submit"'),'verification preview should show 13 coming-soon platforms without order controls');
assert(home.includes('href="/social-services.html#verification"'),'verification news link missing');

const policies=read('warranty.html');
for(const lang of ['ar','en']){for(let n=1;n<=30;n++)assert.equal((policies.match(new RegExp('id="policy-'+lang+'-'+n+'"','g'))||[]).length,1,'policy clause missing or duplicated');assert(policies.includes('id="policy-services-'+lang+'"'),'other service terms missing');}
assert(home.includes('id="policy-guide"')&&home.includes('class="home-footer-links"'),'policy and store navigation hub missing');
assert(read('product-page.js').includes('Read warranty and refund policy'),'plan-specific policy guide missing');

assert(!home.includes('class="header-vehicle"')&&!home.includes('src="/header-delivery.js'),'homepage vehicle should be removed');
assert(home.includes('class="store-news-track"')&&home.includes('class="store-news-logos"'),'logo ticker missing');
assert(read('store-news.js').includes('requestAnimationFrame')&&read('store-news.js').includes('prefers-reduced-motion'),'ticker animation and motion preference required');
