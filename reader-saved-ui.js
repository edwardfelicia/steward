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
 host.innerHTML='<h3>Save narration for later</h3><p class="reader-help">Prepare once, then listen without generating it again. Saved audio is local by default; private Drive archives are optional.</p>'+
 (kind==='book'?'<div data-whole-card hidden class="reader-whole-card"><strong>Whole book</strong><p class="reader-help">Prepare every readable EPUB section, not only your planned reading. Steward checks storage first and saves each generated segment. Close the reader or continue using Steward while it prepares.</p><label class="whole-voice-choice">Narration voice <select data-whole-voice aria-label="Whole-book narration voice"></select></label><div class="reader-secondary-actions"><button type="button" data-saved="whole">Prepare whole book</button><button type="button" data-saved="whole-listen-voice" hidden>Use this voice for listening</button><button type="button" data-saved="whole-pause" hidden>Pause preparation</button><button type="button" data-saved="whole-cancel" hidden>Cancel preparation</button><button type="button" data-saved="whole-minimize" hidden>Close reader &amp; continue</button></div><progress data-whole-progress max="100" value="0" hidden aria-label="Whole book preparation progress"></progress><p data-whole-status class="reader-help" role="status" aria-live="polite"></p><button type="button" data-saved="delete-book" hidden>Delete this book’s saved audio</button></div>':'')+
 '<strong>Current reading</strong>'+
 '<div class="reader-secondary-actions"><button type="button" data-saved="save">Prepare &amp; save on this device</button><button type="button" data-saved="cancel" hidden>Cancel save</button></div><details class="reader-advanced" data-transfer-narration><summary>Transfer narration between devices</summary><div class="reader-secondary-actions"><button type="button" data-saved="export" disabled>Export saved narration</button><button type="button" data-saved="import">Import narration file</button></div></details>'+
 '<input type="file" data-saved-file accept=".steward-audio,application/octet-stream" hidden><p class="reader-help" data-saved-status role="status" aria-live="polite"></p><progress data-saved-progress max="100" value="0" hidden aria-label="Save narration progress" style="width:100%"></progress><p class="reader-help" data-saved-detail hidden></p><button type="button" data-ra="saved-voice-help" data-saved-voice-help hidden>Choose or download a natural voice</button>'+
 '<details data-saved-library><summary>Saved audio on this device</summary><p class="reader-help" data-saved-usage></p><label>Audio storage limit <select data-saved-limit aria-label="Saved audio storage limit"><option value="128">128 MiB</option><option value="256">256 MiB (default)</option><option value="512">512 MiB</option><option value="1024">1 GiB</option><option value="2048">2 GiB</option><option value="4096">4 GiB</option></select></label><div data-saved-items></div><button type="button" data-saved="more" hidden>Show more recordings</button><button type="button" data-saved="refresh">Refresh saved audio</button></details>'+
 '<p class="reader-help">Local saved narration is not encrypted by private sync. Optional Drive archives are encrypted with your private-sync key before upload. Use a trusted device. Signing out hides account recordings; account deletion removes them on this device. Exported files contain audible source content: keep them private. Browser storage can be removed, so export anything important.</p>';
 target.prepend(host);
 const badge=document.createElement('span');badge.className='reader-saved-badge';badge.hidden=true;badge.textContent='Audio ready';
 controls.querySelector('.reader-audio-bar').after(badge);
 const $=s=>host.querySelector(s),button=k=>$('[data-saved="'+k+'"]');
 let revision=0,lookupRun=0,record=null,cloudMatch=null,doc=null,voice='',pending=null,busy=false,ownerEpoch=store.status().epoch;
 let oldVoice=audio.snapshot().voice?.key||'',writing=false,startingSave=false,visibleCount=30,statusPinned=false,saveFailed=false,verifiedId='';
 let wholeVoice='',wholeBook='',wholeEpoch=-1,wholeOptions='';
 const message=text=>{if($('[data-saved-status]').textContent!==text)$('[data-saved-status]').textContent=text;};
 function detail(text){const el=$('[data-saved-detail]');el.hidden=!text;if(el.textContent!==text)el.textContent=text;}
 function saveProgress(request,value,text){
  if(pending!==request)return;const progress=$('[data-saved-progress]');
  progress.hidden=false;progress.value=Math.max(0,Math.min(100,value));
  detail(text);window.StewardActivity?.progress(request.task,progress.value);
 }
 function cancel(title,body){
  const request=pending;revision++;pending=null;busy=false;writing=false;button('cancel').hidden=true;
  $('[data-saved-progress]').hidden=true;
  if(request)window.StewardActivity?.finish(request.task,title,body,'activity');
 }
 function endSave(request,error,bytes){
  if(pending!==request)return;
  pending=null;busy=writing=false;statusPinned=true;saveFailed=!!error;
  const progress=$('[data-saved-progress]');progress.hidden=!!error;progress.value=error?0:100;
  if(error){
   const reason=error.message||String(error);
   if(/damaged|missing|invalid narration|does not match/i.test(reason)&&record){verifiedId='';message(reason+' Remove only this damaged recording from Saved audio on this device, then retry.');}
   else message(reason+' Tap Retry save when ready.');
   detail('Earlier recordings are kept. Unfinished audio may still be available in this reading.');
   window.StewardActivity?.finish(request.task,'Narration save needs attention','Open the same reading and retry from Saved audio. Existing recordings are kept.','activity');
  }else{
   message('Saved and verified on this device. Listen works offline with this matching reading.');
   detail(size(bytes)+' stored · verified audio · no playback or completion started');
   window.StewardActivity?.progress(request.task,100);
   window.StewardActivity?.finish(request.task,'Narration saved','Verified narration is ready for offline listening.','activity');
  }
  controlsState();void lookup();
 }
 function currentDoc(){try{const source=getSource();return source?audio.prepare(source):null;}catch{return null;}}
 const drive=window.StewardDriveArchive,driveBox=document.createElement('details');driveBox.className='reader-advanced';
 driveBox.innerHTML='<summary>Private Drive audio</summary><p class="reader-help" data-drive-status role="status"></p><button type="button" data-drive-settings>Storage &amp; sync</button><div class="reader-secondary-actions"><button type="button" data-drive-fetch hidden>Download this reading</button><button type="button" data-drive-trash hidden>Trash this reading’s Drive archive</button></div><button type="button" data-drive-retry hidden>Retry archive</button><p class="reader-help">Connection and automatic backup settings are managed in Account &amp; sync. Local deletion never removes cloud copies.</p>';
 host.append(driveBox);
 const ds=s=>driveBox.querySelector(s);
 function driveView(){
  const s=drive?.status();if(!s)return;
  ds('[data-drive-status]').textContent=s.connected?'Private Drive connected.':s.previouslyVerified?'Reconnect in Account & sync when needed.':'Connect Drive in Account & sync.';
  ds('[data-drive-retry]').hidden=!s.connected||!s.paused;
  ds('[data-drive-trash]').hidden=!s.connected||!doc||!voice;ds('[data-drive-trash]').disabled=busy;ds('[data-drive-fetch]').hidden=!s.connected||!doc||!voice||!!record;ds('[data-drive-fetch]').disabled=busy;
 }
 ds('[data-drive-settings]').onclick=()=>{controls.closest('dialog')?.close();window.StewardLocalReader?.close?.();if(kind==='bible')window.StewardBible?.leavePage?.();document.querySelector('[data-tab="storage"]')?.click();};
 ds('[data-drive-fetch]').onclick=async()=>{
  if(busy||!doc||!voice)return;const selected=doc,selectedVoice=voice,n=++revision;busy=true;controlsState();message('Checking Drive for the exact reading...');
  try{const result=await drive.restore(selected,selectedVoice,()=>n===revision);
   if(n===revision)message(result?'Downloaded and verified. Audio ready for offline listening.':'No matching Drive archive yet. Prepare on the other device first.');
  }catch(err){if(n===revision)message(err.message);}finally{if(n===revision){busy=false;controlsState();void lookup();}}
 };
 ds('[data-drive-retry]').onclick=()=>drive.retry();
 ds('[data-drive-trash]').onclick=async()=>{try{await drive.trashReading(doc,voice,(count,bytes)=>window.confirm('Move '+count+' matching narration archive(s) ('+size(bytes)+') to Google Drive Trash? This will turn off automatic archiving. Local audio, book and progress stay.'));}catch(e){message(e.message);}driveView();};
 let lastCatalog=-1;drive?.subscribe(()=>{driveView();const v=drive.status().catalogVersion;if(v!==lastCatalog){lastCatalog=v;void lookup();}});window.addEventListener('steward:voices',driveView);
 function controlsState(){
  driveView();
  const ready=store.status().available;
  button('save').disabled=busy||!doc||!voice||!ready;
  button('save').textContent=busy&&pending?(writing?'Verifying save…':pending.phase==='checking'?'Checking storage…':'Preparing narration…'):saveFailed?'Retry save':record?'Verify saved narration':'Prepare & save on this device';
  button('import').disabled=busy||!doc||!ready;
  button('export').disabled=busy||!record||!ready;
  button('cancel').hidden=!pending||writing;
  $('[data-saved-voice-help]').hidden=!doc||!!voice;
  badge.hidden=!record&&!cloudMatch;badge.textContent=record?(verifiedId===record.id?'Audio verified - ':'Saved audio - ')+voiceName(record.voice):cloudMatch?'Drive audio available - '+voiceName(voice):'';
  wholeUI();
 }
 function wholeUI(){
  if(kind!=='book')return;
  const api=window.StewardLocalReader,base=api?.wholeStatus?.()||{},bookId=doc?.catalog?.bookId;
  const active=!!(bookId&&base.available&&base.bookId===bookId);
  $('[data-whole-card]').hidden=!active;if(!active)return;
  const installed=window.StewardNeuralSpeech?.voices?.()||[],existing=api.wholeJobs?.()||[],options=new Map();
  for(const v of installed)if(v.voiceURI?.startsWith('kokoro:'))options.set(v.voiceURI.slice(7),{name:v.name+' · '+(v.lang==='en-GB'?'UK':'US'),installed:true});
  for(const j of existing)if(!options.has(j.voice))options.set(j.voice,{name:voiceName(j.voice)+' · saved task',installed:false});
  const epoch=store.status().epoch;
  if(wholeBook!==bookId||wholeEpoch!==epoch){wholeBook=bookId;wholeEpoch=epoch;wholeVoice=existing.find(j=>['preparing','queued'].includes(j.state))?.voice||existing.find(j=>j.state==='ready')?.voice||voice||'';wholeOptions='';}
  if(!options.has(wholeVoice))wholeVoice=options.has(voice)?voice:options.keys().next().value||'';
  const select=$('[data-whole-voice]'),signature=JSON.stringify([...options]);
  if(signature!==wholeOptions){
   const entries=[...options].map(([id,v])=>{const op=document.createElement('option');op.value=id;op.textContent=v.name;return op;});
   if(!entries.length){const op=document.createElement('option');op.value='';op.textContent='No natural voices installed';entries.push(op);}
   select.replaceChildren(...entries);wholeOptions=signature;
  }
  if(select.value!==wholeVoice)select.value=wholeVoice;
  const state=api.wholeStatus(wholeVoice),running=['scanning','preparing','queued'].includes(state.state),scanning=api.queueStatus?.().scanning;
  select.disabled=busy||!options.size||!!scanning;
  button('whole').disabled=busy||running||!!scanning||!options.get(wholeVoice)?.installed||!store.status().available;
  button('whole').textContent=state.state==='paused'?'Resume preparation':state.state==='ready'?'Check whole-book audio':'Prepare whole book';
  const listen=button('whole-listen-voice'),canListen=audio.voices().some(v=>v.voiceURI==='kokoro:'+wholeVoice);
  listen.hidden=!wholeVoice||wholeVoice===voice||!canListen;listen.disabled=busy;
  button('whole-pause').hidden=!running||!state.key;button('whole-cancel').hidden=!state.key||(!running&&state.state!=='paused');button('whole-minimize').hidden=!state.key||!running;
  const progress=$('[data-whole-progress]'),pct=jobPercent(state);progress.hidden=pct===null;if(pct!==null)progress.value=pct;
  const description=state.message||(options.size?'Choose a voice, then prepare this book. Each voice has its own saved audio.':'Download natural voices in Playback to prepare a whole book.');
  $('[data-whole-status]').textContent=(pct!==null?pct+'% prepared on this device · ':'')+description;
  const summary=store.bookSummary(bookId);
  button('delete-book').hidden=!summary.count;button('delete-book').disabled=busy||running;
  button('delete-book').textContent='Delete this book’s audio ('+size(summary.bytes)+')';
  if(running){button('save').disabled=true;button('import').disabled=true;button('export').disabled=true;}
 }
 window.addEventListener('steward:whole-audio',controlsState);
 window.addEventListener('steward:voices',wholeUI);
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
  try{const r=await store.lookup(doc,voice);if(n!==lookupRun)return;record=r;if(!r&&drive?.status().connected){const match=await drive.matching(doc,voice);if(n!==lookupRun)return;cloudMatch=match;}controlsState();if(r&&!busy&&!statusPinned){message('Saved narration on this device. Listen checks the matching audio; Verify saved narration checks it now.');detail(size(r.bytes)+' stored · '+voiceName(r.voice));}else if(cloudMatch&&!busy&&!statusPinned)message('A matching encrypted Drive archive is available. Listen downloads it, or choose Download this reading for offline use.');}
  catch(e){if(n===lookupRun&&!busy&&!statusPinned)message(e.message);}
 }
 function refresh(){
  const next=currentDoc(),key=audio.snapshot().voice?.key||'';
  // Same-reading UI refreshes must not cancel a save or hide its progress.
  if(pending&&next?.key===pending.key&&key===pending.voiceKey&&store.status().epoch===ownerEpoch){doc=next;controlsState();return;}
  cancel();statusPinned=saveFailed=false;verifiedId='';detail('');doc=next;voice=key.startsWith('kokoro:')?key.split('|')[0].slice(7):'';oldVoice=key;
  message(!doc?'Open Bible text or an EPUB portion to save or import its narration.':!store.status().available?'Saved audio storage is unavailable until this account finishes starting.':!voice?'Saving requires a natural voice. Choose or download one in Playback, or import a matching narration file.':'Save a reading, import a matching file, or listen to an available Drive archive. Ordinary unsaved listening remains temporary.');
  library();void lookup();
 }
 async function finishSave(){
  if(!pending||writing)return;
  const request=pending,prepared=buffer.preparedData();
  if(!prepared||prepared.doc.key!==request.key||prepared.voice!==request.voice){endSave(request,Error('Preparation did not produce a complete matching recording.'));return;}
  writing=true;request.phase='writing';message('Saving narration and checking stored audio…');saveProgress(request,96,'All sections prepared · writing and verifying local storage');controlsState();
  try{
   const saved=await store.save(prepared,()=>pending===request&&revision===request.revision);
   if(pending!==request)return;
   const verified=await store.load(request.doc,request.voice);
   if(pending!==request)return;
   if(!verified||!verified.bytes)throw Error('The recording was written but could not be verified. Check saved audio storage.');
   verifiedId=saved.id;endSave(request,null,verified.bytes);
  }catch(e){endSave(request,e);}
 }
 function observe(s){
  const key=s.voice?.key||'';
  if(key!==oldVoice){refresh();return;}
  if(!pending||startingSave||pending.phase==='checking')return;
  const request=pending;
  if(s.owner!==kind||s.id!==request.id||key!==request.voiceKey){endSave(request,Error('Save interrupted because the reading or voice changed.'));return;}
  if(writing)return;
  if(s.state==='error'){endSave(request,Error(s.message||'Narration preparation failed.'));return;}
  if(!['preparing','ready'].includes(s.state)){endSave(request,Error('Save paused or interrupted. Keep Steward and this reading open while preparing.'));return;}
  if(s.state==='ready'&&s.buffer?.prepared){void finishSave();return;}
  const prepared=Math.max(0,Math.min(100,s.buffer?.progress||0)),bytes=s.buffer?.bytes||0;
  message(s.buffer?.restoring?(s.message||'Checking for existing narration…'):'Preparing narration · '+prepared+'%');
  saveProgress(request,Math.round(prepared*.94),size(bytes)+' prepared so far · keep this reading open');
 }
 audio.subscribe(observe);
 $('[data-saved-library]').addEventListener('toggle',library);
 store.subscribe(()=>{
  const e=store.status().epoch;
  if(ownerEpoch!==e){cancel();ownerEpoch=e;refresh();}else{library();void lookup();}
 });
 host.addEventListener('change',async e=>{
  if(e.target.matches('[data-whole-voice]')){wholeVoice=e.target.value;wholeUI();return;}
  if(e.target.matches('[data-saved-limit]')){try{store.setLimit(Number(e.target.value));message('Storage limit updated. Existing recordings are never deleted automatically.');}catch(err){message(err.message);}return;}
  if(!e.target.matches('[data-saved-file]'))return;
  const file=e.target.files?.[0];e.target.value='';if(!file||!doc)return;
  const wantedDoc=doc,n=++revision;busy=true;statusPinned=saveFailed=false;$('[data-saved-progress]').hidden=true;detail('');controlsState();message('Checking the narration file and matching it to this reading...');
  try{
   const r=await store.importFile(file,wantedDoc,m=>window.confirm('Import '+voiceName(m.voice)+' narration ('+size(m.bytes)+') for this exact reading? It is saved on this device and will select this voice. If you enabled automatic Drive archives, it may also be encrypted and uploaded. Import audio for your personal use.'),()=>revision===n);
   if(revision!==n)return;busy=false;
   if(r){audio.stop();audio.setPreferences({voice:'kokoro:'+r.voice+'|'+(r.voice[0]==='a'?'en-US':'en-GB')});refresh();message('Imported. Audio ready; no natural-voice model download is needed to play this saved reading.');}
   else message('Import cancelled. Existing audio and progress are unchanged.');
  }catch(err){if(revision===n){busy=false;message(err.message);}}controlsState();
 });
 host.addEventListener('click',async e=>{
  const del=e.target.closest('[data-saved-delete]');
  if(del){const r=store.list().find(x=>x.id===del.dataset.savedDelete);if(r&&window.confirm('Delete saved narration for '+r.label+'? Your original book, notes and reading progress stay. Automatic receiving of audio for this book pauses on this device.')){
   try{if(r.context?.bookId)await window.StewardLocalReader?.pauseBookQueue?.(r.context.bookId);await store.remove(r.id);if(verifiedId===r.id)verifiedId='';statusPinned=true;saveFailed=false;$('[data-saved-progress]').hidden=true;detail('');message('Saved audio removed. Original files and progress are unchanged.');}catch(err){message(err.message);}}return;}
  const action=e.target.closest('[data-saved]')?.dataset.saved;
  if(action==='more'){visibleCount+=30;library();return;}
  if(action==='refresh'){await store.refresh();refresh();return;}
  if(action==='whole'){try{await window.StewardLocalReader.prepareWhole(wholeVoice);}catch(err){$('[data-whole-status]').textContent=err.message;}return;}
  if(action==='whole-listen-voice'){const v=audio.voices().find(v=>v.voiceURI==='kokoro:'+wholeVoice);if(v){audio.setPreferences({voice:audio.voiceKey(v)});wholeUI();}return;}
  if(action==='whole-pause'){window.StewardLocalReader.pauseWhole(wholeVoice);return;}
  if(action==='whole-cancel'){await window.StewardLocalReader.cancelWhole(wholeVoice);return;}
  if(action==='whole-minimize'){window.StewardLocalReader.close();return;}
  if(action==='delete-book'){if(doc?.catalog?.bookId)manageBook(doc.catalog.bookId);return;}
  if(action==='import'){$('[data-saved-file]').click();return;}
  if(action==='cancel'){if(writing)return;cancel('Narration save cancelled','Completed temporary audio may still be available in this reading.');audio.pause('Save preparation cancelled.');statusPinned=saveFailed=true;message('Save cancelled. Tap Retry save to reuse any temporary audio in this reading.');detail('Existing saved audio was kept.');controlsState();return;}
  if(action==='save'){
   if(!doc||!voice||busy)return;
   if(!record&&!window.confirm('Prepare and save this displayed reading as audio on this device? It can contain copyrighted source content. Use your personal copy, keep it private, and use a trusted device. Up to 64 MiB per reading. It stays local unless you enabled automatic private Drive archives.'))return;
   const source=getSource(),n=++revision;
   const request={revision:n,key:doc.key,id:doc.id,doc,voice,voiceKey:audio.snapshot().voice.key,phase:'checking',task:window.StewardActivity?.start('Saving narration for offline listening','activity')};
   pending=request;busy=true;statusPinned=saveFailed=false;
   controlsState();message('Checking available storage and existing narration…');saveProgress(request,0,'Checking exact reading and selected voice');
   // This permission is advisory. Denial never prevents ordinary best-effort storage.
   try{navigator.storage?.persist?.().catch(()=>{});}catch{}
   try{
    await store.descriptor(request.doc);
    if(pending!==request)return;
    const existing=await store.load(request.doc,request.voice);
    if(pending!==request)return;
    if(existing){const meta=await store.lookup(request.doc,request.voice);if(pending!==request)return;verifiedId=meta?.id||'';endSave(request,null,existing.bytes);return;}
    const available=await store.space();
    if(pending!==request)return;
    if(available.available<48)throw Error('Saved audio storage is full. Increase the limit or free storage in Saved audio on this device.');
    const estimated=Math.min(64*1048576,Math.max(48,request.doc.words.length*16000));
    if(available.available<estimated&&!window.confirm('Approximately '+size(estimated)+' may be needed for this reading; '+size(available.available)+' is available. Try anyway? Existing saved audio will be kept.')){
     cancel();statusPinned=saveFailed=true;message('Save not started. Free storage or choose a shorter reading.');detail(size(available.available)+' available');controlsState();return;
    }
    request.phase='preparing';
    message('Preparing narration to save. Keep this reading open. You can cancel.');
    saveProgress(request,0,size(available.available)+' available · estimated audio '+size(estimated));
    controlsState();startingSave=true;try{audio.prepareReading(source);}finally{startingSave=false;}observe(audio.snapshot());
   }catch(error){endSave(request,error);}
   return;
  }
  if(action==='export'){
   if(!record||!doc||busy)return;
   if(!window.confirm('Export this narration as a private .steward-audio file? It contains audible book/Bible content. Transfer only for your personal use; this action does not send it anywhere.'))return;
   const n=++revision;busy=true;$('[data-saved-progress]').hidden=true;detail('');controlsState();message('Preparing your saved narration file...');
   try{const file=await store.exportFile(doc,voice);if(revision!==n)return;
    const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download='steward-'+voice+'-'+record.source.slice(0,12)+'.steward-audio';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    busy=false;statusPinned=true;message('Download requested. Check your browser Downloads or Files for the .steward-audio file.');detail(size(file.size)+' export package · the browser controls the final download location.');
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

function matchingBookJobs(book){
 const outline=book?.plan?.outlineId||'',unitMode=!!outline;
 const rows=(window.StewardLocalReader?.queueStatus?.().jobs||[]).filter(j=>j.bookId===book?.id&&j.useUnits===unitMode&&j.outlineId===(unitMode?outline:''));
 const byVoice=new Map();for(const j of rows.sort((a,b)=>b.createdAt-a.createdAt))if(!byVoice.has(j.voice))byVoice.set(j.voice,j);
 return [...byVoice.values()];
}
function bookAudioState(id){
 const book=window.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);if(!book)return null;
 const rows=matchingBookJobs(book);
 return book.narrationVoice?rows.find(j=>j.voice===book.narrationVoice)||null:rows.find(j=>j.state==='ready')||rows.find(j=>['preparing','queued'].includes(j.state))||rows[0]||null;
}
// One voice inventory for the prominent book card and the existing review dialog.
// Choosing or previewing a draft voice does not start preparation, change saved
// audio, or persist a new per-book preference before explicit confirmation.
function bookVoiceChoices(book){
 const rows=matchingBookJobs(book),voices=new Map();
 const engine=window.StewardNeuralSpeech,installed=engine?.voices?.()||[];
 for(const v of engine?.previewVoices?.()||installed)if(v.voiceURI.startsWith('kokoro:'))voices.set(v.voiceURI.slice(7),{...v,installed:installed.some(x=>x.voiceURI===v.voiceURI),sample:true});
 for(const j of rows)if(!voices.has(j.voice))voices.set(j.voice,{name:voiceName(j.voice),lang:j.voice[0]==='a'?'en-US':'en-GB',voiceURI:'kokoro:'+j.voice,installed:false});
 return {rows,voices};
}
function defaultBookVoice(book,voices,wanted){
 for(const v of [wanted,book.narrationVoice,bookAudioState(book.id)?.voice,'am_michael'])if(voices.has(v))return v;
 return voices.keys().next().value||'';
}
function voiceOptions(select,voices,rows){
 const signature=JSON.stringify([...voices].map(([k,v])=>[k,v.name,v.lang,v.installed,rows.find(j=>j.voice===k)?.state]));
 if(select.dataset.voiceSignature===signature)return;
 const nodes=[];
 for(const [key,v] of voices){const opt=document.createElement('option'),job=rows.find(j=>j.voice===key);opt.value=key;opt.textContent=v.name+' ('+v.lang+')'+(job?.state==='ready'?' — ready':job?.state==='paused'?' — saved progress':'');nodes.push(opt);}
 if(!nodes.length){const opt=document.createElement('option');opt.value='';opt.textContent='Download natural voices';nodes.push(opt);}
 select.dataset.voiceSignature=signature;select.replaceChildren(...nodes);
}
const frontOwner='book-voice-preview';
let frontDraft=null,frontNotice='',frontAudioSignature='',stoppingFront=false;
function stopFrontPreview(){const a=window.StewardReaderAudio;if(stoppingFront||a?.snapshot().owner!==frontOwner)return;stoppingFront=true;try{a.stopOwner(frontOwner);}finally{stoppingFront=false;}}
function frontVoiceCard(){
 const card=document.querySelector('[data-book-voice-card]'),book=window.StewardBridge?.snapshot?.().books?.find(b=>b.id===card?.dataset.bookVoiceCard),epoch=store.status().epoch;
 const a=window.StewardReaderAudio,engine=window.StewardNeuralSpeech;
 if(!card||!book||!a){frontDraft=null;frontNotice='';stopFrontPreview();return;}
 if(frontDraft?.id!==book.id||frontDraft.epoch!==epoch){frontDraft={id:book.id,epoch,saved:book.narrationVoice,voice:book.narrationVoice||bookAudioState(book.id)?.voice||''};frontNotice='';stopFrontPreview();}
 if(frontDraft.saved!==book.narrationVoice){frontDraft.saved=book.narrationVoice;if(book.narrationVoice)frontDraft.voice=book.narrationVoice;}
 const select=card.querySelector('[data-book-voice-picker]'),preview=card.querySelector('[data-book-voice-preview]'),prepare=card.querySelector('[data-book-audiobook]'),download=card.querySelector('[data-book-voice-download]'),status=card.querySelector('[data-book-voice-status]');
 const {rows,voices}=bookVoiceChoices(book);frontDraft.voice=defaultBookVoice(book,voices,frontDraft.voice);
 const wanted=frontDraft.voice,choice=voices.get(wanted),job=rows.find(j=>j.voice===wanted),ready=job?.state==='ready',running=['queued','preparing'].includes(job?.state),pct=jobPercent(job||{});
 voiceOptions(select,voices,rows);select.value=wanted;select.disabled=!voices.size;
 const snap=a.snapshot(),previewing=snap.owner===frontOwner&&['playing','buffering','preparing','paused'].includes(snap.state),otherActive=snap.owner!==frontOwner&&!!snap.owner&&!snap.preview&&['playing','buffering','preparing'].includes(snap.state);
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 preview.disabled=!choice?.sample||otherActive;text(preview,previewing?'Stop preview':'Preview voice');
 prepare.hidden=false;prepare.disabled=!wanted||(!choice?.installed&&!ready&&!running)||(ready&&!a.voices().some(v=>v.voiceURI==='kokoro:'+wanted));
 text(prepare,ready?'Use this voice':running?'Review preparation':job?.state==='paused'?'Resume audiobook':'Prepare audiobook');
 const pack=engine?.status?.();download.hidden=!!choice?.installed||!!ready;download.disabled=!!pack?.installing||!engine?.supported;text(download,pack?.installing?'Downloading voices…':'Download natural voices');
 const summary=pack?.installing?(pack.notice||'Downloading natural voices…'):frontNotice||(previewing?(snap.state==='buffering'?'Loading voice preview… The first preview may take longer.':'Previewing the selected voice.'):otherActive?'Stop current playback before previewing another voice.':ready?'Audio ready for this voice.':running?'Preparation '+(pct===null?'in progress':pct+'% complete')+'.':job?.state==='paused'?'Saved preparation can resume.':choice?.installed?'Preview the voice, then prepare audio. Existing saved voices are kept.':'Preview voices now. Download the natural voice pack once when you are ready to prepare audio.');
 text(status,summary);
 select.onchange=()=>{frontNotice='';frontDraft.voice=select.value;stopFrontPreview();frontVoiceCard();};
 preview.onclick=()=>{const current=a.snapshot();if(current.owner===frontOwner&&['playing','buffering','preparing','paused'].includes(current.state)){frontNotice='';stopFrontPreview();frontVoiceCard();return;}const v=window.StewardNeuralSpeech?.previewVoices?.().find(v=>v.voiceURI==='kokoro:'+frontDraft?.voice);if(!v||!card.isConnected)return;frontNotice='';a.preview(frontOwner,a.voiceKey(v));frontVoiceCard();};
 download.onclick=()=>{frontNotice='';stopFrontPreview();void engine?.install?.();};
}
let audiobookDialog=null;
function openAudiobook(id,requestedVoice){
 if(audiobookDialog?.open)return;
 stopFrontPreview();
 const book=window.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);if(!book||book.type!=='epub')return;
 const audio=window.StewardReaderAudio,engine=window.StewardNeuralSpeech,reader=window.StewardLocalReader,epoch=store.status().epoch;
 const dialog=document.createElement('dialog');audiobookDialog=dialog;dialog.className='modal audiobook-dialog';dialog.setAttribute('aria-labelledby','audiobook-title');
 dialog.innerHTML='<header class="audiobook-head"><h2 id="audiobook-title">Prepare audiobook</h2><button type="button" class="btn text" data-audiobook-close>Done</button></header><p class="audiobook-book"></p><label class="audiobook-voice">Narration voice<select aria-label="Audiobook narration voice" data-audiobook-voice></select></label><button type="button" class="btn text" data-audiobook-preview>Preview voice</button><div class="audiobook-review" data-audiobook-review role="status" aria-live="polite"></div><button type="button" class="btn secondary" data-audiobook-download hidden>Download natural voices</button><div class="audiobook-actions"><button type="button" class="btn secondary" data-audiobook-cancel hidden>Back</button><button type="button" class="btn primary" data-audiobook-prepare>Prepare audiobook</button></div><details class="quiet-gear audiobook-advanced"><summary>About preparation &amp; storage</summary><p class="reader-help">Audio is prepared locally and reused for this book and voice. Speed, volume, sleep timer and appearance can be changed while listening. A new voice or edition may need different audio. Saved checkpoints resume when Steward reopens; the browser may pause work when hidden or closed. Local audio is not encrypted. Optional private Drive backup is encrypted; no book text is uploaded for synthesis.</p><button type="button" class="btn text" data-audiobook-manage>Manage saved book audio</button><label>Audio storage allowance <select data-audiobook-limit aria-label="Audio storage allowance"><option value="128">128 MiB</option><option value="256">256 MiB</option><option value="512">512 MiB</option><option value="1024">1 GiB</option><option value="2048">2 GiB</option><option value="4096">4 GiB</option></select></label></details>';
 const $=sel=>dialog.querySelector(sel),select=$('[data-audiobook-voice]'),status=$('[data-audiobook-review]'),primary=$('[data-audiobook-prepare]'),back=$('[data-audiobook-cancel]'),preview=$('[data-audiobook-preview]'),download=$('[data-audiobook-download]'),limit=$('[data-audiobook-limit]');
 $('.audiobook-book').textContent=book.title;
 const current=()=>window.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);
 const valid=()=>dialog.open&&store.status().epoch===epoch&&!!current();
 let phase='choose',approval=null,wanted=requestedVoice||book.narrationVoice||bookAudioState(id)?.voice||'',previewing=false;
 function stopPreview(){if(audio.snapshot().owner==='audiobook-preview')audio.stopOwner('audiobook-preview');previewing=false;}
 function setMessage(text){status.textContent=text;}
 function refresh(){
  if(!valid()){if(dialog.open)dialog.close();return;}
  if(phase!=='choose')return;
  const b=current(),{rows,voices}=bookVoiceChoices(b);
  wanted=defaultBookVoice(b,voices,wanted);voiceOptions(select,voices,rows);
  select.value=wanted;select.disabled=!voices.size;
  const job=rows.find(j=>j.voice===wanted),choice=voices.get(wanted),pct=jobPercent(job||{}),ready=job?.state==='ready',running=['preparing','queued'].includes(job?.state);
  const canPlay=audio.voices().some(v=>v.voiceURI==='kokoro:'+wanted);
  preview.disabled=!choice?.sample;preview.textContent=previewing?'Stop preview':'Preview voice';
  const pack=engine?.status?.();
  download.hidden=!!choice?.installed||ready;download.disabled=!!pack?.installing||!engine?.supported;
  download.textContent=pack?.installing?'Downloading voices…':'Download natural voices';
  primary.disabled=!wanted||(!ready&&!running&&!choice?.installed)||ready&&!canPlay;
  primary.textContent=ready?'Use this voice':running?'Keep this voice':job?.state==='paused'?'Resume preparation':'Prepare audiobook';
  back.hidden=true;
  limit.value=String(Math.round(store.limit()/1048576));
  setMessage(ready?'Audio ready on this device. Listen without preparing again.':running?'Preparing '+(pct===null?'audio':pct+'%')+'. You can close this card.':job?.state==='paused'?(pct===null?'Preparation needs a check.':pct+'% prepared. Saved work is kept.'):'Choose a voice. Steward will check saved audio and storage before starting.');
  if(pack?.installing)setMessage(pack.notice||'Downloading natural voices…');
 }
 function close(){stopPreview();if(approval){const finish=approval;approval=null;finish(false);}if(dialog.open)dialog.close();}
 const onVoice=()=>refresh(),onOwner=()=>{if(!valid())close();else refresh();};
 const unsubscribe=audio.subscribe(s=>{if(previewing&&s.owner==='audiobook-preview'&&['ended','error'].includes(s.state)){previewing=false;preview.textContent='Preview voice';if(s.state==='error')setMessage(s.message);}});
 dialog.addEventListener('close',()=>{unsubscribe();stopPreview();if(approval){const finish=approval;approval=null;finish(false);}window.removeEventListener('steward:voices',onVoice);window.removeEventListener('steward:whole-audio',onVoice);window.removeEventListener('steward:saved-audio',onOwner);dialog.remove();if(audiobookDialog===dialog)audiobookDialog=null;});
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 $('[data-audiobook-close]').onclick=close;
 select.onchange=()=>{stopPreview();wanted=select.value;refresh();};
 preview.onclick=()=>{if(previewing){stopPreview();refresh();return;}const v=engine?.previewVoices?.().find(v=>v.voiceURI==='kokoro:'+wanted);if(!v)return;previewing=true;audio.preview('audiobook-preview',audio.voiceKey(v));preview.textContent='Stop preview';};
 download.onclick=()=>{stopPreview();void engine?.install?.();};
 limit.onchange=()=>{try{store.setLimit(Number(limit.value));}catch(e){setMessage(e.message);}};
 $('[data-audiobook-manage]').onclick=()=>{close();manageBook(id);};
 back.onclick=()=>{if(approval){const finish=approval;approval=null;phase='checking';back.hidden=true;primary.disabled=true;finish(false);}};
 primary.onclick=async()=>{
  if(!valid())return;
  if(phase==='review'&&approval){const finish=approval;approval=null;phase='checking';primary.disabled=true;back.hidden=true;setMessage('Saving preparation…');finish(true);return;}
  if(phase!=='choose')return;
  stopPreview();
  const voice=wanted,b=current(),job=matchingBookJobs(b).find(j=>j.voice===voice);
  if(job?.state==='ready'||['preparing','queued'].includes(job?.state)){window.StewardBooks?.rememberNarrationVoice(id,voice);window.StewardBooks?.closeAdmin?.();close();return;}
  phase='checking';primary.disabled=true;select.disabled=true;preview.disabled=true;download.hidden=true;setMessage('Checking saved audio and available storage…');
  try{
   const result=await reader.prepareBook(id,voice,{valid,review:info=>new Promise(resolve=>{
    if(!valid()){resolve(false);return;}
    phase='review';approval=resolve;primary.disabled=false;primary.textContent='Start preparation';back.hidden=false;
    const mb=n=>(n/1048576).toFixed(n>=104857600?0:1)+' MiB';
    setMessage(info.already+' of '+info.total+' portions already saved. Estimated additional audio: '+mb(info.estimate)+'. Available: '+mb(info.available)+'.'+(info.estimate>info.available?' Storage may run out; increase the allowance under About preparation & storage before starting.':'')+' Saved checkpoints are kept.');
   })});
   if(!valid())return;
   if(result?.state&&result.state!=='cancelled'){window.StewardBooks?.rememberNarrationVoice(id,voice);window.StewardBooks?.closeAdmin?.();close();return;}
   phase='choose';refresh();
  }catch(e){if(valid()){phase='choose';refresh();setMessage(e.message);}}
 };
 document.body.append(dialog);dialog.showModal();window.addEventListener('steward:voices',onVoice);window.addEventListener('steward:whole-audio',onVoice);window.addEventListener('steward:saved-audio',onOwner);refresh();
}
// One live local readiness view for library choices and the selected book.
function decorateReadiness(){
 frontVoiceCard();
 const jobs=window.StewardLocalReader?.queueStatus?.(),records=store.list(),books=window.StewardBridge?.snapshot?.().books||[];
 for(const button of document.querySelectorAll('[data-book-audiobook]')){
  const job=bookAudioState(button.dataset.bookAudiobook),pct=jobPercent(job||{});
  if(button.closest('[data-book-voice-card]'))continue;
  button.hidden=job?.state==='ready';
  const label=job?.state==='paused'?'Resume audiobook':['preparing','queued'].includes(job?.state)?'Preparing audiobook'+(pct===null?'':' · '+pct+'%'):'Prepare audiobook';
  if(button.textContent!==label)button.textContent=label;
 }
 for(const node of document.querySelectorAll('[data-book-audio-summary]')){
  const book=books.find(b=>b.id===node.dataset.bookAudioSummary),id=book?.id;
  if(!id||book.type!=='epub'){node.hidden=true;continue;}
  const outline=book.plan?.outlineId||'',unitMode=!!outline;
  const matching=(jobs?.jobs||[]).filter(j=>j.bookId===id&&j.useUnits===unitMode&&j.outlineId===(unitMode?outline:''));
  // Avoid mixing editions or different voices into a single misleading percentage.
  const byVoice=new Map();for(const j of matching.sort((a,b)=>b.createdAt-a.createdAt))if(!byVoice.has(j.voice))byVoice.set(j.voice,j);
  const scan=jobs?.scanning?.bookId===id?jobs.scanning:null;
  const rows=[...byVoice.values()].sort((a,b)=>({preparing:0,queued:1,paused:2,ready:3}[a.state]??4)-({preparing:0,queued:1,paused:2,ready:3}[b.state]??4));
  const count=records.filter(r=>r.kind==='book'&&r.context?.bookId===id).length;
  const label=j=>j.state==='ready'?'Ready':j.state==='preparing'?'Preparing':j.state==='queued'?'Queued':j.needsCheck?'Check again':'Paused';
  const preferred=book.narrationVoice||bookAudioState(id)?.voice;rows.sort((a,b)=>Number(b.voice===preferred)-Number(a.voice===preferred));
  const visibleRows=node.classList.contains('books-selected-audio')?1:3;
  const view=rows.slice(0,visibleRows).map(j=>({voice:j.voice,pct:jobPercent(j),label:label(j)}));
  const signature=JSON.stringify([view,rows.length,scan?.voice,count,store.status().available]);
  if(node.dataset.audioSignature===signature)continue;
  node.dataset.audioSignature=signature;node.replaceChildren();node.hidden=false;
  const heading=document.createElement('span');heading.className='books-audio-heading';heading.textContent='Narration · on this device';node.append(heading);
  for(const j of view){
   const item=document.createElement('span');item.className='books-audio-row';
   const caption=document.createElement('span');caption.textContent=voiceName(j.voice)+' · '+j.label;
   const value=document.createElement('strong');value.textContent=j.pct===null?'—':j.pct+'%';
   item.append(caption,value);node.append(item);
   if(j.pct!==null){const bar=document.createElement('progress');bar.max=100;bar.value=j.pct;bar.className='books-audio-meter';bar.setAttribute('aria-label',voiceName(j.voice)+' narration prepared');node.append(bar);}
  }
  if(scan){const p=document.createElement('small');p.textContent='Checking '+voiceName(scan.voice)+' storage…';node.append(p);}
  if(!view.length&&!scan){const p=document.createElement('small');p.textContent=!store.status().available?'Audio storage unavailable':count?count+' saved portions · whole-book readiness not checked':'Not prepared yet';node.append(p);}
  if(rows.length>view.length){const p=document.createElement('small');p.textContent='+'+(rows.length-view.length)+' more voices in audio settings';node.append(p);}
 }
}
const root=document.getElementById('books-root');if(root){new MutationObserver(()=>{decorateBooks();decorateReadiness();}).observe(root,{childList:true,subtree:true});}
store.subscribe(()=>{decorateBooks();decorateReadiness();});
window.addEventListener('steward:whole-audio',decorateReadiness);
window.addEventListener('steward:voices',frontVoiceCard);
window.addEventListener('steward:narration-owner',()=>{frontDraft=null;frontNotice='';stopFrontPreview();frontVoiceCard();});
window.StewardReaderAudio?.subscribe(s=>{
 const active=['playing','buffering','preparing','paused'].includes(s.state),signature=JSON.stringify([s.owner,active,s.state==='error',s.preview]);
 if(signature===frontAudioSignature)return;frontAudioSignature=signature;
 if(s.owner===frontOwner&&s.state==='error')frontNotice=s.message||'Voice preview unavailable.';
 frontVoiceCard();
});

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
 const p=document.createElement('p');p.textContent=(completion?'Delete saved narration for ':'Manage saved narration for ')+book.title+'? '+size(summary.bytes)+' in '+summary.count+' saved portions ('+summary.voices.map(voiceName).join(', ')+'). Your book, notes and reading progress stay. Any existing copies in Google Drive, exports or other devices are not removed. This does not confirm that every recording has been backed up; check your Drive archive before deleting your only local copy. Pending preparation and unfinished segment checkpoints for this book are also cancelled and removed. Automatic receiving of this book’s narration pauses on this device.';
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
function jobPercent(j){
 if(j.needsCheck)return null;
 if(j.state==='ready')return 100;
 const total=Number(j.total)||0,done=Math.max(0,Number(j.done)||0),segments=Number(j.segments)||0,segment=Math.max(0,Number(j.segment)||0);
 return total>0?Math.max(0,Math.min(99,Math.floor((done+(segments>0?Math.min(1,segment/segments):0))/total*100))):null;
}
function mountQueue(){
 if(document.getElementById('narration-queue'))return;
 const panel=document.createElement('details');panel.id='narration-queue';panel.className='narration-queue';panel.hidden=true;
 panel.innerHTML='<summary aria-label="Audio preparation tasks" title="Audio preparation tasks"><span class="narration-queue-ring" aria-hidden="true"><svg viewBox="0 0 44 44" focusable="false"><circle class="queue-ring-track" cx="22" cy="22" r="19"/><circle class="queue-ring-fill" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 22 22)"/></svg><span data-queue-percent>…</span></span><span data-queue-title>Audio preparation</span><span data-queue-overview></span></summary><section class="narration-queue-body"><p class="reader-help">Continue using Steward. If the browser suspends or closes the app, saved segments resume when you reopen it. Listening takes priority over preparation.</p><div data-queue-items></div><p class="reader-help" data-queue-scan hidden></p><details class="queue-preferences reader-advanced"><summary>Preparation settings</summary><label class="narration-queue-wake"><input type="checkbox" data-queue-wake> Keep screen awake while preparing (optional)</label><p class="reader-help" data-queue-wake-status></p><label>Preparation speed <select data-queue-prep><option value="auto">Automatic (desktop optimization)</option><option value="single">Reliable (one worker)</option><option value="dual">Faster CPU (two workers, experimental)</option></select></label><p class="reader-help" data-queue-prep-status></p></details><button type="button" data-queue-minimize>Minimize</button></section>';
 document.body.append(panel);
 const items=panel.querySelector('[data-queue-items]'),rows=new Map(),summary=panel.querySelector('summary'),ring=panel.querySelector('.queue-ring-fill'),percent=panel.querySelector('[data-queue-percent]');
 const api=()=>window.StewardLocalReader;
 function render(){
  const status=api()?.queueStatus?.();if(!status)return;
  const s={...status,jobs:status.jobs.filter(j=>!(j.dismissed&&j.state==='ready'))};
  panel.hidden=!s.available||(!s.jobs.length&&!s.scanning);if(panel.hidden){panel.open=false;items.replaceChildren();rows.clear();return;}
  const live=s.jobs.find(j=>j.state==='preparing'),queued=s.jobs.filter(j=>j.state==='queued').length;
  const candidate=live||(!s.scanning&&(s.jobs.find(j=>j.state==='queued')||s.jobs.find(j=>j.state==='paused')||s.jobs[0]));
  const state=candidate?.state||(s.scanning?'scanning':'queued'),value=candidate?jobPercent(candidate):null;
  panel.dataset.queueState=state;
  const label=state==='ready'?'Audio ready':state==='scanning'?'Checking storage':state==='paused'?'Paused':state==='queued'?'Queued':'Preparing audio';
  percent.textContent=state==='ready'?'✓':value===null?'…':value+'%';
  ring.setAttribute('stroke-dasharray',value===null?'0 100':value+' 100');
  const overview=label+(value!==null&&state!=='ready'?' · '+value+'%':'')+(s.jobs.length>1?' · '+s.jobs.length+' tasks':'');
  panel.querySelector('[data-queue-overview]').textContent=overview;
  summary.setAttribute('aria-label','Audio preparation: '+overview+'. Expand or collapse tasks.');
  summary.title='Audio preparation: '+overview;
  const seen=new Set();
  for(const j of s.jobs){
   seen.add(j.key);let row=rows.get(j.key);
   if(!row){row=document.createElement('div');row.className='narration-queue-item';row.dataset.job=j.key;
    row.innerHTML='<strong data-task-title></strong><p data-task-label class="reader-help"></p><progress max="100" value="0" aria-label="Audio preparation progress"></progress><p data-task-message class="reader-help"></p><div class="reader-secondary-actions"><button type="button" data-queue-action="pause">Pause</button><button type="button" data-queue-action="resume">Resume</button><button type="button" data-queue-action="cancel">Cancel</button></div>';
    rows.set(j.key,row);items.append(row);
   }
   row.querySelector('[data-task-title]').textContent=j.title;
   row.querySelector('[data-task-label]').textContent=voiceName(j.voice)+' • '+j.done+'/'+j.total+' portions'+(j.segments?' • '+j.segment+'/'+j.segments+' segments':'');
   const progress=row.querySelector('progress'),value=jobPercent(j);if(value===null)progress.removeAttribute('value');else progress.value=value;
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
  if(e.target.closest('[data-queue-minimize]')){panel.open=false;summary.focus();return;}
  const action=e.target.closest('[data-queue-action]')?.dataset.queueAction,key=e.target.closest('[data-job]')?.dataset.job;
  if(!key)return;
  const j=api().queueStatus().jobs.find(j=>j.key===key);
  if(action==='pause')void api().pauseJob(key);
  if(action==='resume')void api().resumeJob(key);
  if(action==='cancel'){if(j?.state==='ready')void api().dismissReady(key);else void api().cancelJob(key);}
 });
 panel.querySelector('[data-queue-prep]').addEventListener('change',ev=>{
  const v=ev.target.value;if(v==='dual'&&!window.confirm('Use up to two local CPU models? Faster preparation may require more memory, battery and heat. You can switch back to Reliable.')){ev.target.value=api().queueStatus().prepMode;return;}
  try{api().setPrepMode(v);}catch(err){window.StewardBridge?.notice?.(err.message);}
 });
 panel.querySelector('[data-queue-wake]').addEventListener('change',e=>api()?.setKeepAwake(e.target.checked));
 panel.addEventListener('toggle',()=>{if(!panel.open)panel.querySelector('.queue-preferences').open=false;});
 window.addEventListener('steward:whole-audio',render);render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountQueue,{once:true});else mountQueue();
window.StewardSavedAudioUI=Object.freeze({mount,manageBook,promptCompletedBook,coversBook,openAudiobook,bookAudioState,stopFrontPreview});
})();
