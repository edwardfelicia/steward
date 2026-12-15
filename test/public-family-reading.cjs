// Public worship reading regression: readable Scripture, hymn links, section numbering.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const listeners={},classes=new Set(),calls=[];
const scriptureSlot={dataset:{reference:"Genesis 1"},isConnected:true,innerHTML:""};
const shareSlot={dataset:{reference:"Genesis 1"},isConnected:true,innerHTML:""};
const shareInput={value:"",hidden:true};
const view={hidden:true,innerHTML:"",querySelector(s){
 return s===".public-family-scripture-slot"?scriptureSlot:null;
}};
const dialog={innerHTML:"",open:false,showModal(){this.open=true},
 close(){this.open=false},addEventListener(){},
 querySelector(s){
  if(s===".public-family-scripture-slot")return shareSlot;
  if(s==="#public-share-url")return shareInput;
  return null;
}};
const win={location:{origin:"https://edwardfelicia.github.io",pathname:"/steward/",hash:""},
 addEventListener(name,fn){listeners[name]=fn;}};
const doc={getElementById(id){
 return id==="public-family-view"?view:id==="public-family-share-dialog"?dialog:null;
},body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},title:"Steward"};
const fetch=async path=>{
 const file=path.replace(/^\.\//,"");
 if(!/^assets\/bibles\/(manifest\.json|bsb-\d{2}\.json)$/.test(file))throw Error("Unapproved asset path: "+path);
 calls.push(file);
 return {ok:true,json:async()=>JSON.parse(fs.readFileSync(file,"utf8"))};
};
const context=vm.createContext({window:win,document:doc,fetch,URL,console,Promise,
 TextEncoder,TextDecoder,Uint8Array,btoa,atob,encodeURIComponent});
const source=fs.readFileSync("public-family.js","utf8");
new Function(source);
vm.runInContext(source,context,{filename:"public-family.js"});
const api=win.StewardPublicWorship;
assert.ok(api?.preview&&api?.loadScripture&&api?.pieces);
const sample={hymn:{title:"Holy, Holy, Holy! Lord God Almighty!",
 author:"Reginald Heber",tune:"NICAEA"},
 word:"Genesis 1",questions:[],
 catechism:{number:1,question:"Who is the First and Chiefest Being?",
 answer:"God is the First and Chiefest Being."},
 explanation:"SECRET LEADER COMMENTARY",prayerCue:"SECRET PERSONAL PRAYER"};
(async()=>{
 const normalized=api.normalize(sample);
 const html=api.pieces(normalized);
 assert.match(html,/01 · HYMN/);
 assert.match(html,/02 · THE WORD/);
 assert.match(html,/03 · CATECHISM/);
 assert.match(html,/04 · PRAYER/);
 assert.doesNotMatch(html,/05 · PRAYER|03 · QUESTIONS/,"No numbering gaps");
 assert.match(html,/Find hymn lyrics ↗/);
 assert.match(html,/href="https:\/\/hymnary\.org\/search\?qu=/);
 assert.match(html,/target="_blank" rel="noopener noreferrer"/);
 assert.doesNotMatch(html,/SECRET LEADER COMMENTARY|SECRET PERSONAL PRAYER/,
   "Private preparation is not serialized publicly");
 const withQuestions=api.pieces(api.normalize({...sample,questions:["What did God create?"]}));
 assert.match(withQuestions,/03 · QUESTIONS/);
 assert.match(withQuestions,/04 · CATECHISM/);
 assert.match(withQuestions,/05 · PRAYER/);
 const custom=api.pieces(api.normalize({...sample,
   hymn:{...sample.hymn,sourceUrl:"https://example.org/our-hymn"}}));
 assert.match(custom,/href="https:\/\/example\.org\/our-hymn"/);
 const bad=api.pieces(api.normalize({...sample,hymn:{
   ...sample.hymn,sourceUrl:"javascript:alert(1)"}}));
 assert.doesNotMatch(bad,/href="javascript:/i);
 const chapter=await api.loadScripture("Genesis 1");
 assert.equal(chapter.reference,"Genesis 1");
 assert.equal(chapter.verses.length,31,"Full Genesis 1 chapter is available to guests");
 assert.match(chapter.verses[0].text,/In the beginning/);
 assert.match(api.scriptureHtml(chapter),/blockquote/);
 assert.match(api.scriptureHtml(chapter),/Berean Standard Bible/);
 assert.match(api.scriptureHtml(chapter),/aria-label="Verse 31"/);
 const mark=await api.loadScripture("Mark 1:1–8");
 assert.equal(mark.reference,"Mark 1:1–8");
 assert.equal(mark.verses.length,8,"Share the passage, not the whole chapter");
 assert.equal(mark.verses[0].number,1);
 assert.equal(mark.verses[7].number,8);
 await assert.rejects(()=>api.loadScripture("Genesis 1:999"),/verse numbers/);
 const token=api.encoded(normalized);
 const oldLink=api.decoded("#fw="+token);
 assert.equal(oldLink.word,"Genesis 1");
 assert.equal(oldLink.hymn.sourceUrl,"");
 win.location.hash="#fw="+token;
 listeners.hashchange();
 await new Promise(resolve=>setTimeout(resolve,25));
 assert.ok(classes.has("public-family-open"));
 assert.equal(view.hidden,false,"No sign in needed");
 assert.match(view.innerHTML,/Get Steward/);
 assert.match(scriptureSlot.innerHTML,/public-family-quotation/,
   "The public guest page actually renders the quoted Bible text");
 assert.match(scriptureSlot.innerHTML,/In the beginning/);
 assert.ok(calls.includes("assets/bibles/manifest.json"));
 assert.ok(calls.includes("assets/bibles/bsb-01.json"));
 api.preview(sample);
 await new Promise(resolve=>setTimeout(resolve,25));
 assert.match(dialog.innerHTML,/Find hymn lyrics/);
 assert.match(shareSlot.innerHTML,/In the beginning/,
   "The host preview also shows the Bible text");
 const escaped=api.pieces(api.normalize({...sample,questions:["<script>alert(1)</script>"]}));
 assert.doesNotMatch(escaped,/<script>/);
 assert.match(escaped,/&lt;script&gt;/);
 console.log("PASS: public hymn link, quoted full/partial BSB Scripture, gap-free steps, privacy and guest preview.");
})().catch(e=>{console.error(e);process.exitCode=1;});
