// Schedule, carryover and reading progress regression tests.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const win={};
vm.runInNewContext(fs.readFileSync("reading-schedule.js","utf8"),{window:win});
const s=win.StewardBookSchedule;
assert.ok(s,"Book schedule module loads");
assert.equal(s.validKey("2026-12-15"),true);
assert.equal(s.validKey("2026-02-30"),false);
assert.equal(s.weekday("2026-12-15"),2,"15 December 2026 is Tuesday");
const mk=()=>({
  id:"book-testing",title:"Read a book",type:"epub",startDate:"2026-12-15",
  readingDays:[2,4],daysPerWeek:2,
  plan:{title:"Two sessions",sessions:[
    {id:"session-1",label:"Chapter 1",pageStart:1,pageEnd:20},
    {id:"session-2",label:"Chapter 2",pageStart:21,pageEnd:40},
    {id:"session-3",label:"Chapter 3",pageStart:41,pageEnd:60}
  ]},completed:{},sessionProgress:{}
});
let book=mk();
const dates=s.planDates(book,"2026-12-15");
assert.deepEqual(Array.from(dates,x=>x.date),["2026-12-15","2026-12-17","2026-12-22"]);
assert.equal(s.dueSession(book,"2026-12-15").session.id,"session-1");
assert.equal(s.dueSession(book,"2026-12-16").carried,true);
book.sessionProgress["session-1"]={percent:37,page:8};
assert.equal(s.percentage(book,book.plan.sessions[0]),37);
assert.equal(s.dueSession(book,"2026-12-16").session.id,"session-1","Unfinished session still appears");
book.completed["session-1"]="2026-12-16T15:00:00.000Z";
assert.equal(s.dueSession(book,"2026-12-16"),null,"After finishing, nothing is due today");
assert.equal(s.dueSession(book,"2026-12-17").session.id,"session-2");
assert.equal(s.percentage(book,book.plan.sessions[0]),100);
assert.equal(s.dueSession(book,"2026-12-20"),null,"Sunday has no scheduled Today reading");
assert.equal(s.dueSession(book,"2026-12-21").session.id,"session-2","Still carries after Sunday");
assert.equal(s.scheduledBooks([book], "2026-12-21").length,1);
book.completed["session-2"]="2026-12-21T12:00:00.000Z";
assert.equal(s.scheduledBooks([book],"2026-12-21").length,0);
assert.equal(s.dueSession(book,"2026-12-22").session.id,"session-3");
book=mk();book.readingDays=[1,2,3,4,5];
assert.deepEqual(Array.from(s.planDates(book,"2026-12-15"),x=>x.date),
 ["2026-12-15","2026-12-16","2026-12-17"]);
assert.equal(s.nextSession(book,"2026-12-15").session.id,"session-1");
// Existing old library records are migrated without discarding finished sessions.
// Reading order is independent of library order and metadata edits.
const a=mk(),b={...mk(),id:"book-second",title:"Second book"};
a.sessionProgress["session-1"]={percent:30,updatedAt:"2026-12-15T01:00:00Z"};
b.sessionProgress["session-2"]={percent:22,updatedAt:"2026-12-16T01:00:00Z"};
a.updatedAt="2026-12-17T01:00:00Z"; // metadata edit is not reading
let focus=s.todayFocus([a,b],"2026-12-16");
assert.equal(focus.book.id,b.id);
assert.equal(focus.entry.session.id,"session-2","resume the last unfinished session, even ahead of schedule");
a.sessionProgress["deleted-session"]={updatedAt:"2026-12-18T00:00:00Z"};
assert.equal(s.todayFocus([a,b],"2026-12-16").book.id,b.id,"removed sessions cannot drive recency");
assert.equal(focus.mode,"recent");
focus=s.todayFocus([a,b],"2026-12-16",a.id);
assert.equal(focus.book.id,a.id);assert.equal(focus.mode,"pinned");assert.equal(focus.others[0].book.id,b.id);
assert.equal(s.todayFocus([a,b],"2026-12-20",a.id),null,"preserve Sunday worship focus");
b.lastReadAt="2026-12-17T01:00:00Z";b.lastReadSessionId="session-2";
b.completed["session-2"]="2026-12-17T02:00:00Z";
assert.equal(s.resumeSession(b,"2026-12-17").session.id,"session-1","completed last session is not resumed");
for(const item of b.plan.sessions)b.completed[item.id]="2026-12-17T02:00:00Z";
focus=s.todayFocus([a,b],"2026-12-17",b.id);assert.equal(focus.book.id,a.id);assert.equal(focus.stalePin,true);
const free={id:"book-free",type:"epub",plan:{sessions:[]},lastReadAt:"2026-12-18T01:00:00Z",lastPosition:"epub-section:3"};
focus=s.todayFocus([a,free],"2026-12-18");assert.equal(focus.book.id,free.id);assert.equal(focus.entry,null);
const html=fs.readFileSync("index.html","utf8");
const start=html.indexOf("  function cleanBooks(input)");
const end=html.indexOf("  function cleanTask(x)",start);
assert.ok(start>0&&end>start);
const clean=vm.runInNewContext("(function(safeText,window){"+html.slice(start,end)+
  "\nreturn cleanBooks;})",{})( (v,n=180)=>String(v??"").slice(0,n),win);
const old={id:"book-old123",title:"An Existing Book",type:"physical",
  plan:{sessions:[{id:"session-1",label:"Chapter 1",pageStart:1,pageEnd:20}]},
  completed:{"session-1":"2026-12-12T00:00:00Z"},daysPerWeek:3,updatedAt:"2026-12-12T00:00:00Z"};
const cleanOld=clean([old])[0];
assert.equal(cleanOld.completed["session-1"],"2026-12-12T00:00:00Z");
assert.equal(cleanOld.plan.sessions[0].label,"Chapter 1");
assert.deepEqual(Array.from(s.daysOf(cleanOld)),[1,3,5]);
const updated=clean([{...old,readingDays:[2,5],startDate:"2026-12-15",
  sessionProgress:{"session-1":{percent:47,page:9,epubIndex:3,scrollFraction:.25}},
  plan:{sessions:[{id:"session-1",label:"Chapter 1",pageStart:1,pageEnd:20,epubStart:2,epubEnd:3}]}
}])[0];
assert.equal(updated.sessionProgress["session-1"].percent,47);
assert.equal(updated.sessionProgress["session-1"].page,9);
assert.equal(updated.plan.sessions[0].epubEnd,3);
assert.equal(updated.startDate,"2026-12-15");
const read=clean([{...old,lastReadAt:"2026-12-16T00:00:00Z",lastReadSessionId:"session-1"}])[0];
assert.equal(read.lastReadAt,"2026-12-16T00:00:00Z");assert.equal(read.lastReadSessionId,"session-1");
assert.equal(clean([{...old,lastReadAt:"not-a-date"}])[0].lastReadAt,undefined);
assert.equal(clean([{...old,lastReadAt:"2026-12-16T00:00:00Z",lastReadSessionId:"missing"}])[0].lastReadSessionId,"");
const books=fs.readFileSync("books.js","utf8");
const reader=fs.readFileSync("local-reader.js","utf8");
const files=fs.readFileSync("books-files.js","utf8");
for(const src of [reader,books,files])new Function(src);
assert.match(html,/function renderTodayBookQueue/);
assert.match(html,/data-today-book/);
assert.match(books,/openFromToday/);
assert.match(books,/saveSessionMapping/);
assert.match(books,/savePageMapping/);
assert.match(reader,/local-reader-progress/);
assert.match(reader,/reader-map-epub/);
assert.match(reader,/reader-map-pdf/);
assert.match(reader,/data-reader-action="theme"/);
assert.match(reader,/data-reader-action="complete"/);
const css=fs.readFileSync("books.css","utf8");
assert.match(css,/books-reader-dialog\[data-reader-theme="dark"\]/);
console.log("PASS: scheduled Today sessions, weekday carryover, Sunday protection, partial progress, history migration and reader wiring.");
