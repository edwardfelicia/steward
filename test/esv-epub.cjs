// Crossway ESV EPUB navigation tests use only synthetic markup, never licensed text.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const reader=fs.readFileSync('local-reader.js','utf8');
const scripture=fs.readFileSync('bible-reader.js','utf8');
const a=reader.indexOf('  function bibleTextFiles(');
const b=reader.indexOf('  function updateEpubProgress()',a);
assert.ok(a>0&&b>a,'Local EPUB Bible navigator exists');
const segments=Array.from({length:66},(_,i)=>
  'OEBPS/Text/b'+String(i+1).padStart(2,'0')+'.00.Book.text.xhtml');
const epubContents=async()=>({title:'ESV® Bible',sections:segments,zip:{}});
const decodeEntry=async(_zip,path)=>{
  if(path.includes('/b01.'))return '<span class="h01001001">synthetic</span>';
  if(path.includes('/b66.'))return '<span class="h66001001">synthetic</span>';
  if(path.includes('/b41.'))return '<span class="h41001001">synthetic</span><span class="h41002001">synthetic</span>';
  return '';
};
const fakeSpan=(name,value)=>({classList:[name],
  cloneNode(){return {textContent:value,querySelectorAll(){return []}};}});
const sampleNodes=[
  fakeSpan('h41001001','Synthetic verse one'),
  fakeSpan('h41001002','Synthetic verse two'),
  fakeSpan('h41001002','continued'),
  fakeSpan('h41001003','Synthetic verse three'),
  fakeSpan('h41002001','The next chapter')
];
class DOMParser{
 parseFromString(){
  return {querySelectorAll(key){
    if(key==='span[class]')return sampleNodes;
    if(key==='p[id]')return [];
    return [];
  }};
 }
}
const api=new Function('epubContents','decodeEntry','DOMParser',
  reader.slice(a,b)+'\nreturn {bibleTextFiles,inspectBibleEpub,extractEsvVerseText,readBibleChapter};')(
  epubContents,decodeEntry,DOMParser
);
(async()=>{
  const mapped=await api.inspectBibleEpub({});
  assert.equal(mapped.format,'crossway-esv-verses-v1');
  assert.equal(mapped.books,66);
  assert.equal(mapped.sections,66);
  const verses=await api.readBibleChapter({},41,1);
  assert.equal(verses.length,3);
  assert.equal(verses[0],'Synthetic verse one');
  assert.equal(verses[1],'Synthetic verse two continued');
  assert.equal(verses[2],'Synthetic verse three');
  assert.deepEqual(await api.readBibleChapter({},41,2),['The next chapter']);
  await assert.rejects(()=>api.readBibleChapter({},68,1),/Invalid Bible book/);
  const h=scripture.indexOf('  function showVerses(');
  const t=scripture.indexOf('  function missingTranslation(',h);
  assert.ok(h>0&&t>h,'Focused Bible verse rendering exists');
  const current={book:'Mark',chapter:1,from:2,to:3};
  const textHost={innerHTML:''};
  const referenceHost={textContent:''};
  const statusHost={textContent:''};
  const show=new Function('current','textHost','referenceHost','statusHost','escapeHtml','label','$',
    'const readerTools=null; let renderedChapter=""; const chapterRef=()=>current.book+" "+current.chapter; const markSavedVerses=()=>{}; const savePlaceButton=null; const independentReading=false; let pendingVerse=0;\n'+scripture.slice(h,t)+'\nreturn showVerses;')(
      current,textHost,referenceHost,statusHost,String,x=>x,()=>null);
  show({chapters:[verses]},'ESV',{focus:true});
  assert.match(textHost.innerHTML,/Synthetic verse two/);
  assert.match(textHost.innerHTML,/Synthetic verse three/);
  assert.doesNotMatch(textHost.innerHTML,/Synthetic verse one/);
  assert.match(statusHost.textContent,/automatically/);
  console.log('PASS: 66-book ESV EPUB detection, local chapter mapping, and planned-verse focus.');
})().catch(error=>{console.error(error);process.exitCode=1;});
