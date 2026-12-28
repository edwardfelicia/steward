"use strict";
const assert=require("node:assert/strict");
const {validate,check}=require("./check-drive-production.cjs");
const good={service:"steward-drive-auth",protocol:2,enabled:true,multiuserMode:"off"};
(async()=>{
 assert.equal(validate(good),true);
 for(const bad of [{...good,protocol:1},{...good,protocol:undefined},{...good,enabled:false},{...good,multiuserMode:"all"},{...good,multiuserMode:"test"},{...good,service:"different"},null])assert.throws(()=>validate(bad));
 const ok=async(url,opts)=>{
  assert.equal(url,"https://steward-drive-auth.edwardjohnfelicia.workers.dev/health");
  assert.equal(opts.credentials,"omit");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
  assert.equal(opts.headers.Authorization,undefined);
  return Response.json(good);
 };
 assert.equal(await check(ok),true);
 await assert.rejects(()=>check(async()=>Response.json(good,{status:503})),/unavailable/);
 await assert.rejects(()=>check(async()=>Response.json({...good,protocol:1})),/v2 Worker/);
 await assert.rejects(()=>check(async()=>new Response("<html>unavailable</html>")),/content type/);
 await assert.rejects(()=>check(async()=>{throw Error("offline");}),/offline/);
 console.log("PASS: compatibility gate fails closed on old protocol, incorrect admission, disabled Worker and unavailable health.");
})().catch(e=>{console.error(e);process.exitCode=1;});
