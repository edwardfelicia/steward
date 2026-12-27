'use strict';
// Real Chromium service-worker lifecycle using synthetic stable releases.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
const original=fs.readFileSync('sw.js','utf8'),releaseUI=fs.readFileSync("release-info.js","utf8"),crypto=require('node:crypto');let version=45,corrupt=false,markerUnavailable=false;
const metadata=()=>JSON.stringify({version,history:[{version,date:"2026-12-19",title:"Synthetic update",changes:["Test staged install"],prs:[]}]});
const dummy=()=>'window.dummyVersion='+version+';';
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const htmlFor=bypass=>'<!doctype html><button id="app-version" data-release-version="'+version+'">v'+version+'</button><section id="screen-updates"><p id="release-selected" hidden></p><p id="release-check-status"></p><div id="release-history-list"></div><button id="release-check">Check</button><button id="release-reload" hidden>Update now</button><button id="release-later" hidden>Later</button></section><dialog id="release-install-dialog"><h2 id="release-install-title"></h2><p id="release-install-detail"></p><p id="release-install-status"></p><button id="release-install-cancel">Cancel</button><button id="release-install-confirm">Install update</button><button id="release-install-reload" hidden>Reload Steward</button></dialog><script src="./dummy.js'+bypass+'"></script><script src="./release-info.js'+bypass+'"></script><script>navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"})</script>';
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;res.setHeader('Cache-Control','no-store');
 if(path==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end(original.replace(/const CACHE_NAME = "steward-shell-v\d+";/,'const CACHE_NAME = "steward-shell-v'+version+'";').replace(/const RELEASE=\d+,/,'const RELEASE='+version+',').replace('WEB_CACHE_RELEASE=69','WEB_CACHE_RELEASE=46').replace(/const PRELOAD = \[[\s\S]*?\];/,'const PRELOAD = ["./","./index.html","./release.json","./dummy.js","./release-info.js"];').replace(' const request=event.request;if(request.method!=="GET")return;',' const request=event.request;if(request.method!=="GET")return; if(new URL(request.url).searchParams.has("fixture-network"))return;'));return;}
 if(path==='/release.json'){res.setHeader('Content-Type','application/json');res.end(metadata());return;}
 if(path==='/release-deployment.json'){if(markerUnavailable){res.writeHead(503).end('Fixture network unavailable');return;}const assets={'index.html':digest(htmlFor('')),'release.json':digest(metadata()),'dummy.js':digest(dummy()),'release-info.js':digest(releaseUI)};res.setHeader('Content-Type','application/json');res.end(JSON.stringify({schema:2,build:version,assets,shellSha256:assets['index.html'],releaseSha256:assets['release.json']}));return;}
 if(path==='/release-info.js'){res.setHeader('Content-Type','text/javascript');res.end(releaseUI);return;}
 if(path==='/dummy.js'){res.setHeader('Content-Type','text/javascript');res.end(corrupt?'window.dummyVersion=-1;':dummy());return;}
 const bypass=new URL(req.url,'http://localhost').searchParams.has('fixture-network')?'?fixture-network=1':'';
 res.setHeader('Content-Type','text/html');res.end(htmlFor(bypass));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true}),ctx=await browser.newContext({isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36'}),url='http://127.0.0.1:'+server.address().port+'/';
 async function assertVersion(p,v){await p.waitForFunction(v=>window.dummyVersion===v,v);assert.equal(await p.locator('[data-release-version]').getAttribute('data-release-version'),String(v));}
 async function request(p,v){return p.evaluate(async v=>{const r=await navigator.serviceWorker.getRegistration(),w=r.waiting||r.active;return new Promise((resolve,reject)=>{const ch=new MessageChannel(),t=setTimeout(()=>reject(Error('worker did not answer')),10000);ch.port1.onmessage=e=>{clearTimeout(t);ch.port1.close();resolve(e.data);};w.postMessage({type:'STEWARD_APPLY_RELEASE',version:v},[ch.port2]);});},v);}
 try{
  let p=await ctx.newPage();await p.goto(url);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);await assertVersion(p,45);
  await p.evaluate(async()=>{const cache=await caches.open('steward-shell-v45');await cache.put(new URL('./assets/bibles/webu-01.json',location.href),new Response('synthetic-public-web',{headers:{'Content-Type':'application/json'}}));});
  version=46;await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
  assert.equal(await p.evaluate(async()=> (await (await fetch('./release.json?latest=1')).json()).version),46);
  await p.reload();await assertVersion(p,45);
  // Closing all windows may activate the newer worker, but must not switch pin.
  await p.close();p=await ctx.newPage();await p.goto(url);await assertVersion(p,45);
  const q=await ctx.newPage();await q.goto(url);await assertVersion(q,45);
  const denied=await request(p,46);assert.equal(denied.ok,false);assert.match(denied.error,/Close other/);
  await q.close();
  // Model a hard-refresh network bypass deterministically in the synthetic server.
  // CDP Network.setBypassServiceWorker is not reliable across Playwright's own
  // CDP sessions on CI. The fixture-only query skips fetch interception for the
  // HTML and its scripts, without touching the actual cached release/pin logic.
  await p.goto(url+'?fixture-network=1');await assertVersion(p,46);
  assert.equal(await p.evaluate(async()=>Number(await (await (await caches.open('steward-release-control-v1')).match(new URL('./__steward_release_pin__',location.href))).text())),45,'Network-loaded HTML does not change the offline pin');
  await p.waitForFunction(()=>document.getElementById('release-check-status').textContent.includes("still installed for normal refresh"));
  // Remove the test-only bypass from the address bar; the next reload must use
  // the real worker and the release selected through the actual install UI.
  await p.evaluate(()=>history.replaceState(null,'',location.pathname));
  // Reproduce the owner's stuck updater with active resumable work.
  await p.evaluate(()=>{
   window.__updateWork={audio:true,queued:true,drive:true,held:false,manual:true};
   window.StewardReaderAudio={snapshot:()=>({state:__updateWork.audio?'playing':'idle'}),stop(){__updateWork.audio=false;}};
   window.StewardLocalReader={queueStatus:()=>({jobs:__updateWork.queued?[{state:'queued'}]:[],updateSettling:false}),holdForUpdate(){__updateWork.held=true;},releaseUpdateHold(){__updateWork.held=false;}};
   window.StewardDriveArchive={status:()=>({active:__updateWork.drive,manualOperations:__updateWork.manual?['Importing a Drive book']:[]}),holdForUpdate(){__updateWork.drive=false;},releaseUpdateHold(){__updateWork.drive=true;}};
  });
  await p.locator('#release-reload').click();await p.locator('#release-install-dialog[open]').waitFor();
  assert.match(await p.locator('#release-install-title').textContent(),/Install Steward v46/);
  await p.locator('#release-install-confirm').click();
  assert.match(await p.locator('#release-install-status').textContent(),/Importing a Drive book/);
  assert.equal(await p.locator('#release-install-reload').isVisible(),false);
  assert.equal(await p.evaluate(()=>__updateWork.held),false);
  await p.locator('#release-install-cancel').click();
  await p.evaluate(()=>{__updateWork.manual=false;});
  await p.locator('#release-reload').click();
  assert.equal(await p.locator('#release-install-confirm').textContent(),'Pause & install');
  await p.locator('#release-install-confirm').click();
  await p.locator('#release-install-reload').waitFor({state:'visible'});
  assert.deepEqual(await p.evaluate(()=>__updateWork),{audio:false,queued:true,drive:false,held:true,manual:false});
  assert.match(await p.locator('#release-install-status').textContent(),/Installation complete/);
  await p.locator('#release-install-reload').click();await assertVersion(p,46);
  await p.reload();await assertVersion(p,46);
  await ctx.setOffline(true);await p.reload();await assertVersion(p,46);
  assert.equal(await p.evaluate(async()=>await (await fetch('./assets/bibles/webu-01.json')).text()),'synthetic-public-web','old WEB cache migrated to the new release');
  assert.equal(await p.evaluate(async()=>await (await (await caches.open('steward-web-bible-v1')).match(new URL('./assets/bibles/webu-01.json',location.href))).text()),'synthetic-public-web','WEB data lives outside the versioned shell');
  // Missing files, no network, corrupt downloads and stale pins must be recoverable.
  await ctx.setOffline(false);
  await p.evaluate(()=>localStorage.setItem('recovery-sentinel','private fixture'));
  async function remove(path){const removed=await p.evaluate(async path=>{const c=await caches.open('steward-shell-v46'),url=new URL(path,location.href);return await c.delete(url)&&!await c.match(url);},path);assert.equal(removed,true,'fixture must actually remove '+path);}
  async function preserved(){assert.equal(await p.evaluate(()=>localStorage.getItem('recovery-sentinel')),'private fixture');}
  await remove('./index.html');await p.reload();await assertVersion(p,46);await preserved();
  await remove('./dummy.js');await p.reload();await assertVersion(p,46);await preserved();
  // Chromium's context offline emulation does not consistently affect
  // service-worker-originated requests. Refuse the manifest at the server as
  // well, to make the failed network repair reproducible.
  markerUnavailable=true;await ctx.setOffline(true);await remove('./index.html');
  const unavailable=await p.reload();assert.equal(unavailable.status(),503,'missing shell with unavailable deployment must return recovery');
  await p.getByRole('heading',{name:'Steward needs to recover'}).waitFor();await preserved();
  markerUnavailable=false;await ctx.setOffline(false);await p.getByRole('button',{name:'Retry recovery'}).click();await assertVersion(p,46);await preserved();
  corrupt=true;await remove('./dummy.js');const bad=await p.reload();assert.equal(bad.status(),503,'digest mismatch must return recovery');
  await p.getByRole('heading',{name:'Steward needs to recover'}).waitFor();await preserved();
  assert.equal(await p.evaluate(async()=>!!await (await caches.open('steward-shell-v46')).match(new URL('./__steward_shell_complete__',location.href))),false,'failed staging cannot leave a success marker');
  corrupt=false;await p.getByRole('button',{name:'Retry recovery'}).click();await assertVersion(p,46);await preserved();
  const second=await ctx.newPage();await second.goto(url);await assertVersion(second,46);
  await p.evaluate(async()=>{const c=await caches.open('steward-release-control-v1');await c.put(new URL('./__steward_release_pin__',location.href),new Response('45'));await (await caches.open('steward-shell-v45')).delete(new URL('./index.html',location.href));});
  await p.reload();await p.getByRole('heading',{name:'Steward needs to recover'}).waitFor();
  await second.close();await p.reload();await assertVersion(p,46);await preserved();
  assert.equal(await p.evaluate(async()=>await (await (await caches.open('steward-web-bible-v1')).match(new URL('./assets/bibles/webu-01.json',location.href))).text()),'synthetic-public-web','recovery preserves independent WEB downloads');
  // Desktop web follows the stable release without an Update now choice.
  const web=await browser.newContext();
  try{
   const d=await web.newPage();await d.goto(url);await d.waitForFunction(()=>!!navigator.serviceWorker.controller);await assertVersion(d,46);
   await d.evaluate(()=>{window.StewardReaderAudio={snapshot:()=>({state:'playing'}),stop(){throw Error('automatic updates must not stop playback');}};});
   version=47;await d.evaluate(()=>window.StewardRelease.check());
   assert.equal(await d.locator('#release-reload').isVisible(),false);
   assert.equal(await d.locator('#release-later').isVisible(),false);
   await assertVersion(d,46);
   await d.evaluate(()=>{window.StewardReaderAudio={snapshot:()=>({state:'idle'})};});
   await d.evaluate(()=>{void window.StewardRelease.check();});
   await assertVersion(d,47);await d.reload();await assertVersion(d,47);
   await web.setOffline(true);await d.reload();await assertVersion(d,47);
  }finally{await web.close();}
  console.log('Release browser PASS: new worker stages, reload/reopen keeps chosen shell, latest check bypasses cache, multi-tab refusal, explicit consent and offline consistent assets.');
 }finally{await ctx.close();await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
