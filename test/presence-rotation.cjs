// Family presence rotates people rather than merely randomizing ideas.
"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const html=fs.readFileSync("index.html","utf8");
const a=html.indexOf("  function cleanDiscipleship("),b=html.indexOf("  function cleanBooks(",a);
assert.ok(a>=0&&b>a);
const clean=vm.runInNewContext("(function(safeText){"+html.slice(a,b)+
 "\nreturn cleanDiscipleship;})",{})((value,max=180)=>String(value??"").slice(0,max));
let today="2026-12-16",state={profileReady:true,
 settings:{presenceRhythm:true,householdSize:4,includeSpouse:true},
 discipleship:clean({})};
const listeners={},events={};
const panel={innerHTML:""},doc={
 getElementById(id){return id==="discipleship-settings-panel"?panel:null;},
 addEventListener(name,fn){(listeners[name]||=[]).push(fn)}
};
const notices=[],bridge={
 snapshot(){return JSON.parse(JSON.stringify(state));},
 dayKey(){return today;},
 updateDiscipleship(fn){
   const next=JSON.parse(JSON.stringify(state.discipleship));
   fn(next);state.discipleship=clean(next);return true;
 },
 refreshToday(){},markPresenceRoutine(value){notices.push("routine "+value)},
 addLater(){return true;},notice(text){notices.push(text)}
};
const win={StewardBridge:bridge,StewardDiscipleship:{},
 addEventListener(name,fn){(events[name]||=[]).push(fn)}};
class FakeFormData{
 constructor(node){this.values=node.values||{}}
 get(k){return this.values[k]??null;}
 has(k){return Object.hasOwn(this.values,k);}
}
const sandbox=vm.createContext({document:doc,window:win,FormData:FakeFormData,
 Date,Math,Set,Map,Promise,console});
const source=fs.readFileSync("discipleship-presence.js","utf8");
new Function(source);
vm.runInContext(source,sandbox,{filename:"discipleship-presence.js"});
const api=win.StewardDiscipleship;
assert.equal(api.allPresenceSuggestions().length,42);
assert.deepEqual(Array.from(api.familySequence(state.settings),x=>x.id),
 ["child-1","spouse","child-2","spouse","family"]);
const click=action=>{
 for(const fn of listeners.click||[])fn({target:{
   closest(selector){return selector==="[data-presence]"?{dataset:{presence:action}}:null;}
 }});
};
let htmlDay=api.presenceToday();
assert.match(htmlDay,/Child 1/);
assert.ok(!state.discipleship.presence.done[today],"Viewing is not completion");
click("another");
assert.match(api.presenceToday(),/Child 1/,"Another suggestion keeps the same person");
assert.ok(!state.discipleship.presence.done[today]);
const saveCustom={
 id:"presence-custom-form",values:{text:"Draw together for twenty minutes",target:"child"}
};
for(const fn of listeners.submit||[])fn({target:saveCustom,preventDefault(){}});
assert.equal(state.discipleship.presence.custom.length,1);
assert.match(api.presenceToday(),/Draw together/);
click("done");
assert.ok(state.discipleship.presence.done[today]);
assert.match(api.presenceToday(),/noted today/);
click("done");
assert.equal(state.discipleship.presence.done[today],undefined,"Completion must be reversible");
click("done");
today="2026-12-17";
htmlDay=api.presenceToday();
assert.match(htmlDay,/Spouse/,"After time with a child, a spouse comes next");
click("done");
today="2026-12-18";
assert.match(api.presenceToday(),/Child 2/,"The second child gets a turn");
click("done");
today="2026-12-19";
assert.match(api.presenceToday(),/Spouse/,"Spouse follows the next child as well");
assert.ok(!state.discipleship.presence.done[today],"Rotation never auto-completes");
const absent={...state.settings,householdSize:1,includeSpouse:false};
assert.deepEqual(Array.from(api.familySequence(absent),x=>x.id),["family"]);
state.settings.presenceRhythm=false;
assert.equal(api.presenceToday(),"","Feature must disappear when disabled");
state.settings.presenceRhythm=true;today="2026-12-20";
assert.equal(api.presenceToday(),"","Sunday must remain corporate worship only");
const preserved=clean(state.discipleship);
assert.equal(preserved.custom?.length,undefined,"No custom outside presence");
assert.equal(preserved.presence.custom.length,1);
assert.ok(preserved.presence.targets["2026-12-16"],"Per-day person must survive sync");
console.log("PASS: 42 ideas, explicit practice/Undo, custom ideas, child-spouse rotation, household size and Sunday.");
