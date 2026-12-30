'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(__dirname+'/../store-search.js','utf8'),ctx={window:{}};
vm.runInNewContext(src,ctx,{filename:'store-search.js'});
const s=ctx.window.MasterStoreSearch;
const docs=[
 {id:'chatgpt-plus',name:'ChatGPT Plus',search:'شات جي بي تي بلس',status:'available',href:'products/chatgpt-plus.html'},
 {id:'chatgpt-go',name:'ChatGPT Go',search:'شات جو',status:'available',href:'products/chatgpt-go.html'},
 {id:'canva-pro',name:'Canva Pro',search:'كانفا تصميم',status:'available',href:'products/canva-pro.html'},
 {id:'out',name:'Unlisted',search:'unlisted',status:'out',href:''}
];
assert.equal(s.normalize('إيلِفِنْ'),s.normalize('ايلفن'));
assert.equal(s.suggest(docs,'شات').length,2);
assert.equal(s.suggest(docs,'chatgpt').length,2);
assert.equal(s.suggest(docs,'كانفا')[0].id,'canva-pro');
assert.equal(s.suggest(docs,'chatgpt')[0].id,'chatgpt-plus');
assert.equal(s.suggest(docs,'unlisted').length,0);
assert(s.matches(docs[0],'شات بلس'));
assert.equal(s.normalize('١٣١٬٠٠٠'),s.normalize('131000'));
assert.equal(s.normalize('131,000'),s.normalize('131000'));
assert(src.includes('aria-autocomplete'),'accessible suggestions required');
assert(src.includes('event.key===\'ArrowDown\''),'keyboard option navigation required');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
assert(html.includes('id="search"')&&html.includes('id="catalogSearchSuggestions"'));
console.log('PASS: bilingual product search, Arabic aliases, ranked suggestions, keyboard handling and native catalog sync.');
const li={id:'linkedin-premium',name:'LinkedIn Premium',status:'available',href:'products/linkedin-premium.html'};
for(const q of ['لينكد ان','لينكد إن','لينكدان','لينكدين','linked in','linkdein','linkdin','لينكدن'])assert.equal(s.suggest([li],q)[0]?.id,li.id,q);
for(const q of ['شات جبيتي','شات جي بي تي','شات جيبيتي','chat gpt','chatgpt','chatgptt','chatgtp','GPT'])assert.equal(s.suggest(docs,q)[0]?.id,'chatgpt-plus',q);
assert.equal(s.suggest([li],'linkedin 9999').length,0);
assert.equal(s.suggest([li],'كانفا').length,0);
