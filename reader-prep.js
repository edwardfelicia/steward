/* Bounded local whole-book inference; no change to voice or text. */
(function(root){
'use strict';
const KEY='steward.preparation.mode.v1';
function mode(){try{const v=localStorage.getItem(KEY);return ['auto','single','dual'].includes(v)?v:'auto';}catch{return 'auto';}}
function setMode(v){if(!['auto','single','dual'].includes(v))throw Error('Invalid preparation mode.');localStorage.setItem(KEY,v);}
function lanes(backend,choice=mode(),nav=globalThis.navigator,desktop=globalThis.matchMedia?.('(pointer: fine) and (hover: hover)').matches){
 if(backend==='gpu'||choice==='single')return 1;
 const cores=Number(nav?.hardwareConcurrency)||1,mem=Number(nav?.deviceMemory)||0;
 if(choice==='dual')return cores>=4&&(mem===0||mem>=4)?2:1;
 return desktop&&cores>=8&&mem>=8?2:1;
}
function createPool(make,count){
 if(count!==1&&count!==2)throw Error('Invalid worker count.');
 const renderers=[],pending=new Map();let closed=false,interrupt;
 const cancelled=new Promise(resolve=>{interrupt=resolve;});
 function prime(i,chunk,voice,backend){
  if(closed||pending.has(i))return;
  const slot=i%count;
  const p=Promise.resolve().then(()=>{if(closed)throw Error('Preparation interrupted.');const r=renderers[slot]||(renderers[slot]=make());return r.render(chunk.text,voice,backend);}).then(value=>({ok:true,value}),error=>({ok:false,error}));
  pending.set(i,p);
 }
 async function take(i){const p=pending.get(i);if(!p)throw Error('Missing preparation segment.');const result=await Promise.race([p,cancelled]);pending.delete(i);if(closed)throw Error('Preparation interrupted.');if(!result.ok)throw result.error;return result.value;}
 function dispose(){if(closed)return;closed=true;interrupt({ok:false,error:Error('Preparation interrupted.')});for(const r of renderers)try{r?.dispose();}catch{}pending.clear();}
 return {prime,take,dispose,count};
}
const api=Object.freeze({mode,setMode,lanes,createPool});root.StewardPreparation=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
