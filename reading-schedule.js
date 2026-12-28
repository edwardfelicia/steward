/* Shared, deterministic schedule for personal-book sessions.
   No automatic completion; overdue reading stays in Today until explicitly finished. */
(function(){
"use strict";
const MAX=250;
const validKey=value=>{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T12:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};
const dateOf=key=>new Date(key+"T12:00:00Z");
const keyOf=date=>date.toISOString().slice(0,10);
const advance=key=>{const date=dateOf(key);date.setUTCDate(date.getUTCDate()+1);return keyOf(date);};
const weekday=key=>dateOf(key).getUTCDay();
const preset=n=>({
  1:[1],2:[1,4],3:[1,3,5],4:[1,2,4,5],5:[1,2,3,4,5],
  6:[1,2,3,4,5,6],7:[0,1,2,3,4,5,6]
})[Math.max(1,Math.min(7,Number(n)||5))]||[1,2,3,4,5];
const daysOf=book=>{
  const raw=book?.readingDays;
  const clean=Array.isArray(raw)?[...new Set(raw.map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))]:[];
  return clean.length?clean:preset(book?.daysPerWeek||5);
};
function startOf(book, today){
  const raw=book?.startDate;
  if(validKey(raw))return raw;
  const created=book?.updatedAt?.slice?.(0,10);
  return validKey(created)?created:today;
}
function planDates(book,today){
  const sessions=Array.isArray(book?.plan?.sessions)?book.plan.sessions.slice(0,MAX):[];
  const start=startOf(book,today);
  if(!validKey(start))return [];
  const selected=daysOf(book);
  let cursor=start;
  return sessions.map((session,index)=>{
    if(validKey(session.dueDate)) {
      cursor=advance(session.dueDate);
      return {session, date:session.dueDate, index};
    }
    let guard=0;
    while(!selected.includes(weekday(cursor))&&guard<8){cursor=advance(cursor);guard++;}
    const due=cursor;
    cursor=advance(cursor);
    return {session,date:due,index};
  });
}
function dueSession(book,today,includeSunday=false){
  if(!validKey(today)||(!includeSunday&&weekday(today)===0))return null;
  for(const entry of planDates(book,today)){
    if(entry.date>today)continue;
    if(book?.completed?.[entry.session.id])continue;
    return {...entry, carried:entry.date<today};
  }
  return null;
}
function nextSession(book,today){
  for(const entry of planDates(book,today)){
    if(!book?.completed?.[entry.session.id])return entry;
  }
  return null;
}
function percentage(book,session){
  if(!session)return 0;
  if(book?.completed?.[session.id])return 100;
  const progress=book?.sessionProgress?.[session.id]||{};
  const pct=Number(progress.percent);
  return Number.isFinite(pct)?Math.max(0,Math.min(99,Math.round(pct))):0;
}
function progressLine(book,session){
  const pct=percentage(book,session);
  const page=Number(book?.sessionProgress?.[session.id]?.page);
  if(page>0)return pct+"% · page "+page;
  return pct+"% of this reading";
}
function scheduledBooks(books,today,includeSunday=false){
  if(!Array.isArray(books))return [];
  return books.map(book=>{
    const entry=dueSession(book,today,includeSunday);
    return entry?{book, ...entry,percent:percentage(book,entry.session)}:null;
  }).filter(Boolean);
}
// Only reading activity counts as recency. Metadata edits and browsing
// the library do not. Older backups can use their saved session timestamps.
const readTime=value=>{
  if(typeof value!=="string"||value.length>40)return 0;
  const n=Date.parse(value);return Number.isFinite(n)&&n>0?n:0;
};
function lastReading(book){
  const ids=new Set((book?.plan?.sessions||[]).map(s=>s.id));
  const explicit=book?.lastReadSessionId||"";
  let result={at:readTime(book?.lastReadAt),sessionId:ids.has(explicit)?explicit:""};
  for(const [id,p] of Object.entries(book?.sessionProgress||{})){
    if(!ids.has(id))continue;
    const at=readTime(p?.updatedAt);
    if(at>result.at)result={at,sessionId:id};
  }
  for(const [id,when] of Object.entries(book?.completed||{})){
    if(!ids.has(id))continue;
    const at=readTime(when);
    if(at>result.at)result={at,sessionId:id};
  }
  return result;
}
function resumeSession(book,today){
  if(!validKey(today))return null;
  const reading=lastReading(book);
  if(reading.at&&reading.sessionId&&!book?.completed?.[reading.sessionId]){
    const saved=planDates(book,today).find(e=>e.session.id===reading.sessionId);
    if(saved)return {...saved,carried:saved.date<today,resuming:true};
  }
  const entry=dueSession(book,today,true)||nextSession(book,today);
  return entry?{...entry,carried:entry.date<today,resuming:false}:null;
}
function focusableBooks(books){
  return (Array.isArray(books)?books:[]).filter(b=>{
    const sessions=b?.plan?.sessions||[];
    return !!b?.id&&(!sessions.length||sessions.some(s=>!b.completed?.[s.id]));
  });
}
function recentBook(books){
  return focusableBooks(books).map((book,i)=>({book,i,at:lastReading(book).at}))
    .filter(x=>x.at>0).sort((a,b)=>b.at-a.at||a.i-b.i)[0]?.book||null;
}
function todayFocus(books,today,pinnedId=""){
  if(!validKey(today)||weekday(today)===0)return null;
  const choices=focusableBooks(books);
  const pinned=choices.find(b=>b.id===pinnedId);
  const recent=recentBook(choices);
  const due=scheduledBooks(choices,today);
  const book=pinned||recent||due[0]?.book||choices[0];
  if(!book)return null;
  const entry=resumeSession(book,today);
  return {book,entry,mode:pinned?"pinned":recent?"recent":due.length?"scheduled":"optional",
    choices,others:due.filter(x=>x.book.id!==book.id),stalePin:!!pinnedId&&!pinned};
}
window.StewardBookSchedule=Object.freeze({validKey,advance,weekday,preset,daysOf,
  startOf,planDates,dueSession,nextSession,percentage,progressLine,scheduledBooks,
  lastReading,resumeSession,focusableBooks,recentBook,todayFocus});
})();
