// Real local synthesis with public model assets and original synthetic text only.
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();
const server=http.createServer((req,res)=>{let p=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(!p.startsWith(root+path.sep)&&p!==root){res.writeHead(403).end();return;}if(p===root)p=path.join(root,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm'}[path.extname(p)]||'application/octet-stream';fs.readFile(p,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime});res.end(e?'Not found':b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
try{const context=await browser.newContext({viewport:{width:780,height:900}}),page=await context.newPage(),requests=[];page.on('dialog',d=>d.accept());
context.on('request',r=>requests.push({url:r.url(),method:r.method(),body:r.postData()}));
await page.goto('http://127.0.0.1:'+server.address().port+'/');
await page.waitForFunction(()=>window.StewardNeuralSpeech&&window.StewardReaderAudio);
await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:30000});
await page.evaluate(()=>{window.__installPromise=window.StewardNeuralSpeech.install();});
await page.waitForFunction(()=>window.StewardNeuralSpeech.status().installed,null,{timeout:300000});
assert.equal(await page.evaluate(()=>window.StewardNeuralSpeech.voices().length),28);
assert.match(await page.evaluate(()=>window.StewardReaderAudio.snapshot().voice.name),/Heart/);
async function speak(voice){
 await page.evaluate(id=>{window.__naturalResult='pending';const u={text:'This original test sentence checks clear and comfortable local narration in Steward.',voice:window.StewardNeuralSpeech.voices().find(v=>v.voiceURI==='kokoro:'+id),rate:1,volume:.2,onstart(){window.__naturalResult='started';},onend(){window.__naturalResult='ended';},onerror(e){window.__naturalResult='error:'+e.error;}};window.StewardNeuralSpeech.speak(u);},voice);
 await page.waitForFunction(()=>window.__naturalResult!=='pending',null,{timeout:150000});
 const result=await page.evaluate(()=>window.__naturalResult);assert.ok(['started','ended'].includes(result),'real voice starts: '+result);
 await page.evaluate(()=>window.StewardNeuralSpeech.dispose());
}
await speak('af_heart');
const before=requests.length;await context.setOffline(true);await speak('bf_emma');
assert.ok(!requests.slice(before).some(r=>r.method!=='GET'||r.body),'offline narration sends no text');
assert.ok(!requests.some(r=>r.url.includes('original%20test')||r.url.includes('original+test')));
assert.ok(!requests.some(r=>r.body?.includes('original test sentence')));
console.log('Real Kokoro Heart (US) and Emma (UK) generated playable local audio; fresh worker offline playback passed; no text upload.');
await context.close();}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
