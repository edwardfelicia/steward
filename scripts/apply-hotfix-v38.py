"""One-time, bounded integration for the owner-reported natural voice defect."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
def edit(name,old,new,count=1):
 p=root/name;s=p.read_text()
 if s.count(old)!=count: raise RuntimeError(f'{name}: expected {count} matches for {old[:70]!r}, got {s.count(old)}')
 p.write_text(s.replace(old,new))
assert json.loads((root/'release.json').read_text())['version']==37
edit('reader-audio.js',
 '''    const u=window.SpeechSynthesisUtterance?new window.SpeechSynthesisUtterance(text):{text};utterance=u;
    u.voice=voice;u.lang=voice.lang;u.rate=prefs.rate;u.pitch=prefs.pitch;u.volume=prefs.volume;''',
 '''    // Kokoro descriptors are not native SpeechSynthesisVoice objects. Assigning one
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
    }''')
edit('reader-audio.js',
 '''        "This voice could not speak on this device. Try another installed voice; downloaded voices may be needed offline.";''',
 '''        voice.neural?"Natural speech could not run on this device. Keep the downloaded pack; try Preview again or choose an installed device voice.":
        "This voice could not speak on this device. Try another installed voice; downloaded voices may be needed offline.";''')
edit('test/reader-audio.cjs','function setup(list){','function setup(list,neural=false){')
edit('test/reader-audio.cjs',
 'SpeechSynthesisUtterance:function(text){this.text=text;}',
 '''SpeechSynthesisUtterance:function(text){this.text=text;let selected=null;
   Object.defineProperty(this,'voice',{get(){return selected;},set(value){
    if(value?.neural)throw new TypeError('Expected a native SpeechSynthesisVoice');selected=value;
   }});
 }''')
edit('test/reader-audio.cjs',' const context={window,document:',
 ''' if(neural)window.StewardNeuralSpeech={supported:true,
  voices:()=>[{name:'Kokoro Heart',voiceURI:'kokoro:af_heart',lang:'en-US',localService:true,neural:true}],
  speak:u=>{last=u;u.onstart?.();},cancel(){},dispose(){}};
 const context={window,document:''')
edit('test/reader-audio.cjs',"console.log('Reader audio: local-only voices, natural default, bounds, playback, stale callbacks, skips, settings, bookmarks and cleanup passed.');",
 '''// Regression: production browsers reject plain Kokoro descriptors in the native setter.
const natural=setup([voice('System voice')],true);
natural.a.play(make('bible'));
assert.equal(natural.a.snapshot().state,'playing');
assert.equal(natural.last().voice.voiceURI,'kokoro:af_heart');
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
console.log('Reader audio: strict native voice types, neural/system routing, graceful setup errors, playback, bookmarks and cleanup passed.');''')
edit('index.html','Loaded version: v37','Loaded version: v38')
edit('index.html','data-release-version="37"','data-release-version="38"')
edit('index.html','Steward \u00b7 v37','Steward \u00b7 v38')
edit('sw.js','steward-shell-v37','steward-shell-v38')
edit('bible-reader.js','steward-shell-v37','steward-shell-v38')
p=root/'release.json';r=json.loads(p.read_text());r['version']=38
r['history'].insert(0,{'version':38,'date':'2026-12-18','title':'Natural voice playback repair','changes':[
 'Fix Kokoro Listen and Preview stopping before playback when a browser rejects a natural voice as a system voice.',
 'Keep the downloaded natural voice pack, reader preferences, imported books and reading progress unchanged.',
 'Test the actual Bible and EPUB Listen buttons with native browser speech types, not only the isolated voice engine.'
 ],'prs':[]})
p.write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
p=root/'READING-AND-LISTENING.md';s=p.read_text();s=s.replace('# Reading and listening in Steward v37','# Reading and listening in Steward v38',1)
s+='''\n## v38 natural voice repair\n\nv37 incorrectly assigned a Kokoro voice descriptor to the native browser speech-voice property. Real browsers reject that type before any inference starts, leaving a misleading playing state. v38 separates neural requests from native system utterances and catches voice-setup errors. The downloaded pack and all user files/preferences remain unchanged; do not redownload or clear site data for this repair.\n\nThe original voice-engine test bypassed the shared Listen-button path, and the UI test used a permissive speech stub. The replacement regression retains native SpeechSynthesisUtterance and exercises Bible Listen, EPUB Listen, Preview, pause/resume and offline replay under the normal browser autoplay policy. Real-device latency and audible quality still require on-device acceptance.\n'''
p.write_text(s)
print('v38 playback repair applied; voice cache, imports and private state preserved.')
