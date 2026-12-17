"use strict";
const assert=require("node:assert/strict");
if(!globalThis.crypto)globalThis.crypto=require("node:crypto").webcrypto;
const v=require("../cloud-vault.js");
(async()=>{
 assert.ok(v.available());const secret=v.generate(),other=v.generate();assert.match(secret,/^steward1-[A-Za-z0-9_-]{43}$/);assert.notEqual(secret,other);
 const key=await v.importKey(secret),wrong=await v.importKey(other);
 assert.equal(key.extractable,false);await assert.rejects(()=>v.importKey("not a key"));
 const state={version:1,notes:{a:"synthetic private text 中文"},days:{},later:[]};
 const one=await v.seal(key,"alice","r-test1",state),two=await v.seal(key,"alice","r-test2",state),three=await v.seal(key,"alice","r-test1",state);
 assert.deepEqual(Object.keys(one).sort(),["cipherVersion","ciphertext","nonce","revision"]);
 assert.ok(!JSON.stringify(one).includes("synthetic private"));assert.notEqual(one.nonce,three.nonce);assert.notEqual(one.ciphertext,three.ciphertext);
 assert.deepEqual(await v.open(key,"alice",one),state);assert.deepEqual(await v.open(key,"alice",two),state);
 await assert.rejects(()=>v.open(wrong,"alice",one));await assert.rejects(()=>v.open(key,"bob",one));await assert.rejects(()=>v.open(key,"alice",{...one,revision:"r-tampered"}));
 await assert.rejects(()=>v.open(key,"alice",{...one,ciphertext:(one.ciphertext[0]==="A"?"B":"A")+one.ciphertext.slice(1)}));
 await assert.rejects(()=>v.open(key,"alice",{...one,state}));await assert.rejects(()=>v.open(key,"alice",{...one,cipherVersion:2}));
 await assert.rejects(()=>v.seal(key,"alice","r-big",{version:1,notes:"x".repeat(710000)}));
 console.log("PASS: generated keys, nonextractable imports, fresh IVs, round trips, wrong-key/account/revision rejection, tamper detection, no plaintext envelope and size bound.");
})().catch(e=>{console.error(e);process.exitCode=1});
