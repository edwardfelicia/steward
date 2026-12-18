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
 host.innerHTML='<h3>Save narration for later</h3><label class="reader-help"><input type="checkbox" data-saved-compact> Compact saved narration (experimental Opus)</label><p class="reader-help" data-saved-compact-status></p><p class="reader-help">Prepare once, then listen without generating it again. Saved audio is local by default; private Drive archives are optional.</p>'+
 (kind==='book'?'<div data-whole-card hidden class="reader-whole-card"><strong>Whole book</strong><p class="reader-help">Prepare every readable EPUB section, not only your planned reading. Steward checks storage first and saves each generated segment. Close the reader or continue using Steward while it prepares.</p><div class="reader-secondary-actions"><button type="button" data-saved="whole">Prepare whole book</button><button type="button" data-saved="whole-pause" hidden>Pause preparation</button><button type="button" data-saved="whole-cancel" hidden>Cancel preparation</button><button type="button" data-saved="whole-minimize" hidden>Close reader &amp; continue</button></div><progress data-whole-progress max="100" value="0" hidden aria-label="Whole book preparation progress"></progress><p data-whole-status class="reader-help" role="status" aria-live="polite"></p><button type="button" data-saved="delete-book" hidden>Delete this book’s saved audio</button></div>':'')+
 '<strong>Current reading</strong>'+
 '<div class="reader-secondary-actions"><button type="button" data-saved="save">Prepare &amp; save on this device</button><button type="button" data-saved="cancel" hidden>Cancel save</button></div><details class="reader-advanced" data-transfer-narration><summary>Transfer narration between devices</summary><div class="reader-secondary-actions"><button type="button" data-saved="export" disabled>Export saved narration</button><button type="button" data-saved="import">Import narration file</button></div></details>'+
 '<input type="file" data-saved-file accept=".steward-audio,application/octet-stream" hidden><p class="reader-help" data-saved-status role="status" aria-live="polite"></p>'+
 '<details data-saved-library><summary>Saved audio on this device</summary><p class="reader-help" data-saved-usage></p><label>Audio storage limit <select data-saved-limit aria-label="Saved audio storage limit"><option value="128">128 MiB</option><option value="256">256 MiB (default)</option><option value="512">512 MiB</option><option value="1024">1 GiB</option><option value="2048">2 GiB</option><option value="4096">4 GiB</option></select></label><div data-saved-items></div><button type="button" data-saved="more" hidden>Show more recordings</button><button type="button" data-saved="refresh">Refresh saved audio</button></details>'+
 '<p class="reader-help">Local saved narration is not encrypted by private sync. Optional Drive archives are encrypted with your private-sync key before upload. Use a trusted device. Signing out hides account recordings; account deletion removes them on this device. Exported files contain audible source content: keep them private. Browser storage can be removed, so export anything important.</p>';
 target.prepend(host);
 const badge=document.createElement('span');badge.className='reader-saved-badge';badge.hidden=true;badge.textContent='Audio ready';
 controls.querySelector('.reader-audio-bar').after(badge);
 const $=s=>host.querySelector(s),button=k=>$('[data-saved="'+k+'"]');
 const compact=$('[data-saved-compact]'),compactApi=window.StewardCompactAudio;
 compact.checked=!!compactApi?.enabled();compact.disabled=true;
 compactApi?.supported().then(ok=>{compact.disabled=!ok;$('[data-saved-compact-status]').textContent=ok?'New recordings can use 48 kbps Opus when supported. Existing WAV is untouched. Unsupported segments retain WAV.':'This browser cannot encode/play the compact format; saving uses WAV.';});
 compact.addEventListener('change',()=>{if(compact.checked&&!window.confirm('Save new narration in smaller, lossy Opus audio when supported? Existing WAV recordings remain unchanged. Use a modern browser on the receiving device.')){compact.checked=false;return;}try{compactApi.setEnabled(compact.checked);}catch{compact.checked=false;}});
 window.addEventListener('steward:compact-mode',()=>{compact.checked=!!compactApi?.enabled();});
 let revision=0,lookupRun=0,record=null,cloudMatch=null,doc=null,voice='',pending=null,busy=false,ownerEpoch=store.status().epoch;
 let oldVoice=audio.snapshot().voice?.key||'',writing=false,startingSave=false,visibleCount=30;
 const message=text=>{$('[data-saved-status]').textContent=text;};
 function cancel(){revision++;pending=null;busy=false;writing=false;button('cancel').hidden=true;}
 function currentDoc(){try{const source=getSource();return source?audio.prepare(source):null;}catch{return null;}}
 const drive=window.StewardDriveArchive,driveBox=document.createElement('details');driveBox.className='reader-advanced';
 driveBox.innerHTML='<summary>Private Drive audio</summary><p class="reader-help" data-drive-status role="status"></p><button type="button" data-drive-settings>Storage &amp; sync</button><div class="reader-secondary-actions"><button type="button" data-drive-fetch hidden>Download this reading</button><button type="button" data-drive-trash hidden>Trash this reading’s Drive archive</button></div><details class="reader-advanced"><summary>Connection and automatic backup preferences</summary><div class="reader-secondary-actions"><button type="button" data-drive-connect>Connect &amp; test Drive</button><button type="button" data-drive-disconnect hidden>Disconnect</button><button type="button" data-drive-retry hidden>Retry archive</button></div><label class="reader-help"><input type="checkbox" data-drive-auto disabled> Automatically archive saved narration to my Drive</label></details><p class="reader-help">Private sync must be unlocked. This is an opt-in pilot; ordinary reading and listening remain local by default. Drive uses your own storage, not Firebase Storage. Connection creates, reads, and trashes a tiny encrypted test file; no book text or audio is used for the test. Matching audio is fetched when you press Listen. Connect again when Google authorization expires. Local deletion never removes cloud copies.</p>';
 host.append(driveBox);
 const ds=s=>driveBox.querySelector(s);
 function driveView(){
  const s=drive?.status();if(!s)return;
  ds('[data-drive-status]').textContent=!s.configured?'Drive API / OAuth setup is not enabled yet. Local audio still works.':(s.notice||'Connect with your Steward Google account and unlocked private sync.')+(s.connected?' '+s.count+' cloud portions, '+size(s.bytes)+'.'+(s.freeBytes!==null?' Drive available: '+size(s.freeBytes)+'.':''):'');
  ds('[data-drive-connect]').hidden=s.connected;ds('[data-drive-connect]').disabled=!s.configured||!s.available||s.connecting;ds('[data-drive-connect]').textContent=s.connecting?'Connecting Drive…':s.previouslyVerified?'Reconnect Drive':'Connect & test Drive';
  ds('[data-drive-disconnect]').hidden=!s.connected&&!s.connecting;ds('[data-drive-retry]').hidden=!s.connected||!s.paused;
  ds('[data-drive-auto]').disabled=!s.connected;ds('[data-drive-auto]').checked=s.auto;
  ds('[data-drive-trash]').hidden=!s.connected||!doc||!voice;ds('[data-drive-trash]').disabled=busy;ds('[data-drive-fetch]').hidden=!s.connected||!doc||!voice||!!record;ds('[data-drive-fetch]').disabled=busy;
 }
 ds('[data-drive-connect]').onclick=async()=>{if(!drive.status().previouslyVerified&&!window.confirm('Connect your Google Drive for encrypted Steward narration archives? Steward will request limited access and create, download, verify and move a tiny synthetic connection-test file to Drive Trash. No personal book or audio is included in the test. Your Firebase plan remains unchanged.'))return;try{await drive.connect();}catch(e){message(e.message);}driveView();};
 ds('[data-drive-settings]').onclick=()=>{controls.closest('dialog')?.close();window.StewardLocalReader?.close?.();if(kind==='bible')window.StewardBible?.leavePage?.();document.querySelector('[data-tab="storage"]')?.click();};
 ds('[data-drive-disconnect]').onclick=()=>drive.disconnect();
 ds('[data-drive-fetch]').onclick=async()=>{
  if(busy||!doc||!voice)return;const selected=doc,selectedVoice=voice,n=++revision;busy=true;controlsState();message('Checking Drive for the exact reading...');
  try{const result=await drive.restore(selected,selectedVoice,()=>n===revision);
   if(n===revision)message(result?'Downloaded and verified. Audio ready for offline listening.':'No matching Drive archive yet. Prepare on the other device first.');
  }catch(err){if(n===revision)message(err.message);}finally{if(n===revision){busy=false;controlsState();void lookup();}}
 };
 ds('[data-drive-retry]').onclick=()=>drive.retry();
 ds('[data-drive-auto]').onchange=ev=>{if(ev.target.checked&&!window.confirm('Automatically encrypt and upload your current and newly saved narration to your private Google Drive while connected? This uses your Drive quota. Only use lawful private copies. Local files are kept.')){ev.target.checked=false;return;}try{drive.setAuto(ev.target.checked);}catch(e){message(e.message);}driveView();};
 ds('[data-drive-trash]').onclick=async()=>{try{await drive.trashReading(doc,voice,(count,bytes)=>window.confirm('Move '+count+' matching narration archive(s) ('+size(bytes)+') to Google Drive Trash? This will turn off automatic archiving. Local audio, book and progress stay.'));}catch(e){message(e.message);}driveView();};
 let lastCatalog=-1;drive?.subscribe(()=>{driveView();const v=drive.status().catalogVersion;if(v!==lastCatalog){lastCatalog=v;void lookup();}});window.addEventListener('steward:voices',driveView);
 function controlsState(){
  driveView();
  const ready=store.status().available;
  button('save').disabled=busy||!doc||!voice||!ready;
  button('import').disabled=busy||!doc||!ready;
  button('export').disabled=busy||!record||!ready;
  button('cancel').hidden=!pending;
  badge.hidden=!record&&!cloudMatch;badge.textContent=record?'Audio ready - '+voiceName(record.voice):cloudMatch?'Drive audio available - '+voiceName(voice):'';
  wholeUI();
 }
 function wholeUI(){
  if(kind!=='book')return;
  const state=window.StewardLocalReader?.wholeStatus?.()||{},bookId=doc?.catalog?.bookId;
  const active=!!(bookId&&state.available&&state.bookId===bookId),running=['scanning','preparing','queued'].includes(state.state);
  $('[data-whole-card]').hidden=!active;
  button('whole').disabled=busy||running||!voice||!store.status().available;
  button('whole').textContent=state.state==='paused'?'Resume whole-book preparation':state.state==='ready'?'Check whole-book audio':'Prepare whole book';
  button('whole-pause').hidden=!running||!state.key;button('whole-cancel').hidden=!state.key||(!running&&state.state!=='paused');button('whole-minimize').hidden=!state.key||!running;
  const progress=$('[data-whole-progress]');progress.hidden=!state.total;progress.value=state.total?Math.min(state.state==='ready'?100:99,Math.floor((state.done+(state.segments?state.segment/state.segments:0))/state.total*100)):0;
  $('[data-whole-status]').textContent=state.message||'';
  const summary=bookId?store.bookSummary(bookId):{count:0,bytes:0};
  button('delete-book').hidden=!summary.count;button('delete-book').disabled=busy||running;
  button('delete-book').textContent='Delete this book’s audio ('+size(summary.bytes)+')';
  if(running){button('save').disabled=true;button('import').disabled=true;button('export').disabled=true;}
 }
 window.addEventListener('steward:whole-audio',controlsState);
 function library(){
  const entries=store.list(),s=store.status();
  $('[data-saved-usage]').textContent=entries.length+' saved portions, '+size(s.bytes)+' used. Device limit '+size(s.limit)+'. Other accounts are hidden.';
  $('[data-saved-limit]').value=String(s.limit/1048576);
  if(!$('[data-saved-library]').open)return;
  const rows=[];
  for(const r of entries.slice(0,visibleCount)){
   const row=document.createElement('div');row.className='reader-saved-item';
   const label=document.createElement('span');label.textContent=r.label+' - '+voiceName(r.voice)+' - '+size(r.bytes);
   const del=document.createElement('button');del.type='button';del.textContent='Delete audio';del.dataset.savedDelete=r.id;del.setAttribute('aria-label','Delete saved narration: '+r.label);
   row.append(label,del);rows.push(row);
  }
  if(!rows.length){const p=document.createElement('p');p.className='reader-help';p.textContent=s.available?'No narration saved for this account.':'Saved account narration is locked until sign-in finishes.';rows.push(p);}
  $('[data-saved-items]').replaceChildren(...rows);button('more').hidden=entries.length<=visibleCount;
 }
 async function lookup(){
  const n=++lookupRun;record=null;cloudMatch=null;controlsState();
  if(!doc||!voice||!store.status().available)return;
  try{const r=await store.lookup(doc,voice);if(n!==lookupRun)return;record=r;if(!r&&drive?.status().connected){const match=await drive.matching(doc,voice);if(n!==lookupRun)return;cloudMatch=match;}controlsState();if(r&&!busy)message('Audio ready. Listen reuses this saved narration, including after reopening Steward.');else if(cloudMatch&&!busy)message('A matching encrypted Drive archive is available. Listen downloads it, or choose Download this reading for offline use.');}
  catch(e){if(n===lookupRun&&!busy)message(e.message);}
 }
 function refresh(){
  cancel();doc=currentDoc();const key=audio.snapshot().voice?.key||'';voice=key.startsWith('kokoro:')?key.split('|')[0].slice(7):'';oldVoice=key;
  message(doc?'Save a reading, import a matching file, or listen to an available Drive archive. Ordinary unsaved listening remains temporary.':'Open Bible text or an EPUB portion to save or import its narration.');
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
 $('[data-saved-library]').addEventListener('toggle',library);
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
   const r=await store.importFile(file,wantedDoc,m=>window.confirm('Import '+voiceName(m.voice)+' narration ('+size(m.bytes)+') for this exact reading? It is saved on this device and will select this voice. If you enabled automatic Drive archives, it may also be encrypted and uploaded. Only import audio you may lawfully use.'),()=>revision===n);
   if(revision!==n)return;busy=false;
   if(r){audio.stop();audio.setPreferences({voice:'kokoro:'+r.voice+'|'+(r.voice[0]==='a'?'en-US':'en-GB')});refresh();message('Imported. Audio ready; no natural-voice model download is needed to play this saved reading.');}
   else message('Import cancelled. Existing audio and progress are unchanged.');
  }catch(err){if(revision===n){busy=false;message(err.message);}}controlsState();
 });
 host.addEventListener('click',async e=>{
  const del=e.target.closest('[data-saved-delete]');
  if(del){const r=store.list().find(x=>x.id===del.dataset.savedDelete);if(r&&window.confirm('Delete saved narration for '+r.label+'? Your original book, notes and reading progress stay.')){
   try{if(r.context?.bookId)await window.StewardLocalReader?.pauseBookQueue?.(r.context.bookId);await store.remove(r.id);message('Saved audio removed. Original files and progress are unchanged.');}catch(err){message(err.message);}}return;}
  const action=e.target.closest('[data-saved]')?.dataset.saved;
  if(action==='more'){visibleCount+=30;library();return;}
  if(action==='refresh'){await store.refresh();refresh();return;}
  if(action==='whole'){try{await window.StewardLocalReader.prepareWhole();}catch(err){$('[data-whole-status]').textContent=err.message;}return;}
  if(action==='whole-pause'){window.StewardLocalReader.pauseWhole();return;}
  if(action==='whole-cancel'){await window.StewardLocalReader.cancelWhole();return;}
  if(action==='whole-minimize'){window.StewardLocalReader.close();return;}
  if(action==='delete-book'){if(doc?.catalog?.bookId)manageBook(doc.catalog.bookId);return;}
  if(action==='import'){$('[data-saved-file]').click();return;}
  if(action==='cancel'){cancel();audio.pause('Save preparation cancelled. No recording was saved.');message('Save cancelled. Completed temporary audio may still be used in this reading.');controlsState();return;}
  if(action==='save'){
   if(!doc||!voice||busy)return;
   if(!window.confirm('Prepare and save this displayed reading as audio on this device? It can contain copyrighted source content. Use only your lawful copy, keep it private, and use a trusted device. Up to 64 MiB per reading. It stays local unless you enabled automatic private Drive archives.'))return;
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
// Prompt only after an explicit, real completion transition, never after narration or a rounded percentage.
const seen=new Set();let cleanupDialog=null;
function completed(book){const sessions=book?.plan?.sessions||[];return sessions.length>0&&sessions.every(s=>book.completed?.[s.id]);}
function coversBook(book,outline){
 if(!completed(book)||!outline?.units?.length||!outline.sections?.length)return false;
 const roles=new Map(outline.sections.map(s=>[s.spineIndex,s.role]));
 const required=outline.units.filter(u=>roles.get(u.spineIndex)!=='omit');
 return required.length>0&&required.every(u=>book.plan.sessions.some(s=>{
  if(s.unitStart&&s.unitEnd)return s.outlineId===outline.id&&u.index>=s.unitStart&&u.index<=s.unitEnd;
  return Number(s.epubStart)>0&&u.spineIndex>=Number(s.epubStart)&&u.spineIndex<=Number(s.epubEnd);
 }));
}
const getBook=id=>window.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);
const completionKey=b=>JSON.stringify([b.id,b.planVersion,b.plan.sessions.map(s=>[s.id,b.completed?.[s.id]])]);
function manageBook(id,{completion=false,signature=null,epoch=store.status().epoch}={}){
 if(cleanupDialog?.open)return;
 if(cleanupDialog){cleanupDialog.remove();cleanupDialog=null;}
 const book=getBook(id),summary=store.bookSummary(id);
 if(!book||!summary.count||!store.status().available||epoch!==store.status().epoch)return;
 const dialog=document.createElement('dialog');cleanupDialog=dialog;dialog.className='reader-cleanup-dialog';dialog.setAttribute('aria-label',completion?'Book complete':'Manage saved book audio');
 const heading=document.createElement('h2');heading.textContent=completion?'Book complete':'Saved narration';
 const p=document.createElement('p');p.textContent=(completion?'Delete saved narration for ':'Manage saved narration for ')+book.title+'? '+size(summary.bytes)+' in '+summary.count+' saved portions ('+summary.voices.map(voiceName).join(', ')+'). Your book, notes and reading progress stay. Any existing copies in Google Drive, exports or other devices are not removed. This does not confirm that every recording has been backed up; check your Drive archive before deleting your only local copy. Pending preparation and unfinished segment checkpoints for this book are also cancelled and removed.';
 const actions=document.createElement('div');actions.className='reader-secondary-actions';
 for(const [key,label] of [['delete','Delete narration'],['keep','Keep narration'],['later','Not now']]){
  const btn=document.createElement('button');btn.type='button';btn.dataset.cleanup=key;btn.textContent=label;if(key==='later')btn.autofocus=true;actions.append(btn);
 }
 const status=document.createElement('p');status.setAttribute('role','status');dialog.append(heading,p,actions,status);document.body.append(dialog);
 let deleting=false;
 const guard=()=>store.status().epoch===epoch&&(!completion||completed(getBook(id))&&completionKey(getBook(id))===signature);
 const finish=()=>{if(dialog.open)dialog.close();};
 const unsubscribe=store.subscribe(()=>{if(store.status().epoch!==epoch)finish();});
 dialog.addEventListener('close',()=>{unsubscribe();dialog.remove();if(cleanupDialog===dialog)cleanupDialog=null;});
 dialog.addEventListener('cancel',e=>{if(deleting)e.preventDefault();});
 dialog.addEventListener('click',async e=>{
  const action=e.target.closest('[data-cleanup]')?.dataset.cleanup;if(!action||deleting)return;
  if(action!=='delete'){finish();return;}
  if(!guard()){status.textContent='Account or completion changed. Nothing deleted.';return;}
  deleting=true;for(const btn of actions.children)btn.disabled=true;
  try{
   await window.StewardLocalReader?.cancelBookAudio?.(id);
   const result=await store.removeBook(id,summary.ids,guard);
   window.StewardBridge?.notice?.('Deleted '+result.count+' saved narration portions ('+size(result.bytes)+' of audio). Book and reading history kept.');
   finish();
  }catch(err){status.textContent=err.message;deleting=false;for(const btn of actions.children)btn.disabled=false;}
 });
 dialog.showModal();
}
async function promptCompletedBook(before,after){
 if(!after||completed(before)||!completed(after)||!store.bookSummary(after.id).count)return;
 const epoch=store.status().epoch,signature=completionKey(after);
 if(seen.has(signature))return;
 try{
  const outline=await window.StewardBookFiles?.getOutline?.(after.id);
  const current=getBook(after.id);
  if(store.status().epoch!==epoch||!current||!completed(current)||completionKey(current)!==signature||!coversBook(current,outline))return;
  seen.add(signature);manageBook(after.id,{completion:true,signature,epoch});
 }catch{/* Unknown edition/coverage: leave manual cleanup available. */}
}
// An app-wide compact task manager, outside reader dialogs. Native modal
// readers still expose their own per-book status through the gear.
function mountQueue(){
 if(document.getElementById('narration-queue'))return;
 const panel=document.createElement('details');panel.id='narration-queue';panel.className='narration-queue';panel.hidden=true;
 panel.innerHTML='<summary aria-label="Audio preparation tasks"><span data-queue-title>Audio preparation</span><span data-queue-overview></span></summary><section class="narration-queue-body"><p class="reader-help">Continue using Steward. If the browser suspends or closes the app, saved segments resume when you reopen it. Listening takes priority over preparation.</p><div data-queue-items></div><p class="reader-help" data-queue-scan hidden></p><label class="narration-queue-wake"><input type="checkbox" data-queue-wake> Keep screen awake while preparing (optional)</label><p class="reader-help" data-queue-wake-status></p><label>Preparation speed <select data-queue-prep><option value="auto">Automatic (desktop optimization)</option><option value="single">Reliable (one worker)</option><option value="dual">Faster CPU (two workers, experimental)</option></select></label><p class="reader-help" data-queue-prep-status></p><button type="button" data-queue-minimize>Minimize</button></section>';
 document.body.append(panel);
 const items=panel.querySelector('[data-queue-items]'),rows=new Map();
 const api=()=>window.StewardLocalReader;
 function render(){
  const s=api()?.queueStatus?.();if(!s)return;
  panel.hidden=!s.available||(!s.jobs.length&&!s.scanning);if(panel.hidden){panel.open=false;items.replaceChildren();rows.clear();return;}
  const live=s.jobs.find(j=>j.state==='preparing'),queued=s.jobs.filter(j=>j.state==='queued').length;
  panel.querySelector('[data-queue-overview]').textContent=live?live.done+'/'+live.total+' portions':queued?queued+' queued':s.scanning?'Checking storage':s.jobs.every(j=>j.state==='ready')?'Audio ready':s.jobs.length+' tasks';
  const seen=new Set();
  for(const j of s.jobs){
   seen.add(j.key);let row=rows.get(j.key);
   if(!row){row=document.createElement('div');row.className='narration-queue-item';row.dataset.job=j.key;
    row.innerHTML='<strong data-task-title></strong><p data-task-label class="reader-help"></p><progress max="100" value="0" aria-label="Audio preparation progress"></progress><p data-task-message class="reader-help"></p><div class="reader-secondary-actions"><button type="button" data-queue-action="pause">Pause</button><button type="button" data-queue-action="resume">Resume</button><button type="button" data-queue-action="cancel">Cancel</button></div>';
    rows.set(j.key,row);items.append(row);
   }
   row.querySelector('[data-task-title]').textContent=j.title;
   row.querySelector('[data-task-label]').textContent=voiceName(j.voice)+' • '+j.done+'/'+j.total+' portions'+(j.segments?' • '+j.segment+'/'+j.segments+' segments':'');
   row.querySelector('progress').value=j.total?Math.min(j.state==='ready'?100:99,Math.floor((j.done+(j.segments?j.segment/j.segments:0))/j.total*100)):0;
   row.querySelector('[data-task-message]').textContent=j.message;
   row.querySelector('[data-queue-action="pause"]').hidden=!['preparing','queued'].includes(j.state);
   row.querySelector('[data-queue-action="resume"]').hidden=j.state!=='paused';
   row.querySelector('[data-queue-action="cancel"]').textContent=j.state==='ready'?'Dismiss':'Cancel';
  }
  for(const [key,row] of rows)if(!seen.has(key)){row.remove();rows.delete(key);}
  const scan=panel.querySelector('[data-queue-scan]');scan.hidden=!s.scanning;scan.textContent=s.scanning?s.scanning.title+': '+s.scanning.message:'';
  panel.querySelector('[data-queue-prep]').value=s.prepMode||'auto';
  panel.querySelector('[data-queue-prep-status]').textContent=(live?s.prepLanes+' active worker(s). ':'')+'Two CPU workers may improve desktop throughput but increase RAM, battery and heat. Graphics uses one worker. No guaranteed speedup.';
  const checkbox=panel.querySelector('[data-queue-wake]');checkbox.checked=s.keepAwake;checkbox.disabled=!s.wakeSupported;
  panel.querySelector('[data-queue-wake-status]').textContent=!s.wakeSupported?'Screen wake lock is unavailable in this browser.':s.wakeActive?'Screen awake while this task runs.':'Wake lock is best effort while Steward is visible.';
 }
 panel.addEventListener('click',e=>{
  if(e.target.closest('[data-queue-minimize]')){panel.open=false;return;}
  const action=e.target.closest('[data-queue-action]')?.dataset.queueAction,key=e.target.closest('[data-job]')?.dataset.job;
  if(!key)return;
  const j=api().queueStatus().jobs.find(j=>j.key===key);
  if(action==='pause')void api().pauseJob(key);
  if(action==='resume')void api().resumeJob(key);
  if(action==='cancel')void api().cancelJob(key,j?.state!=='ready');
 });
 panel.querySelector('[data-queue-prep]').addEventListener('change',ev=>{
  const v=ev.target.value;if(v==='dual'&&!window.confirm('Use up to two local CPU models? Faster preparation may require more memory, battery and heat. You can switch back to Reliable.')){ev.target.value=api().queueStatus().prepMode;return;}
  try{api().setPrepMode(v);}catch(err){window.StewardBridge?.notice?.(err.message);}
 });
 panel.querySelector('[data-queue-wake]').addEventListener('change',e=>api()?.setKeepAwake(e.target.checked));
 window.addEventListener('steward:whole-audio',render);render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountQueue,{once:true});else mountQueue();
window.StewardSavedAudioUI=Object.freeze({mount,manageBook,promptCompletedBook,coversBook});
})();
