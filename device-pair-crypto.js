/* Steward device-pairing cryptography: ephemeral P-256 ECDH, HKDF-SHA256 and AES-256-GCM.
   QR links contain public keys and a random session ID, NEVER the recovery key.
   This does not authenticate a peer by itself: users MUST compare the 8-digit code
   shown on BOTH devices before the trusted device approves the transfer. */
(()=>{"use strict";
const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
const crypto=globalThis.crypto;
const assert=condition=>{if(!condition)throw Error("Invalid pairing session.");};
const to64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function from64(s){assert(typeof s==="string"&&/^[A-Za-z0-9_-]+$/.test(s));const raw=Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));assert(to64(raw)===s);return raw;}
const random=count=>crypto.getRandomValues(new Uint8Array(count));
const sessionId=()=>to64(random(24)); // 192 bits; unpredictable Firestore document ID
const validId=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{32}$/.test(id);
const validPublic=pub=>typeof pub==="string"&&/^[A-Za-z0-9_-]{87}$/.test(pub)&&(()=>{try{const b=from64(pub);return b.length===65&&b[0]===4}catch{return false}})();
const transcript=(uid,id,hostPublic,guestPublic)=>JSON.stringify(["steward-pair",1,uid,id,hostPublic,guestPublic]);
async function ephemeral(){
 assert(crypto?.subtle&&crypto.getRandomValues);
 // The public key is exportable for QR encoding; the ephemeral private key is not.
 const pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);
 const publicKey=to64(new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey)));
 assert(validPublic(publicKey));
 return {privateKey:pair.privateKey,publicKey};
}
async function context(privateKey,peerPublic,uid,id,hostPublic,guestPublic){
 assert(privateKey&&validPublic(peerPublic)&&validPublic(hostPublic)&&validPublic(guestPublic)&&validId(id)&&typeof uid==="string"&&uid.length>0);
 const peer=await crypto.subtle.importKey("raw",from64(peerPublic),{name:"ECDH",namedCurve:"P-256"},false,[]);
 const bits=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:peer},privateKey,256));
 try{
  const material=await crypto.subtle.importKey("raw",bits,"HKDF",false,["deriveKey","deriveBits"]);
  const salt=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(transcript(uid,id,hostPublic,guestPublic))));
  const wrap=await crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt,info:encoder.encode("steward-pair/v1/wrap")},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const codeBytes=new Uint8Array(await crypto.subtle.deriveBits({name:"HKDF",hash:"SHA-256",salt,info:encoder.encode("steward-pair/v1/verify")},material,32));
  const code=((codeBytes[0]*16777216+codeBytes[1]*65536+codeBytes[2]*256+codeBytes[3])%100000000).toString().padStart(8,"0");
  return {key:wrap,code:code.slice(0,4)+" "+code.slice(4)};
 }finally{bits.fill(0)}
}
async function seal(ctx,uid,id,hostPublic,guestPublic,secret){
 assert(/^steward1-[A-Za-z0-9_-]{43}$/.test(secret));
 const nonce=random(12),aad=encoder.encode(transcript(uid,id,hostPublic,guestPublic));
 const plaintext=encoder.encode(secret);
 try{const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce,additionalData:aad,tagLength:128},ctx.key,plaintext));
 return {nonce:to64(nonce),sealed:to64(encrypted)};}finally{plaintext.fill(0)}
}
async function unseal(ctx,uid,id,hostPublic,guestPublic,envelope){
 assert(envelope&&typeof envelope.nonce==="string"&&envelope.nonce.length===16&&typeof envelope.sealed==="string"&&envelope.sealed.length>=44&&envelope.sealed.length<=200);
 const plaintext=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(envelope.nonce),additionalData:encoder.encode(transcript(uid,id,hostPublic,guestPublic)),tagLength:128},ctx.key,from64(envelope.sealed)));
 try{const secret=decoder.decode(plaintext);assert(/^steward1-[A-Za-z0-9_-]{43}$/.test(secret));return secret;}finally{plaintext.fill(0)}
}
function link(base,id,hostPublic){
 assert(validId(id)&&validPublic(hostPublic));
 const url=new URL(base);
 assert(url.protocol==="https:"||(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname)));
 url.hash="steward-pair="+id+"."+hostPublic;return url.toString();
}
function parse(hash){
 const match=/^#steward-pair=([A-Za-z0-9_-]{32})\.([A-Za-z0-9_-]{87})$/.exec(hash||"");
 return match&&validPublic(match[2])?{id:match[1],hostPublic:match[2]}:null;
}
const api=Object.freeze({ephemeral,context,seal,unseal,sessionId,validId,validPublic,link,parse});
globalThis.StewardPairCrypto=api;
if(typeof module!=="undefined")module.exports=api;
})();