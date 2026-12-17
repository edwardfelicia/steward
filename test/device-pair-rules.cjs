// Firestore emulator only. No production project, recovery keys or private plans.
"use strict";
const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
const {doc,setDoc,getDoc,getDocs,collection,updateDoc,deleteDoc,serverTimestamp,Timestamp}=require("firebase/firestore");
const assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-steward",firestore:{rules:fs.readFileSync("firestore.rules","utf8")}});
 try{
  const alice=env.authenticatedContext("pair-owner").firestore(),bob=env.authenticatedContext("bob").firestore(),guest=env.unauthenticatedContext().firestore();
  const id="pair"+("x".repeat(28)),path="users/pair-owner/pairings/"+id,ref=db=>doc(db,path);
  const config=db=>doc(db,"stewardOps/config");
  const expiresAt=Timestamp.fromMillis(Date.now()+120000);
  const hostPub="A".repeat(87),guestPub="B".repeat(87),base={v:1,stage:"offered",createdAt:serverTimestamp(),expiresAt,hostPub};
  await env.withSecurityRulesDisabled(ctx=>setDoc(config(ctx.firestore()),{version:1,encryptionEnabled:false,pairingEnabled:false}));
  await assertFails(setDoc(ref(alice),base));
  await env.withSecurityRulesDisabled(ctx=>setDoc(config(ctx.firestore()),{version:1,encryptionEnabled:false,pairingEnabled:true}));
  await assertFails(setDoc(ref(bob),base));
  await assertFails(setDoc(ref(alice),{...base,secret:"steward1-"+"x".repeat(43)}));
  await assertSucceeds(setDoc(ref(alice),base));
  await assertFails(getDoc(ref(bob)));await assertFails(getDoc(ref(guest)));
  await assertFails(getDocs(collection(alice,"users/pair-owner/pairings")));
  await assertSucceeds(getDoc(ref(alice)));
  await assertFails(updateDoc(ref(bob),{stage:"requested",guestPub,requestAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"approved",guestPub,requestAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"requested",guestPub,requestAt:serverTimestamp(),hostPub:"Z".repeat(87)}));
  await assertSucceeds(updateDoc(ref(alice),{stage:"requested",guestPub,requestAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"requested",guestPub:"C".repeat(87),requestAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"approved",nonce:"bad",sealed:"A".repeat(80),approvedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"approved",nonce:"abcdefghijklmnop",sealed:"steward1-"+"x".repeat(43),approvedAt:serverTimestamp(),notes:"secret"}));
  await assertSucceeds(updateDoc(ref(alice),{stage:"approved",nonce:"abcdefghijklmnop",sealed:"A".repeat(80),approvedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"approved",sealed:"B".repeat(80)}));
  await assertSucceeds(updateDoc(ref(alice),{stage:"used",usedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(alice),{stage:"requested",guestPub:"C".repeat(87)}));
  await env.withSecurityRulesDisabled(ctx=>setDoc(config(ctx.firestore()),{version:1,encryptionEnabled:false,pairingEnabled:false}));
  await assertFails(getDoc(ref(alice)));
  await assertFails(updateDoc(ref(alice),{stage:"used",usedAt:serverTimestamp()}));
  await assertSucceeds(deleteDoc(ref(alice)));
  const expired=doc(alice,"users/pair-owner/pairings/"+"z".repeat(32));
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users/pair-owner/pairings/"+"z".repeat(32)),{v:1,stage:"offered",createdAt:Timestamp.fromMillis(Date.now()-400000),expiresAt:Timestamp.fromMillis(Date.now()-200000),hostPub}));
  await env.withSecurityRulesDisabled(ctx=>setDoc(config(ctx.firestore()),{version:1,pairingEnabled:true}));
  await assertFails(getDoc(expired));
  assert.equal((await assertSucceeds(getDoc(config(alice)))).data().pairingEnabled,true);
  console.log("PASS: owner-only QR relay, no list, staged transitions, immutable session fields, expiry and default-off gate.");
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
