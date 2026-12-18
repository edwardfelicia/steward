'use strict';
const assert=require('node:assert/strict'),p=require('../reader-pocket.js');
function wav(frames,amplitude=3000){const b=new ArrayBuffer(44+frames*2),v=new DataView(b),put=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));put(0,'RIFF');v.setUint32(4,b.byteLength-8,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,frames*2,true);for(let j=0;j<frames;j++)v.setInt16(44+j*2,amplitude,true);return new Blob([b],{type:'audio/wav'});}
(async()=>{
 const chunks=[{blob:wav(24000),duration:1,paragraphEnd:true},{blob:wav(12000),duration:.5,paragraphEnd:true}];
 const r=await p.build(chunks,200);assert.equal(r.duration,1.7);assert.equal(r.blob.size,44+81600);assert.equal(r.map[1].start,1.2);
 const v=new DataView(await r.blob.arrayBuffer());assert.equal(v.getInt16(44,true),3000);assert.equal(v.getInt16(44+48000,true),0);assert.equal(v.getInt16(44+57600,true),3000);assert.equal(v.getUint32(40,true),81600);
 assert.deepEqual(p.locate(r.map,1.1),{index:0,offset:1});assert.ok(Math.abs(p.locate(r.map,1.4).offset-.2)<1e-8);
 await assert.rejects(()=>p.build(chunks,200,()=>false),/cancelled/);
 await assert.rejects(()=>p.build([{...chunks[0],duration:2}],0),/duration/);
 console.log('Pocket track PASS: native PCM header, ordered exact samples, paragraph silence, timeline, bounds and cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
