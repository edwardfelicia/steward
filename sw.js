// Steward's static shell is cached for fast, offline home-screen launches.
// Cloud personal data is stored separately by Steward/Firebase, never by this worker.
// v37 adds on-device Read Aloud and device-local reader appearance controls.
// EPUB structure-based automatic plans refresh cached reader code and work offline.
const CACHE_NAME = "steward-shell-v74";
const RELEASE=74,CONTROL="steward-release-control-v1";
const WEB_CACHE="steward-web-bible-v1",WEB_CACHE_RELEASE=69;
const PRELOAD = [
  "./",
  "./index.html",
  "./release.json",
  "./release-info.js",
  "./activity.js",
  "./activity.css",
  "./reader-pocket.js",
  "./install.js",
  "./manifest.webmanifest",
  "./cloud-vault.js",
  "./device-pair-crypto.js",
  "./device-pairing.js",
  "./vendor/qrcode.min.js",
  "./drive-oauth-transport.js",
  "./drive-oauth-session.js",
  "./cloud-sync.js",
  "./privacy.js",
  "./shift-utils.js",
  "./reading-data.js",
  "./reading-plan.js",
  "./reading-schedule.js",
  "./worship.js",
  "./family-flow.js",
  "./public-family.js",
  "./guided-tours.js","./detailed-feedback.js","./private-extras.js","./listening-mini.js","./public-narration.js","./steward-extensions.css","./assets/public-narration/catalog.json",
  "./public-family.css",
  "./worship.css",
  "./discipleship.css",
  "./discipleship-prayer.js",
  "./hymn-library.js",
  "./hymn-library.css",
  "./steward-simple.css",
  "./discipleship-hymns.js",
  "./discipleship-catechism.js",
  "./discipleship-confession.js",
  "./faith-guide-data.js",
  "./faith-guides.js",
  "./study-rhythm.js",
  "./personal-study.js",
  "./discipleship-presence.js",
  "./books.js",
  "./books.css",
  "./epub-outline.js",
  "./reader-prep.js",
  "./local-reader.js",
  "./books-files.js",
  "./reader-neural.js",
  "./reader-neural-worker.js",
  "./reader-compact.js",
  "./reader-saved.js",
  "./book-drive-package.js",
  "./bible-drive-package.js",
  "./reader-drive.js",
  "./reader-saved-ui.js",
  "./reader-buffered.js",
  "./reader-audio.js",
  "./reader-tools.js",
  "./reader-tools.css",
  "./esv-online.js",
  "./bible-reader.js",
  "./bible-reader.css",
  "./firebase-config.js",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/lbcf-1689.json",
  "./assets/baptist-catechism-1695.json",
  "./assets/bibles/manifest.json",
  "./assets/bibles/bsb-01.json",
  "./assets/bibles/bsb-02.json",
  "./assets/bibles/bsb-03.json",
  "./assets/bibles/bsb-04.json",
  "./assets/bibles/bsb-05.json",
  "./assets/bibles/bsb-06.json",
  "./assets/bibles/bsb-07.json",
  "./assets/bibles/bsb-08.json",
  "./assets/bibles/bsb-09.json",
  "./assets/bibles/bsb-10.json"
];

// Worker activation and user-selected app version are intentionally separate.
// The pin persists across tabs, worker restarts and app reopening.
const at=p=>new URL(p,self.registration.scope).href;
const pinURL=()=>at("./__steward_release_pin__"),completeURL=()=>at("./__steward_shell_complete__"),name=v=>"steward-shell-v"+v;
const assetName=p=>p==="./"?"index.html":p.slice(2);
const requiredAssets=[...new Set(PRELOAD.map(assetName))].sort();
const safeAsset=p=>typeof p==="string"&&p.length<=180&&/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(p)&&!p.split("/").some(x=>x==="."||x==="..");
const validHash=h=>typeof h==="string"&&/^[a-f0-9]{64}$/.test(h);
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const sha=async bytes=>hex(await crypto.subtle.digest("SHA-256",bytes));
function inventory(assets){
 if(!assets||typeof assets!=="object"||Array.isArray(assets))return null;
 const paths=Object.keys(assets).sort();
 return paths.length>1&&paths.length<=200&&paths.includes("index.html")&&paths.includes("release.json")&&paths.every(p=>safeAsset(p)&&validHash(assets[p]))?paths:null;
}
async function complete(v){
 try{
  if(!Number.isSafeInteger(v)||v<45||!await caches.has(name(v)))return false;
  const c=await caches.open(name(v));
  const [marker,page,release]=await Promise.all([c.match(completeURL()),c.match(at("./index.html")),c.match(at("./release.json"))]);
  if(!marker?.ok||!page?.ok||!release?.ok)return false;
  const raw=await marker.text(),html=await page.clone().text(),m=await release.clone().json();
  if(m.version!==v||!html.includes('data-release-version="'+v+'"'))return false;
  let paths;
  if(/^\d+$/.test(raw)){
   // Legacy shells have a numeric marker. Inspect their own entry-point
   // dependencies rather than demanding files introduced in newer releases.
   if(Number(raw)!==v||v===RELEASE)return false;
   paths=["index.html","release.json"];
   for(const hit of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](\.\/[^"']+)["']/gi)){
    const p=assetName(hit[1].split(/[?#]/)[0]);if(!safeAsset(p))return false;paths.push(p);
   }
   if(paths.includes("bible-reader.js")){
    const bible=await c.match(at("./assets/bibles/manifest.json"));if(!bible?.ok)return false;
    const books=(await bible.json()).books;if(!Array.isArray(books)||books.length!==66)return false;
    for(const b of books){if(!safeAsset(b.file))return false;paths.push(b.file);}
   }
  }else{
   const record=JSON.parse(raw);paths=inventory(record.assets);
   if(record.version!==v||!paths||v===RELEASE&&JSON.stringify(paths)!==JSON.stringify(requiredAssets))return false;
   if(await sha(await page.arrayBuffer())!==record.assets["index.html"]||await sha(await release.arrayBuffer())!==record.assets["release.json"])return false;
  }
  return (await Promise.all([...new Set(paths)].map(p=>c.match(at("./"+p))))).every(r=>r?.ok);
 }catch{return false;}
}
async function pinned(){
 const r=await (await caches.open(CONTROL)).match(pinURL());if(!r)return null;
 const v=Number(await r.text());return Number.isSafeInteger(v)&&v>=45?v:null;
}
async function select(v){await (await caches.open(CONTROL)).put(pinURL(),new Response(String(v)));}
function isWebAsset(url){
 const u=new URL(url),scope=new URL(self.registration.scope);
 return u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)&&!u.search&&/^assets\/bibles\/webu-[a-zA-Z0-9_-]+\.json$/.test(u.pathname.slice(scope.pathname.length));
}
async function migrateWeb(previous){
 if(previous===null||previous>=WEB_CACHE_RELEASE||RELEASE<WEB_CACHE_RELEASE)return;
 const old=await caches.open(name(previous)),target=await caches.open(WEB_CACHE);
 try{
  for(const request of await old.keys()){
   if(!isWebAsset(request.url)||await target.match(request))continue;
   const response=await old.match(request);if(response?.ok)await target.put(request,response);
  }
 }catch{throw Error("WEB offline files could not be preserved. Free browser storage and retry the update.");}
}
async function publishedMarker(){
 const response=await fetch(at("./release-deployment.json?repair="+Date.now()),{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error("Release verification is unavailable.");
 const m=await response.json(),paths=inventory(m.assets);
 if(m.schema!==2||m.build!==RELEASE||!paths||JSON.stringify(paths)!==JSON.stringify(requiredAssets)||m.assets["index.html"]!==m.shellSha256||m.assets["release.json"]!==m.releaseSha256)throw Error("Published release does not match this worker.");
 return m;
}
let staging=null;
function stage(){
 if(staging)return staging;
 staging=(async()=>{
  if(await complete(RELEASE))return;
  const published=await publishedMarker(),c=await caches.open(CACHE_NAME);
  // Do not leave a success marker on an incomplete or failed repair.
  await c.delete(completeURL());
  const signal=AbortSignal.timeout(90000);
  // Verify actual bytes before storing each public file. The completeness
  // marker is the commit point: no partial shell is considered usable.
  // Wait for every request in a bounded batch even after an error, so retries
  // cannot race writes from a failed earlier batch.
  for(let i=0;i<requiredAssets.length;i+=6){
   const results=await Promise.allSettled(requiredAssets.slice(i,i+6).map(async p=>{
    const res=await fetch(at("./"+p),{cache:"no-store",credentials:"omit",redirect:"error",signal});
    if(!res.ok||await sha(await res.clone().arrayBuffer())!==published.assets[p])throw Error("Public application file did not match the release.");
    await c.put(at("./"+p),res);
   }));
   const failed=results.find(r=>r.status==="rejected");if(failed)throw failed.reason;
  }
  if(PRELOAD.includes("./"))await c.put(at("./"),await c.match(at("./index.html")));
  const end=await publishedMarker();
  if(JSON.stringify(end)!==JSON.stringify(published))throw Error("Published shell changed during staging.");
  await c.put(completeURL(),new Response(JSON.stringify({version:RELEASE,assets:published.assets})));
  if(!await complete(RELEASE)){await c.delete(completeURL());throw Error("The repaired shell is incomplete.");}
 })().finally(()=>{staging=null;});
 return staging;
}
function recoveryPage(){
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recover Steward</title><style>body{font:1rem/1.6 system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:1.5rem;background:#f7f8f4;color:#234634}button{font:inherit;padding:.75rem 1.25rem;border:0;border-radius:8px;background:#234634;color:white}button:disabled{opacity:.6}@media(prefers-color-scheme:dark){body{background:#161e19;color:#e5eee7}button{background:#d7e8d9;color:#234634}}</style><main><h1>Steward needs to recover</h1><p>Some application files are missing. Connect to the internet, close any other Steward windows, and try again. Steward has not deleted your personal records.</p><button id="retry" type="button">Retry recovery</button><p id="status" role="status"></p><p>If recovery is not available, close Steward completely and reopen it online. Do not clear site data or uninstall to troubleshoot.</p></main><script>document.getElementById("retry").onclick=async function(){this.disabled=true;document.getElementById("status").textContent="Checking for an update…";try{const r=await navigator.serviceWorker.getRegistration();await r?.update();}catch{}location.reload();};</script></html>';
 return new Response(html,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"}});
}
async function otherClients(event){
 const ids=new Set([event.clientId,event.replacesClientId,event.resultingClientId].filter(Boolean));
 const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 return windows.some(c=>!ids.has(c.id)&&c.url.startsWith(self.registration.scope));
}
async function navigate(event){
 try{
  const chosen=await pinned(),v=chosen??RELEASE;
  if(chosen!==null&&await complete(v))return (await (await caches.open(name(v))).match(at("./index.html")))??recoveryPage();
  if(v>RELEASE)return recoveryPage(); // Never downgrade an advanced pin.
  if(chosen!==RELEASE&&await otherClients(event))return recoveryPage();
  await stage();
  if(!await complete(RELEASE))return recoveryPage();
  if(chosen!==RELEASE){
   if(await pinned()!==chosen||await otherClients(event))return recoveryPage();
   await migrateWeb(chosen);await select(RELEASE);
  }
  return (await (await caches.open(CACHE_NAME)).match(at("./index.html")))??recoveryPage();
 }catch{return recoveryPage();}
}
self.addEventListener("install",event=>event.waitUntil(stage()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 const prior=await pinned();
 if(prior===null){if(!await complete(RELEASE))throw Error("Incomplete shell");await select(RELEASE);}
 // If a pin is missing or broken, retain older public caches for recovery.
 if(prior!==null&&await complete(prior)){
  for(const n of await caches.keys())if(/^steward-shell-v\d+$/.test(n)&&n!==name(prior)&&n!==CACHE_NAME)await caches.delete(n);
 }
 await self.clients.claim();
})()));
self.addEventListener("message",event=>{
 const m=event.data,port=event.ports?.[0],source=event.source;
 if(m?.type!=="STEWARD_APPLY_RELEASE"||!port||!source?.url)return;
 event.waitUntil((async()=>{
  try{
   if(!source.url.startsWith(self.registration.scope)||m.version!==RELEASE||!await complete(RELEASE))throw Error("The requested release is not staged yet. Check again online.");
   const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
   if(windows.some(c=>c.id!==source.id&&c.url.startsWith(self.registration.scope)))throw Error("Close other Steward tabs or windows before updating.");
   const chosen=await pinned();if(chosen!==null&&chosen>RELEASE)throw Error("An older release cannot replace the selected version.");
   await migrateWeb(chosen);await select(RELEASE);await self.skipWaiting();port.postMessage({ok:true,version:RELEASE});
  }catch(err){port.postMessage({ok:false,error:err.message||"Update unavailable."});}
 })());
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true}),c=windows.find(x=>x.url.startsWith(self.registration.scope));
  if(c){await c.focus();c.postMessage({type:"STEWARD_OPEN_ACTIVITY"});}
  else await self.clients.openWindow(at("./?activity=1"));
 })());
});
self.addEventListener("fetch",event=>{
 const request=event.request;if(request.method!=="GET")return;
 const url=new URL(request.url),scope=new URL(self.registration.scope);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(url.pathname===new URL("./release.json",scope).pathname&&url.searchParams.has("latest"))return;
 event.respondWith((async()=>{
  const clip=url.pathname.slice(scope.pathname.length).match(/^assets\/voice-previews-v1\/([a-z_]+)\.wav$/);
  const previewIds=new Set("af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis".split(" "));
  if(clip&&previewIds.has(clip[1])&&!url.search){
   const samples=await caches.open("steward-voice-previews-v1"),cached=await samples.match(request);
   if(cached)return cached;
   const res=await fetch(request);
   if(res.ok){const raw=await res.clone().arrayBuffer();if(raw.byteLength>=46&&raw.byteLength<=524288&&new DataView(raw).getUint32(0)===0x52494646){try{await samples.put(request,res.clone());}catch{/* Storage pressure must not prevent online preview. */}}}
   return res;
  }
  if(url.pathname.startsWith(new URL("./vendor/kokoro/",scope).pathname)){
   const voiceCache=await caches.open("steward-natural-voices-v1");return await voiceCache.match(request)||fetch(request);
  }
  if(request.mode==="navigate")return navigate(event);
  const v=await pinned()??RELEASE,c=await caches.open(name(v));
  // Keep public WEB data independent of app releases; old pinned shells
  // continue using their old cache until the user actually applies the update.
  if(isWebAsset(url.href)){
   const web=v>=WEB_CACHE_RELEASE?await caches.open(WEB_CACHE):c;
   const hit=await web.match(request);if(hit)return hit;
   try{const res=await fetch(request);if(res.ok){try{await web.put(request,res.clone());}catch{/* Online reading remains available when storage is full. */}}return res;}catch{return Response.error();}
  }
  const path=url.pathname.slice(scope.pathname.length),shellAsset=requiredAssets.includes(path);
  if(v===RELEASE&&shellAsset){
   try{
    if(staging)await staging;
    if(!await c.match(completeURL())||!await c.match(request,{ignoreSearch:true}))await stage();
    if(!await c.match(completeURL()))return Response.error();
   }catch{return Response.error();}
  }
  const cached=await c.match(request,{ignoreSearch:true});if(cached)return cached;
  // Never mix an older selected release with assets from a newer server.
  return Response.error();
 })());
});
