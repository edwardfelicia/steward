// Regression: saving settings / receiving cloud data must not scroll to the top.
// Deliberate navigation between tabs must still start at the top.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const match = html.match(/<script>\s*([\s\S]*?)<\/script>/);
assert.ok(match, "Steward inline script exists");
const src = match[1];
function extract(start, end) {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, "Found function: " + start);
  return src.slice(i, j);
}
const switchTab = extract("  function switchTab(", "  function energyButtons()");
const renderAll = extract("  function renderAll()", "  function openTask(");
const actions = [];
const screens = ["today", "worship", "books", "more", "later", "settings"].map(tab => ({id: "screen-" + tab, hidden: true}));
const nav = screens.map(s => ({
  dataset: {tab: s.id.slice(7)}, classList: {toggle() {},contains(){return true;}},
  setAttribute() {},removeAttribute() {}
}));
const document = {
  querySelectorAll(selector) {
    if (selector === ".screen") return screens;
    if (selector === "[data-tab]") return nav;
    throw Error("Unexpected selector: " + selector);
  }
};
const window = {scrollTo(args) { actions.push({scroll: args.top}); }, StewardBooks: {render() {}}};
const context = vm.createContext({document,window,setTheme() {},renderNavigation() {},renderToday() {},renderLater() {},renderSettings() {}});
vm.runInContext(`let activeTab="settings";${switchTab}\n${renderAll}
  window.testNav=tab=>switchTab(tab);
  window.testRender=()=>renderAll();`,context);
window.testRender();
assert.equal(actions.length,0,"Cloud readback must not cause a scroll-to-top");
assert.equal(screens.find(s=>s.id==="screen-settings").hidden,false);
window.testNav("books");
assert.equal(actions.length,1,"Navigating to a new tab must scroll to the top");
window.testNav("settings");
assert.equal(actions.length,2,"Navigating back to Settings still resets the scroll");
window.testRender();
assert.equal(actions.length,2,"Saving settings must not scroll to the top");
const worship = fs.readFileSync("worship.js","utf8");
assert.match(worship,/id="reading-plan-editor"/,"Reading-plan editor has a stable ID");
assert.match(worship,/wasEditorOpen/,"Editor expanded state is preserved");
assert.match(worship,/scrollPosition !== null/,"Dynamic settings forms preserve viewport");
const bible = fs.readFileSync("bible-reader.js","utf8");
assert.match(bible,/scrollPosition !== null/,"Bible translation settings preserve viewport");
console.log("PASS: Settings saves and cloud refresh stay put; intentional navigation scrolls to top.");
