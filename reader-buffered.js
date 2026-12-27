/* Bounded, in-memory natural narration. Audio is prepared ahead, never uploaded.
   Native <audio> retains position and preserves pitch when speed changes. */
(function(){
'use strict';
const engine=window.StewardNeuralSpeech;
if(!engine?.render)return;
const MAX_BYTES=64*1024*1024,MAX_PREPARE_WORDS=3600;
const listeners=new Set();
let session=null,epoch=0,busy=false,task=0,ticker=null,gapTimer=null,playToken=0;
let state='idle',message='',wanted=false,preparing=false,index=0,offset=0,active=null,spare=null;
let settings={rate:1,volume:1,pauseMs:200,backend:'cpu'},ratio=0,measured=0,generated=0,underruns=0,backend='wasm';
let starting=false,startedOnce=false,bytes=0,feedback='',feedbackUntil=0,restoring=false,saved=false;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Coherent sentences, rather than the system engine's 220-character limit.
// No paragraph or source word is omitted or advanced automatically.
function chunksFor(doc){
 const chunks=[];
 for(let segment=0;segment<doc.blocks.length;segment++){
  const block=doc.blocks[segment];let start=block.first;
  while(start<block.last){
   const first=doc.words[start];let end=start+1,boundary=0;
   while(end<block.last&&doc.words[end].end-first.start<=680){
    if(/[.!?]["')\]]*$/.test(block.text.slice(doc.words[end-1].start,doc.words[end-1].end)))boundary=end;
    ++end;
   }
   if(end<block.last&&boundary>start&&doc.words[boundary-1].end-first.start>=160)end=boundary;
   // The existing source limits still apply; split a pathological single token.
   const text=block.text.slice(first.start,doc.words[end-1].end);
   if(text.length>1000)throw Error('A word in this selection is too long for speech. Choose a shorter normal passage.');
   chunks.push({text,start,end,segment,paragraphEnd:end===block.last,duration:0,url:null,bytes:0});start=end;
  }
 }
 return chunks;
}
function syncPocket(){if(session?.pocketActive&&session.pocket&&active&&Number.isFinite(active.currentTime)&&index<session.chunks.length){const p=window.StewardPocket.locate(session.pocket.map,active.currentTime);index=p.index;offset=p.offset;}}
function currentOffset(){if(session?.pocketActive){syncPocket();return offset;}return active&&Number.isFinite(active.currentTime)?active.currentTime:offset;}
function estimated(c){return c.duration||(c.end-c.start)/3;}
function timeline(){
 if(!session)return {elapsed:0,total:0,exact:false};syncPocket();
 const total=session.chunks.reduce((n,c)=>n+estimated(c),0);
 const elapsed=session.chunks.slice(0,index).reduce((n,c)=>n+estimated(c),0)+currentOffset();
 return {elapsed:Math.min(total,elapsed),total,exact:session.chunks.every(c=>c.duration>0)};
}
function wordPosition(){
 if(!session)return 0;if(state==='ended')return session.doc.words.length;syncPocket();
 const c=session.chunks[index];if(!c)return session.doc.words.length;
 return clamp(c.start+Math.floor(currentOffset()/estimated(c)*(c.end-c.start)),c.start,c.end-1);
}
function ahead(){
 if(!session)return 0;syncPocket();let n=0;
 for(let i=index;i<session.chunks.length;i++){const c=session.chunks[i];if(!c.url)break;n+=Math.max(0,c.duration-(i===index?currentOffset():0));}
 return n/settings.rate;
}
function snapshot(){
 const t=timeline(),count=session?.chunks.filter(c=>c.url).length||0;
 const pocketTime=session?.pocketActive&&session.pocket?session.pocket.duration:0,pocketElapsed=pocketTime?clamp(active?.currentTime||0,0,pocketTime):0;
 return {state,message:Date.now()<feedbackUntil?feedback:message,word:wordPosition(),
  buffered:ahead(),progress:session?Math.round(count/session.chunks.length*100):0,
  prepared:!!session&&count===session.chunks.length,preparing,generated,underruns,bytes,backend,saved,restoring,
  generationRatio:ratio,slow:measured>=2&&ratio*settings.rate>1.05,
  elapsed:t.elapsed,totalSeconds:t.total,exactTime:t.exact,remaining:(pocketTime?pocketTime-pocketElapsed:t.total-t.elapsed)/settings.rate,
  percent:pocketTime?pocketElapsed/pocketTime*100:t.total?t.elapsed/t.total*100:0,voice:session?.voice||'',active:!!session,pocket:!!session?.pocketActive&&settings.pocket!==false,pocketAvailable:!!session?.fullyPrepared&&settings.pocket!==false&&!session?.pocketFailed,mediaDuration:pocketTime,mediaElapsed:pocketElapsed};
}
function emit(){const s=snapshot();for(const fn of listeners){try{fn(s);}catch{}}}
function setState(next,text){state=next;message=text;emit();}
function alert(text){feedback=text;feedbackUntil=Date.now()+5000;emit();}
function releaseAudio(a){if(!a)return;try{a.onended=a.onplaying=a.onerror=a.onpause=a.ontimeupdate=null;a.pause();a.removeAttribute('src');a.load();}catch{}}
function audioPair(){
 // Reuse two media elements. The spare is decoded before the active element ends.
 if(!session.players)session.players=[new Audio(),new Audio()];
 return session.players;
}
function activate(){
 if(!session)return;
 for(const a of audioPair()){
  a.preload='auto';a.preservesPitch=true;
  if(a.src)continue;
  // Unlock playback on platforms requiring the element to play inside a tap.
  const url=URL.createObjectURL(engine.wav(new Float32Array(240),24000));a.src=url;
  const clean=()=>{if(a.src===url){a.pause();a.removeAttribute('src');}URL.revokeObjectURL(url);};
  try{Promise.resolve(a.play()).then(clean,clean);}catch{clean();}
 }
}
function invalidate(){++epoch;++playToken;starting=false;clearTimeout(gapTimer);gapTimer=null;engine.cancelGeneration();busy=false;task++;}
function clear(){
 invalidate();clearInterval(ticker);ticker=null;
 if(session){for(const a of session.players||[])releaseAudio(a);for(const c of session.chunks)if(c.url)URL.revokeObjectURL(c.url);if(session.pocket?.url)URL.revokeObjectURL(session.pocket.url);}
 session=null;active=spare=null;bytes=0;index=offset=0;restoring=saved=false;wanted=preparing=false;state='idle';message='';feedback='';emit();
}
function prune(){
 if(!session||preparing||session.fullyPrepared)return;
 // Keep at most about 90 seconds behind for replay, plus the bounded look-ahead.
 let behind=0;
 for(let i=index-1;i>=0;i--){const c=session.chunks[i];behind+=estimated(c);
  if(behind>90&&c.url){URL.revokeObjectURL(c.url);bytes-=c.bytes;c.url=null;c.blob=null;c.bytes=0;}
 }
}
function preloadNext(){
 if(!session||!active||session.pocketActive)return;
 const c=session.chunks[index+1];if(!c?.url)return;
 const a=audioPair().find(x=>x!==active);spare=a;
 if(a.src!==c.url){releaseAudio(a);a.src=c.url;a.preload='auto';a.load();}
 a.volume=settings.volume;a.playbackRate=settings.rate;a.preservesPitch=true;
}
function fail(text){
 wanted=preparing=false;offset=currentOffset();active?.pause();invalidate();setState('error',text);
}
async function startPocket(){
 const local=session,token=++playToken,run=epoch;
 starting=true;const valid=()=>local===session&&run===epoch&&token===playToken&&wanted;
 try{
  if(!local.pocket){
   setState('buffering','Assembling one continuous track for pocket listening…');
   const result=await window.StewardPocket.build(local.chunks,settings.pauseMs,valid);
   if(!valid())return;
   local.pocket={...result,url:URL.createObjectURL(result.blob)};
  }
  if(!valid())return;
  const track=local.pocket,a=active||audioPair()[0],i=Math.min(index,local.chunks.length-1),time=track.map[i].start+clamp(offset,0,track.map[i].duration);
  const retain=local.pocketActive&&a===active&&a.src===track.url&&Number.isFinite(a.currentTime);
   if(a.src!==track.url){releaseAudio(a);a.src=track.url;}
  active=a;spare=null;local.pocketActive=true;
  a.volume=settings.volume;a.playbackRate=settings.rate;a.preservesPitch=true;
  if(!retain)try{a.currentTime=Math.min(track.duration-.01,time);}catch{}
  a.onplaying=()=>{if(valid()){starting=false;startedOnce=true;setState('playing','Pocket listening ready. Screen-lock playback depends on your browser.');}};
  a.ontimeupdate=()=>{if(valid()){syncPocket();emit();}};
  a.onpause=()=>{if(valid()&&a.paused&&!a.ended&&!starting){syncPocket();wanted=false;setState('paused','Paused by the device. Resume when ready.');}};
  a.onended=()=>{if(valid()){wanted=false;starting=false;index=local.chunks.length;offset=0;setState('ended','End of this passage. Your reading checkmarks are unchanged.');}};
  a.onerror=()=>{if(valid()){local.pocketFailed=true;local.pocketActive=false;releaseAudio(a);active=null;starting=false;setState('buffering','Pocket track unavailable; using normal playback.');startAudio();}};
  await a.play();
 }catch(error){
  if(valid()){
   local.pocketFailed=true;local.pocketActive=false;if(active){releaseAudio(active);active=null;}starting=false;
   setState('buffering','Pocket track unavailable; using normal playback.');startAudio();
  }
 }
}
function startAudio(){
 if(!session||!wanted||starting||gapTimer)return;
 if(settings.pocket!==false&&session.fullyPrepared&&!session.doc.preview&&!session.pocketFailed&&window.StewardPocket){void startPocket();return;}
 if(session.pocketActive){syncPocket();releaseAudio(active);active=null;session.pocketActive=false;}
 const c=session.chunks[index];if(!c?.url)return;
 const a=active||spare||audioPair()[0],token=++playToken;
 active=a;spare=null;starting=true;
 if(a.src!==c.url){releaseAudio(a);a.src=c.url;}
 a.volume=settings.volume;a.playbackRate=settings.rate;a.preservesPitch=true;
 try{a.currentTime=clamp(offset,0,Math.max(0,c.duration-.01));}catch{}
 a.onplaying=()=>{
  if(token!==playToken||!wanted)return;
  starting=false;startedOnce=true;setState('playing',session.doc.preview?'Previewing your voice settings.':'Reading aloud.');preloadNext();pump();
 };
 a.onpause=()=>{if(token===playToken&&wanted&&a.paused&&!a.ended&&!starting){offset=currentOffset();wanted=false;setState('paused','Paused by the device. Resume when ready.');}};
  a.onerror=()=>{if(token===playToken)fail('Prepared audio could not play. Tap Listen again or choose an installed device voice.');};
 a.onended=()=>{
  if(token!==playToken||!wanted)return;
  const paragraphEnd=c.paragraphEnd;
  active=null;offset=0;index++;starting=false;
  if(index>=session.chunks.length){wanted=false;setState('ended',session.doc.preview?'Voice preview finished.':'End of this passage. Your reading checkmarks are unchanged.');return;}
  prune();
  const next=()=>{gapTimer=null;if(wanted){if(session.chunks[index].url)startAudio();else{underruns++;setState('buffering','Buffering the next audio. Prepare this reading first for fewer interruptions.');}pump();}};
  // Preserve only the user's deliberate paragraph pause, never wait for generation.
  if(paragraphEnd&&settings.pauseMs>0)gapTimer=setTimeout(next,settings.pauseMs);else next();
 };
 try{Promise.resolve(a.play()).catch(()=>{if(token===playToken)fail('Your browser paused audio. Tap Listen or Resume in the active reader.');});}
 catch{fail('Audio could not start. Tap Listen again in the active reader.');}
}
function maybeStart(){
 if(!session||!wanted||state==='playing'||starting||gapTimer||!session.chunks[index]?.url)return;
 const allRemaining=session.chunks.slice(index).every(c=>c.url);
 // Small first buffer, then 30 seconds ahead (45 on a struggling device).
 if(startedOnce||session.doc.preview||ahead()>=12||allRemaining)startAudio();
}
async function pump(){
 if(busy||restoring||!session||(!wanted&&!preparing))return;
 const token=epoch,job=++task;busy=true;
 try{
  while(session&&token===epoch&&(wanted||preparing)){
   const target=clamp(ratio*settings.rate>1?45:30,15,45);
   if(!preparing&&ahead()>=target)break;
   const next=preparing?session.chunks.findIndex(c=>!c.url):session.chunks.findIndex((c,i)=>i>=index&&!c.url);
   if(next<0)break;
   const c=session.chunks[next],voice=session.voice;
   const data=await (session.doc.preview&&engine.renderPreview?engine.renderPreview(c.text,voice,settings.backend):engine.render(c.text,voice,settings.backend));
   if(token!==epoch||!session)return;
   const duration=data.samples.length/data.sampleRate;
   if(!Number.isFinite(duration)||duration<=0)throw Error('No audio was generated. Try a device voice.');
   const blob=engine.wav(data.samples,data.sampleRate);
   prune();
   if(bytes+blob.size>MAX_BYTES)throw Error('This reading is too large to prepare in memory. Choose a shorter passage, or use Listen now.');
   c.duration=duration;c.bytes=blob.size;c.blob=blob;c.url=URL.createObjectURL(blob);bytes+=blob.size;
   backend=data.backend||'wasm';generated++;measured++;
   const r=(data.generationMs||0)/1000/duration;ratio=measured===1?r:ratio*.7+r*.3;
   preloadNext();emit();maybeStart();
  }
  if(token!==epoch||!session)return;
  if(preparing&&session.chunks.every(c=>c.url)){
   preparing=false;session.fullyPrepared=true;setState('ready','Reading prepared. Tap Listen when ready.');
  }else maybeStart();
 }catch(error){if(token===epoch)fail(error.message||'Speech preparation failed. Keep the downloaded voice pack and try a device voice.');}
 finally{if(job===task){busy=false;emit();}}
}
function start(doc,voice,prefs,{word=0,prepareOnly=false,savedSeconds=null,requireSaved=false}={}){
 const same=session&&session.doc.key===doc.key&&session.voice===voice&&settings.backend===prefs.backend;
 if(!same){
  clear();settings={...settings,...prefs};
  let chunks;try{chunks=chunksFor(doc);}catch(e){setState('error',e.message);return;}
  session={doc,voice,chunks,fullyPrepared:false,players:null};
  if(!chunks.length){fail('No readable text is available.');return;}
  index=Math.max(0,chunks.findIndex(c=>word<c.end));offset=clamp((word-chunks[index].start)/3,0,estimated(chunks[index]));
  generated=measured=underruns=0;ratio=0;startedOnce=false;
  ticker=setInterval(()=>{if(session){emit();if(wanted||preparing)pump();}},200);
 }else{settings={...settings,...prefs};session.doc=doc;}
 if(!same&&window.StewardSavedAudio?.status().available&&!doc.preview&&doc.words.length<=MAX_PREPARE_WORDS){
  const token=epoch;restoring=true;wanted=!prepareOnly;preparing=prepareOnly;
  if(wanted)activate();setState(prepareOnly?'preparing':'buffering','Checking saved narration on this device...');
  (async()=>{
   let record=await window.StewardSavedAudio.load(doc,voice);
   if(!record&&!requireSaved&&window.StewardDriveArchive?.status().connected&&token===epoch&&session&&(wanted||preparing)){
    setState(prepareOnly?'preparing':'buffering','Checking your private Drive for matching narration...');
    const meta=await window.StewardDriveArchive.restore(doc,voice,()=>token===epoch&&!!session&&session.doc.key===doc.key);
    if(meta&&token===epoch)record=await window.StewardSavedAudio.load(doc,voice);
   }
   return record;
  })().then(record=>{
   if(token!==epoch||!session)return;
   restoring=false;
   if(record){
    record.chunks.forEach((c,i)=>{const target=session.chunks[i];Object.assign(target,c);target.blob=record.blobs[i];target.url=URL.createObjectURL(target.blob);});
    bytes=record.bytes;saved=true;session.fullyPrepared=true;
    offset=clamp((word-session.chunks[index].start)/(session.chunks[index].end-session.chunks[index].start),0,1)*session.chunks[index].duration;
    if(Number.isFinite(savedSeconds)&&savedSeconds>=0){let t=savedSeconds,i=0;while(i<session.chunks.length-1&&t>=session.chunks[i].duration){t-=session.chunks[i].duration;i++;}index=i;offset=clamp(t,0,Math.max(0,session.chunks[i].duration-.01));}
    if(preparing){preparing=false;setState('ready','Saved audio ready. Tap Listen when ready.');}
    else if(wanted){maybeStart();}else emit();
   }else if(requireSaved){fail('The matching saved narration is unavailable.');}else if(preparing||wanted){start(doc,voice,prefs,{word,prepareOnly:preparing});}
  }).catch(error=>{if(token===epoch){restoring=false;fail(error.message||'Saved narration could not load. Remove its entry and try again.');}});
  return;
 }
 if(requireSaved&&!same){fail('The matching saved narration is unavailable.');return;}
 if(prepareOnly){
  // Quiesce playback without publishing a user-visible pause. In particular,
  // an asynchronous saved-audio lookup may transition straight to preparation.
  suspendPlayback();
  if(doc.words.length>MAX_PREPARE_WORDS){setState('error','Prepare-first supports up to about 20 minutes (3,600 words). Select a shorter passage or use Listen now.');return;}
  preparing=true;wanted=false;session.fullyPrepared=false;setState('preparing','Preparing this reading. Playback will not start automatically.');pump();return;
 }
 activate();preparing=false;wanted=true;
 if(state==='ended'||index>=session.chunks.length){if(active)releaseAudio(active);index=offset=0;active=null;session.pocketActive=false;}
 if(active&&session.chunks[index]?.url){startAudio();}else{setState('buffering',startedOnce?'Buffering the selected audio.':'Preparing the start of your reading...');maybeStart();pump();}
}
function suspendPlayback(){
 if(!session)return;
 offset=currentOffset();wanted=preparing=false;++playToken;active?.pause();starting=false;clearTimeout(gapTimer);gapTimer=null;
 // The one in-flight render may finish and be reused; no further work is queued.
}
function pause(){
 if(!session)return;
 suspendPlayback();
 setState('paused','Paused. Your prepared audio and exact playback position are kept.');
}
function resume(){if(session){if(restoring){wanted=true;preparing=false;activate();setState('buffering','Opening saved narration...');}else start(session.doc,session.voice,settings);}}
function stop(){pause();setState('idle',saved?'Stopped. Saved narration remains on this device.':'Stopped. Save prepared narration to keep it after leaving this reading.');}
function setSettings(next){
 settings={...settings,...next};
 for(const a of session?.players||[]){a.volume=settings.volume;a.playbackRate=settings.rate;a.preservesPitch=true;}
 emit();pump();
}
// Keep the same native media element and continuous track when seeking in pocket mode.
function seekPocketTime(time){
 const track=session?.pocket;
 if(!session?.pocketActive||!track||!active||active.src!==track.url||!Number.isFinite(time))return false;
 const t=clamp(time,0,Math.max(0,track.duration-.01));
 try{active.currentTime=t;}catch{return false;}
 const p=window.StewardPocket.locate(track.map,t);index=p.index;offset=p.offset;
 if(!wanted)state='paused';feedback='';feedbackUntil=0;emit();return true;
}
function move(i,time,explain=''){
 if(!session)return;
 const target=clamp(i,0,session.chunks.length-1),p=session.pocket?.map[target];
 if(p&&seekPocketTime(p.start+clamp(time,0,p.duration))){if(explain)alert(explain);return;}
 const playing=wanted;
 ++playToken;starting=false;active?.pause();clearTimeout(gapTimer);gapTimer=null;
 index=clamp(i,0,session.chunks.length-1);offset=clamp(time,0,Math.max(0,estimated(session.chunks[index])-.01));if(session.pocketActive)session.pocketActive=false;active=null;spare=null;
 if(explain)alert(explain);
 state=playing?'buffering':'paused';
 if(playing){if(session.chunks[index].url)startAudio();pump();}else emit();
}
function seekWord(word){
 if(!session)return;
 const i=session.chunks.findIndex(c=>word<c.end),n=i<0?session.chunks.length-1:i,c=session.chunks[n];
 move(n,clamp((word-c.start)/(c.end-c.start),0,1)*estimated(c),'Text position is approximate within the spoken paragraph.');
}
function skip(seconds){
 if(!session||!Number.isFinite(seconds))return;
 if(session.pocketActive&&seekPocketTime((active?.currentTime||0)+seconds))return;
 syncPocket();let i=Math.min(index,session.chunks.length-1);
 const atEnd=index>=session.chunks.length;
 let time=(atEnd?estimated(session.chunks[i]):currentOffset())+seconds;
 while(time<0&&i>0){i--;const c=session.chunks[i];if(!c.duration){alert('That earlier audio is not prepared. Use Previous paragraph to move there.');return;}time+=c.duration;}
 while(i<session.chunks.length-1){const c=session.chunks[i];if(!c.duration){alert('That audio is not prepared yet. Use Prepare this reading or Next paragraph.');return;}if(time<c.duration)break;time-=c.duration;i++;}
 if(!session.chunks[i].duration){alert('That audio is not prepared yet. Use Prepare this reading or Next paragraph.');return;}
 move(i,time);
}
function seekPercent(percent){
 if(!session)return;
 if(session.pocketActive&&seekPocketTime(session.pocket.duration*clamp(percent,0,100)/100))return;
 const t=timeline();
 if(!t.exact){seekWord(Math.floor(session.doc.words.length*clamp(percent,0,100)/100));return;}
 let time=t.total*clamp(percent,0,100)/100,i=0;
 while(i<session.chunks.length-1&&time>session.chunks[i].duration){time-=session.chunks[i].duration;i++;}move(i,time);
}
function seekMediaTime(time){if(!session||!Number.isFinite(time))return;if(seekPocketTime(time))return;const t=timeline();if(t.exact&&t.total>0)seekPercent(time/t.total*100);}
function preparedData(){
 if(!session||!session.chunks.every(c=>c.blob)||preparing||restoring)return null;
 return {doc:session.doc,voice:session.voice,chunks:session.chunks.map(({start,end,segment,paragraphEnd,duration,blob})=>({start,end,segment,paragraphEnd,duration,blob}))};
}
window.StewardBufferedAudio=Object.freeze({preparedData,chunksFor,start,pause,resume,stop,clear,setSettings,seekWord,skip,seekPercent,seekMediaTime,snapshot,
 subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}});
})();
