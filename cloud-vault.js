/* Steward encrypted cloud envelope. Keys are generated on-device; optional trusted-device storage uses nonextractable CryptoKeys.
   AES-GCM with a fresh random 96-bit IV, 256-bit key, 128-bit authentication tag.
   Authenticated context binds account, schema, and document revision. */
(()=>{
"use strict";
const cryptoAPI=globalThis.crypto, enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const prefix="steward1-", maxCipher=950000;
const available=()=>Boolean(cryptoAPI?.subtle&&cryptoAPI?.getRandomValues);
function bytesTo64(bytes){
 let out="";for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(out).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function from64(value){
 if(typeof value!=="string"||!/^[A-Za-z0-9_-]+$/.test(value))throw Error("Invalid encoded value.");
 const raw=atob(value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4));
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
 if(bytesTo64(bytes)!==value)throw Error("Noncanonical encoding.");
 return bytes;
}
function generate(){
 if(!available())throw Error("Secure browser required.");
 const bytes=cryptoAPI.getRandomValues(new Uint8Array(32));
 try{return prefix+bytesTo64(bytes);}finally{bytes.fill(0);}
}
async function importKey(value){
 if(!available())throw Error("Secure browser required.");
 const raw=String(value).trim();
 if(!/^steward1-[A-Za-z0-9_-]{43}$/.test(raw))throw Error("Invalid recovery key.");
 const bytes=from64(raw.slice(prefix.length));
 if(bytes.length!==32)throw Error("Invalid recovery key.");
 try{return await cryptoAPI.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);}
 finally{bytes.fill(0);}
}
const aad=(uid,revision)=>enc.encode(JSON.stringify(["steward-cloud",1,uid,revision]));
const isEncrypted=data=>Boolean(data&&Object.prototype.hasOwnProperty.call(data,"cipherVersion"));
function validate(data){
 if(!data||data.cipherVersion!==1||typeof data.revision!=="string"||!/^r-[A-Za-z0-9-]{1,100}$/.test(data.revision)||
 typeof data.nonce!=="string"||data.nonce.length!==16||typeof data.ciphertext!=="string"||
 data.ciphertext.length<22||data.ciphertext.length>maxCipher||Object.hasOwn(data,"state"))throw Error("Unsupported encrypted plan.");
}
async function seal(key,uid,revision,state){
 if(!key||state?.version!==1)throw Error("Invalid plan or key.");
 const iv=cryptoAPI.getRandomValues(new Uint8Array(12)),plain=enc.encode(JSON.stringify(state));
 try{
  if(plain.length>700000)throw Error("Plan is too large for encrypted cloud sync.");
  const ciphertext=bytesTo64(new Uint8Array(await cryptoAPI.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(uid,revision),tagLength:128},key,plain)));
  const data={cipherVersion:1,nonce:bytesTo64(iv),ciphertext,revision};validate(data);return data;
 }finally{plain.fill(0);}
}
async function open(key,uid,data){
 validate(data);if(!key)throw Error("Recovery key required.");
 const iv=from64(data.nonce);if(iv.length!==12)throw Error("Invalid nonce.");
 const plain=new Uint8Array(await cryptoAPI.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(uid,data.revision),tagLength:128},key,from64(data.ciphertext)));
 try{const value=JSON.parse(dec.decode(plain));if(!value||value.version!==1||Array.isArray(value))throw Error("Invalid encrypted plan.");return value;}
 finally{plain.fill(0);}
}
// Store a nonextractable CryptoKey, never the recovery-code string.
// Same-origin code and a compromised browser can still use stored keys.
const dbName="steward.cloud.devicekeys.v1",storeName="keys";
function deviceKeyValid(key){
 return Boolean(key&&key.type==="secret"&&key.extractable===false&&key.algorithm?.name==="AES-GCM"&&key.algorithm?.length===256&&key.usages?.includes("encrypt")&&key.usages?.includes("decrypt"));
}
function withStore(mode,fn){
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error("Device key storage unavailable."));return;}
  let request;try{request=globalThis.indexedDB.open(dbName,1);}catch(e){reject(e);return;}
  let abandoned=false;
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(storeName))db.createObjectStore(storeName);};
  request.onerror=()=>reject(Error("Device key storage unavailable."));
  request.onblocked=()=>{abandoned=true;reject(Error("Device key storage blocked."));};
  request.onsuccess=()=>{
   const db=request.result;if(abandoned){db.close();return;}
   db.onversionchange=()=>db.close();
   try{
    const tx=db.transaction(storeName,mode),op=fn(tx.objectStore(storeName));
    tx.oncomplete=()=>{const result=op.result;db.close();resolve(result);};
    tx.onabort=tx.onerror=()=>{db.close();reject(Error("Device key storage unavailable."));};
   }catch(e){db.close();reject(e);}
  };
 });
}
async function recallDeviceKey(scope){
 const key=await withStore("readonly",store=>store.get(scope));
 return deviceKeyValid(key)?key:null;
}
async function rememberDeviceKey(scope,key){
 if(typeof scope!=="string"||!scope||!deviceKeyValid(key))throw Error("Invalid device key.");
 await withStore("readwrite",store=>store.put(key,scope));
 if(!await recallDeviceKey(scope))throw Error("Device key could not be verified.");
}
async function forgetDeviceKey(scope){
 if(!globalThis.indexedDB)return;
 await withStore("readwrite",store=>store.delete(scope));
}
globalThis.StewardVault=Object.freeze({available,generate,importKey,isEncrypted,seal,open,rememberDeviceKey,recallDeviceKey,forgetDeviceKey});
if(typeof module!=="undefined")module.exports=globalThis.StewardVault;
})();
