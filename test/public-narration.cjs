'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {validateCatalog}=require('../public-narration.js');
const root='assets/public-narration',entries=validateCatalog(JSON.parse(fs.readFileSync(path.join(root,'catalog.json'),'utf8'))),manifest=JSON.parse(fs.readFileSync('assets/bibles/manifest.json','utf8'));
const files=new Set(['catalog.json']);
for(const e of entries){const parts=e.reference.match(/^(.*?) ([1-9][0-9]*)$/),book=manifest.books.find(b=>b.name===parts?.[1]);assert.ok(book&&Number(parts[2])<=book.chapters,'Unknown canonical chapter');const name=path.basename(e.path);files.add(name);const file=fs.readFileSync(e.path);assert.equal(file.length,e.bytes);assert.equal(file.subarray(0,4).toString(),'OggS');assert.equal(crypto.createHash('sha256').update(file).digest('hex'),e.sha256);}
for(const name of fs.readdirSync(root)){assert.ok(files.has(name),'Unexpected public asset '+name);assert.ok(fs.lstatSync(path.join(root,name)).isFile(),'No directory or symlink');}
assert.deepEqual(validateCatalog({version:1,entries:[]}),[]);
assert.doesNotMatch(fs.readFileSync('public-narration.js','utf8'),/webaudio\/|eng-web\/audio\/|web-public-mpj|web-public-henson/);
assert.match(fs.readFileSync('index.html','utf8'),/id="public-narration-open" hidden/);
assert.throws(()=>validateCatalog({version:1,entries:[{path:'../private.ogg'}]}));
console.log('Public narration PASS: limited Bible-only catalog, approved source metadata, byte limits, checksums and no unlisted public assets.');
