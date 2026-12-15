// Node regression checks for physical book plan input and data safety.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const root={innerHTML:"",addEventListener(){}};
let books=[];
const bridge={
 snapshot:()=>({books:structuredClone(books)}),
 updateBooks:fn=>{const draft=structuredClone(books);fn(draft);books=draft;return true;},
 notice(){}
};
const appWindow={StewardBridge:bridge,addEventListener(){}};
const context=vm.createContext({window:appWindow,document:{getElementById:id=>id==="books-root"?root:null},
  navigator:{},console,Date,Math,Promise,CustomEvent:function(){}});
vm.runInContext(fs.readFileSync("books.js","utf8"),context,{filename:"books.js"});
const api=appWindow.StewardBooks;
assert.ok(api);
const book={id:"book-test123",title:"A Physical Book",author:"Author",totalPages:120,
  toc:"Chapter 1 (pp. 1-20)\nChapter 2 (pp. 21-45)",daysPerWeek:4,
  plan:{title:"",sessions:[]},completed:{},history:[]};
books=[book];
const sample={schemaVersion:1,bookTitle:book.title,planTitle:"Slow study",
  sessions:[{id:"s-1",order:1,label:"Chapter 1",pageStart:1,pageEnd:20},
            {id:"s-2",order:2,label:"Chapter 2",pageStart:21,pageEnd:45}]};
const plan=api.parseImport("### JSON\n```json\n"+JSON.stringify(sample)+"\n```",book);
assert.equal(plan.sessions.length,2);
assert.equal(plan.sessions[0].pageEnd,20);
assert.equal(plan.title,"Slow study");
const text=api.parseImport("1. Chapter 1 pages 1-20\n2. Chapter 2 pages 21-45",book);
assert.equal(text.sessions.length,2);
assert.equal(text.sessions[0].pageEnd,20);
const prompt=api.aiPrompt(book);
assert.match(prompt,/Return valid JSON/);
assert.match(prompt,/DO NOT invent/);
assert.throws(()=>api.parseImport(JSON.stringify({...sample,sessions:[{id:"X",label:"Wrong",pageStart:121}]}),book),/exceeds/);
assert.throws(()=>api.parseImport(JSON.stringify({...sample,sessions:[{id:"dup",label:"a"},{id:"dup",label:"b"}]}),book),/Duplicate/);
assert.throws(()=>api.parseImport("I will maybe read this soon",book),/No usable/);
for(const file of ["local-reader.js","books-files.js","bible-reader.js"]){
 new Function(fs.readFileSync(file,"utf8"));
}
console.log("PASS: AI plan JSON/text parsing, page validation, duplicate protection, local book reader syntax");
