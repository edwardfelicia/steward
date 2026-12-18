// Worship flow regression: persistent selections, unique-day practice, public privacy.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("  function cleanDiscipleship(");
const end=html.indexOf("function cleanBooks(input)",start);
assert.ok(start>0&&end>start);
const clean=vm.runInNewContext("(function(safeText){"+html.slice(start,end)+
  "\nreturn cleanDiscipleship;})",{})((v,n=180)=>String(v??"").slice(0,n));
let day="2026-12-15",calls=[];
let state={discipleship:clean({}),worship:{familyPrep:{},options:{},read:{},prepared:{},taught:{}}};
const listeners={},events={},actions={};
const focused=[];
const root={innerHTML:"",addEventListener(t,fn){(listeners[t]||=[]).push(fn)},querySelectorAll(){return[]},
 querySelector(sel){return sel.startsWith(".family-flow")?{
   setAttribute(){},focus(){focused.push(sel)}
 }:null}};
const shareView={innerHTML:"",hidden:true};
const classes=new Set();
const dialog={innerHTML:"",open:false,addEventListener(){},showModal(){this.open=true},
 close(){this.open=false},setAttribute(){},querySelector(){return {value:"",hidden:true}}};
const document={
 body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},
 getElementById(id){return {"worship-content":root,"public-family-view":shareView,
   "public-family-share-dialog":dialog}[id]||null;},
 querySelector(){return {click(){actions.goToday=true}};}
};
const bridge={
 dayKey(){return day},snapshot(){return structuredClone(state)},
 updateDiscipleship(fn){const raw=structuredClone(state.discipleship);fn(raw);
   state.discipleship=clean(raw);return true;},
 updateWorship(fn){const raw=structuredClone(state.worship);fn(raw);state.worship=raw;return true;},
 notice(x){calls.push(x);}
};
const shared=[];
const win={StewardBridge:bridge,StewardDiscipleship:{},StewardWorship:{refresh(){},completeFamilyPassage(){return true}},
 StewardPublicWorship:{preview:data=>shared.push(data)},
 location:{hash:"",origin:"https://edwardfelicia.github.io",pathname:"/steward/"},
 addEventListener(type,fn){events[type]=fn;}
};
class FormDataFake{
 constructor(e){this.map=e.values||{}}
 get(key){return this.map[key]??null}
}
const ctx=vm.createContext({document,window:win,console,Date,Math,
 FormData:FormDataFake,Promise,setTimeout,clearTimeout,fetch:async path=>({
 ok:true,json:async()=>JSON.parse(fs.readFileSync(path.replace(/^\.\//,""),"utf8"))
 }),TextEncoder,TextDecoder,btoa,atob,Uint8Array,navigator:{clipboard:{async writeText(){}}}});
for(const file of ["hymn-library.js","discipleship-hymns.js","discipleship-catechism.js","family-flow.js"]){
 const code=fs.readFileSync(file,"utf8");new Function(code);vm.runInContext(code,ctx,{filename:file});
}
async function run(){
 for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));
 const api=win.StewardDiscipleship;
 assert.ok(api.hymnLibrary&&api.chooseHymn&&api.toggleHymnPractice);
 assert.match(api.hymn(),/hymn-words/,"Built-in hymn practice shows complete lyrics");
 assert.ok(api.catechismItem(1)?.answer);
 const firstHymn=api.hymnLibrary()[0].id;
 api.chooseHymn(firstHymn);
 api.toggleHymnPractice(firstHymn);
 assert.equal(state.discipleship.hymns.practice[firstHymn].total,1);
 api.toggleHymnPractice(firstHymn);
 assert.equal(state.discipleship.hymns.practice[firstHymn].total,0,"Same-day Undo");
 api.toggleHymnPractice(firstHymn);
 day="2026-12-16";api.toggleHymnPractice(firstHymn);
 assert.equal(state.discipleship.hymns.practice[firstHymn].total,2,"Two distinct days");
 api.chooseHymn(api.hymnLibrary()[1].id);
 api.chooseHymn(firstHymn);
 assert.equal(state.discipleship.hymns.currentId,firstHymn,"Last selection persisted");
 api.toggleQuestionPractice(1);
 assert.equal(state.discipleship.catechism.practice[1].total,1);
 api.toggleQuestionPractice(1);
 assert.equal(state.discipleship.catechism.practice[1].total,0,"Undo catechism practice");
 api.toggleQuestionPractice(1);
 day="2026-12-17";api.toggleQuestionPractice(1);
 assert.equal(state.discipleship.catechism.practice[1].total,2);
 const p={id:"mark-01-01-08",ref:"Mark 1:1–8",search:"Mark 1:1-8"};
 const family=win.StewardFamilyFlow;
 assert.match(family.render({passage:p,passages:[p]}),/Begin family worship/);
 const click=a=>{for(const fn of listeners.click||[])fn({target:{
   closest(sel){return sel==="[data-family-flow]"?{dataset:{familyFlow:a}}:null;}
 }});};
 click("prepare");
 assert.match(family.render({passage:p,passages:[p]}),/Prepare family worship/);
 assert.match(family.render({passage:p,passages:[p]}),/Preview hymn lyrics/);
 assert.match(family.render({passage:p,passages:[p]}),/hymn-words/);
 const hymnId=api.hymnLibrary()[1].id;
 const preparation={passageId:p.id,hymnId,catechism:"3",questions:"What does Mark say?\nWho is Jesus?",
   explanation:"PRIVATE LEADER EXHORTATION",prayerCue:"PRIVATE PRAYER NAME"};
 for(const fn of listeners.submit||[])fn({
   target:{id:"family-flow-prep",values:preparation},
   submitter:{value:"back"},preventDefault(){}
 });
 assert.equal(state.worship.familyPrep[p.id].explanation,"PRIVATE LEADER EXHORTATION");
 assert.equal(state.discipleship.hymns.currentId,hymnId);
 assert.equal(state.discipleship.catechism.current,3);
 assert.match(family.render({passage:p,passages:[p]}),/Begin family worship/);
 click("start");
 const openingStage=family.render({passage:p,passages:[p]});
 assert.match(openingStage,/hymn-words/,
   "Hymn words should be visible in presentation mode");
 assert.match(openingStage,/<ol class="family-flow-steps" aria-label="Family worship steps">/);
 assert.match(openingStage,/aria-current="step">Hymn/);
 assert.match(openingStage,/aria-label="Step 1 of 5: Hymn"/);
 click("next");
 const scriptureStage=family.render({passage:p,passages:[p]});
 assert.match(scriptureStage,/aria-current="step">Scripture/);
 assert.match(scriptureStage,/aria-label="Step 2 of 5: Scripture"/);
 click("previous");
 assert.match(family.render({passage:p,passages:[p]}),/aria-current="step">Hymn/);
 assert.ok(focused.includes(".family-flow-stage"),
   "Keyboard focus returns to the new stage after navigation");
 click("back");
 click("share");
 assert.equal(shared.length,1);
 const payload=shared[0],plain=JSON.stringify(payload);
 assert.match(plain,/Who is Jesus/);
 assert.match(plain,/Mark 1/);
 assert.doesNotMatch(plain,/PRIVATE LEADER EXHORTATION|PRIVATE PRAYER NAME/);
 const publicJs=fs.readFileSync("public-family.js","utf8");
 new Function(publicJs);vm.runInContext(publicJs,ctx,{filename:"public-family.js"});
 const publicAPI=win.StewardPublicWorship;
 const encoded=publicAPI.encoded(payload),decoded=publicAPI.decoded("#fw="+encoded);
 assert.equal(decoded.word,p.ref);
 assert.equal(decoded.questions.length,2);
 win.location.hash="#fw="+encoded;events.hashchange();
 assert.ok(classes.has("public-family-open"),"Public view renders without authentication");
 assert.equal(shareView.hidden,false);
 assert.match(shareView.innerHTML,/No sign-in needed/);
 assert.match(shareView.innerHTML,/Get Steward/);
 assert.doesNotMatch(shareView.innerHTML,/PRIVATE LEADER EXHORTATION|PRIVATE PRAYER NAME/);
 const dangerous={...payload,questions:['<script>alert(1)</script>']};
 win.location.hash="#fw="+publicAPI.encoded(dangerous);events.hashchange();
 assert.doesNotMatch(shareView.innerHTML,/<script>/,"Public HTML must escape markup");
 assert.match(shareView.innerHTML,/&lt;script&gt;/);
 const norm=clean(state.discipleship);
 assert.equal(norm.hymns.practice[firstHymn].total,2);
 assert.equal(norm.catechism.practice[1].total,2);
 // Disabling optional modules must not make prayer or Scripture disappear or erase records.
 state.discipleship.modules.hymn=false;state.discipleship.modules.catechism=false;
 family.reset();const quiet=family.render({passage:p,passages:[p]});
 assert.match(quiet,/Scripture → Discuss → Prayer/);assert.doesNotMatch(quiet,/Baptist Catechism Q/);
 family.render({passage:p,passages:[p]});

 console.log("PASS: last selection, next/multiple practice days, Undo, public preview without login, safe share whitelist.");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
