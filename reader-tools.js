/* Reader controls and typography. Preferences are device-local, not worship data. */
(function stewardReaderTools() {
  "use strict";
  const audio=window.StewardReaderAudio;
  if(!audio)return;
  const views=new Set(),fonts={serif:'Georgia, "Times New Roman", serif',sans:'system-ui, -apple-system, sans-serif',readable:'Verdana, Arial, sans-serif'};
  const local=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const raw=(key,fallback)=>{try{return localStorage.getItem(key)||fallback;}catch{return fallback;}};
  const store=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
  const clamp=(v,min,max,f)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):f;
  const base=kind=>({font:'serif',size:19,line:1.8,gap:kind==='bible'?.45:1.1,margin:16,width:68,
    letter:0,word:0,align:'left',theme:'follow',layout:'verses',indent:false});
  function appearance(kind) {
    const d=base(kind),value=local('steward.reader.appearance.'+kind+'.v1',{});
    const p={...d,...(value&&typeof value==='object'?value:{})};
    // Preserve existing quick controls and migrate earlier typography settings.
    if(kind==='bible') {
      const old=local('steward.bible.readingStyle.v1',{});
      if(old&&typeof old==='object'){if(old.size!=null)p.size=old.size;if(old.spacing!=null)p.line=old.spacing;}
      p.theme=raw('steward.bible.readerTheme.v2','follow');
    } else {
      p.size=raw('steward.reader.font',p.size);
      p.theme=raw('steward.reader.theme','auto');if(p.theme==='auto')p.theme='follow';
    }
    return {font:Object.hasOwn(fonts,p.font)?p.font:d.font,size:clamp(p.size,16,34,19),line:clamp(p.line,1.35,2.4,1.8),
      gap:clamp(p.gap,.2,1.8,d.gap),margin:clamp(p.margin,8,48,16),width:clamp(p.width,42,88,68),
      letter:clamp(p.letter,0,.08,0),word:clamp(p.word,0,.2,0),align:p.align==='justify'?'justify':'left',
      theme:['follow','light','warm','sepia','dark'].includes(p.theme)?p.theme:'follow',
      layout:p.layout==='continuous'?'continuous':'verses',indent:p.indent===true};
  }
  function setAppearance(kind,changes,reset=false) {
    const p={...(reset?base(kind):appearance(kind)),...changes};
    store('steward.reader.appearance.'+kind+'.v1',JSON.stringify(p));
    if(kind==='bible') {
      store('steward.bible.readingStyle.v1',JSON.stringify({size:p.size,spacing:p.line}));
      if(p.theme==='follow'){try{localStorage.removeItem('steward.bible.readerTheme.v2');}catch{}}
      else store('steward.bible.readerTheme.v2',p.theme);
    } else {
      store('steward.reader.font',String(p.size));store('steward.reader.theme',p.theme==='follow'?'auto':p.theme);
    }
    for(const view of views)if(view.kind===kind)view.refreshAppearance();
  }
  const option=(value,label)=>{const node=document.createElement('option');node.value=String(value);node.textContent=label;return node;};
  function selectOptions(select,choices,value) {
    select.replaceChildren(...choices.map(([v,label])=>option(v,label)));
    select.value=String(value);
  }
  function resolvedTheme(p) {
    if(p.theme!=='follow')return p.theme;
    const app=document.documentElement.dataset.theme;
    return app==='dark'||(app!=='light'&&window.matchMedia?.('(prefers-color-scheme: dark)').matches)?'dark':'light';
  }
  const formatTime=seconds=>{const n=Math.max(0,Math.round(seconds));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');};
  function mount({kind,root,content,before,appearanceHost=null}) {
    if(!root||!content)return null;
    const prefix='reader-'+kind;
    let savedUI=null;
    let source=null,unavailable='Open a readable passage to listen.',pdf=false,voiceSignature='',selectedText='';
    const controls=document.createElement('section');controls.className='reader-tools';controls.id=prefix+'-audio';
    controls.setAttribute('aria-label',kind==='bible'?'Bible Read Aloud':'Book Read Aloud');
    controls.innerHTML=`
      <div class="reader-audio-bar">
        <button type="button" data-ra="back" aria-label="Back approximately 10 seconds">Back ~10s</button>
        <button type="button" data-ra="play" class="reader-play" aria-label="Read aloud">Listen</button>
        <button type="button" data-ra="forward" aria-label="Forward approximately 10 seconds">Forward ~10s</button>
        <button type="button" data-ra="voice-quick" aria-label="Narration voice and audio preparation">Voice</button>
      </div>
      <p class="reader-audio-status" data-ra-status role="status" aria-live="polite"></p>
      <div class="reader-audio-progress" hidden>
        <label for="${prefix}-position">Listening position <span data-ra-position></span></label>
        <input id="${prefix}-position" data-ra-seek type="range" min="0" max="100" step="1" value="0" aria-label="Approximate listening position">
      </div>
      <details class="reader-audio-options">
        <summary>Voice &amp; playback settings</summary>
        <div class="reader-settings-scroll">
          <p class="reader-help">Voice, speed and volume. Your playback choices are remembered.</p>
          <div class="reader-preparation-card">
            <strong>Smoother natural listening</strong>
            <p class="reader-help">Listen prepares audio ahead. For a slower phone, prepare the current reading first, then tap Listen. Audio is temporary unless you use Prepare & save. Saved narration can be reused after reopening the reading.</p>
            <div class="reader-secondary-actions"><button type="button" data-ra="prepare">Prepare this reading</button><button type="button" data-ra="cancel-prepare" hidden>Cancel preparation</button></div>
            <progress data-ra-prepared-progress max="100" value="0" hidden aria-label="Preparing this reading"></progress>
            <p data-ra-buffer-status class="reader-help" role="status" aria-live="polite"></p>
            <p data-ra-performance class="reader-help"></p>
          </div>
          <div class="reader-settings-grid">
            <label>Accent filter<select data-ra-filter aria-label="Filter voice accents">
              <option value="en">All English (US first)</option><option value="en-US">American English (US)</option>
              <option value="en-GB">British English (UK)</option><option value="en-AU">Australian English (AU)</option>
              <option value="en-CA">Canadian English</option><option value="en-IE">Irish English</option>
              <option value="en-NZ">New Zealand English</option><option value="en-ZA">South African English</option>
              <option value="all">All installed languages</option>
            </select></label>
            <label>Find a voice<input data-ra-search type="search" placeholder="Voice name or language" aria-label="Find an installed voice" autocomplete="off"></label>
            <label class="reader-setting-wide">Voice<select data-ra-pref="voice" aria-label="Narration voice"></select></label>
            <p class="reader-help reader-setting-wide" data-ra-voice-count></p>
            <label>Reading style<select data-ra-pref="style" aria-label="Narration style"><option value="natural">Natural</option><option value="calm">Calm</option><option value="clear">Clear study</option><option value="brisk">Brisk</option><option value="custom">Custom</option></select></label>
            <label class="reader-check reader-setting-wide"><input type="checkbox" data-ra-pref="mediaTitles"> Show reading title in playback notifications</label>
            <p class="reader-help reader-setting-wide">Off by default. When enabled, your book/session title or Bible reference may appear on this device's lock screen and connected media devices. Never includes reading text or notes.</p>
            <label>Skip interval<select data-ra-pref="skip" aria-label="Skip interval"><option value="5">5 seconds</option><option value="10">10 seconds (recommended)</option><option value="15">15 seconds</option></select></label>
            <label>Speed <output data-ra-output="rate"></output><input data-ra-pref="rate" type="range" min="0.5" max="2.5" step="0.05" aria-label="Narration speed"></label>
            <label>Pitch <output data-ra-output="pitch"></output><input data-ra-pref="pitch" type="range" min="0.5" max="1.5" step="0.05" aria-label="Narration pitch"></label>
            <label>Volume <output data-ra-output="volume"></output><input data-ra-pref="volume" type="range" min="0" max="1" step="0.05" aria-label="Narration volume"></label>
            <label>Paragraph pause <output data-ra-output="pauseMs"></output><input data-ra-pref="pauseMs" type="range" min="0" max="1200" step="50" aria-label="Pause between verses or paragraphs"></label>
            <label>Sleep timer<select data-ra-pref="sleep" aria-label="Sleep timer"><option value="0">Off</option><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option><option value="-1">End of this passage or section</option></select></label>
            <label data-ra-scope-label hidden>Read from<select data-ra-scope aria-label="Narration scope"><option value="passage">Planned verses</option><option value="all">All displayed verses</option></select></label>
            <label class="reader-check"><input type="checkbox" data-ra-pref="highlight"> Highlight current verse / paragraph</label>
            <label class="reader-check"><input type="checkbox" data-ra-pref="remember"> Remember listening place on this device</label><label class="reader-check"><input type="checkbox" data-ra-pref="pocket"> Pocket listening for prepared audio</label><label class="reader-check"><input type="checkbox" data-ra-pref="autoNext"> Continue to the next prepared EPUB section (optional)</label><label class="reader-check"><input type="checkbox" data-ra-pref="bibleAutoNext"> Continue to the next saved Bible chapter (independent reading only)</label><label class="reader-check"><input type="checkbox" data-ra-pref="smartRewind"> Rewind five seconds after device interruptions</label>
            <label class="reader-check"><input type="checkbox" data-ra-pref="${kind==='book'?'bookFollow':'follow'}"> ${kind==='book'?'Center spoken text while listening':'Follow narrated text (optional)'}</label>
            <label>Performance<select data-ra-pref="backend" aria-label="Natural speech performance"><option value="cpu">Reliable CPU (recommended)</option><option value="gpu">Try graphics acceleration (experimental)</option></select></label>
          </div>
          <div class="reader-secondary-actions">
            <button type="button" data-ra="stop">Stop</button><button type="button" data-ra="continue-outside" hidden>Keep listening outside reader</button><button type="button" data-ra="follow">Resume following text</button>
            <button type="button" data-ra="preview">Preview voice</button><button type="button" data-ra="voices">Refresh voices</button>
            <button type="button" data-ra="previous">Previous paragraph</button><button type="button" data-ra="next">Next paragraph</button>
            <button type="button" data-ra="restart">Restart passage</button><button type="button" data-ra="selection">Read selected text</button>
            <button type="button" data-ra="reset">Reset audio settings</button>
          </div>
          <p class="reader-help">Styles adjust pacing, not AI emotion. Natural audio preserves pitch when speed changes. Skips use actual generated audio seconds where available; system voices and text-position jumps remain approximate. Prepare-first is limited to 3,600 words and 64 MiB of temporary audio. Graphics is experimental and falls back to CPU if unavailable; no voice is changed silently.</p>
          <details class="reader-voice-help"><summary>More voices, offline listening &amp; limitations</summary>
            <p class="reader-help">Install or download English (US), English (UK), English (Australia) or other voices in your device's text-to-speech / accessibility settings, then refresh this list. Available names and accents depend on your device and browser. Steward cannot install voices or promise hundreds of voices.</p>
            <p class="reader-help">No book text is sent by Steward to a remote AI or narration service. Only voices reported as local are used; verify your device's downloaded voices offline. Fully prepared audio uses a single native media track for pocket listening when supported. Keep Steward open, start playback before locking the phone, and use supported headset or lock-screen controls (system skips are ten seconds; titles may be visible on your lock screen). Streaming synthesis and system voices pause when hidden. Browser or OS suspension can still interrupt playback. Listening never completes a reading automatically.</p>
          </details>
        </div>
      </details>`;
    if(before?.parentNode)before.parentNode.insertBefore(controls,before);else root.appendChild(controls);
    let ownAppearance=false;
    if(!appearanceHost){appearanceHost=document.createElement('div');appearanceHost.id=prefix+'-appearance';appearanceHost.hidden=true;appearanceHost.className='reader-appearance';root.insertBefore(appearanceHost,controls);ownAppearance=true;}
    const appearanceFields=document.createElement('div');appearanceFields.className='reader-settings-grid reader-appearance-fields';
    appearanceFields.innerHTML=`
      ${kind==='book'?'<label>Text size<select data-rp="size" aria-label="Book text size"></select></label><label>Line spacing<select data-rp="line" aria-label="Book line spacing"></select></label><label>Reader theme<select data-rp="theme" aria-label="Book reader theme"></select></label>':''}
      <label>Typeface<select data-rp="font" aria-label="Reading typeface"><option value="serif">Book serif</option><option value="sans">Clean sans-serif</option><option value="readable">Wide, readable sans</option></select></label>
      <label>Side margins <output data-rp-output="margin"></output><input data-rp="margin" type="range" min="8" max="48" step="2" aria-label="Reading side margins"></label>
      <label>Text width <output data-rp-output="width"></output><input data-rp="width" type="range" min="42" max="88" step="2" aria-label="Maximum reading text width"></label>
      <label>Paragraph spacing <output data-rp-output="gap"></output><input data-rp="gap" type="range" min="0.2" max="1.8" step="0.05" aria-label="Reading paragraph spacing"></label>
      <label>Letter spacing <output data-rp-output="letter"></output><input data-rp="letter" type="range" min="0" max="0.08" step="0.01" aria-label="Reading letter spacing"></label>
      <label>Word spacing <output data-rp-output="word"></output><input data-rp="word" type="range" min="0" max="0.2" step="0.02" aria-label="Reading word spacing"></label>
      <label>Alignment<select data-rp="align" aria-label="Reading alignment"><option value="left">Left (recommended)</option><option value="justify">Justified</option></select></label>
      ${kind==='bible'?'<label>Verse layout<select data-rp="layout" aria-label="Bible verse layout"><option value="verses">One verse per line</option><option value="continuous">Continuous text</option></select></label>':'<label class="reader-check"><input type="checkbox" data-rp="indent"> Indent paragraphs</label>'}
      <div class="reader-secondary-actions reader-setting-wide"><button type="button" data-rp-action="reset">Reset appearance</button><button type="button" data-rp-action="both">Use appearance in both readers</button></div>
      <p class="reader-help reader-setting-wide">Saved on this device, separately for Bible and books. Margins adapt to small screens. Left alignment is usually easier on phones. Fixed-layout PDFs use their viewer's own zoom; these text controls apply to Bible and EPUB text.</p>`;
    const presets=document.createElement('div');presets.className='reader-preset-row reader-setting-wide';
    presets.innerHTML='<strong>Quick reading presets</strong><div class="reader-secondary-actions"><button type="button" data-rp-preset="comfortable">Comfortable</button><button type="button" data-rp-preset="compact">Compact</button><button type="button" data-rp-preset="large">Large text</button></div><p class="reader-help">One tap adjusts size, spacing and margins. Your theme and typeface stay the same.</p>';
    appearanceFields.prepend(presets);
    const moreAppearance=document.createElement('details');moreAppearance.className='reader-setting-wide reader-advanced';
    moreAppearance.innerHTML='<summary>Advanced typography</summary><div class="reader-settings-grid"></div>';
    for(const key of ['width','letter','word','align','indent']){const item=appearanceFields.querySelector('[data-rp="'+key+'"]')?.closest('label');if(item)moreAppearance.lastElementChild.append(item);}
    appearanceFields.append(moreAppearance);
    appearanceFields.addEventListener('click',event=>{
      const name=event.target.closest('[data-rp-preset]')?.dataset.rpPreset;
      const choices={comfortable:{size:22,line:1.8,margin:16,gap:kind==='bible'?.45:1.1},compact:{size:19,line:1.5,margin:10,gap:.4},large:{size:28,line:2,margin:12,gap:kind==='bible'?.6:1.2}};
      if(choices[name])setAppearance(kind,choices[name]);
    });
    appearanceHost.appendChild(appearanceFields);appearanceHost.classList.add('reader-appearance-host');
    const size=kind==='bible'?root.querySelector('#bible-font-size'):appearanceFields.querySelector('[data-rp="size"]');
    const line=kind==='bible'?root.querySelector('#bible-line-spacing'):appearanceFields.querySelector('[data-rp="line"]');
    const theme=kind==='bible'?root.querySelector('#bible-theme-mode'):appearanceFields.querySelector('[data-rp="theme"]');
    if(size)selectOptions(size,Array.from({length:19},(_,i)=>[i+16,(i+16)+' px']),appearance(kind).size);
    if(line)selectOptions(line,[1.35,1.5,1.6,1.8,2,2.1,2.2,2.4].map(n=>[n,String(n)]),appearance(kind).line);
    if(theme)selectOptions(theme,[['follow','Match Steward'],['light','Day'],['warm','Warm paper'],['sepia','Sepia'],['dark','Night']],appearance(kind).theme);
    const query=s=>controls.querySelector(s),button=name=>query('[data-ra="'+name+'"]');
    const settings=query('.reader-audio-options'),voiceSelect=query('[data-ra-pref="voice"]'),filter=query('[data-ra-filter]'),search=query('[data-ra-search]');
    const progress=query('.reader-audio-progress'),seek=query('[data-ra-seek]'),status=query('[data-ra-status]');
    let draggingSeek=false;
    seek.addEventListener('pointerdown',()=>{draggingSeek=true;});
    for(const name of ['pointerup','pointercancel','blur'])seek.addEventListener(name,()=>{draggingSeek=false;});
    function voices(force=false) {
      const all=audio.voices(),wanted=audio.snapshot().prefs.voice,region=filter.value.toLowerCase(),term=search.value.trim().toLowerCase();
      const signature=all.map(audio.voiceKey).join('\n')+'|'+wanted+'|'+region+'|'+term;
      if(!force&&signature===voiceSignature)return;voiceSignature=signature;
      const shown=all.filter(v=>{
        const lang=String(v.lang).replace(/_/g,'-').toLowerCase();
        return (region==='all'||(region==='en'?/^en(?:-|$)/.test(lang):lang===region))&&(!term||(v.name+' '+v.lang).toLowerCase().includes(term));
      });
      const choices=[['','Automatic - Michael (US male) preferred'],...shown.map(v=>[audio.voiceKey(v),v.name+' ('+v.lang+')'])];
      if(wanted&&!shown.some(v=>audio.voiceKey(v)===wanted)) {
        const selected=all.find(v=>audio.voiceKey(v)===wanted);
        choices.push([wanted,selected?selected.name+' ('+selected.lang+') - current voice':'Previously selected voice - unavailable']);
      }
      selectOptions(voiceSelect,choices,wanted);
      query('[data-ra-voice-count]').textContent=shown.length+' matching / '+all.length+' on-device voices. '+
        (shown.length?'The accent filter narrows the menu; choose a voice to change playback.':'No installed voice matches this filter. Choose another accent or install a voice pack.');
    }
    function refreshAppearance() {
      const p=appearance(kind),themeName=resolvedTheme(p);
      root.dataset.readerTheme=themeName;root.dataset.readingLayout=p.layout;root.dataset.readingIndent=String(p.indent);
      const values={font:fonts[p.font],size:p.size+'px',line:String(p.line),gap:p.gap+'em',margin:p.margin+'px',width:p.width+'ch',letter:p.letter+'em',word:p.word+'em',align:p.align};
      for(const [name,value]of Object.entries(values))root.style.setProperty('--reading-'+name,value);
      root.style.setProperty('--reader-font-size',p.size+'px');root.style.setProperty('--reader-line-spacing',String(p.line));root.style.setProperty('--book-font-size',p.size+'px');
      if(size)size.value=String(p.size);if(line)line.value=String(p.line);if(theme)theme.value=p.theme;
      for(const input of appearanceFields.querySelectorAll('[data-rp]')) {
        const name=input.dataset.rp;if(input.type==='checkbox')input.checked=p[name];else input.value=String(p[name]);input.disabled=pdf;
      }
      for(const out of appearanceFields.querySelectorAll('[data-rp-output]')){
        const name=out.dataset.rpOutput;out.value=p[name]+(name==='margin'?' px':name==='width'?' ch':' em');
      }
      const toggle=root.querySelector(kind==='bible'?'[data-bible-action="theme"]':'[data-reader-action="theme"]');
      if(toggle){toggle.textContent=themeName==='dark'?'Day':'Night';toggle.setAttribute('aria-label',themeName==='dark'?'Switch reader to day':'Switch reader to night');}
      root.dataset.readerFormat=pdf?'pdf':'text';
    }
    function sourceForPlay() {
      if(!source)return null;
      const planned=query('[data-ra-scope]').value==='passage'&&source.blocks.some(b=>b.selected);
      return {...source,owner:kind,id:source.id+(planned?':planned':':displayed'),
        mediaTitle:kind==='bible'&&!planned?(source.mediaChapterTitle||source.mediaTitle):source.mediaTitle,
        blocks:planned?source.blocks.filter(b=>b.selected):source.blocks};
    }
    function update(s) {
      const own=s.owner===kind,active=own&&['playing','buffering'].includes(s.state),hasText=Boolean(source?.blocks?.length),natural=Boolean(s.voice?.key.startsWith('kokoro:'));
      button('play').textContent=active?'Pause':own&&s.state==='paused'?'Resume':'Listen';
      button('play').setAttribute('aria-label',active?'Pause narration':own&&s.state==='paused'?'Resume narration':'Read aloud');
      button('play').disabled=!s.supported||!hasText||(!s.voice&&!active);
      button('continue-outside').hidden=!(own&&!s.preview&&s.buffer?.pocket&&s.buffer?.exactTime&&['playing','paused'].includes(s.state));
      button('stop').disabled=!own||!['playing','paused','buffering','preparing','ready'].includes(s.state);
      for(const name of ['back','forward','previous','next','restart'])button(name).disabled=!own||!s.total||s.preview;
      button('back').textContent='Back '+(natural?'':'~')+s.prefs.skip+'s';button('forward').textContent='Forward '+(natural?'':'~')+s.prefs.skip+'s';
      button('back').setAttribute('aria-label','Back '+(natural?'':'approximately ')+s.prefs.skip+' seconds');button('forward').setAttribute('aria-label','Forward '+(natural?'':'approximately ')+s.prefs.skip+' seconds');
      button('preview').disabled=!s.supported||!s.voice;
      button('preview').textContent=own&&s.preview&&['playing','buffering','preparing','paused'].includes(s.state)?'Stop preview':'Preview voice';
      button('voice-quick').disabled=!hasText;
      button('selection').disabled=!hasText||!s.supported||!s.voice;
      button('previous').textContent=kind==='bible'?'Previous verse':'Previous paragraph';button('next').textContent=kind==='bible'?'Next verse':'Next paragraph';
      const fallback=!s.supported?'Read Aloud is not supported in this browser. Reading settings still work.':
        !hasText?unavailable:!s.voice?(s.prefs.voice?'Selected voice unavailable. Open Voice & playback to choose another.':'No on-device English voice yet. Open Voice & playback, then Refresh voices or install a voice pack.'):
        'Ready - '+s.voice.name+' ('+s.voice.lang+'). Reading checkmarks stay manual.';
      const text=own&&s.message?s.message:fallback;
      controls.dataset.audioAlert=String((own&&['error','buffering','preparing','ended'].includes(s.state))||(!s.voice&&hasText)||own&&/sleep timer finished/i.test(s.message||''));
      controls.dataset.hasText=String(hasText);
      if(status.textContent!==text)status.textContent=text;
      progress.hidden=!own||!s.total||s.preview;
      if(own&&s.total&&!s.preview){
        if(!draggingSeek)seek.value=String(Math.round(s.percent));
        query('[data-ra-position]').textContent=Math.round(s.percent)+'% · '+(s.buffer?.exactTime?'':'~')+formatTime(s.remaining)+' remaining'+
          (s.sleepRemaining?' - sleep in ~'+formatTime(s.sleepRemaining/1000):s.prefs.sleep===-1?' - stop at end of section':'');
        seek.setAttribute('aria-valuetext',Math.round(s.percent)+' percent'+(s.buffer?.exactTime?' of audio':', approximate'));
      }
      for(const input of controls.querySelectorAll('[data-ra-pref]')){
        const name=input.dataset.raPref;
        if(document.activeElement!==input){if(input.type==='checkbox')input.checked=s.prefs[name];else if(name!=='voice')input.value=String(s.prefs[name]);}
      }
      for(const out of controls.querySelectorAll('[data-ra-output]')){
        const name=out.dataset.raOutput,value=s.prefs[name];out.value=name==='volume'?Math.round(value*100)+'%':name==='pauseMs'?value+' ms':Number(value).toFixed(2)+(name==='rate'?'x':'');
      }
      query('[data-ra-pref="pitch"]').disabled=natural;
      query('[data-ra-pref="backend"]').disabled=!natural;
      button('prepare').disabled=!natural||!hasText||(own&&s.state==='preparing');
      button('cancel-prepare').hidden=!(own&&s.state==='preparing');
      const follow=kind==='book'?s.prefs.bookFollow:s.prefs.follow;
      button('follow').disabled=!follow||!own;
      if(kind==='book')button('follow').hidden=!(follow&&own&&!s.preview&&s.followSuppressed&&['playing','paused','buffering'].includes(s.state));
      const prep=query('[data-ra-prepared-progress]');prep.hidden=!(own&&s.buffer);prep.value=own?s.buffer?.progress||0:0;
      const buf=own?s.buffer:null,bufText=buf?(buf.preparing?'Prepared '+buf.progress+'% of this reading. No autoplay.':buf.pocket?'Pocket track ready: lock the screen or use your earphones.':buf.prepared?'This reading is prepared.':Math.round(buf.buffered)+' seconds of audio ready ahead.'):'Use Listen now or prepare the reading first.';
      if(query('[data-ra-buffer-status]').textContent!==bufText)query('[data-ra-buffer-status]').textContent=bufText;
      query('[data-ra-performance]').textContent=buf?('Engine: '+buf.backend+'. '+(buf.slow?'Generation is slower than playback on this device. Prepare first or explicitly choose a device voice.':buf.generated>1?'Preparing upcoming speech while you listen.':'Performance is measured locally; nothing is reported.')):'';
      voices();
    }
    controls.addEventListener('click',event=>{
      const action=event.target.closest('[data-ra]')?.dataset.ra;if(!action)return;
      const s=audio.snapshot(),own=s.owner===kind;
      if(action==='play'){
        if(own&&['playing','buffering'].includes(s.state)){audio.pause();return;}
        if(own&&['paused','ready'].includes(s.state)){audio.resume();return;}
        const data=sourceForPlay();if(data)audio.play(data);return;
      }
      if(action==='continue-outside'){if(audio.detach(kind)){closeSettings(false);if(kind==='bible')window.StewardBible?.leaveForListening?.();else window.StewardLocalReader?.close?.({keepAudio:true});}return;}
      if(action==='stop'){if(own)audio.stop();return;}
      if(action==='prepare'){const data=sourceForPlay();if(data)audio.prepareReading(data);return;}
      if(action==='cancel-prepare'){if(own)audio.pause('Preparation cancelled. Completed audio is kept temporarily.');return;}
      if(action==='follow'){audio.resumeFollowing();return;}
      if(action==='voice-quick'||action==='saved-voice-help'){openSettings('voice');return;}
      if(action==='prepare-quick'){if(own&&s.preview)audio.stopOwner(kind);selectSettings('saved');return;}
      if(action==='preview'){if(own&&s.preview&&['playing','buffering','preparing','paused'].includes(s.state))audio.stopOwner(kind);else audio.preview(kind);return;}
      if(action==='voices'){audio.refreshVoices();voices(true);return;}
      if(action==='reset'){audio.stop();audio.setPreferences({...audio.defaults});return;}
      if(action==='selection'){
        if(!source)return;
        const selection=window.getSelection?.();
        const inReader=selection?.rangeCount&&content.contains(selection.anchorNode)&&content.contains(selection.focusNode);
        const text=(inReader?selection.toString().trim():'')||selectedText;
        if(!source||!text){
          status.textContent='Select text inside this reader first, then choose Read selected text.';return;
        }
        if(text.length>20000){status.textContent='Select a shorter passage (up to 20,000 characters).';return;}
        audio.play({owner:kind,id:source.id+':selection',remember:false,blocks:[{text,label:'Selected text'}]});return;
      }
      if(!own)return;
      if(action==='back'||action==='forward')audio.skip(s.prefs.skip*(action==='back'?-1:1));
      if(action==='previous'||action==='next')audio.skipSegment(action==='previous'?-1:1);
      if(action==='restart')audio.restart();
    });
    button('selection').addEventListener('pointerdown',event=>event.preventDefault());
    controls.addEventListener('change',event=>{
      const input=event.target,key=input.dataset.raPref;
      if(key){audio.setPreferences({[key]:input.type==='checkbox'?input.checked:['voice','style','backend'].includes(key)?input.value:Number(input.value)});return;}
      if(input===filter){voices(true);return;}
      if(input===seek){draggingSeek=false;if(audio.snapshot().owner===kind)audio.seekPercent(Number(input.value));return;}
      if(input.hasAttribute('data-ra-scope')){audio.stopOwner(kind);update(audio.snapshot());savedUI?.refresh();}
    });
    controls.addEventListener('input',event=>{
      if(event.target===search){voices(true);return;}
      const key=event.target.dataset.raPref,out=key?query('[data-ra-output="'+key+'"]'):null;
      if(out){const v=Number(event.target.value);out.value=key==='volume'?Math.round(v*100)+'%':key==='pauseMs'?v+' ms':v.toFixed(2)+(key==='rate'?'x':'');}
    });
    appearanceFields.addEventListener('input',event=>{
      const input=event.target,key=input.dataset.rp;if(!key)return;
      setAppearance(kind,{[key]:input.type==='checkbox'?input.checked:['font','align','theme','layout'].includes(key)?input.value:Number(input.value)});
    });
    appearanceFields.addEventListener('change',event=>{
      const input=event.target,key=input.dataset.rp;if(!key||input.type==='range')return;
      setAppearance(kind,{[key]:input.type==='checkbox'?input.checked:['font','align','theme','layout'].includes(key)?input.value:Number(input.value)});
    });
    appearanceFields.addEventListener('click',event=>{
      const action=event.target.closest('[data-rp-action]')?.dataset.rpAction;
      if(action==='reset')setAppearance(kind,{},true);
      if(action==='both'){setAppearance(kind==='bible'?'book':'bible',appearance(kind));status.textContent='Appearance copied to both readers on this device.';}
    });
    // Appearance and voice controls share a modal sheet; opening it never resizes text.
    const api={kind,refreshAppearance,sourceForPlay,
      closeVoice:()=>{settings.open=false;},
      toggleAppearance:()=>{settings.open=false;appearanceHost.hidden=!appearanceHost.hidden;
        root.querySelector('[aria-controls="'+appearanceHost.id+'"]')?.setAttribute('aria-expanded',String(!appearanceHost.hidden));},
      clear:(reason='Open a readable passage to listen.',format='text',{keepAudio=false}={})=>{
        closeSettings(false);selectedText='';
        if(!keepAudio||!audio.snapshot().detached)audio.stopOwner(kind);source=null;unavailable=reason;pdf=format==='pdf';refreshAppearance();update(audio.snapshot());savedUI?.refresh();
      },
      setContent:data=>{
        content.dataset.narrationScroll='false';
        selectedText='';audio.stopOwner(kind);source={...data,blocks:(data.blocks||[]).filter(b=>String(b.text||'').trim())};pdf=false;
        const hasSelection=source.blocks.some(b=>b.selected);query('[data-ra-scope-label]').hidden=!hasSelection;
        query('[data-ra-scope]').value=hasSelection?'passage':'all';refreshAppearance();update(audio.snapshot());savedUI?.refresh();
      }
    };
    window.StewardNeuralSpeech?.mount(controls);
    savedUI=window.StewardSavedAudioUI?.mount({controls,kind,getSource:sourceForPlay});
    for(const name of ['wheel','touchstart','pointerdown','keydown'])content.addEventListener(name,()=>{
      content.dataset.narrationScroll='false';audio.userScrolled(kind);
    },{passive:true});
    views.add(api);refreshAppearance();audio.subscribe(update);
    // Native modal sheet: all settings are behind one gear, never in the reading flow.
    const gear=root.querySelector(kind==='bible'?'[data-bible-action="reading-options"]':'[data-reader-action="appearance"]');
    const sheet=document.createElement('dialog');sheet.id=prefix+'-settings';sheet.className='reader-settings-dialog';
    sheet.setAttribute('aria-labelledby',prefix+'-settings-title');
    sheet.innerHTML='<header class="reader-settings-heading"><h2 id="'+prefix+'-settings-title">Reader settings</h2><button type="button" data-reader-settings-close autofocus>Done</button></header>'+
      '<div class="reader-settings-switch" role="group" aria-label="Reader settings category"><button type="button" data-reader-settings-tab="appearance" aria-pressed="true">Appearance</button><button type="button" data-reader-settings-tab="voice" aria-pressed="false">Playback</button><button type="button" data-reader-settings-tab="saved" aria-pressed="false">Saved audio</button></div><div class="reader-settings-body"></div>';
    controls.appendChild(sheet);
    const sheetBody=sheet.querySelector('.reader-settings-body');
    const savedPanel=document.createElement('section');savedPanel.id=prefix+'-saved-settings';savedPanel.className='reader-saved-panel';savedPanel.hidden=true;
    const scroll=settings.querySelector('.reader-settings-scroll'),grid=scroll.querySelector('.reader-settings-grid');
    const card=scroll.querySelector('.reader-saved-card'),prepCard=scroll.querySelector('.reader-preparation-card');
    if(card)savedPanel.append(card);
    if(prepCard){const extra=document.createElement('details');extra.className='reader-advanced';extra.innerHTML='<summary>Temporary reading preparation</summary>';extra.append(prepCard);savedPanel.append(extra);}
    const quickVoice=document.createElement('section');quickVoice.className='reader-voice-quick';quickVoice.setAttribute('aria-label','Narration voice and preparation');
    const voiceLabel=voiceSelect.closest('label');if(voiceLabel)quickVoice.append(voiceLabel);
    const quickActions=document.createElement('div');quickActions.className='reader-secondary-actions';
    const quickPrepare=document.createElement('button');quickPrepare.type='button';quickPrepare.dataset.ra='prepare-quick';quickPrepare.textContent='Prepare & save audio';
    quickActions.append(button('preview'),quickPrepare);quickVoice.append(quickActions);scroll.prepend(quickVoice);
    const voiceDetails=document.createElement('details');voiceDetails.className='reader-advanced reader-more-voices';voiceDetails.innerHTML='<summary>More voices and downloads</summary><div class="reader-settings-grid"></div>';
    const voiceGrid=voiceDetails.lastElementChild;
    for(const selector of ['[data-ra-filter]','[data-ra-search]']){const field=grid.querySelector(selector)?.closest('label');if(field)voiceGrid.append(field);}
    const count=grid.querySelector('[data-ra-voice-count]');if(count)voiceGrid.append(count);
    const pack=scroll.querySelector('.reader-neural-card');if(pack)voiceDetails.append(pack);
    const advanced=document.createElement('details');advanced.className='reader-advanced';advanced.innerHTML='<summary>Advanced playback controls</summary><div class="reader-settings-grid"></div><div class="reader-secondary-actions"></div>';
    for(const key of ['pitch','pauseMs','highlight','remember','backend','style','pocket','autoNext','bibleAutoNext','smartRewind','bookFollow','follow']){const field=grid.querySelector('[data-ra-pref="'+key+'"]')?.closest('label');if(field)advanced.children[1].append(field);}
    for(const key of ['previous','next','restart','selection','reset','follow','voices']){const node=button(key);if(node)(key==='voices'?voiceDetails:advanced.lastElementChild).append(node);}
    scroll.append(voiceDetails,advanced);
    sheetBody.append(appearanceHost,settings,savedPanel);
    settings.id=prefix+'-voice-settings';settings.open=true;settings.hidden=true;
    appearanceHost.hidden=false;
    if(kind==='book'){const card=controls.querySelector('[data-whole-card]');if(card){const wrapper=document.createElement('details');wrapper.className='reader-advanced reader-whole-options';wrapper.innerHTML='<summary>Whole-book recording options</summary>';card.before(wrapper);wrapper.append(card);const shortcut=document.createElement('button');shortcut.type='button';shortcut.className='reader-audiobook-shortcut';shortcut.textContent='Audiobook preparation';shortcut.onclick=()=>{const id=source?.catalog?.bookId;if(id)window.StewardSavedAudioUI?.openAudiobook?.(id);};wrapper.before(shortcut);const sync=()=>{shortcut.hidden=!source?.catalog?.bookId;};audio.subscribe(sync);window.addEventListener('steward:whole-audio',sync);}button('follow').textContent='Recenter';button('follow').classList.add('reader-recenter');progress.append(button('follow'));}
    else settings.querySelector('.reader-settings-scroll').prepend(progress);
    if(kind==='bible'){
      // Keep book/chapter navigation visible, but place translation and availability with settings.
      const translation=root.querySelector('.bible-translation-slot');
      if(translation){translation.classList.add('reader-setting-wide');appearanceHost.prepend(translation);}
      const saved=root.querySelector('#bible-bookmarks');if(saved)appearanceHost.appendChild(saved);
      const availability=root.querySelector('#bible-reader-status');if(availability)appearanceHost.appendChild(availability);
    }
    root.dataset.readerSettings='compact';
    if(gear){
      gear.classList.add('reader-settings-gear');gear.setAttribute('aria-label','Reader settings');
      gear.setAttribute('title','Reader settings');gear.setAttribute('aria-haspopup','dialog');
      gear.setAttribute('aria-controls',sheet.id);gear.setAttribute('aria-expanded','false');
      gear.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 3-.5 2a7 7 0 0 0-1.5.9l-2-.6-2 3.4L5 10.2a7 7 0 0 0 0 1.8l-1.5 1.5 2 3.4 2-.6a7 7 0 0 0 1.5.9l.5 2h4l.5-2a7 7 0 0 0 1.5-.9l2 .6 2-3.4L18 12a7 7 0 0 0 0-1.8l1.5-1.5-2-3.4-2 .6a7 7 0 0 0-1.5-.9l-.5-2z"/><circle cx="11.5" cy="11.1" r="3"/></svg>';
    }
    let activeSettings='appearance';
    function selectSettings(section){
      activeSettings=['appearance','voice','saved'].includes(section)?section:'appearance';
      appearanceHost.hidden=activeSettings!=='appearance';settings.hidden=activeSettings!=='voice';savedPanel.hidden=activeSettings!=='saved';settings.open=true;
      for(const tab of sheet.querySelectorAll('[data-reader-settings-tab]')){
        tab.setAttribute('aria-pressed',String(tab.dataset.readerSettingsTab===activeSettings));
        tab.setAttribute('aria-controls',tab.dataset.readerSettingsTab==='voice'?settings.id:tab.dataset.readerSettingsTab==='saved'?savedPanel.id:appearanceHost.id);
      }
      sheetBody.scrollTop=0;voices(true);refreshAppearance();
    }
    function openSettings(section=activeSettings){
      const selection=window.getSelection?.();
      if(source&&selection?.rangeCount&&content.contains(selection.anchorNode)&&content.contains(selection.focusNode))selectedText=selection.toString().trim().slice(0,20001);
      selectSettings(section);
      if(!sheet.open){sheet.showModal();gear?.setAttribute('aria-expanded','true');}
    }
    function closeSettings(restoreFocus=true){
      if(!sheet.open)return;
      const listening=audio.snapshot();if(listening.owner===kind&&listening.preview)audio.stopOwner(kind);
      for(const details of sheet.querySelectorAll('details.reader-advanced[open]'))details.open=false;
      sheet.close();gear?.setAttribute('aria-expanded','false');
      if(restoreFocus&&gear?.isConnected)gear.focus({preventScroll:true});
    }
    sheet.addEventListener('click',event=>{
      if(event.target.closest('[data-reader-settings-close]')){closeSettings();return;}
      const tab=event.target.closest('[data-reader-settings-tab]');if(tab)selectSettings(tab.dataset.readerSettingsTab);
      if(event.target===sheet){const b=sheet.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)closeSettings();}
    });
    sheet.addEventListener('cancel',event=>{event.preventDefault();event.stopPropagation();closeSettings();});
    sheet.addEventListener('close',()=>gear?.setAttribute('aria-expanded','false'));
    const toggleSettings=()=>sheet.open?closeSettings():openSettings();
    api.toggleSettings=toggleSettings;api.toggleAppearance=toggleSettings;api.openSettings=openSettings;api.closeSettings=closeSettings;
    api.closeVoice=()=>closeSettings();
    return api;
  }
  window.addEventListener?.('steward:appearance-changed',()=>{
    setAppearance('bible',{theme:'follow'});
    for(const view of views)view.refreshAppearance();
  });
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',()=>{for(const view of views)view.refreshAppearance();});
  window.StewardReaderTools=Object.freeze({mount,appearance,setAppearance});
})();
