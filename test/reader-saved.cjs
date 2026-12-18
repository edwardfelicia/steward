'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const fakeWindow={indexedDB:null,crypto:webcrypto,Blob,addEventListener(){},dispatchEvent(){},StewardBufferedAudio:{chunksFor:doc=>doc.blocks.map((b,i)=>({start:b.first,end:b.last,segment:i,paragraphEnd:true}))}};
const context={window:fakeWindow,crypto:webcrypto,Blob,TextEncoder,TextDecoder,DataView,Uint8Array,ArrayBuffer,Event:class{},localStorage:{getItem:()=>null},console};
vm.runInNewContext(fs.readFileSync('reader-saved.js','utf8'),context);const s=fakeWindow.StewardSavedAudio;
const make=(id='bible:BSB:John 1:1',text='Original test text only.')=>({id,owner:'bible',blocks:[{text,first:0,last:4}],words:[{},{},{},{}]});
function wav(){const a=new ArrayBuffer(48),d=new DataView(a),put=(p,t)=>[...t].forEach((c,i)=>d.setUint8(p+i,c.charCodeAt()));put(0,'RIFF');d.setUint32(4,40,true);put(8,'WAVE');put(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,24000,true);d.setUint32(28,48000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);put(36,'data');d.setUint32(40,4,true);return a;}
(async()=>{
 const doc=make(),blob=new Blob([wav()]);const p=await s.pack({doc,voice:'am_michael',chunks:[{start:0,end:4,segment:0,paragraphEnd:true,blob}]});
 assert.equal(p.manifest.bytes,48);assert.equal(p.manifest.source.length,64);assert.equal((await s.validate(doc,p.manifest,p.blobs)).voice,'am_michael');
 assert.notEqual((await s.descriptor(make('bible:ESV:John 1:1'))).source,p.manifest.source,'translation changes invalidate');
 assert.notEqual((await s.descriptor(make(undefined,'Changed test text only.'))).source,p.manifest.source,'text changes invalidate');
 await assert.rejects(()=>s.validate(make('wrong'),p.manifest,p.blobs),/does not match/);
 await assert.rejects(()=>s.validate(doc,{...p.manifest,revision:'future'},p.blobs),/does not match/);
 const bad=wav();new Uint8Array(bad)[47]=1;await assert.rejects(()=>s.validate(doc,p.manifest,[new Blob([bad])]),/damaged/);
 const header=new TextEncoder().encode(JSON.stringify(p.manifest)),prefix=new Uint8Array(12);prefix.set(new TextEncoder().encode('STWAUD1\n'));new DataView(prefix.buffer).setUint32(8,header.length,true);
 const file=new Blob([prefix,header,...p.blobs]);assert.equal((await s.parseFile(file,doc)).manifest.source,p.manifest.source);
 await assert.rejects(()=>s.parseFile(new Blob(['not narration']),doc));
 await assert.rejects(()=>s.parseFile(new Blob([file,'trailing']),doc),/Unexpected/);
 assert.throws(()=>s.wavInfo(new ArrayBuffer(80)),/Only valid/);
 assert.equal(s.list().length,0);assert.equal(s.status().available,false);
 assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(fs.readFileSync('reader-saved.js','utf8')));
 console.log('Saved narration schema PASS: SHA-256 text/translation binding, strict WAV/size/version/hash checks, transfer format, corruption rejection and no network calls.');
})().catch(e=>{console.error(e);process.exitCode=1;});
