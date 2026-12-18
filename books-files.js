/* Local EPUB/PDF files with explicitly authorized, encrypted personal Drive archives.
   File bytes never enter the synced plan or Firestore. */
(function stewardBookFiles(){
  "use strict";
  const root=document.getElementById("books-root");
  const bridge=window.StewardBridge;
  if(!root||!bridge?.updateBooks)return;
  const DB="steward.book-files.v1",STORE="files";
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function openDb(){
    return new Promise((resolve,reject)=>{
      if(!indexedDB)return reject(Error("IndexedDB is unavailable in this browser."));
      const req=indexedDB.open(DB,1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE,{keyPath:"id"});};
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error||Error("Local book storage failed."));
    });
  }
  async function transact(mode,operation){
    const db=await openDb();
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction(STORE,mode);
        const req=operation(tx.objectStore(STORE));
        req.onsuccess=()=>{if(mode==="readonly")resolve(req.result||null);};
        tx.oncomplete=()=>{if(mode!=="readonly")resolve(true);};
        req.onerror=()=>reject(req.error||Error("Book file action failed."));
        tx.onerror=()=>reject(tx.error||Error("Book file transaction failed."));
        tx.onabort=()=>reject(tx.error||Error("Book file transaction aborted."));
      });
    }finally{db.close();}
  }
  let accountEpoch=0,readSerial=0;
  const accountToken=()=>({epoch:accountEpoch,uid:window.__stewardNarrationOwner});
  const sameAccount=t=>t.epoch===accountEpoch&&t.uid===window.__stewardNarrationOwner;
  const check=t=>{if(!sameAccount(t))throw Error("Account changed. Book file action cancelled.");};
  const accountChanged=()=>{accountEpoch++;readSerial++;};
  window.addEventListener('steward:narration-owner',accountChanged);
  window.addEventListener('storage',e=>{if(e.key==='steward.cloud.owner')accountChanged();});
  async function ownerKey(t=accountToken()){
    const key=t.uid&&window.crypto?.subtle&&window.StewardBookPackage?await window.StewardBookPackage.hash('steward-drive-consent:'+t.uid):'';
    check(t);return key;
  }
  const rawGet=id=>transact("readonly",store=>store.get(id));
  async function get(id){
    const t=accountToken(),r=await rawGet(id);check(t);
    if(!r?.driveOwner)return r;
    return r.driveOwner===await ownerKey(t)?r:null;
  }
  // Atomic read/modify/write. Guard before the write and abort pending
  // transactions when the account changes. Never replace another owner's row.
  async function modifyFile(id,guard,change){
    const db=await openDb();
    try{return await new Promise((resolve,reject)=>{
      if(!guard()){reject(Error("Book or account changed."));return;}
      const tx=db.transaction(STORE,"readwrite"),st=tx.objectStore(STORE);
      const cancel=()=>{try{tx.abort();}catch{}};
      const crossTab=e=>{if(e.key==='steward.cloud.owner')cancel();};
      const changed=()=>{if(!guard())cancel();};
      window.addEventListener('steward:narration-owner',cancel);window.addEventListener('storage',crossTab);window.addEventListener('steward:books-updated',changed);window.addEventListener('steward:data-updated',changed);
      let reason=null,result=null;
      const done=()=>{window.removeEventListener('steward:narration-owner',cancel);window.removeEventListener('storage',crossTab);window.removeEventListener('steward:books-updated',changed);window.removeEventListener('steward:data-updated',changed);};
      const q=st.get(id);
      q.onsuccess=()=>{try{if(!guard())throw Error("Book or account changed.");const next=change(q.result||null);if(next===null)st.delete(id);else if(next!==undefined)st.put(next);result=next;}catch(e){reason=e;cancel();}};
      tx.oncomplete=()=>{done();resolve(result);};
      tx.onabort=tx.onerror=()=>{done();reject(reason||tx.error||Error("Book storage action cancelled."));};
    });}finally{db.close();}
  }
  const put=item=>transact("readwrite",store=>store.put(item)); // legacy internal fixture/cache entry
  async function remove(id){
    const t=accountToken(),key=await ownerKey(t);await window.StewardLocalReader?.pauseBookQueue?.(id);check(t);
    return modifyFile(id,()=>sameAccount(t),r=>{if(r?.driveOwner&&r.driveOwner!==key)throw Error("This file belongs to a different signed-in account.");return null;});
  }
  // Imported Bible rows share this existing file store, but never a book plan.
  // Legacy navigation/position upgrades must not silently adopt a file.
  const bibleId=id=>/^personal-bible-(ESV|LSB|NASB|NASB2020|CSB|NKJV)$/.test(id||'');
  const fileStamp=r=>r&&JSON.stringify([r.id,r.storedAt||'',r.kind,r.name,r.size,r.driveOwner||'',r.fileDigest||'']);
  async function changeBibleFile(id,expected,patch,guard=()=>true,adopt=false){
    if(!bibleId(id))throw Error('Invalid Bible file.');
    const t=accountToken(),key=await ownerKey(t);
    return modifyFile(id,()=>sameAccount(t)&&guard(),r=>{
      if(r?.driveOwner&&r.driveOwner!==key)throw Error('A different account owns this local Bible file.');
      if(fileStamp(r)!==fileStamp(expected))throw Error('The Bible file changed. No copy was replaced.');
      const next=typeof patch==='function'?patch(r):patch;
      if(!next||next.id!==id)throw Error('Invalid Bible file change.');
      return {...next,driveOwner:adopt?key:(r?.driveOwner||'')};
    });
  }
  const bookById=id=>bridge.snapshot().books.find(b=>b.id===id);
  async function archiveCandidate(id,key,allowLegacy){
    const t=accountToken();if(!key||key!==await ownerKey(t)||!bookById(id))throw Error("Book account changed.");
    const r=await get(id);check(t);
    if(!r||(!r.driveOwner&&!allowLegacy))return null;
    return r;
  }
  async function confirmArchive(id,record,meta,key,guard){
    const t=accountToken();if(key!==await ownerKey(t)||!guard())throw Error("Book or account changed.");
    await modifyFile(id,()=>sameAccount(t)&&guard(),r=>{
      if(!r||r.storedAt!==record.storedAt||r.kind!==record.kind||r.size!==record.size||r.name!==record.name||r.fileDigest!==record.fileDigest||r.driveOwner&&r.driveOwner!==key)throw Error("Local attachment changed. Backup kept, but not linked.");
      return {...r,driveOwner:key,fileDigest:meta.digest};
    });
    if(!guard()||!sameAccount(t))throw Error("Book changed before the backup could be linked.");
    let linked=false;
    const ok=bridge.updateBooks(all=>{const b=all.find(b=>b.id===id);if(window.StewardBookPackage.matches(b,meta)){b.driveFileDigest=meta.digest;linked=true;}});
    if(!ok||!linked)throw Error("Archive saved, but the plan could not be updated. Retry Backup & verify.");
    window.StewardBooks?.render?.();refreshControls();
    window.StewardActivity?.post('book-archive:'+meta.digest,'Book backup verified','An original book is encrypted in your private Drive. The local copy is kept.','books');
    return true;
  }
  async function restoreArchive(id,parsed,key,guard){
    const t=accountToken();if(key!==await ownerKey(t)||!guard())throw Error("Book or account changed.");
    const m=parsed.meta,book=bookById(id);
    if(!book?.driveFileDigest||!window.StewardBookPackage.matches(book,m))throw Error("The synced book edition changed.");
    const file=new File([parsed.blob],m.name,{type:parsed.blob.type});
    const outline=m.kind==="epub"?await analyzeEpub(file):null;check(t);
    if(m.kind==="epub"&&outline?.id!==m.outlineId)throw Error("Downloaded EPUB outline does not match the existing plan.");
    if(!guard())throw Error("Book or account changed before download could be saved.");
    const record={id,kind:m.kind,name:m.name,size:m.size,blob:file,outline,storedAt:new Date().toISOString(),driveOwner:key,fileDigest:m.digest};
    await modifyFile(id,()=>sameAccount(t)&&guard(),existing=>{
      if(existing)throw Error("A device copy already exists. It was not overwritten.");
      return record;
    });
    check(t);if(!guard())throw Error("Book changed after download; no reading progress was modified.");
    window.StewardBooks?.render?.();refreshControls();
    window.StewardActivity?.post('book-download:'+m.digest,'Book download completed','The exact original book is verified and available offline.','books');
    return record;
  }
  const notice=message=>bridge.notice?.(message);
  async function analyzeEpub(file){
    if(!window.StewardLocalReader?.inspectEpub)
      throw Error("The EPUB analyzer has not loaded. Refresh Steward while online.");
    return window.StewardLocalReader.inspectEpub(file);
  }
  async function getOutline(id){
    const t=accountToken(),record=await get(id);
    if(!record||record.kind!=="epub")return null;
    if(record.outline?.id&&record.outline?.units?.length&&record.outline?.sections?.length)
      return record.outline;
    // Older device-only outline caches lack reliable chapter roles/TOC labels.
    // Reanalysis adds local metadata without changing the existing outline ID.
    const outline=await analyzeEpub(record.blob);
    if(record.outline?.id&&record.outline.id!==outline.id)
      throw Error("This EPUB outline changed. Reattach the original book before replacing its plan.");
    check(t);await modifyFile(id,()=>sameAccount(t),r=>{if(!r||r.storedAt!==record.storedAt||r.name!==record.name||r.size!==record.size)throw Error('Book attachment changed.');return {...r,outline};});
    return outline;
  }
  function renderControls(book){
    return `<details class="books-detail-toggle books-file-details" id="books-file-details">
      <summary>${book.type==="physical"?"Optional digital copy":"Your offline book file"} · manage</summary>
      <p class="books-hint">Attach a lawfully acquired, DRM-free EPUB or PDF for offline reading. Files stay local by default. Optional private Google Drive backups use your existing encrypted sync key, not Firebase Storage.</p>
      <div class="worship-actions">
        <label class="btn secondary books-file-button">Choose EPUB or PDF
          <input id="books-digital-upload" type="file" accept=".epub,.pdf,application/epub+zip,application/pdf" data-id="${esc(book.id)}">
        </label>
        <button class="btn secondary" type="button" data-file-action="drive-pick" data-id="${esc(book.id)}">Choose from Drive</button>
        <button class="btn primary" type="button" data-file-action="open" data-id="${esc(book.id)}">Continue scheduled reading</button>
      </div>
      <details class="books-detail-toggle"><summary>Manage device copy</summary><div class="worship-actions"><button class="btn text" type="button" data-file-action="export" data-id="${esc(book.id)}">Export device copy</button><button class="btn text" type="button" data-file-action="remove" data-id="${esc(book.id)}">Remove device copy</button></div></details>
      <p class="books-hint">Last attached file size: ${book.mediaSize?(book.mediaSize/1048576).toFixed(1)+" MB":"none recorded"}.
        Your file picker may show Google Drive or other installed file providers. Browser storage may be cleared; keep your original backed up.</p>
      <details class="books-detail-toggle" id="book-drive-details">
        <summary>Private Google Drive book files</summary>
        <p class="books-hint" data-book-drive-status role="status">Connect your Drive to check private archives.</p>
        <button class="btn text" type="button" data-tab="storage">Storage &amp; sync settings</button>
        <details class="books-detail-toggle"><summary>Connection and automatic backup preferences</summary>
        <div class="worship-actions">
          <button class="btn secondary" type="button" data-file-action="drive-connect" data-id="${esc(book.id)}">Connect &amp; test Drive</button>
          <button class="btn text" type="button" data-file-action="drive-disconnect" data-id="${esc(book.id)}" hidden>Disconnect Drive</button>
        </div>
        <label><input type="checkbox" data-book-drive-auto disabled> Automatically back up my attached books</label>
        <p class="books-hint">New signed-in and verified attachments are backed up after opt-in. Back up your entire library in Storage &amp; sync once for older attachments. Only lawful private copies. Other devices fetch the matching book when needed.</p></details>
        <div class="worship-actions">
          <button class="btn secondary" type="button" data-file-action="drive-backup" data-id="${esc(book.id)}" disabled>Backup &amp; verify this book</button>
          <button class="btn secondary" type="button" data-file-action="drive-download" data-id="${esc(book.id)}" disabled>Download from Drive</button>
          <button class="btn text" type="button" data-file-action="drive-trash" data-id="${esc(book.id)}" disabled>Trash this book's Drive archive</button>
          <button class="btn text" type="button" data-file-action="drive-retry" data-id="${esc(book.id)}" hidden>Retry book backups</button>
        </div>
        <p class="books-hint" data-book-drive-file-status>Book files, narration and reading progress have separate cleanup controls.</p>
      </details>
    </details>`;
  }
  async function saveFile(input,bookId,knownOutline=null){
    if(!input||!bookId)return;
    const t=accountToken(),key=await ownerKey(t);
    const name=String(input.name||"");
    const kind=/\.epub$/i.test(name)?"epub":/\.pdf$/i.test(name)?"pdf":null;
    if(!kind)throw Error("Choose a .epub or .pdf file.");
    if(input.size<=0||input.size>40_000_000)throw Error("Book files must be between 1 byte and 40 MB.");
    const bytes=new Uint8Array(await input.slice(0,8).arrayBuffer());
    if(kind==="pdf"&&String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")
      throw Error("This file does not have a valid PDF signature.");
    if(kind==="epub"&&String.fromCharCode(...bytes.slice(0,2))!=="PK")
      throw Error("This file does not have a valid EPUB ZIP signature.");
    const original=bridge.snapshot().books.find(book=>book.id===bookId);
    if(!original)throw Error("Book was removed before import.");
    const attachment=b=>b&&JSON.stringify([b.id,b.type,b.mediaSize,b.epubOutlineId||'',b.driveFileDigest||'']);
    const unchanged=()=>sameAccount(t)&&attachment(bookById(bookId))===attachment(original);
    const outline=kind==="epub"?(knownOutline||await analyzeEpub(input)):null;
    check(t);
    // Ordinary offline imports still work when WebCrypto is unavailable.
    const digest=window.crypto?.subtle&&window.StewardBookPackage?await window.StewardBookPackage.hash(await input.arrayBuffer()):"";
    check(t);
    if(original.driveFileDigest&&digest!==original.driveFileDigest&&!window.confirm("This differs from the previously archived edition. Attach the new file? The previous Drive archive, reading plan and progress will be kept; backup the new edition separately."))return;
    await window.StewardLocalReader?.pauseBookQueue?.(bookId);check(t);
    if(!unchanged())throw Error("The book attachment changed before import. Try again.");
    await modifyFile(bookId,unchanged,r=>{
      if(r?.driveOwner&&r.driveOwner!==key)throw Error("This device has another account's file. It was not replaced.");
      return {id:bookId,kind,name,size:input.size,blob:input,outline,storedAt:new Date().toISOString(),driveOwner:key,fileDigest:digest};
    });
    check(t);if(!unchanged())throw Error('The plan changed after the local file was saved. Review its attachment before continuing.');
    const saved=bridge.updateBooks(all=>{
      const entry=all.find(b=>b.id===bookId);
      if(!entry)return;
      entry.type=kind;
      entry.mediaSize=input.size;
      entry.epubOutlineId=outline?.id||"";
      if(entry.driveFileDigest!==digest)entry.driveFileDigest="";
      entry.lastPosition="";
      entry.updatedAt=new Date().toISOString();
    });
    if(!saved)notice("File saved locally, but synced metadata did not save. Export a backup.");
    window.StewardBooks?.render?.();refreshControls();
    if(saved)window.dispatchEvent(new Event('steward:book-file-saved'));
    if(outline){
      if(!original.plan?.sessions?.length){
        try{
          await window.StewardBooks?.showAutomaticEpubPlan?.(bookId);
          notice("EPUB analyzed: automatic chapter-based reading plan ready to review. No AI or page mapping required.");
        }catch(error){
          notice("Automatic chapter planning is unavailable for this EPUB. The optional AI prompt can help.");
          await window.StewardBooks?.showEpubPrompt?.(bookId);
        }
      }else notice("EPUB saved locally. Your existing reading plan was left unchanged.");
    }else notice("PDF file saved locally. Your existing reading plan is available.");
  }
  async function readBook(id,sessionId=null){
    const t=accountToken(),read=++readSerial;
    const valid=()=>sameAccount(t)&&read===readSerial&&!!bookById(id);
    let book=bookById(id);if(!book)return;
    const schedule=window.StewardBookSchedule;
    const entry=(!sessionId&&schedule)?
      (schedule.dueSession(book,bridge.dayKey?.()||"",true)||
        schedule.nextSession(book,bridge.dayKey?.()||"")):null;
    let session=book.plan.sessions.find(s=>s.id===(sessionId||entry?.session?.id));
    if(!session){
      notice("Set up a reading plan first. Steward opens only the session you planned.");return;
    }
    let record=await get(id);if(!valid())return;
    if(!record&&book.driveFileDigest){
      const drive=window.StewardDriveArchive;
      if(!drive?.status().connected&&drive?.status().available&&window.confirm("This book is backed up in your private Drive. Connect and download it for offline reading?")){
        await drive.connect();if(!valid())return;
      }
      if(drive?.status().connected&&(!window.StewardActivity?.metered()||window.confirm("Download this book ("+(book.mediaSize/1048576).toFixed(1)+" MiB) using the current connection?"))){
        notice("Downloading the matching encrypted book from Google Drive…");
        record=await drive.restoreBook(id,valid);if(!valid())return;
        book=bookById(id);session=book.plan.sessions.find(s=>s.id===session.id);if(!session)return;
      }
    }
    if(!record){
      notice(book.driveFileDigest?"Connect Drive and download the matching archived book, or attach your original file.":"This device needs an EPUB/PDF copy. Attach the original file or back it up on your other device first.");
      document.getElementById("books-admin-details")?.setAttribute("open","");
      document.getElementById("books-file-details")?.setAttribute("open","");
      document.getElementById("book-drive-details")?.setAttribute("open","");
      return;
    }
    if(book.driveFileDigest){
      const digest=record.fileDigest||await window.StewardBookPackage.hash(await record.blob.arrayBuffer());
      if(!valid())return;
      if(digest!==book.driveFileDigest){notice("Local file differs from the synced archived edition. Export your device copy if needed, then remove it and download the matching book. Nothing was replaced.");return;}
    }
    if(!window.StewardLocalReader?.openFile)throw Error("Local book reader is not available.");
    const original=book.sessionProgress?.[session.id]||{};
    if(session.unitStart&&session.unitEnd){
      const outline=record.outline||await getOutline(id);
      if(!outline||outline.id!==book.plan.outlineId||
        (session.outlineId&&session.outlineId!==outline.id)){
        notice("This reading plan was built for a different EPUB edition. Upload the matching file or regenerate the AI plan.");
        return;
      }
    }
    const outline=record.kind==="epub"?(record.outline||await getOutline(id)):null;
    if(!valid())return;
    await window.StewardLocalReader.openFile(record.blob,{
      title:book.title,bookId:id,fileName:record.name,kind:record.kind,outline,
      session,progress:original,
      onProgress:details=>window.StewardBooks?.saveSessionProgress?.(id,session.id,details),
      onComplete:()=>window.StewardBooks?.completeSession?.(id,session.id),
      onMap:(first,last)=>window.StewardBooks?.saveSessionMapping?.(id,session.id,first,last),
      onMapPages:(first,last)=>window.StewardBooks?.savePageMapping?.(id,session.id,first,last)
    });
  }
  async function exportFile(id){
    const record=await get(id);
    if(!record){notice("No file found on this device.");return;}
    const link=document.createElement("a"),url=URL.createObjectURL(record.blob);
    link.href=url;link.download=record.name||"my-book";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),15000);
  }
  async function importQuick(file){
    const t=accountToken(),task=window.StewardActivity?.start('Importing a book','books');let newId=null;
    try{
      if(!file||file.size<=0||file.size>40000000)throw Error("Book files must be under 40 MB.");
      if(/\.epub$/i.test(file.name)){
        notice("Inspecting EPUB chapters to build your reading plan on this device…");
        const outline=await analyzeEpub(file);check(t);
        newId=window.StewardBooks?.createFromEpub?.(outline);
        if(!newId)throw Error("Unable to add another book to the library.");
        await saveFile(file,newId,outline);
      }else if(/\.pdf$/i.test(file.name)){
        newId=window.StewardBooks?.createFromPdf?.(file.name);
        if(!newId)throw Error("Unable to add another book to the library.");
        await saveFile(file,newId);
      }else throw Error("Choose a .epub or .pdf file.");
      check(t);window.StewardActivity?.finish(task,'Book file ready','The original is attached on this device. Review its reading plan.','books');return newId;
    }catch(e){
      if(newId&&sameAccount(t)){try{await remove(newId);}catch{}window.StewardBooks?.cancelNewEpub?.(newId);}
      window.StewardActivity?.finish(task,'Book import needs attention','The book was not imported. Choose a supported local file or try again.','books');throw e;
    }
  }
  root.addEventListener("change",async event=>{
    if(event.target.matches?.('[data-book-drive-auto]')){
      const box=event.target,drive=window.StewardDriveArchive;
      if(box.checked&&!window.confirm('Automatically encrypt and back up your lawful attached EPUB/PDF files to personal Drive? This includes new signed-in attachments and previously verified files. Older local files can be included together in the library backup review. Original files stay on your device. This uses your Drive quota, not Firebase Storage.')){box.checked=false;return;}
      try{drive.setBookAuto(box.checked);}catch(e){notice(e.message);refreshControls();}return;
    }
    if(!["books-digital-upload","books-quick-epub-upload"].includes(event.target.id))return;
    const input=event.target,file=input.files?.[0],id=input.dataset.id;input.value="";
    if(!file)return;
    try{
      if(event.target.id==="books-quick-epub-upload")await importQuick(file);
      else await saveFile(file,id);
    }catch(e){notice("Book import failed: "+e.message);}
  });
  root.addEventListener("click",async event=>{
    const button=event.target.closest("[data-file-action]");
    if(!button)return;
    const action=button.dataset.fileAction,id=button.dataset.id;
    try{
      const drive=window.StewardDriveArchive;
      if(action==="open")await readBook(id);
      else if(action==="drive-pick"){
        const t=accountToken();
        if(!drive.status().connected){
          if(!drive.status().available){notice("Sign in, unlock private sync and connect Drive in Storage & sync first. Or choose Local file and your device's Drive file provider.");document.querySelector('[data-tab="storage"]')?.click();return;}
          if(!drive.status().previouslyVerified&&!window.confirm("Connect your Google Drive using limited file access, test the connection, then choose one book?"))return;
          await drive.connect();check(t);
        }
        const file=await drive.pickBookFile();check(t);
        if(file){if(id)await saveFile(file,id);else await importQuick(file);}
      }
      else if(action==="drive-connect"){
        if(!drive.status().previouslyVerified&&!window.confirm('Connect your Google Drive with limited file access? Steward will upload, read, verify and trash a tiny synthetic encrypted test file. No personal book or narration is used for the test.'))return;
        await drive.connect();
      }else if(action==="drive-disconnect")drive.disconnect();
      else if(action==="drive-retry")drive.retryBooks();
      else if(action==="drive-backup"){
        if(!window.confirm('Back up and verify this exact EPUB/PDF using your unlocked private-sync key and personal Drive? Only use a lawful private copy. The original stays local.'))return;
        await drive.backupBook(id);notice('Encrypted book backup verified. Allow the reading plan to sync before opening it on another device.');
      }else if(action==="drive-download"){
        if(await get(id)){notice('A device copy already exists. It was not replaced.');return;}
        const r=await drive.restoreBook(id);notice(r?'Book downloaded and verified for offline reading.':'No matching verified archive. Back up the exact file on your other device first.');
      }else if(action==="drive-trash"){
        await drive.trashBook(id,(count,bytes)=>window.confirm('Move '+count+' matching encrypted book archive(s) ('+(bytes/1048576).toFixed(1)+' MiB) to Drive Trash? This turns off automatic book backup on this device. Your local book, audio and progress stay.'));
      }else if(action==="export")await exportFile(id);
      else if(action==="remove"){
        if(!window.confirm("Delete this device's EPUB/PDF? Your book plan, notes, audio and existing Drive archives will stay. Verify your backup before deleting your only copy."))return;
        const t=accountToken();await remove(id);check(t);
        bridge.updateBooks(all=>{
          const book=all.find(b=>b.id===id);
          if(book&&!book.driveFileDigest)book.mediaSize=0;
        });
        notice("Device copy removed. Reading plan and existing Drive archives preserved.");refreshControls();
      }
    }catch(e){notice("Book reader: "+e.message);}finally{refreshControls();}
  });
  let controlRun=0;
  async function refreshControls(){
    const n=++controlRun,panel=root.querySelector?.('#book-drive-details');if(!panel)return;
    const getButton=action=>panel.querySelector('[data-file-action="'+action+'"]'),connect=getButton('drive-connect'),id=connect?.dataset.id;
    const s=window.StewardDriveArchive?.status(),book=bookById(id);if(!s||!book)return;
    const status=panel.querySelector('[data-book-drive-status]'),box=panel.querySelector('[data-book-drive-auto]'),fileStatus=panel.querySelector('[data-book-drive-file-status]');
    const busy=s.bookBusy||s.active||s.connecting;
    status.textContent=(s.bookNotice||s.notice||'Sign in, unlock private sync, and connect Drive.')+(s.connected?' '+s.bookCount+' archived book file(s), '+(s.bookBytes/1048576).toFixed(1)+' MiB.'+(s.freeBytes!==null?' Drive available: '+(s.freeBytes/1048576).toFixed(1)+' MiB.':''):'');
    connect.hidden=s.connected;connect.disabled=!s.configured||!s.available||s.connecting;connect.textContent=s.connecting?'Connecting Drive…':s.previouslyVerified?'Reconnect Drive':'Connect & test Drive';
    getButton('drive-disconnect').hidden=!s.connected&&!s.connecting;
    getButton('drive-retry').hidden=!s.connected||!s.bookPaused;box.checked=!!s.bookAuto;box.disabled=!s.connected;
    getButton('drive-backup').disabled=true;getButton('drive-download').disabled=true;getButton('drive-trash').disabled=!s.connected||!book.driveFileDigest||busy;
    try{
      const r=await get(id),match=s.connected&&book.driveFileDigest?await window.StewardDriveArchive.matchingBook(id):null;if(n!==controlRun||!panel.isConnected)return;
      getButton('drive-backup').disabled=!s.connected||!r||busy;
      getButton('drive-download').disabled=!s.connected||!!r||!book.driveFileDigest;
      fileStatus.textContent=(r?'Device copy available. ':'No device copy. ')+(match?'Matching Drive archive listed ('+(match.bytes/1048576).toFixed(1)+' MiB). Use Backup & verify before deleting your only copy.':book.driveFileDigest?(s.connected?'No matching archive in the current Drive catalog.':'Synced edition fingerprint recorded. Connect Drive to check the archive.'):'No linked Drive backup yet.')+(r&&!r.driveOwner?' Older attachment: include it in the library backup review.':'');
    }catch{if(n===controlRun&&panel.isConnected)fileStatus.textContent='Local file status is unavailable.';}
  }
  window.StewardBookFiles=Object.freeze({get,remove,put,renderControls,readBook,getOutline,saveFile,archiveCandidate,confirmArchive,restoreArchive,refreshControls,changeBibleFile});
  window.StewardDriveArchive?.subscribe(refreshControls);
  window.addEventListener('steward:books-updated',()=>void refreshControls());
  window.StewardBooks?.render?.();refreshControls();
})();
