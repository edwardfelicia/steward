// Cloud revision safeguards tested without Firebase credentials or user data.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("cloud-sync.js","utf8");
const nodes=new Map(),listeners={},storage=new Map(),downloads=[],notices=[];
const element=id=>({id,hidden:false,disabled:false,dataset:{},events:{},textContent:"",
 addEventListener(type,handler){this.events[type]=handler},setAttribute(){},click(){downloads.push(this.download)},remove(){}});
const document={getElementById(id){if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id)},createElement:element,body:{append(){}}};
let local={version:1,notes:{a:"local"},days:{}},remote=null,writes=0,fail=false,unsaved=false;let timerSerial=0,timers=new Map();
const clone=x=>JSON.parse(JSON.stringify(x));
const snap=()=>({exists:()=>remote!==null,data:()=>remote===null?undefined:clone(remote),metadata:{fromCache:false,hasPendingWrites:false}});
const navigator={onLine:true};
const window={StewardBridge:{snapshot:()=>clone(local),hasUnsavedPlan:()=>unsaved,applyRemote(data){local=clone(data);return true},notice:n=>notices.push(n)},
 STEWARD_FIREBASE_CONFIG:{apiKey:"test",authDomain:"test",projectId:"test",appId:"test"},
 confirm:()=>true,addEventListener:(n,fn)=>listeners[n]=fn};
const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const ctx=vm.createContext({window,document,navigator,localStorage,Blob,URL:{createObjectURL:()=>"blob:test",revokeObjectURL(){}},
 console:{warn(){},log(){}},Date,Math,setTimeout:(fn,delay)=>{const id=++timerSerial;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},crypto:{randomUUID:()=>"test-"+(writes+1)}});
const tail="  start();\n})();";
assert.ok(source.includes(tail));
vm.runInContext(source.replace(tail,`  window.testSync={
    cloudRevision,writeDecision,recordPending,flush,
    configure(values){
      user=values.user;initialized=values.initialized??true;pending=values.pending??true;
      clearRetry(true);accountBlocked=false;listenerFailed=false;uploading=false;baseRevision=values.baseRevision??null;changeSerial=0;
      firestoreDoc={};firestore={};runTransaction=values.transaction;getDocFromServer=values.getRemote;
      serverTimestamp=()=>({seconds:1,nanoseconds:0});showConflict(null);
    },
    state:()=>({pending,baseRevision,conflict,retryCount})
  };
})();`),ctx);
const api=window.testSync;
const tx=async(_db,fn)=>{
 if(fail){const e=Error("Synthetic failure");e.code=typeof fail==="string"?fail:"unavailable";throw e;}
 let staged;
 const decision=await fn({get:async()=>snap(),set(_ref,value){staged=clone(value)}});
 if(staged){remote=staged;writes++}
 return decision;
};
const init=(expected,extra={})=>api.configure({user:{uid:"test-owner"},baseRevision:expected,transaction:tx,getRemote:async()=>snap(),...extra});
const state=text=>({version:1,notes:{a:text},days:{}});
(async()=>{
 assert.equal(api.cloudRevision(snap()),"missing");
 init("missing");unsaved=true;await api.flush();assert.equal(writes,0,"unsaved local memory must not be uploaded");assert.equal(api.state().pending,true);
 unsaved=false;await api.flush();
 assert.equal(writes,1);assert.equal(api.state().pending,false);assert.equal(api.state().baseRevision,"rev:"+remote.revision);
 const savedRevision=api.state().baseRevision;
 local=state("updated locally");init(savedRevision);await api.flush();
 assert.equal(writes,2);assert.equal(remote.state.notes.a,"updated locally");
 const oldRevision=api.state().baseRevision;
 // A second device has saved since our last confirmed revision.
 remote={state:state("second device"),revision:"r-other",updatedAt:{seconds:2,nanoseconds:0}};
 local=state("unsent first device");init(oldRevision);await api.flush();
 assert.equal(writes,2,"Conflict must never overwrite the other device");
 assert.equal(api.state().pending,true);assert.equal(api.state().conflict.revision,"rev:r-other");
 assert.equal(nodes.get("cloud-conflict-actions").hidden,false);
 assert.equal(nodes.get("cloud-retry").hidden,true);
 assert.match(nodes.get("cloud-heading").textContent,/Sync paused/);
 await api.flush();assert.equal(writes,2,"Automatic retry cannot bypass a conflict");
 // The reviewed remote copy changes again before the user chooses it.
 remote={state:state("newer cloud"),revision:"r-later",updatedAt:{seconds:3,nanoseconds:0}};
 await nodes.get("cloud-use-remote").events.click();
 assert.equal(local.notes.a,"unsent first device");assert.equal(api.state().conflict.revision,"rev:r-later");
 await nodes.get("cloud-use-remote").events.click();
 assert.equal(local.notes.a,"newer cloud");assert.equal(api.state().pending,false);assert.equal(writes,2);
 assert.ok(downloads.some(x=>x.startsWith("steward-device-before-cloud-")),"Local recovery offered before replacement");
 // Choosing local still uses a guarded transaction, not an unconditional write.
 local=state("chosen local");init("rev:old");await api.flush();
 const reviewed=api.state().conflict.revision;
 assert.equal(reviewed,"rev:r-later");
 remote={state:state("changed again"),revision:"r-newer",updatedAt:{seconds:4,nanoseconds:0}};
 nodes.get("cloud-keep-local").events.click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes,2);assert.equal(api.state().conflict.revision,"rev:r-newer");
 nodes.get("cloud-keep-local").events.click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes,3);assert.equal(remote.state.notes.a,"chosen local");assert.equal(api.state().pending,false);
 // Equivalent records from another client are a no-op, even with a different revision.
 remote={state:{days:{},notes:{a:"chosen local"},version:1},revision:"r-equivalent"};
 init("rev:older");await api.flush();assert.equal(writes,3);assert.equal(api.state().baseRevision,"rev:r-equivalent");
 // A pre-v30 pending edit has no baseline. Preserve it and require an explicit choice.
 local=state("legacy pending");init(null);await api.flush();assert.equal(writes,3);assert.equal(api.state().pending,true);assert.ok(api.state().conflict);
 // Old clients use server timestamps instead of revision IDs.
 remote={state:state("old client"),updatedAt:{seconds:5,nanoseconds:9}};
 assert.equal(api.cloudRevision(snap()),"time:5:9");
 init("time:5:9");fail=true;await api.flush();assert.equal(api.state().pending,true);assert.equal(nodes.get("cloud-retry").hidden,false);
 assert.equal(nodes.get("header-account-label").textContent,"Retry sync","online failure is not offline");
 assert.equal(api.state().retryCount,1);
 assert.ok([...timers.values()].some(t=>t.delay===2000),"first bounded retry");
 fail="permission-denied";await api.flush();assert.equal(api.state().pending,true);assert.equal([...timers.values()].filter(t=>[2000,5000,15000,30000].includes(t.delay)).length,0,"permissions are not auto-retried");
 fail=false;await api.flush();assert.equal(writes,4);assert.equal(api.state().pending,false);assert.equal(api.state().retryCount,0);
 local=state("large history");local.notes.a="x".repeat(860000);init(api.state().baseRevision);await api.flush();assert.equal(writes,4);assert.equal(api.state().pending,true);assert.match(nodes.get("cloud-status").textContent,/too large/);
 // Offline changes made before Firebase initializes must still be marked pending for the cached owner.
 init(null,{user:null,initialized:false,pending:false});storage.set("steward.cloud.owner","test-owner");
 api.recordPending();assert.equal(storage.get("steward.cloud.pending.test-owner"),"1");
 console.log("PASS: guarded cloud transactions, concurrent changes, explicit conflict choices, no-op writes, legacy revisions and offline retry.");
})().catch(error=>{console.error(error);process.exitCode=1});
