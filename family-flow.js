/* Guided family preparation and worship, with explicit public-safe sharing. */
(function(){
"use strict";
const bridge=window.StewardBridge,root=document.getElementById("worship-content");
if(!bridge?.updateWorship||!root)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const text=(v,n)=>String(v??"").trim().slice(0,n);
const notify=s=>bridge.notice?.(s);
const disciple=()=>window.StewardDiscipleship||{};
let mode="overview",step=0,chosenId="",current=null,available=[];
const allSteps=["Hymn","Scripture","Discuss","Catechism","Prayer"];
let steps=[...allSteps],sessionPassage="";
function enabledSteps(d){return allSteps.filter(x=>x!=="Hymn"&&x!=="Catechism"||x==="Hymn"&&d.modules.hymn||x==="Catechism"&&d.modules.catechism); }
let resume=null;
const resumeKey="steward.family.resume.v1";
function accountScope(){try{return localStorage.getItem("steward.cloud.owner")||"local";}catch{return "local";}}
try{const r=JSON.parse(sessionStorage.getItem(resumeKey)||"null");if(r?.scope===accountScope()&&["overview","present","prepare"].includes(r.mode)&&Number.isInteger(r.step)&&r.step>=0&&r.step<steps.length)resume=r;}catch{}
function remember(){try{sessionStorage.setItem(resumeKey,JSON.stringify({scope:accountScope(),mode,step,stage:steps[step],passage:passageForDisplay()?.id||""}));}catch{}}
function clearResume(){resume=null;try{sessionStorage.removeItem(resumeKey);}catch{}}
function passage(){return available.find(p=>p.id===chosenId)||current;}
function snapshot(){return bridge.snapshot();}
function prepared(p){return snapshot().worship.familyPrep?.[p.id]||{};}
function choices(p){
 const d=snapshot().discipleship,prep=prepared(p);
 const hymns=disciple().hymnLibrary?.()||[];
 const currentHymn=hymns.find(h=>h.id===prep.hymnId)||hymns.find(h=>h.id===d.hymns.currentId)||hymns[0]||null;
 const number=prep.catechism||d.catechism.current||1;
 const question=disciple().catechismItem?.(number)||null;
 return {hymns,currentHymn,number,question,prep,d};
}
function hymnMarkup(h,{compact=false}={}){
 if(!h)return '<p class="ds-hint">Choose a hymn to begin.</p>';
 const words=window.StewardHymnLibrary?.render?.({id:h.id,title:h.title},{compact})||"";
 let link=h.sourceUrl||"";
 if(!/^https:\/\/[^\s]+$/i.test(link))
   link="https://hymnary.org/search?qu="+encodeURIComponent(h.title||"hymn");
 const external='<a class="worship-link" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">'+
   (words?"Hymn tune / source ↗":"Find hymn lyrics ↗")+'</a>';
 return words+external;
}
function questions(p){return text(prepared(p).questions||"",1300).split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,8);}
function overview(p){
 const options=choices(p);
 return '<section class="worship-card main family-flow-home">'+
   '<span class="worship-eyebrow">FAMILY WORSHIP</span><h2>Ready to worship together?</h2>'+
   '<p class="family-flow-reference">'+esc(p.ref)+'</p>'+
   '<p class="ds-hint">'+[options.d.modules.hymn?esc(options.currentHymn?.title||"Choose a hymn"):"",options.d.modules.catechism?"Baptist Catechism Q"+options.number:""].filter(Boolean).join(" · ")+'</p>'+
   '<div class="worship-actions family-primary-actions">'+
     '<button type="button" class="btn primary" data-family-flow="start">'+(step>0?"Resume family worship":"Begin family worship")+' →</button>'+
   '</div>'+
   '</section>'+
   '<details class="quiet-gear" id="family-worship-options"><summary>Session settings</summary><p class="ds-hint">'+steps.join(" → ")+'</p><button type="button" class="btn secondary" data-family-flow="prepare">Edit session preparation</button><button type="button" class="btn text" data-family-flow="share">Share public view ↗</button>'+
   (options.d.modules.hymn||options.d.modules.catechism?'<details class="worship-detail family-flow-practice"><summary>Practice more hymns or catechism questions</summary>'+(disciple().hymn?.()||"")+(disciple().catechism?.()||"")+'</details>':"")+
   (options.d.modules.prayer?'<details class="worship-detail family-flow-practice"><summary>Family prayer requests</summary>'+(disciple().prayer?.("family")||"")+'</details>':"")+'</details>';
}
function prepare(p){
 const opt=choices(p);
 const hymnOptions=opt.hymns.map(h=>'<option value="'+esc(h.id)+'"'+
   (opt.currentHymn?.id===h.id?' selected':'')+'>'+esc(h.title)+'</option>').join("");
 const catOptions=(disciple().catechismItems?.()||[]).map(q=>
   '<option value="'+q.number+'"'+(q.number===opt.number?' selected':'')+'>'+
   q.number+'. '+esc(q.question)+'</option>').join("");
 const bookOptions=available.map(x=>'<option value="'+esc(x.id)+'"'+
   (x.id===p.id?' selected':'')+'>'+esc(x.ref)+'</option>').join("");
 return '<section class="worship-card main family-flow-prep">'+
   '<span class="worship-eyebrow">PRIVATE · LEADER PREPARATION</span><h2>Prepare family worship</h2>'+
   '<p class="ds-hint">Only approved questions and selections may appear in a public link. Your explanation and prayer notes stay private.</p>'+
   '<form id="family-flow-prep" class="ds-form">'+
   (opt.d.modules.hymn?'<label>Hymn<select name="hymnId">'+hymnOptions+'</select></label>'+
   '<details class="family-prep-lyrics-panel" id="family-prep-lyrics"><summary>Preview hymn lyrics</summary>'+
   hymnMarkup(opt.currentHymn,{compact:true})+'</details>':'<input type="hidden" name="hymnId" value="'+esc(opt.prep.hymnId||"")+'">')+
   '<label>Scripture<select name="passageId">'+bookOptions+'</select></label>'+
   '<label>Optional brief explanation (leader only)<textarea name="explanation" rows="3" maxlength="2500"'+
     ' placeholder="My own short explanation; never included in the public share">'+
      esc(opt.prep.explanation||"")+'</textarea></label>'+
   '<label>Questions for the family (optional, one per line)<textarea name="questions" rows="4" maxlength="1300"'+
     ' placeholder="A question that helps us understand what the passage says">'+
     esc(opt.prep.questions||"")+'</textarea></label>'+
   (opt.d.modules.catechism?'<label>Catechism question<select name="catechism">'+catOptions+'</select></label>':'<input type="hidden" name="catechism" value="'+opt.number+'">')+
   '<label>Private prayer preparation (optional)<textarea name="prayerCue" rows="2" maxlength="600"'+
     ' placeholder="People or matters I want to remember; not shared">'+esc(opt.prep.prayerCue||"")+'</textarea></label>'+
   '<div class="worship-actions"><button type="submit" class="btn primary" name="after" value="start">Save & begin worship →</button>'+
   '<button type="submit" class="btn secondary" name="after" value="back">Save preparation</button>'+
   '<button type="button" class="btn text" data-family-flow="back">Back</button></div></form>'+
   '</section>';
}
function stageContent(p){
 const opt=choices(p),q=questions(p),n=steps[step];
 if(n==="Hymn")return '<h2>Sing together.</h2>'+
   '<details class="term-help"><summary><span class="term-help-icon" aria-hidden="true">?</span>What is a hymn?</summary><p>A hymn is a song of praise to God. Sing together or read the words aloud if you do not know the tune.</p></details>'+
   '<p class="family-reading-title">'+esc(opt.currentHymn?.title||"Choose a hymn")+
   '</p><p>'+esc(opt.currentHymn?.author||"")+'</p>'+
   '<div class="family-hymn-words">'+hymnMarkup(opt.currentHymn)+'</div>'+
   '<details class="quiet-gear" id="family-hymn-options"><summary>Hymn options</summary><div class="worship-actions"><button class="btn secondary" type="button" data-family-flow="hymn-previous">← Hymn</button>'+
   '<button class="btn secondary" type="button" data-family-flow="hymn-next">Next hymn →</button>'+
   '<button class="btn secondary" type="button" data-family-flow="practice-hymn">'+
    (opt.currentHymn&&opt.d.hymns.practice?.[opt.currentHymn.id]?.days?.includes(bridge.dayKey())?
       "Undo today's hymn practice ✓":"Practiced hymn today ✓")+'</button></div></details>';
 if(n==="Scripture")return '<h2>Read the Word.</h2><p class="family-reading-title">'+esc(p.ref)+'</p>'+
   '<button type="button" class="btn primary" data-worship-action="read-bible" data-id="'+esc(p.id)+'">Open Scripture →</button>'+
   (opt.prep.explanation?'<details class="worship-detail"><summary>My leader notes · private</summary>'+
     '<p class="ds-reading">'+esc(opt.prep.explanation)+'</p></details>':"");
 if(n==="Discuss")return '<h2>Talk about the passage.</h2>'+
   (q.length?'<ol class="family-questions">'+q.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol>':
     '<p>Ask: What did we learn about God? What does this passage teach us to believe or do? Let children answer in their own words.</p>');
 if(n==="Catechism")return '<h2>Practice the Catechism.</h2>'+
   '<details class="term-help"><summary><span class="term-help-icon" aria-hidden="true">?</span>What is a catechism?</summary><p>A catechism teaches biblical truths through questions and answers. Read the question, discuss it, then reveal the answer when you are ready.</p></details>'+
   '<span class="ds-status">QUESTION '+opt.number+' OF 114</span>'+
   '<p class="family-reading-title">'+esc(opt.question?.question||"Loading catechism question…")+'</p>'+
   '<details class="worship-detail"><summary>Show answer</summary><p class="ds-reading">'+esc(opt.question?.answer||"")+'</p></details>'+
   '<details class="quiet-gear" id="family-catechism-options"><summary>Catechism options</summary><div class="worship-actions"><button type="button" class="btn secondary" data-family-flow="catechism-previous">← Question</button>'+
   '<button type="button" class="btn secondary" data-family-flow="catechism-next">Next question →</button>'+
   '<button type="button" class="btn secondary" data-family-flow="practice-catechism">'+
      (opt.d.catechism.practice?.[opt.number]?.days?.includes(bridge.dayKey())?
        "Undo today's practice ✓":"Practiced question today ✓")+'</button></div></details>';
 return '<h2>Pray together.</h2>'+
   (opt.prep.prayerCue?'<details class="worship-detail"><summary>My prayer preparation · private</summary>'+
     '<p class="ds-reading">'+esc(opt.prep.prayerCue)+'</p></details>':"")+
   '<p>Thank God for his Word and pray for one another. Keep it as simple as your household needs.</p>'+(opt.d.modules.prayer?'<details class="worship-detail"><summary>Family-safe prayer requests</summary>'+(disciple().prayer?.("family")||"")+'</details>':"");
}
function presentation(p){
 const isLast=step===steps.length-1;
 return '<section class="worship-card main family-flow-present">'+
   '<span class="worship-eyebrow">FAMILY WORSHIP · '+(step+1)+' OF '+steps.length+'</span>'+
   '<ol class="family-flow-steps" aria-label="Family worship steps">'+steps.map((name,i)=>
     '<li'+(i===step?' class="current" aria-current="step"':'')+'>'+esc(name)+'</li>').join("")+'</ol>'+
   '<div class="family-flow-stage" tabindex="-1" role="group" aria-label="Step '+(step+1)+' of '+steps.length+': '+esc(steps[step])+'">'+stageContent(p)+'</div>'+
   '<div class="worship-actions family-primary-actions">'+
     (step>0?'<button class="btn secondary" type="button" data-family-flow="previous">← Back</button>':
       "")+
     (isLast?'<button class="btn primary" type="button" data-family-flow="finish">Finish worship → Today</button>':
       '<button class="btn primary" type="button" data-family-flow="next">Next: '+esc(steps[step+1])+' →</button>')+
     '<button class="btn text" type="button" data-family-flow="back">Overview</button>'+
   '</div></section>';
}
function render({passage,passages=[]}={}){
 if(!passage)return '<section class="worship-card"><p>No current family Scripture reading.</p></section>';
 current=passage;available=passages;
 if(!chosenId){
   const saved=bridge.snapshot().worship.familyFocusId;
   if(saved&&available.some(p=>p.id===saved))chosenId=saved;
 }
 const p=passageForDisplay();
 const stage=steps[step];steps=enabledSteps(snapshot().discipleship);
 if(sessionPassage&&sessionPassage!==p.id){mode="overview";step=0;}else step=Math.max(0,steps.indexOf(stage));
 sessionPassage=p.id;
 if(resume){if(resume.passage===p.id){mode=resume.mode;step=Math.max(0,steps.indexOf(resume.stage||allSteps[resume.step]));}resume=null;}
 if(mode==="prepare")return prepare(p);
 if(mode==="present")return presentation(p);
 return overview(p);
}
function passageForDisplay(){return passage()||current;}
function updateHymn(p,delta){
 const api=disciple(),items=api.hymnLibrary?.()||[],opt=choices(p);
 if(!items.length)return;
 const i=items.findIndex(x=>x.id===opt.currentHymn?.id);
 const next=items[(i+delta+items.length)%items.length];
 api.chooseHymn?.(next.id);
 bridge.updateWorship(w=>{
   w.familyPrep ||= {};
   w.familyPrep[p.id]={...w.familyPrep[p.id],hymnId:next.id,
     catechism:w.familyPrep[p.id]?.catechism||snapshot().discipleship.catechism.current||1,
     updatedAt:new Date().toISOString()};
 });
}
function updateCatechism(p,delta){
 const old=choices(p).number,target=Math.max(1,Math.min(114,old+delta));
 if(target===old)return;
 bridge.updateDiscipleship(d=>{d.catechism.current=target;});
 bridge.updateWorship(w=>{
   w.familyPrep ||= {};
   w.familyPrep[p.id]={...w.familyPrep[p.id],
     hymnId:w.familyPrep[p.id]?.hymnId||snapshot().discipleship.hymns.currentId,
     catechism:target,updatedAt:new Date().toISOString()};
 });
}
function publicShare(p){
 const opt=choices(p);
 if(opt.d.modules.catechism&&!opt.question){
   notify("The catechism is still loading. Open Family Worship again before sharing.");return;
 }
 const payload={hymn:opt.d.modules.hymn&&opt.currentHymn?{
     id:window.StewardHymnLibrary?.get?.(opt.currentHymn.id)?opt.currentHymn.id:"",
     title:opt.currentHymn.title,author:opt.currentHymn.author,tune:opt.currentHymn.tune,
     sourceUrl:opt.currentHymn.sourceUrl||""}:{},
   word:p.ref,questions:questions(p),catechism:opt.d.modules.catechism&&opt.question?
     {number:opt.number,question:opt.question.question,answer:opt.question.answer}:{}};
 try{window.StewardPublicWorship?.preview(payload);}
 catch(error){notify("Could not prepare the public link: "+error.message);}
}
root.addEventListener("change",event=>{
 const select=event.target.closest?.('#family-flow-prep select[name="hymnId"]');
 if(!select)return;
 const found=(disciple().hymnLibrary?.()||[]).find(x=>x.id===select.value);
 const details=document.getElementById("family-prep-lyrics");
 if(!details)return;
 details.innerHTML='<summary>Preview hymn lyrics</summary>'+hymnMarkup(found,{compact:true});
 details.open=true; // Update the preview only, preserving other unsaved preparation.
});
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-family-flow]");if(!button)return;
 const action=button.dataset.familyFlow,p=passageForDisplay();
 if(!p)return;
 if(action==="prepare"){mode="prepare";}
 else if(action==="back"){mode="overview";}
 else if(action==="start"){mode="present";}
 else if(action==="next"){step=Math.min(steps.length-1,step+1);}
 else if(action==="previous"){step=Math.max(0,step-1);}
 else if(action==="share"){publicShare(p);return;}
 else if(action==="hymn-next"||action==="hymn-previous"){updateHymn(p,action==="hymn-next"?1:-1);return;}
 else if(action==="catechism-next"||action==="catechism-previous"){updateCatechism(p,action==="catechism-next"?1:-1);return;}
 else if(action==="practice-hymn"){const id=choices(p).currentHymn?.id;
   if(id)disciple().toggleHymnPractice?.(id);return;}
 else if(action==="practice-catechism"){disciple().toggleQuestionPractice?.(choices(p).number);return;}
 else if(action==="finish"){
   const completed=window.StewardWorship?.completeFamilyPassage?.(p.id);
   if(!completed)return;
   mode="overview";step=0;chosenId="";sessionPassage="";clearResume();
   document.querySelector('[data-tab="today"]')?.click();return;
 }else return;
 remember();window.StewardWorship?.refresh?.();
 // The previous button disappears on rerender; focus the newly visible stage or heading.
 const destination=root.querySelector?.(mode==="present"?".family-flow-stage":
   mode==="prepare"?".family-flow-prep h2":".family-flow-home h2");
 if(destination){
   destination.setAttribute?.("tabindex","-1");
   destination.focus?.({preventScroll:true});
 }
});
root.addEventListener("submit",event=>{
 if(event.target.id!=="family-flow-prep")return;
 event.preventDefault();const fd=new FormData(event.target);
 const id=text(fd.get("passageId"),80),p=available.find(x=>x.id===id);
 if(!p)return;
 const all=disciple().hymnLibrary?.()||[];
 const selected=text(fd.get("hymnId"),90),hymnId=all.some(h=>h.id===selected)?selected:"";
 const number=Math.max(1,Math.min(114,Number(fd.get("catechism"))||1));
 const questionsText=text(fd.get("questions"),1300);
 const explanation=text(fd.get("explanation"),2500),prayerCue=text(fd.get("prayerCue"),600);
 const ok=bridge.updateWorship(w=>{
   w.familyPrep ||= {};
   w.familyPrep[id]={hymnId,catechism:number,questions:questionsText,
     explanation,prayerCue,updatedAt:new Date().toISOString()};
   w.familyFocusId=id;
 });
 if(!ok){notify("Unable to save family worship preparation.");return;}
 if(snapshot().discipleship.modules.hymn&&hymnId)disciple().chooseHymn?.(hymnId);
 if(snapshot().discipleship.modules.catechism)bridge.updateDiscipleship(d=>{d.catechism.current=number;});
 chosenId=id;sessionPassage=id;
 mode=event.submitter?.value==="start"?"present":"overview";step=0;
 remember();notify("Family worship preparation saved.");
 window.StewardWorship?.refresh?.();
});
const api={render,reset(){mode="overview";step=0;chosenId="";sessionPassage="";clearResume();},
  mode:()=>mode};
window.StewardFamilyFlow=Object.freeze(api);
})();
