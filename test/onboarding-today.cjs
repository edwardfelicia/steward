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
 state,onboardStep:1,editingSetup:false,showFirstSteps:false,
 onboardDraft:{personal:true,books:false,family:false,planning:false,presence:false,
   translation:"BSB",name:"",householdSize:1,includeSpouse:false},
 el:id=>id==="setup-dialog"?{close(){actions.push("closed")}}:null,
 save(){actions.push("saved")},renderAll(){actions.push("rendered")},
 window:{dispatchEvent(x){actions.push(x.type)}},
 CustomEvent:class {constructor(type){this.type=type}},
 toast(x){actions.push(x);}
});
vm.runInContext(slice("  function lifeSeasonPresets() {","  function renderCheckin() {")+
 "\nthis.renderOnboard=renderOnboard;this.finishSetup=finishSetup;",context);
let step=context.renderOnboard();
assert.match(step,/Read Scripture and pray/);
assert.match(step,/Prepare and lead family worship/);
assert.match(step,/Plan personal responsibilities/);
assert.match(step,/The Bible Reader is always available/);
assert.match(step,/Try the Bible now/);
assert.match(step,/data-open-bible="true"/);
assert.match(step,/What is private worship[?]/);
assert.match(step,/What is family worship[?]/);
assert.equal((step.match(/<details class="term-help">/g)||[]).length,5);
assert.doesNotMatch(step,/<label class="setup-choice">[^<]*<details/,"Help must not be nested in a checkbox label");
assert.doesNotMatch(step,/certification are you pursuing|work limit would help/i,
 "No career-pressure prompts during first setup");
assert.match(step,/Not sure where to start/);
assert.match(step,/Raising children/);
assert.match(step,/Single or living independently/);
assert.match(step,/New to Christianity/);
assert.match(step,/Exploring Christianity/);
assert.match(step,/New to Reformed Baptist beliefs/);
assert.match(step,/Explore the Christian faith first/);
assert.match(step,/Just looking for a Bible reader/);
assert.match(step,/not saved to your account/);
const choices=Object.fromEntries(["personal","books","family","presence","planning"].map(key=>[key,{checked:key==="family"}]));
const season={value:"parent"},hint={textContent:""},applyButton={disabled:true};
const form={querySelector(sel){return {"[data-life-season]":season,"[data-life-season-hint]":hint,"[data-apply-life-season]":applyButton}[sel]},elements:{namedItem:key=>choices[key]}};
const beforeSuggestions=JSON.stringify(state);
context.updateLifeSeasonSuggestion(form);
assert.equal(applyButton.disabled,false);
assert.equal(choices.family.checked,true,"Preview alone cannot change choices");
assert.match(hint.textContent,/tick Family Worship/);
context.applyLifeSeasonSuggestion(form);
assert.equal(choices.personal.checked,true);
assert.equal(choices.presence.checked,true);
assert.equal(choices.family.checked,false,"Family leadership requires a separate deliberate opt-in");
season.value="explore";
context.applyLifeSeasonSuggestion(form);
assert.equal(context.onboardDraft.startGuide,"explore");
assert.ok(Object.values(choices).every(x=>!x.checked),"Exploring faith requires no worship routine");
season.value="beginner";
context.applyLifeSeasonSuggestion(form);
assert.equal(context.onboardDraft.startGuide,"foundations");
assert.equal(choices.personal.checked,true);
assert.equal(choices.family.checked,false);
season.value="reformed";
context.applyLifeSeasonSuggestion(form);
assert.equal(context.onboardDraft.startGuide,"reformed");
assert.equal(choices.books.checked,false);
season.value="bible";
context.applyLifeSeasonSuggestion(form);
assert.equal(context.onboardDraft.startGuide,"");
assert.ok(Object.values(choices).every(x=>!x.checked),"Bible-only preset disables optional modules");
season.value="study";
context.applyLifeSeasonSuggestion(form);
assert.equal(choices.books.checked,true);
assert.equal(choices.personal.checked,true);
assert.match(hint.textContent,/1689 Confession/);
assert.equal(JSON.stringify(state),beforeSuggestions,"Suggestions must not mutate stored account data");
season.value="";
context.updateLifeSeasonSuggestion(form);
assert.equal(applyButton.disabled,true);

assert.match(step,/name="personal" checked/);
assert.doesNotMatch(step,/name="family" checked/,"Family leader must be opt-in");
context.onboardStep=2;context.onboardDraft.presence=true;
context.onboardDraft.householdSize=4;context.onboardDraft.includeSpouse=true;
step=context.renderOnboard();
assert.match(step,/How many people are in your household/);
assert.match(step,/Preferred Bible translation/);
assert.match(step,/name="confessionStudy"/);
assert.doesNotMatch(step,/name="confessionStudy" checked/);
assert.match(step,/NASB2020/);
assert.match(step,/Christian Standard Bible/);
assert.match(step,/Berean Standard Bible/);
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
assert.equal(context.showFirstSteps,true,"New setup presents a voluntary first-session guide");

// Opening setup again must preserve advanced preferences not touched in the review.
context.showFirstSteps=false;
context.editingSetup=true;
state.settings.familyRole="participant";
state.settings.familyRhythm=true;
state.worship.options.familyEnabled=true;
state.worship.options.privateEnabled=false;
state.worship.options.workProtection=true;
state.worship.options.translation="CSB";
state.discipleship.modules.prayer=false;
state.discipleship.modules.hymn=true;
state.discipleship.modules.catechism=false;
state.discipleship.modules.confession=true;
context.onboardDraft={...context.onboardDraft,personal:true,family:false,planning:false,translation:"CSB"};
context.finishSetup();
assert.equal(context.showFirstSteps,false,"Existing users are not forced through a new guide");
assert.equal(state.settings.familyRole,"participant");
assert.equal(state.settings.familyRhythm,true);
assert.equal(state.worship.options.privateEnabled,false);
assert.equal(state.worship.options.familyEnabled,true);
assert.equal(state.worship.options.workProtection,true);
assert.equal(state.worship.options.translation,"CSB");
assert.equal(state.discipleship.modules.prayer,false);
assert.equal(state.discipleship.modules.hymn,true);
assert.equal(state.discipleship.modules.catechism,false);
assert.equal(state.discipleship.modules.confession,true);
assert.equal(state.worship.read["mark-01"],"saved");
assert.equal(state.discipleship.prayers[0].title,"Private");
context.editingSetup=true;
context.onboardDraft.confessionStudy=false;
context.finishSetup();
assert.equal(state.discipleship.modules.confession,false,"Explicit review choice can disable optional confession study");
context.editingSetup=true;
context.onboardDraft.confessionStudy=true;
context.finishSetup();
assert.equal(state.discipleship.modules.confession,true,"Explicit review choice can enable optional confession study");
assert.equal(state.worship.read["mark-01"],"saved","Optional study choice preserves reading progress");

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

const worshipSource=fs.readFileSync("worship.js","utf8");
assert.equal((html.match(/id="worship-today-summary"/g)||[]).length,1);
assert.doesNotMatch(app,/renderTodayWorshipShortcuts/,"Today must not repeat the worship summary");
assert.match(worshipSource,/summary\.hidden = !\(w\.options\.privateEnabled\|\|w\.options\.familyEnabled\)/);
assert.match(worshipSource,/if \(isLordsDay\(\) \|\| !current\(\)\.profileReady\)/);
assert.match(app,/window\.StewardWorship\?\.openPrivate\?\.\(\)/);
assert.match(app,/window\.StewardWorship\?\.openFamily\?\.\(\)/);


const guideContext=vm.createContext({
 onboardDraft:{},
 state:{settings:{booksEnabled:false},worship:{options:{privateEnabled:false,familyEnabled:false}}}
});
vm.runInContext(slice("  function renderFirstSteps() {","  function renderToday() {")+
 "\nthis.guide=renderFirstSteps;",guideContext);
assert.match(guideContext.guide(),/data-value="bible"/);
assert.match(guideContext.guide(),/Show my Today dashboard/);
guideContext.state.worship.options.privateEnabled=true;
assert.match(guideContext.guide(),/data-value="private"/);
guideContext.state.worship.options.privateEnabled=false;
guideContext.state.worship.options.familyEnabled=true;
assert.match(guideContext.guide(),/data-value="family"/);
guideContext.state.worship.options.familyEnabled=false;
guideContext.state.settings.booksEnabled=true;
assert.match(guideContext.guide(),/data-value="books"/);
guideContext.onboardDraft.startGuide="reformed";
assert.match(guideContext.guide(),/data-value="guide-reformed"/);
const todaySource=slice("  function renderToday() {","  function renderLater() {");
assert.match(todaySource,/if\(showFirstSteps&&!sunday\)/,"No introductory weekday guide on Sunday");
assert.match(html,/id="screen-help"/);
assert.match(html,/data-tab="help"/);
assert.match(html,/Read the Bible independently/);
assert.match(html,/Confession of faith/);
assert.match(html,/Independent Bible chapter position stays on each device/);
assert.match(app,/cleanWorship\(\{options:\{translation:'BSB'\}\}\)/,"New users have an available Bible before setup");
assert.match(simple,/\.term-help>summary\{[^}]*min-height:44px/);
assert.match(simple,/\.term-help>summary:focus-visible/);
const familySource=fs.readFileSync("family-flow.js","utf8");
assert.match(familySource,/What is a catechism[?]/);
assert.match(familySource,/What is a hymn[?]/);

console.log("PASS: new user opt-in, older-account preservation, optional multiple interests, ungated Today and no automatic Later promotion.");
