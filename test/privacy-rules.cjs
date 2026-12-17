// Emulator only. No production credentials or actual accounts.
"use strict";
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,getDoc,getDocs,collection,setDoc,deleteDoc,increment,serverTimestamp,writeBatch}=require("firebase/firestore");
const fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-steward",firestore:{rules:fs.readFileSync("firestore.rules","utf8")}});
 try{
  const authTime=Math.floor(Date.now()/1000);
  const alice=env.authenticatedContext("alice",{auth_time:authTime}).firestore();
  const bob=env.authenticatedContext("bob",{auth_time:authTime}).firestore();
  const operator=env.authenticatedContext("operator",{auth_time:authTime}).firestore();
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
  console.log("PASS: real Firestore rules emulator — owner isolation, activation gate, aggregate-only increments, admin read, recent-auth atomic deletion and stale-client lock.");
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
