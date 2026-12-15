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
console.log("PASS: EPUB units are deterministic, Claude prompt is ready, imported ranges are mapped, mismatches are blocked.");
