"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>fs.readFileSync(p,"utf8"),json=p=>JSON.parse(read(p));
const listeners={},storage=new Map(),opened=[],rendered=[];
const root={addEventListener(type,fn){listeners[type]=fn;}};
const window={StewardBible:{open:ref=>opened.push(ref)},StewardPersonalStudy:{render(){rendered.push(window.StewardFaithGuides.render());}}};
const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
const context=vm.createContext({window,localStorage,document:{getElementById:id=>id==="personal-study-root"?root:null},fetch:async p=>({ok:true,json:async()=>json(p)})});
vm.runInContext(read("faith-guide-data.js"),context);
const d=window.STEWARD_FAITH_GUIDES;
const catechism=json("assets/baptist-catechism-1695.json"),confession=json("assets/lbcf-1689.json"),manifest=json("assets/bibles/manifest.json"),chunks=new Map();
assert.equal(d.lessons.length,21);
assert.equal(new Set(d.lessons.map(l=>l.id)).size,21);
assert.deepEqual(Array.from(d.paths,p=>p.lessons.length),[5,12,9]);
for(const p of d.paths){assert.equal(new Set(p.lessons).size,p.lessons.length);for(const id of p.lessons)assert.ok(d.lessons.some(l=>l.id===id));}
for(const l of d.lessons){
 for(const k of ["title","explanation","reflect","prayer"])assert.ok(typeof l[k]==="string"&&l[k].length>8,l.id+" "+k);
 for(const ref of l.refs){
  const match=ref.match(/^(.+?) (\d+)(?::(\d+)(?:-(\d+))?)?$/);
  assert.ok(match,l.id+" invalid Bible ref "+ref);
  const b=manifest.books.find(x=>x.name===match[1]);assert.ok(b,ref);
  if(!chunks.has(b.file))chunks.set(b.file,json(b.file));
  const verses=chunks.get(b.file).books.find(x=>x.name===b.name)?.chapters[Number(match[2])-1];
  assert.ok(verses?.length,l.id+" "+ref);
  if(match[3]){const from=Number(match[3]),to=Number(match[4]||match[3]);assert.ok(from>=1&&to>=from&&to<=verses.length,l.id+" "+ref);}
 }
 for(const n of l.catechism)assert.ok(catechism.items.some(x=>x.number===n),l.id+" Q"+n);
 for(const ref of l.confession){const [ch,s]=ref.split(".").map(Number);assert.ok(confession.items.find(x=>x.chapter===ch)?.sections.some(x=>x.section===s),l.id+" "+ref);}
}
vm.runInContext(read("faith-guides.js"),context);
const api=window.StewardFaithGuides;
const click=(guide,extra={})=>listeners.click({target:{closest(){return{dataset:{guide,...extra}}}}});
(async()=>{
 assert.match(api.render(),/Exploring Christianity/);
 assert.match(api.render(),/Foundations of the Christian Faith/);
 assert.match(api.render(),/Understanding Reformed Baptist beliefs/);
 click("select",{path:"explore"});assert.match(api.render(),/Who is Jesus Christ/);
 click("scripture",{refIndex:"0"});assert.deepEqual(opened,["John 1:1-18"]);
 click("next");assert.match(api.render(),/What is the gospel/);
 assert.equal(JSON.parse(storage.get("steward.faithGuidePlaces.v1")).explore,1);
 click("select",{path:"reformed"});assert.match(api.render(),/Scripture is the final authority/);
 click("sources");for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));
 assert.match(api.render(),/Question 4:/);
 assert.match(api.render(),/1.10 · Of the Holy Scriptures/);
 click("select",{path:"explore"});assert.match(api.render(),/What is the gospel/);
 listeners.change({target:{matches:()=>true,value:"4"}});assert.match(api.render(),/Salvation by grace/);
 click("next");assert.match(api.render(),/Salvation by grace/);
 api.open("unknown");assert.match(api.render(),/Explore the Christian faith/);
 const sw=read("sw.js"),deploy=read(".github/workflows/deploy-pages.yml");
 for(const path of ["faith-guide-data.js","faith-guides.js","assets/baptist-catechism-1695.json","assets/lbcf-1689.json"])assert.ok(sw.includes('"./'+path+'"'));
 for(const path of ["faith-guide-data.js","faith-guides.js"])assert.ok(deploy.split("\n").some(l=>l.trim().startsWith("cp index.html ")&&l.includes(path)));
 assert.doesNotMatch(read("faith-guides.js"),/updateDiscipleship|updateWorship|steward:local-change|fetch\([^)]*https:/);
 console.log("PASS: 21 unique lessons, three paths, valid Scripture and historical references, original-source display, device-only navigation and offline assets.");
})().catch(e=>{console.error(e);process.exitCode=1;});
