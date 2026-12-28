import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import worker,{DriveGrant} from './worker.mjs';
const base='https://steward-drive-auth.edwardjohnfelicia.workers.dev',origin='https://edwardfelicia.github.io';
const A='pilot-owner',B='second-owner',C='third-owner',scope='openid https://www.googleapis.com/auth/drive.file';
const env={DRIVE_OAUTH_ENABLED:'false',DRIVE_OAUTH_MULTIUSER_MODE:'off',DRIVE_OAUTH_PILOT_UID:A,FIREBASE_PROJECT_ID:'demo-steward',FIREBASE_WEB_API_KEY:'synthetic-public-key',GOOGLE_OAUTH_CLIENT_ID:'test-client',GOOGLE_OAUTH_CLIENT_SECRET:'test-secret',DRIVE_OAUTH_ENCRYPTION_KEY:randomBytes(32).toString('base64')};
const objects=new Map(),routed=[];
function objectFor(name){
 if(objects.has(name))return objects.get(name);
 const map=new Map();let tail=Promise.resolve(),alarm=null;
 const storage={async get(k){return structuredClone(map.get(k));},async put(k,v){map.set(k,structuredClone(v));},async delete(k){map.delete(k);},async setAlarm(v){alarm=v;},async deleteAlarm(){alarm=null;},transaction(fn){const task=tail.then(async()=>{const backup=structuredClone(map),prior=alarm;try{return await fn();}catch(e){map.clear();for(const [k,v] of backup)map.set(k,v);alarm=prior;throw e;}});tail=task.catch(()=>{});return task;}};
 const object=new DriveGrant({id:name,storage},env),entry={object,map,getAlarm:()=>alarm};
 objects.set(name,entry);return entry;
}
env.DRIVE_GRANTS={idFromName:n=>n,get:n=>{routed.push(n);return objectFor(n).object;}};
const account=uid=>objectFor('pilot:'+uid),quota=()=>objectFor('admission:v2');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'};
const realNow=Date.now,originalFetch=globalThis.fetch;let clock=realNow();
Date.now=()=>clock;
const now=()=>Math.floor(Date.now()/1000),advance=ms=>{clock+=ms;};
const jwt=p=>{const h=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url'),b=Buffer.from(JSON.stringify(p)).toString('base64url');return h+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+b),privateKey).toString('base64url');};
const tokens=new Map(),googleSub=uid=>'google-'+uid;
function firebaseToken(uid=A,age=600){
 const authTime=now()-age,t=jwt({aud:'demo-steward',iss:'https://securetoken.google.com/demo-steward',sub:uid,user_id:uid,auth_time:authTime,iat:now(),exp:now()+3600,firebase:{sign_in_provider:'google.com',identities:{'google.com':[googleSub(uid)]}}});
 tokens.set(t,{uid,authTime});return t;
}
const deleted=new Set(),revoked=new Set(),invalidGrant=new Set(),nonces=new Map(),refreshCalls=new Map(),holds=new Map();
let wrongGoogle=false,exchangeCalls=0;
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(url,opts={})=>{
 const u=new URL(url);
 if(u.hostname==='identitytoolkit.googleapis.com'){
  const t=tokens.get(JSON.parse(opts.body).idToken);if(!t)return json({},400);
  return json({users:[{localId:t.uid,validSince:String(revoked.has(t.uid)?now()+2:now()-100000),disabled:false,providerUserInfo:[{providerId:'google.com',federatedId:googleSub(t.uid)}]}]});
 }
 if(u.hostname==='firestore.googleapis.com'){
  const t=tokens.get(opts.headers.Authorization.slice(7));assert.ok(t);assert.equal(decodeURIComponent(u.pathname.split('/').at(-1)),t.uid);
  return deleted.has(t.uid)?json({name:'deleted'}):json({error:{status:'NOT_FOUND'}},404);
 }
 if(u.hostname==='www.googleapis.com')return json({keys:[jwk]});
 if(u.hostname==='oauth2.googleapis.com'){
  assert.equal(opts.body.get('client_secret'),'test-secret');
  if(opts.body.get('grant_type')==='authorization_code'){
   exchangeCalls++;assert.match(opts.body.get('code_verifier'),/^[A-Za-z0-9_-]{43}$/);
   const uid=opts.body.get('code').slice('code:'.length);assert.ok(nonces.has(uid));
   return json({id_token:jwt({iss:'https://accounts.google.com',aud:'test-client',sub:wrongGoogle?'wrong-google':googleSub(uid),nonce:nonces.get(uid),iat:now(),exp:now()+3600}),scope,refresh_token:'synthetic-refresh:'+uid});
  }
  const uid=opts.body.get('refresh_token').slice('synthetic-refresh:'.length);
  assert.ok([A,B,C].includes(uid));refreshCalls.set(uid,(refreshCalls.get(uid)||0)+1);
  if(holds.has(uid)){const hold=holds.get(uid);hold.enter();await hold.wait;}
  if(invalidGrant.has(uid))return json({error:'invalid_grant'},400);
  return json({access_token:'synthetic-access:'+uid,token_type:'Bearer',expires_in:3600,scope});
 }
 throw Error('Unexpected mocked endpoint '+u.hostname);
};
function request(uid,route,{v='v2',token=firebaseToken(uid),extra={},requestOrigin=origin}={}){
 return new Request(base+'/v1/drive/'+route,{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer '+token,'X-Steward-Request':'drive-oauth-'+v,...extra}});
}
const api=(uid,route,opts)=>worker.fetch(request(uid,route,opts),env);
async function expect(res,status,code){
 const r=await res;assert.equal(r.status,status);if(code)assert.equal((await r.json()).error,code);return r;
}
async function begin(uid,v='v2'){
 const r=await expect(api(uid,'begin',{v}),200),x=await r.json(),u=new URL(x.url);nonces.set(uid,u.searchParams.get('nonce'));
 return {uid,state:u.searchParams.get('state'),flow:x.flowId};
}
const callback=f=>worker.fetch(new Request(base+'/oauth2callback?code='+encodeURIComponent('code:'+f.uid)+'&state='+encodeURIComponent(f.state)),env);
const finish=(uid,f,v='v2')=>api(uid,'finalize',{v,extra:{'X-Steward-Flow':f.flow}});
async function activate(uid,v='v2'){
 const f=await begin(uid,v);assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);
 await expect(finish(uid,f,v),200);return f;
}
async function access(uid,v='v2'){const t=await (await expect(api(uid,'token',{v}),200)).json();assert.equal(t.accessToken,'synthetic-access:'+uid);}
function hold(uid){
 let go,enter;const started=new Promise(r=>enter=r),wait=new Promise(r=>go=r);
 holds.set(uid,{enter,wait});return {started,release(){holds.delete(uid);go();}};
}
try{
 await expect(api(A,'begin'),403,'not_enabled');assert.equal(routed.length,0);
 assert.equal((await (await worker.fetch(new Request(base+'/health'),env)).json()).multiuserMode,'off');
 env.DRIVE_OAUTH_ENABLED='true';
 await expect(api(A,'begin',{requestOrigin:'https://evil.example'}),403,'origin_denied');
 let before=routed.length;
 await expect(api(A,'begin',{token:firebaseToken(A)+'x'}),401,'unauthenticated');assert.equal(routed.length,before);
 await expect(api(B,'begin'),403,'not_enabled');assert.equal(routed.length,before);
 env.DRIVE_OAUTH_MULTIUSER_MODE='typo';await expect(api(B,'begin'),403,'not_enabled');
 revoked.add(A);await expect(api(A,'begin'),401,'unauthenticated');revoked.delete(A);
 deleted.add(A);await expect(api(A,'begin'),403,'account_deleted');deleted.delete(A);
 env.DRIVE_OAUTH_MULTIUSER_MODE='off';
 // Same historical object and encrypted credential purpose; a cached owner
 // client can authorize and the v2 client can adopt the existing grant.
 let f=await begin(A,'v1');wrongGoogle=true;assert.match((await callback(f)).headers.get('location'),/not-connected/);wrongGoogle=false;
 f=await begin(A,'v1');before=routed.length;const calls=exchangeCalls;
 const parts=f.state.split('.');parts[1]=(parts[1][0]==='A'?'B':'A')+parts[1].slice(1);
 assert.match((await callback({...f,state:parts.join('.')})).headers.get('location'),/not-connected/);
 assert.equal(routed.length,before,'Invalid state must not select any object');assert.equal(exchangeCalls,calls);
 assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);
 await expect(api(A,'token',{v:'v1'}),409,'authorization_pending');
 await expect(finish(A,{flow:'x'.repeat(43)},'v1'),400,'invalid_callback');
 await expect(finish(A,f,'v1'),200);await expect(finish(A,f,'v1'),400,'invalid_callback');
 assert.match((await callback(f)).headers.get('location'),/not-connected/);
 assert.ok(account(A).map.has('grant'));assert.ok(!JSON.stringify([...account(A).map]).includes('synthetic-refresh:'));
 await access(A,'v1');await access(A);assert.equal(account(A).getAlarm(),null);
 // A valid but ineligible account cannot read or erase the existing owner grant.
 await expect(api(B,'disconnect'),200);assert.ok(account(A).map.has('grant'));
 advance(61000);env.DRIVE_OAUTH_MULTIUSER_MODE='test';
 await expect(api(B,'begin'),403,'not_enabled');env.DRIVE_OAUTH_TEST_UID=B;
 await expect(api(C,'begin'),403,'not_enabled');await expect(api(B,'begin',{v:'v1'}),403,'not_enabled');
 f=await begin(B);
 assert.match((await callback(f)).headers.get('location'),/drive-auth=return/);
 await expect(finish(A,f),400,'invalid_callback');await expect(api(B,'token'),409,'authorization_pending');
 await expect(finish(B,f),200);
 assert.notEqual(account(A).object,account(B).object);
 assert.notEqual(account(A).map.get('grant').grant.sealed,account(B).map.get('grant').grant.sealed);
 await access(A);await access(B);
 // Direct internal misrouting cannot select or mutate the other account.
 await expect(account(A).object.fetch(request(B,'token')),401,'unauthenticated');
 await expect(account(A).object.fetch(request(B,'disconnect')),401,'unauthenticated');
 assert.ok(account(A).map.has('grant')&&account(B).map.has('grant'));
 // Normal v2 disconnect immediately fences an in-flight refresh, but can reconnect.
 let h=hold(B),pending=api(B,'token');await h.started;
 await expect(api(B,'token'),429,'retry_later');await expect(api(B,'disconnect'),200);
 h.release();await expect(pending,409,'account_changed');await expect(api(B,'token'),409,'reconnect_required');
 await access(A);await activate(B);
 advance(61000);
 // Account-deletion safeguard is durable, fresh-auth only and idempotent.
 await expect(api(B,'prepare-delete'),401,'unauthenticated');
 h=hold(B);pending=api(B,'token');await h.started;
 const fresh=()=>({token:firebaseToken(B,1)});
 const ack=await (await expect(api(B,'prepare-delete',fresh()),200)).json();assert.deepEqual(ack,{connected:false,deletionFenced:true});
 await expect(api(B,'prepare-delete',fresh()),200);h.release();await expect(pending,409,'deletion_pending');
 await expect(api(B,'begin'),409,'deletion_pending');
 await expect(api(B,'disconnect'),200);await account(B).object.alarm();
 assert.equal(account(B).map.get('deleteFence'),true);assert.equal(account(B).map.has('grant'),false);
 await expect(api(B,'token'),409,'deletion_pending');await access(A);
 // Old cached deletion uses fresh-auth v1 disconnect; fence lasts beyond
 // the same Firestore recent-auth window, and never erases another grant.
 await expect(api(A,'disconnect',{v:'v1',token:firebaseToken(A,1)}),200);
 await expect(api(A,'begin'),429,'retry_later');assert.ok(account(A).map.get('legacyUntil')>Date.now());
 advance(302000);await account(A).object.alarm();assert.equal(account(A).map.has('legacyUntil'),false);
 await activate(A);await access(A);
 // General mode is server-gated and v2-only. No user-selected object names.
 env.DRIVE_OAUTH_MULTIUSER_MODE='all';await expect(api(C,'begin',{v:'v1'}),403,'not_enabled');await activate(C);await access(C);
 // Account rate is enforced before shared admission, so one account cannot
 // burn the shared budget by repeatedly exceeding its own limit.
 const minute=Math.floor(Date.now()/60000),day=Math.floor(Date.now()/86400000);
 account(C).map.set('rate',{minute,count:30});const budget=structuredClone(quota().map.get('budget:general'));
 await expect(api(C,'token'),429,'retry_later');assert.deepEqual(quota().map.get('budget:general'),budget);
 account(C).map.delete('rate');quota().map.set('budget:general',{minute,day,minuteCount:0,dayCount:12000});
 await expect(api(C,'token'),429,'retry_later');await access(A);
 // Public requests cannot reach the internal admission endpoint.
 await expect(worker.fetch(new Request(base+'/_internal/drive-admission',{method:'POST',headers:{'X-Steward-Quota-Lane':'general'}}),env),404,'not_found');
 // Rollback never prevents authenticated cleanup of another account's grant.
 env.DRIVE_OAUTH_MULTIUSER_MODE='off';env.DRIVE_OAUTH_ENABLED='false';
 deleted.add(C);await expect(api(C,'token'),403,'not_enabled');await expect(api(C,'disconnect'),200);assert.equal(account(C).map.has('grant'),false);
 await expect(api(C,'prepare-delete',{token:firebaseToken(C,1)}),200);
 assert.equal(account(C).map.get('deleteFence'),true);assert.ok(account(A).map.has('grant'));
 env.DRIVE_OAUTH_ENABLED='true';advance(61000);
 invalidGrant.add(A);await expect(api(A,'token'),409,'reconnect_required');assert.equal(account(A).map.has('grant'),false);
 assert.equal(account(B).map.get('deleteFence'),true);assert.equal(account(C).map.get('deleteFence'),true);
 console.log('Worker multi-account PASS: default-off/test/all gates, legacy owner namespace, verified routing and state, account isolation, refresh/disconnect/deletion fences, quotas, rollback cleanup and revocation.');
}finally{globalThis.fetch=originalFetch;Date.now=realNow;}
