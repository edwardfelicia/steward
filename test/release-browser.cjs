'use strict';
// Real Chromium service-worker lifecycle using synthetic stable releases.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
const original=fs.readFileSync('sw.js','utf8');let version=45;
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;res.setHeader('Cache-Control','no-store');
 if(path==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end(original.replace(/const CACHE_NAME = "steward-shell-v\d+";/,'const CACHE_NAME = "steward-shell-v'+version+'";').replace(/const RELEASE=\d+,/,'const RELEASE='+version+',').replace(/const PRELOAD = \[[\s\S]*?\];/,'const PRELOAD = ["./","./index.html","./release.json","./dummy.js"];'));return;}
 if(path==='/release.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({version,history:[]}));return;}
 if(path==='/dummy.js'){res.setHeader('Content-Type','text/javascript');res.end('window.dummyVersion='+version+';');return;}
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><button data-release-version="'+version+'">v'+version+'</button><script src="./dummy.js"></script><script>navigator.serviceWorker.register("./sw.js")</script>');
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true}),ctx=await browser.newContext(),url='http://127.0.0.1:'+server.address().port+'/';
 async function assertVersion(p,v){await p.waitForFunction(v=>window.dummyVersion===v,v);assert.equal(await p.locator('[data-release-version]').getAttribute('data-release-version'),String(v));}
 async function request(p,v){return p.evaluate(async v=>{const r=await navigator.serviceWorker.getRegistration(),w=r.waiting||r.active;return new Promise((resolve,reject)=>{const ch=new MessageChannel(),t=setTimeout(()=>reject(Error('worker did not answer')),10000);ch.port1.onmessage=e=>{clearTimeout(t);ch.port1.close();resolve(e.data);};w.postMessage({type:'STEWARD_APPLY_RELEASE',version:v},[ch.port2]);});},v);}
 try{
  let p=await ctx.newPage();await p.goto(url);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);await assertVersion(p,45);
  version=46;await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
  assert.equal(await p.evaluate(async()=> (await (await fetch('./release.json?latest=1')).json()).version),46);
  await p.reload();await assertVersion(p,45);
  // Closing all windows may activate the newer worker, but must not switch pin.
  await p.close();p=await ctx.newPage();await p.goto(url);await assertVersion(p,45);
  const q=await ctx.newPage();await q.goto(url);await assertVersion(q,45);
  const denied=await request(p,46);assert.equal(denied.ok,false);assert.match(denied.error,/Close other/);
  await q.close();const approved=await request(p,46);assert.equal(approved.ok,true);
  await p.reload();await assertVersion(p,46);
  await ctx.setOffline(true);await p.reload();await assertVersion(p,46);
  console.log('Release browser PASS: new worker stages, reload/reopen keeps chosen shell, latest check bypasses cache, multi-tab refusal, explicit consent and offline consistent assets.');
 }finally{await ctx.close();await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
