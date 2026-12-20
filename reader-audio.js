/* Shared, device-only narration. No network calls, licensed-text storage, or plan writes. */
(function stewardReaderAudio() {
  "use strict";
  // Natural-voice extension v37: recommended Kokoro Michael, otherwise ranked local US voices.
  const PREF_KEY="steward.audio.preferences.v1", PLACE_KEY="steward.audio.places.v1";
  const synth=window.speechSynthesis;
  const buffered=window.StewardBufferedAudio;
  let usingBuffered=false,bufferInfo=null,followSuppressed=false,lit=null,followedWord=-1,followedElement=null,lastPlace=0,resumeSeconds=null,mediaState="",mediaIdentity="",mediaLabel="",mediaPositionKey="",lastMedia=0,nextGuard=0,detached=false,rewindPending=false;
  const supported=Boolean((synth&&window.SpeechSynthesisUtterance)||window.StewardNeuralSpeech?.supported||buffered);
  const presets=Object.freeze({
    natural:{rate:1,pitch:1,pauseMs:200},
    calm:{rate:.85,pitch:.95,pauseMs:450},
    clear:{rate:.95,pitch:1,pauseMs:350},
    brisk:{rate:1.25,pitch:1,pauseMs:100}
  });
  const defaults=Object.freeze({voice:"",rate:1,pitch:1,volume:1,pauseMs:200,
    skip:10,style:"natural",highlight:true,sleep:0,remember:true,follow:false,bookFollow:true,backend:"cpu",pocket:true,autoNext:false,smartRewind:false,bibleAutoNext:false,mediaTitles:false});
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
      highlight:p.highlight!==false,sleep:[-1,0,5,10,15,30,45,60].includes(Number(p.sleep))?Number(p.sleep):0,
      remember:p.remember!==false,follow:p.follow===true,bookFollow:p.bookFollow!==false,backend:p.backend==="gpu"?"gpu":"cpu",pocket:p.pocket!==false,autoNext:p.autoNext===true,smartRewind:p.smartRewind===true,bibleAutoNext:p.bibleAutoNext===true,mediaTitles:p.mediaTitles===true};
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
    try{return [...Array.from(synth?.getVoices?.()||[]),...(window.StewardNeuralSpeech?.voices()||[]),...(window.StewardSavedAudio?.voices()||[]),...(window.StewardDriveArchive?.voices()||[])].filter(v=>v.localService===true)
      .filter((v,i,a)=>a.findIndex(x=>voiceKey(x)===voiceKey(v))===i)
      .sort((a,b)=>{
        const rank=v=>{
          const language=locale(v)==="en-us"?0:locale(v).startsWith("en")?1000:2000;
          const quality=v.neural?(v.voiceURI==='kokoro:am_michael'?0:5):/natural|neural/i.test(v.name)?10:/enhanced|premium/i.test(v.name)?20:v.default?30:40;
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
  let bookContext=null,bookVoice=null;
  const effectivePrefs=()=>bookVoice===null?prefs:{...prefs,voice:bookVoice};
  const selectedVoice=()=>{
    // Sample-only natural voices are never offered as ordinary playback voices.
    // They may be previewed explicitly before the full model is installed.
    const list=availableVoices();
    if(doc?.preview&&doc.previewVoice){
      const sample=window.StewardNeuralSpeech?.previewVoices?.().find(v=>voiceKey(v)===doc.previewVoice);
      return chooseVoice(sample?[sample,...list]:list,{...effectivePrefs(),voice:doc.previewVoice});
    }
    return chooseVoice(list,effectivePrefs());
  };
  function setBookContext(id,key=null){bookContext=id||null;bookVoice=bookContext&&typeof key==='string'?key:null;emit();}
  let utterance=null,tick=null,wait=null,watchdog=null,startedAt=0,utteranceStart=0,utteranceEnd=0;
  let boundaryAt=0,boundaryWord=0,hasBoundary=false,sleepDeadline=0,sleepRemaining=0;
  const listeners=new Set();
  const now=()=>Date.now();
  function position() {
    if(usingBuffered&&buffered)return buffered.snapshot().word;
    if(state!=="playing"||!startedAt)return cursor;
    const base=hasBoundary?boundaryWord:utteranceStart;
    const elapsed=Math.max(0,now()-(hasBoundary?boundaryAt:startedAt))/1000;
    return Math.max(cursor,Math.min(utteranceEnd-1,base+Math.floor(elapsed*3*prefs.rate)));
  }
  function snapshot() {
    const word=position(),voice=selectedVoice(),buffer=usingBuffered?buffered.snapshot():null,total=doc?.words.length||0;
    const percent=Math.max(0,Math.min(100,buffer?.exactTime?buffer.percent:total?word/total*100:0));
    return {supported,state,message,owner:doc?.owner||"",id:doc?.id||"",preview:doc?.preview===true,
      word,total,percent,segment:doc?.words[word]?.segment??doc?.blocks.length??0,
      label:doc?.blocks[doc?.words[word]?.segment]?.label||"",segments:doc?.blocks.length||0,
      remaining:usingBuffered?buffered.snapshot().remaining:Math.max(0,((doc?.words.length||0)-word)/(3*prefs.rate)),
      buffer,followSuppressed,detached,
      sleepRemaining:sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining,
      voice:voice?{key:voiceKey(voice),name:voice.name,lang:voice.lang}:null,prefs:{...effectivePrefs()}};
  }
  function emit(forceMedia=false) {const s=snapshot();updateMedia(s,forceMedia);for(const fn of listeners){try{fn(s);}catch{/* A view must not break cleanup. */}}}
  function media(){return typeof navigator!=='undefined'?navigator.mediaSession:null;}
  function updateMedia(s,force=false){
    const m=media();if(!m)return;
    const engaged=!s.preview&&!!s.owner&&['playing','buffering','paused','ready'].includes(s.state);
    const next=engaged?s.state:'none',identity=engaged?doc.key+'|'+doc.owner:'';
    const changed=mediaState!==next||mediaIdentity!==identity,sourceChanged=mediaIdentity!==identity;
    // Only explicit reader-supplied labels may leave the app, and only after
    // device-local opt-in. Never derive metadata from source text or IDs.
    const cleanLabel=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,180):'';
    const title=engaged&&prefs.mediaTitles?cleanLabel(doc.mediaTitle)||'Steward reading':'Steward reading';
    const book=engaged&&prefs.mediaTitles?cleanLabel(doc.mediaSubtitle):'';
    const artist=book&&title!==book?book+' · Steward':'Steward';
    const label=engaged?JSON.stringify([title,artist]):'';
    if(sourceChanged||mediaLabel!==label){
      mediaLabel=label;
      try{if(typeof MediaMetadata==='function')m.metadata=engaged?new MediaMetadata({title,artist,artwork:[{src:new URL('./assets/icon-192.png',window.location.href).href,sizes:'192x192',type:'image/png'}]}):null;}catch{}
    }
    if(changed){
      mediaState=next;mediaIdentity=identity;
      try{m.playbackState=!engaged?'none':s.state==='playing'?'playing':'paused';}catch{}
      if(sourceChanged){
        try{m.setPositionState();}catch{}mediaPositionKey="";lastMedia=0;
      }
      const api=()=>window.StewardReaderAudio;
      // Android 13+ may reserve media-panel slots for previous/next track,
      // while other surfaces show seek actions. A Steward reading is one track:
      // both command pairs seek ten seconds within it, never change sections.
      const handlers={play:()=>api()?.resume(),pause:()=>api()?.pause(),stop:()=>api()?.stop(),
        seekbackward:()=>api()?.skip(-10),seekforward:()=>api()?.skip(10),
        previoustrack:()=>api()?.skip(-10),nexttrack:()=>api()?.skip(10),
        seekto:d=>{if(usingBuffered&&buffered.snapshot().exactTime&&Number.isFinite(d?.seekTime)){buffered.seekMediaTime(d.seekTime);savePlace();emit(true);}}};
      for(const [k,fn] of Object.entries(handlers))try{m.setActionHandler(k,engaged?fn:null);}catch{}
    }
    const b=s.buffer,d=b?.mediaDuration||b?.totalSeconds,t=b?.mediaDuration?b.mediaElapsed:b?.elapsed;
    if(!engaged||!b?.exactTime||!Number.isFinite(d)||d<=0||!Number.isFinite(t)){
      if(mediaPositionKey){try{m.setPositionState();}catch{}mediaPositionKey="";lastMedia=0;}return;
    }
    const positionKey=identity+'|'+d+'|'+prefs.rate;
    if(force||changed||mediaPositionKey!==positionKey||now()-lastMedia>=900){
      try{m.setPositionState({duration:d,position:Math.max(0,Math.min(d,t)),playbackRate:prefs.rate});mediaPositionKey=positionKey;lastMedia=now();}catch{}
    }
  }
  function clearHighlight(){lit?.classList?.remove("reader-speaking");lit=null;}
  const wordMaps=new WeakMap();
  function following(){return doc?.owner==='book'?prefs.bookFollow:prefs.follow;}
  function userScrolled(owner){if(owner&&doc?.owner!==owner)return;followSuppressed=true;emit();}
  // Match normalized spoken words to the existing DOM, without changing book markup.
  // The speech engine supplies a paragraph/word estimate; the Range gives its visual line.
  function wordRect(element,word){
    if(!element||!document.createRange||!document.createTreeWalker)return null;
    try{
      let map=wordMaps.get(element);
      if(!map){
        const nodes=[],walker=document.createTreeWalker(element,4);let length=0,node;
        while((node=walker.nextNode())){nodes.push({node,offset:length});length+=node.data.length;}
        map={nodes,words:Array.from((element.textContent||'').matchAll(/\S+/g),m=>m.index)};wordMaps.set(element,map);
      }
      const block=doc.blocks[doc.words[word]?.segment],at=map.words[word-block.first];
      if(at==null)return null;
      let lo=0,hi=map.nodes.length-1;
      while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(map.nodes[mid].offset<=at)lo=mid;else hi=mid-1;}
      const entry=map.nodes[lo],offset=at-entry.offset,r=document.createRange();
      r.setStart(entry.node,offset);r.setEnd(entry.node,Math.min(entry.node.data.length,offset+1));
      const rect=r.getBoundingClientRect();return rect.height?rect:null;
    }catch{return null;}
  }
  function followCurrent(element,force=false){
    if(!following()||followSuppressed||!element||doc?.preview||document.querySelector?.('.reader-settings-dialog[open]'))return;
    const book=doc?.owner==='book',host=document.getElementById?.(book?'local-reader-body':'bible-text');
    if(!host?.contains(element))return;
    const word=position();
    if(book){
      // Allow the first and last spoken lines to reach the center as well.
      const padding=Math.round(host.clientHeight/2);
      if(host.dataset.listeningFollow!=='true'||host.dataset.followPad!==String(padding)){
        host.dataset.listeningFollow='true';host.dataset.followPad=String(padding);
        host.style.setProperty('--reading-follow-pad',padding+'px');force=true;
      }
      if(!force&&followedWord===word&&followedElement===element)return;
    }
    const box=host.getBoundingClientRect(),row=book?(wordRect(element,word)||element.getBoundingClientRect()):element.getBoundingClientRect();
    const delta=book?row.top+row.height/2-(box.top+box.height/2):row.top-box.top-20;
    if(book?Math.abs(delta)>4:row.top<box.top+10||row.bottom>box.bottom-16){
      host.dataset.narrationScroll='true';host.scrollTop+=delta;
    }
    followedWord=word;followedElement=element;
  }
  function highlight(force=false){
    const visible=state==="playing"||doc?.owner==='book'&&['paused','buffering'].includes(state);
    const element=visible&&!doc?.preview?doc?.blocks[doc.words[position()]?.segment]?.element:null;
    if(prefs.highlight){if(element!==lit){clearHighlight();lit=element;lit?.classList?.add("reader-speaking");}}
    else clearHighlight();
    if(element&&(doc?.owner==='book'||element!==followedElement||force))followCurrent(element,force);
    if(!element){followedWord=-1;followedElement=null;}
  }
  function savePlace() {
    if(!doc||doc.preview||doc.remember===false||!prefs.remember)return;
    const raw=read(PLACE_KEY,{}),places=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{};
    const b=usingBuffered?buffered.snapshot():null;
    places[doc.key]={word:position(),total:doc.words.length,at:now(),...(b?.exactTime?{seconds:b.elapsed,voice:b.voice}:{})};lastPlace=now();
    const entries=Object.entries(places).filter(([,v])=>v&&Number.isInteger(v.word)&&Number.isInteger(v.total)&&Number.isFinite(v.at))
      .sort((a,b)=>b[1].at-a[1].at).slice(0,40);
    write(PLACE_KEY,Object.fromEntries(entries));
  }
  function cancelCurrent() {
    if(usingBuffered){usingBuffered=false;bufferInfo=null;buffered?.clear();}
    ++generation;
    clearTimeout(wait);clearTimeout(watchdog);clearInterval(tick);
    wait=null;watchdog=null;tick=null;utterance=null;startedAt=0;hasBoundary=false;
    try{synth?.cancel();}catch{}
    window.StewardNeuralSpeech?.cancel();
  }
  function stop(reason="Stopped. Listening never marks a reading complete.") {
    ++nextGuard;rewindPending=false;if(detached){detached=false;bookContext=null;bookVoice=null;}if(usingBuffered){cursor=position();savePlace();buffered.stop();clearInterval(tick);tick=null;clearHighlight();state='idle';message=reason;sleepDeadline=sleepRemaining=0;emit();return;}
    if(doc)cursor=position();
    savePlace();cancelCurrent();clearHighlight();state="idle";message=reason;
    sleepDeadline=0;sleepRemaining=0;emit();
  }
  function pause(reason="Paused. Press Resume to continue.") {
    ++nextGuard;rewindPending=false;
    if(usingBuffered&&['playing','buffering','preparing'].includes(state)){
      cursor=position();savePlace();sleepRemaining=sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining;sleepDeadline=0;
      buffered.pause();clearHighlight();message=reason;emit();return;
    }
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
    const voice=selectedVoice();
    if(!voice){fail(effectivePrefs().voice?"That on-device voice is unavailable. Choose another voice or refresh the list.":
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
      if(code==="interrupted"||code==="canceled"){pause("Speech was interrupted. Press Resume to continue.");rewindPending=true;return;}
      const reason=code==="not-allowed"?"Your browser blocked speech. Tap Play again in the active reader.":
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
  function begin(prepareOnly=false,requireSaved=false) {
    window.StewardLocalReader?.suspendQueue?.();
    if(!supported){fail("Read Aloud is not supported by this browser. Reading appearance settings still work.");return;}
    if(!doc?.words.length){fail("No readable text is available in this section.");return;}
    if(cursor>=doc.words.length)cursor=0;
    const selected=selectedVoice();
    if(selected?.neural&&buffered){
      if(prepareOnly){sleepRemaining=sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining;sleepDeadline=0;}
      clearInterval(tick);followSuppressed=false;usingBuffered=true;
      tick=setInterval(()=>{
        if(sleepDeadline&&now()>=sleepDeadline){pause('Sleep timer finished. Press Resume when ready.');sleepRemaining=0;return;}
        highlight();emit();
      },250);
      const seconds=resumeSeconds?.voice===selected.voiceURI.slice(7)?resumeSeconds.seconds:null;resumeSeconds=null;
      buffered.start(doc,selected.voiceURI.slice(7),prefs,{word:cursor,prepareOnly,savedSeconds:seconds,requireSaved});return;
    }
    if(requireSaved){fail('The matching saved natural narration is unavailable.');return;}
    if(prepareOnly){state='error';message='Prepare this reading uses downloaded natural voices. Select one first, or use Listen with your device voice.';emit();return;}
    state="playing";message=doc.preview?"Previewing your voice settings.":"Reading aloud. Skip times and listening position are approximate.";
    if(!doc.preview&&prefs.sleep>0&&!sleepDeadline){sleepDeadline=now()+(sleepRemaining||prefs.sleep*60000);sleepRemaining=0;}
    tick=setInterval(()=>{
      if(sleepDeadline&&now()>=sleepDeadline){pause("Sleep timer finished. Press Resume when ready.");sleepRemaining=0;return;}
      highlight();emit();
    },500);
    speakChunk();emit();
  }
  function play(source,{prepareOnly=false,requireSaved=false}={}) {
    rewindPending=false;
    let next;
    try{next=prepare(source);}catch(error){fail(error.message);return;}
    if(!next.words.length){fail("No readable text is available in this section.");return;}
    const same=doc?.key===next.key&&doc?.owner===next.owner;
    if(same&&["playing","buffering"].includes(state)&&!prepareOnly)return;
    if(!same){
      stop("");doc=next;cursor=0;resumeSeconds=null;
      if(prefs.remember&&!doc.preview&&doc.remember!==false){
        const saved=read(PLACE_KEY,{})?.[doc.key];
        if(saved?.total===doc.words.length&&Number.isInteger(saved.word)&&saved.word>=0&&saved.word<saved.total){cursor=saved.word;if(Number.isFinite(saved.seconds)&&typeof saved.voice==="string")resumeSeconds={seconds:saved.seconds,voice:saved.voice};}
      }
    }else{if(!usingBuffered)cancelCurrent();clearHighlight();doc=next;}
    if(!prepareOnly&&doc.owner==='book'){followSuppressed=false;followedWord=-1;followedElement=null;}
    begin(prepareOnly,requireSaved);if(!prepareOnly)highlight(true);
  }
  function seekWords(target) {
    rewindPending=false;if(!doc?.words.length)return;
    if(usingBuffered){buffered.seekWord(target);savePlace();emit(true);return;}
    const playing=state==="playing";
    cancelCurrent();clearHighlight();cursor=Math.max(0,Math.min(doc.words.length-1,Math.round(target)));
    savePlace();state=playing?"playing":"paused";message="Listening position changed; seconds are estimated from words and speed.";
    if(playing)begin();else{highlight(true);emit();}
  }
  function skip(seconds) {rewindPending=false;const n=Number(seconds);if(!doc||!Number.isFinite(n))return;if(usingBuffered)buffered.skip(n);else seekWords(position()+n*3*prefs.rate);savePlace();emit(true);}
  function skipSegment(delta) {
    if(!doc?.words.length)return;
    const s=doc.words[Math.min(position(),doc.words.length-1)].segment;
    seekWords(doc.blocks[Math.max(0,Math.min(doc.blocks.length-1,s+delta))].first);
  }
  function setPreferences(change) {
    const before=effectivePrefs();
    let next={...prefs,...change};
    const scopedVoice=bookContext&&Object.hasOwn(change,'voice');
    if(scopedVoice)next.voice=prefs.voice;
    if(Object.hasOwn(presets,change.style))next={...next,...presets[change.style]};
    else if(["rate","pitch","pauseMs"].some(k=>Object.hasOwn(change,k)))next.style="custom";
    next=sanitize(next);
    const wasBuffered=usingBuffered,wasActive=['playing','buffering','preparing'].includes(state),wasPreparing=state==='preparing';
    const nextVoice=scopedVoice?String(change.voice||''):bookVoice??next.voice;
    const voiceChanged=before.voice!==nextVoice||before.backend!==next.backend;
    if(voiceChanged)window.StewardLocalReader?.suspendQueue?.();
    if(wasBuffered&&voiceChanged){cursor=position();savePlace();cancelCurrent();if(!wasActive){state='paused';message='Voice or engine changed. Prepare again or tap Listen.';}}
    const restart=wasActive&&(wasBuffered?voiceChanged:["voice","rate","pitch","volume","pauseMs"].some(k=>before[k]!==(k==="voice"?nextVoice:next[k])));
    if(restart){cursor=position();savePlace();cancelCurrent();}
    prefs=next;if(scopedVoice){bookVoice=nextVoice;const match=/^kokoro:([a-z]{2}_[a-z]+)\|/.exec(nextVoice);window.StewardBooks?.rememberNarrationVoice?.(bookContext,match?.[1]||'');}write(PREF_KEY,prefs);
    if(!prefs.remember){try{localStorage.removeItem(PLACE_KEY);}catch{}}
    if(before.sleep!==prefs.sleep){sleepRemaining=0;sleepDeadline=state==="playing"&&!doc?.preview&&prefs.sleep>0?now()+prefs.sleep*60000:0;}
    if(before.follow!==prefs.follow||before.bookFollow!==prefs.bookFollow){followSuppressed=false;followedWord=-1;followedElement=null;}
    if(restart)begin(wasPreparing);else{if(usingBuffered)buffered.setSettings(prefs);highlight();emit();}
  }
  function refreshVoices(){emit();return availableVoices();}
  function reset({forget=false,hideMediaTitles=forget}={}) {
    stop("");usingBuffered=false;bufferInfo=null;buffered?.clear();doc=null;cursor=0;state="idle";
    if(forget){window.StewardNeuralSpeech?.dispose();try{localStorage.removeItem(PLACE_KEY);}catch{}}
    if(hideMediaTitles){prefs=sanitize({...prefs,mediaTitles:false});write(PREF_KEY,prefs);}
    emit();
  }
  buffered?.subscribe(s=>{
    if(!usingBuffered)return;
    const previous=state;state=s.state;message=s.message;cursor=s.word;bufferInfo=s;
    if(state==="playing"&&sleepDeadline&&now()>=sleepDeadline){pause("Sleep timer finished. Press Resume when ready.");sleepRemaining=0;return;}
    if(state==="playing"&&now()-lastPlace>10000)savePlace();
    if(state==="paused"&&previous!==state){rewindPending=/Paused by the device/.test(s.message);savePlace();sleepRemaining=sleepDeadline?Math.max(0,sleepDeadline-now()):sleepRemaining;sleepDeadline=0;}
    if(state==='playing'&&!doc?.preview&&prefs.sleep>0&&!sleepDeadline){sleepDeadline=now()+(sleepRemaining||prefs.sleep*60000);sleepRemaining=0;}
    if(['ended','error'].includes(state)&&previous!==state){const hadSleep=!!sleepDeadline||prefs.sleep===-1;sleepDeadline=sleepRemaining=0;savePlace();
      if(state==='ended'&&previous!=='ended'&&!hadSleep&&!detached&&!doc?.preview&&s.prepared){const token=++nextGuard,key=doc.key,voice=s.voice,kind=doc.owner;queueMicrotask(()=>{if(nextGuard!==token||doc?.key!==key||state!=='ended')return;if(kind==='book'&&prefs.autoNext)void window.StewardLocalReader?.continuePreparedAudio?.(voice);else if(kind==='bible'&&prefs.bibleAutoNext)void window.StewardBible?.continuePreparedAudio?.(voice);});}
    }
    highlight();emit();
  });
  synth?.addEventListener?.("voiceschanged",refreshVoices);
  window.addEventListener?.("steward:voices",refreshVoices);
  window.addEventListener?.("pagehide",()=>stop("Reading paused when the page closed."));
  document.addEventListener?.("visibilitychange",()=>{if(document.hidden){if(usingBuffered&&prefs.pocket&&buffered.snapshot().pocket&&state==="playing"){savePlace();return;}pause("Paused while Steward is in the background. Prepare the reading for pocket listening.");}});
  function detach(owner){
    if(doc?.owner!==owner||doc.preview||!usingBuffered||!buffered.snapshot().pocket||!buffered.snapshot().exactTime||!['playing','paused'].includes(state))return false;
    ++nextGuard;savePlace();clearHighlight();detached=true;followSuppressed=true;
    for(const b of doc.blocks)b.element=null;followedElement=null;followedWord=-1;emit();return true;
  }
  function cleanBookmarks(value){
    const out={};
    if(!value||typeof value!=='object'||Array.isArray(value))return out;
    for(const [key,v] of Object.entries(value)){
      if(!/^[0-9a-f]{1,8}-[0-9a-f]{1,8}$/.test(key)||!v||!Number.isInteger(v.total)||v.total<1||v.total>1000000||!Number.isInteger(v.word)||v.word<0||v.word>v.total||!Number.isSafeInteger(v.at)||v.at<0||v.at>now()+300000)continue;
      out[key]={word:v.word,total:v.total,at:v.at};
      if(Number.isFinite(v.seconds)&&v.seconds>=0&&v.seconds<=86400&&typeof v.voice==='string'&&/^[a-z]{2}_[a-z0-9_]{1,40}$/.test(v.voice)){out[key].seconds=v.seconds;out[key].voice=v.voice;}
    }
    return Object.fromEntries(Object.entries(out).sort((a,b)=>b[1].at-a[1].at).slice(0,40));
  }
  function mergeBookmarkSnapshots(a,b){
    const local=cleanBookmarks(a),remote=cleanBookmarks(b),merged={...local};
    for(const [k,v] of Object.entries(remote))if(!merged[k]||v.at>merged[k].at)merged[k]=v;
    return cleanBookmarks(merged);
  }
  function bookmarkSnapshot(){if(!prefs.remember)throw Error('Enable Remember listening place before syncing bookmarks.');if(doc&&!doc.preview&&['playing','paused','buffering'].includes(state))savePlace();return cleanBookmarks(read(PLACE_KEY,{}));}
  function applyBookmarks(value){if(!prefs.remember)throw Error('Remember listening place is off.');if(!write(PLACE_KEY,mergeBookmarkSnapshots(read(PLACE_KEY,{}),value)))throw Error('Could not save bookmarks on this device.');}
  window.StewardReaderAudio=Object.freeze({supported,defaults,presets,sanitize,fingerprint,prepare,voiceKey,detach,bookmarkSnapshot,mergeBookmarkSnapshots,applyBookmarks,
    voices:availableVoices,refreshVoices,snapshot,play,pause,stop,reset,skip,skipSegment,
    prepareReading:source=>play(source,{prepareOnly:true}),userScrolled,
    resumeFollowing:()=>{followSuppressed=false;followedWord=-1;followedElement=null;highlight(true);emit();},
    resume:()=>{window.StewardLocalReader?.suspendQueue?.();if(doc&&['paused','ready'].includes(state)){const rewind=rewindPending&&prefs.smartRewind;rewindPending=false;if(doc.owner==='book'&&!detached){followSuppressed=false;followedWord=-1;}if(rewind)skip(-5);if(usingBuffered)buffered.resume();else{cancelCurrent();begin();}highlight(true);}},
    seekPercent:value=>{rewindPending=false;if(!doc)return;if(doc.owner==='book'){followSuppressed=false;followedWord=-1;}if(usingBuffered)buffered.seekPercent(bounded(value,0,100,0));else seekWords(bounded(value,0,100,0)/100*doc.words.length);savePlace();highlight(true);emit(true);},
    restart:()=>seekWords(0),setPreferences,setBookContext,
    stopOwner:owner=>{if(doc?.owner===owner)reset();},
    preview:(owner,key)=>play({id:"voice-preview",owner,preview:true,previewVoice:key,remember:false,
      blocks:[{text:window.StewardNeuralSpeech?.previewText||"Welcome to Steward. This is my reading voice.",label:"Voice preview"}]}),
    subscribe:fn=>{listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}});
})();
