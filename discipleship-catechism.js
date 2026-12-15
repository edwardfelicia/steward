/* Historical 1695 Baptist Catechism: 114 questions, no mixed numbering. */
(function(){
"use strict";
const bridge=window.StewardBridge,root=document.getElementById("worship-content");
if(!bridge?.updateDiscipleship||!root)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const snapshot=()=>bridge.snapshot().discipleship;
const now=()=>new Date().toISOString(),tell=s=>bridge.notice?.(s);
const states={new:"New",learning:"Learning",recite:"Can recite",review:"Review later"};
let catalog=null,error="",loading=false,attempted=false;
function load(){
 if(loading||catalog||attempted)return;loading=true;attempted=true;
 fetch("./assets/baptist-catechism-1695.json")
   .then(r=>{if(!r.ok)throw Error("Catechism data unavailable");return r.json();})
   .then(data=>{
     if(data.itemCount!==114||!Array.isArray(data.items)||data.items.length!==114||
        data.items[0]?.number!==1||data.items[113]?.number!==114)
       throw Error("The verified 1695 Baptist Catechism edition could not be loaded.");
     catalog=data;error="";
   }).catch(e=>{error=e.message;})
     .finally(()=>{loading=false;window.StewardWorship?.refresh?.();});
}
function due(entry,day){
 if(!entry?.lastPracticed||entry.status==="new")return false;
 const last=new Date(entry.lastPracticed);
 if(!Number.isFinite(last.getTime()))return false;
 const gap={learning:2,review:3,recite:14}[entry.status]||3;
 return (new Date(day+"T12:00:00").getTime()-last.getTime())>=gap*86400000;
}
function reviewSuggestion(d){
 const day=bridge.dayKey();
 const candidates=Object.entries(d.catechism.states).filter(([key,val])=>
   Number(key)!==d.catechism.current&&due(val,day)).map(([key])=>Number(key));
 return candidates.length?Math.min(...candidates):null;
}
function toggleQuestionPractice(number){
 const n=Number(number);
 if(!Number.isInteger(n)||n<1||n>114)return false;
 const day=bridge.dayKey(),already=snapshot().catechism.practice?.[n]?.days?.includes(day);
 return bridge.updateDiscipleship(x=>{
   x.catechism.current=n;x.catechism.practice ||= {};
   const log=x.catechism.practice[n]||{days:[],total:0};
   if(already){
     log.days=log.days.filter(k=>k!==day);
     log.total=Math.max(0,log.total-1);
   }else if(!log.days.includes(day)){
     log.days=[...log.days,day].sort().slice(-370);
     log.total=(log.total||0)+1;
   }
   x.catechism.practice[n]=log;
 });
}
function catechism(){
 const d=snapshot();if(!d.modules.catechism)return "";
 if(!catalog){load();return `<section class="worship-card ds-catechism"><h2>Baptist Catechism</h2>
   <p>${esc(error||"Loading the historical 1695 catechism…")}</p>
   <button type="button" class="btn text" data-catechism="retry">Reload text</button></section>`;}
 const number=d.catechism.current,item=catalog.items[number-1];
 const entry=d.catechism.states[number]||{},status=entry.status||"new";
 const review=reviewSuggestion(d);
 const day=bridge.dayKey(),practice=d.catechism.practice?.[number]||{days:[],total:0};
 const practiced=practice.days.includes(day);
 return `<section class="worship-card ds-catechism" aria-label="Baptist Catechism">
   <span class="worship-eyebrow">FAMILY WORSHIP · CATECHISM</span>
   <h2>Current question</h2>
   <p class="ds-hint">Keeps your last question. Practice several in one sitting if you wish.</p>
   <div class="ds-callout"><span class="ds-status">QUESTION ${number} OF 114</span>
     <h3>${esc(item.question)}</h3>
     <details class="ds-detail" id="ds-catechism-answer"><summary>Show historical answer and Scripture proofs</summary>
       <p class="ds-reading">${esc(item.answer)}</p>
       ${item.proofs?.length?`<p class="ds-source">Scripture proofs: ${esc(item.proofs.join(" · "))}</p>`:""}
     </details>
   </div>
   <p class="ds-hint">Practiced on <strong>${practice.total||0}</strong> ${practice.total===1?"day":"days"}.</p>
   <div class="ds-actions">
     <button type="button" class="btn primary" data-catechism="practice">${practiced?"Undo today's practice ✓":"Practiced today ✓"}</button>
     <button type="button" class="btn text" data-catechism="prev" ${number===1?"disabled":""}>← Previous</button>
     <button type="button" class="btn secondary" data-catechism="next" ${number===114?"disabled":""}>Next question →</button>
     ${review?`<button type="button" class="btn text" data-catechism="jump" data-number="${review}">Suggested review: Q${review}</button>`:""}
   </div>
   <details class="ds-detail" id="ds-catechism-progress"><summary>Learning progress</summary>
     <div class="ds-choice">${Object.entries(states).map(([key,label])=>`<button type="button"
       data-catechism="status" data-status="${key}" aria-pressed="${status===key}"
       class="btn secondary">${esc(label)}</button>`).join("")}</div>
   </details>
   <details class="ds-detail" id="ds-catechism-select"><summary>Go to another question</summary>
     <form id="ds-catechism-jump" class="ds-form"><label>Question number
       <select name="number">${catalog.items.map(x=>`<option value="${x.number}" ${x.number===number?"selected":""}>
         ${x.number}. ${esc(x.question).slice(0,90)}</option>`).join("")}</select></label>
       <button type="submit" class="btn secondary">Open question</button></form>
   </details>
   <details class="ds-detail" id="ds-catechism-notes"><summary>My child-friendly explanation / teaching notes</summary>
     <form id="ds-catechism-note-form" class="ds-form">
       <textarea name="note" maxlength="800" rows="3" aria-label="Personal catechism explanation"
         placeholder="An explanation in my own words; not an automatic doctrinal paraphrase.">${esc(entry.note||"")}</textarea>
       <button type="submit" class="btn secondary">Save my explanation</button>
     </form>
   </details>
   <p class="ds-source">Historical source: ${esc(catalog.source)}. Original wording is preserved; alternate 118-question editions are not mixed into this track.</p>
 </section>`;
}
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-catechism]");if(!button)return;
 const action=button.dataset.catechism,d=snapshot(),number=d.catechism.current;
 if(action==="retry"){error="";attempted=false;load();return;}
 if(action==="practice"){
   const already=snapshot().catechism.practice?.[number]?.days?.includes(bridge.dayKey());
   toggleQuestionPractice(number);
   tell(already?"Today's practice undone.":"Question practice day recorded.");return;
 }
 if(action==="status"){
   const key=button.dataset.status;if(!Object.hasOwn(states,key))return;
   bridge.updateDiscipleship(x=>{
     const earlier=x.catechism.states[number]||{};
     x.catechism.states[number]={status:key,note:earlier.note||"",
       lastPracticed:key==="new"?"":now(),updatedAt:now()};
   });return;
 }
 if(action==="next"||action==="prev"||action==="jump"){
   const target=action==="jump"?Number(button.dataset.number):number+(action==="next"?1:-1);
   if(!Number.isInteger(target)||target<1||target>114)return;
   bridge.updateDiscipleship(x=>{x.catechism.current=target;});
 }
});
root.addEventListener("submit",event=>{
 if(event.target.id==="ds-catechism-jump"){
   event.preventDefault();
   const n=Number(new FormData(event.target).get("number"));
   if(Number.isInteger(n)&&n>=1&&n<=114)
     bridge.updateDiscipleship(x=>{x.catechism.current=n;});
   return;
 }
 if(event.target.id!=="ds-catechism-note-form")return;
 event.preventDefault();
 const text=String(new FormData(event.target).get("note")||"").slice(0,800);
 const index=snapshot().catechism.current;
 bridge.updateDiscipleship(d=>{
   const old=d.catechism.states[index]||{};
   d.catechism.states[index]={...old,status:old.status||"new",note:text,updatedAt:now()};
 });
 tell("Catechism note saved.");
});
Object.assign(window.StewardDiscipleship||{},{
 catechism,catechismReviewDue:due,catechismItem:n=>catalog?.items?.[Number(n)-1]||null,
 catechismItems:()=>catalog?.items||[],toggleQuestionPractice
});
load();
})();
