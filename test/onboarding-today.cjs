// First-time simplicity and migration regression for Steward.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("index.html","utf8");
const app=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
assert.ok(app);
const slice=(a,b)=>{
 const from=app.indexOf(a),to=app.indexOf(b,from+a.length);
 assert.ok(from>=0&&to>from,"Expected "+a);
 return app.slice(from,to);
};
const safeText=(v,n=180)=>String(v??"").slice(0,n);
const cleanSettings=vm.runInNewContext("(function(safeText){"+
 slice("  function cleanSettings(","  function cleanReadingPlan(")+
 "\nreturn cleanSettings;})",{}) (safeText);
const former=cleanSettings({name:"Existing user",growth:"Project management",workHours:6,
 personalRhythm:true,familyRhythm:true,presenceRhythm:true});
assert.equal(former.familyRole,"leader");
assert.equal(former.booksEnabled,true,"Legacy books must remain available");
assert.equal(former.responsibilitiesEnabled,true,"Legacy planner must remain active until changed");
assert.deepEqual(Array.from(former.learningInterests),["Project management"]);
const fresh=cleanSettings({name:"Reader",personalRhythm:true,familyRhythm:false,
 presenceRhythm:false,booksEnabled:false,responsibilitiesEnabled:false,
 familyRole:"none",householdSize:1,includeSpouse:false,
 learningInterests:["Project management","Fire protection design","Project management"]});
assert.equal(fresh.familyRole,"none");
assert.equal(fresh.booksEnabled,false);
assert.deepEqual(Array.from(fresh.learningInterests),
 ["Project management","Fire protection design"],"Multiple independent interests, no duplicates");
const state={
 profileReady:false,settings:former,
 worship:{options:{translation:"ESV",studyLead:6,workStart:"21:00",workEnd:"02:00"},
   plans:[{id:"mark",title:"Mark"}],read:{"mark-01": "saved"}},
 discipleship:{modules:{prayer:true,hymn:true,catechism:true,confession:true,presence:true},
   prayers:[{id:"pr-private123",title:"Private",visibility:"private"}]},
 later:[{id:"later1",title:"Follow up with someone"}],
 days:{}
};
const actions=[];
const context=vm.createContext({
 safeText,escapeHtml:s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;"),
 cleanSettings,cleanWorship:x=>x,cleanDiscipleship:x=>x,
 state,onboardStep:1,editingSetup:false,
 onboardDraft:{personal:true,books:false,family:false,planning:false,presence:false,
   translation:"BSB",name:"",householdSize:1,includeSpouse:false},
 el:id=>id==="setup-dialog"?{close(){actions.push("closed")}}:null,
 save(){actions.push("saved")},renderAll(){actions.push("rendered")},
 window:{dispatchEvent(x){actions.push(x.type)}},
 CustomEvent:class {constructor(type){this.type=type}},
 toast(x){actions.push(x);}
});
vm.runInContext(slice("  function renderOnboard() {","  function renderCheckin() {")+
 "\nthis.renderOnboard=renderOnboard;this.finishSetup=finishSetup;",context);
let step=context.renderOnboard();
assert.match(step,/Read Scripture and pray/);
assert.match(step,/Prepare and lead family worship/);
assert.match(step,/Plan personal responsibilities/);
assert.doesNotMatch(step,/certification are you pursuing|work limit would help/i,
 "No career-pressure prompts during first setup");
assert.match(step,/name="personal" checked/);
assert.doesNotMatch(step,/name="family" checked/,"Family leader must be opt-in");
context.onboardStep=2;context.onboardDraft.presence=true;
context.onboardDraft.householdSize=4;context.onboardDraft.includeSpouse=true;
step=context.renderOnboard();
assert.match(step,/How many people are in your household/);
assert.match(step,/Preferred Bible translation/);
context.onboardStep=3;
assert.match(context.renderOnboard(),/Open Steward/);
context.onboardDraft={...context.onboardDraft,name:"Reader",books:true,planning:false,
 family:false,personal:true,translation:"BSB"};
context.finishSetup();
assert.equal(state.profileReady,true);
assert.equal(state.settings.responsibilitiesEnabled,false);
assert.equal(state.settings.familyRole,"none");
assert.equal(state.settings.householdSize,4);
assert.equal(state.settings.includeSpouse,true);
assert.equal(state.settings.booksEnabled,true);
assert.equal(state.worship.options.privateEnabled,true);
assert.equal(state.worship.options.familyEnabled,false);
assert.equal(state.worship.options.translation,"BSB");
assert.equal(state.discipleship.modules.hymn,false);
assert.equal(state.discipleship.modules.catechism,false);
assert.equal(state.worship.plans[0].title,"Mark","Keep old Bible plan");
assert.equal(state.worship.read["mark-01"],"saved","Keep previous reading completion");
assert.equal(state.discipleship.prayers[0].title,"Private","Keep private prayer data");
assert.equal(state.later[0].title,"Follow up with someone","Keep Later items");
assert.ok(actions.includes("saved")&&actions.includes("steward:data-updated"));
const sourcePlan=slice("  function startPlan(","  function routinesForToday(");
assert.doesNotMatch(sourcePlan,/takeFromLater\(|findPriorUnfinished\(/,
 "Later and unfinished work must not be promoted automatically");
assert.doesNotMatch(sourcePlan,/learningInterests|\.growth/,
 "Learning interests must not become automatic daily tasks");
const sourcePriorities=slice("  function renderPriorities(","  function nextStep(");
const tmp=vm.createContext({
 isSunday:()=>false,state:{settings:{responsibilitiesEnabled:true}},
 escapeHtml:s=>String(s),ENERGY:{steady:{label:"Steady"}},
 window:{},console
});
vm.runInContext(sourcePriorities+"\nthis.displayPriorities=renderPriorities;",tmp);
const list=[
 {id:"task-1",title:"Prepare report",category:"work",done:false},
 {id:"task-2",title:"Visit friend",category:"family",done:false},
 {id:"task-3",title:"Finished item",category:"other",done:true}
];
const rendered=tmp.displayPriorities({energy:"steady",focusId:"task-2",items:list});
assert.match(rendered,/Visit friend/);
assert.match(rendered,/focus-item/,"Every unfinished task remains selectable");
assert.match(rendered,/Choose next/);
assert.match(rendered,/completed<\/summary>/,"Completed tasks collapse by default");
assert.doesNotMatch(rendered,/disabled/,"Tasks are never gated behind completion order");
assert.equal(tmp.displayPriorities({energy:"steady",focusId:"",items:[]}).includes("Nothing else planned"),true);
const work=slice("  function startPlan(","  function routinesForToday(");
assert.match(work,/state.settings.responsibilitiesEnabled/);
assert.match(app,/!d&&\(sunday\|\|!state.settings.responsibilitiesEnabled\)/,
 "Bible-only user bypasses energy wizard");
const simple=fs.readFileSync("steward-simple.css","utf8");
assert.match(simple,/steward-setup/);
assert.match(simple,/presence-compact/);
const sw=fs.readFileSync("sw.js","utf8");
assert.match(sw,/steward-simple.css/);

const shortcutSource=slice("  function renderTodayWorshipShortcuts() {","  function renderTodayBookQueue() {");
const shortcutContext=vm.createContext({
  state:{profileReady:true,worship:{options:{privateEnabled:true,familyEnabled:false}}},
  isSunday:()=>false
});
vm.runInContext(shortcutSource+"\nthis.renderShortcut=renderTodayWorshipShortcuts;",shortcutContext);
assert.match(shortcutContext.renderShortcut(),/data-today-worship="private"/);
assert.doesNotMatch(shortcutContext.renderShortcut(),/data-today-worship="family"/);
shortcutContext.state.worship.options.familyEnabled=true;
assert.match(shortcutContext.renderShortcut(),/data-today-worship="family"/);
shortcutContext.state.worship.options.privateEnabled=false;
assert.doesNotMatch(shortcutContext.renderShortcut(),/data-today-worship="private"/);
shortcutContext.isSunday=()=>true;
assert.equal(shortcutContext.renderShortcut(),"","Sunday shows only corporate worship");
shortcutContext.isSunday=()=>false;
shortcutContext.state.worship.options.familyEnabled=false;
assert.equal(shortcutContext.renderShortcut(),"","Disabled worship modules produce no card");
const todaySource=slice("  function renderToday() {","  function renderLater() {");
assert.equal((todaySource.match(/renderTodayWorshipShortcuts\(\)/g)||[]).length,2,
  "Shortcuts appear whether optional responsibilities have started or not");
assert.match(app,/window\.StewardWorship\?\.openPrivate\?\.\(\)/);
assert.match(app,/window\.StewardWorship\?\.openFamily\?\.\(\)/);

console.log("PASS: new user opt-in, older-account preservation, optional multiple interests, ungated Today and no automatic Later promotion.");
