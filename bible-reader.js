/* Steward Bible: public-domain offline packs and optional encrypted private translation archives. */
(function stewardBibleReader() {
  "use strict";
  const bridge = window.StewardBridge;
  const dialog = document.getElementById("bible-dialog");
  const settings = document.getElementById("bible-preferences-panel");
  const textHost = document.getElementById("bible-text");
  const statusHost = document.getElementById("bible-reader-status");
  const bookSelect = document.getElementById("bible-reader-book");
  const chapterSelect = document.getElementById("bible-reader-chapter");
  const translationSelect = document.getElementById("bible-reader-translation");
  const referenceHost = document.getElementById("bible-reader-reference");
  const onlineLink = document.getElementById("bible-online-link");
  const fileInput = document.getElementById("bible-import-input");
  const noteToggle=document.getElementById("bible-note-toggle");
  const notePane=document.getElementById("bible-note-pane");
  const noteField=document.getElementById("bible-note-text");
  const noteRef=document.getElementById("bible-note-reference");
  const noteStatus=document.getElementById("bible-note-status");
  const noteWorkspace=document.getElementById("bible-reader-workspace");
  if (!bridge?.updateWorship || !dialog || !settings || !textHost || !bookSelect ||
      !chapterSelect || !translationSelect || !statusHost || !fileInput) return;

  // NASB keeps the legacy 1995 key for migration safety.
  const VALID = ["ESV","LSB","NASB","NASB2020","CSB","NKJV","BSB","WEB"];
  const PUBLIC = new Set(["BSB","WEB"]);
  const NAMES = {
    ESV:"ESV · English Standard Version", LSB:"LSB · Legacy Standard Bible",
    NASB:"NASB · 1995 Edition", NASB2020:"NASB · 2020 Edition",
    CSB:"CSB · Christian Standard Bible", NKJV:"NKJV · New King James Version",
    BSB:"BSB · Berean Standard Bible", WEB:"WEB Updated · World English Bible (66 books)"
  };
  const SHELL_CACHE = "steward-shell-v76";
  const WEB_CACHE = "steward-web-bible-v1";
  const DB_NAME = "steward.local-bibles.v1";
  const DB_STORE = "translations";
  let readerTools=null;
  let manifestPromise;
  let webManifestPromise;
  const chunkCache = new Map();
  let fileEpoch=0;
  const accountToken=()=>({epoch:fileEpoch,uid:window.__stewardNarrationOwner});
  const accountValid=t=>t.epoch===fileEpoch&&t.uid===window.__stewardNarrationOwner;
  const checkAccount=t=>{if(!accountValid(t))throw Error('Bible account changed.');};
  const ownerKey=async(t=accountToken())=>{const key=t.uid&&window.crypto?.subtle?await window.StewardBookPackage.hash('steward-drive-consent:'+t.uid):'';checkAccount(t);return key;};
  const invalidate=()=>{fileEpoch++;++readerTicket;readerTools?.clear('Account changed.');if(readerActive)leavePage({discard:true});renderSettings();};
  let observedOwner=window.__stewardNarrationOwner||null;
  window.addEventListener('steward:narration-owner',()=>{const next=window.__stewardNarrationOwner||null;if(next!==observedOwner){observedOwner=next;invalidate();}});
  window.addEventListener('storage',e=>{if(e.key==='steward.cloud.owner')invalidate();});
  let current = {book:"Mark",chapter:1,from:1,to:8,selection:"Mark 1:1-8"};
  let independentReading=false;
  const readingKey="steward.bible.independentPosition.v1";
  let independentPosition="Genesis 1";
  function resumeIndependent(){
    try{return localStorage.getItem(readingKey)||independentPosition;}catch{return independentPosition;}
  }
  function rememberIndependent(){
    if(!independentReading)return;
    independentPosition=current.book+" "+current.chapter;
    try{localStorage.setItem(readingKey,independentPosition);}catch{}
  }
  // Device-only reading position and presentation. Never modify worship progress.
  const placeKey="steward.bible.independentVerse.v1";
  const styleKey="steward.bible.readingStyle.v1";
  const bookmarksKey="steward.bible.bookmarks.v1";
  const optionsPanel=document.getElementById("bible-reading-options");
  const bookmarkPanel=document.getElementById("bible-bookmarks");
  const savePlaceButton=document.getElementById("bible-save-place");
  const sizeSelect=document.getElementById("bible-font-size");
  const spacingSelect=document.getElementById("bible-line-spacing");
  const jumpRow=document.getElementById("bible-jump-row"),jumpInput=document.getElementById("bible-jump-reference");
  const readLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const writeLocal=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const chapterRef=()=>current.book+" "+current.chapter;
  let readingStyle=readLocal(styleKey,{});
  let bookmarks=readLocal(bookmarksKey,[]);
  if(!Array.isArray(bookmarks))bookmarks=[];
  bookmarks=bookmarks.filter(x=>x&&typeof x.book==="string"&&Number.isInteger(x.chapter)&&x.chapter>0&&Number.isInteger(x.verse)&&x.verse>0).slice(0,100);
  let renderedChapter="",pendingVerse=0,focusReading=false;
  function applyReadingStyle(){
    readingStyle=readLocal(styleKey,{});
    const size=Math.max(16,Math.min(34,Number(readingStyle?.size)||19));
    const spacing=Math.max(1.35,Math.min(2.4,Number(readingStyle?.spacing)||1.8));
    dialog.style?.setProperty("--reader-font-size",size+"px");
    dialog.style?.setProperty("--reader-line-spacing",String(spacing));
    if(sizeSelect)sizeSelect.value=String(size);
    if(spacingSelect)spacingSelect.value=String(spacing);
    readerTools?.refreshAppearance();
  }
  function currentVerse(){
    const rows=Array.from(textHost.querySelectorAll?.(".bible-verse")||[]);
    if(!rows.length)return 0;
    const top=textHost.getBoundingClientRect?.().top||0;
    const row=rows.find(x=>x.getBoundingClientRect().bottom>top+12)||rows[rows.length-1];
    return Number(row.id.replace("bible-verse-",""))||0;
  }
  function rememberVerse(){
    if(textHost.dataset?.narrationScroll==='true')return;
    if(!independentReading||!readerActive||renderedChapter!==chapterRef())return;
    const verse=currentVerse();
    if(verse)writeLocal(placeKey,{ref:chapterRef(),verse});
  }
  function savedVerse(){
    const place=readLocal(placeKey,{});
    return place?.ref===chapterRef()&&Number.isInteger(place.verse)&&place.verse>0?place.verse:0;
  }
  function restoreVerse(verse){
    const row=document.getElementById("bible-verse-"+verse);
    if(row&&textHost.getBoundingClientRect&&row.getBoundingClientRect)
      textHost.scrollTop+=row.getBoundingClientRect().top-textHost.getBoundingClientRect().top-8;
  }
  function setFocusMode(on){
    focusReading=Boolean(on);
    dialog.classList?.toggle("reading-focus",focusReading);
    const button=dialog.querySelector('[data-bible-action="focus"]');
    if(button){button.setAttribute("aria-pressed",String(focusReading));button.textContent=focusReading?"Exit focus":"Focus";}
    if(focusReading){if(optionsPanel)optionsPanel.hidden=true;if(bookmarkPanel)bookmarkPanel.hidden=true;dialog.querySelector('[data-bible-action="reading-options"]')?.setAttribute("aria-expanded","false");}
  }
  function markSavedVerses(){
    if(!independentReading||renderedChapter!==chapterRef())return;
    for(const row of Array.from(textHost.querySelectorAll?.(".bible-verse")||[])){
      const verse=Number(row.id.replace("bible-verse-",""));
      const saved=bookmarks.some(b=>b.book===current.book&&b.chapter===current.chapter&&b.verse===verse);
      row.classList.toggle("saved-verse",saved);
      if(saved)row.setAttribute("title","Saved verse");else row.removeAttribute("title");
    }
  }
  function renderBookmarks(){
    if(!bookmarkPanel)return;
    bookmarkPanel.innerHTML='<strong>Saved verses on this device</strong>'+
      (bookmarks.length?bookmarks.map((item,i)=>'<div class="bible-bookmark-row"><button class="btn text" type="button" data-bible-action="open-bookmark" data-index="'+i+'">'+escapeHtml(item.book+" "+item.chapter+":"+item.verse)+' →</button><button class="btn text" type="button" data-bible-action="remove-bookmark" data-index="'+i+'" aria-label="Remove '+escapeHtml(item.book+" "+item.chapter+":"+item.verse)+'">Remove</button></div>').join(""):'<p>No saved verses yet. Use Save current verse while reading.</p>');
  }
  let readerTicket = 0;
  let readerActive=false,returnTab="today";
  const contextLabel=document.getElementById("bible-reader-context");
  const returnButton=document.getElementById("bible-return-button");
  let notePassageId=null,noteTimer=null,notesSaving=false;
  function flushReaderNotes(){
    if(noteTimer){clearTimeout(noteTimer);noteTimer=null;}
    if(!notePassageId||!noteField||!window.StewardWorship?.saveReaderNote)return;
    notesSaving=true;
    try{
      window.StewardWorship.saveReaderNote(notePassageId,noteField.value);
      if(noteStatus)noteStatus.textContent="Saved with this passage";
    }finally{notesSaving=false;}
  }
  function showReaderNotes(show){
    if(!notePane||!noteWorkspace)return;
    const open=Boolean(show&&notePassageId);
    notePane.hidden=!open;noteWorkspace.classList.toggle("with-notes",open);
    dialog.classList?.toggle("with-study-pane",open);
    if(noteToggle){noteToggle.hidden=!notePassageId;
      noteToggle.setAttribute("aria-expanded",String(open));
      noteToggle.textContent=open?"Hide notes":"Notes";
    }
  }
  function configureReaderNotes(){
    if(!noteField)return;
    const active=Boolean(notePassageId);
    noteField.value=active?(window.StewardWorship?.noteFor?.(notePassageId)||""):"";
    if(noteRef)noteRef.textContent=active?"My notes · "+(current.selection||current.book+" "+current.chapter):"My observations";
    const wide=window.matchMedia?.("(min-width: 790px)").matches===true;
    let wants=wide;
    try{const pref=localStorage.getItem("steward.bible.showNotes");
      if(pref==="true"||pref==="false")wants=pref==="true";}catch{}
    showReaderNotes(active&&wants);
  }
  const themeButton=dialog.querySelector('[data-bible-action="theme"]');
  const themeModeSelect=document.getElementById("bible-theme-mode");
  const themeModeKey="steward.bible.readerTheme.v2";
  // v1 stored an independent Day/Night choice forever, even after users
  // switched Steward to Light. Start v2 in "Match app" instead so existing
  // mobile readers cannot stay unexpectedly dark because of a stale choice.
  function readerThemeMode(){
    try{const chosen=localStorage.getItem(themeModeKey);
      if(["light","warm","sepia","dark"].includes(chosen))return chosen;}catch{}
    return "follow";
  }
  function appReaderTheme(){
    const app=document.documentElement.dataset.theme;
    return app==="dark"||(app!=="light"&&window.matchMedia?.("(prefers-color-scheme: dark)").matches)?"dark":"light";
  }
  function savedReaderTheme(){
    const mode=readerThemeMode();
    return mode==="follow"?appReaderTheme():mode;
  }
  function applyReaderTheme(value=savedReaderTheme()){
    dialog.dataset.readerTheme=value;
    readerTools?.refreshAppearance();
    if(themeModeSelect)themeModeSelect.value=readerThemeMode();
    if(themeButton){
      themeButton.textContent=value==="dark"?"☀ Day":"☾ Night";
      themeButton.setAttribute("aria-label",value==="dark"?"Switch Bible to light mode":"Switch Bible to dark mode");
      themeButton.title=readerThemeMode()==="follow"?"Bible matches Steward appearance. Tap to choose a separate reading mode.":"Bible appearance is customized. Use Aa to match Steward again.";
    }
  }
  function setReaderThemeMode(mode){
    if(!["follow","light","warm","sepia","dark"].includes(mode))return;
    try{
      if(mode==="follow")localStorage.removeItem(themeModeKey);
      else localStorage.setItem(themeModeKey,mode);
      localStorage.removeItem("steward.bible.readerTheme"); // obsolete v1 preference
    }catch{}
    applyReaderTheme();
  }
  let offlineStatusTicket = 0;
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value??"").replace(/[&<>"']/g,
    c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c]);
  const url = path => new URL("./" + path, window.location.href).toString();
  const preference = () => {
    const value = bridge.snapshot().worship?.options?.translation;
    return VALID.includes(value) ? value : "ESV";
  };
  const label = code => NAMES[code] || code;
  const personalFileKey=code=>"personal-bible-"+code;
  async function getPersonalFile(code) {
    if(PUBLIC.has(code))return null;const t=accountToken();
    try{
      const record=await window.StewardBookFiles?.get?.(personalFileKey(code))||null;
      // Users who imported ESV before this release must not have to upload it
      // again. Upgrade the private device record automatically on first use.
      if(code==="ESV"&&record?.kind==="epub"&&!record.navigationCheckedAt&&
         window.StewardLocalReader?.inspectBibleEpub&&window.StewardBookFiles?.changeBibleFile){
        let navigation=null;
        try{navigation=await window.StewardLocalReader.inspectBibleEpub(record.blob);}
        catch{}
        const updated={...record,navigation,
          navigationCheckedAt:new Date().toISOString()};
        checkAccount(t);await window.StewardBookFiles.changeBibleFile(record.id,record,r=>({...r,navigation,navigationCheckedAt:updated.navigationCheckedAt}),()=>accountValid(t));
        return updated;
      }
      checkAccount(t);return record;
    }catch{return null;}
  }
  async function savePersonalFile(code,file) {
    if(!window.StewardBookFiles?.changeBibleFile)throw new Error("Local file storage has not loaded.");
    const t=accountToken(),previous=await window.StewardBookFiles.get(personalFileKey(code))||null,link=archiveLink(code,'file');checkAccount(t);
    if(file.size<=0||file.size>40_000_000)throw new Error("EPUB/PDF file limit is 40 MB.");
    const name=String(file.name||"");
    const kind=/\.epub$/i.test(name)?"epub":/\.pdf$/i.test(name)?"pdf":null;
    if(!kind)throw new Error("Choose an EPUB or PDF file.");
    const header=new Uint8Array(await file.slice(0,6).arrayBuffer());
    if(kind==="epub"&&String.fromCharCode(...header.slice(0,2))!=="PK")
      throw new Error("EPUB file has an invalid ZIP signature.");
    if(kind==="pdf"&&String.fromCharCode(...header.slice(0,5))!=="%PDF-")
      throw new Error("PDF file signature is invalid.");
    if(!window.confirm("Confirm you are entitled to use this DRM-free "+code+" file privately in Steward. "+(link?"If this is a new edition, it will replace the linked edition after backup; the previous archive is kept. ":"")+"No copyrighted text will be shared with other users."))return false;
    let navigation=null;
    if(code==="ESV"&&kind==="epub"&&window.StewardLocalReader?.inspectBibleEpub){
      try {
        bridge.notice?.("Checking this ESV EPUB for automatic chapter and verse navigation…");
        navigation=await window.StewardLocalReader.inspectBibleEpub(file);
      } catch(error) {
        // Unsupported EPUBs remain useful as ordinary personal books.
        bridge.notice?.("Automatic ESV navigation is unavailable for this edition. It will still open as an EPUB.");
      }
    }
    const digest=window.crypto?.subtle?await window.StewardBookPackage.hash(await file.arrayBuffer()):'';checkAccount(t);
    await window.StewardBookFiles.changeBibleFile(personalFileKey(code),previous,{id:personalFileKey(code),kind,name,size:file.size,blob:file,navigation,navigationCheckedAt:code==='ESV'&&kind==='epub'?new Date().toISOString():null,storedAt:new Date().toISOString(),position:'0',fileDigest:digest},()=>accountValid(t),true);
    checkAccount(t);if(link&&(link.digest!==digest||link.kind!==kind)&&!bridge.updateBibleArchive(code,'file',null,link))throw Error('Bible saved locally; the linked edition changed. Review library backup.');
    window.dispatchEvent(new Event('steward:book-file-saved'));
    return true;
  }
  async function readPersonalFile(code) {
    const t=accountToken(),record=await getPersonalFile(code);checkAccount(t);
    if(!record)throw new Error("No EPUB/PDF file for this edition on this device.");
    if(record.navigation?.format==="crossway-esv-verses-v1"&&code==="ESV"){
      render();
      return;
    }
    if(!window.StewardLocalReader?.openFile)throw new Error("Local book reader unavailable.");
    close(); // Avoid stacking two modal dialogs on a phone.
    await window.StewardLocalReader.openFile(record.blob,{
      title:label(code),kind:record.kind,fileName:record.name,
      position:record.position,onPosition:async value=>{
        try{await window.StewardBookFiles.changeBibleFile(record.id,record,r=>({...r,position:String(value)}),()=>accountValid(t));}
        catch(e){console.warn("Could not save personal Bible reading position:",e);}
      }
    });
  }

  function openDatabase() {
    return new Promise((resolve,reject)=>{
      if (!window.indexedDB) { reject(new Error("Local Bible storage is unavailable in this browser.")); return; }
      const req = window.indexedDB.open(DB_NAME,1);
      req.onupgradeneeded=()=>{
        if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE,{keyPath:"id"});
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error || new Error("Local Bible storage failed."));
    });
  }
  async function getImport(code) {
    if(PUBLIC.has(code)||!VALID.includes(code))return null;
    const t=accountToken();let db;
    try {
      db=await openDatabase();const record=await new Promise((resolve,reject)=>{
        const req=db.transaction(DB_STORE,"readonly").objectStore(DB_STORE).get(code);
        req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
      });
      checkAccount(t);return record?.driveOwner&&record.driveOwner!==await ownerKey(t)?null:record;
    } catch(error){console.warn('Could not read local Bible:',error.message);return null;}finally{db?.close();}
  }
  const jsonStamp=r=>r&&JSON.stringify([r.id,r.storedAt||'',r.driveOwner||'',r.fileDigest||'']);
  async function changeImport(code,expected,change,guard=()=>true,adopt=false){
    if(PUBLIC.has(code)||!VALID.includes(code))throw Error('Invalid personal Bible translation.');
    const t=accountToken(),key=await ownerKey(t),db=await openDatabase();
    try{return await new Promise((resolve,reject)=>{
      if(!accountValid(t)||!guard()){reject(Error('Bible account changed.'));return;}
      const tx=db.transaction(DB_STORE,'readwrite'),st=tx.objectStore(DB_STORE);
      let reason=null,result=null;
      const cancel=()=>{try{tx.abort();}catch{}};
      const storage=e=>{if(e.key==='steward.cloud.owner')cancel();};
      const changed=()=>{if(!guard())cancel();};
      window.addEventListener('steward:narration-owner',cancel);window.addEventListener('storage',storage);window.addEventListener('steward:data-updated',changed);window.addEventListener('steward:bible-archives-updated',changed);
      const done=()=>{window.removeEventListener('steward:narration-owner',cancel);window.removeEventListener('storage',storage);window.removeEventListener('steward:data-updated',changed);window.removeEventListener('steward:bible-archives-updated',changed);};
      const q=st.get(code);q.onsuccess=()=>{try{
        const r=q.result||null;if(!accountValid(t)||!guard()||jsonStamp(r)!==jsonStamp(expected))throw Error('Bible record changed; no local copy replaced.');
        if(r?.driveOwner&&r.driveOwner!==key)throw Error('A different account owns this Bible record.');
        const next=change(r);if(next===null)st.delete(code);else{result={...next,driveOwner:adopt?key:(r?.driveOwner||'')};st.put(result);}
      }catch(e){reason=e;cancel();}};
      tx.oncomplete=()=>{done();resolve(result);};tx.onabort=tx.onerror=()=>{done();reject(reason||tx.error||Error('Bible storage change cancelled.'));};
    });}finally{db.close();}
  }
  async function removeImport(code){
    const t=accountToken(),r=await getImport(code);checkAccount(t);if(r)await changeImport(code,r,()=>null,()=>accountValid(t));
  }
  function archiveLink(code,slot){return bridge.snapshot().worship.bibleArchives?.[code]?.[slot]||null;}
  const sameLink=(a,b)=>JSON.stringify(a||null)===JSON.stringify(b||null);
  async function archiveCandidate(code,slot,key,allowLegacy=false){
    const t=accountToken();if(!window.StewardBiblePackage?.CODES.includes(code)||!['file','json'].includes(slot)||!key||key!==await ownerKey(t))throw Error('Bible account changed.');
    const r=slot==='file'?await window.StewardBookFiles?.get(personalFileKey(code)):await getImport(code);checkAccount(t);
    if(!r||!r.driveOwner&&!allowLegacy)return null;
    if(slot==='file')return {record:r,kind:r.kind,name:r.name,blob:r.blob,size:r.size,code,slot};
    // Archive the normalized verse structure already saved by the reader, not
    // the arbitrary original JSON wrapper or local note/position metadata.
    const books=normalizedBooks({books:r.books},await loadManifest());checkAccount(t);
    if(!books.length)throw Error('Bible verse structure is empty.');
    const blob=new Blob([JSON.stringify({books})],{type:'application/json'});
    return {record:r,kind:'json',name:code+'.json',blob,size:blob.size,code,slot};
  }
  async function confirmBibleArchive(c,m,key,expected,guard){
    const t=accountToken();if(key!==await ownerKey(t)||!guard())throw Error('Bible account changed.');
    const valid=()=>accountValid(t)&&guard()&&sameLink(archiveLink(c.code,c.slot),expected);
    if(c.slot==='file')await window.StewardBookFiles.changeBibleFile(c.record.id,c.record,r=>({...r,fileDigest:m.digest}),valid,true);
    else await changeImport(c.code,c.record,r=>({...r,fileDigest:m.digest}),valid,true);
    if(!valid()||!bridge.updateBibleArchive(c.code,c.slot,{kind:m.kind,digest:m.digest,size:m.size},expected))throw Error('Bible archive saved but could not be linked. Retry library backup.');
    return true;
  }
  async function restoreBibleArchive(code,slot,parsed,key,guard){
    const t=accountToken(),m=parsed.meta;
    if(key!==await ownerKey(t)||!guard())throw Error('Bible account changed.');
    const valid=()=>accountValid(t)&&guard();
    if(slot==='json'){
      const raw=JSON.parse(await parsed.blob.text()),books=normalizedBooks(raw,await loadManifest());checkAccount(t);
      if(!books.length||JSON.stringify({books})!==await parsed.blob.text())throw Error('Invalid normalized Bible archive.');
      const restored=await changeImport(code,null,()=>({id:code,displayName:label(code),books,storedAt:new Date().toISOString(),fileDigest:m.digest}),valid,true);
      if(valid())renderSettings();return restored;
    }
    const file=new File([parsed.blob],m.name,{type:parsed.blob.type});
    let navigation=null;if(code==='ESV'&&m.kind==='epub'){try{navigation=await window.StewardLocalReader.inspectBibleEpub(file);}catch{}}
    checkAccount(t);
    const restored=await window.StewardBookFiles.changeBibleFile(personalFileKey(code),null,{id:personalFileKey(code),kind:m.kind,name:m.name,size:m.size,blob:file,navigation,navigationCheckedAt:code==='ESV'&&m.kind==='epub'?new Date().toISOString():null,storedAt:new Date().toISOString(),position:'0',fileDigest:m.digest},valid,true);
    if(valid())renderSettings();return restored;
  }
  async function loadManifest() {
    if (!manifestPromise) {
      manifestPromise = fetch(url("assets/bibles/manifest.json"))
        .then(r=>{if(!r.ok)throw new Error("Bible index unavailable (HTTP "+r.status+").");return r.json();})
        .then(data=>{
          if (!data?.books || data.books.length!==66 || data.code!=="BSB")
            throw new Error("Incomplete offline BSB index.");
          return data;
        }).catch(e=>{manifestPromise=undefined;throw e;});
    }
    return manifestPromise;
  }
  async function loadBsbBook(bookName,manifest) {
    const entry=manifest.books.find(b=>b.name===bookName);
    if (!entry) return null;
    let pending=chunkCache.get(entry.file);
    if(!pending) {
      pending=fetch(url(entry.file))
        .then(r=>{if(!r.ok)throw new Error("Bible text is not yet cached for offline use.");return r.json();})
        .then(data=>{
          if (data?.id!=="BSB" || !Array.isArray(data.books)) throw new Error("Invalid BSB Bible data.");
          return data.books;
        }).catch(e=>{chunkCache.delete(entry.file);throw e;});
      chunkCache.set(entry.file,pending);
    }
    const books=await pending;
    return books.find(b=>b.name===bookName)||null;
  }

  async function loadWebManifest() {
    if(!webManifestPromise)webManifestPromise=fetch(url("assets/bibles/webu-manifest.json"))
      .then(r=>{if(!r.ok)throw new Error("WEB Updated offline pack is not available yet.");return r.json();})
      .then(m=>{
        if(m?.code!=="WEB"||m.books?.length!==66||m.sourceEdition!=="engwebu")
          throw new Error("The WEB Updated 66-book manifest is invalid.");
        return m;
      }).catch(e=>{webManifestPromise=undefined;throw e;});
    return webManifestPromise;
  }
  async function loadWebBook(name) {
    const index=await loadWebManifest();
    const entry=index.books.find(b=>b.name===name);
    if(!entry)return null;
    let pending=chunkCache.get(entry.file);
    if(!pending){
      pending=fetch(url(entry.file))
        .then(r=>{if(!r.ok)throw new Error("WEB Updated book is not installed.");return r.json();})
        .then(data=>{
          if(data?.id!=="WEB"||!Array.isArray(data.books))throw new Error("Invalid WEB Updated text.");
          return data.books;
        }).catch(e=>{chunkCache.delete(entry.file);throw e;});
      chunkCache.set(entry.file,pending);
    }
    return (await pending).find(b=>b.name===name)||null;
  }
  function parseRef(raw) {
    const m=String(raw||"").match(/^\s*(.+?)\s+(\d+)(?:\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/);
    return m ? {book:m[1].trim(),chapter:Number(m[2]),from:m[3]?Number(m[3]):null,
      to:m[4]?Number(m[4]):m[3]?Number(m[3]):null,selection:String(raw)} :
      {book:"Mark",chapter:1,from:null,to:null,selection:"Mark 1"};
  }
  function externalLink(code,ref) {
    const search=encodeURIComponent(ref);
    switch(code){
      case "ESV": return "https://www.esv.org/" + String(ref).trim().replace(/\s+/g,"+").replace(/:/g,"%3A") + "/";
      case "LSB": return "https://read.lsbible.org/";
      case "NASB": return "https://www.biblegateway.com/passage/?search=" + search + "&version=NASB1995";
      case "NASB2020": return "https://www.biblegateway.com/passage/?search=" + search + "&version=NASB";
      case "CSB": return "https://www.biblegateway.com/passage/?search=" + search + "&version=CSB";
      case "NKJV": return "https://www.biblegateway.com/passage/?search=" + search + "&version=NKJV";
      case "WEB": return "https://ebible.org/engwebu/";
      default: return "https://berean.bible/";
    }
  }
  function setPreferred(code) {
    if (!VALID.includes(code)) return;
    sessionBsb=false;esvPersonal=false;
    if (preference()!==code) {
      bridge.updateWorship(w=>{w.options.translation=code;});
      return; // The worship update event redraws once.
    }
    renderSettings();
    if (readerActive) render();
  }
  function updateOptions(manifest) {
    if (!manifest) return;
    if (!manifest.books.find(b=>b.name===current.book)) current.book="Mark";
    const idx=manifest.books.find(b=>b.name===current.book);
    if (!Number.isInteger(current.chapter) || current.chapter<1 || current.chapter>idx.chapters) current.chapter=1;
    bookSelect.innerHTML=manifest.books.map(b=>
      `<option value="${escapeHtml(b.name)}"${b.name===current.book?" selected":""}>${escapeHtml(b.name)}</option>`).join("");
    chapterSelect.innerHTML=Array.from({length:idx.chapters},(_,i)=>
      `<option value="${i+1}"${i+1===current.chapter?" selected":""}>${i+1}</option>`).join("");
  }
  function showVerses(book,code,{focus=false}={}) {
    const chapters=book?.chapters;
    const verses=chapters?.[current.chapter-1];
    if (!Array.isArray(verses) || !verses.length) {
      textHost.innerHTML=`<div class="bible-empty"><strong>No text for ${escapeHtml(current.book)} ${current.chapter}.</strong>
        <p>This translation may be a partial import. Try another book or translation.</p></div>`;
      return;
    }
    const haveRange=Number.isInteger(current.from)&&Number.isInteger(current.to);
    const selected=haveRange?`${current.book} ${current.chapter}:${current.from}–${current.to}`:`${current.book} ${current.chapter}`;
    const plannedOnly=focus&&haveRange;
    referenceHost.textContent=selected;
    textHost.innerHTML=`<div class="bible-reading-header"><span>${escapeHtml(label(code))}</span>
        <h3>${escapeHtml(selected)}</h3>
        ${plannedOnly?`<p>Automatically opened your assigned passage from your ESV EPUB.</p>`:
          haveRange?`<p>The highlighted verses match your reading plan.</p>`:""}
      </div>
      <div class="bible-verse-list">${verses.map((value,i)=>{
        if(value==null || value==="")return "";
        const highlighted=haveRange&&(i+1>=current.from&&i+1<=current.to);
        if(plannedOnly&&!highlighted)return "";
        return `<p class="bible-verse${highlighted?" highlighted":""}" id="bible-verse-${i+1}">
          <span class="bible-verse-num">${i+1}</span><span>${escapeHtml(value)}</span></p>`;
      }).join("")}</div>
      <div class="bible-attribution">${code==="BSB"?"Berean Standard Bible · Public Domain · BSB Publishing, LLC":
        code==="WEB"?"World English Bible Updated · Public Domain · eBible.org · 66-book selection":
        plannedOnly?"ESV · Your personal EPUB · Exact planned passage":
        "Imported personal copy · Private offline reading"}</div>`;
    statusHost.textContent=code==="BSB"?"Complete BSB available offline after app download.":
      code==="WEB"?"WEB Updated is public domain. Save the full Bible offline in Settings.":
      plannedOnly?"Your scheduled ESV verses opened automatically from your offline EPUB.":
      "Reading your locally imported copy; optional encrypted Drive backup is managed in Settings.";
    renderedChapter=chapterRef();
    readerTools?.setContent({id:"bible:"+code+":"+chapterRef()+":"+(current.selection||""),title:code+" "+chapterRef()+(current.selection?" - "+current.selection:""),
      mediaTitle:code+" "+selected,mediaChapterTitle:plannedOnly?code+" "+selected:code+" "+chapterRef(),
      blocks:Array.from(textHost.querySelectorAll(".bible-verse")).map(row=>({
        text:row.lastElementChild?.textContent||"",element:row,
        label:"Verse "+row.id.replace("bible-verse-",""),selected:row.classList.contains("highlighted")}))});
    markSavedVerses();
    if(savePlaceButton)savePlaceButton.hidden=!independentReading;
    if(independentReading){
      restoreVerse(pendingVerse||savedVerse());pendingVerse=0;
    }else if(pendingVerse){
      restoreVerse(pendingVerse);pendingVerse=0;
    }else if(haveRange){
      const first=$("bible-verse-"+current.from);
      if(first) first.scrollIntoView({block:"nearest"});
    }
  }
  // One publisher guide for both entry points; only show it when no
  // local personal ESV import is available. Do not fetch Crossway automatically.
  function esvGuide(id,hidden=false){
    return `<details class="bible-esv-guide" id="${id}"${hidden?" hidden":""}>
 <summary>How to get the ESV EPUB from Crossway</summary>
 <ol>
   <li><a href="https://www.crossway.org/books/esv-classic-reference-bible-ebook/" target="_blank" rel="noopener noreferrer">Open the ESV Classic Reference Bible (Ebook)</a> on Crossway. Check the current price and personal-use terms.</li>
   <li>Sign in or register, then add the ebook to your Crossway library.</li>
   <li>Open <a href="https://www.crossway.org/customer/library/detail/esv-classic-reference-bible-ebook/" target="_blank" rel="noopener noreferrer">your Crossway library</a> and download the <strong>EPUB</strong> edition.</li>
   <li>Return to Steward and choose <strong>Import my copy</strong> in the reader or <strong>Import EPUB/PDF/JSON</strong> in Bible translation settings.</li>
 </ol>
 <p>When automatic navigation is ready, Quick Bible and scheduled Private/Family Scripture readings open directly to the assigned verses. Import your personal EPUB; other EPUB editions may use the general reader.</p>
 <p class="bible-footnote">If you already backed up this Bible to your private Drive, download that copy instead.</p>
 </details>`;
  }
  function missingTranslation(code,record,file=null) {
    const linked=archiveLink(code,'json')||archiveLink(code,'file');
    const publicText=PUBLIC.has(code);
    statusHost.textContent=publicText?"Public-domain text not fully downloaded.":
      file?.navigation?.format==="crossway-esv-verses-v1"?"Personal ESV EPUB installed for automatic Scripture navigation.":
      file?"Personal EPUB/PDF ready on this device (general reader).":
      "Online reading or your own licensed local text is needed.";
    referenceHost.textContent=`${current.book} ${current.chapter}`;
    textHost.innerHTML=`<div class="bible-empty">
      <span class="worship-eyebrow">${file?"PERSONAL COPY READY":"NOT STORED OFFLINE"}</span>
      <h3>${escapeHtml(label(code))}</h3>
      <p>${publicText?
        "This public-domain translation is not installed. BSB is available as a fallback.":
        file?.navigation?.format==="crossway-esv-verses-v1"?"Your ESV EPUB is locally indexed by chapter and verse. Open any Scripture plan passage to navigate directly there.":
        file?`Your ${escapeHtml(file.kind.toUpperCase())} can be read offline in Steward's general book reader. This edition is not yet verse-mapped.`:
        "This translation is not included for offline reading. You can read it online, import your own copy, or switch to the offline BSB."}</p>
      ${record?'<p>Partial structured JSON import: this chapter is not included.</p>':''}
      <div class="worship-actions">
        ${code==="ESV"&&window.StewardESV?'<button type="button" class="btn primary" data-bible-action="esv-online">Read &amp; listen to ESV online</button>':""}
        <a class="worship-link" href="${escapeHtml(externalLink(code,current.selection))}" target="_blank" rel="noopener noreferrer">Read online ↗</a>
        ${code==="WEB"?'<button type="button" class="btn secondary" data-bible-action="save-web">Install WEB Updated offline</button>':""}
        ${file?'<button type="button" class="btn primary" data-bible-action="open-owned">Read my offline EPUB/PDF</button>':""}
        ${!publicText&&linked&&!file&&!record?'<button type="button" class="btn primary" data-bible-action="drive-download">Download my Bible from Drive</button>':''}
        ${publicText?'':'<button type="button" class="btn secondary" data-bible-action="import">Import my copy</button>'}
        <button type="button" class="btn text" data-bible-action="switch-bsb">Use offline BSB</button>
      </div>
      ${code==="ESV"&&!record&&!file?esvGuide("bible-reader-esv-guide"):""}
      <p class="bible-footnote">Bible passage checkmarks are linked to references; an imported EPUB/PDF has separate reading position and does not automatically mark passages read.</p>
    </div>`;
  }
  // ESV-selected passages open official online text by default. Alternate
  // sources are explicit, session-only choices, not changes to the saved plan.
  // Publisher content never enters narration sources, archives or sync state.
  let esvOnline=false,esvPersonal=false,sessionBsb=false,lastPreference=preference();
  let esvOffset=0,esvKey="",esvAbort=null,esvAudio=null;
  const readingCode=()=>sessionBsb&&preference()==="ESV"?"BSB":preference();
  function stopOfficialEsv(){
    esvAbort?.abort();esvAbort=null;
    if(esvAudio){esvAudio.pause();esvAudio.removeAttribute("src");esvAudio.load();esvAudio=null;}
  }
  function setEsvButton(code){
    const b=document.getElementById("bible-esv-online");
    if(b){b.hidden=preference()!=="ESV"||!window.StewardESV;b.textContent=esvOnline?"Personal ESV copy":"Return to official ESV";b.dataset.bibleAction=esvOnline?"esv-offline":"esv-online";}
    dialog.classList?.toggle("esv-official-mode",esvOnline&&code==="ESV");
  }
  async function renderOfficialEsv(ticket){
    const api=window.StewardESV;
    const key=chapterRef()+":"+String(current.from||"")+":"+String(current.to||"");
    if(key!==esvKey){esvKey=key;esvOffset=0;}
    const controller=new AbortController();esvAbort=controller;
    const guard=()=>readerActive&&esvOnline&&preference()==="ESV"&&ticket===readerTicket&&!controller.signal.aborted;
    const node=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!=null)e.textContent=value;return e;};
    const action=(text,name,cls="btn secondary")=>{const b=node("button",cls,text);b.type="button";b.dataset.bibleAction=name;return b;};
    try{
      if(!api)throw Error("Online ESV is not available in this version.");
      const plan=api.plan(current.book,current.chapter,current.from,current.to,esvOffset);
      referenceHost.textContent=plan.reference;
      statusHost.textContent="Loading official ESV Scripture…";
      const data=await api.request("text",plan.reference,controller.signal);
      if(!guard())return;
      readerTools?.clear("Listen using the official ESV recording below.");
      const header=node("div","bible-reading-header"),label=node("span","","ESV · Official online edition");
      header.append(label,node("h3","",data.canonical));
      const text=node("div","esv-passage-text",data.text);
      const player=node("section","esv-official-player");player.setAttribute("aria-label","Official ESV audio");
      const listen=node("button","btn primary","Listen to official ESV");listen.type="button";
      const message=node("p","bible-footnote","Official recorded audio for this passage. Internet required.");
      message.setAttribute("role","status");
      player.append(listen,message);
      listen.onclick=async()=>{
        if(!guard()||listen.disabled)return;
        listen.disabled=true;message.textContent="Opening official recording…";
        try{
          const recording=await api.request("audio",plan.reference,controller.signal);
          if(!guard())return;
          if(!api.sameBounds(data,recording))throw Error("The audio and displayed text did not match. Try another passage.");
          const audio=node("audio","esv-audio");audio.controls=true;audio.preload="none";audio.setAttribute("aria-label","ESV "+data.canonical);
          audio.src=api.audioUrl(recording.audioUrl,recording.start,recording.end);
          audio.addEventListener("play",()=>{if(guard())window.StewardReaderAudio?.stop?.();});
          audio.addEventListener("error",()=>{
            if(!guard()||esvAudio!==audio)return;
            audio.hidden=true;listen.hidden=false;listen.disabled=false;
            listen.textContent="Retry official audio";
            message.textContent="The official recording could not play. Check your connection and retry.";
          });
          if(esvAudio)esvAudio.remove();
          esvAudio=audio;listen.hidden=true;player.insertBefore(audio,message);
          message.textContent="Official recording from Crossway. Play or pause here; no reading checkmark is changed.";
          try{await audio.play();}catch{if(guard()&&!audio.hidden)message.textContent="Press Play to start the official recording.";}
        }catch(error){if(guard()){listen.disabled=false;message.textContent=error.message||"Official audio is unavailable.";}}
      };
      const paging=node("div","esv-passage-paging");
      if(plan.prev!==null){const b=action("Previous verses","esv-part");b.dataset.offset=String(plan.prev);paging.append(b);}
      if(plan.next!==null){const b=action("Next verses","esv-part");b.dataset.offset=String(plan.next);paging.append(b);}
      const attribution=node("div","bible-attribution");
      const link=node("a","worship-link","ESV.org");link.href="https://www.esv.org/";link.target="_blank";link.rel="noopener noreferrer";
      const copyright=node("details","esv-copyright");
      copyright.append(node("summary","","ESV copyright and usage"),node("p","","Scripture quotations marked ESV are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. The ESV may not be translated into any other language."),node("p","","Users may not copy or download more than 500 verses of the ESV Bible or more than one half of any book of the ESV Bible."));
      attribution.append(node("p","","Official English Standard Version text and recordings, supplied by Crossway."),link,copyright);
      textHost.replaceChildren(header,player,text,paging,attribution);
      statusHost.textContent="ESV · Online reading and official audio";
      // No call to setContent, no extracted speech blocks and no cache.
      renderedChapter="";
      textHost.scrollTop=0;
    }catch(error){
      if(!guard())return;
      const panel=node("div","bible-empty");panel.append(node("h3","","Official ESV is unavailable"),node("p","",error.message||"Try again when connected."),action("Try again","retry","btn primary"),action("Use my offline ESV","esv-offline"),action("Read this session offline with BSB","switch-bsb"));
      textHost.replaceChildren(panel);statusHost.textContent="ESV is not connected right now.";
    }
  }
  async function render() {
    stopOfficialEsv();
    readerTools?.clear("Opening Scripture. Read Aloud is available when local text has loaded.");
    rememberVerse();
    renderedChapter="";
    if(savePlaceButton)savePlaceButton.hidden=true;
    const ticket=++readerTicket;
    lastPreference=preference();
    const code=readingCode();
    esvOnline=code==="ESV"&&!esvPersonal&&!!window.StewardESV;
    setEsvButton(code);
    // Settings shows the persisted edition, not the temporary fallback.
    translationSelect.value=preference();
    onlineLink.href=externalLink(code,current.selection||current.book+" "+current.chapter);
    onlineLink.textContent=code==="LSB"?"Official LSB reader ↗":`Read ${code} online ↗`;
    statusHost.textContent="Loading Scripture…";
    textHost.innerHTML=`<div class="bible-empty">Opening ${escapeHtml(label(code))}…</div>`;
    let index;
    try {
      index=await loadManifest();
      if(ticket!==readerTicket)return;
      updateOptions(index);
      if(code==="ESV"&&esvOnline){await renderOfficialEsv(ticket);return;}
      let book=null,stored=null,personal=null,mapped=false,navigationError=null;
      if(code==="BSB")book=await loadBsbBook(current.book,index);
      else if(code==="WEB")book=await loadWebBook(current.book);
      else {
        personal=await getPersonalFile(code);stored=await getImport(code);
        if(ticket!==readerTicket)return;
        const slot=archiveLink(code,'json')?'json':archiveLink(code,'file')?'file':null,drive=window.StewardDriveArchive;
        if(!personal&&!stored&&slot&&drive?.status().connected&&!window.StewardActivity?.metered()){
          statusHost.textContent='Downloading your matching private Bible from Drive…';
          try{const r=await drive.restoreBible(code,slot,()=>ticket===readerTicket&&preference()===code);if(ticket!==readerTicket)return;if(r){if(slot==='file')personal=r;else stored=r;}}
          catch(error){if(ticket!==readerTicket)return;missingTranslation(code,null);statusHost.textContent=error.message;return;}
        }
        if(code==="ESV"&&personal?.kind==="epub"&&
           personal.navigation?.format==="crossway-esv-verses-v1"){
          try {
            const bookIndex=index.books.findIndex(b=>b.name===current.book);
            if(bookIndex<0)throw new Error("Bible book is not recognized.");
            const chapter=Number(current.chapter);
            const verses=await window.StewardLocalReader.readBibleChapter(
              personal.blob,bookIndex+1,chapter);
            const chapters=[];
            chapters[chapter-1]=verses;
            book={chapters};mapped=true;
          }catch(error){navigationError=error;}
        }
        if(!mapped){
          book=stored?.books?.find(b=>b.name===current.book)||null;
        }
      }
      if(ticket!==readerTicket)return;
      if(book)showVerses(book,code,{focus:mapped});
      else {
        missingTranslation(code,stored,personal);
        if(navigationError)statusHost.textContent=
          "Could not open this passage automatically: "+navigationError.message+
          ". You can use the general EPUB reader or reimport the correct ESV file.";
      }
    } catch(error) {
      if(ticket!==readerTicket)return;
      if(code==="WEB"){
        missingTranslation(code,null);
        statusHost.textContent="WEB Updated download unavailable: "+error.message;
        return;
      }
      statusHost.textContent="Bible reader could not load.";
      textHost.innerHTML=`<div class="bible-empty"><h3>Not available yet</h3>
        <p>${escapeHtml(error.message)}</p>
        <p>Open Steward online once to download the public-domain BSB for offline use.</p>
        <div class="worship-actions"><button class="btn secondary" type="button" data-bible-action="retry">Try again</button></div></div>`;
    }
  }
  const pageResumeKey="steward.bible.context.v1";
  const pageScope=()=>{try{return localStorage.getItem("steward.cloud.owner")||"local";}catch{return "local";}};
  function rememberPage(){
    if(!readerActive||bridge.activeTab?.()!=="bible")return;
    try{const verse=renderedChapter===chapterRef()?currentVerse():pendingVerse||0;
      const planId=notePassageId?bridge.snapshot().worship.activePlanId:null;
      sessionStorage.setItem(pageResumeKey,JSON.stringify({scope:pageScope(),independent:independentReading,ref:current.selection||chapterRef(),returnTab,verse,passageId:notePassageId,planId}));}catch{}
  }
  function resumePage(){
    try{
      const r=JSON.parse(sessionStorage.getItem(pageResumeKey)||"null");
      if(r?.scope===pageScope()&&r.independent===false&&typeof r.ref==="string"&&r.ref.length<=120){
        const validNote=typeof r.passageId==="string"&&r.passageId.length<=100&&r.planId===bridge.snapshot().worship.activePlanId&&window.StewardWorship?.hasPassage?.(r.passageId);
        open(r.ref,{returnTab:r.returnTab,verse:r.verse,passageId:validNote?r.passageId:null});return;
      }
    }catch{}
    open(null,{independent:true});
  }
  function open(ref,options={}) {
    stopOfficialEsv();esvOnline=false;esvPersonal=false;sessionBsb=false;esvOffset=0;esvKey="";
    window.StewardReaderAudio?.stop?.();
    rememberVerse();
    flushReaderNotes();
    renderedChapter="";
    const source=bridge.activeTab?.();
    if(source&&source!=="bible")returnTab=source;
    else if(["worship","study","books","help","settings","today","more"].includes(options.returnTab))returnTab=options.returnTab;
    notePassageId=typeof options?.passageId==="string"?options.passageId:null;
    independentReading=options.independent===true;
    current=parseRef(independentReading?(ref||resumeIndependent()):(ref||"Mark 1"));
    const resumeVerse=Number.isInteger(options.verse)&&options.verse>0&&options.verse<=190?options.verse:0;
    pendingVerse=resumeVerse||(independentReading?savedVerse():0);
    rememberIndependent();
    if(independentReading&&options.verse)writeLocal(placeKey,{ref:chapterRef(),verse:pendingVerse});
    if(optionsPanel)optionsPanel.hidden=true;
    if(bookmarkPanel)bookmarkPanel.hidden=true;
    const sources=document.getElementById("bible-reader-sources");if(sources)sources.open=false;
    if(jumpRow)jumpRow.hidden=!independentReading;
    const studyShortcut=document.getElementById('bible-study-shortcut');
    if(studyShortcut)studyShortcut.hidden=!independentReading||!bridge.isSetupReady?.();
    if(jumpInput)jumpInput.value="";
    dialog.querySelector('[data-bible-action="reading-options"]')?.setAttribute("aria-expanded","false");
    setFocusMode(false);
    applyReaderTheme();applyReadingStyle();configureReaderNotes();
    if(contextLabel)contextLabel.textContent=independentReading?"INDEPENDENT READING":"SELECTED PASSAGE · YOUR INDEPENDENT PLACE IS SAVED";
    if(returnButton){
      returnButton.hidden=independentReading;
      const labels={worship:"Worship",study:"Personal study",books:"Books",help:"Help",settings:"Settings",today:"Today"};
      returnButton.textContent="← "+(labels[returnTab]||"Back");
    }
    readerActive=true;
    bridge.showBiblePage?.();
    rememberPage();textHost.scrollTop=0;
    render();
  }
  function leavePage({discard=false,keepAudio=false}={}) {
    if(!readerActive)return;
    stopOfficialEsv();
    if(esvOnline){textHost.replaceChildren();esvOnline=false;setEsvButton(preference());}
    readerTools?.clear(undefined,'text',{keepAudio:keepAudio&&!discard});
    if(!discard)rememberVerse();
    readerActive=false;renderedChapter="";pendingVerse=0;
    setFocusMode(false);
    ++readerTicket;
    if(!discard)flushReaderNotes();
    else if(noteTimer){clearTimeout(noteTimer);noteTimer=null;}
    notePassageId=null;
    independentReading=false;
    showReaderNotes(false);
  }
  function close(options={}) {
    leavePage(options);
    bridge.returnFromBible?.(returnTab);
  }
  async function changeChapter(steps) {
    const ticket=readerTicket;
    try{
      const m=await loadManifest();
      if(!readerActive||ticket!==readerTicket)return;
      const i=m.books.findIndex(b=>b.name===current.book);
      if(i<0)return;
      const wanted=current.chapter+steps;
      if(wanted>=1 && wanted<=m.books[i].chapters){current.chapter=wanted;}
      else if(wanted<1 && i>0){
        current.book=m.books[i-1].name;current.chapter=m.books[i-1].chapters;
      }else if(wanted>m.books[i].chapters && i+1<m.books.length){
        current.book=m.books[i+1].name;current.chapter=1;
      }else return;
      current.from=null;current.to=null;
      current.selection=current.book+" "+current.chapter;
      pendingVerse=0;renderedChapter="";
      rememberIndependent();
      if(independentReading)writeLocal(placeKey,{ref:chapterRef(),verse:1});
      render();
      textHost.scrollTop=0;
    }catch(error){statusHost.textContent=error.message;}
  }
  async function continuePreparedAudio(voice){
    const a=window.StewardReaderAudio,store=window.StewardSavedAudio,ticket=readerTicket,code=readingCode();
    if(!readerActive||!independentReading||!['BSB','WEB'].includes(code)||!a?.snapshot().prefs.bibleAutoNext||!store?.status().available)return false;
    const prior=a.snapshot().id,guard=()=>readerActive&&independentReading&&ticket===readerTicket&&readingCode()===code&&a.snapshot().state==='ended'&&a.snapshot().id===prior&&a.snapshot().prefs.bibleAutoNext;
    try{
      const m=await loadManifest();if(!guard())return false;
      const i=m.books.findIndex(b=>b.name===current.book);if(i<0)return false;
      const next=current.chapter<m.books[i].chapters?{book:current.book,chapter:current.chapter+1}:i+1<m.books.length?{book:m.books[i+1].name,chapter:1}:null;
      if(!next)return false;
      const book=code==='BSB'?await loadBsbBook(next.book,m):await loadWebBook(next.book);
      const verses=book?.chapters?.[next.chapter-1];if(!guard()||!Array.isArray(verses))return false;
      const ref=next.book+' '+next.chapter,source={id:'bible:'+code+':'+ref+':'+ref+':displayed',owner:'bible',blocks:verses.flatMap((text,i)=>text==null||text===''?[]:[{text:String(text),label:'Verse '+(i+1)}])};
      if(!await store.lookup(a.prepare(source),voice)||!guard()){if(guard())bridge.notice('Next chapter needs saved narration. Prepare it when ready.');return false;}
      current.book=next.book;current.chapter=next.chapter;current.from=current.to=null;current.selection=ref;pendingVerse=0;renderedChapter='';
      rememberIndependent();writeLocal(placeKey,{ref,verse:1});await render();
      const real=readerTools?.sourceForPlay?.();
      if(!readerActive||readerTicket!==ticket+1||!independentReading||chapterRef()!==ref||readingCode()!==code||!a.snapshot().prefs.bibleAutoNext||a.snapshot().owner||!real||a.prepare(real).key!==a.prepare(source).key||!a.snapshot().voice?.key.startsWith('kokoro:'+voice+'|'))return false;
      a.play(real,{requireSaved:true});return true;
    }catch{return false;}
  }
  function normalizedBooks(raw,manifest) {
    const candidates = Array.isArray(raw?.books) ? raw.books :
      raw && typeof raw==="object" ? Object.entries(raw).map(([name,chapters])=>({name,chapters})) : [];
    const accepted=new Map(manifest.books.map(b=>[b.name.toLowerCase(),b]));
    const books=[], seen=new Set();
    for(const rawBook of candidates) {
      const name=String(rawBook?.name||"").trim();
      const match=accepted.get(name.toLowerCase());
      if(!match || seen.has(match.name))continue;
      const rawChapters=rawBook.chapters;
      const chapterArray=Array.isArray(rawChapters) ? rawChapters :
        rawChapters && typeof rawChapters==="object" ? Array.from({length:match.chapters},(_,i)=>rawChapters[String(i+1)]) : [];
      if(!chapterArray.length)continue;
      const parsed=[];
      for(let i=0;i<Math.min(match.chapters,chapterArray.length);i++){
        const c=chapterArray[i];
        let verses=[];
        if(Array.isArray(c)) verses=c.map(v=>typeof v==="string"?v:String(v?.text||""));
        else if(c && typeof c==="object"){
          const entries=Object.entries(c).filter(([k])=>/^[1-9][0-9]*$/.test(k)).sort((a,b)=>Number(a[0])-Number(b[0]));
          for(const [v,text] of entries) if(Number(v)<=190)verses[Number(v)-1]=typeof text==="string"?text:String(text?.text||"");
        }
        parsed.push(Array.from(verses.slice(0,190),v=>String(v||"").slice(0,5000)));
      }
      if(parsed.some(v=>v.some(Boolean))){books.push({name:match.name,chapters:parsed});seen.add(match.name);}
    }
    return books;
  }
  async function importFile(file) {
    if(!file)return;
    const t=accountToken(),code=preference();
    if(PUBLIC.has(code))throw new Error("Public-domain translations use their separate offline download controls.");
    const name=String(file.name||"");
    if(/\.(pdf|epub)$/i.test(name)){
      const yes=await savePersonalFile(code,file);
      if(yes){
        renderSettings();if(readerActive)render();
        const storedFile=await getPersonalFile(code);
        bridge.notice?.(storedFile?.navigation?.format==="crossway-esv-verses-v1"?
          "Personal ESV ready. Open Scripture and choose Personal ESV copy under Other Bible options.":
          label(code)+" saved on this device. This EPUB/PDF uses the general reader.");
      }
      return;
    }
    if(!/\.json$/i.test(name))throw new Error("Choose .json, .epub or .pdf.");
    if(file.size>20_000_000)throw new Error("Structured JSON Bible import limit is 20 MB.");
    const previous=await getImport(code),link=archiveLink(code,'json');checkAccount(t);
    const m=await loadManifest();
    let parsed;
    try{parsed=JSON.parse(await file.text());}
    catch{throw new Error("The selected file isn't valid JSON.");}
    const books=normalizedBooks(parsed,m);
    if(!books.length)throw new Error("No canonical book/chapter/verse structure found.");
    const detected=String(parsed?.id||parsed?.abbrev||"").toUpperCase();
    if(VALID.includes(detected)&&detected!==code)
      throw new Error("File identifies itself as "+detected+". Select that translation first.");
    if(!window.confirm("Confirm you have the right to import this "+code+" Bible text for personal use. "+(link?"A new edition will replace the linked edition after backup; the previous archive is kept.":"")))return;
    checkAccount(t);const normalized=normalizedBooks({books},m),digest=window.crypto?.subtle?await window.StewardBookPackage.hash(JSON.stringify({books:normalized})):'';checkAccount(t);
    await changeImport(code,previous,()=>({id:code,displayName:label(code),books:normalized,storedAt:new Date().toISOString(),fileDigest:digest}),()=>accountValid(t)&&preference()===code,true);
    checkAccount(t);if(link&&link.digest!==digest&&!bridge.updateBibleArchive(code,'json',null,link))throw Error('Bible saved locally; the linked edition changed. Review library backup.');
    window.dispatchEvent(new Event('steward:book-file-saved'));
    renderSettings();if(readerActive)render();
    bridge.notice?.(code+" structured Bible saved on this device ("+books.length+" books).");
  }
  const offlineJobs={BSB:{running:false,message:"",failed:false},WEB:{running:false,message:"",failed:false}};
  function webPath(path){return typeof path==="string"&&/^assets\/bibles\/webu-[a-zA-Z0-9_-]+\.json$/.test(path);}
  function offlineState(code){
    const job=offlineJobs[code],button=$(code==="BSB"?"bible-save-offline":"bible-install-web"),line=$(code==="BSB"?"bible-offline-status":"bible-web-status");
    if(button){button.disabled=job.running;button.textContent=job.running?"Saving offline…":(job.failed?"Retry ":"Save ")+(code==="BSB"?"BSB offline":"WEB Updated offline");}
    if(line&&job.message)line.textContent=job.message;
    if(code==="WEB"&&job.running&&$("bible-remove-web"))$("bible-remove-web").disabled=true;
  }
  async function hasFiles(cacheName,paths){
    if(!window.caches)return false;
    const cache=await window.caches.open(cacheName);
    const found=await Promise.all(paths.map(x=>cache.match(url(x))));
    return found.every(r=>r?.ok);
  }
  async function bsbFiles(){
    const m=await loadManifest();
    return ["assets/bibles/manifest.json",...new Set(m.books.map(b=>b.file))];
  }
  async function verifyOffline(){return hasFiles(SHELL_CACHE,await bsbFiles());}
  async function webFiles(){
    const index=await loadWebManifest(),files=["assets/bibles/webu-manifest.json",...new Set(index.books.map(b=>b.file))];
    if(!files.every(webPath))throw Error("WEB Updated file index is invalid.");
    return files;
  }
  async function verifyWebOffline(){return hasFiles(WEB_CACHE,await webFiles());}
  async function savePublicOffline(code){
    const job=offlineJobs[code];if(job.running)return;
    job.running=true;job.failed=false;job.message="Checking "+code+" offline files…";offlineState(code);
    const task=window.StewardActivity?.start("Downloading "+code+" offline Bible","activity");
    const okText=code==="BSB"?"✓ Entire BSB ready offline on this device (66 books).":"✓ WEB Updated ready offline (66 books).";
    try{
      if(!window.caches)throw Error("Offline caching is not supported in this browser.");
      const files=await (code==="BSB"?bsbFiles():webFiles()),cache=await window.caches.open(code==="BSB"?SHELL_CACHE:WEB_CACHE);
      for(let i=0;i<files.length;i++){
        job.message="Saving "+code+" offline: "+(i+1)+"/"+files.length+" files…";offlineState(code);
        window.StewardActivity?.progress(task,Math.round(i/files.length*95));
        const target=url(files[i]),hit=await cache.match(target);
        if(hit?.ok)continue;
        const response=await fetch(target,{signal:AbortSignal.timeout(60000)});
        if(!response.ok)throw Error("A Bible file could not download (HTTP "+response.status+").");
        await cache.put(target,response);
      }
      if(!await hasFiles(code==="BSB"?SHELL_CACHE:WEB_CACHE,files))throw Error("Offline files could not be verified.");
      job.message=okText;window.StewardActivity?.progress(task,100);
      window.StewardActivity?.finish(task,code+" offline Bible ready","All expected public Bible files are available on this device.","activity");
    }catch(e){
      const reason=e.name==="QuotaExceededError"?"Browser storage is full.":e.name==="TimeoutError"?"Connection stalled.":e instanceof TypeError?"Network connection failed.":e.message;
      job.failed=true;job.message="Offline download incomplete: "+reason+" Completed files are kept. Retry when connected.";
      window.StewardActivity?.finish(task,code+" download needs attention","Open Bible translation settings to retry. Completed files are kept.","activity");
    }finally{
      job.running=false;renderSettings();
      if(code==="WEB"&&readerActive&&preference()==="WEB")render();
    }
  }
  async function ensureOffline(){return savePublicOffline("BSB");}
  async function installWebOffline(){return savePublicOffline("WEB");}
  async function removeWebOffline(){
    if(offlineJobs.WEB.running||!window.confirm("Remove WEB Updated offline files from this device? BSB remains installed."))return;
    try{
      if(!window.caches)throw Error("Offline caching is not supported.");
      // Remove only public WEB entries, including legacy copies, so an old
      // shell can never make removed files appear installed again.
      for(const name of await window.caches.keys()){
        if(name!==WEB_CACHE&&!/^steward-shell-v\d+$/.test(name))continue;
        const cache=await window.caches.open(name);
        for(const request of await cache.keys()){
          const u=new URL(request.url),root=new URL("./",document.baseURI);
          if(u.origin===root.origin&&u.pathname.startsWith(root.pathname)&&webPath(u.pathname.slice(root.pathname.length)))await cache.delete(request);
        }
      }
      for(const path of chunkCache.keys())if(webPath(path))chunkCache.delete(path);
      webManifestPromise=undefined;
      offlineJobs.WEB.message="WEB Updated offline pack removed.";offlineJobs.WEB.failed=false;
      renderSettings();bridge.notice?.("WEB Updated offline pack removed.");
    }catch(e){offlineJobs.WEB.message="WEB removal incomplete: "+e.message;renderSettings();}
  }

  function selectHtml(id) {
    const value=preference();
    return `<select id="${id}" aria-label="Preferred Bible translation">
      ${VALID.map(code=>`<option value="${code}"${code===value?" selected":""}>${escapeHtml(label(code))}</option>`).join("")}
    </select>`;
  }
  function renderSettings() {
    // Updating a translation redraws the panel; keep the viewport in place.
    const settingsVisible = document.getElementById("screen-settings")?.hidden === false;
    const scrollPosition = settingsVisible ? window.scrollY : null;
    const code=preference(),id=++offlineStatusTicket;
    const advancedOpen=settings.querySelector?.("#bible-advanced-settings")?.open===true;
    settings.innerHTML=`<div class="section-top"><div>
      <h2>Bible translation</h2><p>ESV opens the official online edition by default. Personal copies and offline downloads are optional.</p>
      </div></div>
      <div class="bible-settings-form"><label for="bible-default-translation">Preferred translation</label>
        ${selectHtml("bible-default-translation")}
      </div>
      <div class="bible-storage-row"><span class="bible-storage-icon" aria-hidden="true">↓</span><div>
        <strong>BSB · Complete public-domain Bible</strong>
        <p id="bible-offline-status">Checking offline availability…</p>
        <button type="button" class="btn secondary" id="bible-save-offline">Save BSB offline</button>
      </div></div>
      <details id="bible-advanced-settings" class="bible-advanced-settings"${advancedOpen?" open":""}>
        <summary>Personal copies &amp; additional offline editions</summary>
      <div class="bible-storage-row"><span class="bible-storage-icon" aria-hidden="true">↓</span><div>
        <strong>WEB Updated · Optional public-domain offline Bible</strong>
        <p id="bible-web-status">Checking WEB offline availability…</p>
        <button type="button" class="btn secondary" id="bible-install-web">Save WEB Updated offline</button>
        <button type="button" class="btn text" id="bible-remove-web" hidden>Remove WEB device copy</button>
      </div></div>
      <div class="bible-storage-row"><span class="bible-storage-icon" aria-hidden="true">◇</span><div>
        <strong>${escapeHtml(label(code))}</strong>
        <p id="bible-import-status">${PUBLIC.has(code)?
          code==="BSB"?"Bundled public-domain translation.":"Use Save WEB Updated offline above.":
          "Checking whether this device has an authorized personal copy…"}</p>
        ${code==="ESV"?esvGuide("bible-esv-guide",true):""}
        ${!PUBLIC.has(code)?`<button type="button" class="btn secondary" id="bible-import-button">Import EPUB/PDF/JSON</button>
          <button type="button" class="btn secondary" id="bible-read-owned" hidden>Read imported EPUB/PDF</button>
          <button type="button" class="btn text" id="bible-remove-owned" hidden>Remove EPUB/PDF</button>
          <button type="button" class="btn text" id="bible-remove-import" hidden>Remove device copy</button><button type="button" class="btn text" data-tab="storage">Library sync settings</button>`:""}
      </div></div>
      <p class="bible-footnote">ESV, LSB, NASB 1995, NASB 2020, CSB and NKJV are copyrighted. Steward does not redistribute them. Purchased ebooks may be DRM-protected or restricted from import; use only files you're entitled to store. BSB and WEB Updated are public domain. Personal files remain local by default and can be privately encrypted and backed up with your consent.</p>
      <p class="bible-footnote">Publisher editions and permissions:
        <a href="https://www.crossway.org/bibles/" target="_blank" rel="noopener noreferrer">ESV</a> ·
        <a href="https://lsbible.org/" target="_blank" rel="noopener noreferrer">LSB</a> ·
        <a href="https://www.lockman.org/" target="_blank" rel="noopener noreferrer">NASB</a> ·
        <a href="https://csbible.com/" target="_blank" rel="noopener noreferrer">CSB</a> ·
        <a href="https://www.thomasnelsonbibles.com/" target="_blank" rel="noopener noreferrer">NKJV</a>.
        Buying a file does not guarantee it is exportable or app-importable.</p></details>`;
    if (scrollPosition !== null) window.scrollTo({ top: scrollPosition, behavior: "instant" });
    offlineState("BSB");offlineState("WEB");
    verifyOffline().then(yes=>{
      if(id!==offlineStatusTicket)return;
      const line=$("bible-offline-status");
      if(!yes&&!offlineJobs.BSB.running&&offlineJobs.BSB.message.startsWith("✓"))offlineJobs.BSB.message="";
      if(line&&!offlineJobs.BSB.message)line.textContent=yes?"✓ Complete 66-book BSB available offline.":
        "Tap Save BSB offline while connected to download missing volumes.";
    }).catch(()=>{
      if(id!==offlineStatusTicket)return;
      const line=$("bible-offline-status");if(line&&!offlineJobs.BSB.message)line.textContent="Offline availability not yet verified.";
    });
    verifyWebOffline().then(yes=>{
      if(id!==offlineStatusTicket)return;
      const line=$("bible-web-status");
      if(!yes&&!offlineJobs.WEB.running&&offlineJobs.WEB.message.startsWith("✓"))offlineJobs.WEB.message="";
      if(line&&!offlineJobs.WEB.message)line.textContent=yes?"✓ Complete 66-book WEB Updated ready offline.":
        "Not fully installed. Tap Save WEB Updated offline while connected.";
      const remove=$("bible-remove-web");if(remove){remove.hidden=!yes&&!offlineJobs.WEB.failed;remove.disabled=offlineJobs.WEB.running;}
    }).catch(e=>{
      if(id!==offlineStatusTicket)return;
      const line=$("bible-web-status");if(line&&!offlineJobs.WEB.message)line.textContent="WEB pack not yet available: "+e.message;
    });
    if(!PUBLIC.has(code)){
      const token=accountToken();
      // Wait for both storage checks so the guide never flashes for an
      // already installed EPUB, PDF, or structured Bible.
      Promise.all([getPersonalFile(code),getImport(code)]).then(([file,record])=>{
        if(id!==offlineStatusTicket||!accountValid(token))return;
        const open=$("bible-read-owned"),remove=$("bible-remove-owned"),removeImport=$("bible-remove-import");
        if(open)open.hidden=!file;
        if(remove)remove.hidden=!file;
        if(removeImport)removeImport.hidden=!record;
        const guide=$("bible-esv-guide");if(guide)guide.hidden=Boolean(file||record);
        const line=$("bible-import-status");
        if(line)line.textContent=record?
          `✓ Structured JSON: ${record.books.length} books mapped by chapter/verse.`:
          file?.navigation?.format==="crossway-esv-verses-v1"?
            "✓ Personal ESV EPUB indexed. Choose Personal ESV copy in the reader to open matching passages offline.":
          file?`✓ ${file.kind.toUpperCase()} stored locally (${(file.size/1048576).toFixed(1)} MB). This edition uses the general reader.`:
            "No import on this device. Follow the licensed online reader or import your own file.";
        if(open&&file)open.textContent=file.navigation?.format==="crossway-esv-verses-v1"?
          "Open auto-navigating ESV Bible":"Read imported EPUB/PDF";
      });
    }
  }
  async function handleSettings(event) {
    const select=event.target.closest("#bible-default-translation");
    if(event.type==="change"&&select){setPreferred(select.value);return;}
    if(event.type!=="click")return;
    if(event.target.closest("#bible-import-button")){fileInput.click();return;}
    if(event.target.closest("#bible-read-owned")){try{await readPersonalFile(preference());}catch(e){bridge.notice?.(e.message);}return;}
    if(event.target.closest("#bible-remove-owned")){
      const code=preference();
      if(PUBLIC.has(code))return;
      if(!window.confirm("Remove your personal "+code+" EPUB/PDF from this device? Any existing encrypted Drive backup is kept."))return;
      try{await window.StewardBookFiles.remove(personalFileKey(code));renderSettings();bridge.notice?.("Device copy removed.");}
      catch(e){bridge.notice?.(e.message);}
      return;
    }
    if(event.target.closest("#bible-save-offline")){await ensureOffline();return;}
    if(event.target.closest("#bible-install-web")){await installWebOffline();return;}
    if(event.target.closest("#bible-remove-web")){await removeWebOffline();return;}
    if(event.target.closest("#bible-remove-import")){
      const code=preference();
      if(PUBLIC.has(code))return;
      if(!window.confirm(`Remove your locally imported ${code} file from this device? Any existing encrypted Drive backup is kept.`))return;
      try{await removeImport(code);renderSettings();bridge.notice?.(code+" local copy removed.");}
      catch(e){bridge.notice?.(e.message);}
    }
  }
  async function handleReader(event) {
    const target=event.target;
    if(event.type==="change"){
      if(target===themeModeSelect){setReaderThemeMode(target.value);return;}
      if(target===sizeSelect||target===spacingSelect){
        rememberVerse();
        readingStyle={size:Number(sizeSelect?.value)||19,spacing:Number(spacingSelect?.value)||1.8};
        writeLocal(styleKey,readingStyle);applyReadingStyle();
        if(independentReading)restoreVerse(savedVerse());
        return;
      }
      if(target===translationSelect){setPreferred(target.value);return;}
      if(target===bookSelect){current.book=target.value;current.chapter=1;current.from=null;current.to=null;}
      if(target===chapterSelect){current.chapter=Number(target.value);current.from=null;current.to=null;}
      if(target===bookSelect || target===chapterSelect){
        current.selection=current.book+" "+current.chapter;
        pendingVerse=0;renderedChapter="";
        rememberIndependent();
        if(independentReading)writeLocal(placeKey,{ref:chapterRef(),verse:1});
        render();textHost.scrollTop=0;
      }
      return;
    }
    if(event.type!=="click")return;
    const a=target.closest("[data-bible-action]")?.dataset.bibleAction;
    if(!a)return;
    if(a==="study-current"){
      if(!independentReading||!bridge.isSetupReady?.())return;
      rememberVerse();flushReaderNotes();
      window.StewardPersonalStudy?.openRhythm?.(chapterRef(),"personal");
      return;
    }
    if(a==="notes"){
      const wanted=Boolean(notePane?.hidden);
      showReaderNotes(wanted);
      try{localStorage.setItem("steward.bible.showNotes",String(wanted));}catch{}
      return;
    }
    if(a==="theme"){
      const next=dialog.dataset.readerTheme==="dark"?"light":"dark";
      setReaderThemeMode(next);
      return; // Keep the same book, verse, scroll position and page open.
    }
    if(a==="reading-options"){
      if(readerTools?.toggleSettings){readerTools.toggleSettings();return;}
      readerTools?.closeVoice();
      if(focusReading)setFocusMode(false);
      if(optionsPanel){optionsPanel.hidden=!optionsPanel.hidden;target.closest("[data-bible-action]")?.setAttribute("aria-expanded",String(!optionsPanel.hidden));}
      return;
    }
    if(a==="focus"){rememberVerse();setFocusMode(!focusReading);if(independentReading)restoreVerse(savedVerse());return;}
    if(a==="jump"){
      if(!independentReading||!jumpInput)return;
      const match=jumpInput.value.trim().match(/^(.+?)\s+(\d+)(?:\s*:\s*(\d+))?$/);
      if(!match){bridge.notice?.("Enter a book and chapter, for example John 3:16.");return;}
      const ticket=readerTicket;
      try{
        const manifest=await loadManifest();
        if(!readerActive||!independentReading||ticket!==readerTicket)return;
        const book=manifest.books.find(b=>b.name.toLowerCase()===match[1].trim().toLowerCase());
        const chapter=Number(match[2]),verse=match[3]?Number(match[3]):1;
        if(!book||!Number.isInteger(chapter)||chapter<1||chapter>book.chapters||!Number.isInteger(verse)||verse<1||verse>190){
          bridge.notice?.("Check the book, chapter and verse. Use the full book name.");return;
        }
        // Validate the reference against the offline public-domain chapter.
        const chapterText=await loadBsbBook(book.name,manifest);
        if(!readerActive||!independentReading||ticket!==readerTicket)return;
        if(!chapterText?.chapters?.[chapter-1]?.[verse-1]){bridge.notice?.("This verse could not be found. Check the reference.");return;}
        const ref=book.name+" "+chapter+(preference()==="ESV"&&window.StewardESV&&!esvPersonal&&!sessionBsb?":"+verse:"");
        open(ref,{independent:true,verse});
      }catch{bridge.notice?.("Reference navigation needs the local Bible index. Try again online.");}
      return;
    }
    if(a==="bookmarks"){if(bookmarkPanel){renderBookmarks();bookmarkPanel.hidden=!bookmarkPanel.hidden;}return;}
    if(a==="bookmark"){
      if(!independentReading||renderedChapter!==chapterRef())return;
      const verse=currentVerse();if(!verse)return;
      if(bookmarks.some(x=>x.book===current.book&&x.chapter===current.chapter&&x.verse===verse)){bridge.notice?.("Verse already saved.");return;}
      if(bookmarks.length>=100){bridge.notice?.("Saved verse limit reached. Remove a reference first.");return;}
      bookmarks.unshift({book:current.book,chapter:current.chapter,verse});writeLocal(bookmarksKey,bookmarks);
      renderBookmarks();markSavedVerses();bridge.notice?.("Saved "+chapterRef()+":"+verse+" on this device.");return;
    }
    if(a==="open-bookmark"||a==="remove-bookmark"){
      const i=Number(target.closest("[data-bible-action]")?.dataset.index);
      if(!Number.isInteger(i)||!bookmarks[i])return;
      if(a==="remove-bookmark"){bookmarks.splice(i,1);writeLocal(bookmarksKey,bookmarks);renderBookmarks();markSavedVerses();return;}
      const b=bookmarks[i];open(b.book+" "+b.chapter,{independent:true,verse:b.verse});return;
    }
    if(a==="esv-online"){if(preference()==="ESV"&&window.StewardESV){sessionBsb=false;esvPersonal=false;esvOffset=0;esvKey="";const sources=$("bible-reader-sources");if(sources)sources.open=false;render();}return;}
    if(a==="esv-offline"){sessionBsb=false;esvPersonal=true;esvOffset=0;esvKey="";const sources=$("bible-reader-sources");if(sources)sources.open=false;render();return;}
    if(a==="esv-part"){const offset=Number(target.closest("[data-bible-action]")?.dataset.offset);if(esvOnline&&Number.isInteger(offset)&&offset>=0){esvOffset=offset;render();}return;}
    if(a==="close"){close();return;}
    if(a==="prev"){changeChapter(-1);return;}
    if(a==="next"){changeChapter(1);return;}
    if(a==="drive-download"){
      const code=preference(),ticket=readerTicket,drive=window.StewardDriveArchive,slot=archiveLink(code,'json')?'json':'file';
      const valid=()=>ticket===readerTicket&&preference()===code;
      try{
        if(!drive?.status().connected){
          if(!drive?.status().available){bridge.notice?.('Sign in and unlock private sync, then connect Drive in Settings.');return;}
          if(!window.confirm('Connect your private Drive to download the exact Bible you backed up?'))return;
          await drive.connect();if(!valid())return;
        }
        if(window.StewardActivity?.metered()&&!window.confirm('Download your Bible using the current connection?'))return;
        const restored=await drive.restoreBible(code,slot,valid);if(!valid())return;
        if(restored)render();else statusHost.textContent='No matching Drive archive. Back up the original in Storage & sync first.';
      }catch(e){if(valid())statusHost.textContent=e.message;}return;
    }
    if(a==="import"){fileInput.click();return;}
    if(a==="open-owned"){
      try{await readPersonalFile(preference());}catch(e){bridge.notice?.(e.message);}
      return;
    }
    if(a==="switch-bsb"){if(preference()==="ESV"){sessionBsb=true;esvPersonal=false;render();}else setPreferred("BSB");return;}
    if(a==="save-web"){await installWebOffline();return;}
    if(a==="retry"){render();return;}
  }
  fileInput.addEventListener("change",async()=>{
    const file=fileInput.files?.[0];
    fileInput.value="";
    if(!file)return;
    try{await importFile(file);}
    catch(e){
      if(readerActive) statusHost.textContent=e.message;
      bridge.notice?.("Bible import failed: "+e.message);
    }
  });
  settings.addEventListener("change",handleSettings);
  settings.addEventListener("click",handleSettings);
  noteField?.addEventListener("input",()=>{
    if(!notePassageId)return;
    if(noteStatus)noteStatus.textContent="Saving…";
    if(noteTimer)clearTimeout(noteTimer);
    noteTimer=setTimeout(()=>{noteTimer=null;flushReaderNotes();},650);
  });
  noteField?.addEventListener("focusout",flushReaderNotes);
  textHost.addEventListener("click",event=>{
    if(notePane?.hidden||!notePassageId||!noteField)return;
    const num=event.target.closest?.(".bible-verse-num");
    const node=num?.closest?.(".bible-verse");
    if(!node?.id?.startsWith("bible-verse-"))return;
    const n=Number(node.id.slice("bible-verse-".length));
    if(!Number.isInteger(n)||n<1||n>190)return;
    const anchor="["+current.book+" "+current.chapter+":"+n+"] ";
    const prefix=noteField.value&& !noteField.value.endsWith("\n")?"\n":"";
    noteField.setRangeText(prefix+anchor,noteField.selectionStart,noteField.selectionEnd,"end");
    noteField.focus();noteField.dispatchEvent(new Event("input",{bubbles:true}));
  });
  textHost.addEventListener("scroll",rememberVerse,{passive:true});
  window.addEventListener("pagehide",()=>{stopOfficialEsv();rememberVerse();rememberPage();if(noteTimer)flushReaderNotes();});
  // Changing Steward's own appearance explicitly returns the Bible to
  // matching it. A separate Bible Day/Night selection is still available.
  window.addEventListener("steward:appearance-changed",()=>setReaderThemeMode("follow"));
  window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change",()=>{
    if(readerThemeMode()==="follow")applyReaderTheme();
  });
  dialog.addEventListener("change",handleReader);
  dialog.addEventListener("click",handleReader);

  function planUpdated(){
    const changed=lastPreference!==preference();
    if(changed){lastPreference=preference();sessionBsb=false;esvPersonal=false;esvOffset=0;esvKey="";}
    renderSettings();
    if(readerActive&&!notesSaving&&(changed||!esvOnline))render();
  }
  window.addEventListener("steward:worship-updated",planUpdated);
  window.addEventListener("steward:data-updated",planUpdated);
  window.StewardBible=Object.freeze({open,resumePage,continuePreparedAudio,leaveForListening:()=>close({keepAudio:true}),openQuick:()=>open(null,{independent:true}),leavePage,preferred:preference,renderSettings,ensureOffline,
    ensureWebOffline:installWebOffline,archiveCandidate,confirmBibleArchive,restoreBibleArchive,archiveLink,getImport,getPersonalFile});
  readerTools=window.StewardReaderTools?.mount({kind:"bible",root:dialog,content:textHost,
    before:noteWorkspace,appearanceHost:optionsPanel})||null;
  renderSettings();
})();
