'use strict';
// Pilot backend, deliberately not deployed or enabled in the static app.
const http=require('node:http');
const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {OAuth2Client}=require('google-auth-library');
const {createService,AuthError}=require('./core.cjs');
function required(name){const v=process.env[name];if(!v)throw Error('Missing server configuration: '+name);return v;}
const PROJECT=required('FIREBASE_PROJECT_ID'),CLIENT=required('GOOGLE_OAUTH_CLIENT_ID'),SECRET=required('GOOGLE_OAUTH_CLIENT_SECRET');
const KEY=Buffer.from(required('DRIVE_OAUTH_ENCRYPTION_KEY'),'base64');
const CALLBACK=required('DRIVE_OAUTH_CALLBACK_URL'),APP=new URL(required('STEWARD_APP_URL'));
if(APP.protocol!=='https:'||APP.search||APP.hash||APP.username||APP.password)throw Error('Invalid app URL');
const PILOT=new Set(required('DRIVE_OAUTH_PILOT_UIDS').split(',').map(s=>s.trim()).filter(Boolean));
if(!PILOT.size)throw Error('Pilot allowlist required');
const app=initializeApp({credential:applicationDefault(),projectId:PROJECT}),auth=getAuth(app),db=getFirestore(app);
const verifier=new OAuth2Client(CLIENT);
const deny=(code='unauthenticated')=>{throw new AuthError(code);};
async function lookupPrincipal(uid){
 if(!PILOT.has(uid))deny('not_enabled');
 const u=await auth.getUser(uid);
 const p=u.providerData.find(p=>p.providerId==='google.com');
 if(u.disabled||!p?.uid)deny();
 return {uid,sub:p.uid};
}
async function authenticate(req){
 const m=/^Bearer ([A-Za-z0-9_.-]{1,16000})$/.exec(req.headers.authorization||'');if(!m)deny();
 let claims;try{claims=await auth.verifyIdToken(m[1],true);}catch{deny();}
 return lookupPrincipal(claims.uid);
}
const store={
 async change(uid,fn){
  const ref=db.collection('stewardDriveOAuth').doc(uid),deleted=db.collection('stewardDeletedAccounts').doc(uid);
  return db.runTransaction(async tx=>{
   const [marker,snap]=await Promise.all([tx.get(deleted),tx.get(ref)]);
   if(marker.exists)deny('account_deleted');
   const out=fn(snap.exists?snap.data():null);
   if(out.next===null){if(snap.exists)tx.delete(ref);}
   else tx.set(ref,out.next);
   return out.value;
  });
 }
};
async function googleToken(params){
 let response;try{response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({...params,client_id:CLIENT,client_secret:SECRET}),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{deny('temporarily_unavailable');}
 let body;try{body=await response.json();}catch{deny('temporarily_unavailable');}
 if(!response.ok){if(body?.error==='invalid_grant')deny('invalid_grant');deny('temporarily_unavailable');}
 return body;
}
const google={
 exchange:({code,verifier,redirectUri})=>googleToken({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:redirectUri}),
 refresh:({refreshToken})=>googleToken({grant_type:'refresh_token',refresh_token:refreshToken}),
 async verifyIdentity(idToken,{audience,nonce}){
  if(typeof idToken!=='string')deny('consent_incomplete');
  let ticket;try{ticket=await verifier.verifyIdToken({idToken,audience});}catch{deny('consent_incomplete');}
  const p=ticket.getPayload();if(!p||p.nonce!==nonce||!p.sub)deny('consent_incomplete');return {sub:p.sub};
 }
};
const svc=createService({store,google,key:KEY,clientId:CLIENT,redirectUri:CALLBACK,lookupPrincipal});
function headers(res){
 res.setHeader('Cache-Control','no-store, max-age=0');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
 res.setHeader('Vary','Origin');
}
function json(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));
}
function redirect(res,ok){
 const url=new URL(APP);url.searchParams.set('drive-auth',ok?'connected':'not-connected');res.writeHead(303,{Location:url.href});res.end();
}
const routes=new Map([['/v1/drive/begin','begin'],['/v1/drive/token','token'],['/v1/drive/disconnect','disconnect']]);
const status={unauthenticated:401,not_enabled:403,account_deleted:403,account_changed:409,reconnect_required:409,retry_later:429,temporarily_unavailable:503};
const callbackPath=new URL(CALLBACK).pathname;
const server=http.createServer(async(req,res)=>{
 headers(res);
 try{
  const url=new URL(req.url,'https://server.invalid');
  if(req.method==='GET'&&url.pathname===callbackPath){
   if(url.searchParams.has('error'))return redirect(res,false);
   try{await svc.finish({state:url.searchParams.get('state'),code:url.searchParams.get('code')});return redirect(res,true);}
   catch{return redirect(res,false);}
  }
  if(!routes.has(url.pathname)||url.search)return json(res,404,{error:'not_found'});
  if(req.headers.origin!==APP.origin)return json(res,403,{error:'origin_denied'});
  res.setHeader('Access-Control-Allow-Origin',APP.origin);
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Authorization, X-Steward-Request');
  if(req.method==='OPTIONS')return res.writeHead(204).end();
  if(req.method!=='POST'||req.headers['x-steward-request']!=='drive-oauth-v1')return json(res,403,{error:'request_denied'});
  // All parameters are derived from the verified identity; no browser-provided
  // UID, Google subject, token or destination is accepted in these endpoints.
  if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0)return json(res,400,{error:'unexpected_body'});
  const p=await authenticate(req);
  return json(res,200,await svc[routes.get(url.pathname)](p));
 }catch(e){
  const code=e instanceof AuthError?e.code:'temporarily_unavailable';
  // Never log credentials, request URL, response body, state, code or identity.
  return json(res,status[code]||400,{error:code});
 }
});
server.requestTimeout=30000;server.headersTimeout=15000;
server.listen(Number(process.env.PORT||8080),'0.0.0.0');
