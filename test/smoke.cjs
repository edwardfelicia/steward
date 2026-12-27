'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('worship.css','utf8');
const appScripts=['cloud-sync.js','reading-data.js','shift-utils.js','bible-reader.js','worship.js','install.js','sw.js'];
for(const path of appScripts){
 const source=fs.readFileSync(path,'utf8');
 new Function(source);
 assert(source.length>100,path+' is empty');
}
const inlineStart=html.indexOf('<script>')+'<script>'.length;
const inlineEnd=html.indexOf('</script>',inlineStart);
assert(inlineStart>=8&&inlineEnd>inlineStart,'Steward core script exists');
new Function(html.slice(inlineStart,inlineEnd));
const requiredIds=['screen-today','screen-worship','screen-bible','screen-later','screen-settings',
'worship-private-tab','worship-family-tab','worship-content','worship-today-summary',
'work-window-banner','work-protection-panel','cloud-sign-in','sync-indicator'];
for(const id of requiredIds) assert(html.includes('id="'+id+'"'),id+' missing');
const requiredScripts=['reading-data.js','shift-utils.js','bible-reader.js','bible-reader.css','worship.js','worship.css'];
for(const path of requiredScripts) assert(html.includes(path),path+' not linked');
const navTabs=html.match(/(?:const|let) next = \[([^\]]+)\]\.includes\(name\)/)?.[1]||"";
for(const tab of ['today','worship','bible','books','more','later','settings','help','study'])
 assert(navTabs.includes("'"+tab+"'"),tab+' navigation missing');
assert(html.includes('id="screen-help"')&&html.includes('data-tab="help"'),'Help center must be reachable');
assert(html.includes('id="screen-more"'),'More screen must exist');
assert(html.includes('id="setup-dialog"'),'Existing users must be able to review setup');
assert(html.includes('href="./steward-simple.css"'),'Compact visual styles must be shipped');
assert(html.includes("base.worship = cleanWorship(parsed.worship)"),'Cloud data sanitizer must preserve worship');
assert(html.includes("updateWorship: (mutator)"),'Worship sync bridge missing');
assert(html.includes("if (sunday) {\n      // Sunday has one simple worship reminder"),'Sunday must remain corporate worship only');
assert(html.includes("sunday||!state.settings.responsibilitiesEnabled"),'Sunday and Bible-only users must bypass energy check-in');
assert(html.includes("work: { label: 'Work', rank: 1 }"),'Paid work needs protected priority');
assert(html.includes("currentKey = nowDayKey();"),'Planning day initialized from shift context');
assert(html.includes("window.StewardShift.context(state.worship.options)"),'Night shift date calculation missing');
assert(html.includes("new Date(currentKey + 'T12:00:00').getDay()"),'Sunday needs planning-date context');
assert(css.includes('.worship-card')&&css.includes('@media (max-width: 720px)'), 'Mobile worship CSS');
const marker=fs.readFileSync('reading-data.js','utf8');
const planCount=(marker.match(/"id": "mark-/g)||[]).length;
assert(planCount>=60&&planCount<=90, 'Reading plan should contain coherent Mark units');
const lbcf=JSON.parse(fs.readFileSync('assets/lbcf-1689.json','utf8'));
const cat=JSON.parse(fs.readFileSync('assets/baptist-catechism-1695.json','utf8'));
assert(lbcf.items.length===32,'1689 LBCF must have 32 chapters');
assert(cat.items.length===114,'1695 catechism edition must have 114 questions');
assert(lbcf.items[0].sections[0].text.length>100,'Offline LBCF text present');
assert(cat.items[0].question.length>5,'Offline catechism text present');
const sw=fs.readFileSync('sw.js','utf8');
for(const name of requiredScripts.concat(['assets/lbcf-1689.json','assets/baptist-catechism-1695.json']))
 assert(sw.includes(name),'Not available in offline shell: '+name);
console.log('Steward smoke checks passed:',planCount,'Mark passages,',lbcf.items.length,'LBCF chapters,',cat.items.length,'catechism questions');

// Import and backup guidance uses neutral personal-file wording.
for(const file of ['index.html','bible-reader.js','books-files.js','local-reader.js','reader-saved-ui.js','guided-tours.js','personal-study.js','activity.js']){
 const source=fs.readFileSync(file,'utf8');
 assert.doesNotMatch(source,/\blawfully?\b|\blawful\b/i,file+' should use neutral personal-copy wording');
}
