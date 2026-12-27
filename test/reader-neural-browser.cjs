// Exercise UI -> shared controller -> real Kokoro -> native audio.
// Keep native SpeechSynthesisUtterance intact and normal autoplay restrictions.
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();
// Serve the same byte-derived inventory as the real deployment. No worker bypass.
const releaseMarker=JSON.stringify(require('../scripts/verified_release.cjs').makeMarker(root,'a'.repeat(40)));
function zip(files){const chunks=[],central=[];let offset=0;for(const [name,text]of Object.entries(files)){const n=Buffer.from(name),d=Buffer.from(text);let crc=0xffffffff;for(const b of d){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);chunks.push(h,n,d);central.push(c,n);offset+=h.length+n.length+d.length;}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,directory,end]);}
const epub=zip({'mimetype':'application/epub+zip','META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>','book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Original reader test</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/></spine></package>','one.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>A quiet reading</title></head><body><h1>A quiet reading</h1><p>This original paragraph tests a comfortable reading experience, with clear words and room to breathe.</p><p>A second original paragraph checks separate spacing, typography and spoken navigation.</p></body></html>'}).toString('base64');
const server=http.createServer((req,res)=>{if(new URL(req.url,'http://localhost').pathname==='/release-deployment.json'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(releaseMarker);return;}let p=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(!p.startsWith(root+path.sep)&&p!==root){res.writeHead(403).end();return;}if(p===root)p=path.join(root,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.wav':'audio/wav'}[path.extname(p)]||'application/octet-stream';fs.readFile(p,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime});res.end(e?'Not found':b);});});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 try {
  const context=await browser.newContext({viewport:{width:360,height:900}}),page=await context.newPage(),requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  context.on('request',r=>requests.push({url:r.url(),method:r.method(),body:r.postData()}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForFunction(()=>window.StewardNeuralSpeech&&window.StewardReaderAudio&&window.StewardBible);
  assert.equal(await page.evaluate(()=>Function.prototype.toString.call(SpeechSynthesisUtterance).includes('[native code]')),true,'real browser constructor, no permissive stub');
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:30000});
  // The published fixed sample must play before a large model is installed.
  // Reload offline to prove the service-worker copy also works without a model.
  const clip=await page.evaluate(async()=>{const e=StewardNeuralSpeech;if(e.status().installed)throw Error('Unexpected installed model');const d=await e.renderPreview(e.previewText,'bf_emma','cpu');return {backend:d.backend,samples:d.samples.length,ms:d.generationMs};});
  assert.equal(clip.backend,'voice sample');assert.ok(clip.samples>0);assert.equal(clip.ms,0);
  await context.setOffline(true);await page.reload();await page.waitForFunction(()=>window.StewardNeuralSpeech);
  const offlineClip=await page.evaluate(async()=>{const e=StewardNeuralSpeech,d=await e.renderPreview(e.previewText,'bf_emma','cpu');return {backend:d.backend,samples:d.samples.length,installed:e.status().installed};});
  assert.equal(offlineClip.backend,'voice sample');assert.equal(offlineClip.samples,clip.samples);assert.equal(offlineClip.installed,false);
  await context.setOffline(false);
  await page.evaluate(()=>{StewardBridge.updateWorship(w=>{w.options.translation='BSB';});window.StewardBible.open('John 1:1-3');});
  await page.waitForSelector('.bible-verse');
  await page.locator('[data-bible-action="reading-options"]').click();
  await page.locator('#reader-bible-settings [data-reader-settings-tab="voice"]').click();
  await page.locator('#reader-bible-audio .reader-more-voices > summary').click();
  await page.locator('#reader-bible-audio [data-neural-install]').click();
  await page.waitForFunction(()=>window.StewardNeuralSpeech.status().installed,null,{timeout:300000});
  assert.equal(await page.evaluate(()=>window.StewardNeuralSpeech.voices().length),28);
  await page.evaluate(()=>{const original=window.confirm;window.confirm=()=>{window.confirm=original;return false;};});
  await page.locator('#reader-bible-audio [data-neural-install]').click();
  await page.waitForFunction(()=>!StewardNeuralSpeech.status().installing);
  assert.equal(await page.evaluate(()=>StewardNeuralSpeech.status().installed),true,'declining a repair must preserve the installed voice pack');
  // Hold the first cache lookup in an accepted verification, then cancel.
  // No model bytes or installed marker should be removed before a real defect.
  const cancelled=await page.evaluate(async()=>{
   const cache=await caches.open('steward-natural-voices-v1'),manifestURL=new URL('vendor/kokoro/manifest.json',document.baseURI).href;
   const manifest=await (await cache.match(manifestURL)).json(),first=new URL(manifest.files[0].url,document.baseURI).href;
   const original=Cache.prototype.match,confirm=window.confirm;
   let entered,resume,held=false;const start=new Promise(r=>entered=r),gate=new Promise(r=>resume=r);
   Cache.prototype.match=async function(url,...args){if(url===first&&!held){held=true;entered();await gate;}return original.call(this,url,...args);};
   window.confirm=()=>true;
   try{
    const work=StewardNeuralSpeech.install();
    if(!await Promise.race([start.then(()=>true),work.then(()=>false)]))throw Error('Repair did not enter cache verification');
    const during=StewardNeuralSpeech.status().installed;
    StewardNeuralSpeech.cancelDownload();resume();await work;
    return {during,after:StewardNeuralSpeech.status().installed,outcome:StewardNeuralSpeech.status().downloadOutcome,marker:localStorage.getItem('steward.natural-voices.v1')};
   }finally{resume();Cache.prototype.match=original;window.confirm=confirm;}
  });
  assert.deepEqual(cancelled,{during:true,after:true,outcome:'cancelled',marker:'installed'},'cancelled verification preserves healthy installed voices');
  // Simulate one missing asset and a failed fetch. A known-incomplete pack
  // must no longer be advertised; other verified bytes remain available.
  const interrupted=await page.evaluate(async()=>{
   const cache=await caches.open('steward-natural-voices-v1'),manifestURL=new URL('vendor/kokoro/manifest.json',document.baseURI).href;
   const manifest=await (await cache.match(manifestURL)).json(),first=new URL(manifest.files[0].url,document.baseURI).href;
   const original=Cache.prototype.match,fetcher=window.fetch,confirm=window.confirm;
   Cache.prototype.match=async function(url,...args){return url===first?undefined:original.call(this,url,...args);};
   window.fetch=(url,...args)=>url===first?Promise.reject(new TypeError('Synthetic offline repair')):fetcher.call(window,url,...args);
   window.confirm=()=>true;
   try{await StewardNeuralSpeech.install();return {installed:StewardNeuralSpeech.status().installed,outcome:StewardNeuralSpeech.status().downloadOutcome,marker:localStorage.getItem('steward.natural-voices.v1')};}
   finally{Cache.prototype.match=original;window.fetch=fetcher;window.confirm=confirm;}
  });
  assert.deepEqual(interrupted,{installed:false,outcome:'error',marker:null},'known incomplete pack is not advertised after interrupted repair');
  await page.evaluate(()=>StewardNeuralSpeech.install());
  assert.equal(await page.evaluate(()=>StewardNeuralSpeech.status().installed),true,'retry reuses the verified cached files');
  assert.match(await page.evaluate(()=>window.StewardReaderAudio.snapshot().voice.name),/Michael/);
  await page.locator('#reader-bible-settings [data-reader-settings-close]').click();
  const beforeState=await page.evaluate(()=>JSON.stringify(window.StewardBridge.snapshot()));
  async function stop(owner){
   const gear=owner==='bible'?'[data-bible-action="reading-options"]':'[data-reader-action="appearance"]';
   const sheet='#reader-'+owner+'-settings';
   if(!await page.locator(sheet).isVisible())await page.locator(gear).click();
   await page.locator(sheet+' [data-reader-settings-tab="voice"]').click();
   await page.locator('#reader-'+owner+'-audio [data-ra="stop"]').click();
   await page.locator(sheet+' [data-reader-settings-close]').click();
  }
  async function playing(owner,preview=false){
   await page.waitForFunction(({owner,preview})=>{const s=window.StewardReaderAudio.snapshot();return s.state==='error'||(s.owner===owner&&s.preview===preview&&(s.state==='ended'||/^(Reading aloud\.|Previewing your voice settings\.)/.test(s.message)));},{owner,preview},{timeout:150000});
   const state=await page.evaluate(()=>window.StewardReaderAudio.snapshot());
   assert.notEqual(state.state,'error',state.message);assert.equal(state.owner,owner);assert.equal(state.preview,preview);
   assert.equal(errors.length,0,errors.join('\n'));
  }
  // This actual button click failed in v37 before the worker even received text.
  await page.locator('#reader-bible-audio [data-ra="play"]').click();await playing('bible');
  await page.locator('#reader-bible-audio [data-ra="play"]').click();
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().state),'paused');
  await page.locator('#reader-bible-audio [data-ra="play"]').click();await playing('bible');
  await stop('bible');
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().state),'idle');
  await page.locator('#reader-bible-audio [data-ra="voice-quick"]').click();
  await page.locator('#reader-bible-audio [data-ra="preview"]').click();await playing('bible',true);
  await page.locator('#reader-bible-settings [data-reader-settings-close]').click();
  assert.equal(await page.evaluate(()=>StewardReaderAudio.snapshot().owner),'','closing the voice card stops only the preview');
  const sample=await page.evaluate(async()=>{const e=StewardNeuralSpeech;e.dispose();const cached=await e.renderPreview(e.previewText,'am_michael','cpu');return {cached:cached.cached,samples:cached.samples.length,ms:cached.generationMs};});
  assert.equal(sample.cached,true,'same fixed sample is reused even after worker disposal');assert.ok(sample.samples>0);assert.equal(sample.ms,0);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.StewardBridge.snapshot())),beforeState,'listening/preview never completes worship');
  await page.evaluate(data=>window.StewardLocalReader.openFile(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'original-test.epub',{type:'application/epub+zip'}),{kind:'epub',title:'Original reading test',fileId:'original-test'}),epub);
  await page.waitForSelector('#local-reader-body .books-epub-chapter');
  await page.locator('#reader-book-audio [data-ra="play"]').click();await playing('book');
  await stop('book');
  await page.locator('[data-reader-action="appearance"]').click();
  await page.locator('#reader-book-settings [data-reader-settings-tab="voice"]').click();
  // Prepare first: actual UI, no auto-play, then continuous playback of all paragraphs.
  await page.locator('#reader-book-audio [data-ra="prepare-quick"]').click();
  assert.equal(await page.locator('#reader-book-settings [data-reader-settings-tab="saved"]').getAttribute('aria-pressed'),'true');
  await page.locator('#reader-book-saved-settings details').filter({has:page.locator('[data-ra="prepare"]')}).locator(':scope > summary').click();
  await page.locator('#reader-book-audio [data-ra="prepare"]').click();
  await page.waitForFunction(()=>['ready','error'].includes(window.StewardReaderAudio.snapshot().state),null,{timeout:180000});
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().state),'ready');
  const prepared=await page.evaluate(()=>window.StewardReaderAudio.snapshot().buffer.generated);
  await page.locator('#reader-book-settings [data-reader-settings-close]').click();
  await page.locator('#reader-book-audio [data-ra="play"]').click();await playing('book');
  await page.evaluate(()=>{window.StewardReaderAudio.setPreferences({rate:2,volume:.5});window.__bufferGaps=0;
    window.__unwatch=window.StewardReaderAudio.subscribe(s=>{if(s.owner==='book'&&s.state==='buffering')window.__bufferGaps++;});});
  await page.waitForFunction(()=>['ended','error'].includes(window.StewardReaderAudio.snapshot().state),null,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().state),'ended');
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().buffer.generated),prepared,'prepared playback and speed/volume reuse audio');
  assert.equal(await page.evaluate(()=>window.__bufferGaps),0,'no synthesis stalls across prepared paragraphs');
  await page.evaluate(()=>window.__unwatch());
  await page.locator('[data-reader-action="appearance"]').click();
  await page.locator('#reader-book-settings [data-reader-settings-tab="voice"]').click();
  await page.locator('#reader-book-audio [data-ra-pref="voice"]').selectOption('kokoro:bf_emma|en-GB');
  await page.locator('#reader-book-settings [data-reader-settings-close]').click();
  await page.evaluate(()=>window.StewardNeuralSpeech.dispose());
  const beforeRequests=requests.length;await context.setOffline(true);
  await page.locator('#reader-book-audio [data-ra="play"]').click();await playing('book');
  assert.match(await page.evaluate(()=>window.StewardReaderAudio.snapshot().voice.name),/Emma/);
  await page.locator('[data-reader-action="close"]').click();
  assert.equal(await page.evaluate(()=>window.StewardReaderAudio.snapshot().owner),'');
  // Verify the independent production batch worker can infer offline, even
  // when the regular reader is reset, without starting playback.
  const batch=await page.evaluate(async()=>{
    const worker=StewardNeuralSpeech.createBatchRenderer();try{
      const pending=worker.render('This is a private local preparation test.','am_michael','cpu');
      StewardReaderAudio.reset();
      const result=await pending;
      return {samples:result.samples.length,rate:result.sampleRate,state:StewardReaderAudio.snapshot().state};
    }finally{worker.dispose();}
  });
  assert.ok(batch.samples>0&&batch.rate>0);assert.equal(batch.state,'idle');
  // Exercise the actual bounded dual-worker production path offline, not only
  // the synthetic concurrency test. Timings are runner observations, not a
  // benchmark promise for the owner's hardware.
  const dual=await page.evaluate(async()=>{
    StewardNeuralSpeech.dispose();
    const pool=StewardPreparation.createPool(()=>StewardNeuralSpeech.createBatchRenderer(),2),start=performance.now();
    try{
      pool.prime(0,{text:'The first original sentence is prepared locally.'},'am_michael','cpu');
      pool.prime(1,{text:'The second original sentence is prepared locally.'},'am_michael','cpu');
      const one=await pool.take(0),two=await pool.take(1);
      return {samples:[one.samples.length,two.samples.length],rate:[one.sampleRate,two.sampleRate],ms:performance.now()-start,state:StewardReaderAudio.snapshot().state};
    }finally{pool.dispose();}
  });
  assert.ok(dual.samples.every(n=>n>0)&&dual.rate.every(n=>n>0));assert.equal(dual.state,'idle');
  console.log('Actual offline dual-worker inference (runner observation)',dual);
  assert.ok(!requests.slice(beforeRequests).some(r=>r.method!=='GET'||r.body),'offline narration sends no text');
  assert.ok(!requests.some(r=>(r.body||'').includes('original paragraph')));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('Native browser + actual Listen/Preview buttons: real Michael Bible/EPUB, pause/resume, stop, fresh-worker Emma offline, manual completion and cleanup PASS.');
  await context.close();
 } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
