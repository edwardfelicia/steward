/* Optional personal study, separate from the family catechism cursor and practice log. */
(function(){
"use strict";
const root=document.getElementById("personal-study-root"),bridge=window.StewardBridge;
if(!root||!bridge?.updateDiscipleship)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state=()=>bridge.snapshot().discipleship;
const visible=()=>document.getElementById("screen-study")?.hidden===false;
const now=()=>new Date().toISOString(),notice=s=>bridge.notice?.(s);
let catalog=null,loading=false,error="",attempted=false,view="";
function load(){
 if(catalog||loading||attempted)return;loading=true;attempted=true;
 fetch("./assets/baptist-catechism-1695.json")
 .then(r=>{if(!r.ok)throw Error("Catechism text unavailable.");return r.json();})
 .then(d=>{if(d.items?.length!==114||d.items.some((q,i)=>q.number!==i+1))throw Error("Historical edition is incomplete.");catalog=d;error="";})
 .catch(e=>{error=e.message;})
 .finally(()=>{loading=false;if(visible()&&view==="catechism")render();});
}
function personalCatechism(){
 if(!catalog){load();return '<section class="panel"><h2>Baptist Catechism</h2><p>'+esc(error||"Opening the historical text…")+'</p><button class="btn secondary" type="button" data-study="retry">Retry</button></section>';}
 const d=state().personalCatechism,n=d.current,q=catalog.items[n-1],entry=d.states[n]||{};
 return `<section class="panel study-card" aria-label="Personal catechism study">
 <span class="section-overline">PERSONAL STUDY · QUESTION ${n} OF 114</span>
 <h2>${esc(q.question)}</h2>
 <p>Try answering in your own words, then compare with the historical answer. Your question and notes are separate from Family Worship.</p>
 <details class="term-help" id="personal-catechism-answer"><summary>Show answer and Scripture proofs</summary><p class="study-reading">${esc(q.answer)}</p>
 ${q.proofs?.length?'<p class="ds-source">Scripture proofs: '+esc(q.proofs.join(" · "))+'</p>':""}</details>
 <div class="study-actions"><button class="btn secondary" type="button" data-study="question" data-number="${n-1}" ${n===1?"disabled":""}>← Previous</button>
 <button class="btn primary" type="button" data-study="question" data-number="${n+1}" ${n===114?"disabled":""}>Next question →</button></div>
 <form id="personal-catechism-jump" class="ds-form"><label>Go to a question<select name="question">${catalog.items.map(x=>'<option value="'+x.number+'" '+(x.number===n?"selected":"")+'>'+x.number+'. '+esc(x.question)+'</option>').join("")}</select></label><button type="submit" class="btn secondary">Open question</button></form>
 <details class="term-help" id="personal-catechism-note"><summary>My learning notes (optional)</summary>
 <form class="ds-form" id="personal-catechism-save"><label>My progress<select name="status">${[["learning","Learning"],["review","Review later"],["recite","Can recite"]].map(([v,l])=>'<option value="'+v+'" '+((entry.status||"learning")===v?"selected":"")+'>'+l+'</option>').join("")}</select></label>
 <label>Notes<textarea name="note" maxlength="600" rows="3">${esc(entry.note||"")}</textarea></label><button type="submit" class="btn secondary">Save my notes</button></form></details>
 <p class="ds-source">1695 Baptist Catechism, 114 questions. Historical wording is preserved. ${esc(catalog.source||"")}</p>
 </section>`;
}
function menu(){
 return '<section class="panel study-card"><h2>Choose what would help you</h2><p>Use these resources whenever you want. Your private and family worship routines stay unchanged.</p><div class="study-menu">'+
 '<button type="button" class="more-option" data-study="open" data-view="catechism"><span aria-hidden="true">?</span><span><strong>Personal catechism</strong><small>Learn Christian beliefs through questions and answers.</small></span><b aria-hidden="true">›</b></button>'+
 '</div></section>';
}
function render(){
 if(!visible())return;
 const wasOpen=Array.from(root.querySelectorAll?.("details[id][open]")||[]).map(x=>x.id);
 root.innerHTML=view===""?menu():'<button type="button" class="btn text" data-study="home">← Study resources</button>'+personalCatechism();
 for(const id of wasOpen){const node=document.getElementById(id);if(node)node.open=true;}
}
function question(n){
 if(!Number.isInteger(n)||n<1||n>114)return;
 bridge.updateDiscipleship(d=>{d.personalCatechism.current=n;});render();
}
root.addEventListener("click",event=>{
 const b=event.target.closest("[data-study]");if(!b)return;
 const a=b.dataset.study;
 if(a==="home"){view="";render();return;}
 if(a==="open"&&b.dataset.view==="catechism"){view="catechism";render();return;}
 if(a==="retry"){attempted=false;error="";render();return;}
 if(a==="question")question(Number(b.dataset.number));
});
root.addEventListener("submit",event=>{
 const form=event.target;
 if(!["personal-catechism-jump","personal-catechism-save"].includes(form.id))return;
 event.preventDefault();const fd=new FormData(form);
 if(form.id==="personal-catechism-jump"){question(Number(fd.get("question")));return;}
 const n=state().personalCatechism.current,stat=String(fd.get("status")||"learning"),note=String(fd.get("note")||"").slice(0,600);
 if(bridge.updateDiscipleship(d=>{d.personalCatechism.states[n]={status:stat,note,updatedAt:now()};}))notice("Personal study notes saved.");
 render();
});
window.addEventListener("steward:data-updated",()=>{if(visible())render();});
window.StewardPersonalStudy=Object.freeze({render});
render();
})();
