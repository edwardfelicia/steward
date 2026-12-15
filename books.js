/* Steward Books: physical book reading plans, optional AI prompt and confirmed import. */
(function stewardBooks(){
  "use strict";
  const bridge=window.StewardBridge;
  const root=document.getElementById("books-root");
  if(!root||!bridge?.updateBooks)return;
  let selectedId=null;
  let preview=null;
  const schedule=window.StewardBookSchedule;
  const currentDay=()=>bridge.dayKey?.()||new Date().toISOString().slice(0,10);
  const weekdays=[["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6]];
  const readableDate=key=>key||"your next reading day";
  const currentReading=book=>schedule?.dueSession(book,currentDay(),true) ||
    schedule?.nextSession(book,currentDay()) || null;
  const progressOf=(book,session)=>schedule?.percentage(book,session)||0;
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const books=()=>bridge.snapshot().books||[];
  const selected=()=>books().find(b=>b.id===selectedId)||books()[0]||null;
  const notice=message=>bridge.notice?.(message);
  const stamp=()=>new Date().toISOString();
  const makeId=prefix=>prefix+"-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9);
  const cleanPage=value=>{
    if(value==null||value==="")return null;
    const n=Number(value);
    return Number.isInteger(n)&&n>0&&n<100001?n:null;
  };
  async function copyText(text){
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}}catch{}
    const area=document.createElement("textarea");
    area.value=text;area.style.position="fixed";area.style.left="-10000px";
    document.body.append(area);area.select();
    const okay=document.execCommand("copy");area.remove();
    return okay;
  }
  function aiPrompt(book){
    const days=(schedule?.daysOf(book)||[1,2,3,4,5]).map(day=>
      ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day]).join(", ");
    return `Build a practical, chapter-aware reading plan for my book for use inside Steward.

Book title: ${book.title}
Author: ${book.author||"Not supplied"}
Edition: ${book.edition||"Not supplied"}
Total printed pages: ${book.totalPages||"Unknown"}
Starting date: ${book.startDate||currentDay()}
My reading days: ${days}
Table of contents / supplied page references:
${book.toc||"Not supplied"}

Return ordered, manageable reading SESSIONS. Steward calculates the actual days
from the start date and weekdays I set in Books. Do not set rigid deadlines;
unfinished sessions carry forward until I explicitly finish them.
Only include supplied or verifiable chapter names and page ranges.
Never invent page numbers, chapter titles, EPUB section indexes or copyrighted text.
If a value is unknown use null (or empty string for a chapter label).
Keep sessions meaningful and suited for opening ONLY that session in the reader.
For PDFs, precise pageStart and pageEnd matter when known.
For EPUBs, numbered epubStart and epubEnd may ONLY be specified if I explicitly
provide verified section indexes. Otherwise leave them null; I can map them
inside Steward using the actual uploaded book.

Reply with JSON in a fenced code block, without commentary inside the JSON:
{
  "schemaVersion": 2,
  "bookTitle": "${book.title.replace(/"/g,"'")}",
  "planTitle": "My reading plan",
  "sessions": [
    {
      "id": "session-1", "order": 1, "label": "Read first assigned section",
      "chapterStart": "", "chapterEnd": "",
      "pageStart": null, "pageEnd": null,
      "epubStart": null, "epubEnd": null, "notes": ""
    }
  ]
}
The goal is one scheduled session at a time, readable on my phone, with a
progress bar that lets me stop and continue another day. Don't invent content.`;
  }
  function parseImport(raw,book){
    let payload;
    const text=String(raw||"").trim();
    if(!text||text.length>200000)throw new Error("AI result must be plain text under 200 KB.");
    const fenced=text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const sample=fenced?fenced[1]:text;
    try{payload=JSON.parse(sample);}catch{
      const start=sample.indexOf("{"),end=sample.lastIndexOf("}");
      if(start>=0&&end>start)try{payload=JSON.parse(sample.slice(start,end+1));}catch{}
    }
    if(!payload){
      const lines=sample.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
      const sessions=lines.map(line=>{
        const m=line.match(/^(?:session\s*\d+\s*[:.\-]|\d+[.)])\s*(.+)$/i);
        if(!m)return null;
        const pages=m[1].match(/(?:pages?|pp?\.?)[\s:]*(\d+)\s*[-–]\s*(\d+)/i);
        return {label:m[1].slice(0,200),
          pageStart:pages?Number(pages[1]):null,pageEnd:pages?Number(pages[2]):null};
      }).filter(Boolean);
      if(!sessions.length)throw new Error("No usable JSON or numbered reading sessions were found.");
      payload={planTitle:"Imported reading plan",sessions};
    }
    if(!Array.isArray(payload.sessions)||!payload.sessions.length||payload.sessions.length>250)
      throw new Error("The plan needs between 1 and 250 ordered reading sessions.");
    const warnings=[],sessions=[],used=new Set();
    for(let i=0;i<payload.sessions.length;i++){
      const entry=payload.sessions[i];
      if(!entry||typeof entry!=="object")throw new Error("Session "+(i+1)+" is invalid.");
      const label=String(entry.label||entry.title||"").trim().slice(0,200);
      if(!label)throw new Error("Session "+(i+1)+" has no label.");
      const id=/^[a-zA-Z0-9_-]{1,80}$/.test(entry.id||"")?entry.id:"session-"+(i+1);
      if(used.has(id))throw new Error("Duplicate session ID: "+id);
      used.add(id);
      const pageStart=cleanPage(entry.pageStart),pageEnd=cleanPage(entry.pageEnd);
      if(entry.pageStart!=null&&entry.pageStart!==""&&pageStart==null)warnings.push("Session "+(i+1)+": invalid starting page was omitted.");
      if(entry.pageEnd!=null&&entry.pageEnd!==""&&pageEnd==null)warnings.push("Session "+(i+1)+": invalid ending page was omitted.");
      if(pageStart&&pageEnd&&pageEnd<pageStart)throw new Error("Session "+(i+1)+": ending page is before the starting page.");
      if(book.totalPages && (pageStart>book.totalPages||pageEnd>book.totalPages))
        throw new Error("Session "+(i+1)+": page exceeds the book's "+book.totalPages+" pages.");
      const epubStart=cleanPage(entry.epubStart),epubEnd=cleanPage(entry.epubEnd);
      if(epubStart&&epubEnd&&epubEnd<epubStart)
        throw new Error("Session "+(i+1)+": EPUB end section is before the start.");
      const dueDate=schedule?.validKey(entry.dueDate)?entry.dueDate:"";
      if(entry.dueDate&&!dueDate)warnings.push("Session "+(i+1)+": invalid due date omitted.");
      sessions.push({id,order:i+1,label,pageStart,pageEnd,
        epubStart,epubEnd,dueDate,
        chapterStart:String(entry.chapterStart||"").slice(0,100),
        chapterEnd:String(entry.chapterEnd||"").slice(0,100),
        notes:String(entry.notes||"").slice(0,500)});
    }
    if(payload.bookTitle && String(payload.bookTitle).trim().toLowerCase()!==book.title.toLowerCase())
      warnings.push("AI result names a different book. Confirm before applying.");
    if(!sessions.some(x=>x.pageStart||x.pageEnd))
      warnings.push("No page ranges supplied. You'll track by reading session instead.");
    return {bookId:book.id,title:String(payload.planTitle||"Imported reading plan").trim().slice(0,120),sessions,warnings};
  }
  function nextSession(book){
    return schedule?.nextSession(book,currentDay())?.session ||
      book.plan.sessions.find(s=>!book.completed[s.id])||null;
  }
  function readingStatus(book){
    const all=book.plan.sessions.length,done=book.plan.sessions.filter(s=>book.completed[s.id]).length;
    return all?`${done} of ${all} sessions read`:"No reading plan yet";
  }
  function renderBook(book){
    const current=nextSession(book),all=book.plan.sessions,done=all.length-all.filter(s=>!book.completed[s.id]).length;
    return `<section class="panel books-detail">
      <div class="section-top"><div><span class="eyebrow dark">${esc(book.type==="physical"?"PHYSICAL BOOK":"DIGITAL BOOK")}</span>
        <h2>${esc(book.title)}</h2><p>${esc(book.author||"Author not specified")}${book.edition?" · "+esc(book.edition):""}</p>
      </div><button type="button" class="btn text" data-book-action="delete">Remove book</button></div>
      <div class="books-progress">${esc(readingStatus(book))}${book.currentPage?" · Page "+book.currentPage:""}</div>
      ${current?`<div class="books-current"><span class="worship-eyebrow">NEXT READING</span>
        <h3>${esc(current.label)}</h3>
        ${current.pageStart?`<p>Pages ${current.pageStart}${current.pageEnd?"–"+current.pageEnd:""}</p>`:""}
        <button class="btn primary" type="button" data-book-action="mark" data-session="${esc(current.id)}">Mark session read ✓</button></div>`:
        all.length?`<div class="books-current"><strong>Plan complete.</strong><p>Review any session or start another plan when ready.</p></div>`:
        `<div class="books-current"><strong>No plan yet.</strong><p>Add a session manually or copy an AI prompt.</p></div>`}
      <details class="books-detail-toggle"><summary>Reading sessions (${done}/${all.length})</summary>
        <div class="books-sessions">${all.map(session=>`<div class="books-session">
          <span>${book.completed[session.id]?"✓":"○"} ${esc(session.label)}</span>
          <button type="button" class="btn text" data-book-action="${book.completed[session.id]?"undo":"mark"}"
            data-session="${esc(session.id)}">${book.completed[session.id]?"Undo":"Mark read"}</button>
        </div>`).join("")||"<p>No sessions added.</p>"}</div>
      </details>
      <details class="books-detail-toggle"><summary>Add a reading session manually</summary>
        <form id="books-session-form" class="books-stack">
          <label>Session or chapter title<input type="text" name="label" maxlength="200" placeholder="Chapter 1 or pages 1–20" required></label>
          <label>From page (optional)<input type="number" name="from" min="1" max="100000"></label>
          <label>To page (optional)<input type="number" name="to" min="1" max="100000"></label>
          <button class="btn secondary" type="submit">Add session</button>
        </form>
      </details>
      <details class="books-detail-toggle"><summary>Reading notes and current page</summary>
        <form id="books-progress-form" class="books-stack">
          <label>Page reached <input type="number" name="page" min="0" max="100000" value="${book.currentPage||0}"></label>
          <label>Private note <textarea name="note" maxlength="2000" rows="3">${esc(book.note)}</textarea></label>
          <button class="btn secondary" type="submit">Save my place</button>
        </form>
      </details>
      <details class="books-detail-toggle" open><summary>Generate or import reading plan with AI</summary>
        <p class="books-hint">Copy a prompt for ChatGPT or Claude. AI isn't called from Steward and no private text is sent automatically.</p>
        <button type="button" class="btn secondary" data-book-action="prompt">Copy AI reading-plan prompt</button>
        <label for="books-import-text">Paste the AI result (JSON or numbered sessions)</label>
        <textarea id="books-import-text" rows="5" placeholder="Paste JSON or numbered sessions here…"></textarea>
        <div class="worship-actions">
          <button type="button" class="btn secondary" data-book-action="preview">Preview plan</button>
          <label class="btn secondary books-file-button">Upload .json, .txt or .md
            <input type="file" id="books-plan-file" accept=".json,.txt,.md,text/plain,application/json" hidden></label>
        </div>
        <div id="books-import-preview" aria-live="polite">${preview?.bookId===book.id?previewHtml(preview):""}</div>
      </details>
      ${window.StewardBookFiles?.renderControls?.(book)||""}
    </section>`;
  }
  function previewHtml(item){
    return `<div class="books-preview"><h3>${esc(item.title)}</h3><p>${item.sessions.length} proposed sessions</p>
      ${item.warnings.map(w=>`<p class="books-warning">⚠ ${esc(w)}</p>`).join("")}
      <ol>${item.sessions.slice(0,8).map(s=>`<li>${esc(s.label)}${s.pageStart?" · pp. "+s.pageStart+(s.pageEnd?"–"+s.pageEnd:""):""}</li>`).join("")}</ol>
      ${item.sessions.length>8?"… plus "+(item.sessions.length-8)+" more.":""}
      <p>Nothing will change until you confirm. Existing completed sessions are preserved when IDs and labels match.</p>
      <button type="button" class="btn primary" data-book-action="apply">Confirm and update plan</button></div>`;
  }
  function render(){
    const list=books();
    if(!list.some(x=>x.id===selectedId))selectedId=list[0]?.id||null;
    root.innerHTML=`<section class="panel books-list">
      <div class="section-top"><div><h2>Your books</h2><p>Pick up where you left off. A plan is helpful, never a quota.</p></div></div>
      <div class="books-pills">${list.map(b=>`<button class="books-pill ${b.id===selectedId?"chosen":""}"
        type="button" data-book-action="select" data-id="${esc(b.id)}">${esc(b.title)}<small>${esc(readingStatus(b))}</small></button>`).join("")||"<p>No books added yet.</p>"}</div>
      <details class="books-detail-toggle" ${!list.length?"open":""}><summary>+ Add book</summary>
        <form id="books-add-form" class="books-stack">
          <label>Title<input type="text" name="title" maxlength="180" required placeholder="Book title"></label>
          <label>Author<input type="text" name="author" maxlength="150"></label>
          <label>Format<select name="type"><option value="physical">Physical book</option><option value="epub">EPUB digital book</option><option value="pdf">PDF digital book</option></select></label>
          <label>Edition (optional)<input type="text" name="edition" maxlength="100"></label>
          <label>Total pages (optional)<input type="number" min="1" max="100000" name="totalPages"></label>
          <label>Reading days per week <select name="daysPerWeek">${[1,2,3,4,5,6,7].map(n=>`<option value="${n}" ${n===5?"selected":""}>${n} ${n===1?"day":"days"}</option>`).join("")}</select></label>
          <label>Table of contents (optional)<textarea name="toc" rows="3" maxlength="5000" placeholder="List the chapter names and pages you know"></textarea></label>
          <button class="btn primary" type="submit">Add to my library</button>
        </form>
      </details>
    </section>
    ${selected()?renderBook(selected()):""}`;
  }
  function modify(fn){
    const okay=bridge.updateBooks(fn);
    if(!okay)notice("Library update was not saved. Consider exporting a backup.");
    return okay;
  }
  async function action(event){
    const button=event.target.closest("[data-book-action]");
    if(!button)return;
    const kind=button.dataset.bookAction;
    if(kind==="select"){selectedId=button.dataset.id;preview=null;render();return;}
    const book=selected();
    if(!book)return;
    if(kind==="prompt"){
      const okay=await copyText(aiPrompt(book));
      notice(okay?"AI prompt copied. Paste it into your preferred AI.":"Copy failed; select the prompt in a supported browser.");
    }else if(kind==="preview"){
      try{preview=parseImport(document.getElementById("books-import-text")?.value,book);render();}
      catch(e){notice(e.message);}
    }else if(kind==="apply"&&preview?.bookId===book.id){
      if(!window.confirm("Apply "+preview.sessions.length+" reading sessions to "+book.title+"? Existing plan sessions will be replaced. Historic completed sessions remain in your reading history."))return;
      const proposed=preview;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        const old=new Map(b.plan.sessions.map(x=>[x.id,x]));
        const kept={};
        for(const item of proposed.sessions){
          if(b.completed[item.id]&&old.get(item.id)?.label===item.label)
            kept[item.id]=b.completed[item.id];
        }
        for(const session of b.plan.sessions){
          if(b.completed[session.id]&&!kept[session.id]){
            b.history.push({id:session.id,label:session.label,at:b.completed[session.id],kind:"past-plan-read"});
          }
        }
        b.history=b.history.slice(-350);
        b.plan={title:proposed.title,sessions:proposed.sessions};
        b.planVersion=(b.planVersion||1)+1;
        b.completed=kept;b.updatedAt=stamp();
      });
      preview=null;render();notice("Reading plan applied.");
    }else if(kind==="mark"||kind==="undo"){
      const id=button.dataset.session;
      const s=book.plan.sessions.find(x=>x.id===id);if(!s)return;
      if(kind==="mark"&&!window.confirm("Mark “"+s.label+"” as read?"))return;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        if(kind==="undo")delete b.completed[id];
        else {
          b.completed[id]=stamp();
          if(s.pageEnd)b.currentPage=Math.max(b.currentPage||0,s.pageEnd);
        }
        b.updatedAt=stamp();
      });
      render();notice(kind==="mark"?"Reading marked. You can undo it.":"Reading checkmark removed.");
    }else if(kind==="delete"){
      if(!window.confirm("Remove this book and its reading history? Export your backup first if needed."))return;
      modify(all=>{const index=all.findIndex(x=>x.id===book.id);if(index>=0)all.splice(index,1);});
      Promise.resolve(window.StewardBookFiles?.remove?.(book.id)).catch(()=>{});
      selectedId=null;preview=null;render();notice("Book removed.");
    }
  }
  function submit(event){
    const form=event.target;
    if(!["books-add-form","books-session-form","books-progress-form"].includes(form.id))return;
    event.preventDefault();
    const fd=new FormData(form),book=selected();
    if(form.id==="books-add-form"){
      const title=String(fd.get("title")||"").trim().slice(0,180);
      if(!title)return;
      if(books().length>=35){notice("Library currently supports up to 35 books.");return;}
      const newId=makeId("book");
      if(modify(all=>all.push({id:newId,title,author:String(fd.get("author")||"").trim(),
        edition:String(fd.get("edition")||"").trim(),type:String(fd.get("type")||"physical"),
        totalPages:cleanPage(fd.get("totalPages")),toc:String(fd.get("toc")||""),
        daysPerWeek:Number(fd.get("daysPerWeek"))||5,
        plan:{title:"",sessions:[]},planVersion:1,completed:{},history:[],currentPage:0,updatedAt:stamp()}))){
        selectedId=newId;preview=null;render();notice("Book added.");
      }
      return;
    }
    if(!book)return;
    if(form.id==="books-session-form"){
      const label=String(fd.get("label")||"").trim().slice(0,200);
      const pageStart=cleanPage(fd.get("from")),pageEnd=cleanPage(fd.get("to"));
      if(!label||pageStart&&pageEnd&&pageEnd<pageStart){notice("Check your session name and page range.");return;}
      if(book.totalPages&&(pageStart>book.totalPages||pageEnd>book.totalPages)){
        notice("Page range exceeds the total pages recorded for the book.");return;
      }
      if(book.plan.sessions.length>=250){notice("Maximum 250 sessions per plan.");return;}
      modify(all=>{
        const b=all.find(x=>x.id===book.id);
        b.plan.sessions.push({id:makeId("session"),order:b.plan.sessions.length+1,label,
          chapterStart:"",chapterEnd:"",pageStart,pageEnd,notes:""});
        b.plan.title ||= "My reading plan";b.updatedAt=stamp();
      });
      render();notice("Reading session added.");
    }else if(form.id==="books-progress-form"){
      const page=Number(fd.get("page")||0);
      if(!Number.isInteger(page)||page<0||page>100000||(book.totalPages&&page>book.totalPages)){
        notice("Enter a valid page number.");return;
      }
      modify(all=>{
        const b=all.find(x=>x.id===book.id);
        b.currentPage=page;b.note=String(fd.get("note")||"").slice(0,2000);b.updatedAt=stamp();
      });
      render();notice("Reading place saved.");
    }
  }
  async function fileChanged(event){
    if(event.target?.id!=="books-plan-file")return;
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    const book=selected();if(!book)return;
    if(file.size>200000){notice("Plan file must be under 200 KB.");return;}
    if(!/\.(json|txt|md)$/i.test(file.name)){notice("Only .json, .txt or .md plans are supported.");return;}
    try{preview=parseImport(await file.text(),book);render();notice("AI reading-plan preview ready.");}
    catch(e){notice("Could not import plan: "+e.message);}
  }
  root.addEventListener("click",action);
  root.addEventListener("submit",submit);
  root.addEventListener("change",fileChanged);
  window.addEventListener("steward:books-updated",render);
  window.addEventListener("steward:data-updated",()=>{preview=null;render();});
  window.StewardBooks=Object.freeze({render,aiPrompt,parseImport});
  render();
})();
