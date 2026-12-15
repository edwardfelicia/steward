/* Account-free public worship snapshot. No private database or login access. */
(function(){
"use strict";
const view=document.getElementById("public-family-view");
const dialog=document.getElementById("public-family-share-dialog");
if(!view||!dialog)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const short=(v,n)=>String(v??"").trim().slice(0,n);
function normalize(raw){
 if(!raw||typeof raw!=="object")throw Error("This shared worship link is invalid.");
 const h=raw.hymn||{},c=raw.catechism||{};
 const out={v:1,hymn:{id:/^hymn-[a-z0-9-]{2,90}$/i.test(h.id||"")?short(h.id,90):"",
     title:short(h.title,140),author:short(h.author,100),tune:short(h.tune,100),
     sourceUrl:short(h.sourceUrl,400)},
   word:short(raw.word,130),questions:(Array.isArray(raw.questions)?raw.questions:[])
     .slice(0,8).map(x=>short(x,220)).filter(Boolean),
   catechism:{number:Math.max(0,Math.min(114,Number(c.number)||0)),
     question:short(c.question,350),answer:short(c.answer,800)}};
 if(!out.word)throw Error("Choose a Scripture passage before sharing.");
 return out;
}
function encoded(data){
 const text=JSON.stringify(normalize(data));
 if(text.length>3200)throw Error("Shorten the questions before sharing this public link.");
 const bytes=new TextEncoder().encode(text);
 let binary="";for(const b of bytes)binary+=String.fromCharCode(b);
 return btoa(binary).split("+").join("-").split("/").join("_").replace(/=+$/,"");
}
function decoded(hash){
 const match=/^#fw=([A-Za-z0-9_-]{16,6500})$/.exec(hash||"");
 if(!match)return null;
 const binary=atob(match[1].split("-").join("+").split("_").join("/"));
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 if(bytes.length>7000)throw Error("This shared worship link is too long.");
 return normalize(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
}
// Share snapshots contain references and hymn metadata only. Bible text comes
// from the already published, public-domain Berean Standard Bible asset pack.
function safeHymnUrl(value,title){
 const candidate=short(value,400);
 if(candidate){
   try{
     const url=new URL(candidate);
     if(url.protocol==="https:"&&url.hostname&&!url.username&&!url.password)return url.href;
   }catch{}
 }
 return "https://hymnary.org/search?qu="+encodeURIComponent(title);
}
function pieces(p){
 let html="",step=0;
 const label=name=>String(++step).padStart(2,"0")+" · "+name;
 if(p.hymn.title){
   const hymnLink=safeHymnUrl(p.hymn.sourceUrl,p.hymn.title);
   // Built-in public-domain words load from the app's public static catalog.
   // Older snapshots without a hymn ID resolve the verified title instead.
   // Custom hymns without bundled words keep the existing external link.
   const lyrics=window.StewardHymnLibrary?.render?.(p.hymn)||"";
   html+='<section><span class="public-family-step">'+label("HYMN")+'</span><h2>'+
     esc(p.hymn.title)+'</h2><p>'+
     esc([p.hymn.author,p.hymn.tune].filter(Boolean).join(" · "))+'</p>'+
     lyrics+
     '<a class="btn secondary public-family-hymn-link" target="_blank" rel="noopener noreferrer" href="'+
     esc(hymnLink)+'">'+(lyrics?"Hymn resources / tune ↗":p.hymn.sourceUrl?"Open hymn / lyrics ↗":"Find hymn lyrics ↗")+'</a></section>';
 }
 html+='<section><span class="public-family-step">'+label("THE WORD")+'</span><h2>'+
   esc(p.word)+'</h2><div class="public-family-scripture-slot" data-reference="'+
   esc(p.word)+'"><p class="public-family-subtle">Loading Scripture quotation…</p></div></section>';
 if(p.questions.length)html+='<section><span class="public-family-step">'+label("QUESTIONS")+
   '</span><ol>'+p.questions.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol></section>';
 if(p.catechism.question)html+='<section><span class="public-family-step">'+label("CATECHISM")+
   '</span><h2>'+(p.catechism.number?'Question '+p.catechism.number:'Catechism')+
   '</h2><p><strong>'+esc(p.catechism.question)+'</strong></p><p>'+
   esc(p.catechism.answer)+'</p></section>';
 html+='<section><span class="public-family-step">'+label("PRAYER")+
   '</span><h2>Pray together.</h2></section>';
 return html;
}
let bsbManifestPromise=null;
const bsbPacks=new Map();
async function jsonAsset(path){
 const response=await fetch("./"+path);
 if(!response.ok)throw Error("Scripture text is temporarily unavailable.");
 return response.json();
}
async function loadScripture(reference){
 const match=/^(.+?)\s+(\d{1,3})(?:\s*:\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?\s*$/.exec(short(reference,130));
 if(!match)throw Error("The shared Scripture reference could not be recognized.");
 if(!bsbManifestPromise){
   bsbManifestPromise=jsonAsset("assets/bibles/manifest.json").catch(e=>{
     bsbManifestPromise=null;throw e;
   });
 }
 const manifest=await bsbManifestPromise;
 if(manifest?.code!=="BSB"||!Array.isArray(manifest.books)||manifest.books.length!==66)
   throw Error("The public Bible index is not available.");
 const requested=match[1].trim().toLowerCase();
 const book=manifest.books.find(x=>x.name?.toLowerCase()===requested||
   x.abbrev?.toLowerCase()===requested||
   requested==="psalm"&&x.name==="Psalms");
 if(!book||!/^assets\/bibles\/bsb-\d{2}\.json$/.test(book.file))
   throw Error("This book is not yet available for quoted reading.");
 const chapter=Number(match[2]);
 if(!Number.isInteger(chapter)||chapter<1||chapter>book.chapters)
   throw Error("This chapter is outside the selected Bible book.");
 if(!bsbPacks.has(book.file)){
   bsbPacks.set(book.file,jsonAsset(book.file).catch(e=>{
     bsbPacks.delete(book.file);throw e;
   }));
 }
 const volume=await bsbPacks.get(book.file);
 if(volume?.id!=="BSB"||!Array.isArray(volume.books))
   throw Error("The public Bible volume could not be verified.");
 const chapters=volume.books.find(x=>x.name===book.name)?.chapters;
 const verses=chapters?.[chapter-1];
 if(!Array.isArray(verses)||!verses.length)
   throw Error("The selected Scripture chapter is unavailable.");
 const from=match[3]?Number(match[3]):1;
 const to=match[4]?Number(match[4]):match[3]?Number(match[3]):verses.length;
 if(from<1||to<from||to>verses.length)
   throw Error("The requested verse numbers are not available.");
 const selected=verses.slice(from-1,to).map((value,i)=>({number:from+i,text:String(value||"").trim()}));
 if(selected.some(x=>!x.text))
   throw Error("Some verses in this passage could not be loaded.");
 return {reference:book.name+" "+chapter+(match[3]?":"+from+(to!==from?"–"+to:""):""),
   translation:"Berean Standard Bible (BSB)",verses:selected};
}
function scriptureHtml(result){
 return '<figure class="public-family-scripture">'+
   '<blockquote class="public-family-quotation" aria-label="Scripture quotation">'+
   result.verses.map(v=>'<p class="public-family-verse"><sup aria-label="Verse '+v.number+'">'+
     v.number+'</sup> '+esc(v.text)+'</p>').join("")+'</blockquote>'+
   '<figcaption>'+esc(result.translation)+' · Public-domain text · '+esc(result.reference)+'</figcaption>'+
   '</figure>';
}
async function hydrateScripture(container,reference){
 const target=container?.querySelector?.(".public-family-scripture-slot");
 if(!target||target.dataset?.reference!==reference)return;
 try{
   const data=await loadScripture(reference);
   if(!target.isConnected&&target.isConnected!==undefined)return;
   target.innerHTML=scriptureHtml(data);
 }catch(error){
   if(!target.isConnected&&target.isConnected!==undefined)return;
   target.innerHTML='<p class="public-family-subtle">Could not load the Scripture text. '+
     'You can still read '+esc(reference)+' in your Bible.</p>';
 }
}
function showPublic(){
 let data;
 try{data=decoded(window.location.hash);}
 catch(e){data={error:e.message};}
 if(!data){document.body.classList.remove("public-family-open");view.hidden=true;return;}
 document.body.classList.add("public-family-open");view.hidden=false;
 if(data.error){
   view.innerHTML='<article class="public-family-sheet"><h1>Could not open this outline</h1><p>'+
     esc(data.error)+'</p><a class="btn primary" href="./">Open Steward</a></article>';
   return;
 }
 view.innerHTML='<article class="public-family-sheet"><header>'+
   '<strong class="public-family-brand">✦ steward</strong><span class="public-family-step">SHARED FAMILY WORSHIP</span>'+
   '<h1>Family Worship</h1><p>Follow along freely. No sign-in needed.</p></header>'+
   '<div class="public-family-content">'+pieces(data)+'</div>'+
   '<footer><h2>Worship together at home.</h2><p>Steward helps you read, prepare, pray and worship together.</p>'+
   '<a class="btn primary" href="./">Get Steward · Free web app →</a>'+
   '<p class="public-family-subtle">Open Steward, then choose Add to Home Screen to install it on your phone.</p>'+
   '</footer></article>';
 document.title="Family Worship · Steward";
 hydrateScripture(view,data.word);
}
let pending="";
function preview(data){
 const payload=normalize(data);
 pending=window.location.origin+window.location.pathname+"#fw="+encoded(payload);
 dialog.innerHTML='<div class="public-share-head"><h2>Share family worship</h2>'+
   '<button type="button" data-public-action="close" aria-label="Close preview">✕</button></div>'+
   '<p class="public-family-subtle">Anyone with this link may view and forward this snapshot. It cannot be recalled. '+
   'Only the information shown below will appear; private notes, exhortation and prayer requests stay private.</p>'+
   '<div class="public-share-preview">'+pieces(payload)+'</div>'+
   '<div class="public-share-actions"><button type="button" class="btn primary" data-public-action="copy">Copy public link</button>'+
   '<button type="button" class="btn secondary" data-public-action="close">Cancel</button></div>'+
   '<input id="public-share-url" type="url" readonly aria-label="Copy the public link" hidden>';
 const input=dialog.querySelector("#public-share-url");if(input)input.value=pending;
 hydrateScripture(dialog,payload.word);
 if(!dialog.open){if(dialog.showModal)dialog.showModal();else dialog.setAttribute("open","");}
}
dialog.addEventListener("click",async e=>{
 const button=e.target.closest("[data-public-action]");if(!button)return;
 if(button.dataset.publicAction==="close"){dialog.close?.();return;}
 if(button.dataset.publicAction!=="copy"||!pending)return;
 let copied=false;
 try{await navigator.clipboard.writeText(pending);copied=true;}catch{}
 const input=dialog.querySelector("#public-share-url");
 if(input){input.hidden=false;if(!copied)input.select?.();}
 button.textContent=copied?"Copied!":"Select and copy the link below";
});
window.addEventListener("hashchange",showPublic);
window.StewardPublicWorship=Object.freeze({preview,normalize,encoded,decoded,pieces,loadScripture,scriptureHtml});
showPublic();
})();
