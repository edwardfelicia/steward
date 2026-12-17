/* Voluntary, read-only faith guides. No account classification, score or cloud write. */
(function(){
"use strict";
const data=window.STEWARD_FAITH_GUIDES,root=document.getElementById("personal-study-root");
if(!data||!root)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key="steward.faithGuidePlaces.v1";
const paths=new Map(data.paths.map(p=>[p.id,p]));
const lessons=new Map(data.lessons.map(l=>[l.id,l]));
let selected="",index=0,referenceState="",catalogs=null,loading=null;
const refresh=()=>window.StewardPersonalStudy?.render?.(false);
function places(){try{const v=JSON.parse(localStorage.getItem(key)||"{}");return v&&typeof v==="object"&&!Array.isArray(v)?v:{};}catch{return {};}}
function remember(){
 if(!paths.has(selected))return;
 const old=places(),next={};
 for(const p of paths.values()){
  const n=old[p.id];
  if(Number.isInteger(n)&&n>=0&&n<p.lessons.length)next[p.id]=n;
 }
 next[selected]=index;
 try{localStorage.setItem(key,JSON.stringify(next));}catch{}
}
function open(id){
 selected=paths.has(id)?id:"";
 const p=paths.get(selected),n=places()[selected];
 index=p&&Number.isInteger(n)&&n>=0&&n<p.lessons.length?n:0;
 referenceState="";
}
function current(){return lessons.get(paths.get(selected)?.lessons[index]);}
function chooser(){
 return '<section class="panel study-card faith-guide-menu"><span class="section-overline">BEGIN WHERE YOU ARE</span><h2>Explore the Christian faith</h2><p>Choose any guide, in any order. These short lessons are introductions, not requirements or tests of faith. Scripture is the authority; ask your local church or a trusted pastor about what you are learning.</p><div class="study-menu">'+
 data.paths.map(p=>'<button type="button" class="more-option" data-guide="select" data-path="'+esc(p.id)+'"><span aria-hidden="true">✦</span><span><strong>'+esc(p.title)+'</strong><small>'+esc(p.description)+' · '+p.lessons.length+' short lessons</small></span><b aria-hidden="true">›</b></button>').join("")+
 '</div><p class="ds-hint">Only your last opened lesson in each guide is remembered on this device. No faith-stage label, answers, scores or lesson activity is sent to your account.</p></section>';
}
function historical(l){
 if(!catalogs)return '<p class="ds-hint">Open optional historical sources to read the original wording. These are human summaries of biblical teaching.</p><button type="button" class="btn secondary" data-guide="sources">'+(referenceState==="error"?"Retry historical sources":referenceState==="loading"?"Opening sources…":"Read original sources")+'</button>'+(referenceState==="error"?'<p role="status">Could not open the source texts. Try again online.</p>':"");
 const q=l.catechism.map(n=>catalogs.catechism.items.find(x=>x.number===n)).filter(Boolean);
 const c=l.confession.map(ref=>{const [ch,section]=ref.split(".").map(Number);const chapter=catalogs.confession.items.find(x=>x.chapter===ch),paragraph=chapter?.sections.find(x=>x.section===section);return paragraph?{ref,title:chapter.title,text:paragraph.text}:null;}).filter(Boolean);
 return '<div class="faith-source-text"><h3>1695 Baptist Catechism</h3>'+q.map(x=>'<details><summary>Question '+x.number+': '+esc(x.question)+'</summary><p>'+esc(x.answer)+'</p></details>').join("")+'<h3>1689 London Baptist Confession</h3>'+c.map(x=>'<details><summary>'+esc(x.ref+' · '+x.title)+'</summary><p>'+esc(x.text)+'</p></details>').join("")+'<p class="ds-hint">Historical wording is preserved. Compare these summaries with Scripture, which is the final authority.</p></div>';
}
function render(){
 const p=paths.get(selected),l=current();
 if(!p||!l)return chooser();
 return '<button type="button" class="btn text" data-guide="all">← All faith guides</button>'+
 '<section class="panel study-card faith-lesson" aria-labelledby="faith-lesson-title">'+
 '<span class="section-overline">'+esc(p.title)+' · Lesson '+(index+1)+' of '+p.lessons.length+'</span>'+
 '<h2 id="faith-lesson-title" tabindex="-1">'+esc(l.title)+'</h2>'+
 '<div class="faith-lesson-body"><h3>Read Scripture</h3><p>Read the passage in context. Opening a lesson passage does not move your independent Bible reading place.</p><div class="faith-scripture-links">'+
 l.refs.map((ref,i)=>'<button type="button" class="btn secondary" data-guide="scripture" data-ref-index="'+i+'">'+esc(ref)+' →</button>').join("")+
 '</div><h3>Understand</h3><p>'+esc(l.explanation)+'</p><h3>Reflect</h3><p>'+esc(l.reflect)+'</p>'+
 '<details class="term-help faith-prayer"><summary>Suggested prayer (optional)</summary><p>'+esc(l.prayer)+'</p><p class="ds-hint">Use your own words if you prefer. This is not a required formula.</p></details>'+
 '<details class="term-help faith-historical" '+(referenceState?"open":"")+'><summary>Go deeper: catechism and confession</summary><p>Baptist Catechism: '+esc(l.catechism.map(n=>"Q"+n).join(", "))+'<br>1689 Confession: '+esc(l.confession.join(", "))+'</p>'+historical(l)+'</details></div>'+
 '<div class="faith-lesson-nav"><button type="button" class="btn secondary" data-guide="previous" '+(index===0?"disabled":"")+'>← Previous lesson</button>'+
 '<button type="button" class="btn primary" data-guide="'+(index===p.lessons.length-1?"all":"next")+'">'+(index===p.lessons.length-1?"Explore another guide":"Next lesson →")+'</button></div>'+
 '<label class="faith-lesson-select">Jump to any lesson<select data-guide-jump>'+p.lessons.map((id,i)=>'<option value="'+i+'" '+(i===index?"selected":"")+'>'+(i+1)+'. '+esc(lessons.get(id).title)+'</option>').join("")+'</select></label>'+
 '<p class="ds-hint">Go at your own pace. No completion marks, deadlines or spiritual scores. These introductory explanations are not a substitute for pastoral teaching.</p></section>';
}
function focusLesson(){const h=document.getElementById("faith-lesson-title");h?.focus?.({preventScroll:true});h?.scrollIntoView?.({block:"start",behavior:"auto"});}
function go(n){
 const p=paths.get(selected);
 if(!p||!Number.isInteger(n)||n<0||n>=p.lessons.length)return;
 index=n;referenceState="";remember();refresh();focusLesson();
}
function loadSources(){
 if(catalogs){referenceState="ready";refresh();return;}
 if(loading)return;
 referenceState="loading";refresh();
 const request=Promise.all(["./assets/baptist-catechism-1695.json","./assets/lbcf-1689.json"].map(async url=>{
  const r=await fetch(url);if(!r.ok)throw Error("Source unavailable");return r.json();
 }));
 loading=request;
 request.then(([catechism,confession])=>{
  if(catechism.items?.length!==114||confession.items?.length!==32)throw Error("Incomplete source");
  catalogs={catechism,confession};if(referenceState==="loading")referenceState="ready";
 }).catch(()=>{if(referenceState==="loading")referenceState="error";})
 .finally(()=>{loading=null;if(referenceState)refresh();});
}
root.addEventListener("click",event=>{
 const b=event.target.closest?.("[data-guide]");if(!b)return;
 const action=b.dataset.guide;
 if(action==="select"){open(b.dataset.path);remember();refresh();focusLesson();return;}
 if(action==="all"){open("");refresh();return;}
 if(action==="previous"){go(index-1);return;}
 if(action==="next"){go(index+1);return;}
 if(action==="sources"){loadSources();return;}
 if(action==="scripture"){
  const i=Number(b.dataset.refIndex),l=current();
  if(Number.isInteger(i)&&l?.refs[i])window.StewardBible?.open?.(l.refs[i]);
 }
});
root.addEventListener("change",event=>{if(event.target.matches?.("[data-guide-jump]"))go(Number(event.target.value));});
window.StewardFaithGuides=Object.freeze({open,render});
})();
