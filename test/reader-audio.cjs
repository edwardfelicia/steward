const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
function setup(list,neural=false){
 const storage=new Map(),events={},timers=new Map(),handlers=new Map();let n=0,last=null,cancelled=0;
 const mediaSession={metadata:null,playbackState:'none',position:null,setActionHandler:(k,fn)=>handlers.set(k,fn),setPositionState(v){this.position=v||null;}};
 const speech={getVoices:()=>list,cancel:()=>cancelled++,speak:u=>{last=u;u.onstart?.();},addEventListener:(name,fn)=>events[name]=fn};
 const window={location:{href:'https://example.test/steward/'},speechSynthesis:speech,SpeechSynthesisUtterance:function(text){this.text=text;let selected=null;
   Object.defineProperty(this,'voice',{get(){return selected;},set(value){
    if(value?.neural)throw new TypeError('Expected a native SpeechSynthesisVoice');selected=value;
   }});
 },addEventListener:(name,fn)=>events[name]=fn};
 if(neural)window.StewardNeuralSpeech={supported:true,
  voices:()=>[{name:'Kokoro Heart',voiceURI:'kokoro:af_heart',lang:'en-US',localService:true,neural:true},{name:'Kokoro Michael',voiceURI:'kokoro:am_michael',lang:'en-US',localService:true,neural:true}],
  speak:u=>{last=u;u.onstart?.();},cancel(){},dispose(){}};
 const context={window,navigator:{mediaSession},MediaMetadata:function(data){Object.assign(this,data);},URL,document:{addEventListener:(name,fn)=>events[name]=fn},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  setTimeout:fn=>{timers.set(++n,fn);return n;},clearTimeout:i=>timers.delete(i),setInterval:fn=>{timers.set(++n,fn);return n;},clearInterval:i=>timers.delete(i),console};
 vm.runInNewContext(fs.readFileSync('reader-audio.js','utf8'),context);
 return {a:window.StewardReaderAudio,storage,events,timers,last:()=>last,cancelled:()=>cancelled,window,mediaSession,handlers};
}
const voice=(name,lang='en-US',localService=true)=>({name,lang,localService,voiceURI:name});
const s=setup([voice('Cloud Natural','en-US',false),voice('Z Natural','en-US'),voice('A Basic','en-US'),voice('UK','en-GB'),voice('AU','en-AU')]);
assert.equal(s.a.voices().length,4);assert.equal(s.a.snapshot().voice.name,'Z Natural');
assert.equal(s.a.sanitize({rate:99,pitch:-2,skip:8}).rate,2.5);assert.equal(s.a.sanitize({rate:99,pitch:-2,skip:8}).pitch,.5);assert.equal(s.a.sanitize({skip:8}).skip,10);
const make=owner=>({id:'test-'+owner,owner,blocks:[{text:'One two three four five six seven eight nine ten. Eleven twelve thirteen fourteen fifteen.',label:'Verse 1'},{text:'Second paragraph is clear and original test text.',label:'Verse 2'}]});
s.a.play(make('bible'));assert.equal(s.a.snapshot().state,'playing');assert.equal(s.last().voice.localService,true);
s.last().onboundary({charIndex:8});assert.ok(s.a.snapshot().word>=2);
s.a.pause();assert.equal(s.a.snapshot().state,'paused');const stale=s.last();s.a.resume();stale.onend();assert.equal(s.a.snapshot().state,'playing');
s.a.setPreferences({rate:1.3,volume:.5});assert.equal(s.last().rate,1.3);assert.equal(s.last().volume,.5);assert.equal(s.a.snapshot().prefs.style,'custom');
s.a.setPreferences({style:'calm'});assert.equal(s.last().rate,.85);s.a.skip(5);assert.ok(s.a.snapshot().word>0);s.a.skip(-999);assert.equal(s.a.snapshot().word,0);
s.a.skipSegment(1);assert.equal(s.a.snapshot().segment,1);s.a.stop();assert.equal(s.a.snapshot().state,'idle');assert.ok(s.storage.has('steward.audio.places.v1'));
const saved=s.storage.get('steward.audio.places.v1');assert.ok(!saved.includes('paragraph'));assert.ok(!saved.includes('test-bible'));
s.a.play(make('book'));assert.equal(s.a.snapshot().owner,'book');s.a.stopOwner('bible');assert.equal(s.a.snapshot().owner,'book');s.a.stopOwner('book');assert.equal(s.a.snapshot().owner,'');
s.a.preview('bible');assert.equal(s.a.snapshot().preview,true);s.a.reset({forget:true});assert.ok(!s.storage.has('steward.audio.places.v1'));
s.a.play(make('bible'));s.a.setPreferences({remember:false});assert.ok(!s.storage.has('steward.audio.places.v1'));s.a.stop();assert.ok(!s.storage.has('steward.audio.places.v1'));
const missing=setup([]);missing.a.play(make('bible'));assert.equal(missing.a.snapshot().state,'error');assert.match(missing.a.snapshot().message,/voice/i);
const source=fs.readFileSync('reader-audio.js','utf8');assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|StewardApp\.save/.test(source));
for(const f of ['reader-audio.js','reader-tools.js','reader-neural.js'])new vm.Script(fs.readFileSync(f,'utf8'),{filename:f});
// Regression: production browsers reject plain Kokoro descriptors in the native setter.
const natural=setup([voice('System voice')],true);
natural.a.play(make('bible'));
assert.equal(natural.a.snapshot().state,'playing');
assert.equal(natural.last().voice.voiceURI,'kokoro:am_michael');
natural.a.setPreferences({voice:'kokoro:af_heart|en-US'});assert.equal(natural.last().voice.voiceURI,'kokoro:af_heart','explicit voice wins over male default');
natural.a.setPreferences({voice:''});
assert.ok(!(natural.last() instanceof natural.window.SpeechSynthesisUtterance));
natural.a.pause();natural.a.resume();assert.equal(natural.a.snapshot().state,'playing');
natural.a.preview('book');assert.equal(natural.a.snapshot().preview,true);
natural.a.setPreferences({voice:'System voice|en-US'});
assert.ok(natural.last() instanceof natural.window.SpeechSynthesisUtterance);
natural.a.setPreferences({voice:''});assert.equal(natural.last().voice.neural,true);
natural.last().onerror({error:'synthesis-failed'});
assert.equal(natural.a.snapshot().state,'error');assert.match(natural.a.snapshot().message,/Keep the downloaded pack/);
const bad=setup([voice('System voice')]);
bad.window.SpeechSynthesisUtterance=function(){throw new TypeError('Unavailable engine');};
assert.doesNotThrow(()=>bad.a.play(make('bible')));assert.equal(bad.a.snapshot().state,'error');
// System actions use fixed skips without exposing reading text.
const m=setup([voice('System voice')]);
const long={id:'media-long',owner:'bible',title:'ESV Romans 8',mediaTitle:'ESV Romans 8',blocks:[{text:Array.from({length:120},(_,i)=>'word'+i).join(' '),label:'Verse 1'}]};
m.a.play(long);assert.equal(m.mediaSession.metadata.title,'Steward reading');assert.ok(!JSON.stringify(m.mediaSession.metadata).includes('Romans'));assert.equal(m.mediaSession.playbackState,'playing');
m.handlers.get('pause')();const before=m.a.snapshot().word;
assert.equal(m.a.snapshot().prefs.mediaTitles,false);
m.a.setPreferences({mediaTitles:true});
assert.equal(m.mediaSession.metadata.title,'ESV Romans 8');
assert.equal(m.a.snapshot().state,'paused');assert.equal(m.a.snapshot().word,before);
assert.equal(m.a.snapshot().id,long.id);
m.a.setPreferences({mediaTitles:false});assert.equal(m.mediaSession.metadata.title,'Steward reading');
m.a.setPreferences({skip:5});
m.handlers.get('seekforward')({seekOffset:30});assert.equal(m.a.snapshot().word,before+30,'system seek uses ten seconds, not OS offset or in-app setting');
m.handlers.get('seekbackward')({seekOffset:30});assert.equal(m.a.snapshot().word,before);
// Android media panels and headset next/previous keys use the same skip.
m.handlers.get('nexttrack')();assert.equal(m.a.snapshot().word,before+30);
assert.equal(m.a.snapshot().id,long.id);assert.equal(m.a.snapshot().state,'paused');
m.handlers.get('previoustrack')();assert.equal(m.a.snapshot().word,before);
m.handlers.get('previoustrack')();assert.equal(m.a.snapshot().word,0);
assert.equal(m.a.snapshot().id,long.id);
m.handlers.get('play')();assert.equal(m.a.snapshot().state,'playing');
m.last().onerror({error:'interrupted'});assert.equal(m.a.snapshot().state,'paused','device interruption is resumable');
m.a.play({...long,id:'media-book',owner:'book',title:'My book - 2',mediaTitle:'Planned session',mediaSubtitle:'My book'});assert.equal(m.mediaSession.metadata.title,'Steward reading');assert.ok(!JSON.stringify(m.mediaSession.metadata).includes('My book'));assert.equal(m.mediaSession.metadata.album,undefined);
m.a.setPreferences({mediaTitles:true});
assert.equal(m.mediaSession.metadata.title,'Planned session');
assert.equal(m.mediaSession.metadata.artist,'My book · Steward');
assert.ok(!JSON.stringify(m.mediaSession.metadata).includes('word0'));
m.handlers.get('nexttrack')();assert.equal(m.a.snapshot().id,'media-book');
m.a.preview('book');assert.equal(m.mediaSession.metadata,null);assert.equal(m.handlers.get('seekforward'),null);
assert.equal(m.handlers.get('nexttrack'),null);assert.equal(m.handlers.get('previoustrack'),null);
assert.equal(m.a.sanitize({sleep:-1}).sleep,-1);
m.a.stop();assert.equal(m.mediaSession.playbackState,'none');assert.equal(m.mediaSession.metadata,null);
m.a.play({...long,id:'untitled',mediaTitle:undefined,title:'Sensitive source title'});assert.equal(m.mediaSession.metadata.title,'Steward reading');
assert.equal(m.a.sanitize({mediaTitles:'true'}).mediaTitles,false);
m.a.reset({forget:true,hideMediaTitles:false});assert.equal(m.a.snapshot().prefs.mediaTitles,true);assert.equal(m.mediaSession.metadata,null);
m.a.reset({forget:true});assert.equal(m.a.snapshot().prefs.mediaTitles,false);assert.equal(m.mediaSession.metadata,null);
// Listening sync accepts only validated matching-source bookmarks, caps
// the snapshot and merges rather than replacing newer device-local places.
const places=setup([voice('System voice')]),now=Date.now();
const newer={word:8,total:20,at:now},older={word:4,total:20,at:now-1000};
const merged=places.a.mergeBookmarkSnapshots({'1-a':newer},{'1-a':older,'2-b':older,'not-a-fingerprint':older,'3-c':{...newer,word:999}});
assert.equal(merged['1-a'].word,8);assert.equal(merged['2-b'].word,4);assert.equal(merged['not-a-fingerprint'],undefined);assert.equal(merged['3-c'],undefined);
assert.equal(places.a.mergeBookmarkSnapshots({}, {'4-d':{...newer,at:now+600000}})['4-d'],undefined);
const many={};for(let i=1;i<=45;i++)many[i.toString(16)+'-a']={...newer,at:now-i};
assert.equal(Object.keys(places.a.mergeBookmarkSnapshots(many,{})).length,40);
places.a.setPreferences({remember:true});
places.storage.set('steward.audio.places.v1',JSON.stringify({'1-a':newer}));
places.a.applyBookmarks({'1-a':older,'2-b':older});
const applied=JSON.parse(places.storage.get('steward.audio.places.v1'));assert.equal(applied['1-a'].word,8);assert.equal(applied['2-b'].word,4);
places.a.setPreferences({remember:false});assert.throws(()=>places.a.applyBookmarks({'1-a':newer}),/off/);assert.throws(()=>places.a.bookmarkSnapshot(),/Remember/);
console.log('Reader audio: native/neural routing, playback, privacy, Media Session and bounded bookmark merge passed.');
