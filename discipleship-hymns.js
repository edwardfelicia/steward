/* Family hymn learning. One chosen hymn at a time, advanced intentionally. */
(function(){
"use strict";
const bridge=window.StewardBridge,root=document.getElementById("worship-content");
if(!bridge?.updateDiscipleship||!root)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stamp=()=>new Date().toISOString(),snap=()=>bridge.snapshot().discipleship;
const notice=s=>bridge.notice?.(s);
const starters=[
 {id:"hymn-holy-holy-holy",title:"Holy, Holy, Holy! Lord God Almighty!",author:"Reginald Heber",tune:"NICAEA"},
 {id:"hymn-come-thou-fount",title:"Come, Thou Fount of Every Blessing",author:"Robert Robinson",tune:"NETTLETON"},
 {id:"hymn-amazing-grace",title:"Amazing Grace",author:"John Newton",tune:"NEW BRITAIN"},
 {id:"hymn-when-i-survey",title:"When I Survey the Wondrous Cross",author:"Isaac Watts",tune:"HAMBURG / ROCKINGHAM"},
 {id:"hymn-rock-of-ages",title:"Rock of Ages, Cleft for Me",author:"Augustus M. Toplady",tune:"TOPLADY"},
 {id:"hymn-all-hail",title:"All Hail the Power of Jesus' Name",author:"Edward Perronet",tune:"CORONATION"},
 {id:"hymn-a-mighty-fortress",title:"A Mighty Fortress Is Our God",author:"Martin Luther",tune:"EIN FESTE BURG"},
 {id:"hymn-be-thou-my-vision",title:"Be Thou My Vision",author:"Ancient Irish text; English versification varies",tune:"SLANE"}
];
const statuses={introduced:"Introduced",learning:"Learning",comfortable:"Comfortable",review:"Review later"};
const hymns=()=>starters.concat(snap().hymns.custom);
function hymn(){
 const d=snap();if(!d.modules.hymn)return "";
 const current=hymns().find(x=>x.id===d.hymns.currentId);
 const status=d.hymns.states[current?.id]?.status||"introduced";
 const month=new Date().toLocaleDateString("en-PH",{month:"long",year:"numeric"});
 const link=current?.sourceUrl||"https://hymnary.org/search?qu="+encodeURIComponent(current?.title||"hymn");
 return `<section class="worship-card ds-hymns" aria-label="Family hymn">
   <span class="worship-eyebrow">FAMILY WORSHIP · HYMN</span>
   <h2>Sing and learn together.</h2><p>One hymn at a time. Repeat it until you're ready to choose another.</p>
   ${current?`<div class="ds-callout"><span class="ds-status">OUR HYMN · ${esc(d.hymns.month||"Selected without a month")}</span>
       <strong>${esc(current.title)}</strong>
       <p>${esc(current.author)} · Tune: ${esc(current.tune||"Not recorded")}</p>
       <a class="worship-link" target="_blank" rel="noopener noreferrer" href="${esc(link)}">Find lawful lyrics / audio ↗</a>
       <p class="ds-hint">Links are for reference. Steward does not copy copyrighted hymn arrangements or lyrics.</p></div>
       <div class="ds-choice">${Object.entries(statuses).map(([key,label])=>`<button type="button"
         class="btn secondary" aria-pressed="${status===key}" data-hymn="status" data-value="${key}">${esc(label)}</button>`).join("")}</div>`:
       '<p class="ds-empty">Choose a hymn below. Nothing will advance automatically.</p>'}
   <details class="ds-detail" id="ds-hymn-choose"><summary>Choose this month's hymn</summary>
     <form id="ds-hymn-select" class="ds-form">
       <label>Hymn<select name="id" required>
         <option value="">Select one hymn</option>${hymns().map(x=>`<option value="${esc(x.id)}"
            ${x.id===current?.id?"selected":""}>${esc(x.title)}</option>`).join("")}</select></label>
       <p class="ds-hint">Setting a hymn intentionally replaces the current selection; the earlier month is kept in history.</p>
       <button type="submit" class="btn primary">Use this hymn</button>
     </form>
   </details>
   <details class="ds-detail" id="ds-hymn-custom"><summary>Add our own hymn</summary>
     <form id="ds-hymn-add" class="ds-form">
       <label>Title<input required name="title" maxlength="120" placeholder="Hymn title"></label>
       <div class="ds-pair"><label>Author<input name="author" maxlength="100"></label>
         <label>Tune<input name="tune" maxlength="100"></label></div>
       <label>Licensed source link (optional)<input name="sourceUrl" maxlength="400" type="url" placeholder="https://"></label>
       <label>Copyright / rights note (optional)<input name="rights" maxlength="100"></label>
       <button class="btn secondary" type="submit">Add to my hymns</button>
     </form></details>
   ${d.hymns.history.length?`<details class="ds-detail" id="ds-hymn-history"><summary>Earlier hymn selections</summary>
     ${d.hymns.history.slice(-12).reverse().map(x=>`<p class="ds-hint">${esc(x.month)} · ${esc(hymns().find(h=>h.id===x.id)?.title||x.id)}</p>`).join("")}
   </details>`:""}
 </section>`;
}
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-hymn]");if(!button)return;
 if(button.dataset.hymn!=="status")return;
 const key=button.dataset.value,d=snap(),id=d.hymns.currentId;
 if(!id||!Object.hasOwn(statuses,key))return;
 bridge.updateDiscipleship(state=>{
   state.hymns.states[id]={status:key,updatedAt:stamp()};
 });
 notice("Hymn learning state saved.");
});
root.addEventListener("submit",event=>{
 if(!["ds-hymn-select","ds-hymn-add"].includes(event.target.id))return;
 event.preventDefault();
 const fd=new FormData(event.target),d=snap();
 if(event.target.id==="ds-hymn-select"){
   const selected=String(fd.get("id")||"");
   if(!hymns().some(x=>x.id===selected))return;
   if(selected!==d.hymns.currentId&&!window.confirm("Choose this hymn as our current family hymn? The earlier selection stays in history."))return;
   bridge.updateDiscipleship(s=>{
     if(s.hymns.currentId&&s.hymns.currentId!==selected){
       s.hymns.history.push({month:s.hymns.month||bridge.dayKey().slice(0,7),id:s.hymns.currentId});
     }
     s.hymns.currentId=selected;s.hymns.month=bridge.dayKey().slice(0,7);
     s.hymns.states[selected] ||= {status:"introduced",updatedAt:stamp()};
   });
   notice("Family hymn selected.");return;
 }
 const title=String(fd.get("title")||"").trim().slice(0,120);
 if(!title||d.hymns.custom.length>=60){notice("Enter a title, or review the custom hymn limit.");return;}
 const url=String(fd.get("sourceUrl")||"").trim();
 if(url&&!/^https:\/\//i.test(url)){notice("Use an HTTPS source link.");return;}
 const id="hymn-custom-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
 bridge.updateDiscipleship(s=>s.hymns.custom.push({id,title,
   author:String(fd.get("author")||"").slice(0,100),tune:String(fd.get("tune")||"").slice(0,100),
   sourceUrl:url.slice(0,400),rights:String(fd.get("rights")||"").slice(0,100)}));
 notice("Hymn saved. Choose it from the current hymn list.");
});
Object.assign(window.StewardDiscipleship||{}, {hymn});
})();
