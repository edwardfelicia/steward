/* Opt-in local narration library. No network calls, cloud writes, or automatic saving.
   Saved audio is NOT encrypted by private sync; use a trusted browser profile. */
(function(){
'use strict';
const DB='steward.saved-audio.v1',REV='kokoro-468588286ebb2dd77c25b9771e5d165896538cce-chunks680-v1';
const MAX=64*1024*1024,MAX_HEADER=131072,MAX_RECORDS=2000,LIMIT_KEY='steward.saved-audio.limit.v1';
const VOICES=new Set('af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' '));
const supported=Boolean(window.indexedDB&&window.crypto?.subtle&&window.Blob);
let owner=null,epoch=0,cache=[],dbPromise=null,ownerTask=0;
const transactions=new Set(),listeners=new Set(),encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async b=>hex(await crypto.subtle.digest('SHA-256',typeof b==='string'?encoder.encode(b):b));
const clean=(v,n=180)=>String(v||'').replace(/[\x00-\x1f]/g,' ').slice(0,n);
function limit(){let n;try{n=Number(localStorage.getItem(LIMIT_KEY));}catch{}return ([128,256,512,1024,2048,4096].includes(n)?n:256)*1024*1024;}
function emit(){for(const fn of listeners){try{fn();}catch{}}window.dispatchEvent(new Event('steward:saved-audio'));window.dispatchEvent(new Event('steward:voices'));}
function token(){if(!supported)throw Error('Saved narration is unavailable in this browser. Temporary listening still works.');if(!owner)throw Error('Sign in to access saved narration for this account, or finish starting Steward.');return {owner,epoch};}
function valid(t){return t.owner===owner&&t.epoch===epoch;}
function check(t){if(!valid(t)||(t.guard&&!t.guard()))throw Error('Account or reader changed. No narration was saved.');}
function database(){
 if(dbPromise)return dbPromise;
 dbPromise=new Promise((resolve,reject)=>{
  const q=indexedDB.open(DB,1);
  q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore('meta',{keyPath:'id'}).createIndex('owner','owner');d.createObjectStore('audio',{keyPath:'id'});};
  q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();dbPromise=null;};resolve(q.result);};
  q.onerror=()=>{dbPromise=null;reject(Error('Saved narration storage could not open. Check browser storage permissions.'));};
  q.onblocked=()=>{dbPromise=null;reject(Error('Close other Steward tabs and try storage again.'));};
 });return dbPromise;
}
async function readMeta(t){const d=await database();check(t);return new Promise((resolve,reject)=>{
 const tx=d.transaction('meta','readonly'),q=tx.objectStore('meta').index('owner').getAll(t.owner);transactions.add(tx);
 tx.oncomplete=()=>{transactions.delete(tx);try{check(t);resolve(q.result||[]);}catch(e){reject(e);}};
 tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(Error('Saved narration could not be read.'));};
});}
async function refresh(){if(!owner||!supported){cache=[];emit();return;}const t=token();try{const rows=await readMeta(t);check(t);cache=rows;emit();}catch{if(valid(t)){cache=[];emit();}}}
async function setOwner(uid){
 const task=++ownerTask;owner=null;epoch++;cache=[];
 for(const tx of transactions)try{tx.abort();}catch{}
 transactions.clear();window.StewardReaderAudio?.reset();emit();
 if(!supported)return;
 // Never infer a signed-in account from a stale local plan marker.
 const next=await hash('steward-narration-owner:'+String(uid||'local-guest'));
 if(task!==ownerTask)return;owner=next;epoch++;await refresh();
}
function list(){return cache.map(({id,label,voice,bytes,createdAt,source,kind,context})=>({id,label,voice,bytes,createdAt,source,kind,context}));}
function voices(){return Array.from(new Set(cache.map(r=>r.voice))).map(id=>({name:'Kokoro '+id.slice(3).replace(/^./,c=>c.toUpperCase())+' (saved audio)',voiceURI:'kokoro:'+id,lang:id[0]==='a'?'en-US':'en-GB',localService:true,neural:true,savedOnly:true}));}
async function descriptor(doc,canonical=true){
 if(!doc||doc.preview||!['bible','book'].includes(doc.owner)||!doc.blocks?.length||doc.words.length>3600)throw Error('Save a displayed Bible passage or EPUB portion of up to 3,600 words.');
 const content=doc.blocks.map(b=>String(b.text).replace(/\s+/g,' ').trim());
 // Bind the exact source/translation/edition/portion AND normalized text, not a short non-secret hash.
 const source=await hash(JSON.stringify([REV,doc.owner,String(canonical&&doc.owner==='book'&&doc.savedId?doc.savedId:doc.id),content]));
 return {source,kind:doc.owner,label:clean(doc.title||doc.id),context:doc.catalog?{bookId:clean(doc.catalog.bookId,120),sessionId:clean(doc.catalog.sessionId,120),outlineId:clean(doc.catalog.outlineId,120)}:null};
}
const key=(o,source,voice)=>o+':'+source+':'+voice;
async function lookup(doc,voice){const t=token(),desc=await descriptor(doc);check(t);let found=cache.find(r=>r.id===key(t.owner,desc.source,voice));if(!found&&doc.savedId){const legacy=await descriptor(doc,false);check(t);found=cache.find(r=>r.id===key(t.owner,legacy.source,voice));}return found||null;}
function layout(doc){return window.StewardBufferedAudio.chunksFor(doc).map(c=>({start:c.start,end:c.end,segment:c.segment,paragraphEnd:c.paragraphEnd}));}
function wavInfo(buffer){
 if(buffer.byteLength<46||buffer.byteLength>MAX)throw Error('Invalid narration audio size.');
 const d=new DataView(buffer),tag=(p,n)=>String.fromCharCode(...new Uint8Array(buffer,p,n));
 const rate=d.getUint32(24,true),bytes=d.getUint32(40,true);
 if(tag(0,4)!=='RIFF'||tag(8,4)!=='WAVE'||tag(12,4)!=='fmt '||tag(36,4)!=='data'||d.getUint32(4,true)!==buffer.byteLength-8||d.getUint32(16,true)!==16||d.getUint16(20,true)!==1||d.getUint16(22,true)!==1||d.getUint16(34,true)!==16||![16000,22050,24000,44100,48000].includes(rate)||d.getUint32(28,true)!==rate*2||d.getUint16(32,true)!==2||bytes!==buffer.byteLength-44||bytes%2)throw Error('Only valid mono PCM narration from Steward is supported.');
 return bytes/(rate*2);
}
async function validate(doc,manifest,blobs){
 let desc=await descriptor(doc);const expected=layout(doc);
 if(doc.savedId&&manifest?.source!==desc.source)desc=await descriptor(doc,false);
 if(!manifest||manifest.version!==1||manifest.revision!==REV||manifest.source!==desc.source||manifest.kind!==desc.kind||!VOICES.has(manifest.voice)||!Array.isArray(manifest.chunks)||expected.length!==manifest.chunks.length||blobs.length!==expected.length||!expected.length||expected.length>500)throw Error('This narration does not match the current reading, edition, translation, or supported version.');
 let total=0;
 for(let i=0;i<expected.length;i++){
  const c=manifest.chunks[i],b=blobs[i];
  if(!c||Object.keys(expected[i]).some(k=>c[k]!==expected[i][k])||!(b instanceof Blob)||!Number.isSafeInteger(c.bytes)||c.bytes!==b.size||b.size<46||!Number.isFinite(c.duration)||c.duration<=0||!/^[a-f0-9]{64}$/.test(c.sha256||''))throw Error('Invalid narration segment.');
  total+=b.size;if(total>MAX)throw Error('Saved readings must be under 64 MiB. Select a smaller portion.');
  const data=await b.arrayBuffer(),duration=wavInfo(data);
  if(Math.abs(duration-c.duration)>.002||await hash(data)!==c.sha256)throw Error('Narration audio is damaged or has been changed. Nothing was imported.');
 }
 if(total!==manifest.bytes)throw Error('Narration size does not match its manifest.');
 return {...desc,voice:manifest.voice,version:1,revision:REV,bytes:total,chunks:manifest.chunks.map((c,i)=>({...expected[i],bytes:c.bytes,duration:c.duration,sha256:c.sha256}))};
}
async function pack(prepared){
 if(!prepared?.doc||!VOICES.has(prepared.voice)||!Array.isArray(prepared.chunks)||!prepared.chunks.length||prepared.chunks.some(c=>!c.blob))throw Error('Prepare the complete current reading before saving it.');
 const desc=await descriptor(prepared.doc),chunks=[],blobs=[];let bytes=0;
 for(const c of prepared.chunks){const blob=c.blob;bytes+=blob.size;if(bytes>MAX)throw Error('Saved readings must be under 64 MiB.');
  const data=await blob.arrayBuffer(),duration=wavInfo(data);
  chunks.push({start:c.start,end:c.end,segment:c.segment,paragraphEnd:c.paragraphEnd,duration,bytes:blob.size,sha256:await hash(data)});blobs.push(blob);
 }
 return {manifest:{version:1,revision:REV,...desc,voice:prepared.voice,bytes,chunks},blobs};
}
async function commit(doc,manifest,blobs,t){
 const safe=await validate(doc,manifest,blobs);check(t);
 const d=await database();check(t);
 const id=key(t.owner,safe.source,safe.voice),record={...safe,id,owner:t.owner,createdAt:Date.now()};
 try{await new Promise((resolve,reject)=>{
  const tx=d.transaction(['meta','audio'],'readwrite');transactions.add(tx);
  const m=tx.objectStore('meta'),q=m.getAll();let error=null;
  q.onsuccess=()=>{try{
   check(t);const rows=q.result||[],others=rows.filter(r=>r.id!==id);
   if(others.reduce((n,r)=>n+r.bytes,0)+record.bytes>limit())throw Error('Saved audio storage limit reached. Delete saved narration or increase its limit. No existing audio was removed.');
   if(others.filter(r=>r.owner===t.owner).length>=MAX_RECORDS)throw Error('Keep up to 2,000 saved portions per account. Delete an older recording first.');
   m.put(record);tx.objectStore('audio').put({id,blobs});
  }catch(e){error=e;tx.abort();}};
  tx.oncomplete=()=>{transactions.delete(tx);try{check(t);resolve();}catch(e){reject(e);}};
  tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(error||Error(tx.error?.name==='QuotaExceededError'?'The browser has no room for this recording. Free storage, then retry; your existing audio is unchanged.':'Narration was not saved. Existing recordings were kept.'));};
 });}catch(e){throw e;}
 await refresh();return record;
}
async function save(prepared,guard){const t={...token(),guard},p=await pack(prepared);check(t);return commit(prepared.doc,p.manifest,p.blobs,t);}
async function load(doc,voice){
 const t=token(),meta=await lookup(doc,voice);if(!meta)return null;
 const d=await database();check(t);
 const audio=await new Promise((resolve,reject)=>{const tx=d.transaction('audio','readonly'),q=tx.objectStore('audio').get(meta.id);transactions.add(tx);
  tx.oncomplete=()=>{transactions.delete(tx);resolve(q.result);};tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(Error('Saved audio could not be loaded.'));};});
 check(t);if(!audio)throw Error('Saved narration is missing. Remove its entry and prepare it again.');
 const safe=await validate(doc,meta,audio.blobs);check(t);return {...safe,blobs:audio.blobs};
}
async function remove(id){const t=token();if(!cache.some(r=>r.id===id))throw Error('Recording not found for this account.');
 const d=await database();check(t);await new Promise((resolve,reject)=>{const tx=d.transaction(['meta','audio'],'readwrite');transactions.add(tx);tx.objectStore('meta').delete(id);tx.objectStore('audio').delete(id);
 tx.oncomplete=()=>{transactions.delete(tx);resolve();};tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(Error('Recording could not be removed.'));};});await refresh();}
function bookSummary(bookId){
 const records=cache.filter(r=>r.kind==='book'&&r.context?.bookId===String(bookId));
 return {ids:records.map(r=>r.id),count:records.length,bytes:records.reduce((n,r)=>n+r.bytes,0),voices:[...new Set(records.map(r=>r.voice))]};
}
async function space(){
 const t=token(),d=await database();check(t);
 const used=await new Promise((resolve,reject)=>{
  const tx=d.transaction('meta','readonly'),q=tx.objectStore('meta').getAll();transactions.add(tx);
  tx.oncomplete=()=>{transactions.delete(tx);try{check(t);resolve((q.result||[]).reduce((n,r)=>n+r.bytes,0));}catch(e){reject(e);}};
  tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(Error('Cannot check saved audio space.'));};
 });
 let browser=null;try{const e=await navigator.storage?.estimate?.();if(Number.isFinite(e?.quota)&&Number.isFinite(e?.usage))browser=Math.max(0,e.quota-e.usage);}catch{}
 check(t);return {used,limit:limit(),available:Math.max(0,Math.min(limit()-used,browser??Infinity)),browser};
}
async function removeBook(bookId,expectedIds,guard){
 const t={...token(),guard};if(!bookId||!Array.isArray(expectedIds)||!expectedIds.length)throw Error('No confirmed book audio to delete.');
 const d=await database();check(t);
 const result=await new Promise((resolve,reject)=>{
  const tx=d.transaction(['meta','audio'],'readwrite'),m=tx.objectStore('meta'),q=m.index('owner').getAll(t.owner);transactions.add(tx);
  let out=null,error=null;
  q.onsuccess=()=>{try{check(t);const rows=q.result.filter(r=>r.kind==='book'&&r.context?.bookId===String(bookId));
   if(JSON.stringify(rows.map(r=>r.id).sort())!==JSON.stringify([...expectedIds].sort()))throw Error('Saved narration changed. Review the amount and confirm deletion again.');
   out={count:rows.length,bytes:rows.reduce((n,r)=>n+r.bytes,0)};for(const r of rows){m.delete(r.id);tx.objectStore('audio').delete(r.id);}
  }catch(e){error=e;tx.abort();}};
  tx.oncomplete=()=>{transactions.delete(tx);resolve(out);};
  tx.onabort=tx.onerror=()=>{transactions.delete(tx);reject(error||Error('Book narration was not deleted.'));};
 });
 await refresh();return result;
}
async function purgeOwner(uid){
 if(!supported)return;const scope=await hash('steward-narration-owner:'+String(uid||'local-guest')),d=await database();
 await new Promise((resolve,reject)=>{const tx=d.transaction(['meta','audio'],'readwrite'),m=tx.objectStore('meta'),q=m.index('owner').getAll(scope);q.onsuccess=()=>{for(const r of q.result){m.delete(r.id);tx.objectStore('audio').delete(r.id);}};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error('Local saved audio could not be removed. Use Delete saved audio on this device.'));});await refresh();
}
async function exportFile(doc,voice){
 const r=await load(doc,voice);if(!r)throw Error('Save this reading first.');
 // Export only matching information and audio; never account IDs, source text, notes or URLs.
 const {version,revision,source,kind,bytes,chunks}=r;
 const header=encoder.encode(JSON.stringify({version,revision,source,kind,voice,bytes,chunks}));
 if(header.length>MAX_HEADER)throw Error('Narration manifest is too large.');
 const prefix=new Uint8Array(12);prefix.set(encoder.encode('STWAUD1\n'));new DataView(prefix.buffer).setUint32(8,header.length,true);
 return new Blob([prefix,header,...r.blobs],{type:'application/octet-stream'});
}
async function parseFile(file,doc){
 if(!(file instanceof Blob)||file.size<14||file.size>MAX+MAX_HEADER+12)throw Error('Choose a Steward narration file under 65 MiB. MP3 files are not mapped automatically.');
 const p=await file.slice(0,12).arrayBuffer();
 if(decoder.decode(new Uint8Array(p,0,8))!=='STWAUD1\n')throw Error('Choose an exported .steward-audio file, not an EPUB, MP3 or voice-model file.');
 const n=new DataView(p).getUint32(8,true);if(n<2||n>MAX_HEADER||n+12>=file.size)throw Error('Invalid narration header.');
 let m;try{m=JSON.parse(decoder.decode(await file.slice(12,12+n).arrayBuffer()));}catch{throw Error('Invalid narration manifest.');}
 if(!Array.isArray(m.chunks)||m.chunks.length>500)throw Error('Invalid narration segments.');
 const blobs=[];let offset=12+n;
 for(const c of m.chunks){if(!Number.isSafeInteger(c.bytes)||c.bytes<46||c.bytes>MAX||offset+c.bytes>file.size)throw Error('Invalid narration size.');blobs.push(file.slice(offset,offset+c.bytes,'audio/wav'));offset+=c.bytes;}
 if(offset!==file.size)throw Error('Unexpected narration data.');
 const manifest=await validate(doc,m,blobs);return {manifest,blobs};
}
async function importFile(file,doc,confirm,guard){
 const t={...token(),guard},p=await parseFile(file,doc);check(t);
 if(!await confirm(p.manifest))return null;check(t);
 return commit(doc,p.manifest,p.blobs,t);
}
function setLimit(mib){if(![128,256,512,1024,2048,4096].includes(Number(mib)))throw Error('Invalid storage limit.');localStorage.setItem(LIMIT_KEY,String(mib));emit();}
window.StewardSavedAudio=Object.freeze({supported,revision:REV,hash,descriptor,pack,validate,wavInfo,parseFile,save,load,lookup,list,voices,exportFile,importFile,remove,bookSummary,removeBook,space,purgeOwner,setOwner,setLimit,limit,
 status:()=>({available:!!owner,supported,bytes:cache.reduce((n,r)=>n+r.bytes,0),count:cache.length,limit:limit(),epoch}),
 subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},refresh});
window.addEventListener('steward:narration-owner',()=>void setOwner(window.__stewardNarrationOwner));
window.addEventListener('storage',e=>{if(e.key==='steward.cloud.owner'){owner=null;epoch++;cache=[];window.StewardReaderAudio?.reset();emit();}});
if(Object.hasOwn(window,'__stewardNarrationOwner'))void setOwner(window.__stewardNarrationOwner);
else {let previous;try{previous=localStorage.getItem('steward.cloud.owner');}catch{}if(!previous)void setOwner(null);}
})();
