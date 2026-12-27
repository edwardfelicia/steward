'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function harness({deferred=false,pocket=false,savedLookup=false}={}){
 const urls=new Map(),players=[],calls=[],waiting=[];let id=0,revoked=0;
 class Audio{
  constructor(){this.src='';this.currentTime=0;this.volume=1;this.playbackRate=1;this.paused=true;players.push(this);}
  play(){this.paused=false;queueMicrotask(()=>{if(!this.paused)this.onplaying?.();});return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(){this.src='';this.currentTime=0;}
  load(){}
  end(){this.currentTime=12;this.paused=true;this.onended?.();}
 }
 const engine={cancelGeneration(){},wav:(samples,rate)=>({size:samples.length*2,duration:samples.length/rate}),
  render(text,voice,backend){
   calls.push({text,voice,backend});
   const data={samples:new Float32Array(12*24000),sampleRate:24000,generationMs:500,backend:'wasm'};
   return deferred?new Promise(resolve=>waiting.push(()=>resolve(data))):Promise.resolve(data);
  }};
 const window={StewardNeuralSpeech:engine};
 if(savedLookup)window.StewardSavedAudio={status:()=>({available:true}),load:async()=>null};
 let builds=0;
 if(pocket)window.StewardPocket={locate:require('../reader-pocket.js').locate,async build(chunks,pauseMs,guard){
  assert.ok(guard());builds++;let duration=0;
  const map=chunks.map((c,i)=>{const start=duration;duration+=c.duration+(i<chunks.length-1&&c.paragraphEnd?pauseMs/1000:0);return {start,duration:c.duration,end:duration};});
  return {map,duration,blob:{size:1,duration}};
 }};
 vm.runInNewContext(fs.readFileSync('reader-buffered.js','utf8'),{window,Audio,Float32Array,Date,Math,Number,Error,
  URL:{createObjectURL:b=>{const u='blob:'+ ++id;urls.set(u,b);return u;},revokeObjectURL:u=>{if(urls.delete(u))revoked++;}},
  setTimeout,clearTimeout,setInterval:()=>1,clearInterval:()=>{},console});
 const a=window.StewardBufferedAudio;
 return {a,calls,waiting,players,urls,get revoked(){return revoked;},get builds(){return builds;}};
}
function doc(id='original',n=9){
 const words=[],blocks=[];
 for(let i=0;i<n;i++){
  const text='This is an original test paragraph number '+i+'. It checks continuous playback without sending any text outside this device.';
  const first=words.length;for(const m of text.matchAll(/\S+/g))words.push({segment:i,start:m.index,end:m.index+m[0].length});
  blocks.push({text,first,last:words.length,label:'Paragraph '+(i+1)});
 }
 return {id,key:id,owner:'book',blocks,words};
}
const prefs={rate:1,volume:1,pauseMs:0,backend:'cpu'};
(async()=>{
 const h=harness();h.a.start(doc(),'am_michael',prefs);await flush();
 assert.equal(h.a.snapshot().state,'playing');assert.ok(h.calls.length>=3,'upcoming paragraphs must be generated BEFORE current playback ends');
 assert.ok(h.a.snapshot().buffered>=30);assert.equal(h.a.snapshot().underruns,0);
 const active=h.players.find(p=>!p.paused);active.currentTime=4.25;
 h.a.pause();const count=h.calls.length;assert.equal(h.a.snapshot().state,'paused');
 assert.equal(h.a.snapshot().elapsed,4.25);
 h.a.resume();await flush();assert.equal(h.a.snapshot().elapsed,4.25,'resume exact audio offset');
 assert.equal(h.calls.length,count,'pause/resume does not synthesize the same audio');
 h.a.setSettings({volume:.4,rate:1.25});await flush();
 assert.ok(h.players.some(p=>!p.paused&&p.volume===.4&&p.playbackRate===1.25&&p.preservesPitch));
 assert.equal(new Set(h.calls.map(c=>c.text)).size,h.calls.length,'speed and volume reuse generated speech');
 h.a.skip(10);await flush();assert.equal(h.a.snapshot().elapsed,14.25,'10 audio seconds crosses a prepared boundary accurately');
 h.a.skip(-5);await flush();assert.equal(h.a.snapshot().elapsed,9.25);
 h.players.find(p=>!p.paused).end();await flush();assert.equal(h.a.snapshot().state,'playing');assert.equal(h.a.snapshot().underruns,0);
 h.a.clear();assert.equal(h.a.snapshot().active,false);assert.equal(h.urls.size,0,'all temporary audio URLs revoked');
 const p=harness();p.a.start(doc('prepare',5),'am_michael',prefs,{prepareOnly:true});await flush();
 assert.equal(p.a.snapshot().state,'ready');assert.equal(p.a.snapshot().progress,100);
 assert.equal(p.players.length,0,'prepare must not auto-play or unlock media');
 const preparedCount=p.calls.length;p.a.resume();await flush();
 assert.equal(p.a.snapshot().state,'playing');assert.equal(p.calls.length,preparedCount);
 p.a.setSettings({rate:2,volume:.2});p.a.skip(15);await flush();
 assert.equal(p.calls.length,preparedCount,'all-prepared speed/volume/skips never regenerate');
 assert.equal(p.a.snapshot().elapsed,15);assert.equal(p.a.snapshot().exactTime,true);
 p.a.seekPercent(50);await flush();assert.equal(p.a.snapshot().elapsed,30);
 p.a.stop();assert.equal(p.a.snapshot().state,'idle');p.a.clear();assert.equal(p.urls.size,0);
 // A saved-audio miss is an internal transition, not a user interruption.
 const lookup=harness({deferred:true,savedLookup:true}),states=[];
 lookup.a.subscribe(s=>states.push(s.state));
 lookup.a.start(doc('save-after-lookup',3),'am_michael',prefs,{prepareOnly:true});await flush();
 assert.equal(lookup.a.snapshot().state,'preparing');
 assert.equal(lookup.waiting.length,1,'a saved-audio miss starts local preparation');
 assert.ok(!states.includes('paused'),'internal lookup-to-preparation transition must not signal cancellation');
 lookup.a.pause();assert.equal(lookup.a.snapshot().state,'paused','explicit pause remains observable');
 lookup.waiting[0]();await flush();assert.equal(lookup.a.snapshot().state,'paused');
 assert.equal(lookup.calls.length,1,'pause does not queue more synthesis');lookup.a.clear();
 // Pocket seeking uses the native timeline, including paragraph pauses, and never restarts the track.
 const native=harness({pocket:true});native.a.start(doc('pocket',3),'am_michael',{...prefs,pauseMs:500,pocket:true},{prepareOnly:true});await flush();
 native.a.resume();await flush();
 assert.equal(native.a.snapshot().state,'playing');assert.equal(native.a.snapshot().pocket,true);
 const player=native.players.find(x=>!x.paused),track=player.src,generated=native.calls.length;
 player.currentTime=7;native.a.skip(10);
 assert.equal(native.a.snapshot().mediaElapsed,17);assert.equal(native.a.snapshot().pocket,true);assert.equal(player.src,track);assert.equal(player.paused,false);
 native.a.pause();native.a.seekMediaTime(12.25);assert.equal(native.a.snapshot().state,'paused');assert.equal(native.a.snapshot().mediaElapsed,12.25);
 native.a.resume();await flush();assert.equal(native.a.snapshot().mediaElapsed,12.25,'resume retains exact position in the paragraph gap');
 native.a.seekPercent(50);assert.equal(native.a.snapshot().percent,50);assert.equal(native.a.snapshot().mediaElapsed,native.a.snapshot().mediaDuration/2);
 player.pause();player.onpause?.();assert.equal(native.a.snapshot().state,'paused','native interruption does not leave playback marked playing');
 native.a.skip(-1000);assert.equal(native.a.snapshot().mediaElapsed,0);
 native.a.skip(1000);assert.ok(native.a.snapshot().mediaElapsed<native.a.snapshot().mediaDuration);
 assert.equal(native.builds,1);assert.equal(native.calls.length,generated);assert.equal(player.src,track);native.a.clear();assert.equal(native.urls.size,0);
 const streamed=harness();streamed.a.start(doc('interruption'),'am_michael',prefs);await flush();
 const streamPlayer=streamed.players.find(x=>!x.paused);streamPlayer.currentTime=3.5;streamPlayer.pause();streamPlayer.onpause?.();
 assert.equal(streamed.a.snapshot().state,'paused');assert.equal(streamed.a.snapshot().elapsed,3.5);
 streamed.a.resume();await flush();assert.equal(streamed.a.snapshot().elapsed,3.5);streamed.a.clear();
 const ending=harness();ending.a.start(doc('end-seek',3),'am_michael',prefs,{prepareOnly:true});await flush();
 ending.a.resume();await flush();
 for(let i=0;i<3;i++){ending.players.find(p=>!p.paused).end();await flush();}
 assert.equal(ending.a.snapshot().state,'ended');ending.a.skip(-5);
 assert.equal(ending.a.snapshot().elapsed,31,'back from end uses the final audio boundary, not its start');ending.a.clear();
 const limited=harness();limited.a.start(doc('too-long',200),'am_michael',prefs,{prepareOnly:true});
 assert.equal(limited.a.snapshot().state,'error');assert.equal(limited.calls.length,0,'prepare size limit applies before generating');limited.a.clear();
 const q=harness({deferred:true});q.a.start(doc('old'),'am_michael',prefs);await flush();
 assert.equal(q.waiting.length,1);q.a.clear();q.a.start(doc('new'),'am_michael',prefs);await flush();
 q.waiting[0]();await flush();assert.equal(q.a.snapshot().generated,0,'old cancelled generation must never enter a new queue');
 q.waiting[1]();await flush();assert.equal(q.a.snapshot().generated,1);
 q.a.pause();q.waiting[2]?.();await flush();assert.equal(q.a.snapshot().state,'paused');
 assert.equal(q.calls.length,3,'paused preparation finishes at most one in-flight request');q.a.clear();
 const text=fs.readFileSync('reader-buffered.js','utf8');
 assert.ok(!/fetch\(|localStorage|indexedDB|sendBeacon|StewardBridge/.test(text),'audio stays temporary and never writes user progress');
 console.log('Buffered audio PASS: real-time look-ahead, retained exact pause, time skips, no regeneration for speed/volume, no prepare autoplay, cancellation epochs, memory cleanup and privacy.');
})().catch(e=>{console.error(e);process.exitCode=1;});
