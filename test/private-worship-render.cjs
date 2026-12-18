// Regression: finishing today's Bible reading must never blank Private Worship.
"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const source=fs.readFileSync("worship.js","utf8");
const start=source.indexOf("  function readControls(");
const end=source.indexOf("  function familyPanel(",start);
assert.ok(start>=0&&end>start,"The private reading renderer must exist");
const passages=[
 {id:"mark-01-01-08",ref:"Mark 1:1–8",search:"Mark 1:1-8"},
 {id:"mark-01-09-13",ref:"Mark 1:9–13",search:"Mark 1:9-13"}
];
const w={read:{},prepared:{},taught:{},notes:{},
  plans:[{id:"mark",title:"Mark (original plan)"}],activePlanId:"mark",
  options:{translation:"ESV"}};
const position=o=>{
 const first=map=>passages.find(p=>!map[p.id])||null;
 return {privateNext:first(o.read),familyNext:first(o.taught),
  leftToPrep:[...passages].reverse().find(p=>o.read[p.id]&&!o.prepared[p.id]),
  privateRead:passages.filter(p=>o.read[p.id]).length,
  privatePrepared:passages.filter(p=>o.prepared[p.id]).length,
  familyTaught:passages.filter(p=>o.taught[p.id]).length};
};
const ctx={passages,worship:()=>w,position,opened:null,recentRead:null,
  activePlan:()=>w.plans[0],prettyDate:()=>"Dec 15",
  escapeText:s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;")
};
vm.createContext(ctx);
vm.runInContext(source.slice(start,end)+"\nthis.renderPrivate=privatePanel;",ctx,{filename:"worship-private-section.js"});
function inspect(note){
 const html=ctx.renderPrivate(w);
 assert.ok(html.length>500,note+": Private Worship must have readable content");
 assert.match(html,/id="private-reading-heading"/,note+": active reading must be visible");
 assert.match(html,/Browse Mark/,note+": reading library must render");
 assert.match(html,/worship-library-details/,note+": browse control must be accessible");
 assert.match(html,/Finish|Mark as read|Read Bible|Undo read/,note+": active controls must be shown");
 return html;
}
inspect("Before reading");
w.read[passages[0].id]="2026-12-15T10:00:00Z";
inspect("After first passage");
w.read[passages[1].id]="2026-12-15T10:02:00Z";
const after=inspect("After all passages");
assert.match(after,/Mark 1:9/, "The last passage remains browsable when all are read");
assert.match(after,/Undo read/, "Finishing a plan must not remove Undo");
w.prepared[passages[0].id]="2026-12-15T10:05:00Z";
w.prepared[passages[1].id]="2026-12-15T10:06:00Z";
inspect("After reading and preparing every passage");
assert.match(source,/privatePanel\(w,mode\)/,"Live tab must continue to call the private renderer");
console.log("PASS: Private Worship stays visible when today's or an entire plan's reading is complete.");
