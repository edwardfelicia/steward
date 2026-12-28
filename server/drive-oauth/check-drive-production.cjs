// Read-only production compatibility gate. No credentials or account data.
"use strict";
const assert=require("node:assert/strict");
const HEALTH="https://steward-drive-auth.edwardjohnfelicia.workers.dev/health";
function validate(value){
 assert.ok(value&&typeof value==="object"&&!Array.isArray(value),"Missing public health document");
 assert.equal(value.service,"steward-drive-auth","Unexpected service");
 assert.equal(value.protocol,2,"Deploy the reviewed v2 Worker before the client");
 assert.equal(value.enabled,true,"Preserve the existing owner's enabled authorization");
 assert.equal(value.multiuserMode,"off","Initial foundation requires owner-only admission");
 return true;
}
async function check(fetcher=fetch){
 const r=await fetcher(HEALTH,{method:"GET",cache:"no-store",credentials:"omit",redirect:"error",headers:{"Accept":"application/json","Cache-Control":"no-cache"},signal:AbortSignal.timeout(15000)});
 assert.ok(r.ok,"Production health endpoint unavailable: HTTP "+r.status);
 assert.ok(r.headers.get("content-type")?.includes("application/json"),"Unexpected health content type");
 const body=await r.text();assert.ok(body.length<=4096,"Unexpected health body size");
 return validate(JSON.parse(body));
}
module.exports={validate,check};
if(require.main===module)check().then(()=>console.log("PASS: production Drive service reports protocol 2, enabled, owner-only. Real provider/account acceptance remains separate.")).catch(e=>{console.error("Drive release blocked: "+e.message);process.exitCode=1;});
