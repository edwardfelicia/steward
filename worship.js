/* Steward Worship v1.1. Fully local-first progress, notes and teaching handoff. */
(function stewardWorshipModule() {
  "use strict";

  const bridge = window.StewardBridge;
  let passages = window.STEWARD_PASSAGES || [];
  const catalog = window.STEWARD_CANON || [];
  function activePlan(w) {
    return w.plans?.find(p=>p.id === w.activePlanId) || w.plans?.[0] ||
      {id:'mark',title:'Mark (original plan)',mode:'mark'};
  }
  function refreshPassages(w) {
    passages = window.StewardReadingPlan?.build(activePlan(w)) || window.STEWARD_PASSAGES || [];
  }
  function progressFor(w) {
    const id = activePlan(w).id;
    if (id === 'mark') return w;
    return w.planProgress?.[id] || {read:{},prepared:{},taught:{},notes:{}};
  }
  function viewState(w) { return {...w,...progressFor(w)}; }
  function modifyProgress(change) {
    modify(w=>{
      const id = activePlan(w).id;
      if (id === 'mark') change(w);
      else {
        w.planProgress ||= {};
        w.planProgress[id] ||= {read:{},prepared:{},taught:{},notes:{}};
        change(w.planProgress[id]);
      }
    });
  }
  const root = document.getElementById("worship-content");
  const header = document.getElementById("worship-subtitle");
  const privateTab = document.getElementById("worship-private-tab");
  const familyTab = document.getElementById("worship-family-tab");
  const summary = document.getElementById("worship-today-summary");
  const workBanner = document.getElementById("work-window-banner");
  const workSettings = document.getElementById("work-protection-panel");
  const worshipSettings = document.getElementById("worship-preferences-panel");
  if (!bridge || typeof bridge.updateWorship !== "function" ||
      !root || !privateTab || !familyTab || !summary || !workBanner || !workSettings || !worshipSettings || !passages.length) return;

  let view = "private",privateMode="scripture";
  try{
    const v=sessionStorage.getItem("steward.worship.view");if(v==="family"||v==="private")view=v;
    const m=sessionStorage.getItem("steward.worship.privateMode");if(["scripture","observe","prayer","overview"].includes(m))privateMode=m;
  }catch{}
  function rememberWorshipView(){try{sessionStorage.setItem("steward.worship.view",view);sessionStorage.setItem("steward.worship.privateMode",privateMode);}catch{}}
  let sundayBrowse = false;
  let opened = null; // The passage deliberately opened for study or review.
  const openKey="steward.worship.opened.v1";
  function scope(){try{return localStorage.getItem("steward.cloud.owner")||"local";}catch{return "local";}}
  let restoreOpened=null;
  try{restoreOpened=JSON.parse(sessionStorage.getItem(openKey)||"null");}catch{}
  function rememberOpened(w){try{if(opened&&view==="private")sessionStorage.setItem(openKey,JSON.stringify({scope:scope(),day:bridge.dayKey(),plan:activePlan(w).id,id:opened.id}));else sessionStorage.removeItem(openKey);}catch{}}
  let noteFocus = null;
  let lastNoteSaved = "";
  let noteDebounce = null;
  let savingNotes = false;
  let toastTimeout;
  let recentRead=null;
  let familyMode="overview";
  let familyStep=0;

  const byId = (id) => document.getElementById(id);
  const escapeText = (text) => String(text == null ? "" : text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const current = () => bridge.snapshot();
  const worship = () => current().worship;
  const isLordsDay = () => new Date(bridge.dayKey() + "T12:00:00").getDay() === 0;
  const getPassage = (id) => passages.find((p) => p.id === id);
  const firstOpen = (map) => passages.find((p) => !map[p.id]) || null;
  const count = (map) => passages.filter((p) => Boolean(map[p.id])).length;
  const lastUnprepared = (w) => [...passages].reverse().find((p) => w.read[p.id] && !w.prepared[p.id]);
  const prettyDate = (stamp) => {
    if (!stamp) return "";
    const date = new Date(stamp);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month:"short", day:"numeric" }) : "";
  };
  const onShift = () => bridge.workContext().protectedNow;
  const displayClock = (value) => window.StewardShift.formatTime(value);
  const modify = (fn) => bridge.updateWorship(fn);

  function showToast(message) {
    if (bridge.notice) { bridge.notice(message); return; }
    console.info(message);
  }

  function position(w) {
    return {
      privateNext:firstOpen(w.read),
      familyNext:firstOpen(w.taught),
      leftToPrep:lastUnprepared(w),
      privateRead:count(w.read),
      privatePrepared:count(w.prepared),
      familyTaught:count(w.taught)
    };
  }

  function copyPrompt(p, forFamily) {
    return [
      "SCRIPTURE STUDY AND FAMILY WORSHIP PREPARATION",
      "Passage: " + p.search + " (I will read the selected Bible translation myself).",
      "",
      "Please help me study this passage carefully in its literary and historical context,",
      "from a Reformed Baptist perspective consistent with the 1689 LBCF where applicable.",
      "Do not retrieve, reproduce, paraphrase, or process copyrighted Bible text.",
      "Use the reference only, general knowledge, and appropriately licensed sources.",
      "",
      "Write for a new Christian. Use plain language and define unfamiliar theological terms.",
      "Follow confessional Reformed Baptist theology and the doctrines of grace (Calvinism), without forcing a doctrine into an unrelated passage.",
      "Explain the historical and literary context, author’s main point, structure and common misreadings.",
      "Give relevant Bible book/chapter/verse references and explain each connection; do not invent citations.",
      "Where applicable, identify the exact chapter and paragraph of the 1689 London Baptist Confession and explain its relation to Scripture.",
      "Scripture is the final authority; the confession is a subordinate summary. Distinguish explicit biblical teaching, inference and disputed interpretation.",
      "Explain Christ and the gospel where warranted, practical applications, and a short suggested prayer.",
      "",
      "Give me three questions to test my understanding before teaching my family.",
      "Then help me prepare a simple 7–10-minute family worship outline:",
      "one main point, age-appropriate questions for a school-age child,",
      "a toddler-friendly participation idea, a short family application, and a prayer.",
      "",
      forFamily ? "I am reviewing the passage for family worship now." :
        "I am studying this passage ahead of teaching my family.",
      "Please do not invent commentary quotations or make claims beyond the evidence."
    ].join("\n");
  }

  async function putClipboard(text) {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch {}
    }
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "-1000px";
    document.body.appendChild(field);
    field.select();
    let result = false;
    try { result = document.execCommand("copy"); } catch {}
    field.remove();
    return result;
  }

  function readControls(p,w,mode="overview") {
    const read = Boolean(w.read[p.id]);
    const prep = Boolean(w.prepared[p.id]);
    const family=w.options.familyEnabled&&read?(prep?`<span class="worship-status">✓ Prepared</span><button class="btn text" type="button" data-worship-action="undo-prepared" data-id="${escapeText(p.id)}">Undo prepared</button>`:`<button class="btn secondary" type="button" data-worship-action="mark-prepared" data-id="${escapeText(p.id)}">Ready to teach ✓</button>`):"";
    return `<div class="worship-actions">
      <button class="worship-link" type="button" data-worship-action="read-bible" data-id="${escapeText(p.id)}" aria-label="Read ${escapeText(p.ref)} in the Bible reader">Read Bible →</button>
      ${read
       ? `<span class="worship-status">✓ Read ${escapeText(prettyDate(w.read[p.id]))}</span>
          <button class="btn text" type="button" data-worship-action="undo-read" data-id="${escapeText(p.id)}">Undo read</button>`
       : `<button class="btn primary" type="button" data-worship-action="mark-read" data-id="${escapeText(p.id)}">Mark as read ✓</button>`}
      ${family&&mode==="overview"?family:""}
    </div>${family&&mode!=="overview"?'<details class="quiet-gear worship-family-prep"><summary>Family preparation</summary><div class="worship-actions">'+family+'</div></details>':""}`;
  }

  function notesEditor(p,w) {
    const note=w.notes[p.id]?.text||"";
    return `<div class="worship-note-editor">
      <details class="worship-detail" id="private-study-questions">
        <summary>Study questions · optional</summary>
        <div class="worship-study-guide">
          <p><strong>Observe:</strong> What does the passage actually say? Who speaks, and to whom?</p>
          <p><strong>Understand:</strong> What is the main point in its immediate context?</p>
          <p><strong>Connect:</strong> How does the rest of Scripture illuminate this without overriding its meaning?</p>
          <p><strong>Apply:</strong> What should I believe, repent of, or practice in light of this passage?</p>
        </div>
      </details>
      <label for="worship-notes-text">My observations · ${escapeText(p.ref)}</label>
      <textarea id="worship-notes-text" data-passage="${escapeText(p.id)}" maxlength="8000"
        placeholder="Write what you notice in the text before consulting commentaries…">${escapeText(note)}</textarea>
      <div class="worship-actions">
        <button type="button" class="btn secondary" data-worship-action="save-note" data-id="${escapeText(p.id)}">Save notes</button>
      </div>
      <details class="worship-detail" id="private-study-further">
        <summary>Study further with AI · optional</summary>
        <p class="worship-small-copy">A later step. The prompt includes the reference, not Bible text or your private notes.</p>
        <button type="button" class="btn secondary" data-worship-action="copy-study" data-id="${escapeText(p.id)}">Copy study prompt</button>
      </details>
    </div>`;
  }

  // This library is used by both Private and Family Worship. Never delete it
  // when replacing the notes editor: the missing helper blanked Private Worship.
  function passageList(w) {
    const p = position(w).privateNext || position(w).familyNext || passages[0];
    const place = Math.max(0,passages.findIndex(x=>x.id===p?.id));
    const around = passages.slice(Math.max(0,place-3),Math.min(passages.length,place+12));
    return `<details class="worship-detail" id="worship-library-details">
      <summary>Browse ${escapeText(activePlan(worship()).title)} · ${passages.length} readings</summary>
      <div class="worship-actions">
        <label for="worship-jump" class="worship-small-copy">Jump to any passage</label>
        <select id="worship-jump" aria-label="Choose a passage">
          ${passages.map(item=>`<option value="${escapeText(item.id)}" ${item.id===p?.id?'selected':''}>${escapeText(item.ref)}</option>`).join("")}
        </select>
        <button type="button" class="btn secondary" data-worship-action="jump-passage">Open selected</button>
      </div>
      <div class="worship-passage-list" role="list" aria-label="Nearby reading passages">
        ${around.map(item=>`<button type="button" role="listitem" data-worship-action="open-passage" data-id="${escapeText(item.id)}">
          ${escapeText(item.ref)} ${w.taught[item.id]?'✓ taught':w.prepared[item.id]?'✓ prepared':w.read[item.id]?'✓ read':''}
        </button>`).join("")}
      </div>
    </details>`;
  }

  function privatePanel(w,mode="overview") {
    const pos = position(w);
    const p = opened || pos.privateNext || passages.at(-1);
    if (!p) return `<p>Reading plan unavailable.</p>`;
    const note = w.notes[p.id];
    const last = pos.leftToPrep;
    const showPrep = w.options.familyEnabled && mode==="overview" && last && (!opened || last.id !== opened.id);
    return `${recentRead&&w.read[recentRead.id]&&recentRead.planId===activePlan(worship()).id?
      `<div class="worship-undo-banner" role="status">${escapeText(recentRead.ref)} marked read.
        <button class="btn secondary" type="button" data-worship-action="undo-recent-read">Undo ↶</button></div>`:""}
    <div class="worship-progress" aria-label="Passage progress">
      <span>Reading ${pos.privateRead} of ${passages.length}</span>
      ${w.options.familyEnabled&&mode==="overview"?`<span>·</span><span>${pos.privatePrepared} prepared for family</span>`:""}
    </div>
    <section class="worship-card main" aria-labelledby="private-reading-heading">
      <div class="worship-card-header"><div>
        <span class="worship-eyebrow">${opened ? "OPEN PASSAGE" : "NEXT PRIVATE READING"} · ${escapeText(w.options.translation || "ESV")}</span>
        <h2 id="private-reading-heading">${escapeText(p.ref)}</h2>
      </div>${w.read[p.id] ? `<span class="worship-status">Read</span>` : `<span class="worship-status muted">Not yet read</span>`}</div>
      ${mode==="overview"?'<p class="worship-card-sub">Your reading, reflection and prayer in one place.</p>':""}
      ${p.note ? `<div class="worship-lead-notice">${escapeText(p.note)}</div>` : ""}
      ${mode==="observe"?"<p>Take a moment to reflect on what you have read. Notes are optional.</p>":readControls(p,w,mode)}
      ${opened ? `<button type="button" class="btn text" data-worship-action="close-passage">← Back to my next reading</button>` : ""}
      ${mode==="scripture"?"":notesEditor(p,w)}
      ${mode!=="scripture"&&note?.updatedAt ? `<p class="worship-checklist-note">Notes last edited ${escapeText(prettyDate(note.updatedAt))}</p>` : ""}
    </section>
    ${showPrep ? `<section class="worship-card">
      <span class="worship-eyebrow">KEEP PREPARING</span>
      <div class="worship-card-header"><div>
        <h3>${escapeText(last.ref)} is read but not prepared</h3>
        <p>Return to your notes before marking this passage ready to teach.</p>
      </div></div>
      <button type="button" class="btn secondary" data-worship-action="open-passage" data-id="${escapeText(last.id)}">Continue preparation →</button>
    </section>` : ""}
    <details class="quiet-gear" id="private-reading-settings"><summary>Reading plan &amp; passage options</summary>
      ${passageList(w)}
      <button class="btn text" type="button" data-worship-action="go-plan-settings">${escapeText(activePlan(worship()).title)} · Change reading plan →</button><p class="worship-checklist-note">Passage references and notes remain offline. BSB is included for offline reading. ESV, LSB and NASB use authorized online readers or an imported local copy.</p></details>`;
  }

  function familyPanel(w) {
    const pos = position(w);
    const p = opened || pos.familyNext || passages.at(-1);
    const ahead = Math.max(0, pos.privatePrepared - pos.familyTaught);
    if (!p) return `<p>Family reading plan unavailable.</p>`;
    const prepared = Boolean(w.prepared[p.id]);
    const taught = Boolean(w.taught[p.id]);
    const note = w.notes[p.id]?.text;
    return `<div class="worship-progress">
      <span>${pos.familyTaught} passages taught</span><span>·</span>
      <span>${ahead} prepared ahead</span>
    </div>
    <div class="worship-actions" style="margin:0 0 14px">
      <button class="btn text" type="button" data-worship-action="go-plan-settings">
        ${escapeText(activePlan(worship()).title)} · Change reading plan →
      </button>
    </div>
    <section class="worship-card main">
      <span class="worship-eyebrow">${opened ? "OPEN FAMILY PASSAGE" : "NEXT FAMILY SCRIPTURE"} · ${escapeText(w.options.translation || "ESV")}</span>
      <div class="worship-card-header"><div><h2>${escapeText(p.ref)}</h2>
      <p>Teach the passage you've already studied, in your family's own pace.</p>
      </div><span class="worship-status ${prepared?"":"muted"}">${taught ? "✓ Taught" : prepared ? "Ready" : "Not yet prepared"}</span></div>
      ${!prepared && !taught ? `<div class="worship-lead-notice">This passage has not been marked prepared yet. You can review it now or choose to teach anyway.</div>` : ""}
      <div class="worship-actions">
        <button class="worship-link" type="button" data-worship-action="read-bible" data-id="${escapeText(p.id)}">Read Bible →</button>
        <button type="button" class="btn secondary" data-worship-action="review-private" data-id="${escapeText(p.id)}">My preparation notes</button>
        ${taught
          ? `<span class="worship-status">✓ Taught ${escapeText(prettyDate(w.taught[p.id]))}</span><button class="btn text" type="button" data-worship-action="undo-taught" data-id="${escapeText(p.id)}">Undo taught</button>`
          : `<button class="btn primary" type="button" data-worship-action="mark-taught" data-id="${escapeText(p.id)}">Mark as taught ✓</button>`}
      </div>
      ${note ? `<div style="margin-top:19px"><span class="worship-eyebrow">MY PRIVATE PREPARATION</span>
        <div class="worship-private-note">${escapeText(note)}</div></div>` : ""}
      <div class="worship-actions">
        <button class="btn text" type="button" data-worship-action="copy-family" data-id="${escapeText(p.id)}">Copy teaching-prep prompt →</button>
        ${opened ? `<button class="btn text" type="button" data-worship-action="close-passage">Back to next passage</button>` : ""}
      </div>
    </section>
    <div class="worship-card-placeholder">
      <strong>About the one-week preparation lead</strong>
      Aim to study about ${w.options.studyLead} passages ahead of your family. Missed readings never auto-skip. Family teaching has its own independent place, and you can repeat a passage when needed.
    </div>
    <section class="worship-card">${passageList(w)}</section>`;
  }

  function renderSunday() {
    return `<section class="worship-card main">
      <span class="worship-eyebrow">THE LORD'S DAY</span>
      <h2>Worship and rest.</h2>
      <p>Only corporate worship is scheduled today. Your private and family Scripture queues stay where you left them.</p>
      <div class="worship-actions"><button class="btn secondary" type="button" data-worship-action="go-today">Today's checklist →</button>
      <button class="btn text" type="button" data-worship-action="open-sunday-library">Open saved readings (optional) →</button></div>
    </section>
    <div class="worship-card-placeholder">Your notes remain available when you choose to open them during the week.</div>`;
  }

  function planSettings(w) {
    const active=activePlan(w);
    const original=active.id==="mark";
    const draft=original?{mode:"whole",title:"",books:[],startBook:"Genesis",startChapter:1,daysPerWeek:6}:active;
    const books=(selected)=>catalog.map(b=>`<option value="${escapeText(b.name)}" ${b.name===selected?"selected":""}>${escapeText(b.name)}</option>`).join("");
    return `<div class="section-top"><div><h2>Bible reading plans</h2>
      <p>Start anywhere. Private and family checkmarks stay separate, with no automatic skips.</p></div></div>
      <form id="reading-plan-switch" class="worship-setting-form">
        <label for="reading-active-plan">Current reading plan</label>
        <select name="activePlan" id="reading-active-plan">
          ${w.plans.map(p=>`<option value="${escapeText(p.id)}" ${p.id===active.id?"selected":""}>${escapeText(p.title)}</option>`).join("")}
        </select>
        <button class="btn secondary" type="submit">Open selected plan</button>
      </form>
      <details class="worship-detail" id="reading-plan-editor">
        <summary>${original?"Create reading plan":"Create or edit reading plan"}</summary>
        <form id="reading-plan-form" class="worship-setting-form">
          <label for="reading-title">Plan name</label>
          <input id="reading-title" name="title" type="text" maxlength="80" value="${escapeText(draft.title||"")}" placeholder="My Bible reading">
          <label for="reading-mode">Plan type</label>
          <select id="reading-mode" name="mode">
            ${[["whole","Whole Bible (66 books)"],["book","One book"],["custom","Custom book order"]].map(([id,label])=>`<option value="${id}" ${draft.mode===id?"selected":""}>${label}</option>`).join("")}
          </select>
          <label for="reading-single">Book for a one-book plan</label>
          <select id="reading-single" name="singleBook">${books(draft.books?.[0]||"Mark")}</select>
          <label for="reading-custom">Custom books in reading order (comma or line separated)</label>
          <textarea id="reading-custom" name="customBooks" rows="3" placeholder="Genesis, Exodus, Psalms, Matthew">${escapeText(draft.mode==="custom"?draft.books.join(", "):"")}</textarea>
          <label for="reading-start-book">Starting book for whole Bible or custom plans</label>
          <select id="reading-start-book" name="startBook">${books(draft.startBook||"Genesis")}</select>
          <label for="reading-start-chapter">Starting chapter</label>
          <input id="reading-start-chapter" name="startChapter" type="number" min="1" max="150" value="${draft.startChapter||1}">
          <label for="reading-days">Suggested reading days per week</label>
          <select id="reading-days" name="daysPerWeek">
            ${[1,2,3,4,5,6,7].map(n=>`<option value="${n}" ${draft.daysPerWeek===n?"selected":""}>${n} ${n===1?"day":"days"}</option>`).join("")}
          </select>
          <p class="worship-small-copy">New plans advance by chapter, not by date. Changing plans preserves the original Mark passage history. Every plan keeps its own private reading, family teaching and notes.</p>
          <div class="worship-actions">
            ${original?"":`<button class="btn secondary" type="submit" name="planAction" value="edit">Update current plan</button>`}
            <button class="btn primary" type="submit" name="planAction" value="create">Save as new plan</button>
          </div>
        </form>
      </details><div style="height:20px"></div>`;
  }

  function renderWorshipSettings(w) {
    // Saving a plan used to replace the open editor with a closed <details>,
    // collapsing the content above the current viewport and moving the page.
    const wasEditorOpen = worshipSettings.querySelector("#reading-plan-editor")?.open === true;
    const settingsVisible = document.getElementById("screen-settings")?.hidden === false;
    const scrollPosition = settingsVisible ? window.scrollY : null;
    const o = w.options;
    const leads = [3,4,5,6,7,8,10,12];
    worshipSettings.innerHTML = planSettings(w) + `<div class="section-top"><div>
      <h2>Worship preferences</h2>
      <p>Only show the modules you use. These settings belong to your account.</p>
      </div></div>
      <form id="worship-module-form" class="worship-setting-form">
        <label class="small-toggle"><input type="checkbox" name="privateEnabled" ${o.privateEnabled ? "checked":""}>Private Scripture study</label>
        <label class="small-toggle"><input type="checkbox" name="familyEnabled" ${o.familyEnabled ? "checked":""}>Family Scripture teaching</label>
        <label for="worship-study-lead">Study lead (passages ahead)</label>
        <select id="worship-study-lead" name="studyLead">
          ${leads.map(n=>`<option value="${n}" ${o.studyLead===n?"selected":""}>${n} passages ${n===6?"· about one week":""}</option>`).join("")}
        </select>
        <p class="worship-small-copy">Not a deadline. Missed readings stay in place and family teaching never advances automatically.</p>
        <button type="submit" class="btn secondary">Save worship settings</button>
      </form>`;
    const editor = worshipSettings.querySelector("#reading-plan-editor");
    if (editor && wasEditorOpen) editor.open = true;
    // Keep the same viewport even when a form is recreated after a save.
    if (scrollPosition !== null) window.scrollTo({ top: scrollPosition, behavior: "instant" });
  }

  function previewOvernightWork() {
    const form = byId("worship-work-form");
    const hint = byId("worship-shift-preview");
    if (!form || !hint) return;
    const start = form.elements.namedItem("workStart")?.value || "";
    const end = form.elements.namedItem("workEnd")?.value || "";
    if (!start || !end || start === end) {
      hint.textContent = "A shift starting at 9 PM and ending at 2 AM finishes the next day.";
    } else if (start > end) {
      hint.textContent = "Overnight: " + displayClock(start) + " → " +
        displayClock(end) + " next day. The shift belongs to its starting workday.";
    } else {
      hint.textContent = "Same-day shift: " + displayClock(start) + " → " + displayClock(end) + ".";
    }
  }
  function renderWorkSettings(w) {
    const host = workSettings;
    const settingsVisible = document.getElementById("screen-settings")?.hidden === false;
    const scrollPosition = settingsVisible ? window.scrollY : null;
    const o = w.options;
    const days=[["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6],["Sun",0]];
    host.innerHTML = `<div class="section-top"><div>
        <h2>Protect my work time</h2><p>Protect paid work and career growth. Overnight shifts are supported.</p>
      </div></div>
      <form id="worship-work-form" class="worship-setting-form">
        <div class="work-time-grid">
          <div><label for="worship-work-start">Shift starts</label><input type="time" id="worship-work-start" name="workStart" value="${escapeText(o.workStart)}"></div>
          <div><label for="worship-work-end">Shift ends</label><input type="time" id="worship-work-end" name="workEnd" value="${escapeText(o.workEnd)}"></div>
        </div>
        <p class="worship-small-copy" id="worship-shift-preview" role="status"></p><p class="worship-small-copy">Choose the weekday each shift <strong>starts</strong>. Example: Monday 9 PM–Tuesday 2 AM is a Monday shift. Leave both hours blank if your schedule varies.</p>
        <div class="weekday-picker" role="group" aria-label="Work days">
          ${days.map(([label,num])=>`<label><input type="checkbox" name="workDay" value="${num}" ${o.workDays.includes(num) ? "checked":""}>${label}</label>`).join("")}
        </div>
        <label class="small-toggle"><input type="checkbox" name="workProtection" ${o.workProtection?"checked":""}>Highlight my work window in Steward</label>
        <button class="btn primary" type="submit">Save work hours</button>
      </form>
      <p class="worship-small-copy">For overnight shifts, Today keeps the starting day’s plan until your shift ends, even after midnight. This does not silence phone notifications.</p><p class="worship-small-copy">You can configure a certification or career skill in Personalize.</p>`;
    previewOvernightWork();
    if (scrollPosition !== null) window.scrollTo({ top: scrollPosition, behavior: "instant" });
  }

  function renderTodaySummary() {
    const raw = worship();
    refreshPassages(raw);
    const w = viewState(raw);
    if (isLordsDay() || !current().profileReady) {
      summary.hidden = true;
      workBanner.hidden = true;
      return;
    }
    const pos=position(w), shift=onShift(w);
    workBanner.hidden = !current().settings.responsibilitiesEnabled;
    workBanner.dataset.onshift = String(shift);
    const start=w.options.workStart, end=w.options.workEnd;
    const range = start && end ? displayClock(start) + " – " + displayClock(end) +
      (bridge.workContext().overnight ? " (next day)" : "") : "";
    const workText = shift ? "On your scheduled shift: " + range + "."
      : range ? "Scheduled work window: " + range + "."
      : "Choose your hours in Settings if you use optional work planning.";
    workBanner.innerHTML = `<span aria-hidden="true">◷</span><div><strong>${shift ? "On shift · Work first" : "Work & professional growth"}</strong>
      <p>${workText}</p></div>
      <button type="button" class="text-action" data-worship-action="work-settings">Work hours →</button>`;
    summary.hidden = !(w.options.privateEnabled||w.options.familyEnabled);
    const next=pos.privateNext, fam=pos.familyNext;
    summary.innerHTML = `<div class="worship-today-compact"><div>
      <span class="worship-eyebrow">WORSHIP · CONTINUE WHERE YOU STOPPED</span>
      <h2>${w.options.privateEnabled&&w.options.familyEnabled?'Scripture & family worship':
         w.options.privateEnabled?'Scripture & prayer':'Family worship'}</h2>
      <p>${w.options.privateEnabled && next ? `Private: ${escapeText(next.ref)}` : ""}${w.options.privateEnabled&&w.options.familyEnabled?" · ":""}${w.options.familyEnabled && fam ? `Family: ${escapeText(fam.ref)}` : ""}</p>
    </div>
    <div class="worship-actions">
      ${w.options.privateEnabled ? `<button type="button" class="btn secondary" data-worship-action="go-private">Personal worship →</button>` : ""}
      ${w.options.familyEnabled ? `<button type="button" class="btn secondary" data-worship-action="go-family">Family worship →</button>` : ""}
    </div></div>`;
    if (shift) summary.querySelector("p").textContent = "Your place is saved. Return to worship when you have a suitable opportunity.";
  }

  function privateGuided(w,modules){
    const prayer=modules.prayer?.("private")||"";
    const mode=privateMode;
    const nav=(key,label)=>'<button type="button" class="btn secondary" data-worship-action="private-mode" data-id="'+key+'" aria-pressed="'+String(mode===key)+'">'+label+'</button>';
    const previous=mode==="observe"?"scripture":mode==="prayer"?"observe":"";
    const next=mode==="scripture"?"observe":mode==="observe"?"prayer":"";
    const prayerGuide='<section class="worship-card main" aria-label="Personal prayer"><h2>Pray.</h2><p>Thank God, confess sin, ask for his help and pray for others. You can begin with the pattern Jesus teaches in Matthew 6:9–13. A few sincere words are enough; this is not a quota.</p></section>';
    const label={scripture:"1 of 3 · Scripture",observe:"2 of 3 · Reflect",prayer:"3 of 3 · Prayer",overview:"Worship overview"}[mode];
    return '<details class="quiet-gear private-flow-jump" id="private-flow-jump"><summary>'+label+'<span class="private-jump-hint">Go to step</span></summary><div class="private-flow-nav" aria-label="Private worship view">'+nav("scripture","Scripture")+nav("observe","Reflect")+nav("prayer","Prayer")+nav("overview","Overview")+'</div></details>'+
      '<div class="private-flow-step"'+(mode==="prayer"?" hidden":"")+'>'+privatePanel(w,mode)+'</div>'+
      '<div class="private-flow-step"'+(mode==="prayer"||mode==="overview"?"":" hidden")+'>'+prayerGuide+
        (prayer?'<details class="worship-detail" id="private-prayer-list"><summary>My prayer requests</summary>'+prayer+'</details>':"")+'</div>'+
      '<div class="private-flow-footer">'+(previous?'<button type="button" class="btn secondary" data-worship-action="private-mode" data-id="'+previous+'">← '+(previous==="scripture"?"Scripture":"Reflect")+'</button>':"")+
      (next?'<button type="button" class="btn primary" data-worship-action="private-mode" data-id="'+next+'">Next: '+(next==="observe"?"Reflect":"Prayer")+' →</button>':'<button class="btn primary" type="button" data-worship-action="go-today">Finish → Today</button>')+'</div>';
  }

  function render() {
    const raw = worship();
    refreshPassages(raw);
    if(restoreOpened){if(restoreOpened.scope===scope()&&restoreOpened.day===bridge.dayKey()&&restoreOpened.plan===activePlan(raw).id&&view==="private")opened=getPassage(restoreOpened.id)||null;restoreOpened=null;}
    const w=viewState(raw);
    privateTab.hidden = !w.options.privateEnabled;
    familyTab.hidden = !w.options.familyEnabled;
    if (view === "private" && !w.options.privateEnabled && w.options.familyEnabled) view="family";
    if (view === "family" && !w.options.familyEnabled && w.options.privateEnabled) view="private";
    privateTab.setAttribute("aria-selected",String(view==="private"));
    familyTab.setAttribute("aria-selected",String(view==="family"));
    if (header) header.textContent = "Continue where you left off.";
    const eyebrow=document.querySelector('#screen-worship .worship-head .eyebrow');
    if(eyebrow)eyebrow.textContent=w.options.familyEnabled?'SCRIPTURE · PREPARATION · FAMILY':
      'SCRIPTURE · PRAYER · STUDY';
    if (isLordsDay() && !sundayBrowse) {
      root.innerHTML=renderSunday();
    } else if (!w.options.privateEnabled && !w.options.familyEnabled) {
      root.innerHTML=`<section class="worship-card"><h2>Worship modules are off.</h2><p>Enable Private or Family Worship under Settings when you're ready.</p>
      <button type="button" class="btn secondary" data-worship-action="go-settings">Open settings →</button></section>`;
    } else {
      const modules=window.StewardDiscipleship||{};
      const openedDetails=Array.from(root.querySelectorAll?.("details[id][open]")||[]).map(x=>x.id);
      const wasVisible=document.getElementById("screen-worship")?.hidden===false;
      const where=wasVisible?window.scrollY:null;
      root.innerHTML=view==="family"?
        (window.StewardFamilyFlow?.render?.({
          passage:opened||position(w).familyNext||passages.at(-1),passages,w
        })||familyPanel(w)):
        privateGuided(w,modules)+
        (privateMode==="overview"&&current().discipleship?.modules.confession?
          '<details class="worship-detail worship-confession-optional"><summary>Personal 1689 Confession study · optional</summary>'+
            (modules.confession?.()||"")+'</details>':"");
      for(const id of openedDetails){
        const details=document.getElementById(id);
        if(details&&details.tagName==="DETAILS")details.open=true;
      }
      if(where!==null)window.scrollTo({top:where,behavior:"instant"});
    }
    rememberWorshipView();rememberOpened(raw);renderTodaySummary();
  }

  function setView(nextView,preserve=false) {
    if (!preserve) { flushNotes();opened=null; }
    view=nextView;
    rememberWorshipView();render();
  }

  function goWorship(which) {
    flushNotes();
    view=which;
    rememberWorshipView();opened=null;
    const nav= document.querySelector('[data-tab="worship"]');
    if(nav) nav.click();
    render();
  }

  function flushNotes() {
    if (noteDebounce) { clearTimeout(noteDebounce);noteDebounce=null; }
    const node=byId("worship-notes-text");
    if (node && node.dataset.passage) saveNotes(node.dataset.passage,node.value);
  }
  function saveNotes(id,text) {
    const currentText=progressFor(worship()).notes[id]?.text||"";
    const normalized=String(text||"").slice(0,8000);
    if (currentText===normalized) return;
    savingNotes=true;
    try {
      modifyProgress((w)=>{
        if(!normalized.trim()) delete w.notes[id];
        else w.notes[id]={text:normalized,updatedAt:new Date().toISOString()};
      });
    } finally { savingNotes=false; }
  }

  function noteInput(event) {
    if (event.target?.id!=="worship-notes-text") return;
    const node=event.target,id=node.dataset.passage;
    clearTimeout(noteDebounce);
    noteDebounce=setTimeout(()=>{noteDebounce=null;saveNotes(id,node.value)},650);
  }

  async function action(event) {
    const button=event.target.closest("[data-worship-action]");
    if(!button) return;
    const a=button.dataset.worshipAction,id=button.dataset.id;
    const p=getPassage(id),w=viewState(worship());
    if(a==="open-sunday-library"){sundayBrowse=true;opened=null;render();return;}
    if(a==="read-bible"&&p){
      flushNotes();
      if(window.StewardBible?.open) window.StewardBible.open(p.search,{passageId:view==="private"?p.id:null});
      else showToast("Bible reader is not ready. Reload Steward to receive the update.");
      return;
    }
    if(a==="private-mode"&&["scripture","observe","prayer","overview"].includes(id)){flushNotes();const jump=root.querySelector?.("#private-flow-jump");if(jump)jump.open=false;const gear=root.querySelector?.("#private-reading-settings");if(gear)gear.open=false;privateMode=id;rememberWorshipView();render();root.querySelector?.("#private-flow-jump>summary")?.focus?.();return;}
    if(a==="go-private") { goWorship("private");return; }
    if(a==="go-family") { goWorship("family");return; }
    if(a==="undo-recent-read"){
      const old=recentRead,previous=old&&getPassage(old.id);
      if(!old||old.planId!==activePlan(worship()).id||!previous)return;
      flushNotes();
      modifyProgress(next=>{delete next.read[old.id];delete next.prepared[old.id];});
      recentRead=null;opened=previous;render();showToast("Reading completion undone.");return;
    }
    if(a==="go-today") { if(view==="private"){flushNotes();opened=null;privateMode="scripture";rememberWorshipView();rememberOpened(worship());} document.querySelector('[data-tab="today"]')?.click();return; }
    if(a==="go-plan-settings"){
      flushNotes();
      if(bridge.openSettingsCategory)bridge.openSettingsCategory("worship");else document.querySelector('[data-tab="settings"]')?.click();
      setTimeout(()=>worshipSettings.scrollIntoView({block:"start",behavior:"smooth"}),10);
      return;
    }
    if(a==="go-settings"||a==="work-settings"){
      if(bridge.openSettingsCategory)bridge.openSettingsCategory(a==="work-settings"?"rhythm":"worship");else document.querySelector('[data-tab="settings"]')?.click();
      setTimeout(()=>{if(a==="work-settings")workSettings.scrollIntoView({block:"center",behavior:"smooth"});},10);
      // Settings category is selected above; no scrolling to a hidden card.
      return;
    }
    if(a==="jump-passage") {
      const chosen=getPassage(byId("worship-jump")?.value);
      if (chosen) {flushNotes();opened=chosen;if(view==="private")privateMode="scripture";render();root.scrollIntoView({block:"start"});}
      return;
    }
    if(a==="open-passage"&&p) {flushNotes();opened=p;if(view==="private")privateMode="scripture";render();root.scrollIntoView({block:"start"});return;}
    if(a==="close-passage") {flushNotes();opened=null;render();return;}
    if(a==="review-private"&&p){ flushNotes();view="private";privateMode="scripture";opened=p;render();return; }
    if((a==="copy-study"||a==="copy-family")&&p){
      flushNotes();
      const good=await putClipboard(copyPrompt(p,a==="copy-family"));
      showToast(good?"Study prompt copied. Paste it where you want to study.":"Copy not available; please try a browser that permits copying.");
      return;
    }
    if(a==="save-note"&&p){
      flushNotes();
      showToast("Study notes saved.");
      return;
    }
    if(!p) return;
    const alreadyRead=Boolean(w.read[id]),prepared=Boolean(w.prepared[id]),taught=Boolean(w.taught[id]);
    if(a==="mark-read"){
      if(alreadyRead) return;
      if(!window.confirm(`Finished reading ${p.ref}? This records your private reading checkmark, not family completion.`))return;
      flushNotes();
      if(privateMode!=="overview")opened=p;
      modifyProgress((next)=>{next.read[id]=new Date().toISOString();});
       recentRead={id,ref:p.ref,planId:activePlan(worship()).id};
      if(privateMode==="overview"&&opened?.id===id)opened=null;
      render();showToast(p.ref+" marked as read.");return;
    }
    if(a==="undo-read"){
      if(!alreadyRead || !window.confirm(`Undo the reading checkmark for ${p.ref}?`))return;
      flushNotes();
      modifyProgress((next)=>{delete next.read[id];delete next.prepared[id];});
      recentRead=null;opened=p;render();showToast("Reading checkmark removed.");return;
    }
    if(a==="mark-prepared"){
      if(prepared || !alreadyRead)return;
      if(!window.confirm(`Mark ${p.ref} prepared for family teaching?`))return;
      flushNotes();
      modifyProgress((next)=>{next.prepared[id]=new Date().toISOString();});
      render();showToast("Passage ready for family worship.");return;
    }
    if(a==="undo-prepared"){
      if(!prepared || !window.confirm(`Undo your preparation checkmark for ${p.ref}?`))return;
      flushNotes();
      modifyProgress((next)=>{delete next.prepared[id];});
      render();return;
    }
    if(a==="mark-taught"){
      if(taught)return;
      const needsPrep=!prepared;
      const message=needsPrep
        ? `${p.ref} has not been marked prepared. Did you teach it with your family anyway?`
        : `Did you teach ${p.ref} with your family?`;
      if(!window.confirm(message))return;
      flushNotes();
      modifyProgress((next)=>{next.taught[id]=new Date().toISOString();});
      if(opened?.id===id)opened=null;
      render();showToast("Family teaching recorded.");return;
    }
    if(a==="undo-taught"){
      if(!taught||!window.confirm(`Undo family teaching for ${p.ref}?`))return;
      flushNotes();
      modifyProgress((next)=>{delete next.taught[id];});
      opened=p;render();return;
    }
  }

  function switchReadingPlan(event) {
    if(event.target.id!=="reading-plan-switch")return;
    event.preventDefault();
    const selected=String(new FormData(event.target).get("activePlan")||"mark");
    const w=worship();
    if(selected===w.activePlanId||!w.plans.some(p=>p.id===selected))return;
    flushNotes();
    modify(next=>{next.activePlanId=selected;});
    opened=null;renderWorshipSettings(worship());render();
    showToast("Reading plan changed. Your earlier progress remains saved.");
  }
  function saveReadingPlan(event) {
    if(event.target.id!=="reading-plan-form")return;
    event.preventDefault();
    const form=new FormData(event.target);
    const mode=String(form.get("mode")||"whole");
    if(!["whole","book","custom"].includes(mode))return;
    const bookNames=new Set(catalog.map(x=>x.name));
    const one=String(form.get("singleBook")||"Mark");
    const custom=String(form.get("customBooks")||"").split(/[,\n]+/).map(x=>x.trim()).filter(Boolean);
    if(mode==="book"&&!bookNames.has(one)){showToast("Select a valid book.");return;}
    if(mode==="custom"&&(!custom.length||custom.some(x=>!bookNames.has(x))||new Set(custom).size!==custom.length)){
      showToast("Enter unique, exact canonical book names for a custom plan.");return;
    }
    const selected=mode==="whole"?catalog.map(b=>b.name):mode==="book"?[one]:custom;
    const requested=String(form.get("startBook")||"");
    const startBook=mode==="book"?one:(selected.includes(requested)?requested:selected[0]);
    const maxChapter=catalog.find(b=>b.name===startBook)?.chapters||1;
    const startChapter=Number(form.get("startChapter"));
    if(!Number.isInteger(startChapter)||startChapter<1||startChapter>maxChapter){
      showToast("Starting chapter for "+startBook+" must be 1 to "+maxChapter+".");return;
    }
    const title=String(form.get("title")||"").trim().slice(0,80)||
      (mode==="whole"?"Whole Bible":mode==="book"?one:"Custom reading");
    const daysPerWeek=Math.max(1,Math.min(7,Number(form.get("daysPerWeek"))||6));
    const currentPlan=activePlan(worship());
    const editing=event.submitter?.value==="edit"&&currentPlan.id!=="mark";
    if(!editing&&worship().plans.length>=12){showToast("Maximum 12 saved plans.");return;}
    const question=editing?
      "Update the current plan? Existing checkmarks and notes will remain, including those for removed readings.":
      "Create a separate plan? Your existing plan and progress will be preserved.";
    if(!window.confirm(question))return;
    flushNotes();
    const id=editing?currentPlan.id:"plan-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
    const plan={id,title,mode,books:mode==="whole"?[]:selected,startBook,startChapter,daysPerWeek};
    modify(next=>{
      if(editing) {
        const index=next.plans.findIndex(p=>p.id===id);
        if(index>=0)next.plans[index]=plan;
      } else {
        next.plans.push(plan);
        next.planProgress[id]={read:{},prepared:{},taught:{},notes:{}};
      }
      next.activePlanId=id;
    });
    opened=null;renderWorshipSettings(worship());render();
    showToast(editing?"Reading plan updated.":"Reading plan saved.");
  }

  function saveWorshipSettings(event) {
    if (event.target.id !== "worship-module-form") return;
    event.preventDefault();
    const fd = new FormData(event.target);
    modify((w) => {
      w.options.privateEnabled=fd.has("privateEnabled");
      w.options.familyEnabled=fd.has("familyEnabled");
      w.options.studyLead=Number(fd.get("studyLead"))||6;
    });
    renderWorshipSettings(worship());
    showToast("Worship preferences saved.");
  }

  function saveWorkSettings(event) {
    if(event.target.id!=="worship-work-form")return;
    event.preventDefault();
    const form=event.target,fd=new FormData(form);
    const start=String(fd.get("workStart")||"").trim(),end=String(fd.get("workEnd")||"").trim();
    if((!start)!==(!end)||start&&end&&start===end){
      showToast("Set both start and end times, or leave both blank. They cannot be the same.");return;
    }
    const days=fd.getAll("workDay").map(Number);
    modify((w)=>{
      w.options.workStart=start;w.options.workEnd=end;w.options.workDays=days;
      w.options.workProtection=fd.has("workProtection");
    });
    renderWorkSettings(worship());renderTodaySummary();showToast("Work schedule saved.");
  }

  root.addEventListener("click",action);
  root.addEventListener("input",noteInput);
  root.addEventListener("focusout",(event)=>{
    if(event.target?.id==="worship-notes-text"){
      const node=event.target;
      saveNotes(node.dataset.passage,node.value);
    }
  });
  summary.addEventListener("click",action);
  workBanner.addEventListener("click",action);
  workSettings.addEventListener("submit",saveWorkSettings);
  workSettings.addEventListener("input",previewOvernightWork);
  worshipSettings.addEventListener("submit",saveWorshipSettings);
  worshipSettings.addEventListener("submit",switchReadingPlan);
  worshipSettings.addEventListener("submit",saveReadingPlan);
  privateTab.addEventListener("click",()=>setView("private"));
  familyTab.addEventListener("click",()=>setView("family"));
  window.addEventListener("steward:discipleship-updated",()=>{
    flushNotes();render();
  });
  window.addEventListener("steward:worship-updated",()=>{if(!savingNotes){render();renderWorkSettings(worship());renderWorshipSettings(worship());}else{renderTodaySummary();}});
  window.addEventListener("steward:data-updated",()=>{
    // Cloud readback is authoritative: don't overwrite incoming records with an
    // outdated on-screen textarea that survived from before the remote update.
    clearTimeout(noteDebounce);
    noteDebounce=null;
    opened=null;
    render();
    renderWorkSettings(worship());
    renderWorshipSettings(worship());
  });
  window.addEventListener("steward:local-change",renderTodaySummary);
  window.addEventListener("steward:day-changed",()=>{
    opened = null;
    sundayBrowse = false;
    privateMode="scripture";rememberWorshipView();
    render();
  });
  window.addEventListener("pagehide",flushNotes);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flushNotes();});
  window.setInterval(renderTodaySummary,60000);
  function completeFamilyPassage(id){
    const p=getPassage(id),w=viewState(worship());
    if(!p)return false;
    if(w.taught[id])return true;
    const reason=!w.prepared[id]?
      p.ref+" is not marked prepared. Did you teach it with your family anyway?":
      "Mark "+p.ref+" as taught with your family?";
    if(!window.confirm(reason))return false;
    flushNotes();
    modifyProgress(next=>{next.taught[id]=new Date().toISOString();});
    modify(w=>{if(w.familyFocusId===id)w.familyFocusId="";});
    opened=null;render();showToast("Family teaching recorded.");
    return true;
  }
  window.StewardWorship=Object.freeze({
    openPrivate:()=>goWorship("private"),
    openFamily:()=>goWorship("family"),
    refresh:render,completeFamilyPassage,
    hasPassage:id=>!!getPassage(id),
    noteFor:id=>progressFor(worship()).notes[id]?.text||"",
    saveReaderNote:(id,text)=>{if(getPassage(id))saveNotes(id,text);},
    workOnShift:()=>onShift(worship())
  });
  renderWorkSettings(worship());
  renderWorshipSettings(worship());
  render();
})();
