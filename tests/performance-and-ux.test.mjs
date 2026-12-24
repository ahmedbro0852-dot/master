import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import handler from '../api/studio.mjs';

process.env.FLOW_BACKEND_URL='https://backend.test';
process.env.FLOW_GATEWAY_SECRET='test-only';
process.env.ROYAL_API_KEY='test-only';

function response(){
 return {
  statusCode:200,
  headers:{},
  setHeader(k,v){this.headers[k]=v},
  status(c){this.statusCode=c;return this},
  json(body){this.body=body;return this}
 };
}

const model={
 model_id:'veo-3.1-lite',
 api_name:'veo-3.1',
 display_name:'Veo 3.1',
 media_type:'video',
 start_image_supported:true,
 prompt_max:4000,
 duration_default:8,
 duration_options:[8],
 aspect_ratios:['landscape','portrait'],
 resolution:'720p',
 prices:[{duration_sec:8,cost_usd_cents:2}]
};

test('quiet session check avoids 401 console errors and skips DB when unauthenticated',async()=>{
 let called=false;
 global.fetch=async()=>{called=true;return Response.json({});};
 const res=response();
 await handler({query:{action:'session'},method:'GET',headers:{cookie:''}},res);
 assert.equal(res.statusCode,200);
 assert.deepEqual(res.body,{authenticated:false});
 assert.equal(called,false);
});

test('quiet session check restores authenticated account and renews cookie',async()=>{
 global.fetch=async()=>Response.json({label:'Test',balance_cents:30,storage_used:0,jobs:[]});
 const res=response();
 await handler({query:{action:'session'},method:'GET',headers:{cookie:'flow_session='+'b'.repeat(64)}},res);
 assert.equal(res.statusCode,200);
 assert.equal(res.body.authenticated,true);
 assert.equal(res.body.balance_cents,30);
 assert.match(res.headers['Set-Cookie'],/Max-Age=31536000/);
});

test('quiet session check clears invalid cookie gracefully instead of 401',async()=>{
 global.fetch=async()=>Response.json({error:'invalid'},{status:401});
 const res=response();
 await handler({query:{action:'session'},method:'GET',headers:{cookie:'flow_session='+'c'.repeat(64)}},res);
 assert.equal(res.statusCode,200);
 assert.deepEqual(res.body,{authenticated:false});
 assert.match(res.headers['Set-Cookie'],/Max-Age=0/);
});

test('public fresh catalog sets CDN Cache-Control header',async()=>{
 global.fetch=async()=>Response.json({data:[model]});
 const res=response();
 await handler({query:{action:'catalog'},method:'GET',headers:{}},res);
 assert.equal(res.statusCode,200);
 assert.equal(res.body.stale,false);
 assert.match(res.headers['Cache-Control'],/s-maxage=60/);
 assert.match(res.headers['Cache-Control'],/stale-while-revalidate=300/);
});

test('critical rendering path avoids CSS @import waterfall and preloads bundle',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const styleCss=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));

 assert.doesNotMatch(styleCss,/@import\s+url\(/);
 assert.doesNotMatch(styleCss,/\.road-scene|\.peek-cat/);
 assert.match(html,/rel="preconnect" href="https:\/\/fonts\.googleapis\.com"/);
 assert.match(html,/rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin/);
 assert.match(html,/rel="preload" href="\/studio\.js" as="script"/);
 assert.match(pkg.scripts.build,/--charset=utf8/);
 assert.match(pkg.scripts.build,/--jsx=automatic/);
 assert.ok(vercel.headers.some(h=>h.source.includes('studio')&&h.headers.some(x=>x.key==='Cache-Control')));
 assert.ok(vercel.headers.some(h=>h.headers.some(x=>x.key==='Content-Security-Policy'&&x.value.includes("frame-ancestors 'none'"))));
});

test('malformed Origin header on POST returns 403 instead of 502',async()=>{
 const res=response();
 await handler({query:{action:'login'},method:'POST',headers:{origin:'not-a-valid-url',host:'studio.test','content-type':'application/json'},body:{code:'MF-000000-000000-000000'}},res);
 assert.equal(res.statusCode,403);
});

test('studio UI uses memoization, RTL bidi isolation, presets, and drag-and-drop',()=>{
 const jsx=readFileSync(new URL('../src.jsx',import.meta.url),'utf8');
 const cat=readFileSync(new URL('../StudioCat.jsx',import.meta.url),'utf8');
 assert.match(cat,/memo\(function StudioCat/);
 assert.match(jsx,/const ICON_PATHS=/);
 assert.match(jsx,/bootCatalogPromise/);
 assert.match(jsx,/<bdi dir="ltr">/);
 assert.match(jsx,/PROMPT_PRESETS/);
 assert.match(jsx,/onDrop=\{onDropImage\}/);
 assert.match(jsx,/className="job-filters"/);
 assert.match(jsx,/error-dismissible/);
 assert.doesNotMatch(jsx,/job_dc8eRYpyUXKHVqf6nEl2wA\.mp4/);
});
