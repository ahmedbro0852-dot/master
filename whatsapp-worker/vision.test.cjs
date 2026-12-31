const sharp=require('sharp');
const {analyze}=require('./vision.cjs');
const assert=require('node:assert/strict');
(async()=>{
  for (const [text,expected] of [['CapCut Pro',/CapCut/i],['Payment Successful',/إيصال/],['تم التحويل',/إيصال/]]) {
    const img=await sharp(Buffer.from(`<svg width="900" height="180"><rect width="100%" height="100%" fill="white"/><text x="30" y="112" font-size="68" font-family="DejaVu Sans">${text}</text></svg>`)).png().toBuffer();
    const result=await analyze(img,async()=> '');
    console.log(result);assert.match(result,expected);
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
