'use strict';
// Unactivated server-only authorization core. No production credentials or network
// calls here: the HTTP, Firebase transaction, and Google adapters are injected.
const {randomBytes,createHash,createCipheriv,createDecipheriv}=require('node:crypto');
const DRIVE='https://www.googleapis.com/auth/drive.file';
const allowed=new Set([DRIVE,'openid','email','profile','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile']);
const opaque=()=>randomBytes(32).toString('base64url');
const digest=s=>createHash('sha256').update(s).digest('base64url');
class AuthError extends Error {
 constructor(code){super(code);this.code=code;}
}
const fail=code=>{throw new AuthError(code);};
function hasScope(scope){
 const scopes=typeof scope==='string'?scope.trim().split(/\s+/):[];
 return scopes.includes(DRIVE)&&scopes.every(s=>allowed.has(s));
}
function tokenString(v){return typeof v==='string'&&v.length>0&&v.length<=16384&&!/[\r\n]/.test(v);}
function principal(p){
 if(!p||typeof p.uid!=='string'||!p.uid||p.uid.length>128||typeof p.sub!=='string'||!p.sub||p.sub.length>256)fail('unauthenticated');
 return p;
}
function createCipher(key){
 if(!Buffer.isBuffer(key)||key.length!==32)throw Error('A server-only 32-byte key is required.');
 function seal(purpose,value){
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
  c.setAAD(Buffer.from('steward-drive-oauth:v1:'+purpose));
  const bytes=Buffer.from(JSON.stringify(value)),body=Buffer.concat([c.update(bytes),c.final()]);
  bytes.fill(0);
  return [iv,c.getAuthTag(),body].map(b=>b.toString('base64url')).join('.');
 }
 function open(purpose,value){
  try{
   if(typeof value!=='string'||value.length>65536||!/^[A-Za-z0-9_.-]+$/.test(value))throw Error();
   const pieces=value.split('.');if(pieces.length!==3)throw Error();
   const [iv,tag,body]=pieces.map(v=>Buffer.from(v,'base64url'));
   if(iv.length!==12||tag.length!==16||[iv,tag,body].some((b,i)=>b.toString('base64url')!==pieces[i]))throw Error();
   const d=createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from('steward-drive-oauth:v1:'+purpose));d.setAuthTag(tag);
   const bytes=Buffer.concat([d.update(body),d.final()]);
   try{return JSON.parse(bytes.toString('utf8'));}finally{bytes.fill(0);}
  }catch{fail('invalid_credential');}
 }
 return {seal,open};
}
// Authenticate the encrypted state before choosing an account's storage object.
function readCallbackState(cipher,state,now){
 const s=principal(cipher.open('state',state));
 if(!Number.isSafeInteger(s.expires)||s.expires<=now||s.expires>now+300000||
    ![s.id,s.verifier,s.nonce].every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v)))fail('invalid_callback');
 return s;
}
function decodeCallbackState(key,state,now=Date.now()){return readCallbackState(createCipher(key),state,now);}
// store.change(uid,fn): transactionally load the server-only account record and
// check deletion marker; invoke a synchronous pure fn(row|null), commit next,
// then return value. Null means remove the record; external calls never run inside.
function createService({store,google,key,clientId,redirectUri,lookupPrincipal,now=Date.now,deferred=false,callbackAllowed=()=>false}){
 if(!clientId||!redirectUri||typeof lookupPrincipal!=='function')throw Error('OAuth config incomplete');
 const redirect=new URL(redirectUri);if(redirect.protocol!=='https:'||redirect.hash||redirect.search)throw Error('Exact HTTPS callback required');
 const crypto=createCipher(key);
 const change=(uid,fn)=>store.change(uid,fn);
 const leaseMs=90000,pendingMs=300000;
 const result=(next,value)=>({next,value});
 const grantPurpose=uid=>'refresh:'+uid;
 const liveAccount=async (uid,sub)=>{
  const p=principal(await lookupPrincipal(uid));
  if(p.uid!==uid||p.sub!==sub)fail('account_changed');
 };
 async function begin(p){
  const {uid,sub}=principal(p);await liveAccount(uid,sub);
  const id=opaque(),verifier=opaque(),nonce=opaque(),expires=now()+pendingMs;
  const state=crypto.seal('state',{uid,sub,id,verifier,nonce,expires});
  await change(uid,row=>{
   if(deferred&&row?.operation?.until>now())fail('retry_later');
   return result({...row,pending:{id,expires,stateHash:digest(state)},provisional:null,operation:null},null);
  });
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  const params={client_id:clientId,redirect_uri:redirectUri,response_type:'code',access_type:'offline',prompt:'consent',scope:'openid '+DRIVE,include_granted_scopes:'false',state,nonce,code_challenge:digest(verifier),code_challenge_method:'S256',login_hint:sub};
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  return {url:url.href,expiresAt:expires,...(deferred?{flowId:id}:{})};
 }
 async function finish({state,code}){
  const s=readCallbackState(crypto,state,now());const {uid,sub}=s;
  if(!tokenString(code))fail('invalid_callback');
  // The redirect has no authenticated Firebase session. The Worker routes
  // authenticated, unexpired state to its eligible account, then stages the grant. No
  // token is activated until an authenticated same-account finalization.
  if(deferred){if(!callbackAllowed(uid))fail('invalid_callback');}
  else await liveAccount(uid,sub);
  const op=opaque();
  await change(uid,row=>{
   if(row?.operation?.until>now())fail('retry_later');
   if(!row?.pending||row.pending.id!==s.id||row.pending.expires<=now()||row.pending.stateHash!==digest(state))fail('invalid_callback');
   return result({...row,pending:null,operation:{id:op,until:now()+leaseMs}},null);
  });
  try{
   const t=await google.exchange({code,verifier:s.verifier,redirectUri});
   // verifyIdentity must verify Google signature, issuer, audience, expiry, nonce;
   // never trust an unverified decoded JWT, an email address, or the client hint.
   const identity=await google.verifyIdentity(t.id_token,{audience:clientId,nonce:s.nonce});
   if(identity?.sub!==sub||!hasScope(t.scope)||!tokenString(t.refresh_token))fail('consent_incomplete');
   const sealed=crypto.seal(grantPurpose(uid),{sub,refresh:t.refresh_token});
   if(!deferred)await liveAccount(uid,sub);
   await change(uid,row=>{
    if(row?.operation?.id!==op||row.operation.until<=now())fail('account_changed');
    const grant={id:opaque(),sealed,sub};
    return result(deferred?{...row,operation:null,provisional:{id:s.id,expires:now()+pendingMs,grant}}:{...row,operation:null,grant},null);
   });
   return deferred?{pending:true}:{connected:true};
  }catch(e){
   await change(uid,row=>result(row?.operation?.id===op?{...row,operation:null}:row,null)).catch(()=>{});
   if(e instanceof AuthError)throw e;fail('authorization_failed');
  }
 }
 async function finalize(p,flowId){
  if(!deferred||typeof flowId!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(flowId))fail('invalid_callback');
  const {uid,sub}=principal(p);await liveAccount(uid,sub);
  await change(uid,row=>{
   const v=row?.provisional;
   if(!v||v.id!==flowId||v.expires<=now()||v.grant.sub!==sub)fail('invalid_callback');
   if(row.operation?.until>now())fail('retry_later');
   return result({...row,provisional:null,grant:v.grant},null);
  });
  return {connected:true};
 }
 async function token(p){
  const {uid,sub}=principal(p);await liveAccount(uid,sub);
  const op=opaque();
  const grant=await change(uid,row=>{
   if(deferred&&(row?.pending?.expires>now()||row?.provisional?.expires>now()))fail('authorization_pending');
   if(!row?.grant||row.grant.sub!==sub)fail('reconnect_required');
   if(row.operation?.until>now())fail('retry_later');
   return result({...row,operation:{id:op,until:now()+leaseMs}},row.grant);
  });
  try{
   const data=crypto.open(grantPurpose(uid),grant.sealed);
   if(data.sub!==sub||!tokenString(data.refresh))fail('invalid_credential');
   const t=await google.refresh({refreshToken:data.refresh});
   if(!tokenString(t.access_token)||String(t.token_type).toLowerCase()!=='bearer'||!Number.isFinite(t.expires_in)||t.expires_in<120||t.expires_in>7200||(t.scope!==undefined&&!hasScope(t.scope)))fail('invalid_token_response');
   if(t.refresh_token!==undefined&&!tokenString(t.refresh_token))fail('invalid_token_response');
   const sealed=t.refresh_token?crypto.seal(grantPurpose(uid),{sub,refresh:t.refresh_token}):grant.sealed;
   await liveAccount(uid,sub);
   await change(uid,row=>{
    if(row?.grant?.id!==grant.id||row.operation?.id!==op||row.operation.until<=now())fail('account_changed');
    return result({...row,operation:null,grant:{...grant,sealed}},null);
   });
   // Browser receives only a short-lived access token in memory for the existing
   // encrypted archive client and Google Picker, never a refresh token.
   return {accessToken:t.access_token,expiresAt:now()+Math.min(45*60,t.expires_in-60)*1000};
  }catch(e){
   const revoked=e?.code==='invalid_grant';
   await change(uid,row=>{
    if(row?.operation?.id!==op||row.grant?.id!==grant.id)return result(row,null);
    return result({...row,operation:null,grant:revoked?null:row.grant},null);
   }).catch(()=>{});
   if(revoked)fail('reconnect_required');
   if(e instanceof AuthError)throw e;fail('temporarily_unavailable');
  }
 }
 async function disconnect(p){
  const {uid,sub}=principal(p);await liveAccount(uid,sub);
  // Erase the stored grant, pending state and in-flight lease together.
  // No Google-wide revocation: that could revoke other app grants. Short-lived
  // access tokens already issued expire; the UI must discard them immediately.
  await change(uid,()=>result(null,null));return {connected:false};
 }
 return Object.freeze({begin,finish,finalize,token,disconnect});
}
module.exports={createService,decodeCallbackState,AuthError,DRIVE};
