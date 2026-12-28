/* Steward Books: physical book reading plans, optional AI prompt and confirmed import. */
(function stewardBooks(){
  "use strict";
  const bridge=window.StewardBridge;
  const root=document.getElementById("books-root");
  if(!root||!bridge?.updateBooks)return;
  let selectedId=null;
  try{selectedId=sessionStorage.getItem("steward.books.selected.v1")||null;}catch{}
  let preview=null;
  let preparedPrompt=null;
  let lastRenderedBookId=null,adminDismissed=false;
  function closeAdmin(){adminDismissed=true;for(const id of ['books-admin-details','books-library-add','books-switch-details','books-add-details']){const d=root.querySelector?.('#'+id);if(d){d.open=false;for(const child of d.querySelectorAll?.('details[open]')||[])child.open=false;}}}
  const schedule=window.StewardBookSchedule;
  const currentDay=()=>bridge.dayKey?.()||new Date().toISOString().slice(0,10);
  const weekdays=[["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6]];
  const readableDate=key=>key||"your next reading day";
  const currentReading=book=>schedule?.resumeSession(book,currentDay()) || null;
  const progressOf=(book,session)=>schedule?.percentage(book,session)||0;
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const books=()=>bridge.snapshot().books||[];
  const selected=()=>{const list=books();return list.find(b=>b.id===selectedId)||schedule?.recentBook(list)||list[0]||null;};
  const notice=message=>bridge.notice?.(message);
  const stamp=()=>new Date().toISOString();
  const noteReading=(book,sessionId="",at=stamp())=>{book.lastReadAt=at;book.lastReadSessionId=sessionId;};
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
  function aiPrompt(book,outline=null){
    const days=(schedule?.daysOf(book)||[1,2,3,4,5]).map(day=>
      ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day]).join(", ");
    if(book.type==="epub"&&outline?.units?.length){
      const structure=new Map((outline.sections||[]).map(s=>[s.spineIndex,s]));
      const outlineRows=outline.units.map(u=>{
        const section=structure.get(u.spineIndex)||{};
        const type=section.role==="omit"?"confirmed non-reading":
          section.role==="part"?"part heading":"reading / uncertain";
        const source=section.heading||section.tocTitle||"";
        return u.index+" | "+u.words+" words | EPUB section "+u.spineIndex+
          " | "+u.label+" | "+type+(source&&source!==u.label?" | "+source:"");
      }).join("\n");
      let firstExample={label:"First verified chapter",unitStart:1,unitEnd:Math.min(2,outline.units.length)};
      try{
        firstExample=window.StewardEpubOutline?.automaticPlan?.(outline)?.sessions?.[0]||firstExample;
      }catch{
        const eligible=outline.units.find(u=>structure.get(u.spineIndex)?.role!=="omit");
        if(eligible)firstExample={...firstExample,unitStart:eligible.index,
          unitEnd:eligible.index};
      }
      return `Please design a complete, realistic reading plan using ONLY the uploaded EPUB's
structural outline below. I will paste your JSON once into Steward. Steward will
automatically assign reading days and open ONLY those exact book units; it handles
the page-free EPUB mapping, so do not ask me to set page numbers or section ranges.

Book: ${book.title}
Author: ${book.author||outline.author||"Not supplied"}
EPUB source outline ID: ${outline.id}
Approximately ${outline.wordCount} readable words in ${outline.units.length} numbered units.
My planned start date: ${book.startDate||currentDay()}
My weekly reading days: ${days}

The outline was produced on my device from the EPUB. It contains only structural
headings, verified unit indices, approximate word counts and publisher section
metadata, NOT copyrighted body text. Every unit number is real. Different units
can belong to ONE chapter, and discussion questions may be separate units.

YOUR PLANNING RULES (in priority order):
1. Preserve the original order and all substantive reading, including introductions,
   prefaces, chapter conclusions, part headings and group discussion questions.
   If a chapter's questions are separate units, KEEP them with their chapter.
2. Omit only clearly identified non-reading sections such as a cover, title page,
   copyright, contents, dedication, author biography or advertised book list.
   An unlabeled "EPUB section N" is NOT evidence that it is non-reading.
   INCLUDE ambiguous units rather than guessing or dropping them.
3. Build balanced daily sessions by COMBINING consecutive short chapters.
   Target about 1,500–2,100 readable words per day, normally 800–2,500.
   Avoid a separate reading day for a 500–1,000-word chapter when it fits
   meaningfully with the next chapter. Aim for roughly total substantive words
   divided by 1,750 sessions, not one session per chapter.
4. Use chapter boundaries where possible; never break a chapter/question pair
   unless the whole chapter is too long to read in one reasonable day.
   A part heading belongs WITH the first chapter in that part, not alone.
   When necessary, use only adjacent verified unit indices for a chapter split.
5. Each session MUST be one continuous inclusive unit range. No overlap,
   duplication, reversal, invented page numbers, or silent omission inside ranges.
   Labels must use supplied heading names; if combining chapters, use first
   and last confirmed headings. Do not infer what the chapter teaches.
6. Notes must be factual and short. Give approximate session word count,
   and identify any intentionally omitted units and why. Never fabricate a
   chapter summary, passage, printed page number or content detail.
7. Before answering, check that all non-omitted units are covered exactly once,
   the session word counts are reasonably balanced and no tiny avoidable
   session was created. Steward handles the reading schedule automatically.

The following table may include "confirmed non-reading" roles inferred from
EPUB filename and navigation metadata. If metadata is missing, be conservative.
I want a usable JSON plan, not advice for manually mapping anything afterward.

VERIFIED EPUB OUTLINE:
Index | Approximate words | EPUB section | Heading | Source type | Publisher heading when available
${outlineRows}

IMPORTANT STRICT JSON REQUIREMENTS:
- Return valid JSON in ONE fenced code block labelled json and no explanation inside it.
- Exactly copy the outline ID: "${outline.id}".
- Create ordered sessions, each having unitStart and unitEnd as inclusive
  INTEGER unit indices from the list above. No overlaps or reversed ranges.
- Keep assigned unit ranges strictly ascending and cover every substantive unit.
  Omit clearly identified front/back matter only; record omissions in notes.
- At most 250 sessions. Give each a unique id like "session-1" and a clear,
  short human-readable label built only from supplied headings.
- Each session order must be its 1-based index, with contiguous ranges except
  between sections you explicitly omit as non-reading matter.
- Do not add due dates or reading weekdays to the JSON: Steward schedules them.
- Never guess EPUB section or print page numbers: Steward uses unit indices.

Use this exact structure, adapting values and number of sessions:
{
  "schemaVersion": 3,
  "outlineId": "${outline.id}",
  "bookTitle": ${JSON.stringify(book.title)},
  "planTitle": "My EPUB reading plan",
  "sessions": [
    {
      "id": "session-1", "order": 1,
      "label": ${JSON.stringify(firstExample.label)},
      "unitStart": ${firstExample.unitStart}, "unitEnd": ${firstExample.unitEnd},
      "notes": ""
    }
  ]
}
Steward will validate the outline ID and unit ranges, preview the schedule,
and automatically open only the assigned text when I read from Today. I will
mark each reading complete myself; unfinished readings carry forward.`;
    }
    return `Create a structured reading plan for my ${book.type==="pdf"?"PDF":"physical"} book.

Title: ${book.title}
Author: ${book.author||"Not supplied"}
Edition: ${book.edition||"Not supplied"}
Total pages: ${book.totalPages||"Unknown"}
Starting date: ${book.startDate||currentDay()}
My reading days: ${days}
Table of contents or supplied chapter names:
${book.toc||"Not supplied"}

Prepare ordered, realistic sessions with verified chapter names and page ranges.
DO NOT invent page ranges, chapter titles or copyrighted content. If page
ranges are unknown, use null. In Steward, unfinished sessions remain scheduled
until I mark them finished; it calculates weekdays automatically.
Return valid JSON in a fenced code block using this structure:
{
  "schemaVersion": 2, "bookTitle": ${JSON.stringify(book.title)},
  "planTitle": "My reading plan",
  "sessions": [
    {"id":"session-1","order":1,"label":"First reading",
     "chapterStart":"","chapterEnd":"","pageStart":null,"pageEnd":null,
     "epubStart":null,"epubEnd":null,"notes":""}
  ]
}
Use unique IDs and ascending session order. Do not copy copyrighted text.`;
  }
  function parseImport(raw,book,outline=null){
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
    let unitMappings=null;
    let unitCoverage=null;
    if(book.type==="epub"){
      if(!outline?.units?.length)
        throw new Error("Upload the EPUB on this device and copy its generated prompt first. No manual section mapping is needed.");
      if(payload.outlineId!==outline.id)
        throw new Error("This AI result is for a different EPUB outline. Copy the latest generated prompt and ask Claude again.");
      const checked=window.StewardEpubOutline?.validateSegments(payload.sessions,outline);
      if(!checked)throw new Error("The EPUB planner validation module is missing.");
      unitMappings=checked.normalized;
      unitCoverage=checked;
    }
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
      sessions.push({id,order:i+1,label,
        pageStart:unitMappings?null:pageStart,pageEnd:unitMappings?null:pageEnd,
        epubStart:unitMappings?null:epubStart,epubEnd:unitMappings?null:epubEnd,
        unitStart:unitMappings?.[i]?.unitStart||null,
        unitEnd:unitMappings?.[i]?.unitEnd||null,
        outlineId:unitMappings?outline.id:"",
        dueDate,
        chapterStart:String(entry.chapterStart||"").slice(0,100),
        chapterEnd:String(entry.chapterEnd||"").slice(0,100),
        notes:String(entry.notes||"").slice(0,500)});
    }
    if(payload.bookTitle && String(payload.bookTitle).trim().toLowerCase()!==book.title.toLowerCase())
      warnings.push("AI result names a different book. Confirm before applying.");
    if(unitCoverage?.omitted)
      warnings.push(unitCoverage.omitted+" EPUB units were not assigned. Check that they are only clearly identified non-reading matter.");
    if(!unitMappings&&!sessions.some(x=>x.pageStart||x.pageEnd))
      warnings.push("No page ranges supplied. You'll track by reading session instead.");
    return {bookId:book.id,title:String(payload.planTitle||"Imported reading plan").trim().slice(0,120),
      outlineId:unitMappings?outline.id:"",unitCount:outline?.units?.length||0,
      sessions,warnings};
  }
  function nextSession(book){
    return schedule?.nextSession(book,currentDay())?.session ||
      book.plan.sessions.find(s=>!book.completed[s.id])||null;
  }
  function readingStatus(book){
    const all=book.plan.sessions.length,done=book.plan.sessions.filter(s=>book.completed[s.id]).length;
    return all?`${done} of ${all} sessions read`:"No reading plan yet";
  }
  // Add completed sessions and any partial reading progress without changing saved data.
  function overallReadingProgress(book){
    const sessions=book.plan.sessions;
    if(!sessions.length)return 0;
    const earned=sessions.reduce((sum,session)=>{
      if(book.completed[session.id])return sum+1;
      const partial=Number(book.sessionProgress?.[session.id]?.percent);
      return sum+(Number.isFinite(partial)?Math.max(0,Math.min(99,partial))/100:0);
    },0);
    return sessions.every(s=>book.completed[s.id])?100:Math.min(99,Math.round(earned/sessions.length*100));
  }
  function libraryChoice(book){
    const overall=overallReadingProgress(book),chosen=book.id===selectedId;
    const searchable=[book.title,book.author,book.type,book.edition].filter(Boolean).join(' ').toLowerCase();
    return `<button class="books-pill books-choice ${chosen?'chosen':''}" type="button" data-book-action="select" data-id="${esc(book.id)}" data-book-search="${esc(searchable)}" aria-pressed="${chosen}"><span class="books-choice-top"><span class="books-choice-format" aria-hidden="true">${esc(book.type==='physical'?'PRINT':book.type.toUpperCase())}</span><span class="books-choice-selected">${chosen?'Selected ✓':'Choose →'}</span></span><span class="books-choice-title">${esc(book.title)}</span>${book.author?`<small class="books-choice-author">${esc(book.author)}</small>`:''}<span class="books-choice-reading"><span>${esc(readingStatus(book))}</span>${book.plan.sessions.length?`<strong>${overall}% read</strong>`:''}</span>${book.plan.sessions.length?`<span class="books-meter" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${overall}"><span style="width:${overall}%"></span></span>`:''}${book.type==='epub'?`<span class="books-audio-summary" data-book-audio-summary="${esc(book.id)}" hidden></span>`:''}</button>`;
  }
  function filterLibrary(){const input=root.querySelector?.('#books-library-search');if(!input)return;const q=input.value.trim().toLowerCase();let found=0;for(const row of root.querySelectorAll('[data-book-search]')){row.hidden=!!q&&!row.dataset.bookSearch.includes(q);if(!row.hidden)found++;}const empty=root.querySelector('#books-library-empty');if(empty)empty.hidden=found>0;}
  function renderBook(book){
    const entry=currentReading(book);
    const current=entry?.session||null, all=book.plan.sessions;
    const today=currentDay(),due=Boolean(entry?.date&&entry.date<=today);
    const progress=current?progressOf(book,current):0;
    const progressData=current?(book.sessionProgress?.[current.id]||{}):{};
    const done=all.filter(session=>book.completed[session.id]).length;
    const overall=overallReadingProgress(book);
    const days=new Set(schedule?.daysOf(book)||[]);
    return `<section class="panel books-detail">
      <div class="section-top"><div>
        <span class="eyebrow dark">${esc(book.type==="physical"?"PRINTED BOOK":book.type.toUpperCase()+" BOOK")}</span>
        <h2>${esc(book.title)}</h2>
        <p>${esc(book.author||"Author not specified")}${book.edition?" · "+esc(book.edition):""}</p>
      </div></div>
      ${book.type==='epub'?`<div class="books-audio-summary books-selected-audio" data-book-audio-summary="${esc(book.id)}" hidden></div><section class="books-audio-entry books-voice-card" data-book-voice-card="${esc(book.id)}" aria-label="Narration and audiobook preparation"><label class="audiobook-voice">Narration voice<select data-book-voice-picker aria-label="Book narration voice" disabled><option>Checking voices…</option></select></label><div class="books-voice-actions"><button type="button" class="btn secondary" data-book-voice-preview disabled>Preview voice</button><button type="button" class="btn primary" data-book-action="audiobook" data-book-audiobook="${esc(book.id)}">Prepare audiobook</button></div><button type="button" class="btn secondary" data-book-voice-download hidden>Download natural voices</button><p class="books-hint" data-book-voice-status role="status"></p></section>`:''}
      <div class="books-overall-progress">
        <div class="books-overall-caption"><span>${esc(readingStatus(book))}${book.currentPage?" · Page "+book.currentPage:""}</span><strong>${overall}%</strong></div>
        <div class="books-meter books-overall-meter" role="progressbar" aria-label="Overall book reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${overall}"><span style="width:${overall}%"></span></div>
      </div>

      ${current?`<div class="books-current" id="books-current-session">
        <div class="books-session-eyebrow">${due?(entry.carried?"CARRIED FORWARD · STILL YOUR NEXT READING":"SCHEDULED FOR TODAY"):
          "COMING UP · "+esc(readableDate(entry.date))}</div>
        <h3>${esc(current.label)}</h3>
        <p>${current.pageStart?"Pages "+current.pageStart+(current.pageEnd?"–"+current.pageEnd:""):
          current.chapterStart?esc(current.chapterStart)+(current.chapterEnd&&current.chapterEnd!==current.chapterStart?" through "+esc(current.chapterEnd):""):
          "One planned reading session"}</p>
        <div class="books-progress-line">
          <span>Progress on this session</span><strong>${progress}%</strong>
        </div>
        <div class="books-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow="${progress}" aria-label="Progress on assigned reading">
          <span style="width:${progress}%"></span>
        </div>
        <div class="worship-actions books-reading-actions">
          <button type="button" class="btn primary" data-book-action="read-session"
            data-session="${esc(current.id)}">${book.type==="physical"?"Track this reading":"Continue reading"} →</button>
          ${book.type==="epub"?`<button type="button" class="btn secondary" data-book-action="listen" data-session="${esc(current.id)}">Listen</button>`:""}
          ${book.type==="physical"?`<button type="button" class="btn secondary" data-book-action="mark" data-session="${esc(current.id)}">Mark finished ✓</button>`:`<details class="books-inline-complete"><summary>More reading actions</summary><button type="button" class="btn text" data-book-action="mark" data-session="${esc(current.id)}">Mark finished ✓</button></details>`}
        </div>
        ${book.type==="epub"&&book.plan.outlineId?
          '<p class="books-hint">Your place is saved automatically.</p>':
          `<form id="books-session-progress-form" class="books-session-progress">
          <label for="books-progress-page">Page reached
            <input id="books-progress-page" name="page" type="number" min="0" max="100000"
              value="${progressData.page||""}" placeholder="${current.pageStart||"Page number"}"></label>
          <label for="books-progress-percent">Progress (%)
            <input id="books-progress-percent" name="percent" type="number" min="0" max="99"
              value="${progress}" placeholder="0"></label>
          <button class="btn secondary" type="submit">Save my place</button>
        </form>`}
        
      </div>`:
      all.length?`<div class="books-current"><strong>Plan complete.</strong>
        <p>Your checkmarks are saved. Revisit your sessions anytime.</p></div>`:
      `<div class="books-current">${book.type==="epub"?`<h3>Read at your own pace</h3><div class="worship-actions"><button type="button" class="btn primary" data-book-action="read-free">Continue reading →</button><button type="button" class="btn secondary" data-book-action="listen">Listen</button></div>`:"<strong>No plan yet.</strong><p>Add a session or import a plan once.</p>"}</div>`}
      <details class="books-detail-toggle" id="books-sessions-details"><summary>Reading sessions (${done}/${all.length})</summary>
        <div class="books-sessions">${(schedule?.planDates(book,today)||[]).map(entry=>{
          const item=entry.session,marked=Boolean(book.completed[item.id]);
          return `<div class="books-session ${marked?"books-session-done":""}">
            <span class="books-session-title">${marked?"✓":"○"} ${esc(item.label)}</span>
            <small class="books-session-date">${esc(entry.date)}<span data-saved-book="${esc(book.id)}" data-saved-session="${esc(item.id)}" data-saved-outline="${esc(book.epubOutlineId||'')}" class="books-saved-audio" hidden></span></small>
            <button type="button" class="btn text books-session-action" data-book-action="${marked?"undo":"mark"}"
              data-session="${esc(item.id)}">${marked?"Undo":"Mark read"}</button>
          </div>`;
        }).join("")||"<p>No reading sessions yet.</p>"}</div>
      </details>
      <details class="books-detail-toggle" id="books-notes-details"><summary>Personal notes</summary>
        <form id="books-progress-form" class="books-stack">
          <label>Book page reached <input type="number" name="page" min="0" max="100000" value="${book.currentPage||0}"></label>
          <label>Private note <textarea name="note" maxlength="2000" rows="3">${esc(book.note)}</textarea></label>
          <button class="btn secondary" type="submit">Save my note</button>
        </form>
      </details>
      <details class="quiet-gear" id="books-admin-details" ${!adminDismissed&&(!all.length&&book.type!=="epub"||preparedPrompt?.bookId===book.id||preview?.bookId===book.id)?"open":""}><summary>Book settings</summary>
      ${book.type==="epub"?`<div class="worship-actions books-reading-actions"><button type="button" class="btn secondary" data-book-action="audio-settings">Narration voice &amp; preparation</button><button type="button" class="btn secondary" data-book-action="manage-audio">Manage saved audio</button></div>`:""}
      <details class="books-detail-toggle" id="books-schedule-details">
        <summary>Reading days and schedule · ${esc((book.startDate||today))}
          · ${[...days].filter(n=>n!==0).length} days/week</summary>
        <form id="books-schedule-form" class="books-stack">
          <label>Start date <input type="date" name="startDate" value="${esc(book.startDate||today)}" required></label>
          <fieldset class="books-weekday-fieldset"><legend>Read on these days</legend>
            <div class="books-weekdays">${weekdays.map(([label,n])=>`<label><input type="checkbox" name="readingDay" value="${n}" ${days.has(n)?"checked":""}>${label}</label>`).join("")}</div>
          </fieldset>
          <p class="books-hint">Only scheduled readings appear in Today, except Sunday which stays reserved for corporate worship.
            Unfinished readings continue to appear until complete. Adjust this schedule once; it applies to the entire book.</p>
          <button class="btn secondary" type="submit">Save reading schedule</button>
        </form>
      </details>
      ${all.length&&book.type!=="physical"&&!(book.type==="epub"&&book.plan.outlineId)?`<details class="books-detail-toggle" id="books-digital-ranges">
        <summary>Match PDF pages or EPUB sections to your plan · set up once</summary>
        <p class="books-hint">Use verified pages from your PDF or section numbers shown when opening your EPUB.
          You can map the whole plan here instead of setting a range every reading day.
          Leave a field empty to clear an earlier mapping.</p>
        <form id="books-map-plan-form">
          <div class="books-mapping-grid">
            ${all.map((item,index)=>`<div class="books-mapping-row">
              <strong>${index+1}. ${esc(item.label)}</strong>
              <div class="books-mapping-inputs">
                <label>PDF from<input type="number" min="1" max="100000" name="pf-${esc(item.id)}" value="${item.pageStart||""}"></label>
                <label>PDF to<input type="number" min="1" max="100000" name="pt-${esc(item.id)}" value="${item.pageEnd||""}"></label>
                <label>EPUB from<input type="number" min="1" max="1500" name="ef-${esc(item.id)}" value="${item.epubStart||""}"></label>
                <label>EPUB to<input type="number" min="1" max="1500" name="et-${esc(item.id)}" value="${item.epubEnd||""}"></label>
              </div>
            </div>`).join("")}
          </div>
          <button type="submit" class="btn primary">Save all reading ranges</button>
        </form>
      </details>`:""}
      <details class="books-detail-toggle" id="books-manual-details"><summary>Add a session manually</summary>
        <form id="books-session-form" class="books-stack">
          <label>Session or chapter title<input type="text" name="label" maxlength="200" required placeholder="Chapter 1"></label>
          <label>From printed page <input type="number" name="from" min="1" max="100000"></label>
          <label>To printed page <input type="number" name="to" min="1" max="100000"></label>
          <label>EPUB section from (if known)<input type="number" name="epubFrom" min="1" max="1500"></label>
          <label>EPUB section to (if known)<input type="number" name="epubTo" min="1" max="1500"></label>
          <button class="btn secondary" type="submit">Add session</button>
        </form>
      </details>
      <details class="books-detail-toggle" id="books-ai-import" ${preparedPrompt?.bookId===book.id||preview?.bookId===book.id?"open":""}>
        <summary>${book.type==="epub"?
          (book.plan.outlineId?"EPUB reading plan · already configured":"EPUB reading plan · automatic setup"):
          "AI reading plan · optional import"}</summary>
        <p class="books-hint">${book.type==="epub"?
          (book.plan.outlineId?"Your reading plan is ready. Review a new proposal only when you want different sessions; existing progress is untouched until you confirm.":
          "Create a plan from this EPUB's actual chapters and table of contents on your device. No AI or page numbers needed."):
          "Create an optional custom reading plan. Nothing is sent to AI automatically."}</p>
        ${book.type==="epub"?
          `<button type="button" class="btn ${book.plan.outlineId?"secondary":"primary"}" data-book-action="auto-plan">${book.plan.outlineId?"Review a new automatic plan":"Create automatic plan from EPUB"}</button>`:""}
        <details class="books-custom-ai" id="books-custom-ai-details" ${preparedPrompt?.bookId===book.id||preview?.bookId===book.id?"open":""}>
          <summary>${book.type==="epub"?"Custom AI reading plan (optional)":"Custom reading plan (optional)"}</summary>
          <p class="books-hint">The custom prompt adapts to this book's verified EPUB headings, order and approximate word counts. It contains no book passages or personal notes. Only you decide whether to paste it into Claude.</p>
          <button type="button" class="btn secondary" data-book-action="prompt">${book.type==="epub"?"Copy my EPUB-specific AI prompt":"Prepare and copy prompt for Claude"}</button>
        ${preparedPrompt?.bookId===book.id?`<div class="books-prompt-ready">
          <p class="books-hint"><strong>Optional:</strong> Copy this prompt into Claude if you want a custom reading plan. It includes headings and word counts, not book passages.</p>
          <textarea id="books-generated-prompt" rows="5" readonly aria-label="Prompt for Claude">${esc(preparedPrompt.text)}</textarea>
          <button class="btn secondary" type="button" data-book-action="copy-prepared">Copy for Claude</button>
        </div>`:""}
        <p class="books-hint">Paste a custom plan's JSON or numbered sessions below, preview, then confirm. Automatic EPUB plans need no JSON.</p>
        <label class="books-import-label" for="books-import-text">Paste a custom plan</label>
        <textarea id="books-import-text" rows="5" placeholder="Paste JSON or numbered sessions here…"></textarea>
        <div class="books-import-actions">
          <button type="button" class="btn secondary" data-book-action="preview">Preview plan</button>
          <label class="btn secondary books-file-button">Upload .json, .txt or .md
            <input type="file" id="books-plan-file" accept=".json,.txt,.md,text/plain,application/json" hidden></label>
        </div>
        <div id="books-import-preview" aria-live="polite">${preview?.bookId===book.id?previewHtml(preview):""}</div>
        </details>
      </details>
      ${window.StewardBookFiles?.renderControls?.(book)||""}
      <details class="books-detail-toggle"><summary>Remove from library</summary><p class="books-hint">Removing a book also removes its reading plan and local copy. Drive archives are not removed.</p><button type="button" class="btn text" data-book-action="delete">Remove book</button></details>
      <button type="button" class="btn secondary books-admin-done" data-book-action="close-settings">Done</button>
      </details>
    </section>`;
  }
  function previewHtml(item){
    return `<div class="books-preview"><h3>${esc(item.title)}</h3>
      <p>${item.sessions.length} proposed sessions${item.unitCount?" · Automatically mapped from "+item.unitCount+" real EPUB units":""}</p>
      ${item.warnings.map(w=>`<p class="books-warning">⚠ ${esc(w)}</p>`).join("")}
      <ol>${item.sessions.slice(0,8).map(s=>`<li>${esc(s.label)}${s.unitStart?" · EPUB units "+s.unitStart+"–"+s.unitEnd:
        s.pageStart?" · pp. "+s.pageStart+(s.pageEnd?"–"+s.pageEnd:""):""}</li>`).join("")}</ol>
      ${item.sessions.length>8?"… plus "+(item.sessions.length-8)+" more.":""}
      <p>Nothing will change until you confirm. Existing completed sessions are preserved when IDs and labels match.</p>
      <button type="button" class="btn primary" data-book-action="apply">Confirm and update plan</button></div>`;
  }
  function render(){
    const visible=document.getElementById("screen-books")?.hidden===false;
    const scroll=visible?window.scrollY:null;
    const opened=new Set(Array.from(root.querySelectorAll?.("details[open][id]")||[]).map(node=>node.id));
    const list=books(),query=root.querySelector?.('#books-library-search')?.value||'';
    if(!list.some(x=>x.id===selectedId))selectedId=schedule?.recentBook(list)?.id||list[0]?.id||null;
    if(lastRenderedBookId!==selectedId)adminDismissed=false;
    root.innerHTML=`<section class="panel books-list">
      <div class="section-top"><div><h2>Your books</h2><p>Pick up where you left off. A plan is helpful, never a quota.</p></div></div>
      ${list.length?`<details class="books-detail-toggle" id="books-switch-details"><summary>Choose a book · ${list.length} in library</summary>${list.length>4?`<label class="books-library-search">Find a book<input id="books-library-search" type="search" placeholder="Title, author or format" value="${esc(query)}"></label>`:""}<div class="books-pills books-choice-grid">${list.map(libraryChoice).join("")}</div><p id="books-library-empty" class="books-hint" hidden>No matching books.</p></details>`:""}
      <details class="quiet-gear books-library-add" id="books-library-add" ${!list.length?"open":""}><summary>Add book</summary>
      <div class="books-quick-epub">
        <div><strong>Digital book</strong><p>EPUB or PDF</p></div>
        <div class="books-add-source">
          <label class="btn primary books-file-button">Local file
            <input id="books-quick-epub-upload" type="file" accept=".epub,.pdf,application/epub+zip,application/pdf" hidden>
          </label>
          <button type="button" class="btn secondary" data-file-action="drive-pick">Google Drive</button>
        </div>
      </div>
      <details class="books-detail-toggle" id="books-add-details" ${!list.length?"open":""}><summary>Physical book or manual entry</summary>
        <form id="books-add-form" class="books-stack">
          <label>Title<input type="text" name="title" maxlength="180" required placeholder="Book title"></label>
          <label>Author<input type="text" name="author" maxlength="150"></label>
          <label>Format<select name="type"><option value="physical">Physical book</option><option value="epub">EPUB digital book</option><option value="pdf">PDF digital book</option></select></label>
          <label>Edition (optional)<input type="text" name="edition" maxlength="100"></label>
          <label>Total pages (optional)<input type="number" min="1" max="100000" name="totalPages"></label>
          <label>Start reading on <input type="date" name="startDate" value="${currentDay()}" required></label>
          <fieldset class="books-weekday-fieldset"><legend>Choose weekly reading days</legend>
            <div class="books-weekdays">${weekdays.map(([label,n])=>`<label><input type="checkbox" name="readingDay" value="${n}" ${n<=5?"checked":""}>${label}</label>`).join("")}</div>
            <small>Sunday stays for corporate worship; optional reading is always available in Books.</small>
          </fieldset>
          <label>Table of contents (optional)<textarea name="toc" rows="3" maxlength="5000" placeholder="List the chapter names and pages you know"></textarea></label>
          <button class="btn primary" type="submit">Add to my library</button>
        </form>
      </details>
      </details>
    </section>
    ${selected()?renderBook(selected()):""}`;
    const activeId=selected()?.id||null;
    const sameBook=lastRenderedBookId===activeId;
    for(const node of Array.from(root.querySelectorAll?.("details[id]")||[])){
      if(opened.has(node.id)&&(sameBook||node.id==="books-add-details"&&list.length))node.open=true;
    }
    lastRenderedBookId=activeId;
    try{if(activeId)sessionStorage.setItem("steward.books.selected.v1",activeId);else sessionStorage.removeItem("steward.books.selected.v1");}catch{}
    if(scroll!==null)window.scrollTo({top:scroll,behavior:"instant"});
    filterLibrary();window.StewardBookFiles?.refreshControls?.();
  }
  function modify(fn){
    const okay=bridge.updateBooks(fn);
    if(!okay)notice("Library update was not saved. Consider exporting a backup.");
    return okay;
  }
  function createFromEpub(outline){
    if(!outline?.id||!outline?.units?.length||books().length>=35)return null;
    const id=makeId("book");
    const title=String(outline.title||"My EPUB").trim().slice(0,180);
    const author=String(outline.author||"").trim().slice(0,150);
    const saved=modify(all=>all.push({
      id,title,author,type:"epub",edition:"",totalPages:null,toc:"",
      daysPerWeek:5,readingDays:[1,2,3,4,5],startDate:currentDay(),
      plan:{title:"",outlineId:"",sessions:[]},planVersion:1,completed:{},
      history:[],sessionProgress:{},currentPage:0,lastPosition:"",note:"",
      mediaSize:0,epubOutlineId:outline.id,updatedAt:stamp()
    }));
    if(!saved)return null;
    selectedId=id;preview=null;preparedPrompt=null;
    render();
    return id;
  }
  function createFromPdf(name){
    if(books().length>=35)return null;
    const id=makeId("book"),title=String(name||"My PDF").replace(/\.pdf$/i,"").trim().slice(0,180)||"My PDF";
    if(!modify(all=>all.push({id,title,type:"pdf",author:"",daysPerWeek:5,readingDays:[1,2,3,4,5],startDate:currentDay(),plan:{title:"",sessions:[]},planVersion:1,completed:{},history:[],sessionProgress:{},currentPage:0,mediaSize:0,updatedAt:stamp()})))return null;
    selectedId=id;preview=null;preparedPrompt=null;render();return id;
  }
  function cancelNewEpub(id){
    modify(all=>{
      const index=all.findIndex(book=>book.id===id);
      if(index>=0&&all[index].plan.sessions.length===0)all.splice(index,1);
    });
    if(selectedId===id)selectedId=null;
    preparedPrompt=null;render();
  }
  async function showAutomaticEpubPlan(id){
    const book=books().find(b=>b.id===id);
    if(!book||book.type!=="epub")throw Error("Choose an uploaded EPUB first.");
    const outline=await window.StewardBookFiles?.getOutline?.(id);
    if(!outline?.units?.length)throw Error("The EPUB file is missing from this device.");
    if(!window.StewardEpubOutline?.automaticPlan)
      throw Error("Automatic planning needs a newer Steward version. Reopen it online.");
    const payload=window.StewardEpubOutline.automaticPlan(outline);
    preview=parseImport(JSON.stringify(payload),book,outline);
    preparedPrompt=null;selectedId=id;adminDismissed=false;render();
    const settings=document.getElementById("books-admin-details");if(settings)settings.open=true;
    const details=document.getElementById("books-ai-import");
    if(details)details.open=true;
    return preview;
  }
  async function showEpubPrompt(id){
    const book=books().find(b=>b.id===id);
    if(!book)throw Error("Book not found in your library.");
    if(book.type==="epub"){
      const outline=await window.StewardBookFiles?.getOutline?.(id);
      if(!outline?.units?.length)
        throw Error("Upload the EPUB to this device first. Steward needs the actual book's chapters to generate its prompt.");
      preparedPrompt={bookId:id,text:aiPrompt(book,outline),outlineId:outline.id};
    }else preparedPrompt={bookId:id,text:aiPrompt(book)};
    selectedId=id;adminDismissed=false;
    render();
    const settings=document.getElementById("books-admin-details");if(settings)settings.open=true;
    const details=document.getElementById("books-ai-import");
    if(details)details.open=true;
  }
  function rememberNarrationVoice(id,voice){const b=books().find(x=>x.id===id);if(!b||b.narrationVoice===(voice||undefined))return true;return modify(all=>{const row=all.find(x=>x.id===id);if(row){if(voice)row.narrationVoice=voice;else delete row.narrationVoice;row.updatedAt=stamp();}});}
  function rememberReading(id,sessionId){
    const b=books().find(x=>x.id===id);
    if(!b||!b.plan.sessions.some(s=>s.id===sessionId))return false;
    return modify(all=>{const row=all.find(x=>x.id===id);if(row)noteReading(row,sessionId);});
  }
  function rememberFreePosition(id,index){
    if(!/^\d{1,6}$/.test(String(index)))return false;
    const b=books().find(x=>x.id===id),value="epub-section:"+index;
    if(!b)return false;
    return modify(all=>{const row=all.find(x=>x.id===id);if(row){row.lastPosition=value;noteReading(row);}});
  }
  async function listenBook(book,voice,sessionId){try{if(voice)rememberNarrationVoice(book.id,voice);const session=sessionId||currentReading(book)?.session?.id||book.plan.sessions[0]?.id||null;await window.StewardBookFiles?.readBook?.(book.id,session,{listen:true});}catch(error){notice(error.message);}}
  async function action(event){
    const button=event.target.closest("[data-book-action]");
    if(!button)return;
    const kind=button.dataset.bookAction;
    if(kind==="close-settings"){closeAdmin();root.querySelector?.("#books-admin-details>summary")?.focus?.();return;}
    if(kind==="select"){closeAdmin();selectedId=button.dataset.id;adminDismissed=false;preview=null;preparedPrompt=null;render();const d=root.querySelector?.('#books-switch-details');if(d)d.open=false;d?.querySelector('summary')?.focus?.({preventScroll:true});return;}
    const book=selected();
    if(!book)return;
    if(kind==="audiobook"||kind==="audio-settings"){
      const voice=kind==='audiobook'?button.closest('[data-book-voice-card]')?.querySelector('[data-book-voice-picker]')?.value:undefined;
      window.StewardSavedAudioUI?.openAudiobook?.(book.id,voice);return;
    }
    if(kind==="listen"){await listenBook(book,book.narrationVoice||window.StewardSavedAudioUI?.bookAudioState?.(book.id)?.voice,button.dataset.session);return;}
    if(kind==="read-free"){try{await window.StewardBookFiles?.readBook?.(book.id);}catch(error){notice(error.message);}return;}
    if(kind==="manage-audio"){
      if(!window.StewardSavedAudio?.bookSummary?.(book.id)?.count){notice("No saved narration for this book on this device.");return;}
      window.StewardSavedAudioUI?.manageBook?.(book.id);return;
    }
    if(kind==="read-session"){
      const session=book.plan.sessions.find(item=>item.id===button.dataset.session);
      if(!session)return;
      if(book.type==="physical"){
        document.getElementById("books-session-progress-form")?.querySelector('input[name="page"]')?.focus();
        notice("Record where you stopped, or mark this session finished when you have read it.");
      }else{
        try{await window.StewardBookFiles?.readBook?.(book.id,session.id);}
        catch(error){notice("Reader: "+error.message);}
      }
      return;
    }
    if(kind==="auto-plan"){
      try{
        const proposed=await showAutomaticEpubPlan(book.id);
        notice("Automatic plan ready: "+proposed.sessions.length+" sessions mapped to real EPUB units. Review and confirm.");
      }catch(e){notice("Automatic plan unavailable: "+e.message+" The optional AI prompt may help.");}
    }else if(kind==="prompt"){
      try{
        await showEpubPrompt(book.id);
        const text=preparedPrompt?.text||aiPrompt(book);
        const okay=await copyText(text);
        notice(okay?"Claude prompt copied. Paste it into Claude, then return with its JSON.":
          "The prompt is displayed below. Select and copy it into Claude.");
      }catch(error){notice(error.message);}
    }else if(kind==="copy-prepared"){
      if(preparedPrompt?.bookId===book.id) {
        const okay=await copyText(preparedPrompt.text);
        notice(okay?"Prompt copied for Claude.":"Select and copy the prompt text above.");
      }
    }else if(kind==="preview"){
      try{
        const outline=book.type==="epub"?await window.StewardBookFiles?.getOutline?.(book.id):null;
        preview=parseImport(document.getElementById("books-import-text")?.value,book,outline);
        render();
      }catch(e){notice("AI plan needs correction: "+e.message);}
    }else if(kind==="apply"&&preview?.bookId===book.id){
      if(!window.confirm("Apply "+preview.sessions.length+" reading sessions to "+book.title+"? Existing plan sessions will be replaced. Historic completed sessions remain in your reading history."))return;
      const proposed=preview;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        const old=new Map(b.plan.sessions.map(x=>[x.id,x]));
        // A title/ID alone does not prove that a new AI assignment covers the
        // same text. Only carry completion forward for identical ranges.
        const sameReading=(earlier,item)=>earlier&&earlier.label===item.label&&
          earlier.unitStart===item.unitStart&&earlier.unitEnd===item.unitEnd&&
          (earlier.outlineId||"")===(item.outlineId||"")&&
          earlier.pageStart===item.pageStart&&earlier.pageEnd===item.pageEnd&&
          earlier.epubStart===item.epubStart&&earlier.epubEnd===item.epubEnd;
        const kept={};
        for(const item of proposed.sessions){
          if(b.completed[item.id]&&sameReading(old.get(item.id),item))
            kept[item.id]=b.completed[item.id];
        }
        for(const session of b.plan.sessions){
          if(b.completed[session.id]&&!kept[session.id]){
            b.history.push({id:session.id,label:session.label,at:b.completed[session.id],kind:"past-plan-read"});
          }
        }
        b.history=b.history.slice(-350);
        const prior=b.sessionProgress||{},progress={};
        for(const item of proposed.sessions) {
          if(sameReading(old.get(item.id),item)&&prior[item.id])progress[item.id]=prior[item.id];
        }
        b.plan={title:proposed.title,outlineId:proposed.outlineId||"",sessions:proposed.sessions};
        b.planVersion=(b.planVersion||1)+1;
        b.completed=kept;b.sessionProgress=progress;b.updatedAt=stamp();
      });
      preview=null;preparedPrompt=null;render();closeAdmin();notice("Reading plan applied.");
    }else if(kind==="mark"||kind==="undo"){
      const id=button.dataset.session;
      const s=book.plan.sessions.find(x=>x.id===id);if(!s)return;
      if(kind==="mark"&&!window.confirm("Mark “"+s.label+"” as read?"))return;
      const changed=modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        if(kind==="undo")delete b.completed[id];
        else {
          const at=stamp();b.completed[id]=at;noteReading(b,id,at);
          if(s.pageEnd)b.currentPage=Math.max(b.currentPage||0,s.pageEnd);
        }
        b.updatedAt=stamp();
      });
      render();notice(kind==="mark"?"Reading marked. You can undo it.":"Reading checkmark removed.");
      if(changed&&kind==="mark")void window.StewardSavedAudioUI?.promptCompletedBook?.(book,books().find(b=>b.id===book.id));
    }else if(kind==="delete"){
      if(!window.confirm("Remove this book and its reading history? Existing Google Drive archives are not removed. Export your backup first if needed."))return;
      try{await window.StewardLocalReader?.cancelBookAudio?.(book.id);}catch(e){notice(e.message);return;}
      modify(all=>{const index=all.findIndex(x=>x.id===book.id);if(index>=0)all.splice(index,1);});
      Promise.resolve(window.StewardBookFiles?.remove?.(book.id)).catch(()=>{});
      selectedId=null;preview=null;render();notice("Book removed.");
    }
  }
  function submit(event){
    const form=event.target;
    if(!["books-add-form","books-session-form","books-progress-form",
      "books-schedule-form","books-session-progress-form","books-map-plan-form"].includes(form.id))return;
    event.preventDefault();
    const fd=new FormData(form),book=selected();
    if(form.id==="books-add-form"){
      const title=String(fd.get("title")||"").trim().slice(0,180);
      if(!title)return;
      if(books().length>=35){notice("Library currently supports up to 35 books.");return;}
      const newId=makeId("book");
      const days=fd.getAll("readingDay").map(Number).filter(n=>n>=1&&n<=6);
      const startDate=String(fd.get("startDate")||currentDay());
      if(!days.length||!schedule.validKey(startDate)){notice("Choose a start date and at least one reading day.");return;}
      if(modify(all=>all.push({id:newId,title,author:String(fd.get("author")||"").trim(),
        edition:String(fd.get("edition")||"").trim(),type:String(fd.get("type")||"physical"),
        totalPages:cleanPage(fd.get("totalPages")),toc:String(fd.get("toc")||""),
        daysPerWeek:days.length,readingDays:days,startDate,
        plan:{title:"",sessions:[]},planVersion:1,completed:{},history:[],sessionProgress:{},
        currentPage:0,updatedAt:stamp()}))){
        selectedId=newId;preview=null;render();notice("Book added.");
      }
      return;
    }
    if(!book)return;
    if(form.id==="books-session-form"){
      const label=String(fd.get("label")||"").trim().slice(0,200);
      const pageStart=cleanPage(fd.get("from")),pageEnd=cleanPage(fd.get("to"));
      const epubStart=cleanPage(fd.get("epubFrom")),epubEnd=cleanPage(fd.get("epubTo"));
      if(!label||pageStart&&pageEnd&&pageEnd<pageStart||
        epubStart&&epubEnd&&epubEnd<epubStart){notice("Check your session name and reading ranges.");return;}
      if(book.totalPages&&(pageStart>book.totalPages||pageEnd>book.totalPages)){
        notice("Page range exceeds the total pages recorded for the book.");return;
      }
      if(book.plan.sessions.length>=250){notice("Maximum 250 sessions per plan.");return;}
      modify(all=>{
        const b=all.find(x=>x.id===book.id);
        b.plan.sessions.push({id:makeId("session"),order:b.plan.sessions.length+1,label,
          chapterStart:"",chapterEnd:"",pageStart,pageEnd,epubStart,epubEnd,dueDate:"",notes:""});
        b.plan.title ||= "My reading plan";b.updatedAt=stamp();
      });
      render();notice("Reading session added.");
    }else if(form.id==="books-map-plan-form"){
      const updates=[];
      for(const item of book.plan.sessions){
        const pf=cleanPage(fd.get("pf-"+item.id)),pt=cleanPage(fd.get("pt-"+item.id));
        const ef=cleanPage(fd.get("ef-"+item.id)),et=cleanPage(fd.get("et-"+item.id));
        if(pf&&pt&&pt<pf||ef&&et&&et<ef||
          book.totalPages&&(pf>book.totalPages||pt>book.totalPages)||
          ef>1500||et>1500){
          notice("Invalid range in "+item.label+". Check start and end.");return;
        }
        updates.push({id:item.id,pageStart:pf,pageEnd:pt,epubStart:ef,epubEnd:et});
      }
      if(!window.confirm("Save the PDF/EPUB ranges for all "+updates.length+
        " sessions? This keeps your checkmarks, notes and partial reading progress."))return;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);
        if(!b)return;
        const lookup=new Map(updates.map(x=>[x.id,x]));
        for(const item of b.plan.sessions)Object.assign(item,lookup.get(item.id)||{});
        b.updatedAt=stamp();
      });
      render();closeAdmin();notice("Reading ranges saved for the entire plan.");
    }else if(form.id==="books-schedule-form"){
      const days=fd.getAll("readingDay").map(Number).filter(n=>n>=1&&n<=6);
      const startDate=String(fd.get("startDate")||"");
      if(!days.length||!schedule.validKey(startDate)){
        notice("Choose a valid start date and at least one weekday.");return;
      }
      if(!window.confirm("Update scheduled days for this book? Your completed readings and saved progress remain untouched."))return;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        b.readingDays=days;b.daysPerWeek=days.length;b.startDate=startDate;b.updatedAt=stamp();
      });
      render();closeAdmin();notice("Your reading schedule is saved.");
    }else if(form.id==="books-session-progress-form"){
      const entry=currentReading(book),session=entry?.session;
      if(!session)return;
      const rawPage=String(fd.get("page")||"").trim();
      const page=rawPage?cleanPage(rawPage):null;
      const rawPct=Number(fd.get("percent")||0);
      if(rawPage&&!page||!Number.isInteger(rawPct)||rawPct<0||rawPct>99||
        page&&book.totalPages&&page>book.totalPages||
        page&&session.pageStart&&page<session.pageStart||
        page&&session.pageEnd&&page>session.pageEnd){
        notice("Choose a page within this reading, and 0–99% until finished.");return;
      }
      const calculated=page&&session.pageStart&&session.pageEnd?
        Math.max(0,Math.min(99,Math.round((page-session.pageStart+1)/
          (session.pageEnd-session.pageStart+1)*100))):rawPct;
      modify(all=>{
        const b=all.find(x=>x.id===book.id);if(!b)return;
        b.sessionProgress ||= {};
        const existing=b.sessionProgress[session.id]||{};
        const at=stamp();b.sessionProgress[session.id]={...existing,page,percent:calculated,updatedAt:at};
        if(page)b.currentPage=page;
        b.updatedAt=at;noteReading(b,session.id,at);
      });
      render();notice("Saved your place. Resume whenever you like.");
    }else if(form.id==="books-progress-form"){
      const page=Number(fd.get("page")||0);
      if(!Number.isInteger(page)||page<0||page>100000||(book.totalPages&&page>book.totalPages)){
        notice("Enter a valid page number.");return;
      }
      modify(all=>{
        const b=all.find(x=>x.id===book.id);
        if(b.currentPage!==page){const session=currentReading(b)?.session;noteReading(b,session?.id||"");}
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
    try{
      const outline=book.type==="epub"?await window.StewardBookFiles?.getOutline?.(book.id):null;
      preview=parseImport(await file.text(),book,outline);
      render();notice("AI reading-plan preview ready. Confirm to install the schedule.");
    }
    catch(e){notice("Could not import plan: "+e.message);}
  }
  function saveSessionProgress(bookId,sessionId,progress) {
    const book=books().find(b=>b.id===bookId);
    if(!book||!book.plan.sessions.some(item=>item.id===sessionId))return false;
    return modify(all=>{
      const b=all.find(item=>item.id===bookId);
      b.sessionProgress ||= {};
      const earlier=b.sessionProgress[sessionId]||{};
      const pct=Number(progress.percent);
      const page=Number(progress.page);
      const section=Number(progress.epubIndex);
      const unit=Number(progress.unitIndex);
      const fraction=Number(progress.scrollFraction);
      b.sessionProgress[sessionId]={
        ...earlier,
        percent:Number.isFinite(pct)?Math.min(99,Math.max(0,Math.round(pct))):earlier.percent||0,
        page:Number.isInteger(page)&&page>0&&page<=100000?page:earlier.page||null,
        epubIndex:Number.isInteger(section)&&section>0&&section<=1500?section:earlier.epubIndex||null,
        unitIndex:Number.isInteger(unit)&&unit>0&&unit<=700?unit:earlier.unitIndex||null,
        scrollFraction:Number.isFinite(fraction)?Math.max(0,Math.min(1,fraction)):earlier.scrollFraction||0,
        updatedAt:stamp()
      };
      if(Number.isInteger(page)&&page>0)b.currentPage=page;
      b.updatedAt=b.sessionProgress[sessionId].updatedAt;noteReading(b,sessionId,b.updatedAt);
    });
  }
  function saveSessionMapping(bookId,sessionId,first,last) {
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>1500)return false;
    const result=modify(all=>{
      const book=all.find(x=>x.id===bookId);
      const session=book?.plan.sessions.find(x=>x.id===sessionId);
      if(session){session.epubStart=first;session.epubEnd=last;book.updatedAt=stamp();}
    });
    if(result)notice("This reading is mapped to EPUB sections "+first+"–"+last+".");
    return result;
  }
  function savePageMapping(bookId,sessionId,first,last) {
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>100000)return false;
    const result=modify(all=>{
      const book=all.find(x=>x.id===bookId);
      const session=book?.plan.sessions.find(x=>x.id===sessionId);
      if(session){session.pageStart=first;session.pageEnd=last;book.updatedAt=stamp();}
    });
    if(result)notice("Saved this session's PDF pages "+first+"–"+last+".");
    return result;
  }
  function completeSession(bookId,sessionId) {
    const book=books().find(b=>b.id===bookId);
    const session=book?.plan.sessions.find(s=>s.id===sessionId);
    if(!book||!session)return false;
    if(!window.confirm('Mark "'+session.label+'" finished? Your saved reading moves to the next unfinished session.'))return false;
    const result=modify(all=>{
      const b=all.find(x=>x.id===bookId);
      const at=stamp();b.completed[sessionId]=at;noteReading(b,sessionId,at);
      if(session.pageEnd)b.currentPage=Math.max(b.currentPage||0,session.pageEnd);
      b.updatedAt=at;
    });
    if(result){
      notice("Reading finished. Your next session follows its schedule.");
      void window.StewardSavedAudioUI?.promptCompletedBook?.(book,books().find(b=>b.id===book.id));
    }
    return result;
  }
  async function openFromToday(bookId,sessionId,{listen=false}={}){
    const book=books().find(b=>b.id===bookId);
    if(!book)return;
    selectedId=bookId;preview=null;
    document.querySelector('[data-tab="books"]')?.click();
    render();
    if(!sessionId&&book.type!=="epub"){notice("Choose or set up a reading session in this book.");return;}
    if(book.type==="physical"){
      document.getElementById("books-current-session")?.scrollIntoView({block:"start",behavior:"smooth"});
      notice("Continue this reading. Save your page when you stop.");
      return;
    }
    if(listen&&book.type==="epub"){
      await listenBook(book,book.narrationVoice||window.StewardSavedAudioUI?.bookAudioState?.(book.id)?.voice,sessionId);
      return;
    }
    try{await window.StewardBookFiles?.readBook?.(bookId,sessionId);}
    catch(error){notice("Reader: "+error.message);}
  }
  root.addEventListener("click",action);
  root.addEventListener("submit",submit);
  root.addEventListener("change",fileChanged);
  root.addEventListener("input",e=>{if(e.target.id==='books-library-search')filterLibrary();});
  window.addEventListener("steward:books-updated",render);
  window.addEventListener("steward:data-updated",()=>{preview=null;render();});
  window.StewardBooks=Object.freeze({closeAdmin,render,aiPrompt,parseImport,openFromToday,
    createFromEpub,createFromPdf,cancelNewEpub,showAutomaticEpubPlan,showEpubPrompt,
    saveSessionProgress,saveSessionMapping,savePageMapping,completeSession,rememberNarrationVoice,rememberFreePosition,rememberReading,listenBook});
  render();
})();
