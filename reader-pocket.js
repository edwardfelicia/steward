/* Create one bounded native media track from already verified/prepared chunks.
 * No synthesis, network requests or persistent extra copy. PCM slices are
 * reused; compressed segments decode one at a time at 24 kHz. */
(function(root){
'use strict';
const RATE=24000,MAX=96*1024*1024;
function header(bytes){
 const b=new ArrayBuffer(44),v=new DataView(b),put=(i,t)=>[...t].forEach((x,j)=>v.setUint8(i+j,x.charCodeAt(0)));
 put(0,'RIFF');v.setUint32(4,36+bytes,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,bytes,true);return b;
}
async function build(chunks,pauseMs,guard=()=>true){
 if(!Array.isArray(chunks)||!chunks.length||chunks.length>500)throw Error('No complete prepared audio.');
 const parts=[],map=[];let bytes=0,decoder=null;
 const check=()=>{if(!guard())throw Error('Pocket preparation cancelled.');};
 const add=data=>{const n=data.size??data.byteLength;if(!Number.isSafeInteger(n)||bytes+n>MAX-44)throw Error('This reading is too large for a single pocket track. Choose a shorter prepared portion.');parts.push(data);bytes+=n;};
 for(let i=0;i<chunks.length;i++){
  check();const c=chunks[i],blob=c.blob;
  if(!(blob instanceof Blob)||!Number.isFinite(c.duration)||c.duration<=0||c.duration>300||blob.size<46)throw Error('Incomplete prepared audio.');
  const prefix=await blob.slice(0,44).arrayBuffer(),v=new DataView(prefix),tag=(p,n)=>String.fromCharCode(...new Uint8Array(prefix,p,n));
  check();let pcm;
  if(tag(0,4)==='RIFF'&&tag(8,4)==='WAVE'&&tag(12,4)==='fmt '&&tag(36,4)==='data'&&v.getUint32(4,true)===blob.size-8&&v.getUint32(16,true)===16&&v.getUint16(20,true)===1&&v.getUint16(22,true)===1&&v.getUint32(24,true)===RATE&&v.getUint32(28,true)===RATE*2&&v.getUint16(32,true)===2&&v.getUint16(34,true)===16&&v.getUint32(40,true)===blob.size-44&&(blob.size-44)%2===0)pcm=blob.slice(44);
  else{
   if(!root.OfflineAudioContext)throw Error('This browser cannot assemble compact pocket audio.');
   // Check duration/budget before decoding to bound transient allocation.
   if(bytes+Math.ceil(c.duration*RATE*2)>MAX-44)throw Error('Pocket track exceeds the memory limit.');
   decoder ||= new root.OfflineAudioContext(1,1,RATE);
   const decoded=await decoder.decodeAudioData(await blob.arrayBuffer());check();
   if(decoded.numberOfChannels!==1||decoded.sampleRate!==RATE||decoded.length*2>MAX-44-bytes)throw Error('Unsupported pocket audio format.');
   const samples=decoded.getChannelData(0),buf=new ArrayBuffer(samples.length*2),view=new DataView(buf);
   for(let j=0;j<samples.length;j++){const x=Math.max(-1,Math.min(1,samples[j]));view.setInt16(j*2,Math.round(x<0?x*32768:x*32767),true);}
   pcm=buf;
  }
  const length=pcm.size??pcm.byteLength,duration=length/(RATE*2);
  if(Math.abs(duration-c.duration)>.05)throw Error('Prepared audio duration does not match.');
  const start=bytes/(RATE*2);add(pcm);
  const gap=i<chunks.length-1&&c.paragraphEnd?Math.round(Math.max(0,Math.min(1200,Number(pauseMs)||0))*RATE/1000):0;
  if(gap)add(new Uint8Array(gap*2));
  map.push({start,duration,end:bytes/(RATE*2)});
 }
 check();return {blob:new Blob([header(bytes),...parts],{type:'audio/wav'}),map,duration:bytes/(RATE*2)};
}
function locate(map,time){
 const n=Math.max(0,Number(time)||0);let i=map.findIndex(x=>n<x.end);if(i<0)i=map.length-1;
 const p=map[i];return {index:i,offset:Math.max(0,Math.min(p.duration,n-p.start))};
}
const api=Object.freeze({build,locate});root.StewardPocket=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
