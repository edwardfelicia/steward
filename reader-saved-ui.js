/* Local saved narration controls. This never sends audio or text to a service. */
(function(){
'use strict';
const store=window.StewardSavedAudio;
if(!store)return;
const size=n=>(n/1048576).toFixed(1)+' MiB';
const voiceName=id=>'Kokoro '+String(id).slice(3).replace(/^./,c=>c.toUpperCase());
function mount({controls,kind,getSource}){
 const audio=window.StewardReaderAudio,buffer=window.StewardBufferedAudio;
 const target=controls.querySelector('.reader-settings-scroll');if(!target)return null;
 const host=document.createElement('section');host.className='reader-saved-card';host.setAttribute('aria-label','Saved narration');
 host.innerHTML='<h3>Keep narration for later</h3><p class="reader-help">Prepare once on a computer or this device, save, then listen again without generating it. Only the current displayed passage or EPUB portion is saved, not the entire book.</p>'+
 '<div class="reader-secondary-actions"><button type="button" data-saved="save">Prepare &amp; save on this device</button><button type="button" data-saved="cancel" hidden>Cancel save</button><button type="button" data-saved="export" disabled>Export saved narration</button><button type="button" data-saved="import">Import narration file</button></div>'+
 '<input type="file" data-saved-file accept=".steward-audio,application/octet-stream" hidden><p class="reader-help" data-saved-status role="status" aria-live="polite"></p>'+
 '<details data-saved-library><summary>Saved audio on this device</summary><p class="reader-help" data-saved-usage></p><label>Audio storage limit <select data-saved-limit aria-label="Saved audio storage limit"><option value="128">128 MiB</option><option value="256">256 MiB (default)</option><option value="512">512 MiB</option></select></label><div data-saved-items></div><button type="button" data-saved="refresh">Refresh saved audio</button></details>'+
 '<p class="reader-help">Opt-in and local only. Saved narration is not encrypted by private sync. Use a trusted device. Signing out hides account recordings; account deletion removes them on this device. Exported files contain audible source content: keep them private. Browser storage can be removed, so export anything important.</p>';
 target.prepend(host);
 const badge=document.createElement('span');badge.className='reader-saved-badge';badge.hidden=true;badge.textContent='Audio ready';
 controls.querySelector('.reader-audio-bar').after(badge);
 const $=s=>host.querySelector(s),button=k=>$('[data-saved="'+k+'"]');
 let revision=0,lookupRun=0,record=null,doc=null,voice='',pending=null,busy=false,ownerEpoch=store.status().epoch;
 let oldVoice=audio.snapshot().voice?.key||'',writing=false,startingSave=false;
 const message=text=>{$('[data-saved-status]').textContent=text;};
 function cancel(){revision++;pending=null;busy=false;writing=false;button('cancel').hidden=true;}
 function currentDoc(){try{const source=getSource();return source?audio.prepare(source):null;}catch{return null;}}
 function controlsState(){
  const ready=store.status().available;
  button('save').disabled=busy||!doc||!voice||!ready;
  button('import').disabled=busy||!doc||!ready;
  button('export').disabled=busy||!record||!ready;
  button('cancel').hidden=!pending;
  badge.hidden=!record;badge.textContent=record?'Audio ready - '+voiceName(record.voice):'';
 }
 function library(){
  const entries=store.list(),s=store.status();
  $('[data-saved-usage]').textContent=entries.length+' saved portions, '+size(s.bytes)+' used. Device limit '+size(s.limit)+'. Other accounts are hidden.';
  $('[data-saved-limit]').value=String(s.limit/1048576);
  const rows=[];
  for(const r of entries){
   const row=document.createElement('div');row.className='reader-saved-item';
   const label=document.createElement('span');label.textContent=r.label+' - '+voiceName(r.voice)+' - '+size(r.bytes);
   const del=document.createElement('button');del.type='button';del.textContent='Delete audio';del.dataset.savedDelete=r.id;del.setAttribute('aria-label','Delete saved narration: '+r.label);
   row.append(label,del);rows.push(row);
  }
  if(!rows.length){const p=document.createElement('p');p.className='reader-help';p.textContent=s.available?'No narration saved for this account.':'Saved account narration is locked until sign-in finishes.';rows.push(p);}
  $('[data-saved-items]').replaceChildren(...rows);
 }
 async function lookup(){
  const n=++lookupRun;record=null;controlsState();
  if(!doc||!voice||!store.status().available)return;
  try{const r=await store.lookup(doc,voice);if(n!==lookupRun)return;record=r;controlsState();if(r&&!busy)message('Audio ready. Listen reuses this saved narration, including after reopening Steward.');}
  catch(e){if(n===lookupRun&&!busy)message(e.message);}
 }
 function refresh(){
  cancel();doc=currentDoc();const key=audio.snapshot().voice?.key||'';voice=key.startsWith('kokoro:')?key.split('|')[0].slice(7):'';oldVoice=key;
  message(doc?'Nothing is saved automatically. Import a matching file or prepare and save this reading.':'Open Bible text or an EPUB portion to save or import its narration.');
  library();void lookup();
 }
 async function finishSave(){
  if(!pending||writing)return;
  const prepared=buffer.preparedData();if(!prepared||prepared.doc.key!==pending.key||prepared.voice!==pending.voice)return;
  const request=pending;writing=true;message('Saving verified narration on this device...');
  try{
   await store.save(prepared,()=>pending===request&&revision===request.revision);
   if(pending!==request)return;pending=null;busy=writing=false;message('Saved. Reopening this reading will reuse its audio.');void lookup();
  }catch(e){if(pending===request){pending=null;busy=writing=false;message(e.message);}}
  controlsState();
 }
 function observe(s){
  const key=s.voice?.key||'';
  if(key!==oldVoice){refresh();return;}
  if(!pending||startingSave)return;
  if(s.owner!==kind||s.id!==pending.id||key!==pending.voiceKey){cancel();message('Save cancelled because the reading or voice changed.');controlsState();return;}
  if(s.state==='error'){cancel();message(s.message);controlsState();return;}
  if(s.state==='ready'&&s.buffer?.prepared)void finishSave();
 }
 audio.subscribe(observe);
 store.subscribe(()=>{
  const e=store.status().epoch;
  if(ownerEpoch!==e){ownerEpoch=e;refresh();}else{library();void lookup();}
 });
 host.addEventListener('change',async e=>{
  if(e.target.matches('[data-saved-limit]')){try{store.setLimit(Number(e.target.value));message('Storage limit updated. Existing recordings are never deleted automatically.');}catch(err){message(err.message);}return;}
  if(!e.target.matches('[data-saved-file]'))return;
  const file=e.target.files?.[0];e.target.value='';if(!file||!doc)return;
  const wantedDoc=doc,n=++revision;busy=true;controlsState();message('Checking the narration file and matching it to this reading...');
  try{
   const r=await store.importFile(file,wantedDoc,m=>window.confirm('Import '+voiceName(m.voice)+' narration ('+size(m.bytes)+') for this exact reading? It stays on this device and will select this voice. Only import audio you may lawfully use.'),()=>revision===n);
   if(revision!==n)return;busy=false;
   if(r){audio.stop();audio.setPreferences({voice:'kokoro:'+r.voice+'|'+(r.voice[0]==='a'?'en-US':'en-GB')});refresh();message('Imported. Audio ready; no natural-voice model download is needed to play this saved reading.');}
   else message('Import cancelled. Existing audio and progress are unchanged.');
  }catch(err){if(revision===n){busy=false;message(err.message);}}controlsState();
 });
 host.addEventListener('click',async e=>{
  const del=e.target.closest('[data-saved-delete]');
  if(del){const r=store.list().find(x=>x.id===del.dataset.savedDelete);if(r&&window.confirm('Delete saved narration for '+r.label+'? Your original book, notes and reading progress stay.')){
   try{await store.remove(r.id);message('Saved audio removed. Original files and progress are unchanged.');}catch(err){message(err.message);}}return;}
  const action=e.target.closest('[data-saved]')?.dataset.saved;
  if(action==='refresh'){await store.refresh();refresh();return;}
  if(action==='import'){$('[data-saved-file]').click();return;}
  if(action==='cancel'){cancel();audio.pause('Save preparation cancelled. No recording was saved.');message('Save cancelled. Completed temporary audio may still be used in this reading.');controlsState();return;}
  if(action==='save'){
   if(!doc||!voice||busy)return;
   if(!window.confirm('Prepare and save this displayed reading as audio on this device? It can contain copyrighted source content. Use only your lawful copy, keep it private, and use a trusted device. Up to 64 MiB per reading; no cloud upload.'))return;
   const source=getSource(),n=++revision;
   pending={revision:n,key:doc.key,id:doc.id,voice,voiceKey:audio.snapshot().voice.key};busy=true;
   controlsState();message('Preparing narration to save. Keep this reading open. You can cancel.');
   // This permission is advisory. Denial never prevents ordinary best-effort storage.
   try{navigator.storage?.persist?.().catch(()=>{});}catch{}
   startingSave=true;try{audio.prepareReading(source);}finally{startingSave=false;}observe(audio.snapshot());return;
  }
  if(action==='export'){
   if(!record||!doc||busy)return;
   if(!window.confirm('Export this narration as a private .steward-audio file? It contains audible book/Bible content. Transfer only for your lawful personal use; this action does not send it anywhere.'))return;
   const n=++revision;busy=true;controlsState();message('Preparing your saved narration file...');
   try{const file=await store.exportFile(doc,voice);if(revision!==n)return;
    const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='steward-'+voice+'-'+record.source.slice(0,12)+'.steward-audio';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    busy=false;message('Exported. On your other device, open the same reading and import this file.');
   }catch(err){if(revision===n){busy=false;message(err.message);}}controlsState();
  }
 });
 refresh();return {refresh};
}
// A saved portion is NOT the same as a completely narrated scheduled session.
let decorating=false;
function decorateBooks(){
 if(decorating)return;decorating=true;
 queueMicrotask(()=>{decorating=false;const rows=store.list();
  for(const node of document.querySelectorAll('[data-saved-book]')){
   const count=new Set(rows.filter(r=>r.context?.bookId===node.dataset.savedBook&&r.context?.sessionId===node.dataset.savedSession&&r.context?.outlineId===node.dataset.savedOutline).map(r=>r.source)).size;
   const value=count?'Saved audio: '+count+' portion'+(count===1?'':'s'):'';
   if(node.textContent!==value)node.textContent=value;
   node.hidden=!count;
  }
 });
}
const root=document.getElementById('books-root');if(root){new MutationObserver(decorateBooks).observe(root,{childList:true,subtree:true});}
store.subscribe(decorateBooks);
window.StewardSavedAudioUI=Object.freeze({mount});
})();
