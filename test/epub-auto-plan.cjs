// Regression: one-upload EPUB outline, Claude sessions and auto-mapping; no manual page numbers.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const win={};
vm.runInNewContext(fs.readFileSync("epub-outline.js","utf8"),{window:win});
const service=win.StewardEpubOutline;
assert.ok(service);
const mk=(n,title)=>({
  spineIndex:n,path:"chapter"+n+".xhtml",heading:title,
  blocks:Array.from({length:12},(_,i)=>({words:115,heading:i===0?title:""}))
});
const outline=service.build([mk(1,"The beginning"),mk(2,"A second chapter")],
  {title:"Sample EPUB",author:"Test Author",fileSize:22000});
assert.equal(outline.units.length,4);
assert.equal(outline.units[0].index,1);
assert.equal(outline.units[2].spineIndex,2);
assert.equal(outline.id,service.build([mk(1,"The beginning"),mk(2,"A second chapter")],
  {title:"Sample EPUB",author:"Test Author",fileSize:22000}).id);
assert.notEqual(outline.id,service.build([mk(1,"Changed chapter"),mk(2,"A second chapter")],
  {title:"Sample EPUB",author:"Test Author",fileSize:22000}).id);
// Additional TOC metadata must NOT alter the stable v1 outline fingerprint.
// An existing saved plan must still open the exact same verified EPUB units.
const navOutline=service.build([mk(1,"The beginning"),mk(2,"A second chapter")],
  {title:"Sample EPUB",author:"Test Author",fileSize:22000,
    tocTitles:{"chapter1.xhtml":"1. The beginning"}});
assert.equal(outline.id,navOutline.id);
assert.equal(navOutline.sections[0].tocTitle,"1. The beginning");
assert.equal(navOutline.sections[0].role,"reading");
const metadata=service.build([
 {...mk(1,""),path:"OEBPS/copyright.xhtml",heading:""},
 {...mk(2,""),path:"OEBPS/part-001.xhtml",heading:"Part I"},
 {...mk(3,"The real chapter"),path:"OEBPS/part-001-chapter-001.xhtml"}
],{title:"Metadata",fileSize:1000,tocTitles:{"OEBPS/copyright.xhtml":"Copyright"}});
assert.deepEqual(JSON.parse(JSON.stringify(metadata.sections.map(s=>s.role))),["omit","part","reading"],
 "Skip explicit publisher front matter without treating part/chapter filenames as non-reading");

const sessions=[
 {id:"session-1",order:1,label:"Chapter 1",unitStart:1,unitEnd:2},
 {id:"session-2",order:2,label:"Chapter 2",unitStart:3,unitEnd:4}
];
const validated=service.validateSegments(sessions,outline);
assert.equal(validated.omitted,0);
assert.throws(()=>service.validateSegments([{unitStart:1,unitEnd:5}],outline),/valid unitStart/);
assert.throws(()=>service.validateSegments([
 {unitStart:1,unitEnd:3},{unitStart:3,unitEnd:4}],outline),/overlaps/);
const root={innerHTML:"",addEventListener(){},querySelectorAll(){return []}};
const bridge={snapshot:()=>({books:[]}),updateBooks:()=>true,notice(){},dayKey:()=>"2026-12-15"};
const context=vm.createContext({window:{...win,StewardBridge:bridge,addEventListener(){}},
  document:{getElementById:id=>id==="books-root"?root:null},
  Date,Math,console,navigator:{},Promise,CustomEvent:function(){}});
vm.runInContext(fs.readFileSync("books.js","utf8"),context);
const book={id:"book-epub1",type:"epub",title:"Sample EPUB",author:"Test Author",
  startDate:"2026-12-15",readingDays:[1,2,3,4,5],daysPerWeek:5,
  plan:{title:"",sessions:[]},completed:{},history:[]};
const prompt=context.window.StewardBooks.aiPrompt(book,outline);
assert.match(prompt,/Copy the latest generated prompt|Steward will validate|EPUB source outline ID/);
assert.match(prompt,/COMBINING consecutive short chapters/);
assert.match(prompt,/INCLUDE ambiguous units/);
assert.match(prompt,/group discussion questions/i);
assert.match(prompt,/confirmed non-reading|reading \/ uncertain/);
assert.ok(prompt.includes(outline.id));
assert.ok(prompt.includes("1 | "+outline.units[0].words+" words"));
assert.ok(!prompt.includes("SECRET PRIVATE BOOK BODY"));
const payload={schemaVersion:3,outlineId:outline.id,bookTitle:book.title,
  planTitle:"My units",sessions};
const parsed=context.window.StewardBooks.parseImport(
  "```json\n"+JSON.stringify(payload)+"\n```",book,outline);
assert.equal(parsed.outlineId,outline.id);
assert.equal(parsed.sessions[0].unitStart,1);
assert.equal(parsed.sessions[1].unitEnd,4);
assert.equal(parsed.sessions[0].pageStart,null);
assert.deepEqual(Array.from(parsed.warnings),[]);
assert.throws(()=>context.window.StewardBooks.parseImport(
  JSON.stringify({...payload,outlineId:"outline-v1-deadbeef"}),book,outline),/different EPUB outline/);
assert.throws(()=>context.window.StewardBooks.parseImport(
  JSON.stringify({...payload,sessions:[{id:"bad",order:1,label:"No bounds"}]}),book,outline),/valid unitStart/);
assert.throws(()=>context.window.StewardBooks.parseImport(
  "1. Chapter One\n2. Chapter Two",book,outline),/different EPUB outline/);
for(const file of ["local-reader.js","books-files.js","epub-outline.js"])
  new Function(fs.readFileSync(file,"utf8"));
const html=fs.readFileSync("index.html","utf8");
assert.match(html,/epub-outline\.js/);
assert.match(html,/unitIndex:/);
assert.match(html,/unitStart:/);

// Regression fixture contains only verified structural headings, section roles
// and approximate unit counts. No book text is uploaded or checked into GitHub.
const counts=[10,234,17,91,704,109,5,537,102,808,107,998,111,4,731,95,977,102,802,100,2,881,110,806,97,737,107,4,728,106,721,88,436,370,414,70,9];
const spines=[2,3,4,5,6,6,7,8,8,9,9,10,10,11,12,12,13,13,14,14,15,16,16,17,17,18,18,19,20,20,21,21,22,22,22,23,24];
const labels=["Enough in Christ","EPUB section 3","EPUB section 4","Contents","Introduction","Group Discussion Questions",
"When Christ Is Not Enough","When Rest Feels Dangerous","Group Discussion Questions","When Enough Becomes a System",
"Group Discussion Questions","When the Lie Feels Spiritual","Group Discussion Questions","When Christ Is Replaced",
"Seeking Approval","Group Discussion Questions","Misunderstanding Grace","Group Discussion Questions",
"Turning Faith into Effort","Group Discussion Questions","Recovering Enough","From Transaction to Relationship",
"Group Discussion Questions","The Voice You Trust","Group Discussion Questions","Fireproof, Not Escape",
"Group Discussion Questions","How Christ Is Enough","Grace is Trust; Not Technique","Group Discussion Questions",
"When Exhaustion Takes Over","Group Discussion Questions","Enough Is Not a Feeling; It Is a Person",
"Christ Is Enough for Your Standing","Christ Is Enough for Your Assurance","About the Author","Also by Jon Moffitt"];
const names={6:"Introduction",7:"When Christ Is Not Enough",8:"When Rest Feels Dangerous",
9:"When Enough Becomes a System",10:"When the Lie Feels Spiritual",11:"When Christ Is Replaced",
12:"Seeking Approval",13:"Misunderstanding Grace",14:"Turning Faith into Effort",
15:"Recovering Enough",16:"From Transaction to Relationship",17:"The Voice You Trust",
18:"Fireproof, Not Escape",19:"How Christ Is Enough",20:"Grace is Trust; Not Technique",
21:"When Exhaustion Takes Over",22:"Enough Is Not a Feeling; It Is a Person"};
const excluded=new Set([2,3,4,5,23,24]),part=new Set([7,11,15,19]);
const realOutline={
  id:"outline-v1-790f46cb",title:"Enough in Christ: Freedom from a Performance-Driven Life",
  units:counts.map((words,i)=>({index:i+1,spineIndex:spines[i],words,label:labels[i]})),
  sections:[...new Set(spines)].map(spineIndex=>({spineIndex,
    heading:names[spineIndex]||"",
    role:excluded.has(spineIndex)?"omit":part.has(spineIndex)?"part":"reading"}))
};
const native=service.automaticPlan(realOutline);
assert.equal(native.schemaVersion,3);
assert.equal(native.outlineId,realOutline.id);
assert.equal(native.sessions.length,7,"12 short chapters should form ~7 balanced readings, not 13 tiny ones");
assert.deepEqual(JSON.parse(JSON.stringify(native.sessions.map(s=>[s.unitStart,s.unitEnd]))),
 [[5,9],[10,13],[14,18],[19,23],[24,27],[28,32],[33,35]]);
assert(native.sessions.every((s,i)=>s.id==="session-"+(i+1)&&s.order===i+1));
assert(native.sessions.every(s=>s.notes.includes("Approximately ")));
assert(native.sessions[0].notes.includes("1, 2, 3, 4, 36, 37"));
assert.equal(service.validateSegments(native.sessions,realOutline).omitted,6);
const ambiguousOutline={...realOutline,sections:realOutline.sections.map(s=>
 s.spineIndex===3?{...s,role:"reading"}:s)};
const conservative=service.automaticPlan(ambiguousOutline);
assert(conservative.sessions.some(s=>s.unitStart<=2&&s.unitEnd>=2),
 "Never skip an ambiguous unlabeled copyright-like unit without verified metadata");
const oversized={id:"outline-v1-oversized",title:"Long chapter",
 units:[{index:1,spineIndex:1,label:"A long chapter",words:1700},
        {index:2,spineIndex:1,label:"A long chapter",words:1600},
        {index:3,spineIndex:2,label:"Another chapter",words:1300}],
 sections:[{spineIndex:1,role:"reading",heading:"A long chapter"},
           {spineIndex:2,role:"reading",heading:"Another chapter"}]};
const split=service.automaticPlan(oversized);
assert.equal(service.validateSegments(split.sessions,oversized).omitted,0);
assert(split.sessions.some(s=>s.label.includes("portion")),
 "Oversized chapter can split only at verified unit indices");
const rewritten=context.window.StewardBooks.parseImport(JSON.stringify(native),
 {...book,type:"epub",title:realOutline.title},realOutline);
assert.equal(rewritten.sessions.length,7);
assert(rewritten.sessions.every(s=>s.unitStart>0&&s.pageStart===null));
const advancedBook={...book,type:"epub",title:realOutline.title,
 plan:{title:"",sessions:[]},completed:{},history:[],mediaSize:1024,sessionProgress:{}};
context.window.StewardBridge=bridge;
bridge.snapshot=()=>({books:[advancedBook]});
context.window.StewardBookFiles={getOutline:async()=>realOutline,renderControls:()=>""};
context.window.StewardBooks.render();
assert.match(root.innerHTML,/Create automatic plan from EPUB/);
context.window.StewardBooks.showAutomaticEpubPlan(advancedBook.id).then(proposal=>{
 assert.equal(proposal.sessions.length,7);
 assert.match(root.innerHTML,/7 proposed sessions/);
 assert.match(root.innerHTML,/Confirm and update plan/);
 console.log("PASS: EPUB structure-first automatic preview, exact ID, balanced 7-session mapping and AI fallback checks.");
}).catch(error=>{console.error(error);process.exitCode=1;});

