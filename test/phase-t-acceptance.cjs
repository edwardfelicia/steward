// Phase T automated regression guard. Device visual acceptance is a separate manual check.
"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const source=path=>fs.readFileSync(path,"utf8");
const html=source("index.html");
const simple=source("steward-simple.css");
const readerJs=source("bible-reader.js");
const readerCss=source("bible-reader.css");
const worshipCss=source("worship.css");
const worshipJs=source("worship.js");
const familyJs=source("family-flow.js");
const sw=source("sw.js");

// Installed PWA updates must fetch the same cache version used by the reader.
const swVersion=sw.match(/const CACHE_NAME = "(steward-shell-v[0-9]+)"/)?.[1];
const readerVersion=readerJs.match(/const SHELL_CACHE = "(steward-shell-v[0-9]+)"/)?.[1];
assert.ok(swVersion,"A versioned offline shell is required");
assert.equal(swVersion,readerVersion,"Reader offline cache and service worker must agree");
for(const asset of ["index.html","steward-simple.css","worship.css","family-flow.js",
  "bible-reader.js","bible-reader.css"])assert.ok(sw.includes('"./'+asset+'"'),
  "Installed PWA must cache "+asset);

// Today routes to the saved Worship cursor, never creates a new spiritual checkbox.
assert.ok(worshipJs.includes('data-worship-action="go-private"'));
assert.ok(worshipJs.includes('data-worship-action="go-family"'));
assert.equal((html.match(/id="worship-today-summary"/g)||[]).length,1);
assert.doesNotMatch(html,/renderTodayWorshipShortcuts/);
assert.ok(html.includes("window.StewardWorship?.openPrivate?.()"));
assert.ok(html.includes("window.StewardWorship?.openFamily?.()"));
assert.ok(worshipJs.includes("if (isLordsDay() || !current().profileReady)"));
assert.ok(html.includes("!d&&(sunday||!state.settings.responsibilitiesEnabled)"));

// Bible reader: visible availability notice and comfortable navigation.
assert.ok(html.includes('id="bible-reader-status" class="bible-reader-progress" role="status" aria-live="polite"'));
assert.ok(readerJs.includes("This translation is not included for offline reading."));
assert.ok(readerCss.includes(".bible-reader-tools select{min-height:44px}"));
assert.ok(readerCss.includes(".bible-reader-footer .bible-paging button{flex:1;min-width:0}"));
assert.ok(simple.includes(".worship-today-compact .worship-actions .btn{margin:0;min-height:44px}"));
assert.ok(html.includes('data-tab="bible"'));
assert.ok(html.includes('id="screen-bible"'));
assert.doesNotMatch(html,/<dialog id="bible-dialog"/);

// The family session has meaningful progress, not button-only positional context.
assert.ok(familyJs.includes('<ol class="family-flow-steps" aria-label="Family worship steps">'));
assert.ok(familyJs.includes('aria-current="step"'));
assert.ok(familyJs.includes('aria-label="Step '));
assert.ok(familyJs.includes("destination.focus?.({preventScroll:true})"));
assert.ok(worshipCss.includes(".family-flow-stage:focus{outline:2px solid var(--accent)"));

console.log("PASS: Phase T mobile control guards, Sunday/opt-in routing, reader availability, accessible family stages, and offline cache coordination.");
