/* Steward local, offline EPUB/PDF reader. No book bytes leave this device. */
(function stewardLocalReader(){
  "use strict";
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const decoder=new TextDecoder("utf-8");
  let dialog,active=null,ticket=0,progressTimer=null,readerTools=null;
  const wholeNotify=()=>window.dispatchEvent(new Event('steward:whole-audio'));
  const mib=n=>(n/1048576).toFixed(1)+' MiB';
  function updateNarration(local,index){
    if(active!==local||!readerTools)return;
    local.listenFraction=null;local.lastListenState=null;local.lastListenSave=Date.now();local.audioSourceId=local.audioId+':'+index;
    const body=document.getElementById("local-reader-body");
    delete body.dataset.listeningFollow;delete body.dataset.followPad;delete body.dataset.narrationScroll;body.style.removeProperty('--reading-follow-pad');
    const nodes=Array.from(body.querySelector(".books-epub-chapter")?.children||[]);
    readerTools.setContent({id:local.audioId+":"+index,title:local.title+" - "+index,
      mediaTitle:local.session?.label||local.title,mediaSubtitle:local.session?.label?local.title:"",catalog:local.catalog,savedId:canonicalAudioId(local,index),blocks:nodes.map((element,i)=>({
      element,text:element.textContent||"",label:element.tagName==="H3"?"Heading":"Paragraph "+(i+1)}))});
    if(local.playOnOpen){local.playOnOpen=false;const source=readerTools.sourceForPlay?.();if(source)requestAnimationFrame(()=>{if(active===local&&dialog?.open)window.StewardReaderAudio?.play(source);});}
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
    window.StewardReaderAudio?.subscribe?.(syncListeningProgress);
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
      if(document.getElementById('local-reader-body').dataset.narrationScroll==='true')return;
      const a=window.StewardReaderAudio?.snapshot?.();if(!listeningHere(active,a)||a.state==='paused'&&a.followSuppressed)active.listenFraction=null;
      updateEpubProgress();
      clearTimeout(progressTimer);
      progressTimer=setTimeout(persistEpubProgress,800);
    },{passive:true});
    dialog.addEventListener("close",()=>{if(!dialog.open)cleanup();});
    applyReaderAppearance();
    return dialog;
  }
  function cleanup({discard=false,keepAudio=false}={}){
    if(!active)return;
    clearTimeout(progressTimer);
    if(!discard&&active?.kind==="epub"&&active.session)persistEpubProgress();
    readerTools?.clear(undefined,'text',{keepAudio:keepAudio&&!discard});
    if(!keepAudio||discard)window.StewardReaderAudio?.setBookContext?.(null);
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
        if(flags&1)throw Error("This EPUB is encrypted. Import a DRM-free edition.");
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
  function listeningHere(local,a){
    return !!(local?.audioSourceId&&a?.owner==='book'&&!a.preview&&a.id===local.audioSourceId+':displayed'&&a.total>0&&['playing','buffering','paused','ready','ended'].includes(a.state));
  }
  function syncListeningProgress(a){
    const local=active;if(!local?.session||!listeningHere(local,a)||a.state==='ready')return;
    // Both progress displays use the playback snapshot, not how far auto-scroll has moved.
    local.listenFraction=Math.max(0,Math.min(1,a.percent/100));
    const old=local.percent;updateEpubProgress();
    const changedState=local.lastListenState!==a.state;local.lastListenState=a.state;
    if((local.percent!==old&&Date.now()-(local.lastListenSave||0)>10000)||(changedState&&['paused','ended'].includes(a.state))){
      local.lastListenSave=Date.now();persistEpubProgress();
    }
  }
  function updateEpubProgress(){
    const local=active;
    if(!local||local.kind!=="epub"||!local.session)return;
    const body=document.getElementById("local-reader-body");
    const pad=body.dataset.listeningFollow==='true'?Number(body.dataset.followPad)||0:0;
    const max=Math.max(1,body.scrollHeight-body.clientHeight-2*pad);
    const fraction=Math.min(1,Math.max(0,(body.scrollTop-pad)/max));
    const count=local.unitMode?Math.max(1,local.unitEnd-local.unitStart+1):Math.max(1,local.end-local.start+1);
    const current=local.unitMode?(local.unitIndex-local.unitStart):(local.index-local.start);
    // A session may include several sections; 100% still requires Finished.
    const position=local.listenFraction===null||local.listenFraction===undefined?fraction:local.listenFraction;
    local.scrollFraction=fraction;
    setProgress(Math.min(99,Math.floor((current+position)/count*100)));
  }
  function persistEpubProgress(){
    const local=active;
    if(!local||local.kind!=="epub"||!local.contentReady)return;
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
    if(delta!==0)persistEpubProgress();
    local.contentReady=false;
    readerTools?.clear("Opening the next planned portion.");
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
      local.contentReady=true;
      if(local.onRead){const mark=local.onRead;local.onRead=null;mark();}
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
    const oldIndex=local.index;
    if(delta!==0)persistEpubProgress();
    local.contentReady=false;
    readerTools?.clear("Opening the next EPUB section.");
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
      local.contentReady=true;
      if(local.onRead){const mark=local.onRead;local.onRead=null;mark();}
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
    const preferred=opts.narrationVoice&&window.StewardReaderAudio?.voices().find(v=>v.voiceURI==='kokoro:'+opts.narrationVoice);
    window.StewardReaderAudio?.setBookContext?.(opts.bookId||null,preferred?window.StewardReaderAudio.voiceKey(preferred):opts.narrationVoice?'kokoro:'+opts.narrationVoice+'|'+(opts.narrationVoice[0]==='a'?'en-US':'en-GB'):null);
    active={kind:"epub",playOnOpen:!!opts.listen,session:opts.session||null,
      onPosition:opts.onPosition,onProgress:opts.onProgress,onRead:opts.onRead,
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
        '<p class="books-warning">'+esc(error.message)+'</p><p>Use a DRM-free EPUB. Steward does not bypass publisher restrictions.</p>';
    }
  }
  function canonicalAudioId(local,index){
    if(!local?.catalog?.bookId||!local.contents?.editionHash)return undefined;
    return JSON.stringify(['epub-audio-v1',local.catalog.bookId,local.contents.editionHash,index.startsWith('unit:')?local.catalog.outlineId:'spine',index]);
  }
  // App-wide queue. Durable task intent and validated segment checkpoints live
  // in the saved-audio DB; no task depends on a reader dialog or source DOM.
  const lockName='steward-narration-queue-v42';
  let jobs=[],loadedEpoch=-1,run=null,scanning=null,timer=null,holding=false,restoring=false,serial=0,holdUntil=0,leaving=false,updateHold=false,commandCount=0;
  const commands=new Set();
  let wake=null,wakePending=false;
  const store=()=>window.StewardSavedAudio, audio=()=>window.StewardReaderAudio, engine=()=>window.StewardNeuralSpeech;
  const scope=()=>store()?.status();
  const enabled=()=>!!scope()?.available&&!!navigator.locks?.request;
  const sameEpoch=e=>scope()?.available&&scope().epoch===e;
  const bookOf=id=>window.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);
  const canRender=j=>engine()?.voices().some(v=>v.voiceURI==='kokoro:'+j.voice);
  const audioBusy=()=>['playing','buffering','preparing'].includes(audio()?.snapshot().state)||Date.now()<holdUntil;
  const keepAwake=()=>{try{return localStorage.getItem('steward.narration.keep-awake')==='1';}catch{return false;}};
  function setKeepAwake(on){try{localStorage.setItem('steward.narration.keep-awake',on?'1':'0');}catch{}void syncWake();wholeNotify();}
  async function syncWake(){
    const wanted=()=>!!run&&!run.stopped&&keepAwake()&&!document.hidden&&!leaving;
    if(!wanted()){if(wake){const old=wake;wake=null;try{await old.release();}catch{}}return;}
    if(wake||wakePending||!navigator.wakeLock?.request)return;
    wakePending=true;try{const w=await navigator.wakeLock.request('screen');if(!wanted())await w.release();else{wake=w;w.addEventListener('release',()=>{if(wake===w)wake=null;});}}catch{}finally{wakePending=false;}
  }
  const broadcast=typeof BroadcastChannel==='function'?new BroadcastChannel('steward-narration-queue-v42'):null;
  function changed(){wholeNotify();try{broadcast?.postMessage('changed');}catch{}}
  function updateLocal(j){const at=jobs.findIndex(x=>x.key===j.key);if(at<0)jobs.push({...j});else jobs[at]={...j};}
  function publicJob(j,ids=new Set(store().list().map(r=>r.id))){
    if(!j)return null;
    const live=run?.job.key===j.key&&!run.stopped;
    const verified=(j.verifiedIds||[]).filter(id=>ids.has(id));
    const ready=j.state==='ready'&&!j.needsCheck&&j.total>0&&verified.length===j.total;
    const done=j.state==='ready'?verified.length:j.done;
    const needsCheck=!!j.needsCheck&&!live;
    return {...j,done,needsCheck,state:live?'preparing':j.state==='ready'?(ready?'ready':'paused'):j.auto?'queued':'paused',
      message:live?run.message:needsCheck?'Book or saved audio changed. Check this recording again.':j.state==='ready'&&!ready?'Some saved audio is missing. Resume to restore it.':j.auto&&!canRender(j)?'Waiting for the natural voice pack. Install it in Playback.':j.message||'',segment:live?run.segment:j.segment||0,segments:live?run.segments:j.segments||0};
  }
  function queueStatus(){const ids=new Set(store().list().map(r=>r.id));return {available:enabled(),jobs:loadedEpoch===scope()?.epoch?jobs.map(j=>publicJob(j,ids)):[],scanning:scanning?{bookId:scanning.bookId,title:scanning.title,voice:scanning.voice,message:scanning.message}:null,
    updateHeld:updateHold,updateSettling:!!run||holding||commandCount>0,
    prepMode:window.StewardPreparation?.mode()||'auto',prepLanes:run?.renderer?.count||1,keepAwake:keepAwake(),wakeSupported:!!navigator.wakeLock?.request,wakeActive:!!wake,otherTab:!holding&&!!timer&&jobs.some(j=>j.auto&&j.state!=='ready')};}
  function wholeJobs(){
    const local=active,bookId=local?.catalog?.bookId;
    if(!bookId||local.kind!=='epub'||!local.contents?.editionHash||loadedEpoch!==scope()?.epoch)return [];
    return jobs.filter(j=>j.bookId===bookId&&j.edition===local.contents.editionHash&&j.useUnits===!!local.unitMode&&j.outlineId===(local.unitMode?local.catalog.outlineId:'')).map(j=>publicJob(j));
  }
  function wholeStatus(voice=audio()?.snapshot().voice?.key?.split('|')[0].replace(/^kokoro:/,'')){
    const available=!!(active?.kind==='epub'&&active.catalog?.bookId&&active.contents?.editionHash),bookId=active?.catalog?.bookId||'';
    const match=wholeJobs().find(j=>j.voice===voice);
    if(scanning?.bookId===bookId&&scanning.voice===voice)return {available,bookId,voice,state:'scanning',message:scanning.message,done:0,total:0};
    return {available,bookId,voice,...(match||{state:'idle',message:'',done:0,total:0})};
  }
  function setPrepMode(value){
    window.StewardPreparation.setMode(value);halt('Preparation mode changed. Resuming from saved segments.');wholeNotify();schedule();
  }
  function halt(message='Preparation will resume when Steward is ready.'){
    if(!run||run.stopped)return;run.stopped=true;run.message=message;run.renderer?.dispose();void syncWake();wholeNotify();
  }
  function suspendQueue(){holdUntil=Date.now()+600;halt('Waiting for playback or voice setup. Your progress is saved.');schedule(700);}
  // Temporarily checkpoint work without changing any persisted auto/resume preference.
  function holdForUpdate(){updateHold=true;++serial;scanning=null;clearTimeout(timer);timer=null;halt('Paused for the update. Saved checkpoints will resume after reload.');wholeNotify();}
  function releaseUpdateHold(){updateHold=false;wholeNotify();schedule();}
  function schedule(delay=100){
    if(updateHold||leaving||!enabled()||document.hidden||timer||restoring)return;
    timer=setTimeout(()=>{timer=null;void pump();},delay);
  }
  async function refreshQueue(){
    const e=scope()?.epoch;if(!enabled()){jobs=[];loadedEpoch=-1;wholeNotify();return;}
    try{const rows=await store().queueRead();if(!sameEpoch(e))return;loadedEpoch=e;jobs=rows;wholeNotify();}catch{if(sameEpoch(e)){jobs=[];loadedEpoch=-1;wholeNotify();}}
  }
  async function restoreQueue(){
    if(!enabled()||restoring||loadedEpoch===scope().epoch)return;
    restoring=true;try{await refreshQueue();}finally{restoring=false;schedule();}
  }
  async function command(fn){
    if(updateHold)throw Error('Narration is paused for the Steward update.');
    ++commandCount;try{return await commandCore(fn);}finally{--commandCount;wholeNotify();}
  }
  async function commandCore(fn){
    if(!enabled())throw Error('Open Steward in a browser that supports local narration tasks.');
    const e=scope().epoch;
    // Commands in the working tab share its lock; other tabs must not mutate its job.
    if(holding){const p=Promise.resolve().then(()=>fn(()=>sameEpoch(e)));commands.add(p);try{return await p;}finally{commands.delete(p);}}
    return navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
      if(!lock)throw Error('Narration is running in another Steward tab. Manage it there.');
      if(!sameEpoch(e))throw Error('Account changed.');
      await refreshQueue();return fn(()=>sameEpoch(e));
    });
  }
  function noticeError(e){window.StewardBridge?.notice?.(e.message||String(e));}
  async function pauseJob(key){
    try{await command(async guard=>{
      const j=jobs.find(x=>x.key===key);if(!j)return;
      if(run?.job.key===key)halt('Paused. Completed segments are saved.');
      const next={...j,auto:false,state:'paused',message:'Paused. Completed segments are saved.'};
      await store().queueWrite(next,guard);updateLocal(next);changed();
    });}catch(e){noticeError(e);}finally{schedule();}
  }
  async function resumeJob(key){
    try{await command(async guard=>{
      const j=jobs.find(x=>x.key===key);if(!j)return;
      const next={...j,auto:true,dismissed:false,state:'queued',message:'Queued. Checking saved audio before continuing.'};
      await store().queueWrite(next,guard);updateLocal(next);changed();
    });}catch(e){noticeError(e);}finally{schedule();}
  }
  async function cancelJob(key,ask=true){
    if(ask&&!window.confirm('Cancel this narration task? Completed saved portions stay. Unfinished segment checkpoints are removed.'))return;
    try{await command(async guard=>{
      if(run?.job.key===key)halt('Cancelled.');
      await store().queueRemove([key],guard);jobs=jobs.filter(j=>j.key!==key);changed();
    });}catch(e){noticeError(e);}finally{schedule();}
  }
  async function dismissReady(key){
    try{await command(async guard=>{const j=jobs.find(x=>x.key===key);if(!j||publicJob(j).state!=='ready')return;
      const next={...j,dismissed:true};await store().queueWrite(next,guard);updateLocal(next);changed();});}catch(e){noticeError(e);}
  }
  function pauseWhole(voice){const j=wholeStatus(voice);if(j.key)return pauseJob(j.key);}
  function cancelWhole(voice){const j=wholeStatus(voice);if(j.key)return cancelJob(j.key);}
  async function continuePreparedAudio(voice){
    // Never generate or download new audio after a passive auto-advance.
    // Respect the current planned range; no completion or next-session mutation.
    const local=active;if(local?.kind!=="epub"||!dialog?.open||!readerTools?.sourceForPlay)return false;
    const next=local.unitMode?local.unitIndex<local.unitEnd:local.index<(Number.isInteger(local.end)?local.end:local.contents.sections.length-1);
    if(!next)return false;
    try{
      if(local.unitMode)await showUnit(1);else await showChapter(1);
      if(active!==local||!dialog.open)return false;
      const source=readerTools.sourceForPlay(),a=window.StewardReaderAudio;if(!source||!a.snapshot().prefs.autoNext)return false;
      const doc=a.prepare(source),record=await window.StewardSavedAudio.lookup(doc,voice);
      if(active!==local||!dialog.open||!a.snapshot().prefs.autoNext||a.snapshot().owner||!a.snapshot().voice?.key.startsWith('kokoro:'+voice+'|'))return false;
      if(!record){window.StewardActivity?.post("next-audio:"+doc.key,"Next section needs audio","Prepare or download the next section before continuing. Reading checkmarks are unchanged.","books");return false;}
      a.play(source,{requireSaved:true});return true;
    }catch{return false;}
  }
  function openAudioSettings(bookId){if(active?.catalog?.bookId===String(bookId)&&active.contents)readerTools?.openSettings?.('saved');}
  async function pauseBookQueue(bookId){
    const id=String(bookId);if(!enabled())return;
    if(scanning?.bookId===id){++serial;scanning=null;wholeNotify();}
    await command(async guard=>{
      if(run?.job.bookId===id)halt('Book file or audio changed. Resume when ready.');
      for(const j of jobs.filter(x=>x.bookId===id)){
        const next={...j,auto:false,needsCheck:true,state:'paused',message:'Book file or audio changed. Resume when ready.'};
        await store().queueWrite(next,guard);updateLocal(next);
      }changed();
    });schedule();
  }
  async function cancelBookAudio(bookId){
    const id=String(bookId);if(scanning?.bookId===id){++serial;scanning=null;}
    if(active?.catalog?.bookId===id)audio()?.stopOwner?.('book');
    if(!enabled()){if(scope()?.available&&jobs.some(j=>j.bookId===id))throw Error('Close other Steward tabs to manage saved narration.');return;}
    await command(async guard=>{
      if(run?.job.bookId===id)halt('Book audio preparation stopped.');
      const keys=jobs.filter(j=>j.bookId===id).map(j=>j.key);
      if(keys.length)await store().queueRemove(keys,guard);
      jobs=jobs.filter(j=>j.bookId!==id);changed();
    });schedule();
  }
  // Reopen the exact private EPUB from device storage, never from the active reader.
  async function context(job,check,{receiving=false}={}){
    const book=bookOf(job.bookId);if(!book)throw Error('This book is no longer in your library.');
    const record=await window.StewardBookFiles?.get(job.bookId);check();
    if(record?.kind!=='epub'||!record.blob)throw Error('Attach the original EPUB on this device, then resume.');
    if(book.driveFileDigest){
      const digest=record.fileDigest||await window.StewardBookPackage.hash(await record.blob.arrayBuffer());check();
      if(digest!==book.driveFileDigest)throw Error('Local EPUB differs from the synced archived edition. Restore the matching book before preparing narration.');
    }
    const contents=await epubContents(record.blob,true);check();
    if(!receiving&&contents.editionHash!==job.edition)throw Error('The attached EPUB changed. Cancel this task and prepare the matching edition.');
    const outline=record.outline||await window.StewardBookFiles.getOutline(job.bookId);check();
    const sessions=book.plan?.sessions||[];
    if(job.useUnits&&(!outline||outline.id!==job.outlineId||book.plan.outlineId!==job.outlineId)||
       sessions.some(s=>job.useUnits?!s.unitStart||!s.unitEnd:s.unitStart||s.unitEnd))
      throw Error('The reading layout changed. Cancel this task and prepare again.');
    if(contents.sectionCount>contents.sections.length)throw Error('This EPUB exceeds the supported section limit.');
    return {contents,outline,sessions,catalog:{bookId:job.bookId,outlineId:outline?.id||''},title:book.title,
      audioEdition:String(record.name||record.blob.name||book.title||'epub')+':'+record.blob.size};
  }
  async function* documents(job,local,check){
    const make=(blocks,index)=>{
      const unit=index.startsWith('unit:'),n=Number(index.split(':')[1]),session=local.sessions.find(s=>unit?n>=s.unitStart&&n<=s.unitEnd:n+1>=s.epubStart&&n+1<=s.epubEnd);
      const catalog={...local.catalog,sessionId:String(session?.id||'')};
      const nodes=Array.from(new DOMParser().parseFromString(blocks.map(b=>b.html).join(''),'text/html').body.children);
      return audio().prepare({owner:'book',id:local.audioEdition+':'+catalog.sessionId+':'+index+':displayed',savedId:canonicalAudioId(local,index),title:local.title+' - '+index,catalog,
        blocks:nodes.map((node,i)=>({text:node.textContent||'',label:node.tagName==='H3'?'Heading':'Paragraph '+(i+1)}))});
    };
    for(let i=0;i<local.contents.sections.length;i++){
      check();const raw=await decodeEntry(local.contents.zip,local.contents.sections[i]);check();const blocks=chapterBlocks(raw,true);
      if(!blocks.length)continue;
      if(!job.useUnits){yield make(blocks,'section:'+i);continue;}
      let next=1;for(const u of local.outline.units.filter(u=>u.spineIndex===i+1)){
        if(u.fromBlock!==next||u.toBlock>blocks.length||u.toBlock<u.fromBlock)throw Error('The EPUB outline no longer covers the complete text.');
        yield make(blocks.slice(u.fromBlock-1,u.toBlock),'unit:'+u.index);next=u.toBlock+1;
      }
      if(next!==blocks.length+1)throw Error('The EPUB outline does not include every readable block. Reanalyze before preparing.');
    }
  }
  function chunksFor(doc){
    const c=window.StewardBufferedAudio.chunksFor(doc);
    if(!doc.words.length||doc.words.length>3600||!c.length||c.length>500)throw Error('One EPUB section is too long to save safely. Use an automatic unit plan with smaller portions.');
    return c;
  }
  // Read-only discovery of exact EPUB portions for an authorized receiver.
  // This never synthesizes or creates shared preparation intent.
  async function receiveBookAudio(bookId,voices,restore,guard){
    if(!enabled()||updateHold||holding||run)return {downloaded:0,issue:'Waiting for local preparation to finish.'};
    const e=scope().epoch,book=bookOf(bookId);if(!book||book.type!=='epub')return {downloaded:0};
    const layout=book.plan?.outlineId||'',valid=()=>sameEpoch(e)&&!updateHold&&!leaving&&!run&&!holding&&guard();
    const check=()=>{if(!valid())throw Error('Receiving paused. Existing copies are kept.');};
    const job={bookId,useUnits:!!layout,outlineId:layout};
    const ctx=await context(job,check,{receiving:true});
    let downloaded=0,total=0,issue='';const verified=new Map(voices.map(v=>[v,[]]));
    for await(const doc of documents(job,ctx,check)){
      check();total++;
      try{chunksFor(doc);}catch{continue;}
      for(const voice of voices){
        check();
        try{
          let meta=await store().lookup(doc,voice);check();
          if(!meta){meta=await restore(doc,voice,valid);check();if(meta)downloaded++;}
          if(meta){await store().load(doc,voice);check();verified.get(voice).push(meta.id);}
        }catch(err){check();issue=String(err.message||'Incoming audio needs attention.').slice(0,180);if(/storage|quota/i.test(issue))return {downloaded,issue};}
      }
    }
    // Only complete, source-validated local coverage may create a hidden ready
    // record. Leave an existing task and its pause/cancel intent untouched.
    for(const [voice,ids] of verified){
      check();if(!total||ids.length!==total||new Set(ids).size!==total)continue;
      const ready={...job,title:book.title,edition:ctx.contents.editionHash,voice,backend:'cpu',createdAt:Date.now(),state:'ready',auto:false,dismissed:true,done:total,total,verifiedIds:ids,segment:0,segments:0,message:'Whole book audio verified on this device.'};
      ready.key=await store().hash(JSON.stringify([bookId,ready.edition,ready.useUnits,layout,voice]));check();
      // command() obtains the same per-device lock as preparation, so a
      // receiver can never replace an actively edited task.
      if(jobs.some(j=>j.key===ready.key))continue;
      await command(async safe=>{if(!safe()||!guard()||!sameEpoch(e)||updateHold)return;if(jobs.some(j=>j.key===ready.key))return;await store().queueWrite(ready,()=>safe()&&guard()&&!updateHold);updateLocal(ready);changed();});
    }
    return {downloaded,issue};
  }
  // Both entry points use one durable queue; preparation needs no open reader.
  async function prepareBook(bookId,requestedVoice,{review,valid=()=>true}={}){
    if(updateHold)throw Error('Narration is paused for the Steward update.');
    if(!enabled())throw Error('Local narration storage is unavailable in this browser.');
    const book=bookOf(String(bookId)),selected=audio().snapshot(),voice=requestedVoice||selected.voice?.key?.split('|')[0].replace(/^kokoro:/,'');
    if(!book||book.type!=='epub')throw Error('Choose an EPUB book.');
    const chosen=engine()?.voices().find(v=>v.voiceURI==='kokoro:'+voice);
    if(!chosen)throw Error('Download natural voices to prepare missing audio.');
    if(scanning)throw Error('Another book is being checked. Try again after that check finishes.');
    const e=scope().epoch,id=++serial,layout=book.plan?.outlineId||'',editionStamp=book.driveFileDigest||'',outlineStamp=book.epubOutlineId||'';
    const check=()=>{const current=bookOf(book.id);if(id!==serial||!sameEpoch(e)||leaving||updateHold||!valid()||!current||(current.plan?.outlineId||'')!==layout||(current.driveFileDigest||'')!==editionStamp||(current.epubOutlineId||'')!==outlineStamp)throw Error('Preparation setup interrupted. Existing audio is kept.');};
    scanning={bookId:book.id,title:book.title,voice,message:'Checking book and storage…'};wholeNotify();
    try{
      const record=await window.StewardBookFiles?.get(book.id);check();
      if(record?.kind!=='epub'||!record.blob)throw Error('This device needs the original EPUB. Open Book settings to attach or download it.');
      const contents=await epubContents(record.blob,true);check();
      const job={bookId:book.id,title:book.title,edition:contents.editionHash,useUnits:!!layout,outlineId:layout,voice,backend:selected.prefs.backend,createdAt:Date.now(),auto:true,state:'queued',done:0,total:0,verifiedIds:[],segment:0,segments:0};
      job.key=await store().hash(JSON.stringify([job.bookId,job.edition,job.useUnits,job.outlineId,job.voice]));check();
      const existingJob=jobs.find(j=>j.key===job.key);
      if(existingJob){const current=publicJob(existingJob);
        if(current.state==='ready')return {state:'ready',voice,key:job.key};
        if(['preparing','queued'].includes(current.state))return {state:current.state,voice,key:job.key};
        if(current.state==='paused'){await window.StewardDriveArchive?.changeIncomingExclusion?.(String(bookId),'audio',false);check();await resumeJob(job.key);check();return {state:publicJob(jobs.find(j=>j.key===job.key))?.state||'paused',voice,key:job.key};}
      }
      const ctx=await context(job,check);let words=0,already=0;
      for await(const doc of documents(job,ctx,check)){chunksFor(doc);job.total++;const existing=await store().lookup(doc,voice);check();if(existing){already++;job.verifiedIds.push(existing.id);}else words+=doc.words.length;}
      if(!job.total)throw Error('There is no supported readable EPUB text.');
      const space=await store().space();check();
      const estimate=words*16000,info={bookId:book.id,title:book.title,voice,voiceName:chosen.name,total:job.total,already,estimate,available:space.available};
      const warning=estimate>space.available?'\n\nEstimated size exceeds the current allowance. Increase it or free space if needed; preparation stops safely at the limit.':'';
      const approved=review?await review(info):window.confirm('Prepare the whole EPUB in '+chosen.name+'?\n\n'+job.total+' readable portions, '+already+' already saved. Estimated additional audio (uncompressed upper estimate): '+mib(estimate)+'. Available: '+mib(space.available)+'.'+warning+'\n\nSaved checkpoints resume when Steward reopens. Narration stays on this device unless encrypted Drive archives are enabled. Preparation does not mark reading complete.');
      if(!approved)return {state:'cancelled',voice};check();
      await window.StewardDriveArchive?.changeIncomingExclusion?.(String(bookId),'audio',false);check();
      job.done=already;job.message='Queued. Checking saved portions.';
      await command(async guard=>{check();const latest=jobs.find(j=>j.key===job.key);if(latest&&['preparing','queued','ready'].includes(publicJob(latest).state))return;await store().queueWrite(job,()=>guard()&&sameEpoch(e)&&id===serial&&valid());updateLocal(job);changed();});
      try{navigator.storage?.persist?.().catch(()=>{});}catch{}
      return {state:'queued',voice,key:job.key};
    }finally{if(id===serial)scanning=null;wholeNotify();schedule();}
  }
  async function prepareWhole(requestedVoice){
    const bookId=active?.catalog?.bookId;
    if(!wholeStatus(requestedVoice).available||!bookId)throw Error('Open a local EPUB or prepare from Books.');
    return prepareBook(bookId,requestedVoice);
  }
  async function work(job){
    const e=scope().epoch,r=run={job,stopped:false,message:'Checking saved portions...',segment:job.segment||0,segments:job.segments||0,renderer:null};
    let lease=null,coordinated=false,complete=false;
    const localValid=()=>run===r&&!r.stopped&&!leaving&&!updateHold&&sameEpoch(e);
    const valid=()=>localValid()&&(!coordinated||lease?.valid());
    const check=()=>{if(!valid())throw Error('Preparation interrupted.');};
    const checkpoint=async changes=>{check();Object.assign(job,changes);await store().queueWrite(job,valid);check();updateLocal(job);changed();};
    const info=message=>{r.message=message;wholeNotify();};
    wholeNotify();void syncWake();
    try{
      if(window.StewardPrivateExtras?.requested()){
        lease=await window.StewardPrivateExtras.acquire();if(!localValid()){await lease?.release();return;}
        if(!lease){await checkpoint({auto:false,state:'paused',message:'Another device is preparing narration. Resume after its archives arrive.'});return;}
        coordinated=true;check();
      }
      const ctx=await context(job,check);check();
      const drive=window.StewardDriveArchive;if(drive?.status().connected){await drive.refresh(true);check();}
      let verified=[],done=0;
      const existingIds=new Set(store().list().map(r=>r.id));
      const known=new Set((job.verifiedIds||[]).filter(id=>existingIds.has(id)));
      // Previously saved portions and individual WAV segments are checked, not regenerated.
      for await(const doc of documents(job,ctx,check)){
        check();if(!bookOf(job.bookId))throw Error('This book was removed from your library. Cancel its task.');const chunks=chunksFor(doc);let meta=await store().lookup(doc,job.voice);check();
        if(!meta&&drive?.status().connected){meta=await drive.restore(doc,job.voice,valid,false);check();}
        if(meta){
          await store().load(doc,job.voice);check();
          const draft=await store().draftLoad(job,doc,valid);if(draft.chunks.length)await store().discardDraft(draft.id,valid);
        }else{
          let draft=await store().draftLoad(job,doc,valid);check();
          r.segment=draft.chunks.length;r.segments=chunks.length;
          await checkpoint({done:known.size,verifiedIds:[...known],segment:r.segment,segments:r.segments});
          const prep=window.StewardPreparation;
          let count=r.forceSingle?1:prep.lanes(job.backend),i=draft.chunks.length;
          while(i<chunks.length){
            check();
            if(!r.renderer||r.renderer.count!==count){r.renderer?.dispose();engine().dispose();r.renderer=prep.createPool(()=>engine().createBatchRenderer(),count);}
            const prime=n=>{if(n<chunks.length)r.renderer.prime(n,chunks[n],job.voice,job.backend);};
            for(let n=i;n<Math.min(i+count,chunks.length);n++)prime(n);
            for(;i<chunks.length;i++){
              check();if(!bookOf(job.bookId))throw Error('This book was removed from your library. Cancel its task.');if(audioBusy()){suspendQueue();check();}
              if(!canRender(job))throw Error('Natural voice pack is not ready. Install it, then resume.');
              const c=chunks[i];info('Preparing portion '+(done+1)+' of '+job.total+' • segment '+(i+1)+'/'+chunks.length+(count===2?' • 2 CPU workers':''));
              let result;
              try{result=await r.renderer.take(i);}
              catch(err){check();if(count!==2)throw err;r.renderer.dispose();r.renderer=null;count=1;r.forceSingle=true;info('Parallel preparation unavailable. Continuing with one worker.');break;}
              check();
              if(count===2)prime(i+count);
              const blob=engine().wav(result.samples,result.sampleRate);
              draft=await store().draftAppend(draft,{...c,blob},valid);check();
              r.segment=draft.chunks.length;
              // draftAppend already commits job segment atomically; avoid another write.
              job.segment=r.segment;job.segments=r.segments;updateLocal(job);changed();
              if(count===1&&i+1<chunks.length)prime(i+1);
            }
          }
          meta=await store().save({doc,voice:job.voice,chunks:draft.chunks},valid,draft.id);check();
        }
        verified.push(meta.id);known.add(meta.id);done++;r.segment=r.segments=0;
        await checkpoint({done:known.size,verifiedIds:[...known],segment:0,segments:0});
        info(done+' of '+job.total+' portions verified and saved.');
        if(lease){await drive.confirmSharedArchive(meta,valid);check();}
      }
      check();if(done!==job.total)throw Error('Readable portion count changed. Cancel and prepare the matching edition.');
      await checkpoint({state:'ready',auto:false,needsCheck:false,done,verifiedIds:verified,segment:0,segments:0,message:'Whole book audio ready.'});complete=true;
    }catch(err){
      if(coordinated&&localValid()&&!lease?.valid()){try{Object.assign(job,{auto:false,state:'paused',message:'Shared preparation lease lost. Saved checkpoints are kept; resume when connected.'});await store().queueWrite(job,localValid);updateLocal(job);changed();}catch{}}
      else if(valid()){
        try{await checkpoint({auto:false,state:'paused',message:err.message+' Saved checkpoints are kept. Resume to retry.'});}catch{}
      }
    }finally{r.renderer?.dispose();await lease?.release(complete);if(run===r)run=null;void syncWake();wholeNotify();}
  }
  async function pump(){
    if(updateHold||leaving||holding||!enabled()||document.hidden||audioBusy()||restoring||window.StewardDriveArchive?.status().receiving){if(!updateHold&&!leaving&&enabled()&&jobs.some(j=>j.auto))schedule(1000);return;}
    if(loadedEpoch!==scope().epoch){await restoreQueue();return;}
    if(!jobs.some(j=>j.auto&&j.state!=='ready'&&canRender(j)))return;
    const e=scope().epoch;
    try{await navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
      if(!lock||!sameEpoch(e)||leaving||updateHold)return;
      holding=true;try{await store().refresh();await refreshQueue();while(sameEpoch(e)&&!leaving&&!updateHold&&!document.hidden&&!audioBusy()){
        const next=jobs.find(j=>j.auto&&j.state!=='ready'&&canRender(j));if(!next)break;
        await work({...next});if(run||!sameEpoch(e)||leaving||updateHold||audioBusy())break;
        // A failed checkpoint must not spin indefinitely.
        await refreshQueue();if(jobs.find(j=>j.key===next.key)?.auto&&jobs.find(j=>j.key===next.key)?.done===next.done)break;
      }}finally{while(commands.size)await Promise.allSettled([...commands]);holding=false;}
    });}catch{}finally{if(jobs.some(j=>j.auto&&j.state!=='ready'&&canRender(j)))schedule(1500);}
  }
  broadcast?.addEventListener('message',()=>{if(!holding)void refreshQueue().then(()=>schedule());});
  document.addEventListener?.('visibilitychange',()=>{void syncWake();if(!document.hidden)schedule();});
  window.addEventListener?.('pagehide',()=>{leaving=true;halt();clearTimeout(timer);timer=null;if(active?.kind==='epub'&&active.session)persistEpubProgress();});
  window.addEventListener?.('pageshow',()=>{leaving=false;schedule();});
  window.addEventListener?.('steward:saved-audio',()=>{
    if(loadedEpoch!==scope()?.epoch){++serial;scanning=null;halt('Account changed.');jobs=[];loadedEpoch=-1;wholeNotify();void restoreQueue();}
    else wholeNotify();
  });
  window.addEventListener?.('steward:voices',()=>{if(run&&!canRender(run.job))halt('Voice pack unavailable.');schedule();});
  audio()?.subscribe?.(()=>{if(!audioBusy()&&jobs.some(j=>j.auto))schedule();});
  // Load only after the real account scope is restored; no stale marker inference.
  if(enabled())void restoreQueue();
  window.StewardLocalReader=Object.freeze({openFile,close,inspectEpub,inspectBibleEpub,readBibleChapter,prepareBook,prepareWhole,pauseWhole,cancelWhole,wholeStatus,wholeJobs,cancelBookAudio,openAudioSettings,
    receiveBookAudio,queueStatus,pauseJob,resumeJob,cancelJob,dismissReady,setKeepAwake,setPrepMode,suspendQueue,holdForUpdate,releaseUpdateHold,pauseBookQueue,continuePreparedAudio});
})();
