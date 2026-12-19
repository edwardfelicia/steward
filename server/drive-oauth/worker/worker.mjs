// Free-tier pilot adapter. Disabled by default. No request/credential logging.
import { Buffer } from 'node:buffer';
import core from '../core.cjs';
const {createService,AuthError}=core;
const APP='https://edwardfelicia.github.io/steward/';
const ORIGIN=new URL(APP).origin;
const WORKER='https://steward-drive-auth.edwardjohnfelicia.workers.dev';
const ROUTES=new Map([['/v1/drive/begin','begin'],['/v1/drive/finalize','finalize'],['/v1/drive/token','token'],['/v1/drive/disconnect','disconnect']]);
const STATUS={unauthenticated:401,not_enabled:403,account_deleted:403,account_changed:409,reconnect_required:409,authorization_pending:409,retry_later:429,temporarily_unavailable:503};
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
 const project=secret(env,'FIREBASE_PROJECT_ID'),pilot=secret(env,'DRIVE_OAUTH_PILOT_UID'),uid=p.sub;
 if(typeof uid!=='string'||!uid||uid.length>128||(!cleanup&&uid!==pilot))fail();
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
 if(!u||u.localId!==uid||u.disabled||!sub||!Array.isArray(p.firebase?.identities?.['google.com'])||!p.firebase.identities['google.com'].includes(sub)||!Number.isSafeInteger(validSince)||validSince<=0||p.auth_time<validSince)fail();
 // The authenticated cleanup endpoint may remove credentials even after the
 // deletion marker is written or the renewal pilot is switched off. It never
 // issues tokens or creates grants, and a nonpilot can only receive a no-op.
 if(cleanup)return {uid,sub};
 // Existing owner-only deletion marker: do not widen Firestore access or use
 // privileged service account credentials. Any unexpected error fails closed.
 const marker='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/databases/(default)/documents/stewardDeletedAccounts/'+encodeURIComponent(uid);
 const m=await request(marker,{headers:{Authorization:'Bearer '+token}});
 if(m.ok)fail('account_deleted');
 if(m.status!==404)fail('temporarily_unavailable');
 const missing=await body(m);if(missing?.error?.status!=='NOT_FOUND')fail('temporarily_unavailable');
 return {uid,sub};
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
export class DriveGrant{
 constructor(ctx,env){this.ctx=ctx;this.env=env;}
 async change(uid,fn){
  if(uid!==secret(this.env,'DRIVE_OAUTH_PILOT_UID'))fail();
  const s=this.ctx.storage;
  return s.transaction(async()=>{
   const row=prune(await s.get('grant'),Date.now()),{next,value}=fn(row);
   const cleaned=prune(next,Date.now());
   if(cleaned)await s.put('grant',cleaned);else await s.delete('grant');
   const nextAlarm=expiry(cleaned);if(Number.isFinite(nextAlarm))await s.setAlarm(nextAlarm);else await s.deleteAlarm();
   return value;
  });
 }
 async alarm(){await this.change(secret(this.env,'DRIVE_OAUTH_PILOT_UID'),row=>({next:row,value:null}));}
 async fetch(req){
  const env=this.env,u=new URL(req.url),path=u.pathname,cors=req.headers.get('origin')===ORIGIN;
  const callback=path==='/oauth2callback'&&req.method==='GET',cleanup=path==='/v1/drive/disconnect'&&req.method==='POST';
  try{
   if(env.DRIVE_OAUTH_ENABLED!=='true'&&!cleanup)fail('not_enabled');
   let p=null,token=null;
   if(!callback){
    const match=/^Bearer ([A-Za-z0-9_.-]{1,16000})$/.exec(req.headers.get('authorization')||'');
    if(!match)fail();token=match[1];p=await authenticate(env,token,{cleanup});
    if(cleanup){
     if(p.uid!==env.DRIVE_OAUTH_PILOT_UID)return json(200,{connected:false},cors);
     // Erase the grant, provisional state and lease without needing the
     // encryption key or calling Google. Transaction fencing rejects late refreshes.
     await this.change(p.uid,()=>({next:null,value:null}));
     return json(200,{connected:false},cors);
    }
    // Bound authenticated calls to 30 per minute across the owner pilot.
    await this.ctx.storage.transaction(async()=>{
     const s=this.ctx.storage,now=Math.floor(Date.now()/60000),r=await s.get('rate');
     if(r?.minute===now&&r.count>=30)fail('retry_later');
     await s.put('rate',{minute:now,count:r?.minute===now?r.count+1:1});
    });
   }
   const svc=createService({store:{change:(uid,fn)=>this.change(uid,fn)},google:googleAdapter(env),key:Buffer.from(secret(env,'DRIVE_OAUTH_ENCRYPTION_KEY'),'base64'),clientId:secret(env,'GOOGLE_OAUTH_CLIENT_ID'),redirectUri:WORKER+'/oauth2callback',deferred:true,callbackAllowed:uid=>uid===env.DRIVE_OAUTH_PILOT_UID,lookupPrincipal:async uid=>{if(!token||uid!==p?.uid)fail();return authenticate(env,token);}});
   if(callback){if(u.searchParams.has('error')||u.searchParams.getAll('state').length!==1||u.searchParams.getAll('code').length!==1)return redirect(false);await svc.finish({state:u.searchParams.get('state'),code:u.searchParams.get('code')});return redirect(true);}
   const route=ROUTES.get(path);if(!route)fail();
   const result=route==='finalize'?await svc.finalize(p,req.headers.get('x-steward-flow')):await svc[route](p);
   return json(200,result,cors);
  }catch(e){if(callback)return redirect(false);const code=e instanceof AuthError?e.code:'temporarily_unavailable';return json(STATUS[code]||400,{error:code},cors);}
 }
}
export default {async fetch(req,env){
 const u=new URL(req.url),path=u.pathname,cors=req.headers.get('origin')===ORIGIN;
 if(u.origin!==WORKER)return json(404,{error:'not_found'});
 if(path==='/health'&&req.method==='GET')return json(200,{service:'steward-drive-auth',enabled:env.DRIVE_OAUTH_ENABLED==='true'});
 const callback=path==='/oauth2callback'&&req.method==='GET';
 if(!callback){
  if(!ROUTES.has(path)||u.search)return json(404,{error:'not_found'});
  if(!cors)return json(403,{error:'origin_denied'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(true)});
  if(req.method!=='POST'||req.headers.get('x-steward-request')!=='drive-oauth-v1'||req.body!==null||!/^Bearer [A-Za-z0-9_.-]{1,16000}$/.test(req.headers.get('authorization')||''))return json(403,{error:'request_denied'},true);
 }
 const cleanup=path==='/v1/drive/disconnect'&&req.method==='POST';
 if((env.DRIVE_OAUTH_ENABLED!=='true'&&!cleanup)||!env.DRIVE_OAUTH_PILOT_UID)return callback?redirect(false):json(403,{error:'not_enabled'},cors);
 try{return await env.DRIVE_GRANTS.get(env.DRIVE_GRANTS.idFromName('pilot:'+env.DRIVE_OAUTH_PILOT_UID)).fetch(req);}
 catch{return callback?redirect(false):json(503,{error:'temporarily_unavailable'},cors);}
}};
