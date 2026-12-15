/* Steward local, offline EPUB/PDF reader. No book bytes leave this device. */
(function stewardLocalReader(){
  "use strict";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const decoder=new TextDecoder("utf-8");
  let dialog,active=null,ticket=0,progressTimer=null;
  function readerPref(name,fallback) {
    try{return localStorage.getItem("steward.reader."+name)||fallback;}catch{return fallback;}
  }
  function readerSetting(name,value) {
    try{localStorage.setItem("steward.reader."+name,value);}catch{}
  }
  function theme(){
    const value=readerPref("theme","auto");
    if(value==="light"||value==="dark")return value;
    return document.documentElement.dataset.theme==="dark"?"dark":"light";
  }
  function applyReaderAppearance(){
    if(!dialog)return;
    dialog.dataset.readerTheme=theme();
    dialog.style.setProperty("--book-font-size",readerPref("font","19")+"px");
    const toggle=dialog.querySelector('[data-reader-action="theme"]');
    if(toggle)toggle.textContent=theme()==="dark"?"☀ Day":"☾ Night";
  }
  function setProgress(percent){
    if(!active||!dialog)return;
    const value=Math.max(0,Math.min(99,Math.round(Number(percent)||0)));
    active.percent=value;
    const bar=dialog.querySelector("#local-reader-meter");
    const label=dialog.querySelector("#local-reader-percent");
    const wrapper=dialog.querySelector("#local-reader-progress");
    if(bar){bar.style.width=value+"%";bar.parentElement.setAttribute("aria-valuenow",String(value));}
    if(label)label.textContent=value+"%";
    if(wrapper)wrapper.hidden=!active.session;
  }
  function setReaderTitle(opts){
    const h=document.getElementById("local-reader-title"),sub=document.getElementById("local-reader-subtitle");
    if(h)h.textContent=opts.title||"Reader";
    if(sub)sub.textContent=opts.session?.label||"Personal library";
    applyReaderAppearance();
    setProgress(opts.progress?.percent||0);
  }

  function asDialog(){
    if(dialog)return dialog;
    dialog=document.createElement("dialog");
    dialog.id="steward-file-reader";
    dialog.className="books-reader-dialog";
    dialog.innerHTML='<div class="books-reader-top"><div class="books-reader-title"><small>FOCUSED READING</small><strong id="local-reader-title">Reading</strong><span id="local-reader-subtitle"></span></div><div class="books-reader-actions"><button class="books-reader-tool" type="button" data-reader-action="smaller" aria-label="Smaller text">A−</button><button class="books-reader-tool" type="button" data-reader-action="larger" aria-label="Larger text">A+</button><button class="books-reader-tool" type="button" data-reader-action="theme">☾ Night</button><button class="books-reader-tool" type="button" data-reader-action="close" aria-label="Close reader">✕</button></div></div><div id="local-reader-progress" class="books-reader-progress" hidden><div><span>Progress on this reading</span><strong id="local-reader-percent">0%</strong></div><div class="books-reader-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="local-reader-meter"></span></div></div><div id="local-reader-body" class="books-reader-body" tabindex="0"></div><div id="local-reader-controls" class="books-reader-controls"></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener("click",async event=>{
      const action=event.target.closest("[data-reader-action]")?.dataset.readerAction;
      if(action==="close"){close();return;}
      if(action==="prev"||action==="next"){await showChapter(action==="next"?1:-1);return;}
      if(action==="theme"){
        readerSetting("theme",theme()==="dark"?"light":"dark");
        applyReaderAppearance();return;
      }
      if(action==="smaller"||action==="larger"){
        const next=Math.max(16,Math.min(26,Number(readerPref("font","19"))+(action==="larger"?2:-2)));
        readerSetting("font",String(next));applyReaderAppearance();return;
      }
      if(action==="pdf-prev"||action==="pdf-next"){
        showPdfPage((active?.page||1)+(action==="pdf-next"?1:-1));return;
      }
      if(action==="complete"){
        const ok=await active?.onComplete?.();
        if(ok)close();
      }
    });
    dialog.addEventListener("submit",async event=>{
      if(!["reader-map-epub","reader-map-pdf","reader-pdf-jump"].includes(event.target.id))return;
      event.preventDefault();
      const data=new FormData(event.target);
      if(event.target.id==="reader-pdf-jump"){showPdfPage(Number(data.get("page")));return;}
      const first=Number(data.get("first")),last=Number(data.get("last"));
      if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||
        (event.target.id==="reader-map-epub"&&last>active?.contents?.sections?.length)||
        (event.target.id==="reader-map-pdf"&&last>100000))return;
      if(event.target.id==="reader-map-epub"){
        if(!active.onMap?.(first,last))return;
        active.start=first-1;active.end=last-1;active.index=first-1;
        await showChapter(0);return;
      }
      if(!active.onMapPages?.(first,last))return;
      active.session={...active.session,pageStart:first,pageEnd:last};
      showPdfPage(first);
    });
    dialog.querySelector("#local-reader-body").addEventListener("scroll",()=>{
      if(active?.kind!=="epub"||!active.session)return;
      updateEpubProgress();
      clearTimeout(progressTimer);
      progressTimer=setTimeout(persistEpubProgress,800);
    },{passive:true});
    dialog.addEventListener("close",cleanup);
    applyReaderAppearance();
    return dialog;
  }
  function cleanup(){
    clearTimeout(progressTimer);
    if(active?.kind==="epub"&&active.session)persistEpubProgress();
    ++ticket;
    if(active?.objectUrl)URL.revokeObjectURL(active.objectUrl);
    active=null;
  }
  function close(){
    if(dialog?.open)dialog.close();
    else cleanup();
  }
  function openPdf(blob,opts) {
    const element=asDialog(),objectUrl=URL.createObjectURL(blob);
    active={kind:"pdf",objectUrl,session:opts.session||null,
      onProgress:opts.onProgress,onComplete:opts.onComplete,onMapPages:opts.onMapPages,
      progress:opts.progress||{},percent:Number(opts.progress?.percent)||0,page:0};
    setReaderTitle(opts);
    if(typeof element.showModal==="function")element.showModal();
    else element.setAttribute("open","");
    if(!active.session){
      document.getElementById("local-reader-body").innerHTML=
        `<p class="books-reader-note">Your personal PDF opens in the device's PDF viewer.
          This file remains offline on your device.</p>
        <iframe class="books-pdf-frame" title="${esc(opts.title||"PDF")}" src="${esc(objectUrl)}"></iframe>`;
      document.getElementById("local-reader-controls").innerHTML=
        '<span class="books-reader-note">Reading a personal copy without a reading plan.</span>';
      return;
    }
    if(!active.session.pageStart){
      document.getElementById("local-reader-body").innerHTML=`
        <div class="books-reader-setup"><h3>Set the pages for this reading</h3>
          <p>Steward needs the first and last page to focus on only the planned portion.
             Save the range once; it will be remembered on your other devices.</p>
          <form id="reader-map-pdf" class="books-reader-map">
            <label>First page<input name="first" type="number" min="1" max="100000" required></label>
            <label>Last page<input name="last" type="number" min="1" max="100000" required></label>
            <button class="btn primary" type="submit">Save pages and start</button>
          </form>
        </div>`;
      document.getElementById("local-reader-controls").innerHTML="";
      return;
    }
    showPdfPage(Number(opts.progress?.page)||active.session.pageStart);
  }
  function showPdfPage(value){
    const local=active;
    if(!local||local.kind!=="pdf"||!local.session)return;
    const first=Number(local.session.pageStart)||1;
    const last=Math.max(first,Number(local.session.pageEnd)||first);
    const page=Math.max(first,Math.min(last,Number(value)||first));
    local.page=page;
    const percent=Math.max(1,Math.min(99,Math.round((page-first+1)/(last-first+1)*99)));
    setProgress(percent);
    const src=local.objectUrl+"#page="+page+"&zoom=page-width";
    document.getElementById("local-reader-body").innerHTML=`
      <p class="books-reader-note">Planned portion: pages ${first}–${last}. Your saved page: ${page}.
        The browser's built-in PDF viewer may allow navigation outside this portion;
        use the controls below to record where you stopped.</p>
      <iframe class="books-pdf-frame" title="Assigned PDF page ${page}" src="${esc(src)}"></iframe>`;
    document.getElementById("local-reader-controls").innerHTML=`
      <button type="button" class="btn secondary" data-reader-action="pdf-prev" ${page===first?"disabled":""}>← Previous</button>
      <form id="reader-pdf-jump" class="books-reader-jump"><label>Page
        <input type="number" name="page" value="${page}" min="${first}" max="${last}" required>
      </label><button type="submit" class="btn text">Go</button></form>
      <button type="button" class="btn secondary" data-reader-action="pdf-next" ${page===last?"disabled":""}>Next →</button>
      <button type="button" class="btn primary" data-reader-action="complete">Finished ✓</button>`;
    local.onProgress?.({percent,page});
  }
  function zipEntries(buffer){
    const view=new DataView(buffer),bytes=new Uint8Array(buffer);
    if(buffer.byteLength<22)throw Error("EPUB ZIP is too short.");
    let eocd=-1;
    for(let p=buffer.byteLength-22;p>=Math.max(0,buffer.byteLength-66000);p--){
      if(view.getUint32(p,true)===0x06054b50){eocd=p;break;}
    }
    if(eocd<0)throw Error("Cannot find an EPUB ZIP directory.");
    const total=view.getUint16(eocd+10,true),start=view.getUint32(eocd+16,true);
    if(total===0xffff||start===0xffffffff||total>5000)
      throw Error("EPUB ZIP64 or unusually large archive is not supported.");
    let p=start,sizeTotal=0;
    const entries=new Map();
    for(let i=0;i<total;i++){
      if(p+46>buffer.byteLength||view.getUint32(p,true)!==0x02014b50)
        throw Error("EPUB ZIP directory is invalid.");
      const flags=view.getUint16(p+8,true),method=view.getUint16(p+10,true);
      const comp=view.getUint32(p+20,true),raw=view.getUint32(p+24,true);
      const nameLen=view.getUint16(p+28,true),extra=view.getUint16(p+30,true),comment=view.getUint16(p+32,true);
      const offset=view.getUint32(p+42,true);
      const end=p+46+nameLen+extra+comment;
      if(end>buffer.byteLength)throw Error("EPUB entry exceeds file length.");
      const name=decoder.decode(bytes.slice(p+46,p+46+nameLen)).replace(/\\/g,"/");
      if(!name.startsWith("/")&&!name.split("/").includes("..")&&name.length<400&&
          !name.endsWith("/")&&!entries.has(name)){
        if(flags&1)throw Error("This EPUB is encrypted. Import a lawful DRM-free edition.");
        if(![0,8].includes(method))throw Error("Unsupported EPUB compression format.");
        if(raw>6_000_000)throw Error("An EPUB chapter exceeds the 6 MB safety limit.");
        sizeTotal+=raw;
        if(sizeTotal>90_000_000)throw Error("This EPUB is too large after decompression.");
        entries.set(name,{name,comp,raw,offset,method});
      }
      p=end;
    }
    return {view,bytes,entries};
  }
  async function decodeEntry(zip,name){
    const item=zip.entries.get(name);
    if(!item)throw Error("Missing EPUB component: "+name);
    const {view,bytes}=zip,p=item.offset;
    if(p+30>bytes.length||view.getUint32(p,true)!==0x04034b50)
      throw Error("EPUB local ZIP header is invalid.");
    const start=p+30+view.getUint16(p+26,true)+view.getUint16(p+28,true);
    if(start+item.comp>bytes.length)throw Error("EPUB component extends beyond the file.");
    const compressed=bytes.slice(start,start+item.comp);
    let result;
    if(item.method===0)result=compressed;
    else {
      if(typeof DecompressionStream==="undefined")
        throw Error("EPUB decompression is unavailable on this browser. Try a newer Chrome or Safari.");
      let stream;
      try{stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));}
      catch{throw Error("This browser cannot decompress EPUB files using ZIP deflate.");}
      result=new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if(result.byteLength>6_000_000||result.byteLength!==item.raw)
      throw Error("EPUB component decompression failed validation.");
    return decoder.decode(result);
  }
  function normalized(base,href){
    const path=href.split("#")[0].split("?")[0];
    if(/^\w+:/.test(path)||path.startsWith("//"))throw Error("EPUB contains a remote resource reference.");
    const parts=(base?base.split("/").slice(0,-1):[]).concat(path.split("/"));
    const out=[];
    for(const part of parts){if(!part||part===".")continue;if(part==="..")out.pop();else out.push(part);}
    return out.join("/");
  }
  async function epubContents(file){
    if(file.size>40_000_000)throw Error("EPUB file exceeds the 40 MB limit.");
    const zip=zipEntries(await file.arrayBuffer());
    if(zip.entries.has("META-INF/encryption.xml")){
      const encryption=await decodeEntry(zip,"META-INF/encryption.xml");
      if(/EncryptedData|RightsManagement|adobe|fairplay/i.test(encryption))
        throw Error("This EPUB contains encrypted content. Steward cannot remove DRM.");
    }
    let opf;
    if(zip.entries.has("META-INF/container.xml")){
      const xml=await decodeEntry(zip,"META-INF/container.xml");
      const dom=new DOMParser().parseFromString(xml,"application/xml");
      opf=dom.querySelector("rootfile")?.getAttribute("full-path");
    }
    if(!opf)opf=[...zip.entries.keys()].find(p=>p.toLowerCase().endsWith(".opf"));
    if(!opf||!zip.entries.has(opf))throw Error("EPUB has no readable OPF manifest.");
    const xml=await decodeEntry(zip,opf);
    const packageDoc=new DOMParser().parseFromString(xml,"application/xml");
    const items=new Map();
    for(const item of packageDoc.querySelectorAll("manifest item")){
      const id=item.getAttribute("id"),href=item.getAttribute("href");
      const type=item.getAttribute("media-type")||"";
      if(id&&href&&(/xhtml|html/.test(type)||/\.x?html?$/i.test(href)))
        items.set(id,normalized(opf,href));
    }
    let sections=[...packageDoc.querySelectorAll("spine itemref")].map(x=>items.get(x.getAttribute("idref"))).filter(x=>zip.entries.has(x));
    if(!sections.length)sections=[...items.values()].filter(x=>zip.entries.has(x));
    if(!sections.length)throw Error("No readable EPUB chapters were found.");
    return {zip,sections:sections.slice(0,1500)};
  }
  function safeChapter(markup){
    const documentHtml=new DOMParser().parseFromString(markup,"text/html");
    for(const node of documentHtml.querySelectorAll("script,style,noscript,svg,iframe,object,embed,form,link,meta,video,audio,canvas"))node.remove();
    let nodes=Array.from(documentHtml.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote,pre")).filter(n=>n.textContent?.trim());
    if(!nodes.length)nodes=[documentHtml.body];
    let used=0;
    return nodes.slice(0,1200).map(node=>{
      const tag=/^h[1-6]$/i.test(node.tagName)?"h3":node.tagName==="LI"?"li":
        node.tagName==="BLOCKQUOTE"?"blockquote":"p";
      const text=(node.textContent||"").replace(/\s+/g," ").trim().slice(0,5000);
      used+=text.length;
      return used<=300000?`<${tag}>${esc(text)}</${tag}>`:"";
    }).join("")||"<p>No readable text in this chapter.</p>";
  }
  async function showChapter(delta){
    const local=active;
    if(!local||local.kind!=="epub")return;
    const newIndex=Math.max(0,Math.min(local.contents.sections.length-1,local.index+delta));
    local.index=newIndex;
    const seq=++ticket;
    const body=document.getElementById("local-reader-body");
    body.innerHTML="<p>Opening chapter…</p>";
    try{
      const text=await decodeEntry(local.contents.zip,local.contents.sections[newIndex]);
      if(seq!==ticket||active!==local)return;
      body.innerHTML=`<article class="books-epub-chapter">${safeChapter(text)}</article>`;
      body.scrollTop=0;
      local.onPosition?.(String(newIndex));
    }catch(e){if(seq===ticket)body.innerHTML=`<p class="books-warning">${esc(e.message)}</p>`;}
    document.getElementById("local-reader-controls").innerHTML=
      `<button class="btn secondary" type="button" data-reader-action="prev" ${newIndex===0?"disabled":""}>← Previous</button>
       <span>Chapter ${newIndex+1} of ${local.contents.sections.length}</span>
       <button class="btn primary" type="button" data-reader-action="next" ${newIndex===local.contents.sections.length-1?"disabled":""}>Next →</button>`;
  }
  async function openFile(file,opts={}){
    close();
    if(!(file instanceof Blob))throw Error("No readable local file.");
    const name=String(opts.fileName||file.name||"").toLowerCase();
    const kind=opts.kind||(/\.pdf$/i.test(name)?"pdf":"epub");
    if(kind==="pdf"){openPdf(file,opts);return;}
    if(kind!=="epub")throw Error("Only EPUB and PDF are supported.");
    const element=asDialog();
    document.getElementById("local-reader-title").textContent=opts.title||"EPUB reader";
    document.getElementById("local-reader-body").innerHTML="<p>Opening EPUB…</p>";
    document.getElementById("local-reader-controls").innerHTML="";
    if(typeof element.showModal==="function")element.showModal();
    else element.setAttribute("open","");
    try{
      const contents=await epubContents(file);
      active={kind:"epub",contents,index:Math.max(0,Number(opts.position)||0),
        onPosition:opts.onPosition||null};
      await showChapter(0);
    }catch(e){
      document.getElementById("local-reader-body").innerHTML=
        `<p class="books-warning">${esc(e.message)}</p>
        <p>Use a lawful DRM-free EPUB. This app does not bypass publisher protections.</p>`;
    }
  }
  window.StewardLocalReader=Object.freeze({openFile,close});
})();
