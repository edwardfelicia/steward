"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("  function stewardSharePayload(){");
const end=html.indexOf("  function bindEvents()",start);
assert.ok(start>=0&&end>start);
const nodes={
 "share-steward-dialog":{open:false,showModal(){this.open=true}},
 "share-steward-url":{value:"",focus(){this.focused=true},select(){this.selected=true}},
 "share-steward-status":{textContent:""}
};
const native=[],clipboard=[],nav={
 share:async payload=>native.push(payload),
 clipboard:{writeText:async value=>clipboard.push(value)}
};
const context=vm.createContext({navigator:nav,el:id=>nodes[id],
 // Deliberately use a private-looking location to ensure it is never shared.
 location:{href:"https://example.invalid/?uid=private#fw=private"}});
vm.runInContext(html.slice(start,end),context);
async function run(){
 const canonical="https://edwardfelicia.github.io/steward/";
 await context.shareSteward();
 assert.equal(native.length,1);
 assert.equal(native[0].url,canonical);
 assert.equal(native[0].title,"Steward");
 assert.doesNotMatch(JSON.stringify(native[0]),/uid=|#fw=|private/);
 assert.equal(nodes["share-steward-dialog"].open,false);
 nav.share=async()=>{throw {name:"AbortError"}};
 await context.shareSteward();
 assert.equal(nodes["share-steward-dialog"].open,false,"Cancellation does not open a second dialog");
 nav.share=async()=>{throw Error("Unavailable")};
 await context.shareSteward();
 assert.equal(nodes["share-steward-dialog"].open,true);
 assert.equal(nodes["share-steward-url"].value,canonical);
 await context.copyStewardLink();
 assert.deepEqual(clipboard,[canonical]);
 assert.match(nodes["share-steward-status"].textContent,/Link copied/);
 nav.clipboard.writeText=async()=>{throw Error("Permission denied")};
 await context.copyStewardLink();
 assert.equal(nodes["share-steward-url"].selected,true);
 assert.equal(nodes["share-steward-url"].focused,true);
 assert.match(nodes["share-steward-status"].textContent,/copy the link/i);
 nodes["share-steward-dialog"].open=false;
 delete nav.share;
 await context.shareSteward();
 assert.equal(nodes["share-steward-dialog"].open,true);
 assert.equal((html.match(/<button[^>]*\bdata-share-steward(?:\s|>)/g)||[]).length,1,"One canonical public-app share action");
 console.log("PASS: native app sharing, cancellation, canonical public URL, clipboard and manual fallback.");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
