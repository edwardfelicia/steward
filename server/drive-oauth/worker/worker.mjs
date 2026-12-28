// Free-tier account-isolated adapter. Multi-user admission is off by default.
// No request or credential logging; only the existing private Durable Object binding.
import { Buffer } from 'node:buffer';
import core from '../core.cjs';
const {createService,decodeCallbackState,AuthError}=core;
const APP='https://edwardfelicia.github.io/steward/';
const ORIGIN=new URL(APP).origin;
const WORKER='https://steward-drive-auth.edwardjohnfelicia.workers.dev';
const ROUTES=new Map([['/v1/drive/begin','begin'],['/v1/drive/finalize','finalize'],['/v1/drive/token','token'],['/v1/drive/disconnect','disconnect'],['/v1/drive/prepare-delete','prepare-delete']]);
const STATUS={unauthenticated:401,not_enabled:403,account_deleted:403,deletion_pending:409,account_changed:409,reconnect_required:409,authorization_pending:409,retry_later:429,temporarily_unavailable:503};
const fail=(c='unauthenticated')=>{throw new AuthError(c);};
const secret=(env,n)=>{if(typeof env[n]!=='string'||!env[n])fail('not_enabled');return env[n];};
function headers(cors=false){
 const h=new Headers({'Cache-Control':'no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Vary':'Origin'});
 if(cors){h.set('Access-Control-Allow-Origin',ORIGIN);h.set('Access-Control-Allow-Methods','POST, OPTIONS');h.set('Access-Control-Allow-Headers','Authorization, X-Steward-Request, X-Steward-Flow');}
 return h;
}
function json(status,value,cors=false){const h=headers(cors);h.set('Content-Type','application/json; charset=utf-8');return new Response(JSON.stringify(value),{status,headers:h});}
function redirect(ok){const u=new URL(APP);u.searchParams.set('drive-auth',ok?'return':'not-connected');const h=headers();h.set('Location',u.href);return new Response(null,{status:303,headers:h});}
function claims(token){
 if(typeof token!=='string'||token.length>16000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))fail();
 try{const parts=token.split('.');return {parts,header:JSON.parse(Buffer.from(parts[0],'base64url')),payload:JSON.parse(Buffer.from(parts[1],'base64url'))};}catch{fail();}
}
async function request(url,opts={}){
 try{return await fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(12000)});}catch{fail('temporarily_unavailable');}
}
async function body(res){try{return await res.json();}catch{fail('temporarily_unavailable');}}
async function authenticate(env,token,{cleanup=false}={}){
 const {header,payload:p}=claims(token);
 const project=secret(env,'FIREBASE_PROJECT_ID'),uid=p.sub;
 if(typeof uid!=='string'||!uid||uid.length>128)fail();
 const now=Math.floor(Date.now()/1000);
 if(header.alg!=='RS256'||p.aud!==project||p.iss!=='https://securetoken.google.com/'+project||p.sub!==uid||p.user_id!==uid||p.exp<=now||!Number.isSafeInteger(p.exp)||!Number.isSafeInteger(p.iat)||p.iat>now+60||!Number.isSafeInteger(p.auth_time)||p.auth_time>now+60||p.firebase?.sign_in_provider!=='google.com')fail();
 // The Google-operated Identity Toolkit endpoint verifies the Firebase ID token
 // before returning current account data; decoded claims alone never authorize.
 const url=new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
 url.searchParams.set('key',secret(env,'FIREBASE_WEB_API_KEY'));
 const res=await request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
 if(!res.ok){if([400,401,403].includes(res.status))fail();fail('temporarily_unavailable');}
 const data=await body(res),u=data?.users?.length===1?data.users[0]:null;
 const sub=u?.providerUserInfo?.find(x=>x.providerId==='google.com')?.federatedId;
 const validSince=Number(u?.validSince);
 if(!u||u.localId!==uid||u.disabled||typeof sub!=='string'||!sub||sub.length>256||!Array.isArray(p.firebase?.identities?.['google.com'])||!p.firebase.identities['google.com'].includes(sub)||!Number.isSafeInteger(validSince)||validSince<=0||p.auth_time<validSince)fail();
 // Cleanup is always account-scoped, including after deletion or rollout rollback.
 if(cleanup)return {uid,sub,authTime:p.auth_time};
 // Existing owner-only deletion marker: do not widen Firestore access or use
 // privileged service account credentials. Any unexpected error fails closed.
 const marker='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/databases/(default)/documents/stewardDeletedAccounts/'+encodeURIComponent(uid);
 const m=await request(marker,{headers:{Authorization:'Bearer '+token}});
 if(m.ok)fail('account_deleted');
 if(m.status!==404)fail('temporarily_unavailable');
 const missing=await body(m);if(missing?.error?.status!=='NOT_FOUND')fail('temporarily_unavailable');
 return {uid,sub,authTime:p.auth_time};
}
let jwks=null,jwksUntil=0;
async function googleKeys(force=false){
 if(!force&&jwks&&Date.now()<jwksUntil)return jwks;
 const r=await request('https://www.googleapis.com/oauth2/v3/certs');if(!r.ok)fail('temporarily_unavailable');
 const j=await body(r);if(!Array.isArray(j.keys)||!j.keys.length||j.keys.length>32)fail('temporarily_unavailable');
 const ttl=Number(/(?:^|,\s*)max-age=(\d+)/i.exec(r.headers.get('cache-control')||'')?.[1]||60);
 jwks=j.keys;jwksUntil=Date.now()+Math.min(3600,Math.max(0,ttl))*1000;return jwks;
}
async function verifyGoogle(idToken,{audience,nonce}){
 const {parts,header:h,payload:p}=claims(idToken),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||!['accounts.google.com','https://accounts.google.com'].includes(p.iss)||p.aud!==audience||(p.azp!==undefined&&p.azp!==audience)||p.nonce!==nonce||!Number.isSafeInteger(p.exp)||p.exp<=now||!Number.isSafeInteger(p.iat)||p.iat>now+60||typeof p.sub!=='string'||!p.sub)fail('consent_incomplete');
 let k=(await googleKeys()).find(x=>x.kid===h.kid&&x.kty==='RSA'&&x.alg==='RS256');
 if(!k)k=(await googleKeys(true)).find(x=>x.kid===h.kid&&x.kty==='RSA'&&x.alg==='RS256');
 if(!k)fail('consent_incomplete');
 try{
  const key=await crypto.subtle.importKey('jwk',k,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const ok=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,Buffer.from(parts[2],'base64url'),new TextEncoder().encode(parts[0]+'.'+parts[1]));
  if(!ok)fail('consent_incomplete');
 }catch{fail('consent_incomplete');}
 return {sub:p.sub};
}
function googleAdapter(env){
 const call=async params=>{
  const r=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,client_id:secret(env,'GOOGLE_OAUTH_CLIENT_ID'),client_secret:secret(env,'GOOGLE_OAUTH_CLIENT_SECRET')})});
  const t=await body(r);if(!r.ok){if(t.error==='invalid_grant')fail('invalid_grant');fail('temporarily_unavailable');}return t;
 };
 return {exchange:({code,verifier,redirectUri})=>call({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:redirectUri}),refresh:({refreshToken})=>call({grant_type:'refresh_token',refresh_token:refreshToken}),verifyIdentity:verifyGoogle};
}
function prune(row,now){
 if(!row)return null;
 const copy={...row};if(copy.pending?.expires<=now)copy.pending=null;if(copy.provisional?.expires<=now)copy.provisional=null;if(copy.operation?.until<=now)copy.operation=null;
 return copy.grant||copy.pending||copy.provisional||copy.operation?copy:null;
}
function expiry(row){return Math.min(...[row?.pending?.expires,row?.provisional?.expires,row?.operation?.until].filter(Number.isSafeInteger));}
// Preserve the exact deployed owner's object name. The prefix is historical;
// each other verified UID gets its own object using the same injective mapping.
const accountName=uid=>'pilot:'+uid;
const quotaName='admission:v2';
const quotaPath='/_internal/drive-admission';
const mode=env=>['test','all'].includes(env.DRIVE_OAUTH_MULTIUSER_MODE)?env.DRIVE_OAUTH_MULTIUSER_MODE:'off';
const owner=(env,uid)=>uid===secret(env,'DRIVE_OAUTH_PILOT_UID');
function eligible(env,uid,legacy=false){
 if(owner(env,uid))return true;
 if(legacy)return false;
 return mode(env)==='all'||mode(env)==='test'&&typeof env.DRIVE_OAUTH_TEST_UID==='string'&&env.DRIVE_OAUTH_TEST_UID.length>0&&uid===env.DRIVE_OAUTH_TEST_UID;
}
const encryptionKey=env=>Buffer.from(secret(env,'DRIVE_OAUTH_ENCRYPTION_KEY'),'base64');
const bearer=req=>/^Bearer ([A-Za-z0-9_.-]{1,16000})$/.exec(req.headers.get('authorization')||'')?.[1];
const protocol=req=>req.headers.get('x-steward-request');
const recentAuth=(p,now=Date.now())=>Number.isSafeInteger(p.authTime)&&p.authTime*1000>=now-300000;
function callbackState(env,u){
 if(u.searchParams.has('error')||u.searchParams.getAll('state').length!==1||u.searchParams.getAll('code').length!==1)fail('invalid_callback');
 const code=u.searchParams.get('code');
 if(!code||code.length>16384||/[\r\n]/.test(code))fail('invalid_callback');
 return decodeCallbackState(encryptionKey(env),u.searchParams.get('state'));
}
function sameObject(ctx,env,name){
 if(!ctx?.id||ctx.id.toString()!==env.DRIVE_GRANTS.idFromName(name).toString())fail();
}
async function admission(env,uid){
 const stub=env.DRIVE_GRANTS.get(env.DRIVE_GRANTS.idFromName(quotaName));
 const res=await stub.fetch(new Request(WORKER+quotaPath,{method:'POST',headers:{'X-Steward-Quota-Lane':owner(env,uid)?'owner':'general'}}));
 if(res.status===429)fail('retry_later');
 if(res.status!==204)fail('temporarily_unavailable');
}
export class DriveGrant{
 constructor(ctx,env){this.ctx=ctx;this.env=env;}
 assertAccount(uid){sameObject(this.ctx,this.env,accountName(uid));}
 // All stored grants, callback leases and alarms stay inside one account object.
 // A durable deletion tombstone is deliberately independent of the grant record.
 async maintain(s,row,until=0){
  const now=Date.now(),cleaned=prune(row,now);
  if(cleaned)await s.put('grant',cleaned);else await s.delete('grant');
  if(Number.isSafeInteger(until)&&until>now)await s.put('legacyUntil',until);
  else{until=0;await s.delete('legacyUntil');}
  const nextAlarm=Math.min(expiry(cleaned),until||Infinity);
  if(Number.isFinite(nextAlarm))await s.setAlarm(nextAlarm);else await s.deleteAlarm();
 }
 async change(uid,fn){
  this.assertAccount(uid);
  const s=this.ctx.storage;
  return s.transaction(async()=>{
   if(await s.get('deleteFence')===true)fail('deletion_pending');
   const until=await s.get('legacyUntil');
   if(Number.isSafeInteger(until)&&until>Date.now())fail('retry_later');
   const row=prune(await s.get('grant'),Date.now()),{next,value}=fn(row);
   await this.maintain(s,next);return value;
  });
 }
 async clearAccount(uid,{deletion=false,legacyUntil=0}={}){
  this.assertAccount(uid);const s=this.ctx.storage;
  await s.transaction(async()=>{
   if(deletion||await s.get('deleteFence')===true){
    await s.put('deleteFence',true);await this.maintain(s,null);return;
   }
   // The old client used disconnect for account deletion after fresh reauth.
   // Fence renewal until that same 5-minute Firestore auth window has expired.
   // V2 normal disconnect has no new cooldown and never removes a deletion fence.
   await this.maintain(s,null,Math.max(legacyUntil,Number(await s.get('legacyUntil'))||0));
  });
 }
 async alarm(){
  const s=this.ctx.storage;
  await s.transaction(async()=>{
   if(await s.get('deleteFence')===true)await this.maintain(s,null);
   else await this.maintain(s,await s.get('grant'),await s.get('legacyUntil'));
  });
 }
 async rate(uid){
  this.assertAccount(uid);const s=this.ctx.storage;
  await s.transaction(async()=>{
   const minute=Math.floor(Date.now()/60000),r=await s.get('rate');
   if(r?.minute===minute&&r.count>=30)fail('retry_later');
   await s.put('rate',{minute,count:r?.minute===minute?r.count+1:1});
  });
 }
 async quota(req){
  sameObject(this.ctx,this.env,quotaName);
  const lane=req.headers.get('x-steward-quota-lane');
  if(req.method!=='POST'||!['owner','general'].includes(lane)||req.body!==null)fail();
  const s=this.ctx.storage;
  await s.transaction(async()=>{
   const now=Date.now(),minute=Math.floor(now/60000),day=Math.floor(now/86400000);
   const r=await s.get('budget:'+lane),minuteCount=r?.minute===minute?r.minuteCount:0,dayCount=r?.day===day?r.dayCount:0;
   // Conservative internal issuance caps. Owner has a separate reserved lane.
   // These are not a guarantee against exhaustion of platform ingress quotas.
   if(minuteCount>=(lane==='owner'?30:240)||dayCount>=(lane==='owner'?1000:12000))fail('retry_later');
   await s.put('budget:'+lane,{minute,day,minuteCount:minuteCount+1,dayCount:dayCount+1});
  });
  return new Response(null,{status:204,headers:headers()});
 }
 async fetch(req){
  const env=this.env,u=new URL(req.url),path=u.pathname,cors=req.headers.get('origin')===ORIGIN;
  const callback=path==='/oauth2callback'&&req.method==='GET',route=ROUTES.get(path);
  const cleanup=route==='disconnect'||route==='prepare-delete';
  try{
   if(u.origin!==WORKER)fail();
   if(path===quotaPath)return await this.quota(req);
   if(!callback&&(!route||req.method!=='POST'||!cors||!['drive-oauth-v1','drive-oauth-v2'].includes(protocol(req))||u.search||req.body!==null))fail();
   if(route==='prepare-delete'&&protocol(req)!=='drive-oauth-v2')fail();
   if(env.DRIVE_OAUTH_ENABLED!=='true'&&!cleanup)fail('not_enabled');
   let p=null,token=null,uid;
   if(callback){uid=callbackState(env,u).uid;if(!eligible(env,uid))fail('not_enabled');}
   else{
    token=bearer(req);if(!token)fail();
    // Revalidate in the private object; untrusted headers never supply an identity.
    p=await authenticate(env,token,{cleanup});uid=p.uid;
    if(!cleanup&&!eligible(env,uid,protocol(req)==='drive-oauth-v1'))fail('not_enabled');
   }
   this.assertAccount(uid);
   if(cleanup){
    const deletion=route==='prepare-delete';
    if(deletion&&!recentAuth(p))fail();
    const legacyUntil=protocol(req)==='drive-oauth-v1'&&recentAuth(p)?p.authTime*1000+301000:0;
    await this.clearAccount(uid,{deletion,legacyUntil});
    return json(200,deletion?{connected:false,deletionFenced:true}:{connected:false},cors);
   }
   await this.rate(uid);await admission(env,uid);
   const svc=createService({store:{change:(account,fn)=>this.change(account,fn)},google:googleAdapter(env),key:encryptionKey(env),clientId:secret(env,'GOOGLE_OAUTH_CLIENT_ID'),redirectUri:WORKER+'/oauth2callback',deferred:true,callbackAllowed:account=>account===uid&&eligible(env,account),lookupPrincipal:async account=>{if(!token||account!==uid)fail();return authenticate(env,token);}});
   if(callback){await svc.finish({state:u.searchParams.get('state'),code:u.searchParams.get('code')});return redirect(true);}
   const result=route==='finalize'?await svc.finalize(p,req.headers.get('x-steward-flow')):await svc[route](p);
   return json(200,result,cors);
  }catch(e){if(callback)return redirect(false);const code=e instanceof AuthError?e.code:'temporarily_unavailable';return json(STATUS[code]||400,{error:code},cors);}
 }
}
export default {async fetch(req,env){
 const u=new URL(req.url),path=u.pathname,cors=req.headers.get('origin')===ORIGIN;
 if(u.origin!==WORKER)return json(404,{error:'not_found'});
 if(path==='/health'&&req.method==='GET')return json(200,{service:'steward-drive-auth',enabled:env.DRIVE_OAUTH_ENABLED==='true',multiuserMode:mode(env),protocol:2});
 const callback=path==='/oauth2callback'&&req.method==='GET',route=ROUTES.get(path);
 if(!callback){
  if(!route||u.search)return json(404,{error:'not_found'});
  if(!cors)return json(403,{error:'origin_denied'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(true)});
  if(req.method!=='POST'||!['drive-oauth-v1','drive-oauth-v2'].includes(protocol(req))||route==='prepare-delete'&&protocol(req)!=='drive-oauth-v2'||req.body!==null||!bearer(req))return json(403,{error:'request_denied'},true);
 }
 const cleanup=route==='disconnect'||route==='prepare-delete';
 if(env.DRIVE_OAUTH_ENABLED!=='true'&&!cleanup)return callback?redirect(false):json(403,{error:'not_enabled'},cors);
 try{
  let uid;
  // Authenticate before deriving *any* account object ID. A forged UID cannot
  // allocate a record. Callback routing is derived only from verified AEAD state.
  if(callback){uid=callbackState(env,u).uid;if(!eligible(env,uid))fail('not_enabled');}
  else{
   const p=await authenticate(env,bearer(req),{cleanup});uid=p.uid;
   if(route==='prepare-delete'&&!recentAuth(p))fail();
   if(!cleanup&&!eligible(env,uid,protocol(req)==='drive-oauth-v1'))fail('not_enabled');
  }
  return await env.DRIVE_GRANTS.get(env.DRIVE_GRANTS.idFromName(accountName(uid))).fetch(req);
 }catch(e){if(callback)return redirect(false);const code=e instanceof AuthError?e.code:'temporarily_unavailable';return json(STATUS[code]||400,{error:code},cors);}
}};
