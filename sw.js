// Steward's static shell is cached for fast, offline home-screen launches.
// Cloud personal data is stored separately by Steward/Firebase, never by this worker.
// v37 adds on-device Read Aloud and device-local reader appearance controls.
// EPUB structure-based automatic plans refresh cached reader code and work offline.
const CACHE_NAME = "steward-shell-v69";
const RELEASE=69,CONTROL="steward-release-control-v1";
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
async function complete(v){
 if(!Number.isSafeInteger(v)||v<45)return false;
 const c=await caches.open(name(v));return !!(await c.match(completeURL()))&&!!(await c.match(at("./index.html")));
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
async function stage(){
 if(await complete(RELEASE))return;
 const c=await caches.open(CACHE_NAME);
 await c.addAll(PRELOAD.map(p=>new Request(at(p),{cache:"reload",credentials:"same-origin"})));
 const m=await (await c.match(at("./release.json"))).json(),html=await (await c.match(at("./index.html"))).text();
 const end=await fetch(at("./release.json?latest="+Date.now()),{cache:"no-store",credentials:"omit"});
 if(m.version!==RELEASE||!html.includes('data-release-version="'+RELEASE+'"')||!end.ok||(await end.json()).version!==RELEASE)throw Error("Published shell changed during staging.");
 await c.put(completeURL(),new Response(String(RELEASE)));
}
self.addEventListener("install",event=>event.waitUntil(stage()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 if(await pinned()===null){if(!await complete(RELEASE))throw Error("Incomplete shell");await select(RELEASE);}
 const v=await pinned();
 // Keep selected and staged releases; delete only obsolete app-shell caches.
 for(const n of await caches.keys())if(/^steward-shell-v\d+$/.test(n)&&n!==name(v)&&n!==CACHE_NAME)await caches.delete(n);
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
  const v=await pinned()??RELEASE,c=await caches.open(name(v));
  if(request.mode==="navigate")return await c.match(at("./index.html"))||new Response("Steward offline files are missing. Open online after browser recovery. Personal data was not cleared.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
  // Keep public WEB data independent of app releases; old pinned shells
  // continue using their old cache until the user actually applies the update.
  if(isWebAsset(url.href)){
   const web=v>=WEB_CACHE_RELEASE?await caches.open(WEB_CACHE):c;
   const hit=await web.match(request);if(hit)return hit;
   try{const res=await fetch(request);if(res.ok){try{await web.put(request,res.clone());}catch{/* Online reading remains available when storage is full. */}}return res;}catch{return Response.error();}
  }
  const cached=await c.match(request,{ignoreSearch:true});if(cached)return cached;
  return Response.error();
 })());
});
