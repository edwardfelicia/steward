'use strict';
// Real Chromium, actual browser OAuth transport/session and Drive archive
// client, synthetic Google/Worker endpoints. No real credentials or files.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const scripts=['drive-oauth-transport.js','drive-oauth-session.js','reader-drive.js'];
const server=http.createServer((req,res)=>{
 const name=req.url.split('?')[0].slice(1);
 if(scripts.includes(name)){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(name));}
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Drive pilot synthetic test</title>'+scripts.map(s=>'<script src="/'+s+'"></script>').join(''));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext();
 const worker='https://steward-drive-auth.edwardjohnfelicia.workers.dev',uid='synthetic-owner';
 const archive=(id,type,extra)=>({id,ownedByMe:true,shared:false,trashed:false,size:'128',appProperties:{stewardArchive:type,stewardKey:'a'.repeat(64),...extra}});
 const legacy=[archive('legacy-audio-1','steward-narration-v1',{voice:'am_michael'}),archive('legacy-book-1','steward-book-v1',{fileKind:'epub'}),archive('legacy-bible-1','steward-bible-v1',{fileKind:'json'})];
 const files=new Map(legacy.map(f=>[f.id,f])),pending=new Map();
 let grant=true,denied=false,now=1700000000000,tokenCalls=0,consentCalls=0,disconnectCalls=0,serial=0,probes=0,rejectRead=false;
 const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS','Access-Control-Allow-Headers':'authorization,x-steward-request,x-steward-flow,content-type,x-upload-content-type,x-upload-content-length','Access-Control-Expose-Headers':'Location'};
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',headers:cors,body:JSON.stringify(data)});
 const meta=f=>{const {body,...out}=f;return out;};
 await ctx.route(worker+'/**',async route=>{
  const req=route.request(),action=new URL(req.url()).pathname.split('/').pop();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  assert.equal(req.headers().authorization,'Bearer synthetic-firebase');
  assert.equal(req.headers()['x-steward-request'],'drive-oauth-v1');
  if(denied)return json(route,{error:'not_enabled'},403);
  if(action==='token'){tokenCalls++;return grant?json(route,{accessToken:'renewable-test-'+tokenCalls,expiresAt:now+45*60000}):json(route,{error:'reconnect_required'},409);}
  if(action==='begin'||action==='finalize'){consentCalls++;throw Error('Unexpected repeated Google consent');}
  if(action==='disconnect'){disconnectCalls++;grant=false;return json(route,{connected:false});}
  throw Error('Unexpected Worker action '+action);
 });
 await ctx.route('https://www.googleapis.com/**',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(method==='OPTIONS')return route.fulfill({status:204,headers:cors});
  assert.match(req.headers().authorization||'',/^Bearer (legacy-test-token|renewable-test-\d+)$/);
  if(rejectRead&&method==='GET'){rejectRead=false;return json(route,{error:'expired'},401);}
  if(u.pathname.endsWith('/about'))return json(route,{storageQuota:{limit:'100000000',usage:'0'}});
  if(u.pathname==='/drive/v3/files'&&method==='GET'){
   const q=u.searchParams.get('q')||'';
   return json(route,{files:[...files.values()].filter(f=>!f.trashed&&q.includes("value='"+f.appProperties.stewardArchive+"'")).map(meta)});
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='POST'){
   const m=req.postDataJSON();assert.equal(m.appProperties.stewardArchive,'steward-drive-probe-v1','Only a synthetic probe may be written');
   const id='synthetic-probe-'+(++serial);pending.set(id,m);
   return route.fulfill({status:200,headers:{...cors,Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+id},body:''});
  }
  if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){
   const id=u.searchParams.get('upload_id'),m=pending.get(id),body=req.postDataBuffer();assert.ok(m&&body);
   const f={id,ownedByMe:true,shared:false,trashed:false,appProperties:m.appProperties,size:String(body.length),sha256Checksum:createHash('sha256').update(body).digest('hex'),body};
   files.set(id,f);pending.delete(id);probes++;return json(route,meta(f));
  }
  const f=files.get(decodeURIComponent(u.pathname.split('/').pop()));assert.ok(f,'Unknown Drive file');
  if(method==='PATCH'){assert.equal(f.appProperties.stewardArchive,'steward-drive-probe-v1');assert.deepEqual(req.postDataJSON(),{trashed:true});f.trashed=true;return json(route,{id:f.id,trashed:true});}
  if(u.searchParams.get('alt')==='media'){assert.ok(f.body);return route.fulfill({status:200,contentType:'application/octet-stream',headers:cors,body:f.body});}
  assert.equal(method,'GET');return json(route,meta(f));
 });
 const page=await ctx.newPage();
 async function initialize(){
  await page.evaluate(async ({uid,now})=>{
   window.STEWARD_DRIVE_ARCHIVE_ENABLED=true;window.__unlocked=true;window.__now=now;window.__review=false;window.__reviewText='';
   const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(7),'AES-GCM',false,['encrypt','decrypt']);
   const valid=()=>window.__unlocked===true;
   const p=()=>StewardDriveOAuthSession.create({uid,storage:localStorage,flowStorage:sessionStorage,valid,enabled:true,remembered:valid,getIdToken:async()=>'synthetic-firebase',transportFactory:o=>StewardDriveOAuthTransport.create({...o,now:()=>window.__now})});
   const mode=()=>p().state();
   const legacy=()=>({accessToken:'legacy-test-token',expiresAt:Date.now()+45*60000,ownerKey:'synthetic-owner-key',verified:true,valid,markVerified(){},rememberToken:async()=>true,...StewardDriveArchive.envelope(key,uid,valid)});
   const renewed=async options=>{const r=await p().connect(options);return {...r,ownerKey:'synthetic-owner-key',...StewardDriveArchive.envelope(key,uid,r.valid)};};
   const remember=()=>valid()&&StewardDriveOAuthSession.rememberAllowed(mode(),localStorage.getItem('synthetic-remember'),true);
   window.StewardDriveAuth={
    available:valid,previouslyVerified:valid,canRememberSession:valid,rememberSessionEnabled:remember,
    setRememberSession:v=>localStorage.setItem('synthetic-remember',v?'1':'0'),
    clearSession:()=>localStorage.removeItem('synthetic-legacy-cache'),
    pilotState:()=>({available:valid(),mode:mode(),returning:false}),
    connect:({renewable,adoptOAuth,finishOAuth}={})=>renewable?renewed({adopt:adoptOAuth,finish:finishOAuth}):Promise.resolve(legacy()),
    resume:()=>mode()==='active'?renewed():Promise.resolve(localStorage.getItem('synthetic-legacy-cache')?legacy():null),
    disconnectRenewable:()=>p().disconnect()
   };
   window.confirm=msg=>{window.__reviewText=msg;return window.__review;};
   window.dispatchEvent(new Event('steward:drive-auth'));
  },{uid,now});
 }
 try{
  await page.goto(origin);await initialize();
  await page.evaluate(()=>{localStorage.setItem('synthetic-legacy-cache','1');return StewardDriveArchive.connect();});
  assert.equal(await page.evaluate(()=>StewardDriveArchive.status().count),1);
  denied=true;
  await assert.rejects(()=>page.evaluate(()=>StewardDriveArchive.connect({renewable:true,adoptOAuth:true})),/not enabled/);
  await page.waitForFunction(()=>StewardDriveArchive.status().connected&&!StewardDriveArchive.status().connecting);
  assert.equal(await page.evaluate(()=>StewardDriveAuth.pilotState().mode),null);
  assert.equal(await page.evaluate(()=>localStorage.getItem('synthetic-legacy-cache')),'1');
  denied=false;
  await assert.rejects(()=>page.evaluate(()=>StewardDriveArchive.connect({renewable:true,adoptOAuth:true})),/review not confirmed/);
  assert.equal(await page.evaluate(()=>StewardDriveAuth.pilotState().mode),'granted');
  assert.equal(await page.evaluate(()=>StewardDriveArchive.status().connected),false);
  assert.match(await page.evaluate(()=>window.__reviewText),/1 book, 1 Bible, and 1 audio/);
  await page.evaluate(()=>{window.__review=true;return StewardDriveArchive.connect({renewable:true});});
  assert.equal(await page.evaluate(()=>StewardDriveAuth.pilotState().mode),'active');
  assert.equal(await page.evaluate(()=>StewardDriveArchive.status().count),1);
  assert.equal(consentCalls,0);
  const before=tokenCalls;rejectRead=true;await page.evaluate(()=>StewardDriveArchive.refresh(true));assert.equal(tokenCalls,before+1,'One safe read retry renews the rejected token');
  now+=44*60000;const previous=tokenCalls;
  await page.evaluate(async now=>{window.__now=now;await StewardDriveArchive.refresh(true);},now);
  assert.equal(tokenCalls,previous+1,'Renew before the former access-token expiry');
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('renewable-test-')),false);
  await page.evaluate(()=>localStorage.removeItem('synthetic-remember'));
  await page.reload();await initialize();
  await page.waitForFunction(()=>StewardDriveArchive.status().connected&&!StewardDriveArchive.status().connecting);
  assert.equal(await page.evaluate(()=>StewardDriveAuth.pilotState().mode),'active');assert.equal(consentCalls,0);
  assert.equal(await page.evaluate(()=>StewardDriveArchive.status().authorizationKind),'renewable');
  await page.evaluate(()=>{window.__unlocked=false;window.dispatchEvent(new Event('steward:drive-auth'));});
  assert.equal(await page.evaluate(()=>StewardDriveArchive.status().connected),false);
  await page.evaluate(()=>{window.__unlocked=true;window.dispatchEvent(new Event('steward:drive-auth'));});
  await page.waitForFunction(()=>StewardDriveArchive.status().connected&&!StewardDriveArchive.status().connecting);
  assert.equal(consentCalls,0,'Temporary private-sync interruption must recover without consent');
  await page.evaluate(()=>StewardDriveArchive.holdForUpdate());
  await page.reload();await initialize();
  await page.waitForFunction(()=>StewardDriveArchive.status().connected&&!StewardDriveArchive.status().connecting);
  assert.equal(consentCalls,0,'Update reload must restore verified renewable grant');
  await page.evaluate(()=>StewardDriveArchive.disconnect());
  assert.equal(disconnectCalls,1);assert.equal(grant,false);
  assert.equal(await page.evaluate(()=>StewardDriveAuth.pilotState().mode),'off');
  assert.equal(probes,2);assert.ok([...files.values()].filter(f=>f.appProperties.stewardArchive==='steward-drive-probe-v1').every(f=>f.trashed));
  for(const f of legacy)assert.equal(f.trashed,false);
  console.log('Drive OAuth browser PASS: legacy fallback, cancelled review, catalog visibility, renewal, safe read retry, reload, lock and disconnect using real Chromium and synthetic endpoints.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
