"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const window={};let calls=[];
const fetch=async(url,opts)=>{calls.push({url,opts});return Response.json({reference:"John 11:35",canonical:"John 11:35",start:43011035,end:43011035,text:"Synthetic fixture",audioUrl:"https://audio.esv.org/hw/43011035-43011035.mp3"});};
vm.runInNewContext(fs.readFileSync("esv-online.js","utf8"),{window,URL,fetch,AbortSignal});
const api=window.StewardESV;
assert.equal(api.plan("John",11,null,null).reference,"John 11");
assert.equal(api.plan("John",11,35,35).reference,"John 11:35");
assert.equal(api.plan("Jude",1,null,null).reference,"Jude 1:1-12");
assert.equal(api.plan("Jude",1,null,null,12).reference,"Jude 1:13-24");
assert.equal(api.plan("Jude",1,null,null,24).reference,"Jude 1:25");
assert.equal(api.plan("Haggai",2,null,null).next,19);
assert.equal(api.plan("2 John",1,3,10).next,6);
assert.equal(api.audioUrl("https://evil.test/hw/43011035-43011035.mp3",43011035,43011035),null);
assert.equal(api.audioUrl("https://audio.esv.org/hw/43011036-43011036.mp3",43011035,43011035),null);
assert.equal(api.audioUrl("https://audio.esv.org/nested/hw/43011035-43011035.mp3",43011035,43011035),"https://audio.esv.org/nested/hw/43011035-43011035.mp3");
for(const url of ["https://audio.esv.org/nested/%2f/hw/43011035-43011035.mp3","https://audio.esv.org/nested/hw/43011035-43011036.mp3","https://audio.esv.org/nested/hw/43011035-43011035.mp3?token=x","https://audio.esv.org.evil.test/nested/hw/43011035-43011035.mp3","https://audio.esv.org/a/b/c/d/e/f/g/h/i/43011035-43011035.mp3"])assert.equal(api.audioUrl(url,43011035,43011035),null);
assert.ok(api.sameBounds({reference:"John 11:35",start:43011035,end:43011035},{reference:"John 11:35",start:43011035,end:43011035}));
assert.ok(!api.sameBounds({reference:"John 11:35",start:43011035,end:43011035},{reference:"John 11:35",start:43011035,end:43011036}));
(async()=>{
 const text=await api.request("text","John 11:35");const audio=await api.request("audio","John 11:35");assert.equal(text.text,"Synthetic fixture");assert.ok(api.sameBounds(text,audio));assert.equal(calls.length,2);
 for(const {url,opts} of calls){assert.equal(new URL(url).origin,"https://steward-esv-api.edwardjohnfelicia.workers.dev");assert.equal(opts.cache,"no-store");assert.equal(opts.credentials,"omit");assert.equal(opts.redirect,"error");assert.equal(opts.referrerPolicy,"no-referrer");assert.ok(!opts.headers);}
 const reader=fs.readFileSync("bible-reader.js","utf8"),official=reader.slice(reader.indexOf("async function renderOfficialEsv"),reader.indexOf("async function render()"));
 assert.doesNotMatch(official,/readerTools\?\.setContent|localStorage|writeLocal|prepareReading|StewardSavedAudio|StewardDriveArchive/);
 assert.match(official,/api\.sameBounds\(data,recording\)/);assert.match(official,/textContent=value/);
 console.log("Official ESV client PASS: bounded passages, exact text/audio references, no credentials/storage/synthetic narration.");
})().catch(e=>{console.error(e);process.exitCode=1;});
