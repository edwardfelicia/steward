// No browser dependency: bounded PDF reader / theme / resume behavior.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
class FakeElement{
 constructor(){this.innerHTML="";this.style={setProperty(k,v){this[k]=v;}};this.dataset={};
   this.listeners={};this.hidden=false;this.scrollTop=0;this.scrollHeight=900;this.clientHeight=450;
   this.attributes={};this.open=false;this.textContent="";}
 addEventListener(type,fn){this.listeners[type]=fn;}
 appendChild(){}
 setAttribute(key,value){this.attributes[key]=value;}
 querySelector(selector){return ids[selector]||null;}
 showModal(){this.open=true;}
 close(){this.open=false;this.listeners.close?.();}
}
const ids={};
for(const key of ["local-reader-title","local-reader-subtitle","local-reader-progress",
 "local-reader-meter","local-reader-percent","local-reader-body","local-reader-controls"]){
 ids["#"+key]=new FakeElement();ids[key]=ids["#"+key];
}
ids[".books-reader-meter"]=new FakeElement();
ids["#local-reader-meter"].parentElement=ids[".books-reader-meter"];
ids['[data-reader-action="theme"]']=new FakeElement();
const dialog=new FakeElement();
const document={
 createElement(tag){assert.equal(tag,"dialog");return dialog;},
 body:{appendChild(){}},documentElement:{dataset:{theme:"light"}},
 getElementById(name){return ids[name]||null;}
};
const storage=new Map();
const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
const revoked=[];
const url={createObjectURL(){return "blob:reader";},revokeObjectURL(v){revoked.push(v)}};
const win={matchMedia(){return {matches:false}}};
const ctx=vm.createContext({window:win,document,localStorage,Blob,URL:url,TextDecoder,
  DataView,Uint8Array,FormData,Response,console,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync("local-reader.js","utf8"),ctx);
assert.ok(win.StewardLocalReader);
const progress=[];
const opts={kind:"pdf",title:"Study book",fileName:"study.pdf",
 session:{id:"session-1",label:"Assigned pages",pageStart:10,pageEnd:12},
 progress:{page:11,percent:50},onProgress:entry=>progress.push(entry),
 onComplete:()=>true};
(async()=>{
 await win.StewardLocalReader.openFile(new Blob(["%PDF- mock"]),opts);
 assert.equal(dialog.open,true);
 assert.match(ids["local-reader-body"].innerHTML,/#page=11/);
 assert.match(ids["local-reader-body"].innerHTML,/pages 10–12/);
 assert.equal(progress.at(-1).page,11);
 const click=action=>dialog.listeners.click({target:{closest(){return {dataset:{readerAction:action}}}}});
 await click("pdf-next");
 assert.match(ids["local-reader-body"].innerHTML,/#page=12/);
 await click("pdf-next");
 assert.equal(progress.at(-1).page,12,"Reader must not advance beyond scheduled page");
 await click("pdf-prev");
 assert.equal(progress.at(-1).page,11);
 await click("theme");
 assert.equal(dialog.dataset.readerTheme,"dark");
 assert.equal(storage.get("steward.reader.theme"),"dark");
 await click("complete");
 assert.equal(dialog.open,false);
 assert.ok(revoked.includes("blob:reader"));
 console.log("PASS: scheduled PDF starts at bookmark, restricts app page controls, saves progress and dark mode.");
})().catch(e=>{console.error(e);process.exitCode=1});
