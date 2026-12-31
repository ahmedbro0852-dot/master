'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

class El{
  constructor(tag='div',id=''){
    this.tagName=tag.toUpperCase();
    this.id=id;
    this.children=[];
    this.listeners={};
    this.attrs={};
    this.dataset={};
    this.hidden=true;
    this.value='';
    this.textContent='';
    this.dir='';
    this.href='';
    this.target='';
    this.rel='';
    this.placeholder='';
    this.selectedIndex=0;
    this.options=[];
  }
  get selectedOptions(){return this.selectedIndex>=0&&this.options[this.selectedIndex]?[this.options[this.selectedIndex]]:[];}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  dispatchEvent(event){event.target??=this;for(const fn of this.listeners[event.type]||[])fn(event);if(typeof this['on'+event.type]==='function')this['on'+event.type](event);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){if(k==='href')this.href='';if(k==='target')this.target='';if(k==='rel')this.rel='';delete this.attrs[k];}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=[];if(this.tagName==='SELECT'){this.options=nodes;const idx=nodes.findIndex(o=>o.value===this.value);this.selectedIndex=idx>=0?idx:(nodes.length?0:-1);if(nodes[this.selectedIndex])this.value=nodes[this.selectedIndex].value;}else{this.children.push(...nodes);}}
  scrollIntoView(){}
  getBoundingClientRect(){return{bottom:100};}
  closest(sel){return sel==='[data-ds-dept]'&&this.dataset.dsDept?this:null;}
}

const ids=['digital-services','ds-form','ds-search','ds-groups','ds-service','ds-details','ds-existing','ds-note','ds-submit','ds-empty','ds-title','ds-bulk','ds-label','ds-extra','ds-help','ds-jump','ds-bridge','search'];
const map=Object.fromEntries(ids.map(id=>[id,new El(id==='ds-service'?'select':id==='ds-form'?'form':'div',id)]));
const docListeners={};
const document={
  documentElement:{lang:'ar'},
  getElementById:id=>map[id]||null,
  createElement:tag=>new El(tag),
  addEventListener:(t,fn)=>(docListeners[t]??=[]).push(fn),
  dispatchEvent:e=>{for(const fn of docListeners[e.type]||[])fn(e);}
};
const winListeners={},opened=[];
const window={
  MasterLocale:{getState:()=>({language:document.documentElement.lang})},
  MasterCatalog:{getProduct:id=>({id,name:id,plans:[{price:100}]})},
  matchMedia:()=>({matches:true}),
  addEventListener:(t,fn)=>(winListeners[t]??=[]).push(fn),
  open:url=>opened.push(url)
};
function Option(text,value){const o=new El('option');o.textContent=text;o.value=value;return o;}
const location={hash:'#digital-services?dept=esim'};
vm.runInNewContext(fs.readFileSync('assets/digital-services.js','utf8'),{window,document,Option,URLSearchParams,location,encodeURIComponent,matchMedia:window.matchMedia});

assert.equal(map['digital-services'].hidden,false);
assert.equal(map['ds-groups'].children.length,18,'18 departments rendered');
assert.equal(map['ds-groups'].children[0].dataset.slug,'esim','eSIM department present');
assert.equal(map['ds-groups'].children[1].dataset.slug,'social','Social/SMM department present');
assert.equal(map['ds-groups'].children[0].attrs['aria-pressed'],'true','hash deep link selects eSIM');

// Verify main search bridge on eSIM, PUBG, and followers
for(const [q,expectedSlug,expectBridgeLink] of [
  ['شريحة سفر','esim',null],
  ['ببجي','games','https://master-game-blond.vercel.app'],
  ['متابعين','social','/social-services.html']
]){
  map.search.value=q;
  map.search.dispatchEvent({type:'input'});
  assert.equal(map['ds-bridge'].hidden,false,'bridge visible for '+q);
  const links=map['ds-bridge'].children[1].children;
  assert(links.some(el=>el.tagName==='BUTTON'),q+' has department button');
  if(expectBridgeLink)assert(links.some(el=>el.href===expectBridgeLink),q+' links to '+expectBridgeLink);
  links[0].onclick();
  assert.equal(map['ds-groups'].children.find(b=>b.attrs['aria-pressed']==='true').dataset.slug,expectedSlug);
}

// Verify English localization switch
document.documentElement.lang='en';
document.dispatchEvent({type:'masterstore:localechange'});
assert.match(map['ds-title'].textContent,/Explore 18 departments/);
assert.equal(map['digital-services'].dir,'ltr');

// Verify WhatsApp quote submission
map['ds-details'].value='Saudi Arabia 10GB 7 days';
map['ds-details'].oninput();
map['ds-form'].onsubmit({preventDefault(){}});
assert.equal(opened.length,1);
assert(opened[0].startsWith('https://wa.me/201500950624?text='));
console.log('PASS: 18 departments (including Travel eSIM, Social/SMM, Games & Gift Cards), main search bridge, deep links, bilingual switch and WhatsApp quote flow.');
