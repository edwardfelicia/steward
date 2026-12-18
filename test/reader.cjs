'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
async function main(){
 const ids=['bible-dialog','bible-preferences-panel','bible-text','bible-reader-status',
 'bible-reader-book','bible-reader-chapter','bible-reader-translation',
 'bible-reader-reference','bible-online-link','bible-import-input','bible-return-button','bible-reader-context'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{
  id,open:false,value:'',textContent:'',innerHTML:'',hidden:false,href:'',
  listeners:{},addEventListener(type,handler){this.listeners[type]=handler},
  showModal(){this.open=true},close(){this.open=false},scrollIntoView(){},click(){}
 }]));
 nodes["bible-dialog"].dataset={};
 const themeButton={textContent:"",setAttribute(){}};
 nodes["bible-dialog"].querySelector=()=>themeButton;
 const state={worship:{options:{translation:'BSB'}}};
 const events={};let activeTab='worship';
 const win={
  location:{href:'https://example.test/steward/index.html'},
  indexedDB:null,caches:null,confirm:()=>true,
  addEventListener(type,handler){events[type]=handler},
  StewardBridge:{
   snapshot:()=>JSON.parse(JSON.stringify(state)),
   activeTab:()=>activeTab,showBiblePage(){activeTab='bible';},returnFromBible(tab){activeTab=tab;},
   updateWorship(fn){fn(state.worship);events['steward:worship-updated']?.();return true},
   notice(){}
  }
 };
 const document={getElementById:id=>nodes[id]||null,documentElement:{dataset:{theme:'light'}}};
 const fetch=async request=>{
  const path=new URL(request).pathname.replace('/steward/','');
  const name=path.startsWith('./')?path.slice(2):path;
  if(!name.startsWith('assets/bibles/'))return{ok:false,status:404};
  if(!fs.existsSync(name))return{ok:false,status:404};
  return{ok:true,status:200,async json(){return JSON.parse(fs.readFileSync(name,'utf8'))}};
 };
 const storage=new Map();
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const context=vm.createContext({window:win,document,fetch,URL,console,Date,Promise,localStorage});
 vm.runInContext(fs.readFileSync('bible-reader.js','utf8'),context,{filename:'bible-reader.js'});
 assert.ok(win.StewardBible,'Bible interface initialized');
 win.StewardBible.open('Mark 1:1-8');
 const flush=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve))};
 await flush();
 assert.equal(activeTab,'bible','Reader should open its own destination');
 const beforeTheme=nodes['bible-text'].innerHTML;
 const themeClick=nodes['bible-dialog'].listeners.click;
 await themeClick({type:'click',target:{closest(){
   return {dataset:{bibleAction:'theme'}};
 }}});
 assert.equal(activeTab,'bible','Theme change must not leave Bible');
 assert.equal(nodes['bible-dialog'].dataset.readerTheme,'dark');
 assert.equal(nodes['bible-text'].innerHTML,beforeTheme,'Theme does not reset the passage');
 assert.match(nodes['bible-text'].innerHTML,/beginning of the gospel/i,'BSB Scripture must render');
 assert.match(nodes['bible-text'].innerHTML,/highlighted/,'Passage selection highlighted');
 assert.match(nodes['bible-reader-book'].innerHTML,/Genesis/,'Book navigator should show all books');
 assert.match(nodes['bible-reader-status'].textContent,/offline/i);
 win.StewardBridge.updateWorship(w=>{w.options.translation='NASB'});
 await flush();
 assert.match(nodes['bible-text'].innerHTML,/NOT STORED OFFLINE/i);
 assert.match(nodes['bible-text'].innerHTML,/Import my copy/i);
 assert.match(nodes['bible-online-link'].href,/NASB1995/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='ESV'});
 await flush();
 assert.match(nodes['bible-online-link'].href,/esv[.]org/);
 assert.match(nodes['bible-preferences-panel'].innerHTML,/crossway[.]org\/books\/esv-classic-reference-bible-ebook/);
 assert.match(nodes['bible-preferences-panel'].innerHTML,/crossway[.]org\/customer\/library\/detail\/esv-classic-reference-bible-ebook/);
 assert.match(nodes['bible-preferences-panel'].innerHTML,/Sign in or register/);
 assert.match(nodes['bible-preferences-panel'].innerHTML,/scheduled Private\/Family Scripture/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='LSB'});
 await flush();
 assert.match(nodes['bible-online-link'].href,/lsbible[.]org/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='NASB2020'});
 await flush();
 assert.match(nodes['bible-online-link'].href,/version=NASB/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='CSB'});
 await flush();
 assert.match(nodes['bible-online-link'].href,/version=CSB/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='NKJV'});
 await flush();
 assert.match(nodes['bible-online-link'].href,/version=NKJV/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='WEB'});
 await flush();
 assert.match(nodes['bible-text'].innerHTML,/World English Bible Updated|NOT STORED OFFLINE/);
 win.StewardBridge.updateWorship(w=>{w.options.translation='BSB'});
 await flush();
 assert.match(nodes['bible-text'].innerHTML,/beginning of the gospel/i);
 // Simulate a user-owned, already indexed Crossway EPUB stored only on this device.
 let personalESV={id:'personal-bible-ESV',kind:'epub',size:1000,blob:{}};
 win.StewardBookFiles={
   async get(id){return id==='personal-bible-ESV'?personalESV:null;},
   async changeBibleFile(id,expected,change,guard){assert.equal(id,personalESV.id);assert.ok(guard());personalESV=change(personalESV);return personalESV;}
 };
 win.StewardLocalReader={
   async inspectBibleEpub(){
     return {format:'crossway-esv-verses-v1',books:66};
   },
   async readBibleChapter(_file,bookNumber,chapter){
     assert.equal(bookNumber,41);
     assert.equal(chapter,1);
     return ['Local verse one','Local verse two','Local verse three'];
   }
 };
 win.StewardBridge.updateWorship(w=>{w.options.translation='ESV'});
 win.StewardBible.open('Mark 1:2-3');
 await flush();
 assert.match(nodes['bible-text'].innerHTML,/Local verse two/);
 assert.match(nodes['bible-text'].innerHTML,/Local verse three/);
 assert.doesNotMatch(nodes['bible-text'].innerHTML,/Local verse one/);
 assert.match(nodes['bible-reader-status'].textContent,/automatically/);
 assert.equal(personalESV.navigation?.format,'crossway-esv-verses-v1',
   'Previously imported ESV EPUB should be automatically indexed once');
 assert.ok(personalESV.navigationCheckedAt);
 win.StewardBridge.updateWorship(w=>{w.options.translation='BSB'});
 await flush();
 const evt=nodes['bible-dialog'].listeners.change;
 nodes['bible-reader-book'].value='Genesis';
 evt({type:'change',target:nodes['bible-reader-book']});
 await flush();
 assert.match(nodes['bible-text'].innerHTML,/In the beginning/i);
 win.StewardBible.openQuick();
 await flush();
 nodes['bible-reader-book'].value='Romans';
 await evt({type:'change',target:nodes['bible-reader-book']});
 nodes['bible-reader-chapter'].value='8';
 await evt({type:'change',target:nodes['bible-reader-chapter']});
 await flush();
 assert.equal(storage.get('steward.bible.independentPosition.v1'),'Romans 8');
 assert.equal(nodes['bible-return-button'].hidden,true,'No close/back button in independent Bible');
 win.StewardBible.leavePage();activeTab='worship';
 win.StewardBible.open('Mark 3');
 await flush();
 assert.equal(nodes['bible-reader-reference'].textContent,'Mark 3','Leaving and reopening must show the new passage');
 assert.equal(nodes['bible-return-button'].hidden,false);
 await themeClick({type:'click',target:{closest(){return {dataset:{bibleAction:'close'}};}}});
 assert.equal(activeTab,'worship','Contextual return goes to the source page');
 win.StewardBible.open('Mark 1:1-8');
 await flush();
 win.StewardBible.openQuick();
 await flush();
 assert.equal(nodes['bible-reader-book'].value,'Romans');
 assert.equal(String(nodes['bible-reader-chapter'].value),'8');
 vm.runInContext(fs.readFileSync('bible-reader.js','utf8'),context);
 win.StewardBible.openQuick();
 await flush();
 assert.equal(nodes['bible-reader-book'].value,'Romans');
 assert.equal(String(nodes['bible-reader-chapter'].value),'8');
 console.log('Bible reader integration tests passed: BSB reading, passage, books, and translation switching.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
