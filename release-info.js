/* Public version metadata. Never reads or exports personal account records. */
(function(){
"use strict";
const versionNode=document.getElementById("app-version");
const status=document.getElementById("release-check-status");
const list=document.getElementById("release-history-list");
const checkButton=document.getElementById("release-check");
const reloadButton=document.getElementById("release-reload");
if(!versionNode||!status||!list||!checkButton||!reloadButton)return;
const loaded=Number(versionNode.dataset.releaseVersion);
if(!Number.isSafeInteger(loaded)||loaded<1)return;
let checking=false,knownHistory=null,applying=false,lastCheck=0,selectedVersion=null,installed=false,holdingWork=false;
const validDisplay=x=>typeof x==='string'&&/^[1-9]\d{0,3}\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/.test(x);
const loadedDisplay=validDisplay(versionNode.dataset.displayVersion)?versionNode.dataset.displayVersion:null;
function releaseLabel(build,manifest=knownHistory){
 const display=build===loaded&&loadedDisplay?loadedDisplay:manifest?.history?.find(r=>r.version===build)?.displayVersion;
 return 'v'+(validDisplay(display)?display:build);
}
// Use platform identity, not screen width: foldables and tablets stay opt-in.
// Unknown environments default to manual installation.
const ua=typeof navigator.userAgent==='string'?navigator.userAgent:'';
const manualUpdates=!ua||navigator.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1);
let lastInteraction=Date.now()-30000;
const interacted=()=>{lastInteraction=Date.now();};
for(const event of ['pointerdown','keydown','input'])document.addEventListener?.(event,interacted,{passive:true,capture:true});
function desktopIdle(){
 if(manualUpdates||document.hidden||Date.now()-lastInteraction<15000)return false;
 if(document.querySelector?.('dialog[open], [contenteditable="true"]:focus, input:focus, textarea:focus, select:focus'))return false;
 const w=workState();return !w.pause.length&&!w.block.length&&!w.settling;
}
const selectedNode=document.getElementById('release-selected'),dialog=document.getElementById('release-install-dialog'),installTitle=document.getElementById('release-install-title'),installDetail=document.getElementById('release-install-detail'),installStatus=document.getElementById('release-install-status'),installCancel=document.getElementById('release-install-cancel'),installConfirm=document.getElementById('release-install-confirm'),installReload=document.getElementById('release-install-reload');
// Read only the public offline-shell selection, even on an uncontrolled hard refresh.
async function selectedRelease(){try{const storage=window.caches;if(!storage||!await storage.has('steward-release-control-v1'))return null;const c=await storage.open('steward-release-control-v1'),r=await c.match(new URL('./__steward_release_pin__',window.location.href).href);const v=r?Number(await r.text()):null;return Number.isSafeInteger(v)&&v>=45?v:null;}catch{return null;}}
function showSelected(){if(selectedNode){selectedNode.hidden=selectedVersion===null||selectedVersion===loaded;selectedNode.textContent=selectedVersion===null?'':'Version selected for normal refresh: '+releaseLabel(selectedVersion);}}
function canApply(){return !!knownHistory&&(knownHistory.version>loaded||knownHistory.version===loaded&&selectedVersion!==null&&selectedVersion<loaded);}
const later=document.getElementById('release-later');
function readManifest(value){
 if(!value||!Number.isSafeInteger(value.version)||value.version<1||!Array.isArray(value.history))throw Error("Invalid release information");
 const history=value.history.filter(item=>item&&Number.isSafeInteger(item.version)&&item.version>0&&item.version<=value.version&&
   typeof item.title==="string"&&typeof item.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)&&
   Array.isArray(item.changes)&&item.changes.every(x=>typeof x==="string")&&Array.isArray(item.prs));
 const current=history.find(item=>item.version===value.version);
 if(!current)throw Error("Release information is incomplete");
 if(value.version>=57&&(!validDisplay(value.displayVersion)||current.displayVersion!==value.displayVersion))throw Error("Release label is incomplete");
 if(history.some(item=>item.version>=57&&!validDisplay(item.displayVersion)))throw Error("Invalid release label");
 return {version:value.version,history:history.slice().sort((a,b)=>b.version-a.version)};
}
function describeVersion(latest){
 if(latest>loaded)return {text:"Update available: "+releaseLabel(latest)+". Review the changes, then choose Update now. Your current release stays selected.",reload:true};
 if(latest===loaded&&selectedVersion!==null&&selectedVersion<loaded)return {text:'You opened '+releaseLabel(loaded)+' from the web, but '+releaseLabel(selectedVersion)+' is still installed for normal refresh. Choose Finish installing to keep the new version.',reload:true,repair:true};
 if(latest===loaded)return {text:"You're up to date: "+releaseLabel(loaded)+" matches the published version checked online.",reload:false};
 return {text:"This page is "+releaseLabel(loaded)+", but the server reported "+releaseLabel(latest)+". Latest version could not be confirmed; check again later.",reload:false};
}
function node(tag,text,className){
 const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;
}
function renderHistory(manifest){
 list.replaceChildren();
 for(const release of manifest.history){
  const card=node("article",undefined,"panel release-entry");
  const header=node("div",undefined,"release-entry-header");
  const meta=node("div",undefined,"release-entry-meta");
  meta.append(node("span",releaseLabel(release.version,manifest),"release-badge"));
  if(release.version===loaded)meta.append(node("span","Loaded version","release-tag"));
  else if(release.version>loaded)meta.append(node("span","Newer release","release-tag"));
  const date=node("time",release.date);date.dateTime=release.date;header.append(meta,date);
  card.append(header,node("h3",release.title));
  const items=node("ul");for(const change of release.changes)items.append(node("li",change));
  card.append(items);
  const prs=release.prs.filter(n=>Number.isSafeInteger(n)&&n>0);
  if(prs.length){
   const links=node("p",undefined,"release-source-links");links.append(node("span","Development: "));
   for(const pr of prs){const a=node("a","PR #"+pr);a.href="https://github.com/edwardfelicia/steward/pull/"+pr;
    a.target="_blank";a.rel="noopener noreferrer";links.append(a);}
   card.append(links);
  }
  list.append(card);
 }
}
async function getManifest(latest){
 const url=new URL("./release.json",window.location.href);
 if(latest)url.searchParams.set("latest",String(Date.now()));
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
   const response=await fetch(url,{cache:latest?"no-store":"default",credentials:"omit",signal:controller.signal});
   if(!response.ok)throw Error("Release information unavailable");
   return readManifest(await response.json());
 }finally{clearTimeout(timer);}
}
async function check(){
 if(checking||applying||installed)return;
 checking=true;lastCheck=Date.now();checkButton.disabled=true;reloadButton.hidden=true;if(later)later.hidden=true;
 status.textContent="Checking the published version…";
 try{
   const manifest=await getManifest(true);
   knownHistory=manifest;selectedVersion=await selectedRelease();showSelected();
   const result=describeVersion(manifest.version);
   status.textContent=!manualUpdates&&result.reload?'Latest web version '+releaseLabel(manifest.version,manifest)+' will open automatically when it is safe.':result.text;
   reloadButton.hidden=!manualUpdates||!result.reload;reloadButton.textContent=result.repair?"Finish installing":"Update now";if(later)later.hidden=!manualUpdates||!result.reload;
   window.StewardActivity?.clearUpdates(manualUpdates?loaded:manifest.version);
   if(manualUpdates&&result.reload){const urgent=manifest.history.some(r=>r.version>loaded&&r.priority==='critical');if(urgent&&!result.repair)status.textContent='Important security update: '+releaseLabel(manifest.version,manifest)+'. Review and install as soon as practical.';window.StewardActivity?.post('release:'+manifest.version,urgent?'Important Steward update available':'Steward update available','Version '+releaseLabel(manifest.version,manifest)+' is ready to review. No update has been installed.','updates',true);}
   renderHistory(manifest);
   if(!manualUpdates&&result.reload&&desktopIdle())await apply({automatic:true});
 }catch{
   status.textContent="Latest version could not be verified. You are using "+releaseLabel(loaded)+". Check again when online.";
   try{
     if(!knownHistory)knownHistory=await getManifest(false);
     renderHistory(knownHistory);
   }catch{
     list.replaceChildren(node("p","Release history is not available on this device yet. Open Steward online to load it."));
   }
 }finally{checking=false;checkButton.disabled=false;}
}
function workState(){
 const audio=window.StewardReaderAudio,queue=window.StewardLocalReader,drive=window.StewardDriveArchive,voice=window.StewardNeuralSpeech,activity=window.StewardActivity;
 const a=audio?.snapshot?.(),q=queue?.queueStatus?.(),d=drive?.status?.(),v=voice?.status?.();
 const pause=[],block=[];
 if(['playing','buffering','preparing'].includes(a?.state))(audio?.stop?pause:block).push('Audio playback');
 if(q?.scanning||q?.updateSettling||q?.jobs?.some(j=>['queued','preparing'].includes(j.state)))(queue?.holdForUpdate?pause:block).push('Book narration preparation');
 if(d?.manualOperations?.length)block.push(...d.manualOperations);
 else if(d?.picking||d?.bookBusy&&!d?.automaticBookBusy)block.push('Drive file operation');
 else if(d?.connecting||d?.active||d?.automaticBookBusy||d?.receiving)(drive?.holdForUpdate?pause:block).push('Automatic Drive work');
 if(v?.installing)(voice?.cancelDownload?pause:block).push('Natural voice download');
 if(activity?.busy?.())block.push(...(activity.activeTasks?.()||['Active file operation']));
 return {pause:[...new Set(pause)],block:[...new Set(block)],settling:!!q?.updateSettling||!!v?.installing||!!a&&['playing','buffering','preparing'].includes(a.state)};
}
function workText(names){return names.join(' · ');}
function releaseWork(){
 if(!holdingWork)return;holdingWork=false;
 window.StewardLocalReader?.releaseUpdateHold?.();window.StewardDriveArchive?.releaseUpdateHold?.();
}
async function holdWork(){
 const work=workState();if(work.block.length)throw Error('Finish or cancel: '+workText(work.block)+'. Then try Install update again.');
 holdingWork=true;
 // Prevent an auto-queued job from starting in between the final check and reload.
 window.StewardLocalReader?.holdForUpdate?.();
 window.StewardDriveArchive?.holdForUpdate?.();
 if(work.pause.includes('Audio playback'))window.StewardReaderAudio?.stop?.('Paused for the update. Your listening position is saved.');
 if(work.pause.includes('Natural voice download'))window.StewardNeuralSpeech?.cancelDownload?.();
 const deadline=Date.now()+15000;
 while(workState().settling){
  if(Date.now()>=deadline)throw Error('Could not finish saving current audio checkpoints. Retry the update or close the active reader first.');
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 const remaining=workState();if(remaining.block.length)throw Error('Finish or cancel: '+workText(remaining.block)+'.');
}
function askWorker(worker,version){
 return new Promise((resolve,reject)=>{
  const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();reject(Error('The update worker did not answer. Try again online.'));},12000);
  ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();e.data?.ok&&e.data.version===version?resolve():reject(Error(e.data?.error||'Update unavailable.'));};
  worker.postMessage({type:'STEWARD_APPLY_RELEASE',version},[ch.port2]);
 });
}
function report(text){status.textContent=text;if(installStatus)installStatus.textContent=text;}
function showInstall(){
 if(installed){window.location.reload();return;}
 if(!manualUpdates||!canApply()||applying)return;
 if(!dialog?.showModal){void apply();return;}
 installTitle.textContent='Install Steward '+releaseLabel(knownHistory.version)+'?';
 installDetail.textContent='Your books, saved audio and reading progress stay on this device. Save any unsaved edits and close other Steward windows.';
 const work=workState();installConfirm.textContent=work.pause.length?'Pause & install':'Install update';
 installStatus.textContent=work.block.length?'Finish or cancel: '+workText(work.block)+'.':work.pause.length?'Steward will pause '+workText(work.pause)+' and keep saved checkpoints.':'Ready to install.';installCancel.hidden=false;installCancel.disabled=false;installConfirm.hidden=false;installConfirm.disabled=false;installReload.hidden=true;
 if(!dialog.open)dialog.showModal();
}
async function apply({automatic=false}={}){
 if(applying||installed||!canApply()||(!manualUpdates&&!automatic)||(automatic&&!desktopIdle()))return;
 const work=workState();
 if(work.block.length){report('Finish or cancel: '+workText(work.block)+'. Then try Install update again.');return;}
 if(!automatic&&!dialog&&!window.confirm?.('Install Steward '+releaseLabel(knownHistory.version)+' now? Save any unsaved form edits first. Your books, audio and progress are preserved.'))return;
 if(window.StewardBridge?.saveBeforeUpdate?.()===false){report('Your plan could not be saved. Export a backup before updating.');return;}
 applying=true;reloadButton.disabled=true;checkButton.disabled=true;if(installConfirm)installConfirm.disabled=true;if(installCancel)installCancel.disabled=true;
 report('Saving your place and pausing background work…');
 try{
  await holdWork();
  report('Downloading and verifying '+releaseLabel(knownHistory.version)+'… Keep Steward open.');
  const service=navigator.serviceWorker,reg=await service?.getRegistration();
  if(!reg)throw Error('Controlled updates require a supported browser service worker. Open Steward online first.');
  await reg.update();
  if(reg.installing)await new Promise((resolve,reject)=>{const w=reg.installing,t=setTimeout(()=>reject(Error('The release is still downloading. Retry when your connection is stable.')),120000);const done=()=>{if(['installed','activated','redundant'].includes(w.state)){clearTimeout(t);w.removeEventListener('statechange',done);resolve();}};w.addEventListener('statechange',done);done();});
  if(automatic&&(document.hidden||Date.now()-lastInteraction<15000||document.querySelector?.('dialog[open], [contenteditable="true"]:focus, input:focus, textarea:focus, select:focus')))throw Error('Latest web version will open automatically when you are finished.');
  const remaining=workState();if(remaining.block.length||remaining.settling)throw Error('Finish or cancel: '+workText([...remaining.block,...remaining.pause])+'.');
  const worker=reg.waiting||reg.active;if(!worker)throw Error('The release is not staged yet.');
  const waiting=worker===reg.waiting;
  let activation=null;
  if(waiting)activation=new Promise(resolve=>{const done=()=>{if(service.controller===worker){service.removeEventListener('controllerchange',done);resolve(true);}};service.addEventListener('controllerchange',done);setTimeout(()=>{service.removeEventListener('controllerchange',done);resolve(false);},10000);});
  report("Selecting the verified release for this device…");
  await askWorker(worker,knownHistory.version);
  const activated=activation?await activation:true;
  selectedVersion=await selectedRelease();showSelected();
  if(selectedVersion!==knownHistory.version)throw Error("The offline version was not selected. Try installing again.");
  if(!activated&&selectedVersion!==knownHistory.version)throw Error("The update has not activated yet. Close other Steward windows and try again.");
  if(automatic||!dialog){if(automatic)installed=true;window.location.reload();return;}
  installed=true;reloadButton.textContent="Reload Steward";
  installTitle.textContent="Steward "+releaseLabel(knownHistory.version)+" is ready";
  installDetail.textContent="The new offline version is selected. Reload Steward to open it. Your saved data was not cleared.";
  report("Installation complete. Select Reload Steward to finish.");
  installCancel.hidden=true;installConfirm.hidden=true;installReload.hidden=false;installReload.focus();
 }catch(e){releaseWork();report(e.message||'Update could not be installed. Your personal files are unchanged.');}
 finally{applying=false;reloadButton.disabled=false;checkButton.disabled=installed;if(installConfirm)installConfirm.disabled=false;if(installCancel)installCancel.disabled=false;}
}
checkButton.addEventListener("click",check);
reloadButton.addEventListener("click",showInstall);
installConfirm?.addEventListener("click",()=>void apply());
installCancel?.addEventListener("click",()=>{if(!applying){releaseWork();dialog.close();}});
installReload?.addEventListener("click",()=>window.location.reload());
dialog?.addEventListener("cancel",e=>{if(applying||installed)e.preventDefault();});
later?.addEventListener('click',()=>{if(knownHistory){window.StewardActivity?.mark('release:'+knownHistory.version);status.textContent='Update deferred. Review it from What’s new whenever you are ready.';}});
window.StewardRelease=Object.freeze({check,apply});
if(document.getElementById("screen-updates")?.hidden===false)check();
// Quiet, non-reloading checks on launch, return to foreground and periodically.
if(window.addEventListener){
 window.addEventListener('online',()=>{if(Date.now()-lastCheck>60000)void check();});
 document.addEventListener?.('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastCheck>300000)void check();});
 setTimeout(()=>void check(),1500);
 // Retry an idle desktop install without interrupting a reader, form or import.
 if(!manualUpdates)setInterval(()=>{if(!checking&&!applying&&!installed&&canApply()&&desktopIdle())void apply({automatic:true});},30000);
 setInterval(()=>{if(!document.hidden&&Date.now()-lastCheck>1800000)void check();},1800000);
}

})();
