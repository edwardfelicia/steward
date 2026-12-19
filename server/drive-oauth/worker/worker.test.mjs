import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import worker,{DriveGrant} from './worker.mjs';
const base='https://steward-drive-auth.edwardjohnfelicia.workers.dev',origin='https://edwardfelicia.github.io';
const env={DRIVE_OAUTH_ENABLED:'false',DRIVE_OAUTH_PILOT_UID:'pilot-owner',FIREBASE_PROJECT_ID:'demo-steward',FIREBASE_WEB_API_KEY:'synthetic-public-key',GOOGLE_OAUTH_CLIENT_ID:'test-client',GOOGLE_OAUTH_CLIENT_SECRET:'test-secret',DRIVE_OAUTH_ENCRYPTION_KEY:randomBytes(32).toString('base64')};
const map=new Map();let tail=Promise.resolve(),alarm=null;
const storage={async get(k){return structuredClone(map.get(k));},async put(k,v){map.set(k,structuredClone(v));},async delete(k){map.delete(k);},async setAlarm(v){alarm=v;},async deleteAlarm(){alarm=null;},transaction(fn){const task=tail.then(async()=>{const backup=structuredClone(map),prior=alarm;try{return await fn();}catch(e){map.clear();for(const [k,v] of backup)map.set(k,v);alarm=prior;throw e;}});tail=task.catch(()=>{});return task;}};
const object=new DriveGrant({storage},env);
env.DRIVE_GRANTS={idFromName:n=>n,get:()=>object};
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'};
const now=()=>Math.floor(Date.now()/1000);
const jwt=(p,key=privateKey)=>{const h=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url'),b=Buffer.from(JSON.stringify(p)).toString('base64url');return h+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+b),key).toString('base64url');};
const firebaseToken=(uid='pilot-owner')=>jwt({aud:'demo-steward',iss:'https://securetoken.google.com/demo-steward',sub:uid,user_id:uid,auth_time:now()-1,iat:now(),exp:now()+3600,firebase:{sign_in_provider:'google.com',identities:{'google.com':['google-pilot']}}});
let activeUid='pilot-owner',activeToken=firebaseToken(),nonce='',deleted=false,revoked=false,wrongGoogle=false,scope='openid https://www.googleapis.com/auth/drive.file',invalidGrant=false,exchangeCalls=0,refreshCalls=0,releaseRefresh=null;
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,opts={})=>{
 const u=new URL(url);
 if(u.hostname==='identitytoolkit.googleapis.com'){
  if(JSON.parse(opts.body).idToken!==activeToken)return json({},400);
  return json({users:[{localId:activeUid,validSince:String(revoked?now()+2:now()-100),disabled:false,providerUserInfo:[{providerId:'google.com',federatedId:'google-pilot'}]}]});
 }
 if(u.hostname==='firestore.googleapis.com'){assert.equal(opts.headers.Authorization,'Bearer '+activeToken);return deleted?json({name:'deleted'}):json({error:{status:'NOT_FOUND'}},404);}
 if(u.hostname==='www.googleapis.com')return json({keys:[jwk]});
 if(u.hostname==='oauth2.googleapis.com'){
  assert.equal(opts.body.get('client_secret'),'test-secret');
  if(opts.body.get('grant_type')==='authorization_code'){exchangeCalls++;assert.match(opts.body.get('code_verifier'),/^[A-Za-z0-9_-]{43}$/);return json({id_token:jwt({iss:'https://accounts.google.com',aud:'test-client',sub:wrongGoogle?'other-google':'google-pilot',nonce,iat:now(),exp:now()+3600}),scope,refresh_token:'synthetic-private-refresh'});}
  refreshCalls++;if(releaseRefresh)await releaseRefresh;if(invalidGrant)return json({error:'invalid_grant'},400);
  return json({access_token:'synthetic-short-access',token_type:'Bearer',expires_in:3600,scope});
 }
 throw Error('Unexpected mocked endpoint');
};
const api=(route,extra={},token=activeToken,requestOrigin=origin)=>worker.fetch(new Request(base+'/v1/drive/'+route,{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer '+token,'X-Steward-Request':'drive-oauth-v1',...extra}}),env);
const begin=async()=>{const r=await api('begin');assert.equal(r.status,200);const x=await r.json(),u=new URL(x.url);nonce=u.searchParams.get('nonce');return {state:u.searchParams.get('state'),flow:x.flowId};};
const callback=x=>worker.fetch(new Request(base+'/oauth2callback?code=mock&state='+encodeURIComponent(x.state)),env);
try{
 assert.equal((await api('begin')).status,403);
 env.DRIVE_OAUTH_ENABLED='true';
 assert.equal((await api('begin',{},activeToken,'https://evil.example')).status,403);
 assert.equal((await api('begin',{},firebaseToken('other-owner'))).status,401);
 revoked=true;assert.equal((await api('begin')).status,401);revoked=false;
 deleted=true;assert.equal((await api('begin')).status,403);deleted=false;
 let f=await begin();wrongGoogle=true;assert.match((await callback(f)).headers.get('location'),/not-connected/);wrongGoogle=false;
 f=await begin();assert.match((await callback({...f,state:f.state+'x'})).headers.get('location'),/not-connected/);
 assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);
 assert.equal((await api('token')).status,409,'Callback is not an active grant');
 assert.ok(!JSON.stringify([...map]).includes('synthetic-private-refresh'));
 assert.equal((await api('finalize',{'X-Steward-Flow':'x'.repeat(43)})).status,400);
 assert.equal((await api('finalize',{'X-Steward-Flow':f.flow})).status,200);
 assert.equal((await api('finalize',{'X-Steward-Flow':f.flow})).status,400);
 assert.match((await callback(f)).headers.get('location'),/not-connected/);
 let t=await api('token');assert.equal(t.status,200);assert.equal((await t.json()).accessToken,'synthetic-short-access');assert.equal(refreshCalls,1);
 assert.equal(alarm,null,'No pending callback or operation after finalize and refresh');
 let go;releaseRefresh=new Promise(r=>go=r);const pending=api('token');
 while(refreshCalls<2)await new Promise(r=>setTimeout(r,1));
 assert.equal((await api('token')).status,429);assert.equal((await api('disconnect')).status,200);go();assert.equal((await pending).status,409);releaseRefresh=null;
 assert.equal((await api('token')).status,409);assert.equal(map.has('grant'),false);
 f=await begin();assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);assert.equal((await api('finalize',{'X-Steward-Flow':f.flow})).status,200);
 // A real but nonpilot Firebase account cannot remove the pilot's grant.
 activeUid='other-owner';activeToken=firebaseToken(activeUid);
 assert.equal((await api('begin')).status,401);
 assert.equal((await api('disconnect')).status,200);assert.equal(map.has('grant'),true);
 activeUid='pilot-owner';activeToken=firebaseToken();
 // Rollback/deletion marker must not prevent the authenticated owner from
 // erasing credentials, and must never allow renewal or a new consent.
 deleted=true;env.DRIVE_OAUTH_ENABLED='false';
 assert.equal((await api('token')).status,403);
 assert.equal((await api('begin')).status,403);
 assert.equal((await api('disconnect',{},firebaseToken('other-owner'))).status,401);
 assert.equal((await api('disconnect')).status,200);assert.equal(map.has('grant'),false);
 env.DRIVE_OAUTH_ENABLED='true';deleted=false;
 f=await begin();assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);assert.equal((await api('finalize',{'X-Steward-Flow':f.flow})).status,200);
 invalidGrant=true;assert.equal((await api('token')).status,409);assert.equal(map.has('grant'),false);
 console.log('Worker mocked integration PASS: disabled by default, origin/account/revocation/deletion checks, signed Google callback, staged same-account finalization, encrypted storage, refresh/disconnect race, revoked grant.');
}finally{globalThis.fetch=originalFetch;}
