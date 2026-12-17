// End-to-end QR coordinator test with synthetic owner-only Firestore API and DOM.
// No production credentials, user notes or real recovery keys are used.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {webcrypto}=require("node:crypto");
Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});
const P=require("../device-pair-crypto.js");
const source=fs.readFileSync("device-pairing.js","utf8");
const key="steward1-"+Buffer.alloc(32,193).toString("base64url");
function db(){
 const docs=new Map([["stewardOps/config",{version:1,pairingEnabled:true}]]),watchers=new Map();
 const timestamp=()=>({toMillis:()=>Date.now()});
 const snap=(path)=>({exists:()=>docs.has(path),data:()=>docs.get(path),metadata:{fromCache:false,hasPendingWrites:false}});
 const emit=path=>queueMicrotask(()=>{for(const cb of watchers.get(path)||[])cb(snap(path));});
 const transforms=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[k,v?.__server?timestamp():v]));
 const api={
  doc:(_db,...path)=>path.join("/"),Timestamp:{fromMillis:ms=>({toMillis:()=>ms})},
  serverTimestamp:()=>({__server:true}),
  async getDocFromServer(path){return snap(path);},
  async setDoc(path,data){docs.set(path,transforms(data));emit(path);},
  async deleteDoc(path){docs.delete(path);emit(path);},
  onSnapshot(path,callback){let list=watchers.get(path);if(!list){list=new Set();watchers.set(path,list);}list.add(callback);emit(path);return()=>list.delete(callback);},
  async runTransaction(_db,callback){
   const actions=[];
   const tx={get:async path=>snap(path),update:(path,fields)=>actions.push([path,fields])};
   const result=await callback(tx);
   for(const [path,fields] of actions){docs.set(path,{...docs.get(path),...transforms(fields)});emit(path);}
   return result;
  }
 };
 return {docs,api};
}
function client(backend,{hash="",uid="alice",unlocked=false,pairSecret=null,onSecret=null}={}){
 const nodes=new Map(),api=backend.api,scope="steward:test:"+uid;
 const elem=id=>({
  id,hidden:["pair-panel","pair-host-start","pair-host-flow","pair-join-flow","pair-escrow-flow","pair-host-approve","pair-cancel"].includes(id),
  textContent:"",value:"",checked:id==="pair-join-remember",disabled:false,events:{},
  addEventListener(k,cb){this.events[k]=cb},replaceChildren(){this.textContent="";this.qr=null}
 });
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,elem(id));return nodes.get(id)},querySelector(){return {click(){}}}};
 const location={hash,origin:"https://example.org",pathname:"/steward/",search:""};
 const history={replaceState(){location.hash=""}};
 const QRCode=function(node,options){node.qr=options.text};
 QRCode.CorrectLevel={M:1};
 const localVault={
  async recallPairingMaterial(name){assert.equal(name,scope);return pairSecret;},
  async rememberPairingMaterial(name,secret){assert.equal(name,scope);pairSecret=secret;}
 };
 const listeners=new Map();
 const window={StewardPairCrypto:P,StewardVault:localVault,QRCode,location,
  addEventListener(type,handler){listeners.set(type,handler)},
  dispatchEvent(event){listeners.get(event.type)?.(event)}
 };
 const context=vm.createContext({document,window,location,history,navigator:{clipboard:{writeText:async()=>{}}},setTimeout,clearTimeout,console:{warn(){},log(){}}});
 vm.runInContext(source,context);
 function connect(){
  window.StewardPairing.connect({
   uid,scope,db:backend,api,isUnlocked:()=>unlocked,
   async verifySecret(s){return s===key;},
   async receiveSecret(s,remember){if(onSecret)return onSecret(s,remember);return false;}
  });
 }
 return {$:document.getElementById.bind(document),connect,pairing:window.StewardPairing,location};
}
const delay=()=>new Promise(resolve=>setTimeout(resolve,10));
async function until(predicate,label){for(let i=0;i<250;i++){if(predicate())return;await delay();}throw Error("Timed out: "+label);}
(async()=>{
 const backend=db(),host=client(backend,{unlocked:true,pairSecret:key});host.connect();
 await until(()=>!host.$("pair-host-start").hidden,"host availability");
 host.$("pair-host-start").events.click();
 await until(()=>Boolean(host.$("pair-qr").qr),"QR invitation created");
 const link=host.$("pair-qr").qr;
 assert(!link.includes(key),"The QR MUST NOT contain the long-term key");
 assert.equal(backend.docs.size,2);
 const sessionDoc=[...backend.docs.keys()].find(p=>p.includes("/pairings/"));
 assert.equal(backend.docs.get(sessionDoc).stage,"offered");
 assert(!JSON.stringify(backend.docs.get(sessionDoc)).includes(key));
 const other=client(backend,{hash:new URL(link).hash,uid:"bob"});
 other.connect();
 await until(()=>other.$("pair-status").textContent.includes("Could not join"),"wrong user rejected");
 assert.equal(backend.docs.get(sessionDoc).stage,"offered");
 let transferred=null,remembered=null;
 const guest=client(backend,{hash:new URL(link).hash,onSecret:async (s,remember)=>{transferred=s;remembered=remember;return s===key;}});
 guest.connect();
 await until(()=>host.$("pair-host-code").textContent.includes(" ")&&guest.$("pair-join-code").textContent.includes(" "),"code exchange");
 assert.equal(host.$("pair-host-code").textContent,guest.$("pair-join-code").textContent,"matching out-of-band code");
 assert.equal(backend.docs.get(sessionDoc).stage,"requested");
 host.$("pair-approve").events.click();await delay();
 assert.equal(backend.docs.get(sessionDoc).stage,"requested","Approval without checked codes must be refused");
 host.$("pair-match").checked=true;
 host.$("pair-match").events.change({target:host.$("pair-match")});
 host.$("pair-approve").events.click();
 await until(()=>transferred===key,"encrypted pairing approval and new-device unlock");
 assert.equal(remembered,true);
 await until(()=>!backend.docs.has(sessionDoc)||backend.docs.get(sessionDoc).stage==="used","one-time invitation consumed");
 assert.equal(guest.location.hash,"","invitation link removed from browser URL after success");
 assert(![...backend.docs.values()].some(d=>JSON.stringify(d).includes(key)),"Firestore never receives recovery text");
 host.$("pair-cancel").events.click();
 console.log("PASS: scanned public-only QR, same-account check, matching code, explicit approval, AES-GCM key handoff and one-time use.");
})().catch(e=>{console.error(e);process.exitCode=1;});
