from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
assert json.loads((root/'release.json').read_text())['version']==38
def edit(name,old,new,count=1):
 p=root/name;s=p.read_text();assert s.count(old)==count,(name,s.count(old),old[:90]);p.write_text(s.replace(old,new))
edit('reader-tools.js',"let source=null,unavailable='Open a readable passage to listen.',pdf=false,voiceSignature='';", "let source=null,unavailable='Open a readable passage to listen.',pdf=false,voiceSignature='',selectedText='';")
edit('reader-tools.js',"      const text=own&&s.message?s.message:fallback;", "      const text=own&&s.message?s.message:fallback;\n      controls.dataset.audioAlert=String((own&&s.state==='error')||(!s.voice&&hasText)||(own&&s.message.startsWith('Preparing')));")
edit('reader-tools.js',"        const selection=window.getSelection?.(),text=selection?.toString().trim();\n        if(!selection?.rangeCount||!text||!content.contains(selection.anchorNode)||!content.contains(selection.focusNode)){", "        const selection=window.getSelection?.();\n        const inReader=selection?.rangeCount&&content.contains(selection.anchorNode)&&content.contains(selection.focusNode);\n        const text=(inReader?selection.toString().trim():'')||selectedText;\n        if(!source||!text){")
edit('reader-tools.js',"    settings.addEventListener('toggle',()=>{\n      if(settings.open){appearanceHost.hidden=true;root.querySelector('[aria-controls=\"'+appearanceHost.id+'\"]')?.setAttribute('aria-expanded','false');voices(true);}\n    });", "    // Appearance and voice controls share a modal sheet; opening it never resizes text.")
edit('reader-tools.js',"        audio.stopOwner(kind);source=null;unavailable=reason;pdf=format==='pdf';refreshAppearance();update(audio.snapshot());", "        closeSettings(false);selectedText='';\n        audio.stopOwner(kind);source=null;unavailable=reason;pdf=format==='pdf';refreshAppearance();update(audio.snapshot());")
edit('reader-tools.js',"        audio.stopOwner(kind);source={...data,blocks:(data.blocks||[]).filter(b=>String(b.text||'').trim())};pdf=false;", "        selectedText='';audio.stopOwner(kind);source={...data,blocks:(data.blocks||[]).filter(b=>String(b.text||'').trim())};pdf=false;")
old='''    // The surrounding app controls visibility; mounting never begins narration.
    if(ownAppearance)root.querySelector('[data-reader-action="appearance"]')?.setAttribute('aria-controls',appearanceHost.id);
    return api;'''
new='''    // Native modal sheet: all settings are behind one gear, never in the reading flow.
    const gear=root.querySelector(kind==='bible'?'[data-bible-action="reading-options"]':'[data-reader-action="appearance"]');
    const sheet=document.createElement('dialog');sheet.id=prefix+'-settings';sheet.className='reader-settings-dialog';
    sheet.setAttribute('aria-labelledby',prefix+'-settings-title');
    sheet.innerHTML='<header class="reader-settings-heading"><h2 id="'+prefix+'-settings-title">Reader settings</h2><button type="button" data-reader-settings-close autofocus>Done</button></header>'+
      '<div class="reader-settings-switch" role="group" aria-label="Reader settings category"><button type="button" data-reader-settings-tab="appearance" aria-pressed="true">Appearance</button><button type="button" data-reader-settings-tab="voice" aria-pressed="false">Voice &amp; playback</button></div><div class="reader-settings-body"></div>';
    controls.appendChild(sheet);
    const sheetBody=sheet.querySelector('.reader-settings-body');
    sheetBody.append(appearanceHost,settings);
    settings.id=prefix+'-voice-settings';settings.open=true;settings.hidden=true;
    appearanceHost.hidden=false;
    settings.querySelector('.reader-settings-scroll').prepend(progress);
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
      activeSettings=section==='voice'?'voice':'appearance';
      appearanceHost.hidden=activeSettings!=='appearance';settings.hidden=activeSettings!=='voice';settings.open=true;
      for(const tab of sheet.querySelectorAll('[data-reader-settings-tab]')){
        tab.setAttribute('aria-pressed',String(tab.dataset.readerSettingsTab===activeSettings));
        tab.setAttribute('aria-controls',tab.dataset.readerSettingsTab==='voice'?settings.id:appearanceHost.id);
      }
      sheetBody.scrollTop=0;voices(true);refreshAppearance();
    }
    function openSettings(section=activeSettings){
      const selection=window.getSelection?.();
      if(selection?.rangeCount&&content.contains(selection.anchorNode)&&content.contains(selection.focusNode))selectedText=selection.toString().trim().slice(0,20001);
      selectSettings(section);
      if(!sheet.open){sheet.showModal();gear?.setAttribute('aria-expanded','true');}
    }
    function closeSettings(restoreFocus=true){
      if(!sheet.open)return;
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
    return api;'''
edit('reader-tools.js',old,new)
edit('bible-reader.js','    if(a==="reading-options"){readerTools?.closeVoice();', '    if(a==="reading-options"){\n      if(readerTools?.toggleSettings){readerTools.toggleSettings();return;}\n      readerTools?.closeVoice();')
p=root/'reader-tools.css'
p.write_text(p.read_text()+'''
/* v38: one gear opens settings without consuming the reading viewport. */
.reader-settings-dialog{padding:0;inset:0;width:min(620px,calc(100vw - 24px));max-width:620px;max-height:85dvh;margin:auto;border:1px solid var(--rt-line);border-radius:18px;background:var(--rt-bg);color:var(--rt-ink);box-shadow:0 20px 75px #0006;font:14px/1.5 system-ui,-apple-system,sans-serif;overflow:hidden}
.reader-settings-dialog[open]{display:flex;flex-direction:column}
.reader-settings-dialog:not([open]){display:none!important}
.reader-settings-dialog::backdrop{background:#0007}
.reader-settings-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--rt-line);flex:none}
.reader-settings-heading h2{font:650 17px/1.4 system-ui,sans-serif;margin:0;color:var(--rt-ink)}
.reader-settings-heading button{min-width:64px}
.reader-settings-switch{display:flex;gap:8px;padding:10px 16px;flex:none}
.reader-settings-switch button{flex:1;font-size:13px}
.reader-settings-switch button[aria-pressed="true"]{background:var(--rt-accent);color:var(--rt-bg)}
.reader-settings-body{overflow:auto;overscroll-behavior:contain;min-height:0;padding:0 16px 16px;scrollbar-gutter:stable}
.reader-settings-dialog .reader-appearance-host,.books-reader-dialog .reader-settings-dialog .reader-appearance-host{padding:0;max-height:none;overflow:visible;border:0}
.reader-settings-dialog .reader-settings-scroll{max-height:none;overflow:visible;padding:0}
.reader-settings-dialog .reader-audio-options>summary{display:none}
.reader-settings-dialog [hidden]{display:none!important}
.reader-settings-dialog .reader-settings-grid select,.reader-settings-dialog input{font-size:16px}
.reader-settings-dialog .bible-translation-slot{width:100%;padding-block:8px}
.reader-settings-dialog .bible-translation-slot label{display:block;font-size:12px;color:var(--rt-muted);font-weight:650;margin-bottom:5px}
.reader-settings-dialog .bible-translation-slot select{width:100%;min-height:44px;border:1px solid var(--rt-line);border-radius:8px;background:var(--rt-bg);color:var(--rt-ink);font:inherit;padding:8px}
.reader-settings-gear{display:inline-flex;align-items:center;justify-content:center;width:44px;min-width:44px;height:44px;padding:0!important;flex:none}
[data-reader-settings="compact"] .books-reader-actions :is([data-reader-action="smaller"],[data-reader-action="larger"],[data-reader-action="theme"]),[data-reader-settings="compact"] [data-bible-action="theme"]{display:none}
[data-reader-settings="compact"] .books-reader-top{display:flex;flex-wrap:nowrap;align-items:center;gap:10px;padding:10px 12px}
[data-reader-settings="compact"] .books-reader-title{flex:1;min-width:0}
[data-reader-settings="compact"] .books-reader-title strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:17px}
[data-reader-settings="compact"] .books-reader-title small{display:none}
[data-reader-settings="compact"] .books-reader-actions{flex:none;display:flex;width:auto;margin:0;gap:6px}
[data-reader-settings="compact"] .reader-tools{padding-block:5px}
.reader-tools[data-audio-alert="false"]>[data-ra-status]{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
#screen-bible [data-reader-settings="compact"]>.bible-reader-tools{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);padding-block:6px}
#screen-bible [data-reader-settings="compact"] .bible-dialog-bar{padding-block:4px;align-items:center}
#screen-bible [data-reader-settings="compact"] .bible-dialog-bar h1{font-size:25px}
#screen-bible [data-reader-settings="compact"] .bible-dialog-bar .worship-eyebrow{display:none}
#screen-bible [data-reader-settings="compact"] .bible-dialog-actions{flex-wrap:nowrap;gap:5px}
#screen-bible [data-reader-settings="compact"] .bible-dialog-actions button{min-height:44px}
#screen-bible [data-reader-settings="compact"] .bible-dialog-actions .bible-return-button{padding-inline:8px;font-size:11px}
#screen-bible [data-reader-settings="compact"] .bible-text{padding-block:12px 20px}
#screen-bible [data-reader-settings="compact"] .bible-reading-header{margin-bottom:12px}
#screen-bible .reading-focus .reader-settings-dialog .bible-reading-options{display:flex}
#screen-bible .reading-focus .reader-settings-dialog .reader-audio-options{display:block}
#screen-bible .reading-focus .reader-settings-dialog #bible-bookmarks:not([hidden]){display:block}
#screen-bible .reading-focus .reader-settings-dialog #bible-reader-status{display:block}
@media(max-width:600px){
 .reader-settings-dialog{inset:auto 0 0;width:100%;max-width:none;max-height:82dvh;margin:0;border-radius:18px 18px 0 0;padding-bottom:env(safe-area-inset-bottom)}
 .reader-settings-body{padding-inline:12px}
 .reader-settings-heading,.reader-settings-switch{padding-inline:12px}
 [data-reader-settings="compact"] .books-reader-title #local-reader-subtitle{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #screen-bible [data-reader-settings="compact"] .bible-dialog-actions{gap:4px}
}
''')
p=root/'release.json';r=json.loads(p.read_text());r['history'][0]['title']='Natural voice repair and more room to read';r['history'][0]['changes'].append('Hide appearance and voice settings behind a small gear in a separate panel; keep the mobile reading area large and playback compact.');p.write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
p=root/'READING-AND-LISTENING.md';s=p.read_text().replace('Choose **Aa** in either reader.','Choose the **gear icon** in either reader, then **Appearance**.').replace('In **Voice & playback settings**,','In **gear > Voice & playback**,');s+='\n## Compact reader settings\n\nThe gear opens a separate settings sheet with Appearance and Voice & playback sections. Settings are closed when a reader opens and do not reduce the underlying text area. Done, Escape or a tap outside closes the sheet and returns focus to the gear. Voice selection, speed, margins, fonts and all existing preferences are preserved. Book/chapter navigation and a compact playback row remain visible. Translation selection is inside Appearance.\n';p.write_text(s)
print('Applied compact gear settings; no cloud or voice-cache changes.')
