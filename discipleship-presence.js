/* Offline-only, optional encouragement to be present with family. */
(function(){
"use strict";
const bridge=window.StewardBridge;
if(!bridge?.updateDiscipleship)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const suggestions=[
 {id:"presence-01",who:"Spouse",text:"Ask your spouse one question about their day, then listen without your phone."},
 {id:"presence-02",who:"Spouse",text:"Share a few unhurried minutes together. Ask how you can make tomorrow easier."},
 {id:"presence-03",who:"Spouse",text:"Express appreciation for one specific thing your spouse did this week."},
 {id:"presence-04",who:"Older child",text:"Let your child choose an activity and give them your undivided attention."},
 {id:"presence-05",who:"Older child",text:"Ask your child what they have been curious about lately and explore it together."},
 {id:"presence-06",who:"Older child",text:"Read a short story together and ask what they enjoyed most."},
 {id:"presence-07",who:"Younger child",text:"Join your younger child on the floor and follow their play for 10 minutes."},
 {id:"presence-08",who:"Younger child",text:"Sing a familiar song together and enjoy the moment without checking a task off."},
 {id:"presence-09",who:"Younger child",text:"Take a gentle walk together and notice three things around you."},
 {id:"presence-10",who:"Whole family",text:"Share a meal with screens away and invite everyone to speak."},
 {id:"presence-11",who:"Whole family",text:"Take a short walk or play a simple game that everyone can enjoy."},
 {id:"presence-12",who:"Whole family",text:"Ask each person what they are thankful for today and listen."}
];
const current=()=>bridge.snapshot(),key=()=>bridge.dayKey();
const indexFor=day=>[...day].reduce((n,x)=>n+x.charCodeAt(0),0)%suggestions.length;
function selectSuggestion(snap){
 const chosen=snap.discipleship.presence.chosen[key()];
 return suggestions.find(x=>x.id===chosen)||suggestions[indexFor(key())];
}
function presenceToday(){
 const snap=current(),d=snap.discipleship;
 if(!snap.profileReady||!snap.settings.presenceRhythm||!d.modules.presence||
    new Date(key()+"T12:00:00").getDay()===0)return "";
 const suggestion=selectSuggestion(snap);
 const done=Boolean(d.presence.done[key()]);
 return `<section class="ds-presence" aria-label="Intentional family presence">
   <span class="worship-eyebrow">OPTIONAL · FAMILY PRESENCE</span>
   <h2>A little attention goes a long way.</h2>
   <p><strong>${esc(suggestion.who)}:</strong> ${esc(suggestion.text)}</p>
   <div class="ds-actions">
     <button type="button" class="btn secondary" data-presence="another">Try another</button>
     <button type="button" class="btn text" data-presence="later">Save for Later</button>
     <button type="button" class="btn ${done?"text":"primary"}" data-presence="done">${done?"Undo today ✓":"Mark done today"}</button>
   </div>
   <p class="ds-hint">An idea, not an obligation. No streaks or pressure to complete it.</p>
 </section>`;
}
function renderSettings(){
 const el=document.getElementById("discipleship-settings-panel");
 if(!el)return;
 const d=current().discipleship;
 const modules=[
   ["prayer","Prayer requests"],["hymn","Monthly family hymn"],
   ["catechism","Baptist Catechism"],["confession","1689 Confession"],
   ["presence","Optional family-presence ideas"]
 ];
 el.innerHTML=`<div class="section-top"><div><h2>Worship sections</h2>
   <p>Show only the modules you want. Your existing progress stays saved if you hide one.</p></div></div>
   <form id="ds-module-settings">
   ${modules.map(([key,label])=>`<label class="ds-check-row">${esc(label)}
     <input type="checkbox" name="${key}" ${d.modules[key]?"checked":""}
       aria-label="${esc(label)}"></label>`).join("")}
   <button type="submit" class="btn secondary" style="margin-top:13px">Save worship sections</button>
   </form>`;
}
document.addEventListener("click",event=>{
 const button=event.target.closest("[data-presence]");if(!button)return;
 const action=button.dataset.presence,snap=current(),d=snap.discipleship;
 const chosen=selectSuggestion(snap);
 if(action==="another"){
   const index=suggestions.findIndex(x=>x.id===chosen.id);
   const next=suggestions[(index+1)%suggestions.length];
   bridge.updateDiscipleship(s=>{s.presence.chosen[key()]=next.id;});
   return;
 }
 if(action==="later"){
   const ok=bridge.addLater?.({title:"Family presence: "+chosen.text,category:"family"});
   bridge.notice?.(ok?"Saved for Later.":"Could not save this suggestion.");return;
 }
 if(action==="done"){
   const wasDone=Boolean(d.presence.done[key()]);
   bridge.updateDiscipleship(s=>{
     if(wasDone)delete s.presence.done[key()];
     else s.presence.done[key()]=chosen.id;
   });
   bridge.markPresenceRoutine?.(!wasDone);
 }
});
document.addEventListener("submit",event=>{
 if(event.target.id!=="ds-module-settings")return;
 event.preventDefault();
 const fd=new FormData(event.target);
 bridge.updateDiscipleship(d=>{
   for(const key of ["prayer","hymn","catechism","confession","presence"])
     d.modules[key]=fd.has(key);
 });
 bridge.notice?.("Your worship sections have been updated.");
});
window.addEventListener("steward:discipleship-updated",()=>{
 renderSettings();bridge.refreshToday?.();
});
window.addEventListener("steward:data-updated",()=>{renderSettings();bridge.refreshToday?.();});
window.addEventListener("steward:day-changed",()=>bridge.refreshToday?.());
Object.assign(window.StewardDiscipleship||{},{presenceToday,renderSettings});
renderSettings();bridge.refreshToday?.();
})();
