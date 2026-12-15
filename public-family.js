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
 const out={v:1,hymn:{title:short(h.title,140),author:short(h.author,100),tune:short(h.tune,100)},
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
function pieces(p){
 let html="";
 if(p.hymn.title)html+='<section><span class="public-family-step">01 · HYMN</span><h2>'+esc(p.hymn.title)+
   '</h2><p>'+esc([p.hymn.author,p.hymn.tune].filter(Boolean).join(" · "))+'</p></section>';
 html+='<section><span class="public-family-step">02 · THE WORD</span><h2>'+esc(p.word)+
   '</h2><p>Read this passage together from your Bible.</p></section>';
 if(p.questions.length)html+='<section><span class="public-family-step">03 · QUESTIONS</span><ol>'+
   p.questions.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol></section>';
 if(p.catechism.question)html+='<section><span class="public-family-step">04 · CATECHISM</span><h2>'+
   (p.catechism.number?'Question '+p.catechism.number:'Catechism')+'</h2><p><strong>'+
   esc(p.catechism.question)+'</strong></p><p>'+esc(p.catechism.answer)+'</p></section>';
 html+='<section><span class="public-family-step">05 · PRAYER</span><h2>Pray together.</h2></section>';
 return html;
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
window.StewardPublicWorship=Object.freeze({preview,normalize,encoded,decoded});
showPublic();
})();
