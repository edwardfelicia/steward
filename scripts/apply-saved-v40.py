"""Temporary scoped integration: approved saved-narration release. Remove before merge."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
def edit(file,old,new,count=1):
 p=root/file;s=p.read_text();n=s.count(old)
 if n!=count:raise RuntimeError(f'{file}: expected {count}, got {n}: {old[:95]}')
 p.write_text(s.replace(old,new))
assert json.loads((root/'release.json').read_text())['version']==39
edit('reader-buffered.js',"let starting=false,startedOnce=false,bytes=0,feedback='',feedbackUntil=0;","let starting=false,startedOnce=false,bytes=0,feedback='',feedbackUntil=0,restoring=false,saved=false;")
edit('reader-buffered.js',"prepared:!!session&&count===session.chunks.length,preparing,generated,underruns,bytes,backend,","prepared:!!session&&count===session.chunks.length,preparing,generated,underruns,bytes,backend,saved,restoring,")
edit('reader-buffered.js',"session=null;active=spare=null;bytes=0;index=offset=0;", "session=null;active=spare=null;bytes=0;index=offset=0;restoring=saved=false;")
edit('reader-buffered.js',"c.url=null;c.bytes=0;", "c.url=null;c.blob=null;c.bytes=0;")
edit('reader-buffered.js',"if(busy||!session||(!wanted&&!preparing))return;", "if(busy||restoring||!session||(!wanted&&!preparing))return;")
edit('reader-buffered.js',"c.duration=duration;c.bytes=blob.size;c.url=URL.createObjectURL(blob);", "c.duration=duration;c.bytes=blob.size;c.blob=blob;c.url=URL.createObjectURL(blob);")
edit('reader-buffered.js'," }else{settings={...settings,...prefs};session.doc=doc;}\n if(prepareOnly){", """ }else{settings={...settings,...prefs};session.doc=doc;}
 if(!same&&window.StewardSavedAudio?.status().available&&!doc.preview&&doc.words.length<=MAX_PREPARE_WORDS){
  const token=epoch;restoring=true;wanted=!prepareOnly;preparing=prepareOnly;
  if(wanted)activate();setState(prepareOnly?'preparing':'buffering','Checking saved narration on this device...');
  window.StewardSavedAudio.load(doc,voice).then(record=>{
   if(token!==epoch||!session)return;
   restoring=false;
   if(record){
    record.chunks.forEach((c,i)=>{const target=session.chunks[i];Object.assign(target,c);target.blob=record.blobs[i];target.url=URL.createObjectURL(target.blob);});
    bytes=record.bytes;saved=true;session.fullyPrepared=true;
    offset=clamp((word-session.chunks[index].start)/(session.chunks[index].end-session.chunks[index].start),0,1)*session.chunks[index].duration;
    if(preparing){preparing=false;setState('ready','Saved audio ready. Tap Listen when ready.');}
    else if(wanted){maybeStart();}else emit();
   }else if(preparing||wanted){start(doc,voice,prefs,{word,prepareOnly:preparing});}
  }).catch(error=>{if(token===epoch){restoring=false;fail(error.message||'Saved narration could not load. Remove its entry and try again.');}});
  return;
 }
 if(prepareOnly){""")
edit('reader-buffered.js',"function resume(){if(session)start(session.doc,session.voice,settings);}","function resume(){if(session){if(restoring){wanted=true;preparing=false;activate();setState('buffering','Opening saved narration...');}else start(session.doc,session.voice,settings);}}")
edit('reader-buffered.js',"function stop(){pause();setState('idle','Stopped. Prepared audio is temporary and is cleared when you leave this reading.');}","function stop(){pause();setState('idle',saved?'Stopped. Saved narration remains on this device.':'Stopped. Save prepared narration to keep it after leaving this reading.');}")
edit('reader-buffered.js',"window.StewardBufferedAudio=Object.freeze({chunksFor,", """function preparedData(){
 if(!session||!session.chunks.every(c=>c.blob)||preparing||restoring)return null;
 return {doc:session.doc,voice:session.voice,chunks:session.chunks.map(({start,end,segment,paragraphEnd,duration,blob})=>({start,end,segment,paragraphEnd,duration,blob}))};
}
window.StewardBufferedAudio=Object.freeze({preparedData,chunksFor,""")
edit('reader-audio.js',"const supported=Boolean((synth&&window.SpeechSynthesisUtterance)||window.StewardNeuralSpeech?.supported);", "const supported=Boolean((synth&&window.SpeechSynthesisUtterance)||window.StewardNeuralSpeech?.supported||buffered);")
edit('reader-audio.js',"...(window.StewardNeuralSpeech?.voices()||[])]", "...(window.StewardNeuralSpeech?.voices()||[]),...(window.StewardSavedAudio?.voices()||[])]")
edit('cloud-sync.js',"        user = nextUser;", "        user = nextUser;\n        window.__stewardNarrationOwner=nextUser?.uid||null;\n        if(window.dispatchEvent)window.dispatchEvent(new Event('steward:narration-owner'));")
edit('cloud-sync.js',"          committed=true;assertCurrent(uid);", "          committed=true;assertCurrent(uid);\n          try{await window.StewardSavedAudio?.purgeOwner(uid);}catch{bridge.notice('Cloud deletion succeeded, but local saved audio cleanup needs retry. Delete saved audio on this device.');}\n          assertCurrent(uid);")
edit('local-reader.js','readerTools.setContent({id:local.audioId+":"+index,blocks:', 'readerTools.setContent({id:local.audioId+":"+index,title:local.title+" - "+index,catalog:local.catalog,blocks:')
edit('local-reader.js','audioId:String(opts.fileId||', 'catalog:{bookId:String(opts.bookId||""),sessionId:String(opts.session?.id||""),outlineId:String(opts.outline?.id||"")},\n      audioId:String(opts.fileId||')
edit('books-files.js','title:book.title,fileName:record.name,kind:record.kind,outline,','title:book.title,bookId:id,fileName:record.name,kind:record.kind,outline,')
edit('bible-reader.js','readerTools?.setContent({id:"bible:"+code+":"+chapterRef()+":"+(current.selection||""),', 'readerTools?.setContent({id:"bible:"+code+":"+chapterRef()+":"+(current.selection||""),title:code+" "+chapterRef()+(current.selection?" - "+current.selection:""),')
edit('index.html','  <script src="./reader-buffered.js" defer></script>', '  <script src="./reader-saved.js" defer></script>\n  <script src="./reader-buffered.js" defer></script>')
edit('index.html','  <script src="./reader-tools.js" defer></script>', '  <script src="./reader-saved-ui.js" defer></script>\n  <script src="./reader-tools.js" defer></script>')
edit('reader-tools.js',"let source=null,unavailable=", "let savedUI=null;\n    let source=null,unavailable=")
edit('reader-tools.js',"Audio is temporary, stays on this device, and is cleared when you leave this reading.","Audio is temporary unless you explicitly save it below. Saved narration can be reused after reopening the reading.")
edit('reader-tools.js',"pdf=format==='pdf';refreshAppearance();update(audio.snapshot());", "pdf=format==='pdf';refreshAppearance();update(audio.snapshot());savedUI?.refresh();")
edit('reader-tools.js',"query('[data-ra-scope]').value=hasSelection?'passage':'all';refreshAppearance();update(audio.snapshot());", "query('[data-ra-scope]').value=hasSelection?'passage':'all';refreshAppearance();update(audio.snapshot());savedUI?.refresh();")
edit('reader-tools.js',"if(input.hasAttribute('data-ra-scope')){audio.stopOwner(kind);update(audio.snapshot());}","if(input.hasAttribute('data-ra-scope')){audio.stopOwner(kind);update(audio.snapshot());savedUI?.refresh();}")
edit('reader-tools.js',"    window.StewardNeuralSpeech?.mount(controls);", "    window.StewardNeuralSpeech?.mount(controls);\n    savedUI=window.StewardSavedAudioUI?.mount({controls,kind,getSource:sourceForPlay});")
edit('books.js','<small class="books-session-date">${esc(entry.date)}</small>', '<small class="books-session-date">${esc(entry.date)}<span data-saved-book="${esc(book.id)}" data-saved-session="${esc(item.id)}" data-saved-outline="${esc(book.epubOutlineId||\'\')}" class="books-saved-audio" hidden></span></small>')
for name in ['index.html','sw.js','bible-reader.js']:
 p=root/name;s=p.read_text().replace('steward-shell-v39','steward-shell-v40')
 if name=='index.html':s=s.replace('Loaded version: v39','Loaded version: v40').replace('data-release-version="39"','data-release-version="40"').replace('Steward \u00b7 v39','Steward \u00b7 v40')
 p.write_text(s)
edit('sw.js','  "./reader-buffered.js",','  "./reader-saved.js",\n  "./reader-saved-ui.js",\n  "./reader-buffered.js",')
r=json.loads((root/'release.json').read_text());r['version']=40;r['history'].insert(0,{'version':40,'date':'2026-12-18','title':'Prepare once, keep your narration','changes':[
 'Optionally save prepared Bible and EPUB narration on this device, then reopen it without generating speech again.',
 'Show Audio ready for the exact reading and voice, with saved-portion indicators in book sessions.',
 'Export a private Steward narration file on desktop and import it for the matching reading on your phone; no voice-model download required for saved playback.',
 'Manage saved audio with storage limits and deletion controls. No automatic saving, cloud audio sync, or changes to reading completion.'
 ],'prs':[]});(root/'release.json').write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
css='''
/* Saved narration is opt-in; only a small ready label appears outside the gear. */
.reader-saved-badge{display:block;font:11px/1.35 system-ui,sans-serif;color:var(--rt-muted);margin-top:3px}
.reader-saved-badge[hidden]{display:none}
.reader-saved-card{border-bottom:1px solid var(--rt-line);padding:0 0 12px;margin-bottom:12px}
.reader-saved-card h3{font-size:14px;margin:8px 0;color:var(--rt-ink)}
.reader-saved-card summary{cursor:pointer;min-height:44px;padding-block:12px;font-weight:650}
.reader-saved-card label{display:grid;gap:6px;font-size:12px}
.reader-saved-card select{min-height:44px;background:var(--rt-bg);color:var(--rt-ink);border:1px solid var(--rt-line);border-radius:8px;padding:6px}
.reader-saved-item{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rt-line);padding-block:8px;font-size:11px;overflow-wrap:anywhere}
.reader-saved-item span{min-width:0;flex:1}
.reader-saved-item button{flex:0 0 auto;max-width:95px}
.books-saved-audio{display:block;font-size:10px;margin-top:2px;color:var(--muted)}
.books-saved-audio[hidden]{display:none}
'''
p=root/'reader-tools.css';p.write_text(p.read_text()+css)
p=root/'READING-AND-LISTENING.md';p.write_text(p.read_text()+'\n\n## v40 saved narration\n\nv40 adds opt-in saved audio and private desktop-to-phone narration files. See [Saved narration guide](SAVED-NARRATION.md). Earlier descriptions of temporary audio still apply to ordinary Listen and Prepare; only the explicit Prepare & save action persists audio.\n')
print('v40 integration complete. No Firebase rules or schema changes.')
