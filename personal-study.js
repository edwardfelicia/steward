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
let bibleBooks=null,bibleLoading=false,bibleError="";
let inviteDraft={title:"",author:"",reading:"",meeting:"",question:""},invitePreview="";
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
function loadBibleBooks(){
 if(bibleBooks||bibleLoading||bibleError)return;bibleLoading=true;
 fetch("./assets/bibles/manifest.json").then(r=>{if(!r.ok)throw Error("Bible index unavailable.");return r.json();})
 .then(m=>{if(!Array.isArray(m.books)||m.books.length!==66)throw Error("Bible index incomplete.");bibleBooks=m.books;})
 .catch(e=>{bibleError=e.message;}).finally(()=>{bibleLoading=false;if(visible()&&view==="memory")render();});
}
function memoryReference(book,chapter,from,to){
 const item=bibleBooks?.find(x=>x.name===book),c=Number(chapter),a=Number(from),b=to?Number(to):a;
 if(!item||![c,a,b].every(Number.isInteger)||c<1||c>item.chapters||a<1||b<a||b>176)return "";
 return book+" "+c+":"+a+(a!==b?"-"+b:"");
}
function scriptureMemory(){
 if(!bibleBooks){loadBibleBooks();return '<section class="panel"><h2>Scripture memory</h2><p>'+esc(bibleError||"Opening the Bible index…")+'</p><button class="btn secondary" type="button" data-study="retry-bible">Retry</button></section>';}
 const rows=state().memoryVerses||[],labels={learning:"Learning",review:"Review later",recite:"Can recite"};
 return `<section class="panel study-card"><span class="section-overline">KEEP THE WORD CLOSE</span><h2>Scripture memory</h2>
 <p>Choose a verse or a short passage. Try recalling it before opening Scripture to check the wording. No streaks or required review dates.</p>
 <details class="term-help" id="memory-add" ${!rows.length?"open":""}><summary>+ Add a passage to remember</summary>
 <form id="memory-add-form" class="ds-form">
 <label>Book<select name="book">${bibleBooks.map(b=>'<option>'+esc(b.name)+'</option>').join("")}</select></label>
 <div class="study-number-grid"><label>Chapter<input type="number" name="chapter" min="1" max="150" required></label>
 <label>First verse<input type="number" name="from" min="1" max="176" required></label>
 <label>Last verse (optional)<input type="number" name="to" min="1" max="176"></label></div>
 <button class="btn primary" type="submit">Save passage</button></form></details>
 <div class="study-memory-list">${rows.map(v=>`<article class="ds-request"><h3>${esc(v.reference)}</h3><p class="ds-hint">My learning status: ${esc(labels[v.status]||"Learning")}</p>
 <div class="study-actions"><button type="button" class="btn primary" data-study="read-memory" data-id="${esc(v.id)}">Read passage to check →</button></div>
 <div class="study-actions" role="group" aria-label="Learning status">${Object.entries(labels).map(([key,label])=>'<button type="button" class="btn secondary" data-study="memory-status" data-id="'+esc(v.id)+'" data-status="'+key+'" aria-pressed="'+(v.status===key)+'">'+esc(label)+'</button>').join("")}
 <button type="button" class="btn text" data-study="remove-memory" data-id="${esc(v.id)}">Remove</button></div></article>`).join("")||'<p>No passages saved yet.</p>'}</div>
 <p class="ds-hint">Only references and your chosen learning status are saved. Bible text is read using your selected translation and available licensed or offline copy.</p></section>`;
}
function invitationText(draft){
 const title=String(draft.title||"").trim();
 const reading=String(draft.reading||"").trim();
 if(!title||!reading)return "";
 return ["You're invited to a book discussion.",
   "Book: "+title+(draft.author?" — "+draft.author:""),
   "Read: "+reading,
   draft.meeting?"Meet: "+draft.meeting:"",
   draft.question?"Discussion question: "+draft.question:"",
   "Bring your own lawful copy of the book. We can discuss together at our own pace.",
   "Steward (optional personal reading companion): https://edwardfelicia.github.io/steward/"].filter(Boolean).join("\n");
}
function bookDiscussion(){
 const d=inviteDraft;
 return `<section class="panel study-card"><span class="section-overline">LEARN TOGETHER · OPTIONAL</span><h2>Invite a book discussion</h2>
 <p>Use this to arrange a discussion with friends or members of your church. It creates an invitation, not a shared online account or a synchronized reading group.</p>
 <form id="book-discussion-form" class="ds-form">
 <label>Book title<input name="title" maxlength="180" required value="${esc(d.title)}"></label>
 <label>Author (optional)<input name="author" maxlength="150" value="${esc(d.author)}"></label>
 <label>Reading to discuss<input name="reading" maxlength="200" required value="${esc(d.reading)}" placeholder="e.g. Chapter 1 or pages 1–20"></label>
 <label>When / where (optional)<input name="meeting" maxlength="160" value="${esc(d.meeting)}"></label>
 <label>Discussion question (optional)<textarea name="question" rows="3" maxlength="400">${esc(d.question)}</textarea></label>
 <p class="ds-hint">Only what you type here will appear. Do not include private prayer requests, personal study notes or copied copyrighted passages. The draft is temporary and is not stored or synced.</p>
 <button class="btn primary" type="submit">Preview invitation</button></form>
 ${invitePreview?`<div class="study-invite-preview"><h3>Review before sharing</h3><textarea id="book-discussion-preview" readonly rows="10" aria-label="Invitation preview">${esc(invitePreview)}</textarea>
 <div class="study-actions"><button class="btn primary" type="button" data-study="share-invite">Share invitation</button><button class="btn secondary" type="button" data-study="copy-invite">Copy invitation</button></div>
 <p id="book-discussion-status" role="status" aria-live="polite"></p></div>`:""}
 </section>`;
}
async function shareInvitation(native){
 if(!invitePreview)return;
 const field=document.getElementById("book-discussion-preview"),status=document.getElementById("book-discussion-status");
 if(native&&typeof navigator.share==="function"){
   try{await navigator.share({title:"Book discussion invitation",text:invitePreview});return;}
   catch(e){if(e?.name==="AbortError")return;}
 }
 try{await navigator.clipboard.writeText(invitePreview);if(status)status.textContent="Invitation copied.";}
 catch{field?.focus();field?.select();if(status)status.textContent="Select and copy the invitation using your device's copy command.";}
}
function menu(){
 if(bridge.snapshot().profileReady===false&&window.StewardFaithGuides){
   view="guides";window.StewardFaithGuides.open("");return window.StewardFaithGuides.render();
 }
 return '<section class="panel study-card"><h2>Choose what would help you</h2><p>Use these resources whenever you want. Your private and family worship routines stay unchanged.</p><div class="study-menu">'+
 (window.StewardStudyRhythm?'<button type="button" class="more-option" data-study="open" data-view="rhythm"><span aria-hidden="true">↗</span><span><strong>'+ (window.StewardStudyRhythm.last()?"Continue your Scripture study":"Guided Scripture study")+'</strong><small>'+esc(window.StewardStudyRhythm.last()?.ref||"Read, reflect, compare original sources and return at your own pace.")+'</small></span><b aria-hidden="true">›</b></button>':'')+
 '<button type="button" class="more-option" data-study="open" data-view="guides"><span aria-hidden="true">✦</span><span><strong>Start with the faith</strong><small>Explore Christianity, Christian foundations and Reformed Baptist beliefs.</small></span><b aria-hidden="true">›</b></button>'+
 '<button type="button" class="more-option" data-study="open" data-view="catechism"><span aria-hidden="true">?</span><span><strong>Personal catechism</strong><small>Learn Christian beliefs through questions and answers.</small></span><b aria-hidden="true">›</b></button>'+
 '<button type="button" class="more-option" data-study="open" data-view="memory"><span aria-hidden="true">✦</span><span><strong>Scripture memory</strong><small>Save passages and practice recalling them.</small></span><b aria-hidden="true">›</b></button>'+
 '<button type="button" class="more-option" data-study="open" data-view="invite"><span aria-hidden="true">↗</span><span><strong>Book discussion invitation</strong><small>Invite friends to read and discuss a book together.</small></span><b aria-hidden="true">›</b></button>'+
 '</div></section>';
}
function render(preserveDetails=true){
 if(!visible())return;
 const wasOpen=preserveDetails?Array.from(root.querySelectorAll?.("details[id][open]")||[]).map(x=>x.id):[];
 if(bridge.snapshot().profileReady===false&&view!=="guides"){view="guides";window.StewardFaithGuides?.open?.("");}
 root.innerHTML=view===""?menu():(bridge.snapshot().profileReady===false?"":'<button type="button" class="btn text" data-study="home">← Study resources</button>')+
 (view==='rhythm'?window.StewardStudyRhythm?.render?.()||'<p>Study guide unavailable. Reload Steward online.</p>':view==='guides'?window.StewardFaithGuides?.render?.()||'<p>Faith guides are unavailable. Reload Steward online.</p>':view==='memory'?scriptureMemory():view==='invite'?bookDiscussion():personalCatechism());
 for(const id of wasOpen){const node=document.getElementById(id);if(node)node.open=true;}
}
function question(n){
 if(!Number.isInteger(n)||n<1||n>114)return;
 bridge.updateDiscipleship(d=>{d.personalCatechism.current=n;});render(false);
}
root.addEventListener("click",event=>{
 const b=event.target.closest("[data-study]");if(!b)return;
 const a=b.dataset.study;
 if(a==="home"){view="";render();return;}
 if(a==="open"&&["catechism","memory","invite","guides","rhythm"].includes(b.dataset.view)){view=b.dataset.view;if(view==="guides")window.StewardFaithGuides?.open?.("");if(view==="rhythm")window.StewardStudyRhythm?.start?.();render(false);return;}
 if(a==="retry"){attempted=false;error="";render();return;}
 if(a==="question"){question(Number(b.dataset.number));return;}
 if(a==="retry-bible"){bibleError="";render();return;}
 if(a==="share-invite"||a==="copy-invite"){shareInvitation(a==="share-invite");return;}
 const verse=state().memoryVerses?.find(v=>v.id===b.dataset.id);
 if(!verse)return;
 if(a==="read-memory"){window.StewardBible?.open?.(verse.reference);return;}
 if(a==="memory-status"&&["learning","review","recite"].includes(b.dataset.status)){
   bridge.updateDiscipleship(d=>{const v=d.memoryVerses.find(x=>x.id===verse.id);if(v){v.status=b.dataset.status;v.updatedAt=now();}});render();
 }
 if(a==="remove-memory"&&window.confirm("Remove this saved memory reference?")){
   bridge.updateDiscipleship(d=>{d.memoryVerses=d.memoryVerses.filter(v=>v.id!==verse.id);});render();
 }
});
root.addEventListener("submit",event=>{
 const form=event.target;
 if(!["personal-catechism-jump","personal-catechism-save","memory-add-form","book-discussion-form"].includes(form.id))return;
 event.preventDefault();const fd=new FormData(form);
 if(form.id==="book-discussion-form"){
   const limits={title:180,author:150,reading:200,meeting:160,question:400};
   inviteDraft=Object.fromEntries(Object.entries(limits).map(([key,n])=>[key,String(fd.get(key)||"").trim().slice(0,n)]));
   invitePreview=invitationText(inviteDraft);
   if(!invitePreview){notice("Enter a book title and reading assignment.");return;}
   render();return;
 }
 if(form.id==="memory-add-form"){
   const reference=memoryReference(fd.get("book"),fd.get("chapter"),fd.get("from"),fd.get("to"));
   if(!reference){notice("Check the book, chapter and verse range.");return;}
   const entries=state().memoryVerses||[];
   if(entries.some(v=>v.reference===reference)){notice("This passage is already saved.");return;}
   if(entries.length>=60){notice("Remove an old memory reference before adding another.");return;}
   const id="mem-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
   if(bridge.updateDiscipleship(d=>{d.memoryVerses.push({id,reference,status:"learning",updatedAt:now()});}))notice("Memory passage saved.");
   render();return;
 }
 if(form.id==="personal-catechism-jump"){question(Number(fd.get("question")));return;}
 const n=state().personalCatechism.current,stat=String(fd.get("status")||"learning"),note=String(fd.get("note")||"").slice(0,600);
 if(bridge.updateDiscipleship(d=>{d.personalCatechism.states[n]={status:stat,note,updatedAt:now()};}))notice("Personal study notes saved.");
 render();
});
root.addEventListener("input",event=>{
 if(event.target.closest?.("#book-discussion-form")){
   const key=event.target.name;
   if(Object.hasOwn(inviteDraft,key))inviteDraft[key]=event.target.value;
   if(invitePreview){invitePreview="";root.querySelector?.(".study-invite-preview")?.remove();}
 }
});
window.addEventListener("steward:data-updated",()=>{inviteDraft={title:"",author:"",reading:"",meeting:"",question:""};invitePreview="";if(view!=="guides")view="";if(visible())render();});
window.StewardPersonalStudy=Object.freeze({render,isRhythmOpen:()=>visible()&&view==="rhythm",showMenu(){view="";render(false);},openRhythm(ref="",mode="personal"){if(!window.StewardStudyRhythm)return false;view="rhythm";window.StewardStudyRhythm.start(ref,mode);bridge.openGuideTab?.("study");render(false);return true;},openGuide(id){view="guides";window.StewardFaithGuides?.open?.(id);render(false);}});
render();
})();
