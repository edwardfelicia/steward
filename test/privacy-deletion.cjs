// Test the actual browser deletion coordinator with mock Auth and Firestore.
"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const source=fs.readFileSync("cloud-sync.js","utf8");
const start=source.indexOf("      const assertCurrent=uid=>"),end=source.indexOf("      function privacyConnection(uid)",start);
assert.ok(start>=0&&end>start);
function fixture(mode){
 const log=[],storage=new Map(),account={uid:"alice",async getIdToken(force){assert.equal(force,true);log.push("token");}};
 let marker=false,plan=true,auth={currentUser:account};
 const window={StewardPrivacy:{markDeleted(){log.push("privacy-blocked")}},STEWARD_DRIVE_OAUTH_CLEANUP_ENABLED:mode.startsWith("oauth-"),StewardDriveOAuthTransport:{create(opts){assert.equal(opts.uid,"alice");assert.ok(opts.valid());return {async prepareDelete(){log.push("oauth-cleanup");if(mode==="oauth-fail")throw Error("offline");}};}},StewardDriveOAuthSession:{mode(){return null;},removed(){log.push("oauth-removed");}}},bridge={resetLocal(){log.push("local-reset");return true},changeStoredOwner(expected,next){assert.equal(expected,"alice");assert.equal(next,null);storage.delete("owner");return true},notice(){}};
 const c=vm.createContext({window,bridge,user:account,firebaseAuth:auth,navigator:{onLine:true},deleting:false,deletedAccount:false,initialized:true,uploading:false,vaultBusy:false,vaultKey:null,clearGenerated(){},forgetDevice:async()=>true,pending:true,pendingTimer:1,blockAccount:()=>log.push("account-blocked"),unsubscribe:()=>log.push("unsubscribe"),firestore:{},opsRef:"config",deletedRef:uid=>"deleted/"+uid,googleProvider:{},serverTimestamp:()=>({server:true}),clearTimeout(){},setTimeout(){log.push("resume-sync");return 1},flush(){},status:(...args)=>log.push("status:"+args[0]),localStorage:{removeItem:k=>storage.delete(k)},sessionStorage:{},OWNER_KEY:"owner",pendingKey:uid=>"pending/"+uid,revisionKey:uid=>"revision/"+uid,
 getDocFromServer:async ref=>ref==="config"?{exists:()=>true,data:()=>({version:1,deletionEnabled:true})}:{exists:()=>marker},
 authApi:{async reauthenticateWithPopup(a){assert.equal(a,account);log.push("reauth");if(mode==="cancel")throw Error("cancelled");if(mode==="switch"){auth.currentUser={uid:"bob"};c.user=auth.currentUser;}},async deleteUser(a){assert.equal(a,account);assert.equal(marker,true);assert.equal(plan,false);log.push("auth-delete");if(mode==="partial")throw Error("auth failed");auth.currentUser=null;}},
 storeApi:{doc:(_db,...path)=>path.join("/"),writeBatch(){let set=false,del=false;return {set(ref,value){assert.equal(ref,"deleted/alice");assert.equal(value.deletedAt.server,true);assert.deepEqual(Object.keys(value),["deletedAt"]);set=true;log.push("marker-stage");},delete(ref){assert.equal(ref,"users/alice/private/steward");del=true;log.push("plan-stage")},async commit(){assert.ok(set&&del);log.push("commit");if(mode==="batch-fail"||mode==="oauth-batch-fail")throw Error("offline");marker=true;plan=false;}}}}
 });
 vm.runInContext(source.slice(start,end)+"\nthis.runDelete=deleteOwnAccount;",c);
 return {c,log,check:()=>({marker,plan})};
}
(async()=>{
 let f=fixture("cancel");assert.equal(await f.c.runDelete("alice"),"cancelled");assert.equal(f.c.initialized,true);assert.equal(f.c.pending,true);assert.ok(!f.log.includes("commit"));assert.ok(f.log.includes("resume-sync"));
 f=fixture("switch");assert.equal(await f.c.runDelete("alice"),"unconfirmed");assert.ok(!f.log.includes("commit"));assert.equal(f.c.deletedAccount,false);
 f=fixture("batch-fail");assert.equal(await f.c.runDelete("alice"),"unconfirmed");assert.equal(f.c.initialized,false);assert.ok(!f.log.includes("auth-delete"));assert.equal(f.check().plan,true);
 f=fixture("partial");assert.equal(await f.c.runDelete("alice"),"plan-deleted");assert.equal(f.c.deletedAccount,true);assert.equal(f.c.pending,false);assert.equal(f.check().plan,false);assert.ok(!f.log.includes("local-reset"));
 f=fixture("oauth-fail");assert.equal(await f.c.runDelete("alice"),"unconfirmed");assert.ok(f.log.includes("oauth-cleanup"));assert.ok(!f.log.includes("commit"));assert.equal(f.check().plan,true);assert.equal(f.c.initialized,false);assert.ok(!f.log.includes("resume-sync"));
 f=fixture("oauth-batch-fail");assert.equal(await f.c.runDelete("alice"),"unconfirmed");assert.ok(f.log.indexOf("oauth-cleanup")<f.log.indexOf("commit"));assert.equal(f.check().plan,true);assert.equal(f.c.initialized,false);
 f=fixture("oauth-success");assert.equal(await f.c.runDelete("alice"),"deleted");assert.ok(f.log.indexOf("oauth-cleanup")<f.log.indexOf("commit"));assert.ok(f.log.includes("oauth-removed"));
 f=fixture("success");assert.equal(await f.c.runDelete("alice"),"deleted");assert.equal(f.check().plan,false);assert.equal(f.check().marker,true);assert.ok(f.log.indexOf("reauth")<f.log.indexOf("commit"));assert.ok(f.log.indexOf("commit")<f.log.indexOf("auth-delete"));assert.ok(f.log.indexOf("auth-delete")<f.log.indexOf("local-reset"));
 console.log("PASS: deletion coordinator cancellation, changed account, failed cloud batch, partial Auth failure, and successful ordered deletion.");
})().catch(e=>{console.error(e);process.exitCode=1;});
