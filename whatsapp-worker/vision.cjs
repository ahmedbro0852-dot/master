'use strict';
const sharp = require('sharp');
const {createWorker} = require('tesseract.js');
const fs = require('node:fs');
const path = require('node:path');
let running = false;
async function readText(image) {
  if (running) return '';
  running = true;
  let worker;
  try {
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wa-ocr-'));
    try {
      for (const code of ['eng','ara']) {
        const {langPath}=require('@tesseract.js-data/'+code);
        const file=code+'.traineddata.gz';
        fs.symlinkSync(path.join(langPath,file),path.join(dir,file));
      }
      worker=await createWorker('eng+ara',1,{langPath:dir,cacheMethod:'none'});
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
    const {data} = await worker.recognize(image);
    if (data.confidence < 35) return '';
    const lines = data.text.split('\n').map(l=>l.trim()).filter(Boolean);
    if (/ايصال|إيصال|تم التحويل|عملية ناجحة|تحويل ناجح|تم الدفع|transaction (successful|id)|receipt|payment successful|money sent/i.test(data.text)) return 'إيصال التحويل للمراجعة';
    const safe = lines.filter(l=>!/(?:[0-9٠-٩][ .-]*){5}|@|https?:|كلمة المرور|رمز التحقق|password|otp|\bpin\b/i.test(l)).join(' ').slice(0,320);
    return safe.length>=3 ? 'نص ظاهر بالصورة للاستفسار فقط: '+safe : '';
  } finally {
    if (worker) await worker.terminate();
    running=false;
  }
}

async function analyze(bytes, recognize) {
  if (!bytes?.length || bytes.length > 8 * 1024 * 1024) return '';
  const image = sharp(bytes, { limitInputPixels: 20000000 })
    .rotate()
    .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true });
  const jpeg = await image.jpeg({ quality: 82 }).toBuffer();
  // Fast cloud Vision AI first (~1.8s on Gemini 3.5 with MoonAPI/Spookey failover);
  // fall back to local CPU Tesseract OCR only if all cloud providers fail.
  const semantic = typeof recognize === 'function' ? await recognize('image', jpeg).catch(() => '') : '';
  if (semantic) return semantic;
  const local = await readText(jpeg).catch(() => '');
  return local;
}
module.exports={analyze};

// Cache a single synthetic test per configured vision model. No customer media in diagnostics.
module.exports.check = async (dir, recognize)=>{
  const marker=path.join(dir,'.vision-check-v2.json');
  const model=[
    process.env.GEMINI_API_KEY ? (process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite') : '',
    process.env.WA_VISION_MODEL || process.env.AI_MODEL || 'default'
  ].filter(Boolean).join('|');
  try {
    const saved=JSON.parse(fs.readFileSync(marker,'utf8'));
    if(saved.model===model && saved.result?.local && saved.result?.provider) return saved.result;
  } catch {}
  const sample=fs.readFileSync(path.join(__dirname,'vision-sample.jpg'));
  const matches=s=>/cap\s*cut|كاب\s*كات/i.test(s);
  const local=matches(await analyze(sample,async()=>''));
  const provider=matches(await recognize('image',sample).catch(()=>''));
  const result={local,provider};
  try {fs.writeFileSync(marker,JSON.stringify({model,result}),{mode:0o600});} catch {}
  return result;
};
