(function(){
"use strict";
const root=document.getElementById("worship-content"),bridge=window.StewardBridge;
if(!root||!bridge?.updateDiscipleship)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state=()=>bridge.snapshot().discipleship,day=()=>bridge.dayKey();
const stamp=()=>new Date().toISOString();
const note=s=>bridge.notice?.(s);
let editing="",editingContext="";
const filters={private:"all",family:"all"};
const cats={self:"Myself",family:"Family",church:"Church",neighbor:"Neighbor",other:"Other"};
const allowed=(r,context)=>context==="private"||r.visibility==="family";
const logged=(r,context)=>Boolean(state().prayerLogs[context]?.[day()]?.[r.id]);
function prayerRow(r,context){
 const isDone=logged(r,context);
 return `<article class="ds-request"><div><strong>${esc(r.title)}</strong><small>${esc(cats[r.category])} · ${r.visibility==="private"?"Private only":"Family-safe"}</small></div>
   ${r.details?`<p>${esc(r.details)}</p>`:""}
   <div class="ds-actions">
     <button class="btn secondary" type="button" data-prayer="log" data-id="${esc(r.id)}" data-context="${context}">${isDone?"Undo prayed ✓":context==="private"?"Prayed privately today":"Prayed with family today"}</button>
     <button class="btn text" type="button" data-prayer="edit" data-context="${context}" data-id="${esc(r.id)}">Edit</button>
     <button class="btn text" type="button" data-prayer="follow" data-context="${context}" data-id="${esc(r.id)}">Follow up → Later</button>
     <button class="btn text" type="button" data-prayer="answer" data-context="${context}" data-id="${esc(r.id)}">Answered</button>
     <button class="btn text" type="button" data-prayer="archive" data-context="${context}" data-id="${esc(r.id)}">Archive</button>
   </div></article>`;
}
function prayer(context){
 const d=state();if(!d.modules.prayer)return "";
 const category=filters[context]||"all";
 const active=d.prayers.filter(r=>r.status==="active"&&allowed(r,context));
 const items=active.filter(r=>category==="all"||r.category===category);
 const history=d.prayers.filter(r=>r.status!=="active"&&allowed(r,context));
 const edit=editingContext===context?d.prayers.find(r=>r.id===editing&&allowed(r,context)):null;
 const visibility=edit?.visibility||(context==="family"?"family":"private");
 const options=Object.entries(cats).map(([key,label])=>`<option value="${key}" ${(edit?.category||"other")===key?"selected":""}>${esc(label)}</option>`).join("");
 return `<section class="worship-card ds-prayers" aria-label="Prayer requests">
   <span class="worship-eyebrow">${context==="private"?"PRIVATE":"FAMILY"} PRAYER</span>
   <h2>Bring people before God.</h2>
   <p>One request list. Your private and family prayer checkmarks are independent.</p>
   <details class="term-help" id="ds-prayer-filter-${context}" ${category!=="all"?"open":""}>
     <summary>Find requests by category${category!=="all"?" · "+esc(cats[category]):""}</summary>
     <label>Show active requests<select data-prayer-filter="${context}">
     ${[["all","All categories"],...Object.entries(cats)].map(([k,label])=>'<option value="'+k+'" '+(category===k?"selected":"")+'>'+esc(label)+'</option>').join("")}</select></label>
     <p class="ds-hint">Showing ${items.length} of ${active.length} active requests. Filtering never changes your prayer records.</p>
   </details>
   ${items.length?items.slice(0,3).map(r=>prayerRow(r,context)).join(""):'<p class="ds-hint">'+(active.length?'No active requests in this category. Choose All categories to see the rest.':'No active requests here. Add one when needed.')+'</p>'}
   ${items.length>3?`<details id="ds-prayer-more" class="ds-detail"><summary>${items.length-3} more requests</summary>${items.slice(3).map(r=>prayerRow(r,context)).join("")}</details>`:""}
   <details id="ds-prayer-form" class="ds-detail" ${edit?"open":""}>
     <summary>${edit?"Edit request":"+ Add request"}</summary>
     <form id="ds-prayer-form-fields" class="ds-form">
       <input type="hidden" name="requestId" value="${esc(edit?.id||"")}"><input type="hidden" name="prayerContext" value="${context}">
       <label>Who or what?<input name="title" maxlength="130" required value="${esc(edit?.title||"")}" placeholder="A person or request"></label>
       <label>Details (optional)<textarea name="details" maxlength="1200" rows="3">${esc(edit?.details||"")}</textarea></label>
       <div class="ds-pair"><label>Category<select name="category">${options}</select></label>
       <label>Visibility<select name="visibility">
         <option value="private" ${visibility==="private"?"selected":""}>Only in private worship</option>
         <option value="family" ${visibility==="family"?"selected":""}>Also in family worship</option>
       </select></label></div>
       <p class="ds-hint">Family-safe only changes what appears on your own Family Worship screen. It never shares a request to another account.</p>
       <div class="ds-actions"><button class="btn primary" type="submit">${edit?"Save changes":"Add request"}</button>
         ${edit?'<button type="button" class="btn text" data-prayer="cancel">Cancel</button>':""}</div>
     </form>
   </details>
   ${history.length?`<details id="ds-prayer-history" class="ds-detail"><summary>Answered and archived (${history.length})</summary>
     ${history.map(r=>`<div class="ds-request"><strong>${esc(r.title)}</strong>
        <small>${r.status==="answered"?"Answered":"Archived"}</small>
        ${r.answerNote?`<p>${esc(r.answerNote)}</p>`:""}
        <button class="btn text" type="button" data-prayer="restore" data-context="${context}" data-id="${esc(r.id)}">Restore to active</button></div>`).join("")}</details>`:""}
 </section>`;
}
function refresh(){window.StewardWorship?.refresh?.();}
root.addEventListener("change",event=>{
 const input=event.target.closest?.("[data-prayer-filter]");if(!input)return;
 const context=input.dataset.prayerFilter;
 if(!["private","family"].includes(context)||!(input.value==="all"||Object.hasOwn(cats,input.value)))return;
 filters[context]=input.value;refresh();
});
root.addEventListener("submit",event=>{
 if(event.target.id!=="ds-prayer-form-fields")return;
 event.preventDefault();
 const fd=new FormData(event.target);
 const title=String(fd.get("title")||"").trim().slice(0,130);
 if(!title)return;
 const requested=String(fd.get("requestId")||""),context=fd.get("prayerContext")==="family"?"family":"private";
 if(requested&&!state().prayers.some(r=>r.id===requested&&allowed(r,context)))return;
 if(!requested&&state().prayers.length>=125){note("Request limit reached. Archive old requests first.");return;}
 const key=requested||"pr-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
 const now=stamp();
 const ok=bridge.updateDiscipleship(d=>{
   const prev=d.prayers.find(r=>r.id===key);
   const r={id:key,title,details:String(fd.get("details")||"").trim().slice(0,1200),
     category:Object.hasOwn(cats,fd.get("category"))?fd.get("category"):"other",
     visibility:fd.get("visibility")==="family"?"family":"private",
     status:prev?.status||"active",answerNote:prev?.answerNote||"",
     createdAt:prev?.createdAt||now,updatedAt:now};
   if(prev)Object.assign(prev,r);else d.prayers.push(r);
   if(r.visibility==="private")
     for(const date of Object.keys(d.prayerLogs.family||{}))
       if(d.prayerLogs.family[date])delete d.prayerLogs.family[date][key];
 });
 if(ok){editing="";editingContext="";refresh();note("Prayer request saved.");}
});
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-prayer]");if(!button)return;
 const action=button.dataset.prayer,key=button.dataset.id;
 if(action==="cancel"){editing="";editingContext="";refresh();return;}
 const r=state().prayers.find(p=>p.id===key);if(!r)return;
 const context=button.dataset.context==="family"?"family":"private";
 if(!allowed(r,context))return;
 if(action==="edit"){editing=key;editingContext=context;refresh();return;}
 if(action==="follow"){
   const ok=bridge.addLater?.({title:"Follow up and pray: "+r.title,category:"ministry"});
   note(ok?"Added to Later.":"Could not save to Later.");return;
 }
 if(action==="log"){
   if(!allowed(r,context))return;
   bridge.updateDiscipleship(d=>{
     d.prayerLogs[context][day()] ||= {};
     if(d.prayerLogs[context][day()][key])delete d.prayerLogs[context][day()][key];
     else d.prayerLogs[context][day()][key]=stamp();
   });return;
 }
 if(action==="answer"){
   const answer=window.prompt("Optional: how was this prayer answered?","");
   if(answer===null||!window.confirm("Mark this request answered? You can restore it later."))return;
   bridge.updateDiscipleship(d=>{const x=d.prayers.find(p=>p.id===key);
     if(x){x.status="answered";x.answerNote=answer.slice(0,600);x.updatedAt=stamp();}});
   return;
 }
 if(action==="archive"&&!window.confirm("Archive this request? You can restore it later."))return;
 if(action==="archive"||action==="restore")
   bridge.updateDiscipleship(d=>{const x=d.prayers.find(p=>p.id===key);
     if(x){x.status=action==="archive"?"archived":"active";x.updatedAt=stamp();}});
});
window.StewardDiscipleship={...(window.StewardDiscipleship||{}),prayer,prayerLogged:logged};
})();
