/* Steward local, offline EPUB/PDF reader. No book bytes leave this device. */
(function stewardLocalReader(){
  "use strict";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const decoder=new TextDecoder("utf-8");
  let dialog,active=null,ticket=0,progressTimer=null,readerTools=null;
  let whole=null,wholeSerial=0;
  const wholeNotify=()=>window.dispatchEvent(new Event('steward:whole-audio'));
  const mib=n=>(n/1048576).toFixed(1)+' MiB';
  function updateNarration(local,index){
    if(active!==local||!readerTools)return;
    const body=document.getElementById("local-reader-body");
    const nodes=Array.from(body.querySelector(".books-epub-chapter")?.children||[]);
    readerTools.setContent({id:local.audioId+":"+index,title:local.title+" - "+index,catalog:local.catalog,savedId:canonicalAudioId(local,index),blocks:nodes.map((element,i)=>({
      element,text:element.textContent||"",label:element.tagName==="H3"?"Heading":"Paragraph "+(i+1)}))});
  }
  function readerPref(name,fallback) {
    try{return localStorage.getItem("steward.reader."+name)||fallback;}catch{return fallback;}
  }
  function readerSetting(name,value) {
    try{localStorage.setItem("steward.reader."+name,value);}catch{}
  }
  function theme(){
    const value=readerPref("theme","auto");
    if(["light","warm","sepia","dark"].includes(value))return value;
    const appTheme=document.documentElement.dataset.theme;
    return appTheme==="dark"||(appTheme!=="light"&&window.matchMedia?.("(prefers-color-scheme: dark)").matches)?"dark":"light";
  }
  function applyReaderAppearance(){
    if(!dialog)return;
    dialog.dataset.readerTheme=theme();
    const font=Math.min(34,Math.max(16,Number(readerPref("font","19"))||19));
    dialog.style.setProperty("--book-font-size",font+"px");
    readerTools?.refreshAppearance();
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
    dialog.innerHTML='<div class="books-reader-top"><div class="books-reader-title"><small>FOCUSED READING</small><strong id="local-reader-title">Reading</strong><span id="local-reader-subtitle"></span></div><div class="books-reader-actions"><button class="books-reader-tool" type="button" data-reader-action="smaller" aria-label="Smaller text">A−</button><button class="books-reader-tool" type="button" data-reader-action="larger" aria-label="Larger text">A+</button><button class="books-reader-tool" type="button" data-reader-action="theme">☾ Night</button><button class="books-reader-tool" type="button" data-reader-action="appearance" aria-label="Reading appearance" aria-expanded="false">Aa</button><button class="books-reader-tool" type="button" data-reader-action="close" aria-label="Close reader">✕</button></div></div><div id="local-reader-progress" class="books-reader-progress" hidden><div><span>Progress on this reading</span><strong id="local-reader-percent">0%</strong></div><div class="books-reader-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="local-reader-meter"></span></div></div><div id="local-reader-body" class="books-reader-body" tabindex="0"></div><div id="local-reader-controls" class="books-reader-controls"></div>';
    document.body.appendChild(dialog);
    readerTools=window.StewardReaderTools?.mount({kind:"book",root:dialog,
      content:document.getElementById("local-reader-body"),before:document.getElementById("local-reader-body")})||null;
    dialog.addEventListener("click",async event=>{
      const action=event.target.closest("[data-reader-action]")?.dataset.readerAction;
      if(action==="close"){close();return;}
      if(action==="appearance"){readerTools?.toggleAppearance();return;}
      if(action==="prev"||action==="next"){
        if(active?.unitMode)await showUnit(action==="next"?1:-1);
        else await showChapter(action==="next"?1:-1);
        return;
      }
      if(action==="theme"){
        readerSetting("theme",theme()==="dark"?"light":"dark");
        applyReaderAppearance();return;
      }
      if(action==="smaller"||action==="larger"){
        const next=Math.max(16,Math.min(34,Number(readerPref("font","19"))+(action==="larger"?2:-2)));
        readerSetting("font",String(next));applyReaderAppearance();return;
      }
      if(action==="pdf-prev"||action==="pdf-next"){
        showPdfPage((active?.page||1)+(action==="pdf-next"?1:-1));return;
      }
      if(action==="complete"){
        window.StewardReaderAudio?.pause("Paused while you confirm finishing this reading.");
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
    dialog.addEventListener("close",()=>{if(!dialog.open)cleanup();});
    applyReaderAppearance();
    return dialog;
  }
  function cleanup({discard=false}={}){
    pauseWhole('Preparation paused when the reader closed. Saved portions are kept.');whole=null;
    readerTools?.clear();
    clearTimeout(progressTimer);
    if(!discard&&active?.kind==="epub"&&active.session)persistEpubProgress();
    ++ticket;
    if(active?.objectUrl)URL.revokeObjectURL(active.objectUrl);
    active=null;
  }
  function close(options={}){
    cleanup(options);
    if(dialog?.open)dialog.close();
  }
  function openPdf(blob,opts) {
    const element=asDialog(),objectUrl=URL.createObjectURL(blob);
    active={kind:"pdf",objectUrl,session:opts.session||null,
      onProgress:opts.onProgress,onComplete:opts.onComplete,onMapPages:opts.onMapPages,
      progress:opts.progress||{},percent:Number(opts.progress?.percent)||0,page:0};
    setReaderTitle(opts);
    readerTools?.clear("This PDF uses the browser PDF viewer. Read Aloud and text reflow are available for EPUB and Bible text, not embedded PDFs.","pdf");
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
  async function epubContents(file,identify=false){
    if(file.size>40_000_000)throw Error("EPUB file exceeds the 40 MB limit.");
    const bytes=await file.arrayBuffer(),zip=zipEntries(bytes);
    let editionHash='';if(identify)try{editionHash=await window.StewardSavedAudio?.hash(bytes)||'';}catch{}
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
    const items=new Map(),navigations=[];
    for(const item of packageDoc.querySelectorAll("manifest item")){
      const id=item.getAttribute("id"),href=item.getAttribute("href");
      const type=item.getAttribute("media-type")||"";
      if(!href)continue;
      const path=normalized(opf,href);
      if(item.getAttribute("properties")?.split(/\s+/).includes("nav")&&zip.entries.has(path))
        navigations.unshift({path,kind:"nav"});
      if(type==="application/x-dtbncx+xml"&&zip.entries.has(path))
        navigations.push({path,kind:"ncx"});
      if(id&&(/xhtml|html/.test(type)||/\.x?html?$/i.test(href)))
        items.set(id,path);
    }
    let sections=[...packageDoc.querySelectorAll("spine itemref")].map(x=>items.get(x.getAttribute("idref"))).filter(x=>zip.entries.has(x));
    if(!sections.length)sections=[...items.values()].filter(x=>zip.entries.has(x));
    if(!sections.length)throw Error("No readable EPUB chapters were found.");
    // Read publisher-supplied EPUB 3 navigation (or EPUB 2 NCX) as metadata.
    // No full book paragraphs or contents are sent to any external service.
    const sectionPaths=new Set(sections),tocTitles=Object.create(null);
    for(const navigation of navigations.slice(0,3)){
      try{
        const markup=await decodeEntry(zip,navigation.path);
        const navDoc=new DOMParser().parseFromString(markup,
          navigation.kind==="ncx"?"application/xml":"text/html");
        const links=navigation.kind==="ncx"?
          Array.from(navDoc.querySelectorAll("navPoint")).map(n=>({
            href:n.querySelector("content")?.getAttribute("src")||"",
            title:n.querySelector("navLabel")?.textContent||""
          })):
          Array.from(navDoc.querySelectorAll("nav a[href]")).map(a=>({
            href:a.getAttribute("href")||"",title:a.textContent||""
          }));
        for(const link of links.slice(0,2500)){
          if(!link.href)continue;
          const path=normalized(navigation.path,link.href);
          const title=String(link.title).trim().replace(/\s+/g," ").slice(0,90);
          if(sectionPaths.has(path)&&title&&!tocTitles[path])tocTitles[path]=title;
        }
      }catch{} // A broken TOC never prevents reading from the valid spine.
    }
    const meta=packageDoc.querySelector("metadata")||
      packageDoc.getElementsByTagNameNS?.("*","metadata")?.[0];
    const fields=meta?Array.from(meta.children):[];
    const byName=name=>String(fields.find(n=>n.localName===name)?.textContent||"").trim();
    return {zip,sections:sections.slice(0,1500),sectionCount:sections.length,editionHash,tocTitles,
      title:byName("title"),author:byName("creator")};
  }
  function safeChapter(markup,strict=false){
    const documentHtml=new DOMParser().parseFromString(markup,"text/html");
    for(const node of documentHtml.querySelectorAll(
      "script,style,noscript,svg,iframe,object,embed,form,link,meta,video,audio,canvas,figure,img"))
      node.remove();
    const inline=node=>{
      if(node.nodeType===3)return esc(node.textContent||"");
      if(node.nodeType!==1)return "";
      const tag=node.tagName.toLowerCase();
      const children=Array.from(node.childNodes).map(inline).join("");
      if(tag==="br")return "<br>";
      if(["b","strong","i","em","sup","sub","small"].includes(tag))
        return "<"+tag+">"+children+"</"+tag+">";
      return children;
    };
    const selectors="h1,h2,h3,h4,h5,h6,p,li,blockquote,pre";
    let nodes=Array.from(documentHtml.querySelectorAll(selectors))
      .filter(node=>!node.parentElement?.closest(selectors));
    if(!nodes.length)nodes=[documentHtml.body];
    let total=0;
    const result=[];
    if(strict&&nodes.length>1600)throw Error('This EPUB section exceeds the supported text limit; whole-book preparation cannot safely include it.');
    for(const node of nodes.slice(0,1600)){
      const plain=(node.textContent||"").trim();
      if(!plain)continue;
      total+=plain.length;
      if(total>300000){if(strict)throw Error('This EPUB section exceeds the supported text limit.');break;}
      const sourceTag=node.tagName.toLowerCase();
      const tag=/^h[1-6]$/.test(sourceTag)?"h3":
        sourceTag==="blockquote"?"blockquote":"p";
      const clazz=sourceTag==="li"?' class="books-epub-list"':
        sourceTag==="pre"?' class="books-epub-verse"':"";
      result.push("<"+tag+clazz+">"+inline(node)+"</"+tag+">");
    }
    return result.join("")||"<p>No readable text in this section.</p>";
  }
  function chapterBlocks(markup,strict=false){
    const safe=safeChapter(markup,strict);
    if(safe==="<p>No readable text in this section.</p>")return [];
    const dom=new DOMParser().parseFromString(safe,"text/html");
    return Array.from(dom.body.children).map(node=>{
      const plain=(node.textContent||"").trim();
      return {html:node.outerHTML,
        words:plain?plain.split(/\s+/).length:0,
        heading:node.tagName==="H3"?plain.slice(0,90):""};
    }).filter(b=>b.words>0);
  }
  async function inspectEpub(file,onProgress){
    if(!window.StewardEpubOutline?.build)
      throw Error("EPUB planner is unavailable. Reopen Steward while online to update it.");
    const contents=await epubContents(file);
    const chapters=[];
    for(let i=0;i<contents.sections.length;i++){
      const path=contents.sections[i];
      const raw=await decodeEntry(contents.zip,path);
      const blocks=chapterBlocks(raw);
      chapters.push({spineIndex:i+1,path,blocks,
        heading:blocks.find(b=>b.heading)?.heading||""});
      if(i%10===0||i===contents.sections.length-1)onProgress?.(i+1,contents.sections.length);
    }
    return window.StewardEpubOutline.build(chapters,{
      title:contents.title||String(file.name||"").replace(/\.epub$/i,""),
      author:contents.author,fileSize:file.size,tocTitles:contents.tocTitles});
  }
  // Crossway's ESV Classic Reference EPUB uses canonical book and verse IDs.
  // All detection and text extraction happens on the importing device, not Firebase.
  function bibleTextFiles(contents){
    const byBook=new Map();
    for(const path of contents.sections){
      const match=path.match(/(?:^|\/)b(\d{2})\.\d{2}\.[^/]+\.text\.xhtml$/i);
      if(!match)continue;
      const number=Number(match[1]);
      if(number<1||number>66)continue;
      if(!byBook.has(number))byBook.set(number,[]);
      byBook.get(number).push(path);
    }
    return byBook;
  }
  async function inspectBibleEpub(file){
    const contents=await epubContents(file);
    const books=bibleTextFiles(contents);
    // Never call a random ebook a verse-mapped ESV. This recognizer is
    // deliberately specific to the supported publisher's known layout.
    if(!/\bESV\b/i.test(contents.title||"")||books.size!==66)
      throw Error("This EPUB does not have the supported 66-book ESV verse anchors. It can still be read as a normal EPUB.");
    const first=books.get(1)?.[0],last=books.get(66)?.[0];
    if(!first||!last)throw Error("The ESV book index is incomplete.");
    const firstText=await decodeEntry(contents.zip,first);
    const lastText=await decodeEntry(contents.zip,last);
    if(!/class=["'][^"']*\bh01001001\b/i.test(firstText)||
       !/class=["'][^"']*\bh66001001\b/i.test(lastText))
      throw Error("This EPUB's verse anchors do not match Steward's supported ESV format.");
    return {format:"crossway-esv-verses-v1",books:66,
      sections:[...books.values()].reduce((sum,paths)=>sum+paths.length,0),
      title:contents.title,edition:contents.title};
  }
  function extractEsvVerseText(doc,bookNumber,chapter){
    const bookKey=String(bookNumber).padStart(2,"0");
    const chapterKey=String(chapter).padStart(3,"0");
    const prefix="h"+bookKey+chapterKey;
    const byVerse=new Map();
    for(const element of doc.querySelectorAll("span[class]")){
      const verseClass=Array.from(element.classList||[]).find(c=>/^h\d{8}$/.test(c));
      if(!verseClass||!verseClass.startsWith(prefix))continue;
      const verse=Number(verseClass.slice(6));
      if(!Number.isInteger(verse)||verse<1||verse>190)continue;
      const copy=element.cloneNode(true);
      for(const extra of copy.querySelectorAll(
        ".crossref,.footnote,.verse-num,.book-name,.chapter-num,"+
        ".crossref-popup,.footnote-popup,.note,.pop-link,aside,script,style"))
        extra.remove();
      const piece=(copy.textContent||"").replace(/\s+/g," ").trim();
      if(!piece)continue;
      const previous=byVerse.get(verse)||"";
      byVerse.set(verse,previous?(previous+" "+piece):piece);
    }
    // Some Crossway headings (especially Psalms acrostics) carry a verse ID
    // on a paragraph instead of the usual hNNNNNNNN span. Recover those
    // exceptional verses from the associated paragraph, without headings or
    // footnote/cross-reference popup text.
    for(const anchor of doc.querySelectorAll("p[id]")){
      const match=String(anchor.id||"").match(/^v(\d{2})(\d{3})(\d{3})$/);
      if(!match||Number(match[1])!==bookNumber||Number(match[2])!==chapter)continue;
      const verse=Number(match[3]);
      if(byVerse.has(verse))continue;
      let target=anchor;
      if(anchor.classList?.contains("heading")||
         anchor.classList?.contains("psalm-acrostic-title")){
        const following=anchor.closest("header")?.nextElementSibling||
          anchor.nextElementSibling;
        if(following?.tagName==="P")target=following;
      }
      const copy=target.cloneNode(true);
      for(const extra of copy.querySelectorAll(
        ".crossref,.footnote,.verse-num,.book-name,.chapter-num,"+
        ".crossref-popup,.footnote-popup,.note,.pop-link,aside,script,style"))
        extra.remove();
      for(const extra of copy.querySelectorAll("span[class]")){
        if(Array.from(extra.classList||[]).some(c=>/^h\d{8}$/.test(c)))
          extra.remove();
      }
      const piece=(copy.textContent||"").replace(/\s+/g," ").trim();
      if(piece)byVerse.set(verse,piece);
    }
    if(!byVerse.size)return null;
    const verses=Array.from({length:Math.max(...byVerse.keys())},(_,i)=>byVerse.get(i+1)||"");
    // Never claim that an unrelated/partial EPUB is a mapped complete chapter.
    if(!verses[0])throw Error("The EPUB's selected chapter has no first verse.");
    return verses;
  }
  async function readBibleChapter(file,bookNumber,chapter){
    if(!Number.isInteger(bookNumber)||bookNumber<1||bookNumber>66||
       !Number.isInteger(chapter)||chapter<1||chapter>150)
      throw Error("Invalid Bible book or chapter.");
    const contents=await epubContents(file);
    const files=bibleTextFiles(contents).get(bookNumber)||[];
    if(!files.length)throw Error("The imported EPUB does not contain this Bible book.");
    const marker="h"+String(bookNumber).padStart(2,"0")+
      String(chapter).padStart(3,"0");
    for(const path of files){
      const raw=await decodeEntry(contents.zip,path);
      if(!raw.includes(marker))continue;
      const parsed=new DOMParser().parseFromString(raw,"text/html");
      const verses=extractEsvVerseText(parsed,bookNumber,chapter);
      if(verses?.length)return verses;
    }
    throw Error("The EPUB does not contain a mappable "+bookNumber+":"+chapter+" passage.");
  }
  function updateEpubProgress(){
    const local=active;
    if(!local||local.kind!=="epub"||!local.session)return;
    const body=document.getElementById("local-reader-body");
    if(body.dataset.narrationScroll==='true')return;
    const max=Math.max(1,body.scrollHeight-body.clientHeight);
    const fraction=Math.min(1,Math.max(0,body.scrollTop/max));
    const count=local.unitMode?Math.max(1,local.unitEnd-local.unitStart+1):
      Math.max(1,local.end-local.start+1);
    const current=local.unitMode?(local.unitIndex-local.unitStart):(local.index-local.start);
    const percent=Math.min(99,Math.floor((current+fraction)/count*100));
    local.scrollFraction=fraction;
    setProgress(percent);
  }
  function persistEpubProgress(){
    const local=active;
    if(!local||local.kind!=="epub")return;
    if(local.session){
      updateEpubProgress();
      local.onProgress?.({percent:local.percent||0,
        epubIndex:local.unitMode?null:local.index+1,
        unitIndex:local.unitMode?local.unitIndex:null,
        scrollFraction:local.scrollFraction||0});
    }else local.onPosition?.(String(local.index));
  }
  async function showUnit(delta){
    const local=active;
    if(!local||local.kind!=="epub"||!local.unitMode)return;
    pauseWhole("Preparation paused when you changed portions. Saved audio is kept.");
    readerTools?.clear("Opening the next planned portion.");
    if(delta!==0)persistEpubProgress();
    const requested=Math.max(local.unitStart,Math.min(local.unitEnd,local.unitIndex+delta));
    local.unitIndex=requested;
    const unit=local.outline.units[requested-1];
    if(!unit)throw Error("This EPUB unit is no longer available. Import the matching book.");
    const sequence=++ticket;
    const body=document.getElementById("local-reader-body");
    body.innerHTML='<p class="books-reader-note">Opening your planned reading…</p>';
    const savedFraction=delta===0&&local.progress?.unitIndex===requested?
      Number(local.progress?.scrollFraction)||0:0;
    try{
      const path=local.contents.sections[unit.spineIndex-1];
      if(!path)throw Error("This EPUB edition does not match the saved plan.");
      const text=await decodeEntry(local.contents.zip,path);
      const blocks=chapterBlocks(text);
      if(unit.fromBlock<1||unit.toBlock>blocks.length||unit.toBlock<unit.fromBlock)
        throw Error("EPUB content changed. Re-import the original file or regenerate your plan.");
      const html=blocks.slice(unit.fromBlock-1,unit.toBlock).map(b=>b.html).join("");
      if(sequence!==ticket||active!==local)return;
      body.innerHTML='<article class="books-epub-chapter">'+html+'</article>';
      updateNarration(local,"unit:"+requested);
      body.scrollTop=0;
      local.scrollFraction=0;
      const restore=()=>{
        if(active!==local)return;
        body.scrollTop=Math.max(0,body.scrollHeight-body.clientHeight)*savedFraction;
        updateEpubProgress();
      };
      if(typeof requestAnimationFrame==="function")requestAnimationFrame(restore);
      else setTimeout(restore,0);
    }catch(error){
      if(sequence===ticket)body.innerHTML='<p class="books-warning">'+esc(error.message)+'</p>';
    }
    document.getElementById("local-reader-controls").innerHTML=`
      <button class="btn secondary" type="button" data-reader-action="prev"
        ${requested===local.unitStart?"disabled":""}>← Previous</button>
      <span class="books-reader-section-count">Today's reading · portion
        ${requested-local.unitStart+1} of ${local.unitEnd-local.unitStart+1}</span>
      <button class="btn secondary" type="button" data-reader-action="next"
        ${requested===local.unitEnd?"disabled":""}>Next →</button>
      <button class="btn primary" type="button" data-reader-action="complete">Finished ✓</button>`;
  }
  async function showChapter(delta){
    const local=active;
    if(!local||local.kind!=="epub")return;
    pauseWhole("Preparation paused when you changed sections. Saved audio is kept.");
    readerTools?.clear("Opening the next EPUB section.");
    const oldIndex=local.index;
    if(delta!==0)persistEpubProgress();
    const first=Number.isInteger(local.start)?local.start:0;
    const last=Number.isInteger(local.end)?local.end:local.contents.sections.length-1;
    const index=Math.max(first,Math.min(last,oldIndex+delta));
    local.index=index;
    const sequence=++ticket;
    const body=document.getElementById("local-reader-body");
    body.innerHTML='<p class="books-reader-note">Opening your assigned section…</p>';
    const savedFraction=delta===0&&local.progress?.epubIndex===index+1?
      Number(local.progress?.scrollFraction)||0:0;
    try{
      const text=await decodeEntry(local.contents.zip,local.contents.sections[index]);
      if(sequence!==ticket||active!==local)return;
      body.innerHTML='<article class="books-epub-chapter">'+safeChapter(text)+'</article>';
      updateNarration(local,"section:"+index);
      body.scrollTop=0;local.scrollFraction=0;
      const restore=()=>{
        if(active!==local)return;
        body.scrollTop=Math.max(0,body.scrollHeight-body.clientHeight)*savedFraction;
        updateEpubProgress();
      };
      if(typeof requestAnimationFrame==="function")requestAnimationFrame(restore);
      else setTimeout(restore,0);
      if(!local.session)local.onPosition?.(String(index));
    }catch(error){
      if(sequence===ticket)body.innerHTML='<p class="books-warning">'+esc(error.message)+'</p>';
    }
    if(local.session){
      document.getElementById("local-reader-controls").innerHTML=`
        <button type="button" class="btn secondary" data-reader-action="prev" ${index===first?"disabled":""}>← Previous</button>
        <span class="books-reader-section-count">Assigned section ${index-first+1} of ${last-first+1}</span>
        <button type="button" class="btn secondary" data-reader-action="next" ${index===last?"disabled":""}>Next →</button>
        <button type="button" class="btn primary" data-reader-action="complete">Finished ✓</button>`;
    }else{
      document.getElementById("local-reader-controls").innerHTML=`
        <button type="button" class="btn secondary" data-reader-action="prev" ${index===first?"disabled":""}>← Previous</button>
        <span class="books-reader-section-count">Section ${index+1} of ${local.contents.sections.length}</span>
        <button type="button" class="btn primary" data-reader-action="next" ${index===last?"disabled":""}>Next →</button>`;
    }
  }
  async function openFile(file,opts={}){
    window.StewardReaderAudio?.stop?.();
    close();
    if(!(file instanceof Blob))throw Error("No readable local file.");
    const name=String(opts.fileName||file.name||"").toLowerCase();
    const kind=opts.kind||(/\.pdf$/i.test(name)?"pdf":"epub");
    if(kind==="pdf"){openPdf(file,opts);return;}
    if(kind!=="epub")throw Error("Only EPUB and PDF are supported.");
    const element=asDialog();
    active={kind:"epub",session:opts.session||null,
      onPosition:opts.onPosition,onProgress:opts.onProgress,
      onMap:opts.onMap,onComplete:opts.onComplete,
      progress:opts.progress||{},title:opts.title||"EPUB",
      catalog:{bookId:String(opts.bookId||""),sessionId:String(opts.session?.id||""),outlineId:String(opts.outline?.id||"")},
      audioEdition:String(opts.fileId||opts.fileName||file.name||opts.title||"epub")+":"+file.size,
      audioId:String(opts.fileId||opts.fileName||file.name||opts.title||"epub")+":"+file.size+":"+(opts.session?.id||"")};
    setReaderTitle(opts);
    document.getElementById("local-reader-body").innerHTML=
      '<p class="books-reader-note">Opening your EPUB…</p>';
    document.getElementById("local-reader-controls").innerHTML="";
    if(typeof element.showModal==="function")element.showModal();
    else element.setAttribute("open","");
    try{
      const local=active;
      const contents=await epubContents(file,true);
      if(!local||active!==local)return;
      local.contents=contents;
      if(local.session?.unitStart&&local.session?.unitEnd){
        const outline=opts.outline;
        if(!outline?.units?.length||outline.id!==local.session.outlineId)
          throw Error("This EPUB does not match the Claude-generated reading plan. Upload the matching edition.");
        const first=Number(local.session.unitStart),last=Number(local.session.unitEnd);
        if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||
          last>outline.units.length)throw Error("The assigned EPUB unit range is invalid.");
        local.outline=outline;local.unitMode=true;local.unitStart=first;local.unitEnd=last;
        const bookmark=Number(opts.progress?.unitIndex)||first;
        local.unitIndex=Math.max(first,Math.min(last,bookmark));
        await showUnit(0);
        return;
      }
      if(local.session){
        const first=Number(local.session.epubStart)||0;
        const last=Number(local.session.epubEnd)||first;
        if(!first||first<1||last>contents.sections.length||last<first){
          const choices=contents.sections.map((path,index)=>{
            const label=path.split("/").pop().slice(0,60);
            return '<option value="'+(index+1)+'">Section '+(index+1)+' · '+esc(label)+'</option>';
          }).join("");
          document.getElementById("local-reader-body").innerHTML=`
            <div class="books-reader-setup">
              <h3>Match this reading with your EPUB once</h3>
              <p>EPUB sections don't have printed page numbers. Choose the first and
                last EPUB section that cover <strong>${esc(local.session.label)}</strong>.
                Steward saves this mapping to your reading plan for the next time.</p>
              <form id="reader-map-epub" class="books-reader-map">
                <label>From section <select name="first">${choices}</select></label>
                <label>Through section <select name="last">${choices}</select></label>
                <button type="submit" class="btn primary">Save section range and start</button>
              </form>
              <p class="books-reader-note">The numbers are EPUB spine sections, including any foreword or introduction.
                Check the file's chapter names before confirming.</p>
            </div>`;
          return;
        }
        local.start=first-1;local.end=last-1;
        const saved=Number(opts.progress?.epubIndex)||first;
        local.index=Math.min(local.end,Math.max(local.start,saved-1));
      }else{
        local.start=0;local.end=contents.sections.length-1;
        local.index=Math.min(local.end,Math.max(0,Number(opts.position)||0));
      }
      await showChapter(0);
    }catch(error){
      document.getElementById("local-reader-body").innerHTML=
        '<p class="books-warning">'+esc(error.message)+'</p><p>Use a lawful DRM-free EPUB. Steward does not bypass publisher restrictions.</p>';
    }
  }
  function canonicalAudioId(local,index){
    if(!local?.catalog?.bookId||!local.contents?.editionHash)return undefined;
    return JSON.stringify(['epub-audio-v1',local.catalog.bookId,local.contents.editionHash,index.startsWith('unit:')?local.catalog.outlineId:'spine',index]);
  }
  function wholeStatus(){
    const available=!!(active?.kind==='epub'&&active.catalog?.bookId&&active.contents?.editionHash);
    let current=whole&&whole.local===active?whole:null;
    if(current?.state==='ready'){
      const ids=new Set(window.StewardSavedAudio?.list?.().map(r=>r.id)||[]);
      if(current.voiceKey!==window.StewardReaderAudio?.snapshot?.().voice?.key||!current.verifiedIds.every(id=>ids.has(id)))current=null;
    }
    return {available,bookId:active?.catalog?.bookId||'',...(current?{state:current.state,message:current.message,done:current.done,total:current.total}: {state:'idle',message:'',done:0,total:0})};
  }
  function pauseWhole(message='Preparation paused. Completed portions are kept.'){
    if(!whole||!['scanning','preparing'].includes(whole.state))return;
    ++wholeSerial;whole.state='paused';whole.message=message;
    // Cancel only the batch's own outstanding synthesis, never unrelated playback.
    if(whole.rendering)window.StewardNeuralSpeech?.cancelGeneration?.();
    whole.rendering=false;wholeNotify();
  }
  function cancelWhole(){pauseWhole();whole=null;wholeNotify();}
  function openAudioSettings(bookId){if(active?.catalog?.bookId===String(bookId)&&active.contents)readerTools?.openSettings?.('saved');}
  function cancelBookAudio(bookId){
    if(active?.catalog?.bookId!==String(bookId))return;
    pauseWhole('Preparation stopped. Saved audio can be managed below.');
    if(whole){whole=null;wholeNotify();}
    window.StewardReaderAudio?.stopOwner?.('book');
  }
  async function prepareWhole(){
    const local=active,store=window.StewardSavedAudio, audio=window.StewardReaderAudio,engine=window.StewardNeuralSpeech,buffer=window.StewardBufferedAudio;
    if(!wholeStatus().available)throw Error('Open a locally imported EPUB from your Books library first.');
    if(!store?.status().available)throw Error('Saved narration is unavailable until the account is restored.');
    if(whole&&['scanning','preparing'].includes(whole.state))return;
    const selected=audio.snapshot(),voiceKey=selected.voice?.key||'',voice=voiceKey.split('|')[0].replace(/^kokoro:/,'');
    if(!voiceKey.startsWith('kokoro:'))throw Error('Choose a downloaded natural voice in Playback first.');
    const canRender=()=>engine.voices().some(v=>v.voiceURI==='kokoro:'+voice);
    if(!canRender())throw Error('Install the natural voice pack in Playback before preparing a book.');
    const book=window.StewardBridge?.snapshot?.().books?.find(b=>b.id===local.catalog.bookId);
    if(!book)throw Error('Open this EPUB from your Books library.');
    const sessions=book.plan?.sessions||[];
    const useUnits=!!local.unitMode;
    if(sessions.some(s=>useUnits?!s.unitStart||!s.unitEnd:s.unitStart||s.unitEnd))
      throw Error('This plan mixes EPUB layouts. Use a consistent chapter or automatic unit plan before preparing the whole book.');
    if(local.contents.sectionCount>local.contents.sections.length)throw Error('This EPUB has more sections than Steward supports.');
    audio.reset();
    const id=++wholeSerial,ownerEpoch=store.status().epoch,backend=selected.prefs.backend;
    const run=whole={local,voiceKey,verifiedIds:[],state:'scanning',message:'Checking all readable EPUB sections...',done:0,total:0,rendering:false};
    const valid=()=>id===wholeSerial&&whole===run&&active===local&&store.status().available&&store.status().epoch===ownerEpoch&&audio.snapshot().voice?.key===voiceKey&&audio.snapshot().prefs.backend===backend&&!document.hidden;
    const check=()=>{if(!valid())throw Error('Preparation interrupted. Saved portions are kept.');};
    const update=(message)=>{run.message=message;wholeNotify();};
    // Each source is reconstructed using the same sanitizer and portion boundaries as the reader.
    function source(blocks,index){
      const unit=index.startsWith('unit:'),n=Number(index.split(':')[1]),session=sessions.find(s=>unit?n>=s.unitStart&&n<=s.unitEnd:n+1>=s.epubStart&&n+1<=s.epubEnd);
      const catalog={...local.catalog,sessionId:String(session?.id||'')};
      const nodes=Array.from(new DOMParser().parseFromString(blocks.map(b=>b.html).join(''),'text/html').body.children);
      return audio.prepare({owner:'book',id:local.audioEdition+':'+catalog.sessionId+':'+index+':displayed',savedId:canonicalAudioId(local,index),title:local.title+' - '+index,catalog,
        blocks:nodes.map((node,i)=>({text:node.textContent||'',label:node.tagName==='H3'?'Heading':'Paragraph '+(i+1)}))});
    }
    async function* documents(){
      for(let i=0;i<local.contents.sections.length;i++){
        check();const raw=await decodeEntry(local.contents.zip,local.contents.sections[i]);check();
        const blocks=chapterBlocks(raw,true);
        if(!blocks.length)continue;
        if(!useUnits){yield source(blocks,'section:'+i);continue;}
        const units=local.outline.units.filter(u=>u.spineIndex===i+1);
        let next=1;
        for(const u of units){
          if(u.fromBlock!==next||u.toBlock>blocks.length||u.toBlock<u.fromBlock)throw Error('The EPUB outline no longer covers the complete text. Re-import the matching edition.');
          yield source(blocks.slice(u.fromBlock-1,u.toBlock),'unit:'+u.index);next=u.toBlock+1;
        }
        if(next!==blocks.length+1)throw Error('The EPUB outline does not include every readable block. Reanalyze before preparing.');
      }
    }
    wholeNotify();
    try{
      let count=0,missing=0,words=0,already=0;
      for await(const doc of documents()){
        check();const chunks=buffer.chunksFor(doc);
        if(!doc.words.length||doc.words.length>3600||!chunks.length||chunks.length>500)
          throw Error('One EPUB section is too long to save safely. Use an automatic unit plan with smaller portions.');
        count++;const existing=await store.lookup(doc,voice);check();
        if(existing)already++;else{missing++;words+=doc.words.length;}
        run.total=count;update('Checking the book: '+count+' readable portions found...');
      }
      if(!count)throw Error('There is no supported readable EPUB text to prepare.');
      const space=await store.space();check();
      const estimate=words*16000;
      run.done=already;run.total=count;
      const warning=estimate>space.available?'\n\nEstimated audio exceeds current available space. Increase the storage allowance or free space if needed. Preparation stops safely at the limit.':'';
      const question='Prepare the whole EPUB in '+selected.voice.name+'?\n\n'+count+' readable portions, '+already+' already saved. Estimated additional audio: '+mib(estimate)+'. Available within the app/browser allowance: '+mib(space.available)+'.'+warning+'\n\nIncludes readable front/back matter, not just scheduled readings. Keep Steward open. Completed portions are saved privately and reused after interruption. No reading is marked complete. Only use lawful copies; local audio is not encrypted by private sync.';
      if(!window.confirm(question)){run.state='paused';update('Not started. Change the storage limit or resume when ready.');return;}
      try{navigator.storage?.persist?.().catch(()=>{});}catch{}
      run.state='preparing';run.done=0;update('Verifying saved portions and preparing missing audio...');
      for await(const doc of documents()){
        check();let savedRecord=null,meta=await store.lookup(doc,voice);check();
        if(meta){
          try{savedRecord=await store.load(doc,voice);}catch(e){check();throw Error('A saved portion could not be verified. Delete its damaged recording and resume. '+e.message);}
        }
        check();
        if(!savedRecord){
          const chunks=buffer.chunksFor(doc),prepared=[];let bytes=0;
          for(const c of chunks){
            check();update('Preparing portion '+(run.done+1)+' of '+run.total+' ('+(prepared.length+1)+'/'+chunks.length+' audio segments).');
            run.rendering=true;let result;
            try{result=await engine.render(c.text,voice,backend);}finally{run.rendering=false;}
            check();const blob=engine.wav(result.samples,result.sampleRate);bytes+=blob.size;
            if(bytes>64*1048576)throw Error('A portion exceeds the 64 MiB audio limit. Saved portions remain available.');
            prepared.push({...c,blob,duration:result.samples.length/result.sampleRate});
          }
          meta=await store.save({doc,voice,chunks:prepared},valid);check();
        }
        run.verifiedIds.push(meta.id);run.done++;update(run.done+' of '+run.total+' portions verified and saved.');
      }
      check();run.state='ready';update('Whole book audio ready: '+run.total+' readable portions verified for '+selected.voice.name+'.');
    }catch(e){
      if(whole===run&&id===wholeSerial){run.state='paused';run.rendering=false;update(e.message+' Completed recordings are kept. Resume to retry.');}
    }
  }
  document.addEventListener?.('visibilitychange',()=>{if(document.hidden)pauseWhole('Preparation paused when Steward was hidden. Resume with the app open.');});
  window.addEventListener?.('pagehide',()=>pauseWhole());
  window.addEventListener?.('steward:narration-owner',()=>{pauseWhole('Account changed. Saved portions remain scoped to the original account.');whole=null;wholeNotify();});
  window.addEventListener?.('steward:saved-audio',()=>{if(whole&&['scanning','preparing'].includes(whole.state)&&!window.StewardSavedAudio.status().available)pauseWhole('Account changed.');});
  window.StewardLocalReader=Object.freeze({openFile,close,inspectEpub,inspectBibleEpub,readBibleChapter,prepareWhole,pauseWhole,cancelWhole,wholeStatus,cancelBookAudio,openAudioSettings});
})();
