// Exercise the actual cloud coordinator with Web Crypto and synthetic Auth/Firestore.
// No production connection, credentials, or real records.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {webcrypto}=require("node:crypto");
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const vault=require("../cloud-vault.js");
const source=fs.readFileSync("cloud-sync.js","utf8");
const replace=source.replace(/const \[\{ initializeApp \}, authApi, storeApi\] = await Promise\.all\(\[\s*import\(base \+ 'firebase-app\.js'\),\s*import\(base \+ 'firebase-auth\.js'\),\s*import\(base \+ 'firebase-firestore\.js'\)\s*\]\);/,"const [{initializeApp},authApi,storeApi]=window.testFirebase;");
assert.notEqual(replace,source);
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
const turn=()=>new Promise(r=>setTimeout(r,15));
async function until(fn,label){for(let i=0;i<200;i++){if(fn())return;await turn()}throw Error("Timed out: "+label);}
const uid="synthetic-alice",path="users/"+uid+"/private/steward";
const state=notes=>({version:1,profileReady:true,notes:{a:notes},days:{},later:[]});
function backend(){
 const docs=new Map([[path,{state:state("first dummy note"),revision:"r-original"}],["stewardOps/config",{version:1,encryptionEnabled:true,metricsEnabled:false,deletionEnabled:false}]]);
 const subs=new Set();let writes=0;
 const snap=p=>({exists:()=>docs.has(p),data:()=>clone(docs.get(p)),metadata:{fromCache:false,hasPendingWrites:false}});
 const notify=p=>{for(const sub of subs)if(sub.p===p)sub.fn(snap(p));};
 const set=(p,value)=>{docs.set(p,clone(value));writes++;notify(p)};
 const store={
 getFirestore:()=>({}),doc:(_db,...parts)=>parts.join("/"),
 getDocFromServer:async p=>snap(p),serverTimestamp:()=>({seconds:1,nanoseconds:0}),
 async runTransaction(_db,fn){let staged;const result=await fn({get:async p=>snap(p),set(p,value){staged=[p,value]}});if(staged)set(...staged);return result;},
 onSnapshot(p,_opts,fn){const s={p,fn};subs.add(s);queueMicrotask(()=>{if(subs.has(s))fn(snap(p));});return ()=>subs.delete(s);}
 };
 return {docs,store,get writes(){return writes},set,notify};
}
function client(db,{storage=new Map(),deviceKeys=new Map(),local=state("local placeholder"),storageFailure=false,resetFailure=false}={}){
 const nodes=new Map(),events={};
 const elem=id=>({id,hidden:false,disabled:false,textContent:"",value:"",checked:false,dataset:{},events:{},addEventListener(n,cb){this.events[n]=cb},setAttribute(){},click(){},remove(){},open:false,showModal(){this.open=true},close(){this.open=false}});
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,elem(id));return nodes.get(id)},createElement:elem,body:{append(){}}};
 const $=id=>document.getElementById(id),account={uid,email:"test@example.invalid"};
 const auth={currentUser:account};let authCallback;
 const authApi={getAuth:()=>auth,GoogleAuthProvider:function(){},signInWithPopup(){},signOut:async()=>{auth.currentUser=null;await authCallback(null)},onAuthStateChanged(_auth,cb){authCallback=cb;queueMicrotask(()=>cb(account))}};
 const window={StewardVault:{...vault,async rememberDeviceKey(scope,key){if(storageFailure)throw Error("storage failed");deviceKeys.set(scope,key)},async recallDeviceKey(scope){return deviceKeys.get(scope)||null},async forgetDeviceKey(scope){deviceKeys.delete(scope)}},StewardBridge:{snapshot:()=>clone(local),isSetupReady:()=>true,applyRemote(data){local=clone(data);return true},notice(){},resetLocal(){if(resetFailure)return false;local=state("reset");return true},changeStoredOwner(expected,next){if((storage.get("steward.cloud.owner")||null)!==expected)return false;if(next===null)storage.delete("steward.cloud.owner");else storage.set("steward.cloud.owner",next);return true},storageOwnerMatches(uid){return storage.get("steward.cloud.owner")===uid}},STEWARD_FIREBASE_CONFIG:{apiKey:"test",authDomain:"test",projectId:"test",appId:"test"},testFirebase:[{initializeApp:()=>({})},authApi,db.store],confirm:()=>true,addEventListener:(n,cb)=>events[n]=cb};
 const context=vm.createContext({window,document,navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},crypto:webcrypto,Blob,URL:{createObjectURL:()=>"blob:test",revokeObjectURL(){}},Date,Math,console:{warn(){},log(){}},setTimeout,clearTimeout});
 vm.runInContext(replace,context);
 return {$,storage,deviceKeys,get local(){return clone(local)},edit(notes){local=state(notes);events["steward:local-change"]();},async click(id){await $(id).events.click();},async unlock(secret,remember=false){$("vault-unlock-remember").checked=remember;$("vault-key").value=secret;await $("vault-open").events.click();},async signOut(){await $("cloud-sign-out").events.click()},async switchAccount(other){auth.currentUser={uid:other,email:"other@example.invalid"};await authCallback(auth.currentUser);},status:()=>$("cloud-heading").textContent};
}
(async()=>{
 const db=backend(),a=client(db);
 await until(()=>a.status()==="Up to date"&&!a.$("vault-start").hidden&&!a.$("vault-start").disabled,"ordinary sync and setup");
 assert.equal(a.local.notes.a,"first dummy note");
 await a.click("vault-start");const key=a.$("vault-generated").value;assert.match(key,/^steward1-/);
 await a.click("vault-enable");assert.equal(db.writes,0,"Explicit saved-key confirmation required");
 a.$("vault-saved").checked=true;a.$("vault-remember").checked=true;await a.click("vault-enable");
 await until(()=>db.docs.get(path)?.cipherVersion===1&&a.status()==="Up to date","migration confirmed");
 assert.equal(a.$("vault-generated").value,"");assert.equal(a.$("vault-saved").checked,false);assert.equal(a.deviceKeys.size,1);
 assert.equal(db.docs.get(path).state,undefined);assert.ok(!JSON.stringify(db.docs.get(path)).includes("first dummy note"));
 assert.ok(![...a.storage.values()].some(v=>v.includes(key)),"key is never in local storage");
 const imported=await vault.importKey(key);
 assert.equal((await vault.open(imported,uid,db.docs.get(path))).notes.a,"first dummy note");
 a.edit("updated after migration");
 await until(()=>db.writes===2&&a.status()==="Up to date","encrypted save");
 assert.equal((await vault.open(imported,uid,db.docs.get(path))).notes.a,"updated after migration");
 // A fresh browser cannot download plaintext or upload its local placeholder.
 const b=client(db,{local:state("guest placeholder")});
 await until(()=>!b.$("vault-unlock").hidden,"fresh locked");
 const before=db.writes;await b.unlock(vault.generate());await turn();
 assert.equal(db.writes,before);assert.equal(b.local.notes.a,"guest placeholder");assert.equal(b.$("vault-key").value,"");
 await b.unlock(key,true);await until(()=>b.status()==="Up to date","second device unlocked");assert.equal(b.deviceKeys.size,1);
 assert.equal(b.local.notes.a,"updated after migration");
 // Existing encrypted account sync works after turning off new migrations.
 db.docs.set("stewardOps/config",{version:1,encryptionEnabled:false});
 b.edit("other device update");
 await until(()=>db.writes===before+1&&a.local.notes.a==="other device update"&&b.status()==="Up to date","two device encrypted update");
 assert.equal(db.docs.get(path).state,undefined);
 await b.signOut();
 await until(()=>["Sign in to sync","Signed out"].includes(b.status())&&b.$("vault-unlock").hidden,"sign out clears key");
 assert.equal(b.local.notes.a,"reset");assert.equal(b.$("vault-key").value,"");assert.equal(b.deviceKeys.size,0);
 // A failed local cleanup must not clear the previous ownership marker.
 const blocked=client(db,{storage:new Map(a.storage),deviceKeys:new Map(a.deviceKeys),local:a.local,resetFailure:true});
 await until(()=>blocked.status()==="Up to date","cleanup failure fixture");
 await blocked.signOut();
 assert.equal(blocked.status(),"Account change paused");
 assert.equal(blocked.storage.get("steward.cloud.owner"),uid);
 assert.equal(blocked.local.notes.a,"other device update");
 assert.equal(blocked.$("account-plan-recovery").open,true);
 const writesBeforeSwitch=db.writes;
 await blocked.switchAccount("synthetic-bob");
 assert.equal(blocked.status(),"Account change paused");
 assert.equal(blocked.storage.get("steward.cloud.owner"),uid);
 assert.equal(db.writes,writesBeforeSwitch);
 assert.ok(!db.docs.has("users/synthetic-bob/private/steward"));
 await blocked.switchAccount(uid);
 await until(()=>!blocked.$("account-plan-recovery").open,"previous owner restored");
 assert.equal(blocked.storage.get("steward.cloud.owner"),uid);
 const remembered=client(db,{storage:new Map(a.storage),deviceKeys:a.deviceKeys,local:a.local});
 await until(()=>remembered.status()==="Up to date","trusted device auto-unlock");assert.ok(remembered.$("vault-unlock").hidden);assert.equal(remembered.local.notes.a,"other device update");
 await remembered.click("vault-forget");await until(()=>!remembered.$("vault-unlock").hidden,"forget trusted browser");assert.equal(a.deviceKeys.size,0);
 const c=client(db,{storage:new Map(a.storage),local:a.local});
 await until(()=>!c.$("vault-unlock").hidden,"reopen locked");
 c.edit("offline-like locked edit");await turn();assert.equal(db.writes,before+1);
 await c.unlock(key);
 await until(()=>db.writes===before+2&&c.status()==="Up to date","pending locked edit encrypted");
 assert.equal((await vault.open(imported,uid,db.docs.get(path))).notes.a,"offline-like locked edit");
 // A malformed/unexpected readable replacement is never applied or written over.
 db.set(path,{state:state("unexpected downgrade"),revision:"r-bad"});
 await until(()=>!c.$("vault-unlock").hidden,"downgrade rejected");
 assert.equal(c.local.notes.a,"offline-like locked edit");
 // Activated setup must not create a readable document before the owner chooses.
 const freshDB=backend();freshDB.docs.delete(path);
 const fresh=client(freshDB,{local:state("new local plan")});
 await until(()=>!fresh.$("vault-regular").hidden,"new account sync choice");
 assert.equal(freshDB.writes,0);fresh.edit("still local");await turn();assert.equal(freshDB.writes,0);
 await fresh.click("vault-start");const freshSecret=fresh.$("vault-generated").value;
 fresh.$("vault-saved").checked=true;fresh.$("vault-remember").checked=false;await fresh.click("vault-enable");
 await until(()=>fresh.status()==="Up to date"&&freshDB.docs.get(path)?.cipherVersion===1,"private first upload");
 assert.equal(freshDB.writes,1);assert.equal(freshDB.docs.get(path).state,undefined);
 assert.equal((await vault.open(await vault.importKey(freshSecret),uid,freshDB.docs.get(path))).notes.a,"still local");
 const regularDB=backend();regularDB.docs.delete(path);
 const regular=client(regularDB);await until(()=>!regular.$("vault-regular").hidden,"regular sync choice");
 await regular.click("vault-regular");await until(()=>regular.status()==="Up to date"&&regularDB.writes===1,"explicit regular sync");
 assert.ok(regularDB.docs.get(path).state);
 const disabledDB=backend();disabledDB.docs.delete(path);disabledDB.docs.set("stewardOps/config",{version:1,encryptionEnabled:false});
 const disabled=client(disabledDB);await until(()=>disabled.status()==="Up to date"&&disabledDB.writes===1,"legacy sync with setup disabled");
 const failure=client(freshDB,{storageFailure:true});await until(()=>!failure.$("vault-unlock").hidden,"storage fallback");
 failure.$("vault-unlock-remember").checked=true;
 failure.$("vault-recovery-file").files=[{size:freshSecret.length,text:async()=>freshSecret}];
 await failure.$("vault-recovery-file").events.change();await until(()=>failure.status()==="Up to date","file unlock and session-only fallback");
 assert.match(failure.$("vault-status").textContent,/could not remember your key/);
 console.log("PASS: one-time setup, private first upload, explicit regular sync, auto-unlock, forget device, storage failure, wrong key and encrypted two-device sync.");
})().catch(e=>{console.error(e);process.exitCode=1});
