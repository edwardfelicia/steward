/* Scripture-first, optional study. Only chosen references and navigation are remembered locally. */
(function(root){
"use strict";
const STEPS=Object.freeze(["Read Scripture","Observe and reflect","Compare sources","Return and apply"]);
const ARTICLES=Object.freeze([
 {id:"study-bibles",title:"Study Bibles for Our Hearts, Homes, and Churches",author:"Joel Beeke",publisher:"Ligonier Ministries (broader Reformed)",url:"https://learn.ligonier.org/articles/study-bibles-our-hearts-homes-and-churches",why:"Learn to read Scripture before consulting notes, compare passages and discuss what you learned.",checked:"2026-12-20"},
 {id:"interpret-bible",title:"What Is the Best Way to Interpret the Bible?",author:"Ligonier Ministries",publisher:"Ligonier Ministries (broader Reformed)",url:"https://learn.ligonier.org/articles/what-is-the-best-way-to-interpret-the-bible",why:"A short introduction to authorial intent, literary context and Scripture interpreting Scripture.",checked:"2026-12-20"}
].map(Object.freeze));
const HEARING=Object.freeze({id:"hearing-word",title:"Hearing and responding to the Word",refs:["Mark 4:1-20","Matthew 13:1-23","Luke 8:4-15","James 1:22-25"],catechism:[94,95],confession:["14.1","1.9"],reflect:"How does Jesus explain the different responses to the Word? What does faithful hearing look like?"});
function prompt(reference,mode="private"){
 return [
 "GUIDED SCRIPTURE STUDY — READ THE SOURCES FIRST",
 "Passage: "+reference+" (I will read Scripture in my own selected translation).",
 "Be a study guide, not an answer key. Help me form a sustainable habit of reading, understanding, remembering and applying Scripture.",
 "Start with a brief prayerful reading plan: the passage in context, then one or two observation questions I can answer myself. Ask me to read before giving a detailed explanation.",
 "Give two to four relevant Bible references, explain briefly why each is worth reading in context, and ask me to compare them.",
 "When genuinely relevant, give exact 1689 London Baptist Confession chapter and paragraph and exact question numbers from the historical 1695 Baptist Catechism (114-question edition), with proof references. Do not guess or mix editions. Invite me to read the original sources in Steward and compare with Scripture.",
 "Offer at most one or two passage-specific theological articles or primary commentary pages only if you can actually open and read them. Give the exact title, named author or publisher, working direct URL, and a brief reason to read. Prefer confessional Reformed Baptist sources; identify broader traditions and disagreements. Do not present a homepage, search result, invented title, fabricated quotation or uninspected source as verified. If you cannot browse or access a source, say so and omit unverified links and citations.",
 "Scripture is the final authority; confession and catechism are subordinate summaries. Distinguish explicit biblical teaching, reasonable inference, disputed interpretation and your own synthesis. Define unfamiliar terms in plain language, without forcing a doctrine into an unrelated passage.",
 "Do not reproduce, retrieve, paraphrase or process copyrighted Bible text. Do not ask for my private notes. Keep the first response short, as a reading list and questions, rather than a finished sermon or exhaustive answer.",
 "After I have read, invite me to explain the main point in my own words and name a question or application. Ask a question that helps me recall it at my next study. If I request further help, explain the passage with the checked sources; acknowledge uncertainty and encourage discussion with my local church or pastor.",
 mode==="family"?"After my own study, help me prepare a simple 7–10-minute family worship outline: one main point, school-age questions, a toddler participation idea, practical application and optional prayer.":"If I choose, help me prepare a simple family discussion after I have studied the sources.",
 "No streaks or mandatory quotas. A short session is enough; suggest where I can resume next time. Never mark any reading or worship complete."
 ].join("\n");
}
function canonRef(value,canon){
 if(typeof value!=="string"||value.length>90)return "";
 const m=value.trim().replace(/[–—]/g,"-").match(/^(.+?) ([1-9]\d{0,2})(?::([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?)?$/);
 if(!m)return "";
 const book=canon.find(x=>x.name===m[1]);
 if(!book||Number(m[2])>book.chapters||m[3]&&(Number(m[3])>176||Number(m[4]||m[3])>176||Number(m[4]||m[3])<Number(m[3])))return "";
 return book.name+" "+Number(m[2])+(m[3]?":"+Number(m[3])+(m[4]?"-"+Number(m[4]):""):"");
}
function cleanRows(raw,canon,topics){
 if(!Array.isArray(raw))return [];
 const seen=new Set(),out=[];
 for(const row of raw){
  const ref=canonRef(row?.ref,canon);if(!ref)continue;
  const mode=["private","family","personal"].includes(row.mode)?row.mode:"personal",id=mode+"|"+ref;
  if(seen.has(id))continue;seen.add(id);
  out.push({ref,mode,topic:topics.some(t=>t.id===row.topic)?row.topic:"",step:Number.isInteger(row.step)&&row.step>=0&&row.step<STEPS.length?row.step:0,articles:ARTICLES.map(a=>a.id).filter(id=>Array.isArray(row.articles)&&row.articles.includes(id))});
  if(out.length>=12)break;
 }
 return out;
}
const api={prompt,canonRef,cleanRows,ARTICLES,STEPS,HEARING};
if(typeof module==="object"&&module.exports){module.exports=api;return;}
const doc=root.document,host=doc?.getElementById("personal-study-root"),canon=root.STEWARD_CANON||[],topics=[HEARING,...(root.STEWARD_FAITH_GUIDES?.lessons||[])];
if(!host||!canon.length)return;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const prefix="steward.studyRhythm.v1.";
let catalogs=null,loading=false,failed=false,ephemeral=[],ephemeralScope="",choosing=false;
const scope=()=>{try{return localStorage.getItem("steward.cloud.owner")||"local";}catch{return "local";}};
function rows(){
 const owner=scope();
 try{return cleanRows(JSON.parse(localStorage.getItem(prefix+owner)||"[]"),canon,topics);}
 catch{return owner===ephemeralScope?cleanRows(ephemeral,canon,topics):[];}
}
function store(list){
 const cleaned=cleanRows(list,canon,topics),owner=scope();ephemeralScope=owner;ephemeral=cleaned;
 try{localStorage.setItem(prefix+owner,JSON.stringify(cleaned));}catch{}
}
const last=()=>rows()[0]||null;
const refresh=()=>{if(root.StewardPersonalStudy?.isRhythmOpen?.())root.StewardPersonalStudy.render(false);};
function replace(row){store([row,...rows().filter(x=>x.ref!==row.ref||x.mode!==row.mode)]);choosing=false;}
function start(ref="",mode="personal"){
 const r=canonRef(ref,canon);
 if(!r){choosing=!last();return;}
 const existing=rows().find(x=>x.ref===r&&x.mode===mode);
 const topic=topics.find(t=>t.refs.some(x=>canonRef(x,canon)===r));
 replace(existing||{ref:r,mode,topic:topic?.id||"",step:0,articles:[]});
}
function forget(owner=scope()){
 try{localStorage.removeItem(prefix+owner);}catch{}
 if(ephemeralScope===owner){ephemeral=[];ephemeralScope="";}choosing=false;
}
function load(){
 if(catalogs||loading)return;
 loading=true;failed=false;
 Promise.all(["./assets/baptist-catechism-1695.json","./assets/lbcf-1689.json"].map(async url=>{const r=await fetch(url);if(!r.ok)throw Error();return r.json();}))
 .then(([catechism,confession])=>{if(catechism.items?.length!==114||confession.items?.length!==32)throw Error();catalogs={catechism,confession};})
 .catch(()=>{failed=true;}).finally(()=>{loading=false;refresh();});
}
const b=(label,action,value="",primary=false)=>'<button type="button" class="btn '+(primary?"primary":"secondary")+'" data-rhythm="'+esc(action)+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
const article=a=>'<section class="ds-request"><h3><a href="'+esc(a.url)+'" target="_blank" rel="noopener noreferrer">'+esc(a.title)+' ↗</a></h3><p class="ds-hint">'+esc(a.author+" · "+a.publisher+" · Source checked "+a.checked)+'</p><p>'+esc(a.why)+'</p></section>';
function topicSelect(id=""){return '<label>Choose a study topic<select data-rhythm-topic><option value="">Select a topic</option>'+topics.map(t=>'<option value="'+esc(t.id)+'" '+(id===t.id?"selected":"")+'>'+esc(t.title)+'</option>').join("")+'</select></label>';}
function history(){const list=rows();return list.length?'<details class="term-help"><summary>Revisit a previous study</summary><div class="study-actions">'+list.map((r,i)=>b(r.ref+" — "+STEPS[r.step],"revisit",i)).join("")+'</div><p class="ds-hint">References and the last opened step are saved on this device only.</p>'+b("Clear study bookmarks on this device","clear")+'</details>':"";}
function originalSources(t){
 if(!t)return "<p>Choose a related topic to compare its historical texts. Not every doctrine belongs in every passage.</p>";
 let h='<p>These references belong to the selected topic, not necessarily to every passage. Test them against Scripture.</p><div class="study-actions">'+t.refs.map(x=>b(x+" →","read",x)).join("")+'</div><p>1695 Baptist Catechism: '+esc(t.catechism.map(n=>"Q"+n).join(", "))+'<br>1689 Confession: '+esc(t.confession.join(", "))+'</p>';
 if(!catalogs){if(!loading&&!failed)load();return h+'<p role="status">'+(failed?"Original text unavailable. Try again online.":"Opening historical texts…")+'</p>'+(failed?b("Retry source texts","retry"):"");}
 h+='<div class="faith-source-text"><h3>1695 Baptist Catechism</h3>'+t.catechism.map(n=>catalogs.catechism.items.find(x=>x.number===n)).filter(Boolean).map(q=>'<details><summary>Q'+q.number+' · '+esc(q.question)+'</summary><p>'+esc(q.answer)+'</p><p class="ds-hint">Proofs: '+esc(q.proofs?.join(", ")||"")+'</p></details>').join("")+'<h3>1689 London Baptist Confession</h3>'+t.confession.map(ref=>{const [ch,n]=ref.split(".").map(Number),c=catalogs.confession.items.find(x=>x.chapter===ch),p=c?.sections.find(s=>s.section===n);return p?'<details><summary>'+esc(ref+" · "+c.title)+'</summary><p>'+esc(p.text)+'</p></details>':"";}).join("")+'</div>';
 return h;
}
function render(){
 const row=last();
 if(choosing||!row)return '<section class="panel study-card"><span class="section-overline">STUDY AT YOUR OWN PACE</span><h2>Start a Scripture study</h2><p>Choose a topic, read the original passages and return whenever you can. No AI or account required.</p>'+topicSelect()+(row?b("Return to "+row.ref,"continue"):"")+history()+'</section>';
 const t=topics.find(x=>x.id===row.topic),context=row.ref.split(":")[0];
 let content="";
 if(row.step===0)content='<p>Read the passage itself before opening explanations. Pray for understanding and read the surrounding chapter if needed.</p><div class="study-actions">'+b("Read "+row.ref+" →","read",row.ref,true)+(context!==row.ref?b("Read the whole chapter →","read",context):"")+'</div>';
 if(row.step===1)content='<p>What does the author say? Who is speaking, and what happens before and after this passage?</p><p>Try explaining its main point in your own words. '+esc(t?.reflect||"What surprised you, or what do you still need to understand?")+'</p><p class="ds-hint">Use your own notebook or the existing private worship notes. Nothing you write needs to be copied to AI.</p>';
 if(row.step===2)content=topicSelect(row.topic)+originalSources(t)+'<h3>Read further: study method</h3><p>These are checked general study resources, not passage-specific commentaries. The external pages may change.</p>'+ARTICLES.map(a=>article(a)+b(row.articles.includes(a.id)?"Remove saved resource":"Save resource for revisit","save-article",a.id)).join("");
 if(row.step===3)content='<p>Without looking at an explanation, recall the main point. What should you believe, pray about or practice? Is there a question to bring to your pastor?</p><p>For family worship, share one clear truth and one age-appropriate question after your own reading.</p><p>Return to the original sources any time. A brief study is worthwhile; there is no requirement to finish.</p>'+(row.articles.length?'<h3>Saved resources</h3>'+ARTICLES.filter(a=>row.articles.includes(a.id)).map(article).join(""):"");
 return '<section class="panel study-card" aria-label="Guided Scripture study"><span class="section-overline">CONTINUE AT YOUR OWN PACE</span><h2>'+esc(row.ref)+'</h2><p>Spend a few unhurried minutes or study longer if you wish. Your last step is remembered.</p><div class="study-actions" role="group" aria-label="Choose a study step">'+STEPS.map((s,i)=>'<button type="button" class="btn secondary" data-rhythm="step" data-value="'+i+'" aria-pressed="'+(row.step===i)+'">'+esc(s)+'</button>').join("")+'</div><h3>'+esc(STEPS[row.step])+'</h3>'+content+'<div class="study-actions">'+(row.step>0?b("Previous","step",row.step-1):"")+(row.step<STEPS.length-1?b("Continue when ready","step",row.step+1,true):b("Revisit Scripture","step",0,true))+b("Pause study","pause")+'</div><details class="term-help"><summary>Optional AI reading guide</summary><p>Ask AI for reading references and questions, not ready-made answers. An AI response is not verified merely because the prompt asks it to check. Only the passage reference is copied; no private notes.</p>'+b("Copy reference-first study prompt","copy")+'<textarea id="study-prompt-fallback" aria-label="Study prompt to copy" readonly hidden rows="6"></textarea><p id="study-copy-status" role="status"></p></details>'+b("Start a different study","new")+history()+'</section>';
}
host.addEventListener("click",async e=>{
 const button=e.target.closest?.("[data-rhythm]");if(!button||!root.StewardPersonalStudy?.isRhythmOpen?.())return;
 const action=button.dataset.rhythm,v=button.dataset.value,row=last();
 if(action==="new"){choosing=true;refresh();return;}
 if(action==="continue"){choosing=false;refresh();return;}
 if(action==="clear"){if(root.confirm("Clear study bookmarks on this device? Reading and worship notes will remain.")){forget();refresh();}return;}
 if(action==="revisit"){const r=rows()[Number(v)];if(r){replace(r);refresh();}return;}
 if(!row)return;
 if(action==="step"&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<STEPS.length){replace({...row,step:Number(v)});refresh();}
 if(action==="pause"){root.StewardPersonalStudy?.showMenu?.();return;}
 if(action==="retry"){load();refresh();return;}
 if(action==="read"){const t=topics.find(x=>x.id===row.topic),refs=[row.ref,row.ref.split(":")[0],...(t?.refs||[])];if(refs.includes(v)&&canonRef(v,canon))root.StewardBible?.open?.(v);return;}
 if(action==="save-article"&&ARTICLES.some(x=>x.id===v)){replace({...row,articles:row.articles.includes(v)?row.articles.filter(x=>x!==v):[...row.articles,v]});refresh();return;}
 if(action==="copy"){const value=prompt(row.ref,row.mode);try{await navigator.clipboard.writeText(value);const status=doc.getElementById("study-copy-status");if(status)status.textContent="Reading guide copied. Read the original sources first.";}catch{const field=doc.getElementById("study-prompt-fallback");if(field){field.hidden=false;field.value=value;field.focus();field.select();}}}
});
host.addEventListener("change",e=>{
 if(!e.target.matches?.("[data-rhythm-topic]")||!root.StewardPersonalStudy?.isRhythmOpen?.())return;
 const topic=topics.find(t=>t.id===e.target.value),row=last();
 if(!topic)return;
 if(choosing||!row){start(topic.refs[0],"personal");replace({...last(),topic:topic.id});}
 else replace({...row,topic:topic.id});
 refresh();
});
root.StewardStudyRhythm=Object.freeze({prompt,start,last,render,forget});
})(typeof window!=="undefined"?window:globalThis);
