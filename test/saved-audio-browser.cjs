const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();fs.mkdirSync('test-output',{recursive:true});
function zip(files){const chunks=[],central=[];let offset=0;for(const [name,text]of Object.entries(files)){const n=Buffer.from(name),d=Buffer.from(text);let crc=0xffffffff;for(const b of d){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);chunks.push(h,n,d);central.push(c,n);offset+=h.length+n.length+d.length;}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,directory,end]);}
const epub=zip({'mimetype':'application/epub+zip','META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>','book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Original reader test</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/><item id="two" href="two.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>','one.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>A quiet reading</title></head><body><h1>A quiet reading</h1><p>This original paragraph tests a comfortable reading experience, with clear words and room to breathe.</p><p>A second original paragraph checks separate spacing, typography and spoken navigation.</p></body></html>','two.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Another section</title></head><body><h1>Another section</h1><p>The next section tests safe narration cleanup.</p><p>Another paragraph gives the checkpoint test a third audio segment.</p></body></html>'}).toString('base64');
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}if(file===root)file=path.join(root,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm'}[path.extname(file)]||'application/octet-stream';fs.readFile(file,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime});res.end(e?'Not found':b);});});
const neuralSource=fs.readFileSync('reader-neural.js','utf8');
const wavStart=neuralSource.indexOf('function wav('),wavEnd=neuralSource.indexOf('\nfunction ',wavStart+10);
assert.ok(wavStart>=0&&wavEnd>wavStart);
const wavFunction=neuralSource.slice(wavStart,wavEnd);
const fakeEngine=`(function(){${wavFunction}
 window.__renders=0;
 const voices=[{name:'Kokoro Michael',voiceURI:'kokoro:am_michael',lang:'en-US',localService:true,neural:true}];
 window.StewardNeuralSpeech={supported:true,voices:()=>window.__noModel?[]:voices,wav,mount(){},cancel(){},dispose(){},cancelGeneration(){},
 createBatchRenderer(){let closed=false;return {dispose(){closed=true;},async render(...args){window.__batchRenders=(window.__batchRenders||0)+1;(window.__batchTexts||=[]).push(args[0]);if(window.__holdThird&&window.__batchRenders>1)await new Promise(()=>{});const result=await window.StewardNeuralSpeech.render(...args);if(closed)throw Error('cancelled batch');return result;}};},
 render:async()=>{window.__renders++;if(window.__noModel||localStorage.getItem('forbid-render'))throw Error('Unexpected model use');await new Promise(r=>setTimeout(r,window.__renderDelay||20));
 const samples=new Float32Array(24000);for(let i=0;i<samples.length;i++)samples[i]=.02*Math.sin(i/20);return {samples,sampleRate:24000,generationMs:20,backend:'test'};}};
})();`;
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
const origin='http://127.0.0.1:'+server.address().port;
let contexts=[];
async function setup(noModel=false){
 const context=await browser.newContext({viewport:{width:360,height:900},serviceWorkers:'block'});contexts.push(context);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',route=>{const url=route.request().url();if(url.endsWith('/reader-neural.js'))return route.fulfill({body:fakeEngine,contentType:'application/javascript'});return url.startsWith(origin)?route.continue():route.abort();});
 await page.addInitScript(no=>{window.__noModel=no;},noModel);await page.goto(origin);
 await page.waitForFunction(()=>window.StewardSavedAudio?.status().available&&window.StewardBible);
 return {context,page,errors};
}
async function bible(page,ref='John 1:1-3'){await page.evaluate(ref=>window.StewardBible.open(ref),ref);await page.waitForSelector('.bible-verse');}
async function gear(page,owner='bible'){await page.locator(owner==='bible'?'[data-bible-action="reading-options"]':'[data-reader-action="appearance"]').click();await page.locator('#reader-'+owner+'-settings [data-reader-settings-tab="saved"]').click();}
async function done(page,owner='bible'){await page.locator('#reader-'+owner+'-settings [data-reader-settings-close]').click();}
async function waitSaved(page){await page.waitForFunction(()=>window.StewardSavedAudio.list().length===1);await page.waitForTimeout(100);}
try{
 const a=await setup(),p=a.page;await bible(p);const before=await p.evaluate(()=>JSON.stringify(StewardBridge.snapshot()));
 assert.equal(await p.evaluate(()=>StewardSavedAudio.list().length),0,'no automatic storage');
 await gear(p);await p.locator('#reader-bible-audio [data-saved="save"]').click();await waitSaved(p);
 assert.equal(await p.evaluate(()=>StewardReaderAudio.snapshot().state),'ready','saving never autoplays');
 assert.equal(await p.evaluate(()=>JSON.stringify(StewardBridge.snapshot())),before,'saving cannot mark read');
 const first=await p.evaluate(()=>StewardSavedAudio.list()[0]);assert.equal(first.voice,'am_michael');assert.ok(first.bytes>44);
 const renders=await p.evaluate(()=>__renders);await done(p);
 await p.screenshot({path:'test-output/saved-bible-reading-360.png',fullPage:true});
 await bible(p,'Mark 1:1-3');await bible(p);await p.locator('#reader-bible-audio [data-ra="play"]').click();
 await p.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.saved);
 assert.equal(await p.evaluate(()=>__renders),renders,'leaving and returning reuses saved audio');
 await p.evaluate(()=>{StewardReaderAudio.stop();localStorage.setItem('forbid-render','1');});
 await p.reload();await p.waitForFunction(()=>StewardSavedAudio?.list().length===1);await bible(p);
 await p.waitForSelector('#reader-bible-audio .reader-saved-badge:not([hidden])');
 await a.context.setOffline(true);
 await p.locator('#reader-bible-audio [data-ra="play"]').click();await p.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.saved&&StewardReaderAudio.snapshot().state==='playing');
 assert.equal(await p.evaluate(()=>__renders),0,'offline saved replay after reload must not rerun model');
 await p.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.pocket&&StewardReaderAudio.snapshot().state==='playing');
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await p.evaluate(()=>StewardReaderAudio.snapshot().state),'playing','fully prepared pocket track must not pause merely when hidden');
 await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(await p.evaluate(()=>navigator.mediaSession?.metadata?.title),'Steward reading','generic media metadata');
 await a.context.setOffline(false);
 await p.evaluate(()=>StewardReaderAudio.stop());await gear(p);
 await p.screenshot({path:'test-output/saved-bible-voice-360.png',fullPage:true});
 await p.locator('#reader-bible-audio [data-transfer-narration] > summary').click();
 const downloadPromise=p.waitForEvent('download');await p.locator('#reader-bible-audio [data-saved="export"]').click();const download=await downloadPromise;
 const downloaded=await download.path(),file=fs.readFileSync(downloaded);assert.equal(file.subarray(0,8).toString(),'STWAUD1\n');
 const length=file.readUInt32LE(8),manifest=JSON.parse(file.subarray(12,12+length));assert.ok(!JSON.stringify(manifest).includes('beginning'),'no source text in manifest');assert.ok(!('owner'in manifest),'no account identifiers in transfer');
 const b=await setup(true),q=b.page;await bible(q);await gear(q);
 await q.locator('#reader-bible-audio [data-saved-file]').setInputFiles({name:'original.steward-audio',mimeType:'application/octet-stream',buffer:file});await waitSaved(q);
 await done(q);await q.locator('#reader-bible-audio [data-ra="play"]').click();await q.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.saved);
 assert.equal(await q.evaluate(()=>__renders),0,'imported audio plays without a model');
 await q.evaluate(()=>StewardReaderAudio.stop());await gear(q);
 const corrupt=Buffer.from(file);corrupt[corrupt.length-1]^=1;
 await q.locator('#reader-bible-audio [data-saved-file]').setInputFiles({name:'bad.steward-audio',mimeType:'application/octet-stream',buffer:corrupt});
 await q.waitForFunction(()=>/damaged|changed/i.test(document.querySelector('#reader-bible-audio [data-saved-status]').textContent));
 assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),1,'bad import must preserve good recording');
 await done(q);await bible(q,'Mark 1:1-3');await gear(q);
 await q.locator('#reader-bible-audio [data-saved-file]').setInputFiles({name:'wrong-reading.steward-audio',mimeType:'application/octet-stream',buffer:file});
 await q.waitForFunction(()=>/does not match/i.test(document.querySelector('#reader-bible-audio [data-saved-status]').textContent));assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),1);
 await q.evaluate(()=>StewardSavedAudio.setOwner('synthetic-user'));assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),0);
 await q.evaluate(()=>StewardSavedAudio.setOwner(null));assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),1);
 await done(q);await bible(q);await q.locator('#reader-bible-audio [data-ra="play"]').click();await q.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.saved);
 const guardResult=await q.evaluate(async()=>{const prepared=StewardBufferedAudio.preparedData();let keep=true;const action=StewardSavedAudio.save(prepared,()=>keep);keep=false;try{await action;return 'bad';}catch{return 'cancelled';}});
 assert.equal(guardResult,'cancelled');assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),1);
 await q.evaluate(()=>StewardReaderAudio.stop());await gear(q);
 await q.locator('#reader-bible-audio [data-saved-library] > summary').click();
 await q.locator('#reader-bible-audio [data-saved-delete]').click();
 await q.waitForFunction(()=>StewardSavedAudio.list().length===0);assert.equal(await q.evaluate(()=>StewardSavedAudio.status().bytes),0);
 await p.evaluate(()=>localStorage.removeItem('forbid-render'));await done(p);
 const bookId=await p.evaluate(async data=>{
  const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'original-test.epub',{type:'application/epub+zip'}),outline=await StewardLocalReader.inspectEpub(file);
  const id=StewardBooks.createFromEpub(outline);
  await StewardBookFiles.put({id,kind:'epub',name:file.name,size:file.size,blob:file,outline});
  if(!StewardBridge.updateBooks(books=>{const b=books.find(x=>x.id===id);b.mediaSize=file.size;
    b.plan={title:'Two complete sections',outlineId:'',sessions:[{id:'whole-1',label:'First section',epubStart:1,epubEnd:1},{id:'whole-2',label:'Second section',epubStart:2,epubEnd:2}]};}))throw Error('test book not saved');
  await StewardBookFiles.readBook(id,'whole-1');return id;
 },epub);
 await p.waitForSelector('#local-reader-body .books-epub-chapter');await gear(p,'book');
 await p.locator('#reader-book-audio [data-saved="save"]').click();await p.waitForFunction(()=>StewardSavedAudio.list().length===2);
 assert.equal(await p.evaluate(()=>StewardReaderAudio.snapshot().state),'ready');
 const beforeBatch=await p.evaluate(()=>__renders);
 // Pause exactly after the first matching portion is verified. No model call is needed.
 await p.evaluate(()=>{const pause=()=>{const s=StewardLocalReader.wholeStatus();if(s.state==='preparing'&&s.done===1){window.removeEventListener('steward:whole-audio',pause);StewardLocalReader.pauseWhole();}};window.addEventListener('steward:whole-audio',pause);});
 await p.locator('#reader-book-audio [data-saved="whole"]').click();
 await p.waitForFunction(()=>StewardLocalReader.wholeStatus().state==='paused');
 assert.equal(await p.evaluate(()=>__renders),beforeBatch,'already saved portion is verified without synthesis');
 // Resume, then interrupt after the first segment of the second portion.
 await p.evaluate(()=>{window.__renderDelay=200;const fn=()=>{const j=StewardLocalReader.queueStatus().jobs[0];if(j?.state==='preparing'&&j.segment===1&&j.segments>1){window.removeEventListener('steward:whole-audio',fn);StewardLocalReader.pauseJob(j.key);}};window.addEventListener('steward:whole-audio',fn);});
 await p.locator('#reader-book-audio [data-saved="whole"]').click();
 await p.waitForFunction(()=>{const j=StewardLocalReader.queueStatus().jobs[0];return j?.state==='paused'&&j.segment===1;});
 const checkpoint=await p.evaluate(()=>StewardLocalReader.queueStatus().jobs[0]);assert.ok(checkpoint.segments>1);
 const previousRenders=await p.evaluate(()=>__batchRenders);
 // Reload with the task manually paused; progress must survive, no autoplay.
 await p.reload();await p.waitForFunction(()=>StewardLocalReader?.queueStatus().jobs[0]?.state==='paused');
 assert.equal(await p.evaluate(()=>StewardLocalReader.queueStatus().jobs[0].segment),1);
 assert.equal(await p.evaluate(()=>window.__batchRenders||0),0);
 await p.evaluate(id=>StewardBookFiles.readBook(id,'whole-1'),bookId);
 await p.waitForSelector('#local-reader-body .books-epub-chapter');await gear(p,'book');
 await p.evaluate(()=>{window.__renderDelay=1000;window.__holdThird=true;});
 await p.locator('#reader-book-audio [data-saved="whole"]').click();
 await p.waitForFunction(()=>window.__batchRenders===1);
 // This is the owner's reported workflow: close the reader while synthesis
 // is underway and verify that the task continues outside its dialog.
 await p.locator('#reader-book-audio [data-saved="whole-minimize"]').click();
 assert.equal(await p.locator('#steward-file-reader').isVisible(),false);
 await p.waitForFunction(()=>{const j=StewardLocalReader.queueStatus().jobs[0];return j?.state==='preparing'&&j.segment===2;});
 assert.equal(await p.locator('#narration-queue').isVisible(),true);
 assert.match(await p.evaluate(()=>__batchTexts[0]),/next section tests safe narration cleanup/,'first checkpoint reused; reader close did not cancel generation');
 await p.waitForFunction(()=>window.__batchRenders===2);
 const queue=p.locator('#narration-queue'),summary=queue.locator(':scope > summary');
 const compact=async width=>{await p.setViewportSize({width,height:900});const box=await queue.boundingBox();assert.ok(box&&box.width<=60&&box.height<=60,'Floating preparation occupies at most 60 × 60 CSS pixels at '+width);assert.equal(await queue.locator('[data-queue-title]').isVisible(),false);assert.equal(await queue.locator('.narration-queue-body').isVisible(),false);};
 assert.equal(await queue.getAttribute('open'),null,'Preparation defaults to compact');
 for(const width of [360,780,1280])await compact(width);
 await compact(360);
 assert.match(await queue.locator('[data-queue-percent]').textContent(),/^\d+%$/,'Actual task progress appears in the ring');
 assert.equal(await queue.locator('.queue-ring-fill').getAttribute('stroke-dasharray'),(await queue.locator('[data-queue-percent]').textContent()).replace('%','')+' 100');
 await p.screenshot({path:'test-output/narration-queue-compact-360.png',fullPage:true});
 await summary.focus();await p.keyboard.press('Enter');
 assert.equal(await queue.locator('.narration-queue-body').isVisible(),true);
 assert.equal(await queue.locator('.queue-preferences').getAttribute('open'),null,'Preparation administration is disclosed separately');
 assert.equal(await queue.locator('[data-queue-action="pause"]').isVisible(),true);
 await p.screenshot({path:'test-output/narration-queue-active-360.png',fullPage:true});
 await queue.locator('[data-queue-minimize]').click();await compact(360);
 assert.equal(await p.evaluate(()=>StewardLocalReader.queueStatus().jobs[0].state),'preparing','Minimizing never pauses preparation');
 // Hold an in-flight queue for update without losing durable checkpoints.
 await p.evaluate(()=>StewardLocalReader.holdForUpdate());
 await p.waitForFunction(()=>StewardLocalReader.queueStatus().updateHeld&&!StewardLocalReader.queueStatus().updateSettling);
 assert.equal(await p.evaluate(()=>StewardLocalReader.queueStatus().jobs[0].segment),2);
 assert.equal(await p.evaluate(()=>StewardLocalReader.queueStatus().jobs[0].auto),true);
 // Confirmed work automatically resumes after page reload, while manually
 // paused work stayed paused above. No model call for the two saved segments.
 await p.reload();await p.waitForFunction(()=>StewardLocalReader?.queueStatus().jobs[0]?.state==='ready',null,{timeout:45000});
 assert.equal(await p.evaluate(()=>__batchRenders),checkpoint.segments-2,'confirmed job automatically resumes without regenerating saved segments');
 assert.match(await p.evaluate(()=>__batchTexts[0]),/Another paragraph gives the checkpoint test/,'only unfinished segment restarts');
 assert.equal(await p.evaluate(id=>StewardSavedAudio.bookSummary(id).count,bookId),2,'all readable sections saved');
 assert.equal(await p.locator('#narration-queue [data-queue-percent]').textContent(),'✓','Ready task remains a compact check');
 await p.setViewportSize({width:1280,height:900});
 const originTab=await p.evaluate(()=>StewardBridge.activeTab()),bell=p.locator('#activity-bell'),popover=p.locator('#activity-popover');
 await bell.click();await popover.waitFor({state:'visible'});
 assert.equal(await p.evaluate(()=>StewardBridge.activeTab()),originTab,'Desktop bell preserves the current route');
 assert.equal(await p.locator('#activity-popover #activity-inbox').count(),1,'The existing inbox is moved, not copied');
 await p.waitForFunction(()=>document.querySelector('#activity-inbox').textContent.includes('Book narration is ready'));
 await p.screenshot({path:'test-output/notifications-popover-1280.png',fullPage:true});
 await p.keyboard.press('Escape');await popover.waitFor({state:'hidden'});
 assert.equal(await bell.getAttribute('aria-expanded'),'false');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'activity-bell');
 await bell.click();await popover.waitFor({state:'visible'});
 await p.locator('#activity-read').click();await p.waitForFunction(()=>document.querySelector('#activity-count').hidden);
 await p.locator('#activity-popover-all').click();await popover.waitFor({state:'hidden'});
 assert.equal(await p.locator('#screen-activity').isVisible(),true);
 assert.equal(await p.locator('#screen-activity #activity-inbox').count(),1);
 assert.equal(await p.locator('#activity-inbox .unread').count(),0,'Read state is shared with the full Activity page');
 await p.locator('#screen-activity [data-return-source]').click();
 await p.setViewportSize({width:360,height:900});
 await bell.click();await p.waitForFunction(()=>document.querySelector('#activity-inbox').textContent.includes('Book narration is ready'));
 assert.equal(await popover.isVisible(),false,'Phone uses the full Activity page');
 assert.equal(await p.locator('#screen-activity').isVisible(),true);
 assert.equal(await p.locator('#activity-queue #narration-queue').count(),1,'one preparation manager moves into Activity');
 // Activity now returns to its actual source rather than always to More.
 const returnLink=p.locator('#screen-activity [data-return-source]');
 const source=await returnLink.getAttribute('data-tab');
 assert.ok(['today','worship','bible','books','more','settings','study'].includes(source));
 await returnLink.click();
 await p.waitForSelector('#screen-'+source+':not([hidden])');
 await p.evaluate(id=>StewardBookFiles.readBook(id,'whole-1'),bookId);
 await p.waitForSelector('#local-reader-body .books-epub-chapter');await gear(p,'book');
 const completeRenders=await p.evaluate(()=>__renders);
 await p.locator('#reader-book-audio [data-saved="whole"]').click();
 await p.waitForFunction(()=>StewardLocalReader.queueStatus().jobs[0]?.state==='ready',null,{timeout:45000});
 assert.equal(await p.evaluate(()=>__renders),completeRenders,'checking whole-book audio reuses both portions');
 assert.equal(await p.evaluate(id=>Object.keys(StewardBridge.snapshot().books.find(b=>b.id===id).completed).length,bookId),0,'preparation does not complete reading');
 await p.screenshot({path:'test-output/whole-book-settings-360.png',fullPage:true});
 await done(p,'book');await p.evaluate(()=>StewardLocalReader.close());
 await p.screenshot({path:'test-output/narration-queue-360.png',fullPage:true});
 await p.evaluate(id=>StewardBookFiles.readBook(id,'whole-1'),bookId);await p.waitForSelector('#local-reader-body .books-epub-chapter');await gear(p,'book');
 await done(p,'book');
 await p.evaluate(id=>StewardBookFiles.readBook(id,'whole-2'),bookId);
 await p.waitForSelector('#reader-book-audio .reader-saved-badge:not([hidden])');
 await p.locator('#reader-book-audio [data-ra="play"]').click();
 await p.waitForFunction(()=>StewardReaderAudio.snapshot().buffer?.saved);
 assert.equal(await p.evaluate(()=>__renders),completeRenders,'later portion plays saved whole-book audio');
 await p.evaluate(()=>StewardLocalReader.close());
 assert.equal(await p.evaluate(id=>StewardBooks.completeSession(id,'whole-1'),bookId),true);
 assert.equal(await p.locator('.reader-cleanup-dialog').count(),0,'not prompted at partial completion');
 assert.equal(await p.evaluate(id=>StewardBooks.completeSession(id,'whole-2'),bookId),true);
 await p.waitForSelector('.reader-cleanup-dialog[open]');
 await p.locator('.reader-cleanup-dialog [data-cleanup="keep"]').click();
 assert.equal(await p.evaluate(id=>StewardSavedAudio.bookSummary(id).count,bookId),2,'keeping narration preserves it');
 await p.evaluate(id=>StewardSavedAudioUI.manageBook(id),bookId);
 await p.waitForSelector('.reader-cleanup-dialog[open]');
 await p.locator('.reader-cleanup-dialog [data-cleanup="delete"]').click();
 await p.waitForFunction(id=>StewardSavedAudio.bookSummary(id).count===0,bookId);
 assert.equal(await p.evaluate(()=>StewardSavedAudio.list().length),1,'other Bible recording preserved');
 assert.equal(await p.evaluate(async id=>!!(await StewardBookFiles.get(id)),bookId),true,'original EPUB preserved');
 assert.equal(await p.evaluate(id=>Object.keys(StewardBridge.snapshot().books.find(b=>b.id===id).completed).length,bookId),2,'completed reading history preserved');
 await p.screenshot({path:'test-output/saved-book-reading-360.png',fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no mobile horizontal overflow');
 assert.equal(a.errors.length,0,a.errors.join('\n'));assert.equal(b.errors.length,0,b.errors.join('\n'));
 console.log('Saved narration PASS: opt-in save, no autoplay, reopen/reload reuse, offline replay, source/voice integrity, private transfer, fresh no-model playback, corrupt/wrong-source rejection, owner isolation, cancelled save, deletion and EPUB controls.');
}finally{for(const c of contexts)await c.close();await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
