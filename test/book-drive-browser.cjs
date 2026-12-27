'use strict';
// Real app, EPUB analyzer, IndexedDB, plan normalization and encrypted book
// payloads in Chromium. The Drive API and OAuth account are synthetic.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=process.cwd();fs.mkdirSync('test-output',{recursive:true});
function zip(files){const chunks=[],central=[];let offset=0;for(const [name,text]of Object.entries(files)){const n=Buffer.from(name),d=Buffer.from(text);let crc=0xffffffff;for(const b of d){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);chunks.push(h,n,d);central.push(c,n);offset+=h.length+n.length+d.length;}const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,directory,end]);}
const epub=zip({'mimetype':'application/epub+zip','META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>','book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Original reader test</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/><item id="two" href="two.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>','one.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>A quiet reading</title></head><body><h1>A quiet reading</h1><p>This original paragraph tests a comfortable reading experience, with clear words and room to breathe.</p><p>A second original paragraph checks separate spacing, typography and spoken navigation.</p></body></html>','two.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Another section</title></head><body><h1>Another section</h1><p>The next section tests safe narration cleanup.</p><p>Another paragraph gives the checkpoint test a third audio segment.</p></body></html>'}).toString('base64');
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}if(file===root)file=path.join(root,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm'}[path.extname(file)]||'application/octet-stream';fs.readFile(file,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime});res.end(e?'Not found':b);});});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
  const files=new Map(),pending=new Map();let serial=0,deny=false,realUploads=0,bookUploads=0,bibleUploads=0,probes=0;
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 const meta=f=>{const {body,...out}=f;return out;};
 async function routeAPI(route){
  const request=route.request(),u=new URL(request.url()),method=request.method();
  if(method==='OPTIONS'){return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,x-upload-content-type,x-upload-content-length','Access-Control-Expose-Headers':'Location'}});}
  assert.equal(request.headers().authorization,'Bearer synthetic-account-token');
  if(deny&&method==='POST')return json(route,{error:{message:'denied'}},403);
  if(u.pathname.endsWith('/about'))return json(route,{storageQuota:{limit:'100000000',usage:'1000'}});
  if(u.pathname==='/drive/v3/files'&&method==='GET'){const q=u.searchParams.get('q')||'';return json(route,{files:[...files.values()].filter(f=>!f.trashed&&(q.includes('stewardArchiveFolder')?f.appProperties.stewardArchiveFolder==='v1':q.includes("value='"+f.appProperties.stewardArchive+"'"))).map(meta)});}
  if(u.pathname==='/drive/v3/files'&&method==='POST'){
   const m=request.postDataJSON();assert.equal(m.name,'Steward');assert.equal(m.mimeType,'application/vnd.google-apps.folder');assert.equal(m.appProperties.stewardArchiveFolder,'v1');
   const f={...m,id:'synthetic-folder-'+(++serial),ownedByMe:true,shared:false,trashed:false,createdTime:'2026-01-01T00:00:00Z'};files.set(f.id,f);return json(route,meta(f));
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
   const m=request.postDataJSON(),id='synthetic-file-'+(++serial);pending.set(id,m);
   return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Location',Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+id},body:''});
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){
   const id=u.searchParams.get('upload_id'),m=pending.get(id),body=request.postDataBuffer();assert.ok(m&&body);
   const f={id,ownedByMe:true,shared:false,trashed:false,appProperties:m.appProperties,parents:m.parents||['synthetic-root-id'],mimeType:'application/octet-stream',capabilities:{canMoveItemWithinDrive:true},size:String(body.length),sha256Checksum:createHash('sha256').update(body).digest('hex'),body};files.set(id,f);pending.delete(id);
   if(m.appProperties.stewardArchive==='steward-drive-probe-v1')probes++;else if(m.appProperties.stewardArchive==='steward-book-v1')bookUploads++;else if(m.appProperties.stewardArchive==='steward-bible-v1')bibleUploads++;else realUploads++;
   assert.equal(body.subarray(0,8).toString(),m.appProperties.stewardArchive==='steward-bible-v1'?'STWBI01\n':m.appProperties.stewardArchive==='steward-book-v1'?'STWBK01\n':'STWDRV1\n');return json(route,meta(f));
  }
  const id=decodeURIComponent(u.pathname.split('/').pop());
  if(id==='selected-pdf-original'){
   const body=Buffer.from('%PDF-1.4\nSelected lawful synthetic book\n%%EOF');
   if(u.searchParams.get('alt')==='media')return route.fulfill({status:200,contentType:'application/pdf',headers:{'Access-Control-Allow-Origin':'*'},body});
   return json(route,{id,name:'Selected original.pdf',mimeType:'application/pdf',size:String(body.length),trashed:false,capabilities:{canDownload:true},sha256Checksum:createHash('sha256').update(body).digest('hex')});
  }
  const f=files.get(id);if(!f)return json(route,{},404);
  if(method==='PATCH'&&u.searchParams.has('addParents')){assert.deepEqual(request.postDataJSON(),{});assert.equal(u.searchParams.get('removeParents'),f.parents[0]);f.parents=[u.searchParams.get('addParents')];return json(route,meta(f));}
  if(method==='PATCH'){assert.deepEqual(request.postDataJSON(),{trashed:true});f.trashed=true;return json(route,{id,trashed:true});}
  if(u.searchParams.get('alt')==='media')return route.fulfill({status:200,contentType:'application/octet-stream',headers:{'Access-Control-Allow-Origin':'*'},body:f.body});
  return json(route,meta(f));
 }

 const contexts=[];
 // Public audio fixture only; the dedicated sample build verifies the actual Kokoro recordings.
 const previewRequests=[];
 const sampleWav=Buffer.alloc(44+24000*2);sampleWav.write('RIFF',0);sampleWav.writeUInt32LE(sampleWav.length-8,4);sampleWav.write('WAVEfmt ',8);sampleWav.writeUInt32LE(16,16);sampleWav.writeUInt16LE(1,20);sampleWav.writeUInt16LE(1,22);sampleWav.writeUInt32LE(24000,24);sampleWav.writeUInt32LE(48000,28);sampleWav.writeUInt16LE(2,32);sampleWav.writeUInt16LE(16,34);sampleWav.write('data',36);sampleWav.writeUInt32LE(48000,40);
 for(let i=0;i<24000;i++)sampleWav.writeInt16LE(Math.round(Math.sin(i/24000*440*2*Math.PI)*1500),44+i*2);
 async function pageFor(seed=7){
  const context=await browser.newContext({viewport:{width:360,height:900},serviceWorkers:'block'});contexts.push(context);
  await context.route('**/*',route=>{const u=route.request().url();if(u.startsWith('https://www.googleapis.com/'))return routeAPI(route);if(u.startsWith(origin+'/assets/voice-previews-v1/')){previewRequests.push(new URL(u).pathname);return route.fulfill({status:200,contentType:'audio/wav',body:sampleWav});}return u.startsWith(origin)?route.continue():route.abort();});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(origin);await page.waitForFunction(()=>window.StewardBookFiles&&window.StewardBookPackage&&window.StewardSavedAudio?.status().available);
  await page.evaluate(async seed=>{
   window.STEWARD_DRIVE_ARCHIVE_ENABLED=true;window.__stewardNarrationOwner='synthetic-owner';
   window.dispatchEvent(new Event('steward:narration-owner'));await StewardSavedAudio.setOwner('synthetic-owner');
   const ownerKey=await StewardBookPackage.hash('steward-drive-consent:synthetic-owner'),key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(seed),'AES-GCM',false,['encrypt','decrypt']);
   window.StewardDriveAuth={available:()=>window.__stewardNarrationOwner==='synthetic-owner',async connect(){const valid=()=>window.__stewardNarrationOwner==='synthetic-owner';return {valid,accessToken:'synthetic-account-token',ownerKey,...StewardDriveArchive.envelope(key,'synthetic-owner',valid)};}};
  },seed);
  return {context,page,errors};
 }
 try{
  const a=await pageFor(),p=a.page;
  const id=await p.evaluate(async data=>{
   const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'original-test.epub',{type:'application/epub+zip'}),outline=await StewardLocalReader.inspectEpub(file),id=StewardBooks.createFromEpub(outline);
   // Simulate pre-v44 legacy attachment without an account stamp.
   await StewardBookFiles.put({id,kind:'epub',name:file.name,size:file.size,blob:file,outline});
   StewardBridge.updateBooks(all=>{const b=all.find(x=>x.id===id);b.mediaSize=file.size;b.plan={title:'Two sections',outlineId:'',sessions:[{id:'section-one',label:'First section',epubStart:1,epubEnd:1},{id:'section-two',label:'Second section',epubStart:2,epubEnd:2}]};b.note='Preserve this original private note';});
   return id;
  },epub);
  // Frontloaded narrator choices are available without a model download.
  await p.evaluate(()=>{document.querySelector('[data-tab="books"]')?.click();StewardBooks.render();});
  const voiceCard=p.locator('[data-book-voice-card]');
  await voiceCard.waitFor({state:'visible'});
  const voicePicker=voiceCard.locator('[data-book-voice-picker]');
  await p.waitForFunction(()=>document.querySelector('[data-book-voice-picker]')?.options.length===28);
  assert.equal(await p.evaluate(()=>StewardNeuralSpeech.status().installed),false);
  const beforePreview=await p.evaluate(()=>JSON.stringify(StewardBridge.snapshot().books));
  const beforeJobs=await p.evaluate(()=>StewardLocalReader.queueStatus().jobs.length);
  await voicePicker.selectOption('bf_emma');
  assert.equal(await voiceCard.locator('[data-book-audiobook]').isDisabled(),true,'full preparation still requires the installed model');
  await voiceCard.locator('[data-book-voice-preview]').click();
  await p.waitForFunction(()=>{const a=StewardReaderAudio.snapshot();return a.owner==='book-voice-preview'&&a.preview&&['playing','ended'].includes(a.state);});
  assert.match(await p.evaluate(()=>StewardReaderAudio.snapshot().voice.key),/bf_emma/);
  assert.equal(previewRequests.at(-1),'/assets/voice-previews-v1/bf_emma.wav');
  await voicePicker.selectOption('am_michael');
  await voiceCard.locator('[data-book-voice-preview]').click();
  await p.waitForFunction(()=>{const a=StewardReaderAudio.snapshot();return a.owner==='book-voice-preview'&&a.preview&&['playing','ended'].includes(a.state);});
  assert.equal(previewRequests.at(-1),'/assets/voice-previews-v1/am_michael.wav');
  assert.equal(await p.evaluate(()=>JSON.stringify(StewardBridge.snapshot().books)),beforePreview,'preview and unconfirmed selection cannot change book data');
  assert.equal(await p.evaluate(()=>StewardLocalReader.queueStatus().jobs.length),beforeJobs);
  await p.evaluate(()=>document.querySelector('[data-tab="today"]')?.click());
  assert.equal(await p.evaluate(()=>StewardReaderAudio.snapshot().owner),'','navigating away stops preview');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await p.evaluate(()=>StewardDriveArchive.connect());assert.equal(probes,1);assert.equal(bookUploads,0);
  await p.evaluate(()=>StewardDriveArchive.setBookAuto(true));await p.waitForFunction(()=>!StewardDriveArchive.status().bookBusy);
  assert.equal(bookUploads,0,'legacy unscoped attachment needs explicit backup consent');
  await p.evaluate(id=>StewardDriveArchive.backupBook(id),id);
  assert.equal(bookUploads,1);const linked=await p.evaluate(id=>StewardBridge.snapshot().books.find(b=>b.id===id),id);
  assert.match(linked.driveFileDigest,/^[a-f0-9]{64}$/);assert.equal(linked.note,'Preserve this original private note');
  const row=[...files.values()].find(f=>f.appProperties.stewardArchive==='steward-book-v1');
  const folder=[...files.values()].find(f=>f.appProperties.stewardArchiveFolder==='v1');assert.ok(folder);assert.deepEqual(row.parents,[folder.id]);
  assert.ok(row&&!row.trashed&&!row.body.includes(Buffer.from('original-test.epub'))&&!row.body.includes(Buffer.from('A quiet reading')));
  // Exercise the actual phone controls, not just the archive API.
  row.parents=['synthetic-root-id'];const originalHash=row.sha256Checksum;
  await p.evaluate(()=>{document.querySelector('[data-tab="settings"]')?.click();document.querySelector('[data-settings-category="sync"]')?.click();document.getElementById('storage-backup-settings').open=true;StewardActivity.render();});
  const folderStatus=p.locator('#storage-folder-status'),folderLink=p.locator('#storage-folder-link');
  assert.equal(await p.locator('#storage-organize').count(),0,'Legacy organization is retired');
  assert.equal(await p.locator('#storage-advanced').evaluate(n=>n.open),false,'Advanced backup controls are collapsed initially');
  await p.locator('#storage-advanced>summary').click();
  await p.locator('#storage-find-folder').click();
  await p.waitForFunction(()=>document.getElementById('storage-folder-status').textContent.includes('Private Steward folder verified'));
  assert.equal(await folderLink.getAttribute('href'),'https://drive.google.com/drive/folders/'+folder.id);assert.deepEqual(row.parents,['synthetic-root-id'],'folder lookup must be read-only');
  assert.equal(row.sha256Checksum,originalHash);assert.equal(bookUploads,1);
  await p.evaluate(()=>StewardActivity.render());assert.match(await folderStatus.textContent(),/Private Steward folder verified/);
  assert.deepEqual(row.parents,['synthetic-root-id'],'Retiring organization never relocates old archives');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await p.evaluate(()=>document.querySelector('[data-tab="books"]')?.click());
  // New signed-in PDF attaches through production import. Automatic book
  // backup is independent of narration consent.
  const pdfId=await p.evaluate(async()=>{
   const id='book-synthetic-pdf',file=new File(['%PDF-1.4\nOriginal synthetic PDF fixture\n%%EOF'],'original-test.pdf',{type:'application/pdf'});
   StewardBridge.updateBooks(all=>all.push({id,title:'Original PDF',type:'pdf',plan:{title:'PDF plan',sessions:[{id:'pdf-one',label:'Pages',pageStart:1,pageEnd:1}]}}));
   await StewardBookFiles.saveFile(file,id);return id;
  });
  await p.waitForFunction(id=>StewardBridge.snapshot().books.find(b=>b.id===id)?.driveFileDigest&&!StewardDriveArchive.status().bookBusy,pdfId);
  assert.equal(bookUploads,2);assert.equal(realUploads,0,'book opt-in never authorizes narration uploads');
  const synced=await p.evaluate(()=>StewardBridge.snapshot().books);
  const b=await pageFor(),q=b.page;await q.evaluate(books=>StewardBridge.updateBooks(all=>all.push(...books)),synced);
  await q.evaluate(()=>StewardDriveArchive.connect());
  assert.equal(await q.evaluate(id=>StewardBookFiles.get(id),id),null);
  await q.evaluate(id=>StewardBookFiles.readBook(id,'section-one'),id);
  await q.waitForSelector('#local-reader-body .books-epub-chapter');
  assert.match(await q.locator('#local-reader-body').innerText(),/This original paragraph/);
  const restored=await q.evaluate(async id=>{const r=await StewardBookFiles.get(id);return {name:r.name,digest:await StewardBookPackage.hash(await r.blob.arrayBuffer()),book:StewardBridge.snapshot().books.find(b=>b.id===id)};},id);
  assert.equal(restored.name,'original-test.epub');assert.equal(restored.digest,linked.driveFileDigest);assert.equal(restored.book.note,linked.note);assert.deepEqual(restored.book.completed,linked.completed);
  await q.evaluate(()=>StewardLocalReader.close());
  await q.evaluate(id=>StewardDriveArchive.restoreBook(id),pdfId);
  assert.match(await q.evaluate(async id=>(await StewardBookFiles.get(id)).blob.text(),pdfId),/Original synthetic PDF fixture/);
  assert.equal(bookUploads,2,'restore does not upload or generate narration');
  // Existing local files are not overwritten, even with matching metadata.
  assert.equal(await q.evaluate(id=>StewardDriveArchive.restoreBook(id),id),null);
  await q.evaluate(()=>StewardDriveArchive.disconnect());
  await b.context.setOffline(true);await q.evaluate(id=>StewardBookFiles.readBook(id,'section-one'),id);
  await q.waitForSelector('#local-reader-body .books-epub-chapter');await q.evaluate(()=>StewardLocalReader.close());await b.context.setOffline(false);
  // Open real Books UI, display archive controls at mobile width.
  await q.evaluate(id=>{document.querySelector('[data-tab="books"]')?.click();StewardBooks.render();document.querySelector('#books-admin-details')?.setAttribute('open','');document.querySelector('#books-file-details')?.setAttribute('open','');document.querySelector('#book-drive-details')?.setAttribute('open','');},id);
  await q.screenshot({path:'test-output/book-drive-360.png',fullPage:true});
  assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  // Wrong recovery key must not import bytes.
  const c=await pageFor(9),w=c.page;await w.evaluate(books=>StewardBridge.updateBooks(all=>all.push(...books)),synced);await w.evaluate(()=>StewardDriveArchive.connect());
  await assert.rejects(()=>w.evaluate(id=>StewardDriveArchive.restoreBook(id),id),/authentication failed/);assert.equal(await w.evaluate(id=>StewardBookFiles.get(id),id),null);
  // Wrong edition (a different fingerprint) is not substituted.
  await w.evaluate(id=>StewardBridge.updateBooks(all=>{all.find(x=>x.id===id).driveFileDigest='0'.repeat(64);}),id);
  assert.equal(await w.evaluate(id=>StewardDriveArchive.restoreBook(id),id),null);
  await c.context.close();
  // Local removal keeps the linked archive; opening the book restores it.
  await q.evaluate(()=>StewardDriveArchive.connect());
  await q.evaluate(id=>StewardBookFiles.remove(id),id);
  assert.equal(await q.evaluate(id=>StewardBridge.snapshot().books.find(b=>b.id===id).driveFileDigest,id),linked.driveFileDigest);
  await q.evaluate(id=>StewardDriveArchive.restoreBook(id),id);
  await q.evaluate(id=>StewardDriveArchive.trashBook(id,()=>true),id);
  assert.equal(row.trashed,true);assert.equal(await q.evaluate(async id=>!!(await StewardBookFiles.get(id)),id),true);
  // Mock the official Picker callback only. Fetch the exact selected file via
  // production Drive request and production top-level Books click/import path.
  await q.evaluate(()=>{
   class View{setMimeTypes(v){if(!v.includes('application/pdf'))throw Error('Missing PDF filter');return this;}setIncludeFolders(){return this;}}
   class Builder{addView(){return this;}setOAuthToken(t){if(t!=='synthetic-account-token')throw Error('Wrong account token');return this;}setDeveloperKey(){return this;}setAppId(){return this;}setOrigin(){return this;}setMaxItems(n){if(n!==1)throw Error('Wrong count');return this;}setTitle(){return this;}setCallback(fn){this.fn=fn;return this;}build(){return {setVisible:on=>{if(on)queueMicrotask(()=>this.fn({action:'picked',docs:[{id:'selected-pdf-original'}]}));}};}}
   window.google={picker:{DocsView:View,PickerBuilder:Builder,ViewId:{DOCS:'docs'},Action:{PICKED:'picked',CANCEL:'cancel',ERROR:'error'},Response:{DOCUMENTS:'docs'},Document:{ID:'id'}}};
   document.querySelector('[data-tab="books"]').click();
  });
  await q.locator('#books-library-add>summary').click();await q.locator('.books-quick-epub [data-file-action="drive-pick"]').click();
  await q.waitForFunction(()=>StewardBridge.snapshot().books.some(b=>b.title==='Selected original'&&b.mediaSize>0));
  assert.equal(await q.evaluate(async()=>{const b=StewardBridge.snapshot().books.find(b=>b.title==='Selected original');return (await StewardBookFiles.get(b.id)).name;}),'Selected original.pdf');
  await q.locator('#books-quick-epub-upload').setInputFiles({name:'Local original.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nLocal synthetic file\n%%EOF')});
  await q.waitForFunction(()=>StewardBridge.snapshot().books.some(b=>b.title==='Local original'&&b.mediaSize>0));
  await q.locator('#activity-bell').click();await q.waitForFunction(()=>document.querySelector('#activity-inbox').textContent.includes('Book file ready'));
  await q.locator('#activity-read').click();await q.waitForFunction(()=>document.querySelector('#activity-count').hidden);
  await q.screenshot({path:'test-output/activity-inbox-360.png',fullPage:true});
  await q.locator('[data-tab="storage"]').filter({visible:true}).first().click();
  await q.waitForSelector('#screen-storage:not([hidden])');assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  // A single Settings review adopts older, unscoped book and Bible rows.
  await p.evaluate(async()=>{
   const file=new File(['%PDF-1.4\nPrivate synthetic Bible PDF\n%%EOF'],'old-private.pdf',{type:'application/pdf'});
   await StewardBookFiles.put({id:'personal-bible-NASB',kind:'pdf',name:file.name,size:file.size,blob:file,position:'4',storedAt:'legacy'});
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('steward.local-bibles.v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('translations',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction('translations','readwrite');tx.objectStore('translations').put({id:'ESV',displayName:'Synthetic personal translation',books:[{name:'Mark',chapters:[['Original private test verse.','Second original test verse.']]}],storedAt:'legacy'});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
   const bookId='book-legacy-library',pdf=new File(['%PDF-1.4\nOld personal book\n%%EOF'],'old-book.pdf',{type:'application/pdf'});
   StewardBridge.updateBooks(all=>all.push({id:bookId,title:'Old personal book',type:'pdf',mediaSize:pdf.size,plan:{title:'Plan',sessions:[{id:'first',label:'First',pageStart:1,pageEnd:1}]}}));
   await StewardBookFiles.put({id:bookId,kind:'pdf',name:pdf.name,size:pdf.size,blob:pdf,storedAt:'legacy'});
  });
  await p.evaluate(()=>StewardDriveArchive.backupLibrary(()=>false,true));assert.equal(bibleUploads,0,'cancel must not adopt legacy Bible files');
  assert.equal(await p.evaluate(()=>StewardDriveArchive.status().bibleAuto),false);
  await p.evaluate(()=>document.querySelector('[data-tab="storage"]').click());
  if(!await p.locator('#storage-backup-settings').evaluate(n=>n.open))await p.locator('#storage-backup-settings>summary').click();
  if(!await p.locator('#storage-advanced').evaluate(n=>n.open))await p.locator('#storage-advanced>summary').click();
  // This is a consent-gated control: it must not stay checked until the review is approved.
  await p.locator('#storage-books').click();
  await p.locator('.library-review-dialog button').filter({hasText:'Enable & back up'}).waitFor({state:'visible'});
  assert.equal(await p.evaluate(()=>StewardDriveArchive.status().bibleAuto),false,'Opening consent review must not enable Bible backup');
  assert.equal(bibleUploads,0,'No Bible files uploaded before approval');
  await p.locator('.library-review-dialog button').filter({hasText:'Enable & back up'}).click();
  await p.waitForFunction(()=>StewardDriveArchive.status().bibleAuto&&!StewardDriveArchive.status().bookBusy&&!!StewardBible.archiveLink('ESV','json')&&!!StewardBible.archiveLink('NASB','file'));
  await p.waitForFunction(()=>document.querySelector('#storage-books').checked&&!document.querySelector('#storage-books').indeterminate);
  assert.equal(bibleUploads,2,'one Settings opt-in uploads both personal Bible formats');
  assert.ok(await p.evaluate(()=>StewardBridge.snapshot().books.find(b=>b.id==='book-legacy-library').driveFileDigest),'one review links legacy book');
  assert.equal(await p.evaluate(async()=> (await StewardBible.getPersonalFile('NASB')).position),'4','backup preserves local Bible reading position');
  assert.ok([...files.values()].filter(f=>f.appProperties.stewardArchive==='steward-bible-v1').every(f=>!f.body.includes(Buffer.from('Original private test verse.'))&&!f.body.includes(Buffer.from('old-private.pdf'))));
  await p.evaluate(()=>StewardBridge.updateWorship(w=>{w.options.translation='LSB';}));
  await p.locator('#bible-import-input').setInputFiles({name:'new-private.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({id:'LSB',books:[{name:'Mark',chapters:[['New synthetic signed-in verse.']]}]}))});
  await p.waitForFunction(()=>!!StewardBible.archiveLink('LSB','json')&&!StewardDriveArchive.status().bookBusy);
  assert.equal(bibleUploads,3,'new signed-in Bible automatically archives after library opt-in');
  const privateLinks=await p.evaluate(()=>StewardBridge.snapshot().worship.bibleArchives);
  const fresh=await pageFor(),z=fresh.page;
  await z.evaluate(links=>StewardBridge.updateWorship(w=>{w.bibleArchives=links;w.options.translation='ESV';}),privateLinks);
  await z.evaluate(()=>StewardDriveArchive.connect());
  await z.evaluate(()=>StewardBible.open('Mark 1:1-2'));await z.locator('#bible-reader-sources > summary').click();await z.locator('#bible-esv-online').click();
  await z.waitForFunction(()=>document.querySelector('#bible-text')?.textContent.includes('Original private test verse.'));
  assert.equal(await z.evaluate(()=>StewardDriveArchive.status().bibleAuto),false,'restoring does not authorize automatic upload');
  await z.evaluate(()=>StewardBible.leavePage());
  await z.evaluate(()=>StewardDriveArchive.restoreBible('NASB','file'));
  assert.match(await z.evaluate(async()=> (await StewardBible.getPersonalFile('NASB')).blob.text()),/Private synthetic Bible PDF/);
  await z.evaluate(()=>StewardDriveArchive.disconnect());
  await fresh.context.setOffline(true);await z.evaluate(()=>StewardBible.open('Mark 1:1-2'));await z.locator('#bible-reader-sources > summary').click();await z.locator('#bible-esv-online').click();await z.waitForFunction(()=>document.querySelector('#bible-text')?.textContent.includes('Original private test verse.'));
  await fresh.context.setOffline(false);await fresh.context.close();
  const wrong=await pageFor(9),x=wrong.page;await x.evaluate(links=>StewardBridge.updateWorship(w=>{w.bibleArchives=links;}),privateLinks);await x.evaluate(()=>StewardDriveArchive.connect());
  await assert.rejects(()=>x.evaluate(()=>StewardDriveArchive.restoreBible('ESV','json')),/authentication failed/);
  assert.equal(await x.evaluate(()=>StewardBible.getImport('ESV')),null);await wrong.context.close();
  console.log('Library sync browser PASS: cancelled review, one Settings consent, legacy EPUB/PDF and Bible adoption, encrypted JSON/PDF restore, automatic Scripture opening, offline reading and wrong-key refusal.');
  // A fresh opted-in device receives exact linked files and already prepared
  // narration without opening the book or starting its synthesis queue.
  const sharedId=await p.evaluate(async data=>{
   const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'automatic-shared.epub',{type:'application/epub+zip'});
   const outline=await StewardLocalReader.inspectEpub(file),id=StewardBooks.createFromEpub(outline);
   await StewardBookFiles.put({id,kind:'epub',name:file.name,size:file.size,blob:file,outline,storedAt:'legacy'});
   StewardBridge.updateBooks(all=>{const b=all.find(b=>b.id===id);b.mediaSize=file.size;b.narrationVoice='am_michael';b.plan={title:'Two sections',outlineId:'',sessions:[{id:'receive-one',label:'First section',epubStart:1,epubEnd:1},{id:'receive-two',label:'Second section',epubStart:2,epubEnd:2}]};});
   await StewardDriveArchive.backupBook(id);return id;
  },epub);
  await p.evaluate(async id=>{
   await StewardLocalReader.receiveBookAudio(id,['am_michael'],async(doc,voice,valid)=>{
    const chunks=StewardBufferedAudio.chunksFor(doc).map(c=>{
     const bytes=new ArrayBuffer(44+48000),v=new DataView(bytes),a=new Uint8Array(bytes),tag=(n,t)=>a.set(new TextEncoder().encode(t),n);
     tag(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,48000,true);
     return {...c,blob:new Blob([bytes],{type:'audio/wav'})};
    });
    return StewardSavedAudio.save({doc,voice,chunks},valid);
   },()=>true);
   StewardDriveArchive.setAuto(true);
  },sharedId);
  await p.waitForFunction(()=>StewardDriveArchive.status().count>=2&&!StewardDriveArchive.status().active);
  const sharedBook=await p.evaluate(id=>StewardBridge.snapshot().books.find(b=>b.id===id),sharedId);
  // A larger, corrupt duplicate must not win by name or bytes.
  const good=[...files.values()].find(f=>f.appProperties.stewardArchive==='steward-narration-v1');assert.ok(good);
  const corruptBody=Buffer.concat([good.body,Buffer.alloc(4096,7)]),duplicate={...good,id:'aaaa-corrupt-duplicate',size:String(corruptBody.length),sha256Checksum:createHash('sha256').update(corruptBody).digest('hex'),body:corruptBody};files.set(duplicate.id,duplicate);
  const receivingDevice=await pageFor(),rp=receivingDevice.page;
  await rp.evaluate(b=>StewardBridge.updateBooks(all=>all.push(b)),sharedBook);
  await rp.evaluate(()=>StewardDriveArchive.connect());
  assert.equal(await rp.evaluate(()=>StewardDriveArchive.status().receive),false,'No automatic receiving before device consent');
  assert.equal(await rp.evaluate(id=>StewardBookFiles.get(id),sharedId),null);
  const uploadsBefore=realUploads;
  // One device consent, no book/reader interaction after enabling.
  await rp.evaluate(()=>StewardDriveArchive.setBookSync(true));
  // Use a synchronous Playwright polling predicate: an async predicate may
  // yield a truthy Promise before its boolean result. Independently check the
  // durable book file after the audio and transfer states have settled.
  await rp.waitForFunction(id=>StewardSavedAudio.bookSummary(id).count===2&&StewardLocalReader.queueStatus().jobs.some(j=>j.bookId===id&&j.state==='ready')&&!StewardDriveArchive.status().receiving&&!StewardDriveArchive.status().active&&!StewardDriveArchive.status().bookBusy,sharedId,{timeout:60000});
  assert.equal(await rp.evaluate(async id=>!!(await StewardBookFiles.get(id)),sharedId),true,'Exact original book is stored locally');
  assert.equal(await rp.evaluate(()=>document.querySelector('#local-reader-dialog')?.open||false),false);
  assert.equal(realUploads,uploadsBefore,'Verified inbound audio does not generate or re-upload duplicates');
  assert.equal(duplicate.trashed,false,'Unverified duplicates are not automatically destroyed');
  assert.equal(await rp.evaluate(id=>Object.keys(StewardBridge.snapshot().books.find(b=>b.id===id).completed).length,sharedId),0);
  // Refresh the actual IndexedDB inventory and remove the exact verified ID
  // from the book summary. This also checks that the ready state is durable.
  const receivedIds=await rp.evaluate(async id=>{await StewardSavedAudio.refresh();return StewardSavedAudio.bookSummary(id).ids;},sharedId);
  assert.equal(receivedIds.length,2,'Both received portions must exist in durable device storage before deletion');
  await rp.evaluate(async ({id,recordId})=>{await StewardSavedAudio.remove(recordId);await StewardBookFiles.remove(id);},{id:sharedId,recordId:receivedIds[0]});
  assert.equal(await rp.evaluate(id=>StewardDriveArchive.isExcluded(id,'book')&&StewardDriveArchive.isExcluded(id,'audio'),sharedId),true);
  await rp.evaluate(()=>{StewardDriveArchive.setReceive(false);StewardDriveArchive.setReceive(true);});
  await rp.waitForFunction(()=>!StewardDriveArchive.status().receiving&&StewardDriveArchive.status().receiveNotice.includes('Incoming library checked'),null,{timeout:30000});
  assert.equal(await rp.evaluate(id=>StewardBookFiles.get(id),sharedId),null,'Explicit local removal is not undone by automatic receiving');
  assert.equal(await rp.evaluate(id=>StewardSavedAudio.bookSummary(id).count,sharedId),1);
  assert.equal(receivingDevice.errors.length,0,receivingDevice.errors.join('\n'));
  await receivingDevice.context.close();
  console.log('PASS: automatic receive of exact original and complete saved audiobook, no repeat generation/upload, no completion or silent redownload after local removal.');
  // Account switch hides stamped files and prevents cross-account backup.
  await p.evaluate(()=>{window.__stewardNarrationOwner='different-owner';window.dispatchEvent(new Event('steward:narration-owner'));});
  assert.equal(await p.evaluate(id=>StewardBookFiles.get(id),id),null);assert.equal(await p.evaluate(()=>StewardDriveArchive.status().connected),false);
  assert.equal(await p.evaluate(()=>StewardBible.getImport('ESV')),null);assert.equal(await p.evaluate(()=>StewardBible.getPersonalFile('NASB')),null);
  assert.equal(a.errors.length,0,a.errors.join('\n'));assert.equal(b.errors.length,0,b.errors.join('\n'));
  console.log('Book Drive browser PASS: explicit legacy adoption, independent auto-PDF backup, encrypted exact EPUB/PDF restore, real offline reader, filename/progress preservation, wrong key/edition rejection, no overwrite, account isolation, and separate cloud trash (intercepted API only).');
 }finally{for(const c of contexts)await c.close();await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
