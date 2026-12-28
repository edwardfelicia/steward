// Emulator only. No production credentials or actual accounts.
"use strict";
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,getDoc,getDocs,collection,setDoc,deleteDoc,increment,serverTimestamp,writeBatch,query,where,limit,orderBy,documentId,Timestamp}=require("firebase/firestore");
const fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-steward",firestore:{rules:fs.readFileSync("firestore.rules","utf8")}});
 try{
  const authTime=Math.floor(Date.now()/1000);
  const alice=env.authenticatedContext("alice",{auth_time:authTime}).firestore();
  const bob=env.authenticatedContext("bob",{auth_time:authTime}).firestore();
  const operator=env.authenticatedContext("operator",{auth_time:authTime}).firestore();
  const carol=env.authenticatedContext("carol",{auth_time:authTime}).firestore();
  const staleBob=env.authenticatedContext("bob",{auth_time:authTime-3600}).firestore();
  const stale=env.authenticatedContext("alice",{auth_time:authTime-3600}).firestore();
  const guest=env.unauthenticatedContext().firestore();
  const plan=db=>doc(db,"users/alice/private/steward");
  const day=Math.floor(Date.now()/86400000),release=32;
  const metric=db=>doc(db,"stewardMetrics/"+day+"-"+release);
  const payload={day,release,first_open:increment(1)};
  const mark=db=>doc(db,"stewardDeletedAccounts/alice");
  const conf=db=>doc(db,"stewardOps/config");
  await assertSucceeds(setDoc(plan(alice),{state:{version:1,notes:"synthetic"}}));
  await assertFails(getDoc(plan(bob)));await assertFails(getDoc(plan(operator)));await assertFails(getDoc(plan(guest)));
  await assertFails(setDoc(metric(alice),payload,{merge:true}));
  await assertFails(setDoc(conf(alice),{version:1,metricsEnabled:true,deletionEnabled:true}));
  await assertFails(setDoc(doc(bob,"stewardAdmins/bob"),{enabled:true}));
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(conf(db),{version:1,metricsEnabled:true,deletionEnabled:true});
    await setDoc(doc(db,"stewardAdmins/operator"),{enabled:true});
  });
  await assertSucceeds(getDoc(conf(alice)));await assertFails(getDoc(conf(guest)));
  await assertFails(setDoc(metric(guest),payload,{merge:true}));
  await assertSucceeds(setDoc(metric(alice),payload,{merge:true}));
  await assertSucceeds(setDoc(metric(bob),{day,release,return_open:increment(1)},{merge:true}));
  await assertFails(getDoc(metric(alice)));await assertFails(getDocs(collection(bob,"stewardMetrics")));
  const totals=await assertSucceeds(getDoc(metric(operator)));assert.equal(totals.data().first_open,1);assert.equal(totals.data().return_open,1);
  await assertFails(getDoc(plan(operator)));
  await assertFails(setDoc(metric(alice),{day,release,prayer:"secret",first_open:increment(1)},{merge:true}));
  await assertFails(setDoc(metric(alice),{day,release,first_open:increment(2)},{merge:true}));
  await assertFails(setDoc(metric(alice),{day,release,first_open:increment(1),return_open:increment(1)},{merge:true}));
  await assertFails(setDoc(metric(alice),{day,release,first_open:0},{merge:true}));
  await assertFails(setDoc(doc(alice,"stewardMetrics/"+(day-1)+"-"+release),{day:day-1,release,first_open:1}));
  await assertFails(setDoc(doc(alice,"stewardMetrics/wrong"),{day,release,first_open:1}));
  const envelope={cipherVersion:1,nonce:"abcdefghijklmnop",ciphertext:"A".repeat(80),revision:"r-encrypted",updatedAt:serverTimestamp()};
  await assertFails(setDoc(plan(alice),envelope)); // encryption disabled
  await env.withSecurityRulesDisabled(async ctx=>setDoc(conf(ctx.firestore()),{version:1,metricsEnabled:true,deletionEnabled:true,encryptionEnabled:true}));
  await assertFails(setDoc(plan(bob),envelope));
  await assertFails(setDoc(plan(alice),{...envelope,state:{version:1}}));
  await assertFails(setDoc(plan(alice),{...envelope,nonce:"bad"}));
  await assertSucceeds(setDoc(plan(alice),envelope));
  assert.equal((await assertSucceeds(getDoc(plan(alice)))).data().state,undefined);
  await assertFails(getDoc(plan(operator)));
  await assertFails(setDoc(plan(alice),{state:{version:1}})); // old client downgrade
  await assertFails(setDoc(plan(alice),{state:{version:1}},{merge:true}));
  await assertFails(deleteDoc(plan(alice))); // no delete-then-recreate downgrade
  await env.withSecurityRulesDisabled(async ctx=>setDoc(conf(ctx.firestore()),{version:1,metricsEnabled:true,deletionEnabled:true,encryptionEnabled:false}));
  await assertSucceeds(setDoc(plan(alice),{...envelope,revision:"r-next"})); // flag off does not lock encrypted accounts
  await assertFails(setDoc(plan(alice),{state:{version:1}}));
  await assertFails(setDoc(mark(alice),{deletedAt:serverTimestamp()})); // must also delete existing plan
  await assertFails(setDoc(mark(bob),{deletedAt:serverTimestamp()}));
  let b=writeBatch(stale);b.set(mark(stale),{deletedAt:serverTimestamp()});b.delete(plan(stale));await assertFails(b.commit());
  b=writeBatch(alice);b.set(mark(alice),{deletedAt:serverTimestamp()});b.delete(plan(alice));await assertSucceeds(b.commit());
  const deleted=await assertSucceeds(getDoc(plan(alice)));assert.equal(deleted.exists(),false);
  assert.equal((await assertSucceeds(getDoc(mark(alice)))).exists(),true);
  await assertFails(setDoc(plan(alice),{state:{version:1}}));await assertFails(setDoc(metric(alice),payload,{merge:true}));
  await assertFails(getDoc(mark(bob)));await assertFails(setDoc(mark(alice),{deletedAt:serverTimestamp()}));
  const today=Math.floor(Date.now()/86400000),fb=db=>doc(db,'stewardFeedback/bob-'+today),bm=db=>doc(db,'users/bob/private/listening'),lease=db=>doc(db,'users/bob/coordination/narration');
  const detail={uid:'bob',day:today,release:63,feature:'Bible',kind:'bug',impact:'minor',rating:0,device:'phone',happened:'synthetic test',expected:'',suggestion:'',aiConsent:true,status:'new',createdAt:serverTimestamp()};
  const holder='a'.repeat(36),other='b'.repeat(36);
  await assertFails(setDoc(fb(bob),detail));await assertFails(setDoc(bm(bob),envelope));await assertFails(setDoc(lease(bob),{holder,updatedAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(conf(ctx.firestore()),{version:1,metricsEnabled:true,deletionEnabled:true,feedbackEnabled:true,feedbackRulesVersion:1,privateExtrasRulesVersion:1,listeningBookmarksEnabled:true,preparationLeasesEnabled:true}));
  const fence=(db,uid='bob')=>doc(db,'stewardFeedbackClosures',uid);
  const bobMarker=db=>doc(db,'stewardDeletedAccounts/bob');
  const ownQuery=(db,uid)=>query(collection(db,'stewardFeedback'),where('uid','==',uid),orderBy(documentId()),limit(100));
  const adminQuery=db=>query(collection(db,'stewardFeedback'),orderBy('createdAt','desc'),limit(100));
  const carolReport=db=>doc(db,'stewardFeedback/carol-'+today);
  const closing=()=>({closedAt:serverTimestamp(),complete:false});
  await assertFails(setDoc(fence(staleBob),closing()));
  await assertFails(setDoc(fence(carol),closing()));
  await assertFails(setDoc(fence(carol,'carol'),{closedAt:serverTimestamp(),complete:true}));
  await assertFails(setDoc(bobMarker(bob),{deletedAt:serverTimestamp()}));
  let race=writeBatch(carol);race.set(fence(carol,'carol'),closing());race.set(carolReport(carol),{...detail,uid:'carol'});await assertFails(race.commit());
  await assertSucceeds(setDoc(fence(carol,'carol'),closing()));
  await assertFails(setDoc(carolReport(carol),{...detail,uid:'carol'}));
  await assertFails(deleteDoc(fence(carol,'carol')));
  await assertFails(setDoc(fb(guest),detail));await assertFails(setDoc(fb(bob),{...detail,uid:'operator'}));await assertFails(setDoc(fb(bob),{...detail,happened:'x'.repeat(1001)}));await assertFails(setDoc(fb(bob),{...detail,extra:'private'}));
  await assertSucceeds(setDoc(fb(bob),detail));await assertFails(setDoc(fb(bob),detail));await assertFails(getDoc(fb(alice)));await assertFails(getDoc(fb(guest)));await assertSucceeds(getDoc(fb(operator)));await assertSucceeds(getDoc(fb(bob)));
  assert.equal((await assertSucceeds(getDocs(ownQuery(bob,'bob')))).size,1);
  await assertFails(getDocs(ownQuery(carol,'bob')));
  await assertFails(getDocs(query(collection(bob,'stewardFeedback'),limit(100))));
  assert.equal((await assertSucceeds(getDocs(adminQuery(operator)))).size,1);
  await assertFails(getDocs(collection(operator,'stewardFeedback')));
  await assertFails(getDocs(query(collection(operator,'stewardFeedback'),limit(101))));
  await assertFails(deleteDoc(fb(operator)));// No browser-side retention purge.
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'stewardAdmins/operator'),{enabled:false}));
  await assertFails(getDoc(fb(operator)));await assertFails(getDocs(adminQuery(operator)));
  await assertFails(setDoc(fb(operator),{status:'reviewed'},{merge:true}));
  await env.withSecurityRulesDisabled(async ctx=>{
   await setDoc(doc(ctx.firestore(),'stewardAdmins/operator'),{enabled:true});
   await setDoc(conf(ctx.firestore()),{feedbackEnabled:false},{merge:true});
  });
  await assertFails(setDoc(doc(operator,'stewardFeedback/operator-'+today),{...detail,uid:'operator'}));
  await assertSucceeds(getDoc(fb(bob))); // Withdrawal/review is not disabled with submissions.
  await assertSucceeds(setDoc(fence(bob),closing()));
  await assertSucceeds(getDoc(fence(bob)));await assertFails(getDoc(fence(operator)));
  assert.equal((await assertSucceeds(getDocs(ownQuery(bob,'bob')))).size,1);
  await assertFails(setDoc(bobMarker(bob),{deletedAt:serverTimestamp()}));
  await assertFails(setDoc(fence(staleBob),{complete:true},{merge:true}));
  await assertFails(setDoc(fb(bob),{status:'reviewed'},{merge:true}));await assertFails(setDoc(fb(operator),{happened:'changed'},{merge:true}));await assertSucceeds(setDoc(fb(operator),{status:'reviewed'},{merge:true}));
  await assertSucceeds(setDoc(fb(bob),{status:'withdrawn',aiConsent:false,happened:'',expected:'',suggestion:''},{merge:true}));await assertFails(deleteDoc(fb(bob)));await assertFails(setDoc(fb(operator),{status:'reviewed'},{merge:true}));
  await assertSucceeds(setDoc(fence(bob),{complete:true},{merge:true}));
  await assertFails(setDoc(fence(bob),{complete:false},{merge:true}));
  await assertSucceeds(setDoc(bm(bob),envelope));await assertFails(getDoc(bm(operator)));await assertFails(getDoc(bm(alice)));await assertFails(setDoc(bm(bob),{...envelope,ciphertext:'A'.repeat(32001)}));
  await assertFails(setDoc(bm(carol),envelope));await assertFails(deleteDoc(bm(carol)));
  await assertSucceeds(setDoc(lease(bob),{holder,updatedAt:serverTimestamp()}));
  await assertFails(getDoc(lease(operator)));await assertFails(getDoc(lease(carol)));
  await assertFails(setDoc(lease(carol),{holder:other,updatedAt:serverTimestamp()}));await assertFails(deleteDoc(lease(carol)));
  await assertFails(setDoc(lease(bob),{holder:other,updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(lease(bob),{holder,updatedAt:serverTimestamp()}));
  // Seed an expired server timestamp, no artificial sleep or production clock.
  await env.withSecurityRulesDisabled(async ctx=>setDoc(lease(ctx.firestore()),{holder,updatedAt:Timestamp.fromMillis(Date.now()-180000)}));
  await assertSucceeds(setDoc(lease(bob),{holder:other,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(lease(bob),{holder,updatedAt:serverTimestamp()}));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(conf(ctx.firestore()),{listeningBookmarksEnabled:false,preparationLeasesEnabled:false},{merge:true}));
  await assertFails(setDoc(bm(bob),{...envelope,revision:'r-after-off'}));
  await assertFails(setDoc(lease(bob),{holder:other,updatedAt:serverTimestamp()}));
  await assertSucceeds(getDoc(bm(bob)));await assertSucceeds(getDoc(lease(bob)));
  // Existing cleanup and deletion marker requirements remain active when disabled.
  // Legacy clients must not leave private extras behind during removal.
  await assertFails(setDoc(bobMarker(bob),{deletedAt:serverTimestamp()}));
  const removal=writeBatch(bob);removal.set(bobMarker(bob),{deletedAt:serverTimestamp()});removal.delete(bm(bob));removal.delete(lease(bob));await assertSucceeds(removal.commit());
  await assertFails(setDoc(fb(bob),detail));
  assert.equal((await assertSucceeds(getDoc(fb(operator)))).data().happened,'');
  console.log("PASS: real Firestore rules emulator — owner isolation, activation gate, aggregate-only increments, admin read, recent-auth atomic deletion and stale-client lock.");
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
