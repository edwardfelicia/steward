'use strict';
const assert=require('node:assert/strict');
const {createService,DRIVE}=require('./core.cjs');
(async()=>{
 let clock=1700000000000,subject='google-a',refreshCalls=0,revoked=false,denyScope=false,noRefresh=false,hold=null;
 const rows=new Map();
 const owners=new Map([['u1','google-a'],['u2','google-b']]);
 const store={async change(uid,fn){const out=fn(rows.get(uid)||null);if(out.next===null)rows.delete(uid);else rows.set(uid,out.next);return out.value;}};
 const google={
  async exchange({verifier}){assert.match(verifier,/^[A-Za-z0-9_-]{43}$/);return {id_token:'mock',scope:denyScope?'openid https://www.googleapis.com/auth/drive':'openid '+DRIVE,refresh_token:noRefresh?undefined:'synthetic-refresh-secret'};},
  async verifyIdentity(_t,{audience,nonce}){assert.equal(audience,'client');assert.ok(nonce);return {sub:subject};},
  async refresh(){refreshCalls++;if(revoked)throw Object.assign(Error('revoked'),{code:'invalid_grant'});if(hold)await hold;return {access_token:'short-lived-access',expires_in:3600,token_type:'Bearer'};}
 };
 const svc=createService({store,google,key:Buffer.alloc(32,7),clientId:'client',redirectUri:'https://example.test/callback',lookupPrincipal:async uid=>({uid,sub:owners.get(uid)}),now:()=>clock});
 const a={uid:'u1',sub:'google-a'},b={uid:'u2',sub:'google-b'};
 const start=async(p=a)=>new URL((await svc.begin(p)).url);
 const state=u=>u.searchParams.get('state');
 const finish=u=>svc.finish({state:state(u),code:'mock-code'});
 let u=await start();assert.equal(u.searchParams.get('access_type'),'offline');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.ok(u.searchParams.get('code_challenge'));assert.equal(u.searchParams.get('scope'),'openid '+DRIVE);
 await assert.rejects(()=>svc.finish({state:state(u)+'tampered',code:'mock-code'}),/invalid_credential/);
 await assert.rejects(()=>svc.token(b),/reconnect_required/);
 subject='google-b';await assert.rejects(()=>finish(u),/consent_incomplete/);subject='google-a';
 u=await start();denyScope=true;await assert.rejects(()=>finish(u),/consent_incomplete/);denyScope=false;
 u=await start();noRefresh=true;await assert.rejects(()=>finish(u),/consent_incomplete/);noRefresh=false;
 u=await start();clock+=300001;await assert.rejects(()=>finish(u),/invalid_callback/);
 u=await start();const superseded=u;u=await start();await assert.rejects(()=>finish(superseded),/invalid_callback/);
 await finish(u);await assert.rejects(()=>finish(u),/invalid_callback/);
 assert.ok(!JSON.stringify([...rows]).includes('synthetic-refresh-secret'));
 const t=await svc.token(a);assert.deepEqual(t,{accessToken:'short-lived-access',expiresAt:clock+45*60000});assert.equal(refreshCalls,1);
 assert.equal((await svc.token(a)).accessToken,'short-lived-access');
 let resume;hold=new Promise(r=>resume=r);const pending=svc.token(a);await new Promise(r=>setImmediate(r));
 await assert.rejects(()=>svc.token(a),/retry_later/);
 await svc.disconnect(a);resume();await assert.rejects(()=>pending,/account_changed/);hold=null;
 await assert.rejects(()=>svc.token(a),/reconnect_required/);
 u=await start();await svc.disconnect(a);await assert.rejects(()=>finish(u),/invalid_callback/);
 u=await start();await finish(u);revoked=true;await assert.rejects(()=>svc.token(a),/reconnect_required/);revoked=false;await assert.rejects(()=>svc.token(a),/reconnect_required/);
 console.log('Drive OAuth core PASS: encrypted refresh storage, one-use state and PKCE, account isolation, narrow scope, expiry, automatic refresh, concurrent refresh/disconnect fencing, revoked consent.');
})().catch(e=>{console.error(e);process.exitCode=1;});
