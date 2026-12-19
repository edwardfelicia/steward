// Release integrity, version comparison, offline behavior and cache-bypass regression.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=path=>fs.readFileSync(path,"utf8");
const manifest=JSON.parse(read("release.json")),version=manifest.version,html=read("index.html"),sw=read("sw.js");
assert.ok(Number.isSafeInteger(version)&&version>0);
assert.equal(manifest.history[0].version,version,"Newest note must match release manifest");
assert.equal(manifest.history.length,new Set(manifest.history.map(x=>x.version)).size);
for(let i=0;i<manifest.history.length;i++){
 const r=manifest.history[i];assert.match(r.date,/^\d{4}-\d{2}-\d{2}$/);
 assert.ok(r.title&&r.changes.length&&r.changes.every(x=>typeof x==="string"));
 if(i)assert.ok(manifest.history[i-1].version>r.version,"Release notes are newest first");
}
const recordedPrs=new Set(manifest.history.flatMap(x=>x.prs));
for(let pr=1;pr<=24;pr++)assert.ok(recordedPrs.has(pr),"Historical PR "+pr+" must remain in release history");
assert.ok(/^\d+\.\d+\.\d+$/.test(manifest.displayVersion));
assert.equal(manifest.history[0].displayVersion,manifest.displayVersion);
assert.ok(html.includes('data-release-version="'+version+'" data-display-version="'+manifest.displayVersion+'"'));
assert.ok(html.includes('>Steward · v'+manifest.displayVersion+'</button>'));
assert.ok(html.includes("Loaded version: v"+manifest.displayVersion));
assert.ok(html.includes('data-tab="updates"'));
assert.ok(html.includes('src="./release-info.js"'));
assert.equal(sw.match(/const CACHE_NAME = "steward-shell-v(\d+)"/)?.[1],String(version));
assert.equal(sw.match(/const RELEASE=(\d+),/)?.[1],String(version),"Worker staging release must match manifest and shell");
assert.equal(read("bible-reader.js").match(/const SHELL_CACHE = "steward-shell-v(\d+)"/)?.[1],String(version));
for(const name of ["release.json","release-info.js","personal-study.js","cloud-vault.js","drive-oauth-transport.js","drive-oauth-session.js"]){
 assert.ok(sw.includes('"./'+name+'"'),name+" must be available offline");
 assert.ok(read(".github/workflows/deploy-pages.yml").split("\n").some(l=>l.trim().startsWith("cp index.html ")&&l.includes(name)),name+" must be deployed");
}
const swEvents={};
vm.runInNewContext(sw,{self:{registration:{scope:"https://example.test/steward/"},addEventListener:(n,fn)=>swEvents[n]=fn},URL});
let intercepted=false;
swEvents.fetch({request:{method:"GET",url:"https://example.test/steward/release.json?latest=123"},respondWith(){intercepted=true}});
assert.equal(intercepted,false,"Online version check must not receive cached metadata");

function element(tag){return {tag,children:[],dataset:{},hidden:false,disabled:false,textContent:"",events:{},
 append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},addEventListener(type,cb){this.events[type]=cb}}}
const ids=["app-version","release-check-status","release-history-list","release-check","release-reload","screen-updates"];
const nodes=Object.fromEntries(ids.map(id=>[id,element(id)]));
nodes["app-version"].dataset.releaseVersion=String(version);
nodes["app-version"].dataset.displayVersion=manifest.displayVersion;
nodes["screen-updates"].hidden=true;
let mode="same",calls=[],reloads=0,pin=null;
const nextDisplay=manifest.displayVersion.replace(/\d+$/,n=>String(Number(n)+1));
const newer={version:version+1,displayVersion:nextDisplay,history:[{version:version+1,displayVersion:nextDisplay,date:"2026-12-17",title:"Test release",changes:["Synthetic change"],prs:[]},...manifest.history]};
const priorHistory=manifest.history.filter(r=>r.version<version);
const older={version:priorHistory[0].version,displayVersion:priorHistory[0].displayVersion,history:priorHistory};
const incomplete={version:version+2,history:manifest.history};
const fetch=async (url,options)=>{
 calls.push({url:String(url),options});
 if(mode==="offline")throw Error("offline");
 const value=mode==="newer"?newer:mode==="older"?older:mode==="incomplete"?incomplete:manifest;
 return {ok:true,json:async()=>value};
};
const {MessageChannel}=require("node:worker_threads");let busy=false,applies=0,manual=false,holds=0,queued=true,voiceDownloading=true,stopped=0;
const worker={postMessage(m,ports){applies++;assert.equal(m.type,"STEWARD_APPLY_RELEASE");pin=m.version;ports[0].postMessage({ok:true,version:m.version});ports[0].close();}};
const navigator={serviceWorker:{getRegistration:async()=>({active:worker,update:async()=>{}})}};
const window={caches:{has:async()=>pin!==null,open:async()=>({match:async()=>({text:async()=>String(pin)})})},location:{href:"https://example.test/steward/?private=not-shared",reload(){reloads++}},confirm:()=>true,StewardReaderAudio:{snapshot:()=>({state:busy?"playing":"idle"}),stop(){busy=false;stopped++;}},StewardLocalReader:{queueStatus:()=>({jobs:queued?[{state:'queued'}]:[],updateSettling:false}),holdForUpdate(){holds++;},releaseUpdateHold(){holds--; }},StewardDriveArchive:{status:()=>({manualOperations:manual?['Importing a Drive book']:[]}),holdForUpdate(){holds++;},releaseUpdateHold(){holds--;}},StewardNeuralSpeech:{status:()=>({installing:voiceDownloading}),cancelDownload(){voiceDownloading=false;}},StewardBridge:{saveBeforeUpdate:()=>true}};
const context=vm.createContext({window,navigator,MessageChannel,document:{getElementById:id=>nodes[id]||null,createElement:element},URL,Date,AbortController,setTimeout,clearTimeout,fetch});
vm.runInContext(read("release-info.js"),context);
const status=nodes["release-check-status"],reload=nodes["release-reload"],list=nodes["release-history-list"];
(async()=>{
 await window.StewardRelease.check();
 assert.match(status.textContent,/up to date/i);assert.ok(status.textContent.includes('v'+manifest.displayVersion));
 assert.equal(reload.hidden,true);
 assert.equal(list.children.length,manifest.history.length);
 assert.match(calls[0].url,/release\.json\?latest=\d+$/);
 assert.doesNotMatch(calls[0].url,/private=/);
 assert.equal(calls[0].options.cache,"no-store");
 assert.equal(calls[0].options.credentials,"omit");
 mode="newer";await window.StewardRelease.check();
 assert.ok(status.textContent.includes("Update available: v"+nextDisplay));
 assert.equal(reload.hidden,false);
 assert.equal(nodes["app-version"].dataset.releaseVersion,String(version),"Published version cannot relabel the loaded app");
 assert.equal(reloads,0,"Update never reloads automatically");
 mode="same";pin=version-1;await window.StewardRelease.check();
 assert.match(status.textContent,/still installed for normal refresh/);assert.equal(reload.hidden,false);
 pin=null;mode="newer";await window.StewardRelease.check();
 busy=true;manual=true;await window.StewardRelease.apply();assert.equal(reloads,0);assert.equal(applies,0);assert.equal(holds,0);assert.match(status.textContent,/Importing a Drive book/);
 manual=false;await window.StewardRelease.apply();assert.equal(reloads,1);assert.equal(applies,1);assert.equal(stopped,1);assert.equal(holds,2);assert.equal(voiceDownloading,false);assert.equal(queued,true,'An update cannot erase durable auto-resume intent');
 mode="older";await window.StewardRelease.check();
 assert.match(status.textContent,/could not be confirmed/);
 assert.equal(reload.hidden,true);
 mode="incomplete";await window.StewardRelease.check();
 assert.match(status.textContent,/could not be verified/,"A version with no matching release note is not installable");
 assert.equal(reload.hidden,true);
 mode="offline";await window.StewardRelease.check();
 assert.match(status.textContent,/could not be verified/);
 assert.doesNotMatch(status.textContent,/up to date/i);
 assert.equal(reload.hidden,true);
 assert.ok(list.children.length>0,"Existing release history stays available");
 console.log("PASS: version and release notes match, deployment assets included, live checks bypass offline cache, newer/older/offline states handled safely.");
})().catch(error=>{console.error(error);process.exitCode=1;});
