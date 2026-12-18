/* Shared, device-only narration. No network calls, licensed-text storage, or plan writes. */
(function stewardReaderAudio() {
  "use strict";
  // Natural-voice extension v37: recommended Kokoro Heart, otherwise ranked local US voices.
  const PREF_KEY="steward.audio.preferences.v1", PLACE_KEY="steward.audio.places.v1";
  const synth=window.speechSynthesis;
  const supported=Boolean((synth&&window.SpeechSynthesisUtterance)||window.StewardNeuralSpeech?.supported);
  const presets=Object.freeze({
    natural:{rate:1,pitch:1,pauseMs:200},
    calm:{rate:.85,pitch:.95,pauseMs:450},
    clear:{rate:.95,pitch:1,pauseMs:350},
    brisk:{rate:1.25,pitch:1,pauseMs:100}
  });
  const defaults=Object.freeze({voice:"",rate:1,pitch:1,volume:1,pauseMs:200,
    skip:10,style:"natural",highlight:true,sleep:0,remember:true});
  const bounded=(value,min,max,fallback)=>Number.isFinite(Number(value))?
    Math.max(min,Math.min(max,Number(value))):fallback;
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
  function sanitize(value={}) {
    const p=value&&typeof value==="object"?value:{};
    return {voice:typeof p.voice==="string"?p.voice.slice(0,500):"",
      rate:bounded(p.rate,.5,2.5,1),pitch:bounded(p.pitch,.5,1.5,1),volume:bounded(p.volume,0,1,1),
      pauseMs:bounded(p.pauseMs,0,1200,200),skip:[5,10,15].includes(Number(p.skip))?Number(p.skip):10,
      style:Object.hasOwn(presets,p.style)||p.style==="custom"?p.style:"natural",
      highlight:p.highlight!==false,sleep:[0,5,10,15,30,45,60].includes(Number(p.sleep))?Number(p.sleep):0,
      remember:p.remember!==false};
  }
  // A non-secret fingerprint, not encryption. Saved places contain numbers and hashes only.
  function fingerprint(value) {
    let h=2166136261;
    for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}
    return (h>>>0).toString(16);
  }
  const voiceKey=v=>String(v.voiceURI||v.name)+"|"+String(v.lang||"");
  const locale=v=>String(v.lang||"").replace(/_/g,"-").toLowerCase();
  function availableVoices() {
    if(!supported)return [];
    try{return [...Array.from(synth?.getVoices?.()||[]),...(window.StewardNeuralSpeech?.voices()||[])].filter(v=>v.localService===true)
      .filter((v,i,a)=>a.findIndex(x=>voiceKey(x)===voiceKey(v))===i)
      .sort((a,b)=>{
        const rank=v=>{
          const language=locale(v)==="en-us"?0:locale(v).startsWith("en")?1000:2000;
          const quality=v.neural?(v.voiceURI==='kokoro:af_heart'?0:5):/natural|neural/i.test(v.name)?10:/enhanced|premium/i.test(v.name)?20:v.default?30:40;
          return language+quality;
        };
        return rank(a)-rank(b)||String(a.lang).localeCompare(String(b.lang))||String(a.name).localeCompare(String(b.name));
      });}catch{return [];}
  }
  function chooseVoice(list,p) {
    if(p.voice)return list.find(v=>voiceKey(v)===p.voice)||null;
    return list.find(v=>locale(v)==="en-us")||list.find(v=>/^en(?:-|$)/.test(locale(v)))||null;
  }
  function prepare(source) {
    const blocks=[],words=[];
    let size=0;
    for(const block of source.blocks||[]) {
      const text=String(block.text||"").replace(/\s+/g," ").trim();
      if(!text)continue;
      size+=text.length;
      if(size>2000000)throw Error("This section is too long to narrate at once. Select a shorter passage.");
      const segment=blocks.length,first=words.length;
      for(const m of text.matchAll(/\S+/g))words.push({segment,start:m.index,end:m.index+m[0].length});
      blocks.push({text,element:block.element||null,label:String(block.label||"Paragraph "+(segment+1)),first,last:words.length});
    }
    return {...source,blocks,words,key:fingerprint(String(source.id))+"-"+fingerprint(blocks.map(b=>b.text).join("\n"))};
  }
  let prefs=sanitize(read(PREF_KEY,defaults)),doc=null,cursor=0,state="idle",message="",generation=0;
  let utterance=null,tick=null,wait=null,watchdog=null,startedAt=0,utteranceStart=0,utteranceEnd=0;
  let boundaryAt=0,boundaryWord=0,hasBoundary=false,sleepDeadline=0,sleepRemaining=0;
  const listeners=new Set();
  const now=()=>Date.now();
  function position() {
    if(state!=="playing"||!startedAt)return cursor;
    const base=hasBoundary?boundaryWord:utteranceStart;
    const elapsed=Math.max(0,now()-(hasBoundary?boundaryAt:startedAt))/1000;
    return Math.max(cursor,Math.min(utteranceEnd-1,base+Math.floor(elapsed*3*prefs.rate)));
  }
  function snapshot() {
    const word=position(),voice=chooseVoice(availableVoices(),prefs);
    return {supported,state,message,owner:doc?.owner||"",id:doc?.id||"",preview:doc?.preview===true,
      word,total:doc?.words.length||0,segment:doc?.words[word]?.segment??doc?.blocks.length??0,
      label:doc?.blocks[doc?.words[word]?.segment]?.label||"",segments:doc?.blocks.length||0,
      remaining:Math.max(0,((doc?.words.length||0)-word)/(3*prefs.rate)),
      sleepRemaining:sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining,
      voice:voice?{key:voiceKey(voice),name:voice.name,lang:voice.lang}:null,prefs:{...prefs}};
  }
  function emit() {const s=snapshot();for(const fn of listeners){try{fn(s);}catch{/* A view must not break cleanup. */}}}
  function clearHighlight() {for(const b of doc?.blocks||[])b.element?.classList?.remove("reader-speaking");}
  function highlight() {
    clearHighlight();
    if(prefs.highlight&&state==="playing")doc?.blocks[doc.words[position()]?.segment]?.element?.classList?.add("reader-speaking");
  }
  function savePlace() {
    if(!doc||doc.preview||doc.remember===false||!prefs.remember)return;
    const raw=read(PLACE_KEY,{}),places=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{};
    places[doc.key]={word:position(),total:doc.words.length,at:now()};
    const entries=Object.entries(places).filter(([,v])=>v&&Number.isInteger(v.word)&&Number.isInteger(v.total)&&Number.isFinite(v.at))
      .sort((a,b)=>b[1].at-a[1].at).slice(0,40);
    write(PLACE_KEY,Object.fromEntries(entries));
  }
  function cancelCurrent() {
    ++generation;
    clearTimeout(wait);clearTimeout(watchdog);clearInterval(tick);
    wait=null;watchdog=null;tick=null;utterance=null;startedAt=0;hasBoundary=false;
    try{synth?.cancel();}catch{}
    window.StewardNeuralSpeech?.cancel();
  }
  function stop(reason="Stopped. Listening never marks a reading complete.") {
    if(doc)cursor=position();
    savePlace();cancelCurrent();clearHighlight();state="idle";message=reason;
    sleepDeadline=0;sleepRemaining=0;emit();
  }
  function pause(reason="Paused. Press Resume to continue.") {
    if(state!=="playing")return;
    cursor=position();savePlace();
    sleepRemaining=sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining;sleepDeadline=0;
    cancelCurrent();clearHighlight();state="paused";message=reason;emit();
  }
  function fail(reason) {
    cursor=position();savePlace();cancelCurrent();clearHighlight();state="error";message=reason;
    sleepDeadline=0;sleepRemaining=0;emit();
  }
  function finish() {
    cancelCurrent();cursor=doc?.words.length||0;state="ended";clearHighlight();savePlace();
    sleepDeadline=0;sleepRemaining=0;
    message=doc?.preview?"Voice preview finished.":"End of this passage. Your reading checkmarks are unchanged.";emit();
  }
  function speakChunk() {
    if(!doc||state!=="playing")return;
    if(cursor>=doc.words.length){finish();return;}
    const voice=chooseVoice(availableVoices(),prefs);
    if(!voice){fail(prefs.voice?"That on-device voice is unavailable. Choose another voice or refresh the list.":
      "No on-device English voice is available yet. Refresh voices or install an English voice in device settings.");return;}
    const first=doc.words[cursor],block=doc.blocks[first.segment];
    let end=cursor+1;
    // Small utterances avoid long-text engine stalls and preserve whole words and punctuation.
    while(end<block.last&&doc.words[end].end-first.start<=220) {
      const previous=doc.words[end-1];
      if(previous.end-first.start>=90&&/[.!?;:]$/.test(block.text.slice(previous.start,previous.end)))break;
      ++end;
    }
    const text=block.text.slice(first.start,doc.words[end-1].end);
    const token=++generation,start=cursor;
    utteranceStart=start;utteranceEnd=end;startedAt=0;hasBoundary=false;
    // Kokoro descriptors are not native SpeechSynthesisVoice objects. Assigning one
    // to SpeechSynthesisUtterance.voice throws before the worker receives any text.
    // Keep neural requests plain; reserve the browser utterance for system voices.
    let u;
    try {
      u=voice.neural?{text}:new window.SpeechSynthesisUtterance(text);
      u.voice=voice;u.lang=voice.lang;u.rate=prefs.rate;u.pitch=prefs.pitch;u.volume=prefs.volume;
      utterance=u;
    } catch {
      fail("This voice could not be prepared. Choose another voice or reopen Steward; your downloaded pack is unchanged.");
      return;
    }
    u.onstart=()=>{
      if(token!==generation||state!=="playing")return;
      startedAt=now();boundaryWord=start;boundaryAt=startedAt;
      message=doc.preview?"Previewing your voice settings.":"Reading aloud. Skip times and listening position are approximate.";
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>{if(token===generation)fail("The voice stopped responding. Press Play to retry, or choose a different installed voice.");},Math.max(20000,(end-start)/(3*prefs.rate)*3000+10000));
      highlight();emit();
    };
    u.onboundary=event=>{
      if(token!==generation||state!=="playing"||!Number.isFinite(event.charIndex))return;
      const index=first.start+event.charIndex;
      let found=start;
      while(found+1<end&&doc.words[found+1].start<=index)++found;
      cursor=found;boundaryWord=found;boundaryAt=now();hasBoundary=true;highlight();emit();
    };
    u.onend=()=>{
      if(token!==generation||state!=="playing")return;
      clearTimeout(watchdog);startedAt=0;utterance=null;cursor=end;savePlace();
      if(cursor>=doc.words.length){finish();return;}
      const nextSegment=doc.words[cursor].segment!==first.segment;
      const expected=generation;
      wait=setTimeout(()=>{if(expected===generation&&state==="playing")speakChunk();},nextSegment?prefs.pauseMs:0);
      highlight();emit();
    };
    u.onerror=event=>{
      if(token!==generation)return;
      const code=String(event.error||"");
      const reason=code==="not-allowed"?"Your browser blocked speech. Tap Play again in the active reader.":
        code==="interrupted"||code==="canceled"?"Speech was interrupted. Press Play to continue.":
        voice.neural?"Natural speech could not run on this device. Keep the downloaded pack; try Preview again or choose an installed device voice.":
        "This voice could not speak on this device. Try another installed voice; downloaded voices may be needed offline.";
      fail(reason);
    };
    try {
      if(synth?.paused)synth.resume();
      watchdog=setTimeout(()=>{if(token===generation)fail("The voice did not start. Refresh voices or choose a different on-device voice.");},voice.neural?120000:10000);
      if(voice.neural){message="Preparing natural speech on this device...";emit();window.StewardNeuralSpeech.speak(u);}
      else synth.speak(u);
    }catch{fail("Speech could not start. Choose an installed voice and press Play again.");}
  }
  function begin() {
    if(!supported){fail("Read Aloud is not supported by this browser. Reading appearance settings still work.");return;}
    if(!doc?.words.length){fail("No readable text is available in this section.");return;}
    if(cursor>=doc.words.length)cursor=0;
    state="playing";message=doc.preview?"Previewing your voice settings.":"Reading aloud. Skip times and listening position are approximate.";
    if(!doc.preview&&prefs.sleep&&!sleepDeadline){sleepDeadline=now()+(sleepRemaining||prefs.sleep*60000);sleepRemaining=0;}
    tick=setInterval(()=>{
      if(sleepDeadline&&now()>=sleepDeadline){pause("Sleep timer finished. Press Resume when ready.");sleepRemaining=0;return;}
      emit();
    },500);
    speakChunk();emit();
  }
  function play(source) {
    let next;
    try{next=prepare(source);}catch(error){fail(error.message);return;}
    if(!next.words.length){fail("No readable text is available in this section.");return;}
    const same=doc?.key===next.key&&doc?.owner===next.owner;
    if(same&&state==="playing")return;
    if(!same){
      stop("");doc=next;cursor=0;
      if(prefs.remember&&!doc.preview&&doc.remember!==false){
        const saved=read(PLACE_KEY,{})?.[doc.key];
        if(saved?.total===doc.words.length&&Number.isInteger(saved.word)&&saved.word>=0&&saved.word<saved.total)cursor=saved.word;
      }
    }else{cancelCurrent();clearHighlight();doc=next;}
    begin();
  }
  function seekWords(target) {
    if(!doc?.words.length)return;
    const playing=state==="playing";
    cancelCurrent();clearHighlight();cursor=Math.max(0,Math.min(doc.words.length-1,Math.round(target)));
    savePlace();state=playing?"playing":"paused";message="Listening position changed; seconds are estimated from words and speed.";
    if(playing)begin();else emit();
  }
  function skip(seconds) {seekWords(position()+Number(seconds)*3*prefs.rate);}
  function skipSegment(delta) {
    if(!doc?.words.length)return;
    const s=doc.words[Math.min(position(),doc.words.length-1)].segment;
    seekWords(doc.blocks[Math.max(0,Math.min(doc.blocks.length-1,s+delta))].first);
  }
  function setPreferences(change) {
    const before=prefs;
    let next={...prefs,...change};
    if(Object.hasOwn(presets,change.style))next={...next,...presets[change.style]};
    else if(["rate","pitch","pauseMs"].some(k=>Object.hasOwn(change,k)))next.style="custom";
    next=sanitize(next);
    const restart=state==="playing"&&["voice","rate","pitch","volume","pauseMs"].some(k=>before[k]!==next[k]);
    if(restart){cursor=position();savePlace();cancelCurrent();}
    prefs=next;write(PREF_KEY,prefs);
    if(!prefs.remember){try{localStorage.removeItem(PLACE_KEY);}catch{}}
    if(before.sleep!==prefs.sleep){sleepRemaining=0;sleepDeadline=state==="playing"&&!doc?.preview&&prefs.sleep?now()+prefs.sleep*60000:0;}
    if(restart)begin();else{highlight();emit();}
  }
  function refreshVoices(){emit();return availableVoices();}
  function reset({forget=false}={}) {
    stop("");doc=null;cursor=0;state="idle";
    if(forget){window.StewardNeuralSpeech?.dispose();try{localStorage.removeItem(PLACE_KEY);}catch{}}
    emit();
  }
  synth?.addEventListener?.("voiceschanged",refreshVoices);
  window.addEventListener?.("steward:voices",refreshVoices);
  window.addEventListener?.("pagehide",()=>stop("Reading paused when the page closed."));
  document.addEventListener?.("visibilitychange",()=>{if(document.hidden)pause("Paused while Steward is in the background. Press Resume to continue.");});
  window.StewardReaderAudio=Object.freeze({supported,defaults,presets,sanitize,fingerprint,prepare,voiceKey,
    voices:availableVoices,refreshVoices,snapshot,play,pause,stop,reset,skip,skipSegment,
    resume:()=>{if(doc&&state==="paused"){cancelCurrent();begin();}},
    seekPercent:value=>{if(doc)seekWords(bounded(value,0,100,0)/100*doc.words.length);},
    restart:()=>seekWords(0),setPreferences,
    stopOwner:owner=>{if(doc?.owner===owner)reset();},
    preview:owner=>play({id:"voice-preview",owner,preview:true,remember:false,
      blocks:[{text:"Welcome to Steward. Choose a voice and pace that make reading clear and comfortable.",label:"Voice preview"}]}),
    subscribe:fn=>{listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}});
})();
