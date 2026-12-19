'use strict';
// Generate public, fixed narration samples using the exact pinned local model.
// No personal book text, account data, credentials or remote TTS service.
// Output is a static build artifact, not user-generated audio.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'assets','voice-previews-v1');
const source=fs.readFileSync(path.join(root,'reader-neural.js'),'utf8'),model=JSON.parse(fs.readFileSync(path.join(root,'vendor/kokoro/manifest.json'),'utf8'));
const voices=source.match(/const VOICES='([^']+)'\.split\(' '\)/)?.[1].split(' ');
const sample=source.match(/const PREVIEW_TEXT='([^']+)'/)?.[1];
assert.equal(voices?.length,28);assert.equal(new Set(voices).size,28);assert.ok(voices.every(v=>/^(af|am|bf|bm)_[a-z]+$/.test(v)));assert.ok(sample&&sample.length<120);
const hash=b=>createHash('sha256').update(b).digest('hex');
function validateWav(b){
 assert.ok(b.length>=46&&b.length<=512*1024&&b.length%2===0);
 for(const [o,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])assert.equal(b.toString('ascii',o,o+4),t);
 const rate=b.readUInt32LE(24),n=b.length-44;
 assert.equal(b.readUInt32LE(4),b.length-8);assert.equal(b.readUInt32LE(16),16);assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt16LE(34),16);assert.equal(b.readUInt16LE(32),2);assert.equal(b.readUInt32LE(28),rate*2);assert.equal(b.readUInt32LE(40),n);
 const duration=n/(2*rate);assert.ok(rate>=16000&&rate<=48000&&duration>=.5&&duration<=10);
 let peak=0;for(let i=44;i<b.length;i+=2)peak=Math.max(peak,Math.abs(b.readInt16LE(i)));assert.ok(peak>100,'Sample must contain audible signal');
 return {bytes:b.length,sha256:hash(b),duration};
}
function check(dir=out){
 const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 assert.equal(m.version,1);assert.equal(m.revision,model.revision);assert.equal(m.text,sample);
 assert.deepEqual(Object.keys(m.files).sort(),[...voices].sort());
 assert.deepEqual(fs.readdirSync(dir).sort(),['manifest.json',...voices.map(v=>v+'.wav')].sort());
 const hashes=new Set();let bytes=0;
 for(const v of voices){const info=validateWav(fs.readFileSync(path.join(dir,v+'.wav')));assert.deepEqual(info,m.files[v]);hashes.add(info.sha256);bytes+=info.bytes;}
 assert.equal(hashes.size,voices.length,'Distinct voice samples expected');
 console.log('Verified '+voices.length+' pinned-model public narration samples; '+bytes+' bytes total.');
}
async function build(){
 const {chromium}=require('playwright');
 const tmp=fs.mkdtempSync(path.join(root,'assets','.voice-preview-build-'));
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/__voice-preview-build.html')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><meta charset="utf-8"><script src="/reader-neural.js"></script>');
  const f=path.resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!f.startsWith(root+path.sep))return res.writeHead(403).end();
  const mime={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream';
  fs.readFile(f,(e,b)=>res.writeHead(e?404:200,{'Content-Type':mime}).end(e?'Not found':b));
 });
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true});const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto('http://127.0.0.1:'+server.address().port+'/__voice-preview-build.html');
  await page.evaluate(()=>StewardNeuralSpeech.install());
  const state=await page.evaluate(()=>StewardNeuralSpeech.status());assert.equal(state.installed,true,state.notice);
  assert.deepEqual(await page.evaluate(()=>StewardNeuralSpeech.voices().map(v=>v.voiceURI.slice(7))),voices);
  assert.equal(await page.evaluate(()=>StewardNeuralSpeech.previewText),sample);
  const files={};
  for(const voice of voices){
   const data=await page.evaluate(async voice=>{
    const engine=StewardNeuralSpeech,r=await engine.render(engine.previewText,voice,'cpu');
    const bytes=new Uint8Array(await engine.wav(r.samples,r.sampleRate).arrayBuffer());let s='';
    for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
   },voice);
   const b=Buffer.from(data,'base64');files[voice]=validateWav(b);fs.writeFileSync(path.join(tmp,voice+'.wav'),b);
   console.log('Generated '+voice+' ('+files[voice].duration.toFixed(2)+' seconds)');
  }
  assert.equal(errors.length,0,errors.join('\n'));
  fs.writeFileSync(path.join(tmp,'manifest.json'),JSON.stringify({version:1,revision:model.revision,text:sample,files},null,2)+'\n');
  check(tmp);fs.rmSync(out,{recursive:true,force:true});fs.renameSync(tmp,out);
 }finally{await browser?.close();server.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
(async()=>{if(process.argv.includes('--check'))check();else await build();})().catch(e=>{console.error(e);process.exitCode=1;});
