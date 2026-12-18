"""Temporary, scoped v37 integration. Run only on the approved feature branch."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
def edit(name, old, new, count=1):
    p=root/name
    s=p.read_text()
    actual=s.count(old)
    if actual!=count:
        raise RuntimeError(f'{name}: expected {count} matches, found {actual}: {old[:90]!r}')
    p.write_text(s.replace(old,new))

assert json.loads((root/'release.json').read_text())['version']==36, 'Integrate only from v36'
edit('index.html','  <script src="./bible-reader.js" defer></script>',
 '  <script src="./reader-audio.js" defer></script>\n  <script src="./reader-tools.js" defer></script>\n  <script src="./bible-reader.js" defer></script>')
edit('index.html','</head>','  <link rel="stylesheet" href="./reader-tools.css">\n</head>')
edit('index.html','Loaded version: v36','Loaded version: v37')
edit('index.html','data-release-version="36"','data-release-version="37"')
edit('index.html','Steward \u00b7 v36','Steward \u00b7 v37')
edit('index.html','      window.StewardBible?.leavePage?.({discard:true});',
 '      window.StewardReaderAudio?.reset?.({forget:true});\n      window.StewardLocalReader?.close?.({discard:true});\n      window.StewardBible?.leavePage?.({discard:true});')
edit('sw.js','const CACHE_NAME = "steward-shell-v36";','const CACHE_NAME = "steward-shell-v37";')
edit('sw.js','  "./bible-reader.js",','  "./reader-audio.js",\n  "./reader-tools.js",\n  "./reader-tools.css",\n  "./bible-reader.js",')
edit('sw.js','// v36 refreshes the compact Books interface and retains mobile Bible Light-mode support.',
 '// v37 adds on-device Read Aloud and device-local reader appearance controls.')
edit('bible-reader.js','const SHELL_CACHE = "steward-shell-v36";','const SHELL_CACHE = "steward-shell-v37";')
edit('bible-reader.js','  let manifestPromise;','  let readerTools=null;\n  let manifestPromise;')
edit('bible-reader.js','  function applyReadingStyle(){\n    const size=[16,19,22,26].includes(Number(readingStyle?.size))?Number(readingStyle.size):19;\n    const spacing=[1.5,1.8,2.1].includes(Number(readingStyle?.spacing))?Number(readingStyle.spacing):1.8;',
 '  function applyReadingStyle(){\n    readingStyle=readLocal(styleKey,{});\n    const size=Math.max(16,Math.min(34,Number(readingStyle?.size)||19));\n    const spacing=Math.max(1.35,Math.min(2.4,Number(readingStyle?.spacing)||1.8));')
edit('bible-reader.js','    if(spacingSelect)spacingSelect.value=String(spacing);','    if(spacingSelect)spacingSelect.value=String(spacing);\n    readerTools?.refreshAppearance();')
edit('bible-reader.js','if(["light","dark"].includes(chosen))return chosen;','if(["light","warm","sepia","dark"].includes(chosen))return chosen;')
edit('bible-reader.js','    if(!["follow","light","dark"].includes(mode))return;','    if(!["follow","light","warm","sepia","dark"].includes(mode))return;')
edit('bible-reader.js','  function applyReaderTheme(value=savedReaderTheme()){\n    dialog.dataset.readerTheme=value;',
 '  function applyReaderTheme(value=savedReaderTheme()){\n    dialog.dataset.readerTheme=value;\n    readerTools?.refreshAppearance();')
edit('bible-reader.js','    renderedChapter=chapterRef();\n    markSavedVerses();',
 '    renderedChapter=chapterRef();\n    readerTools?.setContent({id:"bible:"+code+":"+chapterRef()+":"+(current.selection||""),\n      blocks:Array.from(textHost.querySelectorAll(".bible-verse")).map(row=>({\n        text:row.lastElementChild?.textContent||"",element:row,\n        label:"Verse "+row.id.replace("bible-verse-",""),selected:row.classList.contains("highlighted")}))});\n    markSavedVerses();')
edit('bible-reader.js','  async function render() {\n    rememberVerse();',
 '  async function render() {\n    readerTools?.clear("Opening Scripture. Read Aloud is available when local text has loaded.");\n    rememberVerse();')
edit('bible-reader.js','  function open(ref,options={}) {\n    rememberVerse();',
 '  function open(ref,options={}) {\n    window.StewardReaderAudio?.stop?.();\n    rememberVerse();')
edit('bible-reader.js','  function leavePage({discard=false}={}) {\n    if(!readerActive)return;',
 '  function leavePage({discard=false}={}) {\n    readerTools?.clear();\n    if(!readerActive)return;')
edit('bible-reader.js','if(a==="reading-options"){','if(a==="reading-options"){readerTools?.closeVoice();')
edit('bible-reader.js','  renderSettings();\n})();',
 '  readerTools=window.StewardReaderTools?.mount({kind:"bible",root:dialog,content:textHost,\n    before:noteWorkspace,appearanceHost:optionsPanel})||null;\n  renderSettings();\n})();')
edit('local-reader.js','  let dialog,active=null,ticket=0,progressTimer=null;',
 '  let dialog,active=null,ticket=0,progressTimer=null,readerTools=null;\n  function updateNarration(local,index){\n    if(active!==local||!readerTools)return;\n    const body=document.getElementById("local-reader-body");\n    const nodes=Array.from(body.querySelector(".books-epub-chapter")?.children||[]);\n    readerTools.setContent({id:local.audioId+":"+index,blocks:nodes.map((element,i)=>({\n      element,text:element.textContent||"",label:element.tagName==="H3"?"Heading":"Paragraph "+(i+1)}))});\n  }')
edit('local-reader.js','if(value==="light"||value==="dark")return value;', 'if(["light","warm","sepia","dark"].includes(value))return value;')
edit('local-reader.js','Math.min(26,Math.max(16,Number(readerPref("font","19"))||19))','Math.min(34,Math.max(16,Number(readerPref("font","19"))||19))')
edit('local-reader.js','Math.min(26,Number(readerPref("font","19"))+(action==="larger"?2:-2))','Math.min(34,Number(readerPref("font","19"))+(action==="larger"?2:-2))')
edit('local-reader.js','    dialog.style.setProperty("--book-font-size",font+"px");','    dialog.style.setProperty("--book-font-size",font+"px");\n    readerTools?.refreshAppearance();')
edit('local-reader.js','<button class="books-reader-tool" type="button" data-reader-action="close"',
 '<button class="books-reader-tool" type="button" data-reader-action="appearance" aria-label="Reading appearance" aria-expanded="false">Aa</button><button class="books-reader-tool" type="button" data-reader-action="close"')
edit('local-reader.js','    document.body.appendChild(dialog);','    document.body.appendChild(dialog);\n    readerTools=window.StewardReaderTools?.mount({kind:"book",root:dialog,\n      content:document.getElementById("local-reader-body"),before:document.getElementById("local-reader-body")})||null;')
edit('local-reader.js','      if(action==="close"){close();return;}','      if(action==="close"){close();return;}\n      if(action==="appearance"){readerTools?.toggleAppearance();return;}')
edit('local-reader.js','      if(action==="complete"){\n        const ok=', '      if(action==="complete"){\n        window.StewardReaderAudio?.pause("Paused while you confirm finishing this reading.");\n        const ok=')
edit('local-reader.js','    dialog.addEventListener("close",cleanup);','    dialog.addEventListener("close",()=>{if(!dialog.open)cleanup();});')
edit('local-reader.js','  function cleanup(){\n    clearTimeout(progressTimer);\n    if(active?.kind==="epub"&&active.session)persistEpubProgress();',
 '  function cleanup({discard=false}={}){\n    readerTools?.clear();\n    clearTimeout(progressTimer);\n    if(!discard&&active?.kind==="epub"&&active.session)persistEpubProgress();')
edit('local-reader.js','  function close(){\n    if(dialog?.open)dialog.close();\n    else cleanup();\n  }',
 '  function close(options={}){\n    cleanup(options);\n    if(dialog?.open)dialog.close();\n  }')
edit('local-reader.js','    setReaderTitle(opts);\n    if(typeof element.showModal===',
 '    setReaderTitle(opts);\n    readerTools?.clear("This PDF uses the browser PDF viewer. Read Aloud and text reflow are available for EPUB and Bible text, not embedded PDFs.","pdf");\n    if(typeof element.showModal===')
edit('local-reader.js','    if(!local||local.kind!=="epub"||!local.unitMode)return;','    if(!local||local.kind!=="epub"||!local.unitMode)return;\n    readerTools?.clear("Opening the next planned portion.");')
edit('local-reader.js','      body.innerHTML=\'<article class="books-epub-chapter">\'+html+\'</article>\';',
 '      body.innerHTML=\'<article class="books-epub-chapter">\'+html+\'</article>\';\n      updateNarration(local,"unit:"+requested);')
edit('local-reader.js','    const oldIndex=local.index;','    readerTools?.clear("Opening the next EPUB section.");\n    const oldIndex=local.index;')
edit('local-reader.js','      body.innerHTML=\'<article class="books-epub-chapter">\'+safeChapter(text)+\'</article>\';',
 '      body.innerHTML=\'<article class="books-epub-chapter">\'+safeChapter(text)+\'</article>\';\n      updateNarration(local,"section:"+index);')
edit('local-reader.js','  async function openFile(file,opts={}){\n    close();',
 '  async function openFile(file,opts={}){\n    window.StewardReaderAudio?.stop?.();\n    close();')
edit('local-reader.js','      progress:opts.progress||{},title:opts.title||"EPUB"};',
 '      progress:opts.progress||{},title:opts.title||"EPUB",\n      audioId:String(opts.fileId||opts.fileName||file.name||opts.title||"epub")+":"+file.size+":"+(opts.session?.id||"")};')
edit('local-reader.js','      const contents=await epubContents(file);\n      const local=active;\n      if(!local)return;',
 '      const local=active;\n      const contents=await epubContents(file);\n      if(!local||active!==local)return;')
edit('cloud-sync.js','        const previousUid=user?.uid;',
 '        const previousUid=user?.uid;\n        window.StewardReaderAudio?.reset?.({forget:true});\n        window.StewardLocalReader?.close?.({discard:true});')
edit('test/esv-epub.cjs','let renderedChapter=""; const chapterRef=', 'const readerTools=null; let renderedChapter=""; const chapterRef=')
p=root/'release.json'
r=json.loads(p.read_text())
r['version']=37
r['history'].insert(0,{'version':37,'date':'2026-12-18','title':'Make reading and listening your own','changes':[
 'Read Bible passages and local EPUB sections aloud with available on-device voices, American English preferred, accent filtering and voice previews.',
 'Adjust speed, pitch, volume, reading-style presets, paragraph pauses and sleep timer; use approximate 5, 10 or 15 second skips.',
 'Customize fonts, text size, margins, width, spacing, paragraph layout and Day, Warm, Sepia or Night themes independently for each reader.',
 'Keep voice settings and listening position on this device. No cloud narration, automatic reading completion or new Firebase setup. Embedded PDFs retain their own viewer controls.'
 ],'prs':[]})
p.write_text(json.dumps(r,indent=2,ensure_ascii=False)+'\n')
print('Applied v37 reader integration without cloud schema or Firestore changes.')
