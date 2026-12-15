'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const manifest=JSON.parse(fs.readFileSync('assets/bibles/manifest.json','utf8'));
assert.equal(manifest.code,'BSB');
assert.equal(manifest.books.length,66,'All 66 books of Scripture must be bundled');
assert.equal(manifest.books[0].name,'Genesis');
assert.equal(manifest.books[65].name,'Revelation');
assert.match(manifest.license,/public domain/i);
const files=[...new Set(manifest.books.map(b=>b.file))];
assert.equal(files.length,10,'Ten reasonably sized offline BSB volumes');
const data=new Map();
let chapters=0,verses=0;
for(const path of files){
 const chunk=JSON.parse(fs.readFileSync(path,'utf8'));
 assert.equal(chunk.id,'BSB');
 assert.ok(Array.isArray(chunk.books),'Bible volume must contain books');
 for(const book of chunk.books){
  assert.ok(!data.has(book.name),'Duplicate book '+book.name);
  data.set(book.name,book);
 }
}
for(const meta of manifest.books){
 const book=data.get(meta.name);
 assert.ok(book,'Missing '+meta.name);
 assert.equal(book.chapters.length,meta.chapters,'Chapter count for '+meta.name);
 chapters+=book.chapters.length;
 for(const chapter of book.chapters){
  assert.ok(Array.isArray(chapter),'Chapter should contain verses: '+meta.name);
  verses+=chapter.filter(v=>typeof v==='string'&&v.trim()).length;
 }
}
assert.equal(data.size,66,'Every Bible book should be present once');
assert.equal(chapters,1189,'Canonical 66-book Bible has 1189 chapters');
assert.ok(verses>30000,'Full Bible verses should be included');
assert.match(data.get('Genesis').chapters[0][0],/beginning/i);
assert.match(data.get('Mark').chapters[0][0],/gospel/i);
assert.ok(data.get('Revelation').chapters[21].length>=20,'Revelation 22 must be complete');
const sw=fs.readFileSync('sw.js','utf8');
const deploy=fs.readFileSync('.github/workflows/deploy-pages.yml','utf8');
const html=fs.readFileSync('index.html','utf8');
const reader=fs.readFileSync('bible-reader.js','utf8');
new Function(reader);
for(const file of ['assets/bibles/manifest.json',...files]){
 assert.ok(sw.includes('./'+file),'Not cached for offline use: '+file);
}
const swVersion=sw.match(/steward-shell-v\d+/)?.[0];
const readerVersion=reader.match(/steward-shell-v\d+/)?.[0];
assert.ok(swVersion,'Service worker must version its offline cache');
assert.equal(readerVersion,swVersion,'Service worker and Bible reader must share the same offline cache version');
assert.ok(deploy.includes('assets/bibles/*.json'),'Volumes must deploy');
for(const id of ['bible-dialog','bible-preferences-panel','bible-reader-book','bible-reader-translation',
'bible-reader-status','bible-reader-reference','bible-text','bible-online-link','bible-import-input']){
 assert.ok(html.includes('id="'+id+'"'),'Missing Bible reader node: '+id);
}
for(const path of ['bible-reader.js','bible-reader.css'])assert.ok(deploy.includes(path),'Missing deployed reader file');
for(const code of ['BSB','ESV','LSB','NASB']) assert.ok(reader.includes(code),'Missing translation choice: '+code);
assert.ok(reader.includes('indexedDB'),'Imported texts must stay in local browser storage');
assert.ok(!html.includes('unauthorized-nasb-github-mirror'),'Never bundle copyrighted Bible copies');
console.log('Bible reader data verified:',data.size,'books;',chapters,'chapters;',verses,'verses;',files.length,'offline BSB volumes.');
