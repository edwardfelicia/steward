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
function client(db,{storage=new Map(),local=state("local placeholder")}={}){
 const nodes=new Map(),events={};
 const elem=id=>({id,hidden:false,disabled:false,textContent:"",value:"",dataset:{},events:{},addEventListener(n,cb){this.events[n]=cb},setAttribute(){},click(){},remove(){}});
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,elem(id));return nodes.get(id)},createElement:elem,body:{append(){}}};
 const $=id=>document.getElementById(id),account={uid,email:"test@example.invalid"};
 const auth={currentUser:account};let authCallback;
 const authApi={getAuth:()=>auth,GoogleAuthProvider:function(){},signInWithPopup(){},signOut:async()=>{auth.currentUser=null;await authCallback(null)},onAuthStateChanged(_auth,cb){authCallback=cb;queueMicrotask(()=>cb(account))}};
 const window={StewardVault:vault,StewardBridge:{snapshot:()=>clone(local),applyRemote(data){local=clone(data);return true},notice(){},resetLocal(){local=state("reset")}},STEWARD_FIREBASE_CONFIG:{apiKey:"test",authDomain:"test",projectId:"test",appId:"test"},testFirebase:[{initializeApp:()=>({})},authApi,db.store],confirm:()=>true,addEventListener:(n,cb)=>events[n]=cb};
 const context=vm.createContext({window,document,navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},crypto:webcrypto,Blob,URL:{createObjectURL:()=>"blob:test",revokeObjectURL(){}},Date,Math,console:{warn(){},log(){}},setTimeout,clearTimeout});
 vm.runInContext(replace,context);
 return {$,storage,get local(){return clone(local)},edit(notes){local=state(notes);events["steward:local-change"]();},async click(id){await $(id).events.click();},async unlock(secret){$("vault-key").value=secret;await $("vault-open").events.click();},async signOut(){await $("cloud-sign-out").events.click()},status:()=>$("cloud-heading").textContent};
}
(async()=>{
 const db=backend(),a=client(db);
 await until(()=>a.status()==="Up to date"&&!a.$("vault-start").hidden&&!a.$("vault-start").disabled,"ordinary sync and setup");
 assert.equal(a.local.notes.a,"first dummy note");
 await a.click("vault-start");const key=a.$("vault-generated").value;assert.match(key,/^steward1-/);
 a.$("vault-confirm").value="wrong";await a.click("vault-enable");assert.equal(db.writes,0);
 a.$("vault-confirm").value=key;await a.click("vault-enable");
 await until(()=>db.docs.get(path)?.cipherVersion===1&&a.status()==="Up to date","migration confirmed");
 assert.equal(a.$("vault-generated").value,"");assert.equal(a.$("vault-confirm").value,"");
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
 await b.unlock(key);await until(()=>b.status()==="Up to date","second device unlocked");
 assert.equal(b.local.notes.a,"updated after migration");
 // Existing encrypted account sync works after turning off new migrations.
 db.docs.set("stewardOps/config",{version:1,encryptionEnabled:false});
 b.edit("other device update");
 await until(()=>db.writes===before+1&&a.local.notes.a==="other device update"&&b.status()==="Up to date","two device encrypted update");
 assert.equal(db.docs.get(path).state,undefined);
 await b.signOut();
 await until(()=>["Sign in to sync","Signed out"].includes(b.status())&&b.$("vault-unlock").hidden,"sign out clears key");
 assert.equal(b.local.notes.a,"reset");assert.equal(b.$("vault-key").value,"");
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
 console.log("PASS: real coordinator migration, encrypted edits, second-device unlock, wrong key, disabled setup, sign-out, locked pending edits and downgrade pause.");
})().catch(e=>{console.error(e);process.exitCode=1});
