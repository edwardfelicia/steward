/* Optional, household-aware family presence. No streaks or automatic obligations. */
(function(){
"use strict";
const bridge=window.StewardBridge;
if(!bridge?.updateDiscipleship)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const starters=Object.freeze([{"id":"presence-01","target":"spouse","text":"Ask your spouse one question about their day, then listen without your phone."},{"id":"presence-02","target":"spouse","text":"Share a few unhurried minutes together. Ask how you can make tomorrow easier."},{"id":"presence-03","target":"spouse","text":"Thank your spouse for one specific thing they did this week."},{"id":"presence-04","target":"child","text":"Let your child choose an activity and give them your full attention."},{"id":"presence-05","target":"child","text":"Ask what your child is curious about and explore it together."},{"id":"presence-06","target":"child","text":"Read a short story together and ask what they enjoyed most."},{"id":"presence-07","target":"child","text":"Join your younger child on the floor and follow their play."},{"id":"presence-08","target":"child","text":"Sing a familiar song together without rushing."},{"id":"presence-09","target":"child","text":"Take a gentle walk together and notice three things nearby."},{"id":"presence-10","target":"family","text":"Share a meal with phones put away and invite everyone to speak."},{"id":"presence-11","target":"family","text":"Take a short walk or enjoy a simple game together."},{"id":"presence-12","target":"family","text":"Ask everyone what they're thankful for and listen."},{"id":"presence-13","target":"spouse","text":"Ask which part of the week has been most demanding, and listen without fixing it."},{"id":"presence-14","target":"spouse","text":"Make time for tea or a quiet snack without a screen."},{"id":"presence-15","target":"spouse","text":"Ask what kind of rest would be most helpful this weekend."},{"id":"presence-16","target":"spouse","text":"Take over one small household responsibility without being asked."},{"id":"presence-17","target":"spouse","text":"Remember a happy moment together and ask what made it special."},{"id":"presence-18","target":"spouse","text":"Pray briefly together for something your spouse has shared."},{"id":"presence-19","target":"spouse","text":"Ask what your spouse is looking forward to, and encourage them."},{"id":"presence-20","target":"spouse","text":"Choose an evening without multitasking and simply talk together."},{"id":"presence-21","target":"spouse","text":"Offer a kind, specific word of encouragement at an ordinary moment."},{"id":"presence-22","target":"spouse","text":"Take a short walk together, letting the conversation unfold naturally."},{"id":"presence-23","target":"child","text":"Draw or craft together; let your child decide what to make."},{"id":"presence-24","target":"child","text":"Ask your child to teach you something they recently learned."},{"id":"presence-25","target":"child","text":"Build something small with blocks, paper or household items."},{"id":"presence-26","target":"child","text":"Help prepare a simple snack and enjoy the result together."},{"id":"presence-27","target":"child","text":"Ask about your child's favorite part of the day and why."},{"id":"presence-28","target":"child","text":"Play a game your child chooses, without checking the clock."},{"id":"presence-29","target":"child","text":"Look at family photos and invite your child to tell stories."},{"id":"presence-30","target":"child","text":"Enjoy time outside and collect interesting leaves or shapes."},{"id":"presence-31","target":"child","text":"Ask what is difficult lately and listen with patience."},{"id":"presence-32","target":"child","text":"Let your child help you with a small task at their own pace."},{"id":"presence-33","target":"child","text":"Sit beside your child as they read or draw; be available."},{"id":"presence-34","target":"child","text":"Make a tiny paper project together, even if it turns out messy."},{"id":"presence-35","target":"family","text":"Cook or prepare part of a meal as a household."},{"id":"presence-36","target":"family","text":"Read a Psalm together and share one thing you noticed."},{"id":"presence-37","target":"family","text":"Play music and tidy a shared room as a team."},{"id":"presence-38","target":"family","text":"Invite each person to choose a short game or activity."},{"id":"presence-39","target":"family","text":"Plan a simple outing together without overfilling the day."},{"id":"presence-40","target":"family","text":"Invite everyone to share something funny from the week."},{"id":"presence-41","target":"family","text":"Make a simple dessert, and eat it without screens."},{"id":"presence-42","target":"family","text":"Walk outside and take turns noticing something beautiful."}]);
const snap=()=>bridge.snapshot(),day=()=>bridge.dayKey();
const note=s=>bridge.notice?.(s);
function familySequence(settings){
 const size=Math.max(1,Math.min(15,Number(settings.householdSize)||1));
 const spouse=settings.includeSpouse&&size>1;
 const childCount=Math.max(0,size-1-(spouse?1:0));
 const children=Array.from({length:childCount},(_,i)=>({
   id:"child-"+(i+1),kind:"child",
   label:childCount===1?"Your child":"Child "+(i+1)}));
 const seq=[];
 if(spouse&&children.length){
   for(const child of children){seq.push(child,{id:"spouse",kind:"spouse",label:"Spouse"});}
 }else if(spouse)seq.push({id:"spouse",kind:"spouse",label:"Spouse"});
 else seq.push(...children);
 seq.push({id:"family",kind:"family",label:size>1?"Whole family":"Someone you care for"});
 return seq;
}
function allSuggestions(p){
 return starters.concat((p.custom||[]).map(x=>({...x,target:x.target||"family"})));
}
function getSuggestion(p,id){return allSuggestions(p).find(x=>x.id===id)||null;}
function targetOf(suggestion){
 if(!suggestion)return "family";
 return ["spouse","child","family"].includes(suggestion.target)?suggestion.target:"family";
}
const digest=value=>[...value].reduce((n,ch)=>((n*31+ch.charCodeAt(0))>>>0),0);
function pick(p,target,date,afterId=""){
 const candidates=allSuggestions(p).filter(x=>targetOf(x)===target.kind);
 if(!candidates.length)return allSuggestions(p)[0]||null;
 const index=candidates.findIndex(x=>x.id===afterId);
 return candidates[index>=0?(index+1)%candidates.length:
   digest(date+target.id)%candidates.length];
}
function assigned(s){
 const p=s.discipleship.presence,sequence=familySequence(s.settings);
 const choice=getSuggestion(p,p.chosen[day()]);
 const saved=p.targets[day()];
 const target=saved&&sequence.find((x,i)=>x.id===saved.id&&i===saved.slot);
 if(choice&&target)return {suggestion:choice,target,slot:saved.slot,sequence};
 const doneDays=Object.keys(p.done||{}).filter(x=>x<day()).sort();
 const lastDay=doneDays.at(-1);
 let slot=0;
 if(lastDay){
   const previous=p.targets[lastDay];
   if(previous&&Number.isInteger(previous.slot))
     slot=(previous.slot+1)%sequence.length;
   else{
     const original=getSuggestion(p,p.done[lastDay]);
     const i=sequence.findIndex(x=>x.kind===targetOf(original));
     slot=(Math.max(-1,i)+1)%sequence.length;
   }
 }
 const next=sequence[slot];
 return {suggestion:pick(p,next,day()),target:next,slot,sequence};
}
function presenceToday(){
 const s=snap(),p=s.discipleship.presence;
 if(!s.profileReady||!s.settings.presenceRhythm||!s.discipleship.modules.presence||
    new Date(day()+"T12:00:00").getDay()===0)return "";
 const assignment=assigned(s),{suggestion,target}=assignment,done=Boolean(p.done[day()]);
 const allowedTargets=[...new Set(assignment.sequence.map(x=>x.kind))];
 if(!suggestion)return "";
 const other=done?'':'<button class="btn secondary" type="button" data-presence="another">Another idea</button>'+
   '<button class="btn text" type="button" data-presence="person">Another person</button>'+
   '<button class="btn text" type="button" data-presence="later">Save for Later</button>';
 return '<section class="ds-presence presence-compact '+(done?'presence-done':'')+'" aria-label="Unhurried family time">'+
   '<div class="presence-heading"><span class="worship-eyebrow">OPTIONAL · UNHURRIED TIME</span>'+
   '<strong>'+esc(target.label)+'</strong></div>'+
   (done?'<p>✓ Time together noted today.</p>':
     '<p>'+esc(suggestion.text)+'</p>')+
   '<div class="ds-actions">'+other+
     '<button class="btn '+(done?'text':'primary')+'" type="button" data-presence="done">'+
       (done?'Undo today ↶':'Spent time together ✓')+'</button></div>'+
   (!done?'<details class="presence-custom-details"><summary>+ Add my own idea</summary>'+
     '<form id="presence-custom-form" class="presence-custom-form">'+
     '<label>Your idea<input name="text" maxlength="240" required placeholder="Something you want to do together"></label>'+
     '<label>For whom?<select name="target">'+
       [['spouse','Spouse'],['child','Child'],['family','Whole family']].filter(x=>allowedTargets.includes(x[0])).map(([k,label])=>
         '<option value="'+k+'" '+(target.kind===k?'selected':'')+'>'+label+'</option>').join('')+
       '</select></label><button type="submit" class="btn secondary">Save and use this idea</button></form></details>':'')+
   '</section>';
}
function setChoice(id,target,slot){
 bridge.updateDiscipleship(d=>{
   d.presence.chosen[day()]=id;
   d.presence.targets ||= {};
   d.presence.targets[day()]={id:target.id,slot};
 });
}
document.addEventListener("click",event=>{
 const button=event.target.closest("[data-presence]");if(!button)return;
 const action=button.dataset.presence,s=snap(),p=s.discipleship.presence;
 const current=assigned(s),suggestion=current.suggestion;
 if(!suggestion)return;
 if(action==="another"&&!p.done[day()]){
   const next=pick(p,current.target,day(),suggestion.id);
   if(next)setChoice(next.id,current.target,current.slot);
   return;
 }
 if(action==="person"&&!p.done[day()]){
   const slot=(current.slot+1)%current.sequence.length,target=current.sequence[slot];
   const next=pick(p,target,day());
   if(next)setChoice(next.id,target,slot);
   return;
 }
 if(action==="later"){
   const ok=bridge.addLater?.({title:"Unhurried time: "+suggestion.text,category:"family"});
   note(ok?"Saved for Later.":"Could not save this idea.");
   return;
 }
 if(action==="done"){
   const wasDone=Boolean(p.done[day()]);
   bridge.updateDiscipleship(d=>{
     if(wasDone)delete d.presence.done[day()];
     else{
       d.presence.done[day()]=suggestion.id;
       d.presence.chosen[day()]=suggestion.id;
       d.presence.targets[day()]={id:current.target.id,slot:current.slot};
     }
   });
   bridge.markPresenceRoutine?.(!wasDone);return;
 }
});
document.addEventListener("submit",event=>{
 if(event.target.id==="presence-custom-form"){
   event.preventDefault();
   const fd=new FormData(event.target),text=String(fd.get("text")||"").trim().slice(0,240);
   const category=String(fd.get("target")||"family");
   if(!text||!["spouse","child","family"].includes(category))return;
   const s=snap(),p=s.discipleship.presence;
   if(p.custom.length>=45){note("Your personal idea library is full.");return;}
   const current=assigned(s),slot=current.target.kind===category?current.slot:
     current.sequence.findIndex(x=>x.kind===category);
   const target=slot>=0?current.sequence[slot]:current.target;
   const id="presence-custom-"+(globalThis.crypto?.randomUUID?.()||
     Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
   bridge.updateDiscipleship(d=>{
     d.presence.custom.push({id,text,target:category});
     d.presence.chosen[day()]=id;
     d.presence.targets[day()]={id:target.id,slot:Math.max(0,slot)};
   });
   note("Your idea is saved for future days too.");return;
 }
 if(event.target.id!=="ds-module-settings")return;
 event.preventDefault();const fd=new FormData(event.target);
 bridge.updateDiscipleship(d=>{
   for(const key of ["prayer","hymn","catechism","confession"])d.modules[key]=fd.has(key);
 });
 note("Study sections updated.");
});
function renderSettings(){
 const el=document.getElementById("discipleship-settings-panel");if(!el)return;
 const d=snap().discipleship;
 const modules=[["prayer","Prayer requests"],["hymn","Family hymns"],
   ["catechism","Baptist Catechism"],["confession","1689 Confession"]];
 el.innerHTML='<div class="section-top"><div><h2>Optional study sections</h2>'+
   '<p>You may hide a section without losing its progress.</p></div></div>'+
   '<form id="ds-module-settings">'+
   modules.map(([id,label])=>'<label class="ds-check-row">'+esc(label)+
     '<input type="checkbox" name="'+id+'" '+(d.modules[id]?'checked':'')+
     ' aria-label="'+esc(label)+'"></label>').join('')+
   '<button type="submit" class="btn secondary">Save study sections</button></form>';
}
window.addEventListener("steward:discipleship-updated",()=>{
 renderSettings();bridge.refreshToday?.();
});
window.addEventListener("steward:data-updated",()=>{renderSettings();bridge.refreshToday?.();});
window.addEventListener("steward:day-changed",()=>bridge.refreshToday?.());
Object.assign(window.StewardDiscipleship||{},{presenceToday,renderSettings,
 familySequence,allPresenceSuggestions:()=>starters});
renderSettings();bridge.refreshToday?.();
})();