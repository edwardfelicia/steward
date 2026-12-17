// Steward worship modules: privacy, historic-edition integrity, and carryover.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("  function cleanDiscipleship(");
const end=html.indexOf("function cleanBooks(input)",start);
assert.ok(start>0&&end>start,"Discipleship schema exists");
const clean=vm.runInNewContext("(function(safeText){"+html.slice(start,end)+
  "\nreturn cleanDiscipleship;})",{})((v,n=180)=>String(v??"").slice(0,n));
let state=clean({});
assert.equal(state.schema,1);
assert.equal(state.catechism.edition,"baptist-1695-114");
assert.equal(state.confession.edition,"lbcf-1689-32");
assert.equal(state.modules.prayer,true);
state=clean({prayers:[
  {id:"pr-private123",title:"Not for family",visibility:"private",category:"church"},
  {id:"pr-family123",title:"Safe for family",visibility:"family",category:"family"},
  {id:"pr-family123",title:"Duplicate ID",visibility:"family"}
 ],prayerLogs:{
  private:{"2026-12-15":{"pr-private123":"2026-12-15T06:00:00Z"}},
  family:{"2026-12-15":{"pr-private123":"2026-12-15T06:00:00Z",
     "pr-family123":"2026-12-15T07:00:00Z"}}
 },catechism:{current:20,states:{"20":{status:"learning",note:"my note"}}},
 confession:{current:32,states:{"32":{status:"reading",section:2}}},
 hymns:{currentId:"hymn-amazing-grace",states:{"hymn-amazing-grace":{status:"learning"}}}
});
assert.equal(state.prayers.length,2,"Duplicates removed");
assert.equal(state.prayerLogs.private["2026-12-15"]["pr-private123"]!=="",true);
assert.equal(state.prayerLogs.family["2026-12-15"]["pr-private123"],undefined,
  "Private requests must never become family prayer logs");
assert.ok(state.prayerLogs.family["2026-12-15"]["pr-family123"]);
assert.equal(state.catechism.states[20].note,"my note");
assert.equal(state.confession.states[32].section,2);
assert.equal(state.hymns.states["hymn-amazing-grace"].status,"learning");
const listeners={},panel={innerHTML:""},root={
 innerHTML:"",addEventListener(type,fn){(listeners[type]||=[]).push(fn);},
 querySelectorAll(){return [];}
};
const docListeners={};
const doc={getElementById(id){return id==="worship-content"?root:id==="discipleship-settings-panel"?panel:null;},
 addEventListener(type,fn){(docListeners[type]||=[]).push(fn);}};
const saved=[],bridge={
 snapshot(){return {discipleship:structuredClone(state),profileReady:true,
   settings:{presenceRhythm:true}};},
 dayKey(){return "2026-12-15";},
 updateDiscipleship(mutator){const next=structuredClone(state);mutator(next);
   state=clean(next);saved.push(state);return true;},
 addLater(data){saved.push(data);return true;},
 refreshToday(){},markPresenceRoutine(){},notice(){}
};
const win={StewardBridge:bridge,StewardWorship:{refresh(){}},
 addEventListener(){},confirm(){return true;},prompt(){return "";},scrollY:10};
const ctx=vm.createContext({document:doc,window:win,console,Date,Math,Promise,
  fetch:async path=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(
    path.replace(/^\.\//,""),"utf8"))}),FormData:class {},setTimeout,clearTimeout});
for(const name of ["discipleship-prayer.js","discipleship-hymns.js","discipleship-catechism.js",
  "discipleship-confession.js","discipleship-presence.js"]){
 const source=fs.readFileSync(name,"utf8");
 new Function(source);
 vm.runInContext(source,ctx,{filename:name});
}
(async()=>{
 await new Promise(resolve=>setTimeout(resolve,20));
 const api=win.StewardDiscipleship;
 assert.ok(api.prayer&&api.hymn&&api.catechism&&api.confession&&api.presenceToday);
 const invokeAction=(name,props)=>{
   for(const cb of listeners.click||[])cb({target:{closest(selector){
     return selector==="[data-"+name+"]"?{dataset:props}:null;
   }}});
 };
 const family=api.prayer("family");
 const privateHtml=api.prayer("private");
 assert.match(family,/Safe for family/);
 assert.doesNotMatch(family,/Not for family/,"Privacy wall must hold");
 assert.match(privateHtml,/Not for family/);
 invokeAction("prayer",{prayer:"edit",id:"pr-private123",context:"private"});
 assert.match(api.prayer("private"),/value="Not for family"/);
 assert.doesNotMatch(api.prayer("family"),/Not for family/,"Private edit must not appear in the family form");
 invokeAction("prayer",{prayer:"cancel",context:"private"});
 for(const cb of listeners.change||[])cb({target:{closest(selector){return selector==="[data-prayer-filter]"?{dataset:{prayerFilter:"private"},value:"church"}:null;}}});
 assert.match(api.prayer("private"),/Showing 1 of 2 active requests/);
 assert.match(api.prayer("private"),/Not for family/);
 assert.doesNotMatch(api.prayer("private"),/Safe for family/);
 assert.match(api.prayer("family"),/Safe for family/,"Family filter remains independent");

 const runAction=(name,props)=>{
   for(const cb of listeners.click||[])cb({target:{closest(selector){
     return selector==="[data-"+name+"]"?{dataset:props}:null;
   }}});
 };
 runAction("prayer",{prayer:"log",id:"pr-family123",context:"private"});
 assert.ok(state.prayerLogs.private["2026-12-15"]["pr-family123"]);
 assert.ok(state.prayerLogs.family["2026-12-15"]["pr-family123"],
   "A private checkmark must not change the family log");
 runAction("prayer",{prayer:"log",id:"pr-family123",context:"family"});
 assert.equal(state.prayerLogs.family["2026-12-15"]?.["pr-family123"],undefined,
   "The family checkmark can be undone independently");
 assert.match(api.hymn(),/Amazing Grace/);
 assert.match(api.hymn(),/Learning/);
 assert.match(api.catechism(),/Ought every One|Who is the First and Chiefest Being|QUESTION 20/,
   "The correct historical source loaded");
 assert.match(api.catechism(),/114/);
 assert.match(api.confession(),/Of the Last Judgment/);
 assert.match(api.confession(),/CHAPTER 32 OF 32/);
 assert.match(api.confession(),/Continue at paragraph §2/);
 assert.match(api.confession(),/id="confession-paragraph-32-2"/);
 assert.match(api.presenceToday(),/UNHURRIED TIME/);
 assert.ok(!api.presenceToday().includes("score"),"No spiritual productivity score");
 assert.ok(panel.innerHTML.includes("Optional study sections"));
 const cat=JSON.parse(fs.readFileSync("assets/baptist-catechism-1695.json","utf8"));
 const conf=JSON.parse(fs.readFileSync("assets/lbcf-1689.json","utf8"));
 assert.equal(cat.items.length,114);assert.equal(conf.items.length,32);
 for(const file of ["discipleship.css","discipleship-prayer.js","discipleship-hymns.js",
   "discipleship-catechism.js","discipleship-confession.js","discipleship-presence.js"])
   assert.ok(html.includes(file)||fs.readFileSync("sw.js","utf8").includes(file));
 const sw=fs.readFileSync("sw.js","utf8");
  assert.match(sw,/const CACHE_NAME = "steward-shell-v[0-9]+";/,"Expected a versioned offline shell cache");
 console.log("PASS: private/family prayer isolation, independent logs, historical trackers, hymns, presence, and offline assets.");
})().catch(e=>{console.error(e);process.exitCode=1;});
