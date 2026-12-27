"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {prompt,canonRef,cleanRows,ARTICLES,STEPS,HEARING}=require("../study-rhythm.js");
const manifest=JSON.parse(fs.readFileSync("assets/bibles/manifest.json","utf8")),cat=JSON.parse(fs.readFileSync("assets/baptist-catechism-1695.json","utf8")),conf=JSON.parse(fs.readFileSync("assets/lbcf-1689.json","utf8"));
const p=prompt("Mark 4:1-20","family");assert.match(p,/actually open and read/);assert.match(p,/omit unverified links/);assert.match(p,/1695 Baptist Catechism/);assert.match(p,/After my own study/);assert.match(p,/Scripture is the final authority/);assert.match(p,/Never mark/);
assert.match(prompt("Mark 4:1-20"),/If I choose/);
assert.equal(canonRef("Mark 4:1–20",manifest.books),"Mark 4:1-20");assert.equal(canonRef("Mark 99",manifest.books),"");assert.equal(canonRef("<script> 4",manifest.books),"");
for(const ref of HEARING.refs){const r=canonRef(ref,manifest.books);assert.equal(r,ref);const [_,name,ch,a,z]=r.match(/^(.+?) (\d+):(\d+)-(\d+)$/),book=manifest.books.find(b=>b.name===name),data=JSON.parse(fs.readFileSync(book.file,"utf8")).books.find(b=>b.name===name);assert.ok(Number(z)<=data.chapters[Number(ch)-1].length&&Number(a)>0);}
for(const n of HEARING.catechism)assert.ok(cat.items.some(q=>q.number===n));for(const r of HEARING.confession){const [ch,n]=r.split(".").map(Number);assert.ok(conf.items.find(c=>c.chapter===ch).sections.some(s=>s.section===n));}
const rows=cleanRows([{ref:"Mark 4:1-20",mode:"family",topic:HEARING.id,step:2,articles:[ARTICLES[0].id,"fake"],note:"PRIVATE"},{ref:"Mark 4:1-20",mode:"family"},{ref:"Invalid 3"}],manifest.books,[HEARING]);assert.equal(rows.length,1);assert.deepEqual(rows[0].articles,[ARTICLES[0].id]);assert.equal(rows[0].note,undefined);
assert.equal(STEPS.length,4);assert.equal(new Set(ARTICLES.map(a=>a.url)).size,2);assert.ok(ARTICLES.every(a=>a.url.startsWith("https://learn.ligonier.org/articles/")&&a.checked==="2026-12-20"));
const storage=new Map(),listeners={},win={STEWARD_CANON:manifest.books,STEWARD_FAITH_GUIDES:{lessons:[]},StewardPersonalStudy:{isRhythmOpen:()=>true,render(){}}};
win.document={getElementById:()=>({addEventListener:(k,v)=>listeners[k]=v})};
const context=vm.createContext({window:win,document:win.document,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
vm.runInContext(fs.readFileSync("study-rhythm.js","utf8"),context);
const study=win.StewardStudyRhythm;study.start("Mark 4:1-20","family");assert.equal(study.last().topic,HEARING.id);
listeners.click({target:{closest:()=>({dataset:{rhythm:"step",value:"1"}})}});assert.equal(study.last().step,1);study.start("Mark 4:1-20","family");assert.equal(study.last().step,1);
storage.set("steward.cloud.owner","other");assert.equal(study.last(),null);storage.delete("steward.cloud.owner");assert.equal(study.last().step,1);study.forget();assert.equal(study.last(),null);
console.log("PASS: reference-first prompt, verified local source locators, scoped resume, bounded bookmarks and no copied personal notes.");
