'use strict';
const assert=require('node:assert/strict');
const {create}=require('./transport.cjs');
(async()=>{
 let time=1700000000000,valid=true,calls=[],tokenSerial=0,hold=null,disconnectFail=false,deletionAck=true;
 const saved=new Map();
 const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 const f='a'.repeat(43);
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 for(const [k,v] of Object.entries({redirect_uri:'https://steward-drive-auth.edwardjohnfelicia.workers.dev/oauth2callback',response_type:'code',access_type:'offline',code_challenge_method:'S256',state:'mock-state'}))url.searchParams.set(k,v);
 let badURL=false,revoked=false;
 const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 const fetcher=async(u,opts)=>{
  assert.ok(u.startsWith('https://steward-drive-auth.edwardjohnfelicia.workers.dev/v1/drive/'));
  assert.equal(opts.headers.Authorization,'Bearer synthetic-firebase-id');assert.equal(opts.headers['X-Steward-Request'],'drive-oauth-v2');
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  const route=u.split('/').pop();calls.push(route);
  if(route==='begin')return response({url:badURL?'https://example.test/':url.href,expiresAt:time+300000,flowId:f});
  if(route==='finalize'){assert.equal(opts.headers['X-Steward-Flow'],f);return response({connected:true});}
  if(route==='disconnect')return disconnectFail?response({error:'temporarily_unavailable'},503):response({connected:false});
  if(route==='prepare-delete')return response({connected:false,deletionFenced:deletionAck});
  if(hold)await hold;
  if(revoked)return response({error:'reconnect_required'},409);
  return response({accessToken:'synthetic-access-'+(++tokenSerial),expiresAt:time+45*60000});
 };
 const opts={uid:'synthetic-owner',getIdToken:async()=>'synthetic-firebase-id',valid:()=>valid,enabled:true,storage,fetcher,now:()=>time};
 const disabled=create({...opts,enabled:false});
 await assert.rejects(()=>disabled.begin(),{code:'not_enabled'});assert.equal(calls.length,0);
 const a=create(opts);
 badURL=true;await assert.rejects(()=>a.begin(),{code:'invalid_callback'});badURL=false;assert.equal(saved.size,0);
 await a.begin();assert.equal(a.hasFlow(),true);
 const b=create({...opts,uid:'other-owner'});await assert.rejects(()=>b.finalize(),{code:'invalid_callback'});
 // Redirect creates a new JS context in the same tab.
 const c=create(opts);assert.equal(c.hasFlow(),true);await c.finalize();assert.equal(saved.size,0);
 const [x,y]=await Promise.all([c.token(),c.token()]);assert.deepEqual(x,y);assert.equal(calls.filter(x=>x==='token').length,1);
 assert.equal((await c.token()).accessToken,x.accessToken);
 assert.ok(!JSON.stringify([...saved]).includes('synthetic-access'));
 time+=44*60000;const z=await c.token();assert.notEqual(z.accessToken,x.accessToken);
 c.invalidate(x.accessToken);assert.equal((await c.token()).accessToken,z.accessToken);
 c.invalidate(z.accessToken);let go;hold=new Promise(r=>go=r);
 const pending=c.token();await new Promise(r=>setImmediate(r));
 await c.disconnect();go();await assert.rejects(()=>pending,{code:'account_changed'});hold=null;
 await assert.rejects(()=>c.token(),{code:'reconnect_required'});
 disconnectFail=true;await assert.rejects(()=>c.disconnect(),{code:'temporarily_unavailable'});disconnectFail=false;
 const fenced=create(opts);deletionAck=false;await assert.rejects(()=>fenced.prepareDelete(),{code:'temporarily_unavailable'});deletionAck=true;assert.equal(await fenced.prepareDelete(),true);await assert.rejects(()=>fenced.token(),{code:'reconnect_required'});
 const d=create(opts);revoked=true;await assert.rejects(()=>d.token(),{code:'reconnect_required'});revoked=false;await assert.rejects(()=>d.token(),{code:'reconnect_required'});
 const e=create(opts);valid=false;await assert.rejects(()=>e.token(),{code:'account_changed'});valid=true;e.close();await assert.rejects(()=>e.begin(),{code:'account_changed'});
 console.log('Browser OAuth transport PASS: disabled default, fixed destinations, same-tab/account finalization, in-memory tokens, renewal, single-flight, account guard, revocation, disconnect fencing.');
})().catch(e=>{console.error(e);process.exitCode=1;});
