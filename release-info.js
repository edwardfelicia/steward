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
let checking=false,knownHistory=null,applying=false,lastCheck=0,selectedVersion=null,installed=false;
const selectedNode=document.getElementById('release-selected'),dialog=document.getElementById('release-install-dialog'),installTitle=document.getElementById('release-install-title'),installDetail=document.getElementById('release-install-detail'),installStatus=document.getElementById('release-install-status'),installCancel=document.getElementById('release-install-cancel'),installConfirm=document.getElementById('release-install-confirm'),installReload=document.getElementById('release-install-reload');
// Read only the public offline-shell selection, even on an uncontrolled hard refresh.
async function selectedRelease(){try{const storage=window.caches;if(!storage||!await storage.has('steward-release-control-v1'))return null;const c=await storage.open('steward-release-control-v1'),r=await c.match(new URL('./__steward_release_pin__',window.location.href).href);const v=r?Number(await r.text()):null;return Number.isSafeInteger(v)&&v>=45?v:null;}catch{return null;}}
function showSelected(){if(selectedNode){selectedNode.hidden=selectedVersion===null||selectedVersion===loaded;selectedNode.textContent=selectedVersion===null?'':'Version selected for normal refresh: v'+selectedVersion;}}
function canApply(){return !!knownHistory&&(knownHistory.version>loaded||knownHistory.version===loaded&&selectedVersion!==null&&selectedVersion<loaded);}
const later=document.getElementById('release-later');
function readManifest(value){
 if(!value||!Number.isSafeInteger(value.version)||value.version<1||!Array.isArray(value.history))throw Error("Invalid release information");
 const history=value.history.filter(item=>item&&Number.isSafeInteger(item.version)&&item.version>0&&item.version<=value.version&&
   typeof item.title==="string"&&typeof item.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)&&
   Array.isArray(item.changes)&&item.changes.every(x=>typeof x==="string")&&Array.isArray(item.prs));
 if(!history.some(item=>item.version===value.version))throw Error("Release information is incomplete");
 return {version:value.version,history:history.slice().sort((a,b)=>b.version-a.version)};
}
function describeVersion(latest){
 if(latest>loaded)return {text:"Update available: v"+latest+". Review the changes, then choose Update now. Your current release stays selected.",reload:true};
 if(latest===loaded&&selectedVersion!==null&&selectedVersion<loaded)return {text:'You opened v'+loaded+' from the web, but v'+selectedVersion+' is still installed for normal refresh. Choose Finish installing to keep the new version.',reload:true,repair:true};
 if(latest===loaded)return {text:"You're up to date: v"+loaded+" matches the published version checked online.",reload:false};
 return {text:"This page is v"+loaded+", but the server reported v"+latest+". Latest version could not be confirmed; check again later.",reload:false};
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
  meta.append(node("span","v"+release.version,"release-badge"));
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
   status.textContent=result.text;reloadButton.hidden=!result.reload;reloadButton.textContent=result.repair?"Finish installing":"Update now";if(later)later.hidden=!result.reload;
   window.StewardActivity?.clearUpdates(loaded);
   if(result.reload){const urgent=manifest.history.some(r=>r.version>loaded&&r.priority==='critical');if(urgent&&!result.repair)status.textContent='Important security update: v'+manifest.version+'. Review and install as soon as practical.';window.StewardActivity?.post('release:'+manifest.version,urgent?'Important Steward update available':'Steward update available','Version '+manifest.version+' is ready to review. No update has been installed.','updates',true);}
   renderHistory(manifest);
 }catch{
   status.textContent="Latest version could not be verified. You are using v"+loaded+". Check again when online.";
   try{
     if(!knownHistory)knownHistory=await getManifest(false);
     renderHistory(knownHistory);
   }catch{
     list.replaceChildren(node("p","Release history is not available on this device yet. Open Steward online to load it."));
   }
 }finally{checking=false;checkButton.disabled=false;}
}
function busy(){
 const a=window.StewardReaderAudio?.snapshot?.(),q=window.StewardLocalReader?.queueStatus?.(),d=window.StewardDriveArchive?.status?.(),v=window.StewardNeuralSpeech?.status?.();
 return ['playing','buffering','preparing'].includes(a?.state)||q?.scanning||q?.jobs?.some(j=>['preparing','queued'].includes(j.state))||d?.active||d?.bookBusy||d?.connecting||d?.picking||v?.installing||window.StewardActivity?.busy?.();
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
 if(!canApply()||applying)return;
 if(!dialog?.showModal){void apply();return;}
 installTitle.textContent='Install Steward v'+knownHistory.version+'?';
 installDetail.textContent='Save any unsaved form edits. Close other Steward tabs and windows, including an installed app window. Books, audio and reading progress stay on this device.';
 installStatus.textContent='';installCancel.hidden=false;installCancel.disabled=false;installConfirm.hidden=false;installConfirm.disabled=false;installReload.hidden=true;
 if(!dialog.open)dialog.showModal();
}
async function apply(){
 if(applying||installed||!canApply())return;
 if(busy()){report('Pause playback and active preparation or finish current transfers before updating. Then try Install update again.');return;}
 if(!dialog&&!window.confirm?.('Install Steward v'+knownHistory.version+' now? Save any unsaved form edits first. Your books, audio and progress are preserved.'))return;
 if(window.StewardBridge?.saveBeforeUpdate?.()===false){report('Your plan could not be saved. Export a backup before updating.');return;}
 applying=true;reloadButton.disabled=true;checkButton.disabled=true;if(installConfirm)installConfirm.disabled=true;if(installCancel)installCancel.disabled=true;
 report('Downloading and verifying v'+knownHistory.version+' for offline use. Keep this window open.');
 try{
  const service=navigator.serviceWorker,reg=await service?.getRegistration();
  if(!reg)throw Error('Controlled updates require a supported browser service worker. Open Steward online first.');
  await reg.update();
  if(reg.installing)await new Promise((resolve,reject)=>{const w=reg.installing,t=setTimeout(()=>reject(Error('The release is still downloading. Check again later.')),30000);const done=()=>{if(['installed','activated','redundant'].includes(w.state)){clearTimeout(t);w.removeEventListener('statechange',done);resolve();}};w.addEventListener('statechange',done);done();});
  if(busy())throw Error('An activity started. Pause it before updating.');
  const worker=reg.waiting||reg.active;if(!worker)throw Error('The release is not staged yet.');
  const waiting=worker===reg.waiting;
  let activation=null;
  if(waiting)activation=new Promise(resolve=>{const done=()=>{if(service.controller===worker){service.removeEventListener('controllerchange',done);resolve(true);}};service.addEventListener('controllerchange',done);setTimeout(()=>{service.removeEventListener('controllerchange',done);resolve(false);},10000);});
  report("Selecting the verified release for this device…");
  await askWorker(worker,knownHistory.version);
  const activated=activation?await activation:true;
  selectedVersion=await selectedRelease();showSelected();
  if(selectedVersion!==null&&selectedVersion!==knownHistory.version)throw Error("The offline version was not selected. Try installing again.");
  if(!activated&&selectedVersion!==knownHistory.version)throw Error("The update has not activated yet. Close other Steward windows and try again.");
  if(!dialog){window.location.reload();return;}
  installed=true;reloadButton.textContent="Reload Steward";
  installTitle.textContent="Steward v"+knownHistory.version+" is ready";
  installDetail.textContent="The new offline version is selected. Reload Steward to open it. Your saved data was not cleared.";
  report("Installation complete. Select Reload Steward to finish.");
  installCancel.hidden=true;installConfirm.hidden=true;installReload.hidden=false;installReload.focus();
 }catch(e){report((e.message||"Update could not be installed.")+" No personal files were removed. Close other Steward windows if needed, then retry.");}
 finally{applying=false;reloadButton.disabled=false;checkButton.disabled=installed;if(installConfirm)installConfirm.disabled=false;if(installCancel)installCancel.disabled=false;}
}
checkButton.addEventListener("click",check);
reloadButton.addEventListener("click",showInstall);
installConfirm?.addEventListener("click",()=>void apply());
installCancel?.addEventListener("click",()=>{if(!applying)dialog.close();});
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
 setInterval(()=>{if(!document.hidden&&Date.now()-lastCheck>1800000)void check();},1800000);
}

})();
