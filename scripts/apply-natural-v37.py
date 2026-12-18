"""Scoped natural-voice, test and asset wiring for the approved v37 branch."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
def edit(name,old,new,count=1):
 p=root/name;s=p.read_text();n=s.count(old)
 if n!=count:raise RuntimeError(f'{name}: expected {count}, found {n}: {old[:100]!r}')
 p.write_text(s.replace(old,new))
if 'Natural-voice extension v37' in (root/'reader-audio.js').read_text():
 print('Natural wiring already applied.');raise SystemExit(0)
edit('index.html','  <script src="./reader-audio.js" defer></script>','  <script src="./reader-neural.js" defer></script>\n  <script src="./reader-audio.js" defer></script>')
edit('sw.js','  "./reader-audio.js",','  "./reader-neural.js",\n  "./reader-neural-worker.js",\n  "./reader-audio.js",')
edit('sw.js','    const cache = await caches.open(CACHE_NAME);',
 '''    // Optional voice runtime is immutable and separately downloaded, never preloaded.
    if(url.pathname.startsWith(new URL('./vendor/kokoro/',scope).pathname)){
      const voiceCache=await caches.open('steward-natural-voices-v1');
      const installed=await voiceCache.match(request);
      if(installed)return installed;
      return fetch(request);
    }
    const cache = await caches.open(CACHE_NAME);''')
edit('reader-audio.js','  "use strict";','  "use strict";\n  // Natural-voice extension v37: recommended Kokoro Heart, otherwise ranked local US voices.')
edit('reader-audio.js','const supported=Boolean(synth&&window.SpeechSynthesisUtterance);','const supported=Boolean((synth&&window.SpeechSynthesisUtterance)||window.StewardNeuralSpeech?.supported);')
edit('reader-audio.js','Array.from(synth.getVoices()||[])','[...Array.from(synth?.getVoices?.()||[]),...(window.StewardNeuralSpeech?.voices()||[])]')
edit('reader-audio.js','const rank=v=>locale(v)==="en-us"?0:locale(v).startsWith("en")?1:2;',
 '''const rank=v=>{
          const language=locale(v)==="en-us"?0:locale(v).startsWith("en")?1000:2000;
          const quality=v.neural?(v.voiceURI==='kokoro:af_heart'?0:5):/natural|neural/i.test(v.name)?10:/enhanced|premium/i.test(v.name)?20:v.default?30:40;
          return language+quality;
        };''')
edit('reader-audio.js','    try{synth?.cancel();}catch{}','    try{synth?.cancel();}catch{}\n    window.StewardNeuralSpeech?.cancel();')
edit('reader-audio.js','const u=new window.SpeechSynthesisUtterance(text);utterance=u;','const u=window.SpeechSynthesisUtterance?new window.SpeechSynthesisUtterance(text):{text};utterance=u;')
edit('reader-audio.js','      startedAt=now();boundaryWord=start;boundaryAt=startedAt;',
 '      startedAt=now();boundaryWord=start;boundaryAt=startedAt;\n      message=doc.preview?"Previewing your voice settings.":"Reading aloud. Skip times and listening position are approximate.";')
edit('reader-audio.js','      if(synth.paused)synth.resume();','      if(synth?.paused)synth.resume();')
edit('reader-audio.js','},10000);\n      synth.speak(u);',
 '''},voice.neural?120000:10000);
      if(voice.neural){message="Preparing natural speech on this device...";emit();window.StewardNeuralSpeech.speak(u);}
      else synth.speak(u);''')
edit('reader-audio.js','if(!doc.preview&&prefs.sleep){sleepDeadline=now()+(sleepRemaining||prefs.sleep*60000);sleepRemaining=0;}',
 'if(!doc.preview&&prefs.sleep&&!sleepDeadline){sleepDeadline=now()+(sleepRemaining||prefs.sleep*60000);sleepRemaining=0;}')
edit('reader-audio.js','    if(forget){try{localStorage.removeItem(PLACE_KEY);}catch{}}',
 '    if(forget){window.StewardNeuralSpeech?.dispose();try{localStorage.removeItem(PLACE_KEY);}catch{}}')
edit('reader-audio.js','  if(supported)synth.addEventListener?.("voiceschanged",refreshVoices);',
 '  synth?.addEventListener?.("voiceschanged",refreshVoices);\n  window.addEventListener?.("steward:voices",refreshVoices);')
edit('reader-tools.js','Automatic - American English preferred','Automatic - natural American English preferred')
edit('reader-tools.js','    views.add(api);refreshAppearance();audio.subscribe(update);',
 '    window.StewardNeuralSpeech?.mount(controls);\n    views.add(api);refreshAppearance();audio.subscribe(update);')
edit('reader-tools.js','      voices();\n    }','      query(\'[data-ra-pref="pitch"]\').disabled=Boolean(s.voice?.key.startsWith("kokoro:"));\n      voices();\n    }')
edit('reader-tools.js','No book text is sent by Steward to an AI or narration service.','No book text is sent by Steward to a remote AI or narration service.')
# Voice install consent shows exact verified size before any large transfer.
edit('reader-neural.js','one-time download of about 130 MB.','one-time download of 100+ MB (exact size is confirmed before download).')
edit('reader-neural.js','    const cache=await caches.open(CACHE);const total=manifest.files.reduce((n,f)=>n+f.bytes,0);let done=0;',
 '''    const total=manifest.files.reduce((n,f)=>n+f.bytes,0);
    if(!window.confirm('Download the natural voice pack ('+Math.ceil(total/1000000)+' MB) to this device? Use Wi-Fi. Public model files come from Hugging Face; your book text is not uploaded.')){notice='Download not started.';return;}
    const cache=await caches.open(CACHE);let done=0;''')
# Include small controls in the shell; the optional large runtime is separately cached.
edit('.github/workflows/verify.yml','          node test/reader.cjs','          node test/reader.cjs\n          node test/reader-audio.cjs')
edit('.github/workflows/verify.yml','        run: node test/adoption-browser.cjs',
 '        run: |\n          node test/adoption-browser.cjs\n          node test/reader-browser.cjs')
edit('.github/workflows/deploy-pages.yml','          node test/reader.cjs','          node test/reader.cjs\n          node test/reader-audio.cjs')
edit('.github/workflows/deploy-pages.yml','books-files.js bible-reader.js','books-files.js reader-neural.js reader-neural-worker.js reader-audio.js reader-tools.js reader-tools.css bible-reader.js')
edit('.github/workflows/deploy-pages.yml','          cp vendor/qrcode.min.js vendor/LICENSE-qrcodejs.txt _site/vendor/',
 '          cp vendor/qrcode.min.js vendor/LICENSE-qrcodejs.txt _site/vendor/\n          cp -r vendor/kokoro _site/vendor/')
p=root/'reader-tools.css';p.write_text(p.read_text()+'''\n.reader-neural-card{padding:12px;border:1px solid var(--line,#777);border-radius:12px;margin:0 0 12px}.reader-neural-card progress{width:100%;max-width:100%}\n''')
p=root/'READING-AND-LISTENING.md';p.write_text(p.read_text()+'''
## Optional natural voice pack (owner-approved addition)

Kokoro Heart (US) is the recommended default after a deliberate one-time download. The pinned model offers 20 American and 8 British English voices. Australian and other accents remain available through installed device voices when exposed by the browser. Before installation, automatic voice selection prefers local US voices whose names indicate Natural/Neural, then Enhanced/Premium, then a device default. Such names are a heuristic, not an objective quality measurement.

Install via Voice & playback settings > Download natural voices. Confirm the exact size shown before downloading; use Wi-Fi and sufficient storage. No model is silently downloaded on app launch. Assets are verified against SHA-256 hashes and retained in a separate optional cache. They are public model/runtime files; book text is never sent to the model host. Narration runs in a worker on the device. The runtime is vendored from pinned packages, with dependency licenses and source metadata in vendor/kokoro.

Natural voices preserve original pitch; the pitch control is disabled for them. Speed, volume, paragraph pauses, bookmarks and approximate skip controls still work. Synthesis may pause between phrases on slower phones. This is not a promise of professional audiobook quality or reliable background playback. Remove voice pack deletes only this optional voice cache, not personal books, prayer notes, Bible imports or private-sync keys. Physical Fold 7 audio quality, battery use and platform interruption tests remain owner acceptance items.
''')
r=json.loads((root/'release.json').read_text());r['history'][0]['changes'].insert(0,'Optionally download Kokoro natural voices for local narration, with Heart (American English) recommended and 28 US/UK voices. No book text is uploaded.')
(root/'release.json').write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
(root/'.nojekyll').touch()
print('Natural voice runtime, cache consent, default voice ranking and CI wiring applied.')
