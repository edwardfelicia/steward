// Public-domain lyrics stay bundled and render without authentication or network.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const win={addEventListener(){},location:{hash:"",origin:"https://edwardfelicia.github.io",pathname:"/steward/"}};
const dialog={innerHTML:"",open:false,addEventListener(){},querySelector(){return null}};
const view={innerHTML:"",hidden:true};
const doc={body:{classList:{add(){},remove(){}}},
 getElementById:id=>id==="public-family-view"?view:id==="public-family-share-dialog"?dialog:null,
 title:"Steward"};
const ctx=vm.createContext({window:win,document:doc,URL,TextEncoder,TextDecoder,Uint8Array,
 btoa,atob,encodeURIComponent,fetch:async()=>{throw Error("The lyrics must be offline-ready");}});
vm.runInContext(fs.readFileSync("hymn-library.js","utf8"),ctx,{filename:"hymn-library.js"});
const lib=win.StewardHymnLibrary;
const all=lib.all();
assert.equal(all.length,8,"All eight starter hymns must ship with words");
assert.equal(new Set(all.map(h=>h.id)).size,8);
assert.ok(all.every(h=>h.stanzas.length>=3));
assert.ok(all.every(h=>h.stanzas.every(s=>s.length>=4)));
assert.ok(all.every(h=>h.textCredit.includes("Public domain")||
 h.textCredit.includes("public-domain")||h.textCredit.includes("Public-domain")));
assert.ok(all.every(h=>h.sourceUrl.startsWith("https://hymnary.org/text/")));
for(const hymn of all){
  assert.equal(lib.get(hymn.id)?.title,hymn.title);
  assert.equal(lib.byTitle(hymn.title)?.id,hymn.id);
  const html=lib.render({id:hymn.id,title:hymn.title});
  assert.match(html,/class="hymn-words"/);
  assert.equal((html.match(/class="hymn-stanza"/g)||[]).length,hymn.stanzas.length);
  assert.match(html,/hymn-text-credit/);
}
assert.match(lib.render({id:"hymn-holy-holy-holy"}),/God in three Persons/);
assert.match(lib.render({id:"hymn-amazing-grace"}),/saved a wretch like me/i);
assert.match(lib.render({id:"hymn-when-i-survey"}),/Demands my soul, my life, my all/);
assert.equal(lib.resolve({id:"hymn-custom-abc",title:all[0].title}),null,
 "Custom hymns must not silently inherit an unrelated built-in lyric version");
assert.match(lib.render({title:"Be Thou My Vision"}),/Thou my best Thought/);
assert.ok(!fs.readFileSync("hymn-library.js","utf8").includes("audio/mpeg"),
 "Do not ship recordings or music arrangements by accident");
vm.runInContext(fs.readFileSync("public-family.js","utf8"),ctx,{filename:"public-family.js"});
const api=win.StewardPublicWorship;
const base={hymn:{id:"hymn-holy-holy-holy",title:all[0].title,
 author:all[0].author,tune:all[0].tune,sourceUrl:all[0].sourceUrl},
 word:"Genesis 1",questions:[],catechism:{number:1,question:"Who is the First and Chiefest Being?",
 answer:"God is the First and Chiefest Being"}};
const publicHtml=api.pieces(api.normalize(base));
assert.match(publicHtml,/God in three Persons/,"Public guest must see full lyrics");
assert.match(publicHtml,/Hymn resources \/ tune/);
assert.match(publicHtml,/02 · THE WORD/);
assert.match(publicHtml,/03 · CATECHISM/);
assert.doesNotMatch(publicHtml,/SECRET|leader-private/);
const token=api.encoded(base);
assert.ok(token.length<1300,"The public URL should reference the library, not embed its lyrics");
assert.ok(!JSON.stringify(api.decoded("#fw="+token)).includes("stanzas"),
  "Public URLs must not contain lyric text or a full catalog");
const old=api.normalize({...base,hymn:{title:all[0].title,author:all[0].author,tune:all[0].tune}});
assert.match(api.pieces(old),/God in three Persons/,
 "Old public share links with only the title must gain lyrics automatically");
const unknown=api.normalize({...base,hymn:{title:"A custom hymn",sourceUrl:"https://example.org/hymn"}});
assert.doesNotMatch(api.pieces(unknown),/hymn-words/);
assert.match(api.pieces(unknown),/Open hymn \/ lyrics/);
const html=fs.readFileSync("index.html","utf8"),sw=fs.readFileSync("sw.js","utf8");
assert.ok(html.includes('src="./hymn-library.js"'));
assert.ok(html.indexOf('src="./hymn-library.js"')<html.indexOf('src="./discipleship-hymns.js"'));
assert.ok(html.indexOf('src="./hymn-library.js"')<html.indexOf('src="./public-family.js"'));
assert.ok(sw.includes('"./hymn-library.js"')&&sw.includes('"./hymn-library.css"'));
console.log("PASS: eight public-domain hymns, complete offline stanzas, historical credits, public previews and short backward-compatible links.");
