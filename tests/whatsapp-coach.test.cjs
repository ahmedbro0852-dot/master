'use strict';
const assert = require('node:assert/strict');
const ai = require('../lib/whatsapp-ai.cjs');
const coach = require('../lib/whatsapp-coach.cjs');
const env = { AI_API_KEY:'test',AI_BASE_URL:'https://mock.invalid/v1' };
const fetcher = async url => {
  if (!url.includes('master_store_plans')) throw Error('offline');
  return {ok:true,json:async()=>[{product_id:'capcut-pro',plan_index:2,price_piasters:36500,available:true}]};
};
async function run() {
  const focus=coach.describe('بكام',{text:'300 جنيه /products/capcut-pro.html?plan=2'});
  const ask=(text,ctx={},history=[])=>ai.generateWhatsAppReply({text,customerContext:ctx,history,settings:{ai_provider:'catalog_only'},fetcher,env:{}});
  const ctx={memory:{focus}};
  assert.match((await ask('سعره بكام؟',ctx)).text,/365 جنيه/);
  assert.doesNotMatch((await ask('سعره بكام؟')).text,/365 جنيه/);
  assert.doesNotMatch((await ask('سعره بكام؟',ctx,[{role:'user',content:'ابدأ من جديد'}])).text,/365 جنيه/);
  assert.equal((await ask('ابدأ من جديد',ctx)).intent,'reset');
  assert.equal(coach.describe('عايز ادفع',{text:'',setHandoff:true}).stage,'support');
  assert.equal(coach.describe('هاخدها',{text:'',intent:'checkout'}).stage,'ready');
  assert.ok(coach.describe('انت نسيت',{text:'x'}).flag);
  assert.equal(await coach.recognize('audio',Buffer.from('OggS'),env,async(url,opts)=>{
    assert.match(url,/audio\/transcriptions$/);
    assert.equal(opts.body.get('file').type,'audio/ogg');
    return {ok:true,json:async()=>({text:'سعر كاب كات'})};
  }),'سعر كاب كات');
  const receipt=await coach.recognize('image',Buffer.from([255,216,255]),env,async()=>({ok:true,json:async()=>({choices:[{message:{content:'RECEIPT'}}]})}));
  assert.equal((await ask(receipt)).setHandoff,true);
  assert.equal(await coach.recognize('audio',Buffer.from('OggS'),env,async()=>({ok:false})), '');
  await assert.rejects(coach.bounded([Buffer.alloc(12)],10),/media_limit/);

  // Multi-provider Vision: Gemini primary with WebP & in-place redaction (keeps poster details, strips URLs/phones/emails/passwords)
  const webpBytes = Buffer.from('RIFF\x10\x00\x00\x00WEBP1234');
  assert.equal(coach.detectImageMime(webpBytes), 'image/webp');
  assert.equal(coach.detectImageMime(Buffer.from([137,80,78,71,13,10])), 'image/png');
  const gemEnv = {
    GEMINI_API_KEY: 'gem-test',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    AI_API_KEY: 'moon-test',
    AI_BASE_URL: 'https://moon.invalid/v1',
    AI_BACKUP_API_KEY: 'spook-test',
    AI_BACKUP_BASE_URL: 'https://spook.invalid/v1'
  };
  const gemSummary = await coach.recognize('image', webpBytes, gemEnv, async (url) => {
    assert.match(url, /generativelanguage\.googleapis\.com.*gemini-3\.5-flash-lite:generateContent/);
    return {
      ok: true,
      json: async () => ({
        candidates: [{
          content: {
            parts: [
              { thought: true, text: 'hidden chain of thought' },
              { text: 'عرض Cursor Pro + Grok 4 — 100000 نقطة\nالتفعيل على إيميلك test@example.com أو 01500950624\nhttps://master-pi-six.vercel.app\nPassword: secret123\nالسعر 450 جنيه لمدة شهر' }
            ]
          }
        }]
      })
    };
  });
  assert(gemSummary.includes('Cursor Pro'), 'should preserve product name');
  assert(gemSummary.includes('100000'), 'should preserve 6-digit credit counts');
  assert(gemSummary.includes('450 جنيه'), 'should preserve offer price');
  assert(!gemSummary.includes('test@example.com'), 'should redact email in-place');
  assert(!gemSummary.includes('01500950624'), 'should redact phone in-place');
  assert(!gemSummary.includes('https://'), 'should redact URL in-place');
  assert(!gemSummary.includes('secret123'), 'should drop password line');
  assert(!gemSummary.includes('hidden chain'), 'should strip Gemini thought parts');

  // Vision failover: Gemini fails -> MoonAPI fails -> Spookey backup succeeds
  const calls = [];
  const backupVision = await coach.recognize('image', Buffer.from([255,216,255]), gemEnv, async (url) => {
    calls.push(url);
    if (url.includes('spook.invalid')) {
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'اشتراك Canva Pro سنوي على إيميلك الشخصي' } }] }) };
    }
    return { ok: false, status: 503 };
  });
  assert(backupVision.includes('Canva Pro'));
  assert(calls.some(u => u.includes('generativelanguage.googleapis.com')));
  assert(calls.some(u => u.includes('moon.invalid')));
  assert(calls.some(u => u.includes('spook.invalid')));

  // Audio failover: Whisper fails -> Gemini native audio succeeds
  const gemAudio = await coach.recognize('audio', Buffer.from('OggS1234'), gemEnv, async (url) => {
    if (url.includes('audio/transcriptions')) return { ok: false, status: 404 };
    assert.match(url, /generativelanguage\.googleapis\.com/);
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'عايز عرض شات جي بي تي بلس' }] } }] }) };
  });
  assert.equal(gemAudio, 'عايز عرض شات جي بي تي بلس');

  console.log('PASS: conversation isolation, reset, live price, review flags, voice+Gemini fallback, multi-provider vision failover, in-place redaction, receipt and size limits');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
