/* Device-only book files. Reading plans sync; copyrighted book bytes never do. */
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
  const get=id=>transact("readonly",store=>store.get(id));
  const remove=async id=>{await window.StewardLocalReader?.pauseBookQueue?.(id);return transact("readwrite",store=>store.delete(id));};
  const put=item=>transact("readwrite",store=>store.put(item));
  const notice=message=>bridge.notice?.(message);
  async function analyzeEpub(file){
    if(!window.StewardLocalReader?.inspectEpub)
      throw Error("The EPUB analyzer has not loaded. Refresh Steward while online.");
    return window.StewardLocalReader.inspectEpub(file);
  }
  async function getOutline(id){
    const record=await get(id);
    if(!record||record.kind!=="epub")return null;
    if(record.outline?.id&&record.outline?.units?.length&&record.outline?.sections?.length)
      return record.outline;
    // Older device-only outline caches lack reliable chapter roles/TOC labels.
    // Reanalysis adds local metadata without changing the existing outline ID.
    const outline=await analyzeEpub(record.blob);
    if(record.outline?.id&&record.outline.id!==outline.id)
      throw Error("This EPUB outline changed. Reattach the original book before replacing its plan.");
    await put({...record,outline});
    return outline;
  }
  function renderControls(book){
    return `<details class="books-detail-toggle books-file-details" id="books-file-details">
      <summary>${book.type==="physical"?"Optional digital copy":"Your offline book file"} · manage</summary>
      <p class="books-hint">Upload a lawfully acquired, DRM-free EPUB or PDF to read offline inside Steward. Files remain only on this device. Plans and notes sync; files do not.</p>
      <div class="worship-actions">
        <label class="btn secondary books-file-button">Upload EPUB or PDF
          <input id="books-digital-upload" type="file" accept=".epub,.pdf,application/epub+zip,application/pdf" data-id="${esc(book.id)}">
        </label>
        <button class="btn primary" type="button" data-file-action="open" data-id="${esc(book.id)}">Continue scheduled reading</button>
        <button class="btn text" type="button" data-file-action="export" data-id="${esc(book.id)}">Export device copy</button>
        <button class="btn text" type="button" data-file-action="remove" data-id="${esc(book.id)}">Remove device copy</button>
      </div>
      <p class="books-hint">Last attached file size: ${book.mediaSize?(book.mediaSize/1048576).toFixed(1)+" MB":"none recorded"}.
        File bytes do not sync. On a different phone or computer you must upload your own lawful copy again.
        Browser storage may be cleared, so keep your original file backed up.</p>
    </details>`;
  }
  async function saveFile(input,bookId,knownOutline=null){
    if(!input||!bookId)return;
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
    const outline=kind==="epub"?(knownOutline||await analyzeEpub(input)):null;
    await window.StewardLocalReader?.pauseBookQueue?.(bookId);
    await put({id:bookId,kind,name,size:input.size,blob:input,outline,
      storedAt:new Date().toISOString()});
    const saved=bridge.updateBooks(all=>{
      const entry=all.find(b=>b.id===bookId);
      if(!entry)return;
      entry.type=kind;
      entry.mediaSize=input.size;
      entry.epubOutlineId=outline?.id||"";
      entry.lastPosition="";
      entry.updatedAt=new Date().toISOString();
    });
    if(!saved)notice("File saved locally, but synced metadata did not save. Export a backup.");
    window.StewardBooks?.render?.();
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
    const book=bridge.snapshot().books.find(b=>b.id===id);
    if(!book)return;
    const schedule=window.StewardBookSchedule;
    const entry=(!sessionId&&schedule)?
      (schedule.dueSession(book,bridge.dayKey?.()||"",true)||
        schedule.nextSession(book,bridge.dayKey?.()||"")):null;
    const session=book.plan.sessions.find(s=>s.id===(sessionId||entry?.session?.id));
    if(!session){
      notice("Set up a reading plan first. Steward opens only the session you planned.");return;
    }
    const record=await get(id);
    if(!record){
      notice("This device needs its own EPUB/PDF copy. Upload the book in Books; the plan and progress are already saved.");
      document.getElementById("books-digital-upload")?.focus();
      return;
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
  root.addEventListener("change",async event=>{
    if(!["books-digital-upload","books-quick-epub-upload"].includes(event.target.id))return;
    const input=event.target,file=input.files?.[0],id=input.dataset.id;input.value="";
    if(!file)return;
    try{
      if(event.target.id==="books-quick-epub-upload"){
        if(!/\.epub$/i.test(file.name))throw Error("Choose an EPUB file.");
        if(file.size<=0||file.size>40_000_000)throw Error("EPUB must be under 40 MB.");
        notice("Inspecting EPUB chapters to build your reading plan on this device…");
        const outline=await analyzeEpub(file);
        const newId=window.StewardBooks?.createFromEpub?.(outline);
        if(!newId)throw Error("Unable to add another book to the library.");
        try{await saveFile(file,newId,outline);}
        catch(error){
          window.StewardBooks?.cancelNewEpub?.(newId);
          throw error;
        }
      }else await saveFile(file,id);
    }catch(e){notice("Book import failed: "+e.message);}
  });
  root.addEventListener("click",async event=>{
    const button=event.target.closest("[data-file-action]");
    if(!button)return;
    const action=button.dataset.fileAction,id=button.dataset.id;
    try{
      if(action==="open")await readBook(id);
      else if(action==="export")await exportFile(id);
      else if(action==="remove"){
        if(!window.confirm("Delete this device's EPUB/PDF? Your book plan and notes will stay."))return;
        await remove(id);
        bridge.updateBooks(all=>{
          const book=all.find(b=>b.id===id);
          if(book)book.mediaSize=0;
        });
        notice("Device copy removed. Reading plan preserved.");
      }
    }catch(e){notice("Book reader: "+e.message);}
  });
  window.StewardBookFiles=Object.freeze({get,remove,put,renderControls,readBook,
    getOutline,saveFile});
  window.StewardBooks?.render?.();
})();
