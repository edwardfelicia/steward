'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sessions=require('../drive-oauth-session.js'),transport=require('../drive-oauth-transport.js');
const memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};};
const local=memory(),tab=memory(),otherTab=memory(),calls=[];
let now=1700000000000,allowed=true,remembered=true,grant=false,pending=false,failDisconnect=false,denyPilot=false,n=0;
const flow='a'.repeat(43),url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
for(const [k,v] of Object.entries({redirect_uri:'https://steward-drive-auth.edwardjohnfelicia.workers.dev/oauth2callback',response_type:'code',access_type:'offline',code_challenge_method:'S256',state:'synthetic-state'}))url.searchParams.set(k,v);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const fetcher=async(u,opts)=>{
 assert.ok(u.startsWith('https://steward-drive-auth.edwardjohnfelicia.workers.dev/v1/drive/'));
 assert.equal(opts.headers.Authorization,'Bearer mock-firebase');assert.equal(opts.credentials,'omit');
 const route=u.split('/').pop();calls.push(route);
 if(denyPilot)return json({error:'not_enabled'},403);
 if(route==='begin'){pending=true;return json({url:url.href,expiresAt:now+300000,flowId:flow});}
 if(route==='finalize'){assert.equal(opts.headers['X-Steward-Flow'],flow);assert.ok(pending);pending=false;grant=true;return json({connected:true});}
 if(route==='disconnect'){if(failDisconnect)return json({error:'temporarily_unavailable'},503);grant=pending=false;return json({connected:false});}
 if(!grant)return json({error:'reconnect_required'},409);
 return json({accessToken:'mock-access-'+(++n),expiresAt:now+45*60000});
};
const opts={uid:'owner-a',storage:local,flowStorage:tab,valid:()=>allowed,remembered:()=>remembered,enabled:true,getIdToken:async()=>'mock-firebase',transportFactory:o=>transport.create({...o,fetcher,now:()=>now})};
(async()=>{
 // Ordinary devices stay on legacy Drive. The callback and established
 // device intent continue even after the explicit entry URL is gone.
 for(const mode of [null,'off','unknown']){assert.equal(sessions.pilotRequested(mode,''),false);assert.equal(sessions.pilotRequested(mode,'?drive-auth=return'),false);}
 assert.equal(sessions.pilotRequested(null,'?drive-pilot=0'),false);
 assert.equal(sessions.pilotRequested(null,'?drive-pilot=1'),true);
 for(const mode of ['pending','granted','active','disconnect-pending'])assert.equal(sessions.pilotRequested(mode,''),true);
 assert.equal(sessions.rememberAllowed('active',null,true),true,'Verified grant survives a missing auxiliary legacy marker');
 assert.equal(sessions.rememberAllowed('active','0',true),false,'Explicit opt-out is respected');
 assert.equal(sessions.rememberAllowed('active','1',false),false,'Disabled pilot cannot resume');
 for(const mode of ['pending','granted','disconnect-pending'])assert.equal(sessions.rememberAllowed(mode,'1',true),false);
 assert.equal(sessions.rememberAllowed('off','1',true),true);
 assert.equal(sessions.rememberAllowed(null,null,true),false);
 const disabled=sessions.create({...opts,enabled:false});await assert.rejects(()=>disabled.begin(),/enabled pilot/);assert.equal(calls.length,0);
 const a=sessions.create(opts);
 remembered=false;await assert.rejects(()=>a.connect({adopt:true}),/remembered/);remembered=true;
 await assert.rejects(()=>a.connect(),/Choose automatic/);assert.equal(calls.length,0);
 denyPilot=true;
 await assert.rejects(()=>a.connect({adopt:true}),{code:'not_enabled'});assert.equal(a.state(),null,'Denied pilot must preserve existing browser choice');
 await assert.rejects(()=>a.begin(),{code:'not_enabled'});assert.equal(a.state(),null);assert.equal(tab.data.size,0);
 denyPilot=false;
 await assert.rejects(()=>a.connect({adopt:true}),{code:'reconnect_required'});assert.equal(a.state(),null,'Missing grant must not leave a false granted mode');
 assert.equal(await a.begin(),url.href);assert.equal(a.state(),'pending');
 await assert.rejects(()=>sessions.create({...opts,flowStorage:otherTab}).connect({finish:true}),/matching Google authorization/);
 await assert.rejects(()=>sessions.create({...opts,uid:'owner-b'}).connect({finish:true}),/matching Google authorization/);
 // Callback returns in the same browser tab after a new page load.
 const b=sessions.create(opts),session=await b.connect({finish:true});
 assert.equal(session.verified,false);assert.equal(b.state(),'granted');assert.equal(await session.rememberToken(),false);
 session.markVerified();assert.equal(b.state(),'active');assert.equal(await session.rememberToken(),true);assert.equal(tab.data.size,0);
 const first=await session.getAccessToken();assert.equal(await session.getAccessToken(),first);
 now+=44*60000;assert.notEqual(await session.getAccessToken(),first,'Renew at request boundary before expiry');
 assert.ok(!JSON.stringify([...local.data,...tab.data]).includes('mock-access'));
 const reopened=await sessions.create(opts).connect();assert.equal(reopened.verified,true);
 const consentCalls=calls.filter(x=>x==='begin'||x==='finalize').length;
 denyPilot=true;await assert.rejects(()=>a.connect(),{code:'not_enabled'});assert.equal(a.state(),'active');
 denyPilot=false;await sessions.create(opts).connect();assert.equal(calls.filter(x=>x==='begin'||x==='finalize').length,consentCalls,'Retry an existing grant without repeated Google consent');
 const otherDevice=memory(),c=sessions.create({...opts,storage:otherDevice,flowStorage:otherTab});
 assert.equal(c.state(),null);const adopted=await c.connect({adopt:true});assert.equal(adopted.verified,false);adopted.markVerified();assert.equal(c.state(),'active');
 allowed=false;await assert.rejects(()=>session.getAccessToken(),/changed/);allowed=true;
 failDisconnect=true;await assert.rejects(()=>b.disconnect(),{code:'temporarily_unavailable'});assert.equal(b.state(),'disconnect-pending');assert.equal(session.valid(),false);
 await assert.rejects(()=>sessions.create(opts).connect(),/Finish disconnecting/);
 sessions.forget(local,tab,'owner-a');assert.equal(b.state(),'disconnect-pending','sign-out cannot hide failed cleanup');
 failDisconnect=false;assert.equal(await b.disconnect(),true);assert.equal(b.state(),'off');assert.equal(grant,false);
 await assert.rejects(()=>c.connect(),{code:'reconnect_required'});sessions.forget(otherDevice,otherTab,'owner-a');assert.equal(c.state(),'off');
 assert.equal(sessions.mode(local,'owner-b'),null);
 // The actual app only enables the owner test entry or an existing device
 // intent; the remote Worker remains the authorization boundary.
 const config=fs.readFileSync('firebase-config.js','utf8'),html=fs.readFileSync('index.html','utf8'),cloud=fs.readFileSync('cloud-sync.js','utf8');
 assert.match(config,/STEWARD_DRIVE_OAUTH_ENABLED\s*=\s*true/);
 assert.match(config,/STEWARD_DRIVE_OAUTH_CLEANUP_ENABLED\s*=\s*true/);
 assert.match(config,/STEWARD_DRIVE_OAUTH_GENERAL_ENABLED\s*=\s*false/);
 assert.match(cloud,/await t\.prepareDelete\(\);assertCurrent\(uid\)/);
 assert.equal(JSON.parse(fs.readFileSync('server/drive-oauth/worker/wrangler.jsonc','utf8')).vars.DRIVE_OAUTH_MULTIUSER_MODE,'off');
 assert.match(cloud,/StewardDriveOAuthSession\?\.pilotRequested\?\.\(pilotMode\(user\?\.uid\),window\.location\?\.search\|\|''\)/);
 assert.equal(JSON.parse(fs.readFileSync('server/drive-oauth/worker/wrangler.jsonc','utf8')).vars.DRIVE_OAUTH_ENABLED,'false','Deployment default remains disabled');
 assert.ok(html.indexOf('src="./drive-oauth-transport.js"')<html.indexOf('src="./cloud-sync.js"'));
 assert.ok(html.indexOf('src="./drive-oauth-session.js"')<html.indexOf('src="./cloud-sync.js"'));
 assert.match(cloud,/if\(pilotMode\(ctx\.uid\)==='active'\)return ctx\.renewable\(\);\s*if\(!driveVerified\(\)\)return null/);
 assert.match(cloud,/if\(finishOAuth&&new URL\(window\.location\.href\)\.searchParams\.get\('drive-auth'\)!=='return'\)/);
 console.log('Drive OAuth session PASS: disabled default, explicit trusted-device consent, same-tab/account completion, existing grant adoption, active only after verification, renewal, persisted disconnect retry and account isolation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
