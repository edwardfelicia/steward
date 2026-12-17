/* Private 1689 London Baptist Confession: exactly 32 sourced chapters. */
(function(){
"use strict";
const bridge=window.StewardBridge,root=document.getElementById("worship-content");
if(!bridge?.updateDiscipleship||!root)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const data=()=>bridge.snapshot().discipleship;
const stamp=()=>new Date().toISOString(),notice=s=>bridge.notice?.(s);
const statuses={"not-started":"Not started",reading:"Reading",studied:"Studied",review:"Review later"};
let catalog=null,error="",loading=false,attempted=false;
function load(){
 if(catalog||loading||attempted)return;loading=true;attempted=true;
 fetch("./assets/lbcf-1689.json").then(r=>{
   if(!r.ok)throw Error("Could not access the 1689 text.");return r.json();
 }).then(entry=>{
   if(!Array.isArray(entry.items)||entry.items.length!==32||
      entry.items[0]?.chapter!==1||entry.items[31]?.chapter!==32)
     throw Error("The historical 32-chapter edition is incomplete.");
   catalog=entry;error="";
 }).catch(e=>{error=e.message;})
 .finally(()=>{loading=false;window.StewardWorship?.refresh?.();});
}
function confession(){
 const d=data();if(!d.modules.confession)return "";
 if(!catalog){load();return `<section class="worship-card ds-confession"><h2>1689 Confession</h2>
   <p>${esc(error||"Loading the historic 32-chapter text…")}</p>
   <button type="button" class="btn text" data-confession="retry">Reload text</button></section>`;}
 const number=d.confession.current,item=catalog.items[number-1];
 const entry=d.confession.states[number]||{section:1,status:"not-started",note:""};
 const status=entry.status||"not-started";
 const bookmark=Math.max(1,Math.min(item.sections.length,Number(entry.section)||1));
 return `<section class="worship-card ds-confession" aria-label="Private 1689 confession study">
   <span class="worship-eyebrow">PRIVATE STUDY · 1689 LBCF</span>
   <h2>Study the Confession steadily.</h2><p>One chapter at a time, at your own pace. Notes and bookmarks remain private.</p>
   <form id="ds-confession-chapter" class="ds-form">
     <label>Current chapter
       <select name="chapter" class="ds-select">
         ${catalog.items.map(c=>`<option value="${c.chapter}" ${c.chapter===number?"selected":""}>
           ${c.chapter}. ${esc(c.title)}</option>`).join("")}
       </select></label>
     <button type="submit" class="btn secondary">Open chapter</button>
   </form>
   <div class="ds-callout"><span class="ds-status">CHAPTER ${number} OF 32 · BOOKMARK §${bookmark}</span>
     <strong>${esc(item.title)}</strong>
     <p>Currently: ${esc(statuses[status])}</p>
   </div>
   <div class="ds-choice">${Object.entries(statuses).map(([key,label])=>`<button type="button"
      class="btn secondary" aria-pressed="${key===status}" data-confession="status"
      data-status="${key}">${esc(label)}</button>`).join("")}</div>
   <button type="button" class="btn primary" data-confession="resume">Continue at paragraph §${bookmark} →</button>
   <details class="ds-detail" id="ds-confession-text">
     <summary>Read historical paragraphs (${item.sections.length})</summary>
     ${item.sections.map(sec=>`<section class="ds-confession-paragraph" id="confession-paragraph-${number}-${sec.section}" tabindex="-1" ${sec.section===bookmark?'data-bookmarked="true"':""}>
       <div class="ds-confession-paragraph-heading"><strong>§${sec.section}</strong>
         <button type="button" class="btn text" data-confession="bookmark"
           data-section="${sec.section}" aria-pressed="${sec.section===bookmark}">${sec.section===bookmark?"✓ My place":"Bookmark here"}</button></div>
       <p class="ds-reading">${esc(sec.text)}</p>
     </section>`).join("")}
   </details>
   <details class="ds-detail" id="ds-confession-notes"><summary>Private study notes</summary>
     <form id="ds-confession-note-form" class="ds-form">
       <textarea name="note" rows="4" maxlength="1600"
         placeholder="My observations, questions and relevant Scripture references.">${esc(entry.note||"")}</textarea>
       <button class="btn secondary" type="submit">Save my notes</button>
     </form>
   </details>
   <div class="ds-actions">
     <button class="btn text" type="button" data-confession="prev" ${number===1?"disabled":""}>← Earlier chapter</button>
     <button class="btn secondary" type="button" data-confession="next" ${number===32?"disabled":""}>Next chapter →</button>
   </div>
   <p class="ds-source">Original historical text: ${esc(catalog.source)} · ${esc(catalog.edition)}.
     Your own notes stay in your account, not in a public repository.</p>
 </section>`;
}
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-confession]");if(!button)return;
 const action=button.dataset.confession,d=data(),number=d.confession.current;
 if(action==="resume"){
   const item=catalog?.items[number-1];if(!item)return;
   const bookmark=Math.max(1,Math.min(item.sections.length,Number(d.confession.states[number]?.section)||1));
   const details=document.getElementById("ds-confession-text");
   if(details)details.open=true;
   const target=document.getElementById("confession-paragraph-"+number+"-"+bookmark);
   target?.focus?.({preventScroll:true});target?.scrollIntoView?.({block:"start",behavior:"instant"});
   return;
 }
 if(action==="retry"){error="";attempted=false;load();return;}
 if(action==="status"){
   const key=button.dataset.status;if(!Object.hasOwn(statuses,key))return;
   bridge.updateDiscipleship(state=>{
     const previous=state.confession.states[number]||{};
     state.confession.states[number]={...previous,status:key,section:previous.section||1,updatedAt:stamp()};
   });return;
 }
 if(action==="bookmark"){
   const section=Number(button.dataset.section),item=catalog?.items[number-1];
   if(!Number.isInteger(section)||section<1||section>(item?.sections.length||0))return;
   bridge.updateDiscipleship(state=>{
     const earlier=state.confession.states[number]||{};
     state.confession.states[number]={...earlier,section,status:earlier.status||"reading",updatedAt:stamp()};
   });notice("Paragraph §"+section+" bookmarked.");return;
 }
 if(action==="next"||action==="prev"){
   const next=Math.max(1,Math.min(32,number+(action==="next"?1:-1)));
   if(next!==number)bridge.updateDiscipleship(s=>{s.confession.current=next;});
 }
});
root.addEventListener("submit",event=>{
 const name=event.target.id;
 if(name!=="ds-confession-chapter"&&name!=="ds-confession-note-form")return;
 event.preventDefault();
 const fd=new FormData(event.target);
 if(name==="ds-confession-chapter"){
   const number=Number(fd.get("chapter"));
   if(Number.isInteger(number)&&number>=1&&number<=32)
     bridge.updateDiscipleship(s=>{s.confession.current=number;});
   return;
 }
 const note=String(fd.get("note")||"").slice(0,1600),number=data().confession.current;
 bridge.updateDiscipleship(s=>{
   const old=s.confession.states[number]||{};
   s.confession.states[number]={...old,status:old.status||"not-started",
     section:old.section||1,note,updatedAt:stamp()};
 });
 notice("Private confession notes saved.");
});
Object.assign(window.StewardDiscipleship||{},{confession});
load();
})();
