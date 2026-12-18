'use strict';
// Real Chromium IndexedDB, AES-GCM and audio; intercepted synthetic Drive API.
// No production Google account, credentials, text or files.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
(async()=>{
 const server=http.createServer((req,res)=>{const name=req.url.slice(1);if(['reader-saved.js','reader-drive.js','reader-compact.js'].includes(name)){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.resolve(name)));}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Drive archive synthetic test</title><script src="/reader-compact.js"></script><script src="/reader-saved.js"></script><script src="/reader-drive.js"></script>');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 const files=new Map(),pending=new Map();let serial=0,deny=false,realUploads=0,probes=0;
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 const meta=f=>{const {body,...out}=f;return out;};
 async function routeAPI(route){
  const request=route.request(),u=new URL(request.url()),method=request.method();
  if(method==='OPTIONS'){return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,x-upload-content-type,x-upload-content-length','Access-Control-Expose-Headers':'Location'}});}
  assert.equal(request.headers().authorization,'Bearer synthetic-account-token');
  if(deny&&method==='POST')return json(route,{error:{message:'denied'}},403);
  if(u.pathname.endsWith('/about'))return json(route,{storageQuota:{limit:'100000000',usage:'1000'}});
  if(u.pathname==='/drive/v3/files'&&method==='GET')return json(route,{files:[...files.values()].filter(f=>!f.trashed&&f.appProperties.stewardArchive==='steward-narration-v1').map(meta)});
  if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
   const m=request.postDataJSON(),id='synthetic-file-'+(++serial);pending.set(id,m);
   return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Location',Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+id},body:''});
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){
   const id=u.searchParams.get('upload_id'),m=pending.get(id),body=request.postDataBuffer();assert.ok(m&&body);
   const f={id,ownedByMe:true,shared:false,trashed:false,appProperties:m.appProperties,size:String(body.length),sha256Checksum:createHash('sha256').update(body).digest('hex'),body};files.set(id,f);pending.delete(id);
   if(m.appProperties.stewardArchive==='steward-drive-probe-v1')probes++;else realUploads++;
   assert.equal(body.subarray(0,8).toString(),'STWDRV1\n');return json(route,meta(f));
  }
  const id=decodeURIComponent(u.pathname.split('/').pop()),f=files.get(id);if(!f)return json(route,{},404);
  if(method==='PATCH'){assert.deepEqual(request.postDataJSON(),{trashed:true});f.trashed=true;return json(route,{id,trashed:true});}
  if(u.searchParams.get('alt')==='media')return route.fulfill({status:200,contentType:'application/octet-stream',headers:{'Access-Control-Allow-Origin':'*'},body:f.body});
  return json(route,meta(f));
 }
 async function pageFor(seed=7){
  const context=await browser.newContext();await context.route('https://www.googleapis.com/**',routeAPI);
  const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async seed=>{
   window.STEWARD_DRIVE_ARCHIVE_ENABLED=true;window.__uid='synthetic-owner';
   const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(seed),'AES-GCM',false,['encrypt','decrypt']);
   window.StewardDriveAuth={available:()=>window.__uid==='synthetic-owner',previouslyVerified:()=>window.__uid==='synthetic-owner'&&localStorage.getItem('synthetic-drive-verified')==='1',async connect(){const valid=()=>window.__uid==='synthetic-owner';return {valid,verified:this.previouslyVerified(),markVerified:()=>{if(valid())localStorage.setItem('synthetic-drive-verified','1');},accessToken:'synthetic-account-token',ownerKey:'synthetic-test-owner',...StewardDriveArchive.envelope(key,window.__uid,valid)};}};
   window.StewardBufferedAudio={chunksFor:()=>[{start:0,end:4,segment:0,paragraphEnd:true}]};
   window.doc={id:'original-test',owner:'bible',title:'Synthetic reading',blocks:[{text:'Original synthetic test text.'}],words:[{},{},{},{}]};
   await StewardSavedAudio.setOwner(window.__uid);
   const rate=24000,frames=24000,buf=new ArrayBuffer(44+2*frames),v=new DataView(buf),put=(at,t)=>[...t].forEach((x,i)=>v.setUint8(at+i,x.charCodeAt(0)));
   put(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,frames*2,true);
   for(let i=0;i<frames;i++)v.setInt16(44+i*2,Math.round(4000*Math.sin(i*.03)),true);
   window.wav=new Blob([buf],{type:'audio/wav'});
  },seed);
  return {context,page};
 }
 try{
  const a=await pageFor(),p=a.page;
  await p.evaluate(()=>StewardSavedAudio.save({doc,voice:'am_michael',chunks:[{start:0,end:4,segment:0,paragraphEnd:true,blob:wav}]}));
  deny=true;await assert.rejects(()=>p.evaluate(()=>StewardDriveArchive.connect()),/permission|quota/);assert.equal(await p.evaluate(()=>StewardDriveArchive.status().connected),false);assert.equal(realUploads,0);deny=false;
  await p.evaluate(()=>StewardDriveArchive.connect());assert.equal(probes,1);assert.equal(realUploads,0,'connect alone must not upload narration');
  await p.evaluate(()=>StewardDriveArchive.disconnect());assert.equal(await p.evaluate(()=>StewardDriveArchive.status().previouslyVerified),true);
  await p.evaluate(()=>StewardDriveArchive.connect());assert.equal(probes,1,'Reconnection after verified consent does not create a second synthetic file');assert.equal(realUploads,0);
  assert.equal(await p.evaluate(()=>Object.values(localStorage).includes('synthetic-account-token')),false,'No access token persisted');
  assert.equal(await p.evaluate(()=>StewardDriveArchive.status().auto),false);
  await p.evaluate(()=>StewardDriveArchive.setAuto(true));await p.waitForFunction(()=>StewardDriveArchive.status().count===1&&!StewardDriveArchive.status().active);
  assert.equal(realUploads,1);
  const row=[...files.values()].find(f=>f.appProperties.stewardArchive==='steward-narration-v1');assert.ok(row&&!row.trashed);assert.ok(!row.body.includes(Buffer.from('RIFF'))&&!row.body.includes(Buffer.from('Original synthetic test text.')));
  const b=await pageFor(),q=b.page;await q.evaluate(()=>StewardDriveArchive.connect());assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),0);
  assert.equal(await q.evaluate(async()=>!!(await StewardDriveArchive.matching(doc,'am_michael'))),true);
  assert.equal(await q.evaluate(async()=>await StewardDriveArchive.restore({...doc,id:'different-edition'},'am_michael')),null);
  await q.evaluate(()=>StewardDriveArchive.restore(doc,'am_michael'));
  assert.equal(await q.evaluate(async()=>{const r=await StewardSavedAudio.load(doc,'am_michael');const u=URL.createObjectURL(r.blobs[0]),a=new Audio(u);await a.play();a.pause();URL.revokeObjectURL(u);return r.bytes===wav.size;}),true);
  assert.equal(realUploads,1,'receiving device does not upload or synthesize by default');
  const c=await pageFor(9),w=c.page;await w.evaluate(()=>StewardDriveArchive.connect());await assert.rejects(()=>w.evaluate(()=>StewardDriveArchive.restore(doc,'am_michael')),/authentication failed/);assert.equal(await w.evaluate(()=>StewardSavedAudio.list().length),0);await c.context.close();
  await q.evaluate(()=>StewardDriveArchive.trashReading(doc,'am_michael',()=>true));assert.equal(row.trashed,true);assert.equal(await q.evaluate(()=>StewardSavedAudio.list().length),1,'cloud trash keeps local copy');
  await p.evaluate(async()=>{window.__uid='other';await StewardSavedAudio.setOwner(window.__uid);});assert.equal(await p.evaluate(()=>StewardDriveArchive.status().connected),false);assert.equal(await p.evaluate(()=>StewardSavedAudio.list().length),0);
  assert.ok([...files.values()].filter(f=>f.appProperties.stewardArchive==='steward-drive-probe-v1').every(f=>f.trashed));
  console.log('Drive browser PASS: denied connection, verified synthetic probe, separate upload consent, encrypted archive, fresh-device restore/play, wrong edition/key rejection, isolated account change and explicit cloud trash. API intercepted; no real Google consent claimed.');
  await a.context.close();await b.context.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
