/* Local, bounded notification inbox. Private titles, text and tokens are never
 * placed in persistent notices or system notifications. Device permission is optional. */
(function(){
'use strict';
const $=id=>document.getElementById(id),NS='steward.activity.v1.',PREF='steward.activity.system.v1',METER='steward.drive.defer-metered.v1';
const actions={updates:'Review update',storage:'Review sync',books:'Open books',activity:'View activity',privacy:'Review private sync',today:'Continue reading'};
let scope='',serial=0,previousDrive=null,previousVoice=null,lastRender=0,scheduled=false,publicRows=[],rows=[],tasks=new Map(),sequence=0,archiveStart=null,inboxSignature='';
// Folder feedback is scoped to the current account and never stored in public notices.
let folderRun=0,folderBusy=false,folderMessage='',folderId=null;
function resetFolderFeedback(message=''){++folderRun;folderBusy=false;folderMessage=message;folderId=null;}
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const write=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v));return true;}catch{return false;}};
function cleanList(value){return Array.isArray(value)?value.filter(x=>x&&typeof x.id==='string'&&x.id.length<=180&&typeof x.title==='string'&&typeof x.body==='string'&&Object.hasOwn(actions,x.action)&&Number.isFinite(x.at)).slice(0,60):[];}
function load(){publicRows=cleanList(read(NS+'public',[]));rows=scope?cleanList(read(NS+scope,[])):[];}
function store(isPublic,list){if(isPublic){publicRows=list;write(NS+'public',list);}else if(scope){rows=list;write(NS+scope,list);}}
function all(){return [...publicRows,...rows].sort((a,b)=>b.at-a.at).slice(0,60);}
function system(row){
 if(read(PREF,false)!==true||!window.Notification||Notification.permission!=='granted'||!navigator.serviceWorker?.controller)return;
 void navigator.serviceWorker.getRegistration().then(r=>r?.showNotification('Steward',{body:row.title,tag:'steward-'+row.id.slice(0,120),icon:'./assets/icon-192.png',badge:'./assets/icon-192.png',renotify:false})).catch(()=>{});
}
function post(id,title,body,action='activity',isPublic=false,quiet=false){
 if(!isPublic&&!scope)return false;
 if(typeof id!=='string'||!id||!Object.hasOwn(actions,action))return false;
 id=id.slice(0,180);const list=isPublic?publicRows:rows;
 // Refresh first so another tab's notices are not discarded.
 load();const current=isPublic?publicRows:rows;
 if(current.some(x=>x.id===id))return false;
 const row={id,title:String(title).slice(0,100),body:String(body).slice(0,240),action,at:Date.now(),read:false};
 store(isPublic,[row,...current].slice(0,60));if(!quiet)system(row);schedule();return true;
}
function mark(id){load();for(const pub of [true,false]){const list=pub?publicRows:rows;store(pub,list.map(x=>!id||x.id===id?{...x,read:true}:x));}schedule();}
function remove(id,isPublic=false){load();store(isPublic,(isPublic?publicRows:rows).filter(x=>x.id!==id));schedule();}
function clearUpdates(loaded){load();store(true,publicRows.filter(x=>!x.id.startsWith('release:')||Number(x.id.slice(8))>loaded));schedule();}
async function account(){
 closePopover();resetFolderFeedback();const n=++serial;scope='';rows=[];tasks.clear();previousDrive=previousVoice=null;const issues=$('storage-library-issues');if(issues){issues.replaceChildren();issues.hidden=true;}schedule();
 const uid=window.__stewardNarrationOwner;
 // Do not infer the previous user from a stored owner marker.
 if(uid===undefined&&localStorage.getItem('steward.cloud.owner'))return;
 try{
  const key=uid?await window.StewardSavedAudio.hash('activity-owner:'+uid):'guest';
  if(n!==serial)return;scope=key;load();schedule();queueNotice();
 }catch{}
}
function start(label,action='activity'){
 const id='task-'+(++sequence),token={id,epoch:serial};
 tasks.set(id,{label:String(label).slice(0,120),action,progress:null});schedule();return token;
}
function progress(token,n){const t=token?.epoch===serial&&tasks.get(token.id);if(t){t.progress=Number.isFinite(n)?Math.max(0,Math.min(100,n)):null;schedule();}}
function finish(token,title,body,action='activity',key=null){
 if(!token||token.epoch!==serial||!tasks.has(token.id))return;
 tasks.delete(token.id);if(title)post(key||'task:'+Date.now()+':'+token.id,title,body,action);schedule();
}
function queueNotice(){
 const q=window.StewardLocalReader?.queueStatus?.();if(!scope||!q?.available)return;
 for(const j of q.jobs){
  if(j.state==='ready')post('prep-ready:'+j.key,'Book narration is ready','All verified portions are available. Open Books or the preparation task.','activity');
  else if(j.state==='paused'&&j.done>0&&!j.auto)post('prep-paused:'+j.key+':'+j.done,'Preparation paused','Your verified audio is kept. Resume from the activity center.','activity',false,true);
 }
 schedule();
}
function driveNotice(){
 const d=window.StewardDriveArchive?.status?.();if(!d)return;
 const p=previousDrive;previousDrive=d;
 if(p?.connected&&!d.connected)resetFolderFeedback(folderBusy?'Folder lookup interrupted by reconnection. Retry when connected.':'');
 if(d.active&&!p?.active)archiveStart=d.count;
 if(scope&&p?.connected&&!d.connected&&/expir|locked|attention|failed/i.test(d.notice))post('drive-attention:'+Math.floor(Date.now()/3600000),'Drive needs attention','Reconnect or unlock private sync to continue transfers. Local copies are kept.','storage');
 if(scope&&p?.active&&!d.active){if(d.connected&&!d.paused&&archiveStart!==null&&d.count>archiveStart){const q=window.StewardLocalReader?.queueStatus?.();if(!q?.jobs.some(j=>['preparing','queued'].includes(j.state)))post('audio-archive:'+Math.floor(Date.now()/3600000),'Narration archive updated','Verified saved audio is available in your private Drive.','storage');}archiveStart=null;}
 if(scope&&d.connected&&(d.paused||d.bookPaused)&&!(p?.paused||p?.bookPaused))post('drive-paused:'+Math.floor(Date.now()/3600000),'Drive transfer needs attention','Check storage, connection or permissions. Your local files are kept.','storage');
 schedule();
}
function voiceNotice(){
 const d=window.StewardNeuralSpeech?.status?.();if(!d)return;
 if(previousVoice?.installing&&!d.installing){
  if(d.downloadOutcome==='ready')post('voices-ready:'+Date.now(),'Natural voices downloaded','The verified voice pack is ready for local narration.','activity');
  else if(d.downloadOutcome==='error')post('voices-paused:'+Date.now(),'Voice download needs attention',d.notice||'Open Playback to retry when ready.','activity',false,true);
  else if(d.downloadOutcome==='cancelled'&&!d.installed)post('voices-paused:'+Date.now(),'Voice download stopped','Open Playback to retry; completed verified files are kept.','activity',false,true);
 }
 previousVoice=d;schedule();
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
const desktopBell=window.matchMedia('(min-width: 781px) and (pointer: fine)');
const bell=$('activity-bell'),popover=$('activity-popover'),notificationCard=$('activity-notifications'),notificationHome=$('activity-notifications-home');
function positionPopover(){
 if(popover.hidden)return;
 const rect=bell.getBoundingClientRect();
 if(rect.bottom<0||rect.top>window.innerHeight-72){closePopover();return;}
 const width=popover.getBoundingClientRect().width;
 popover.style.left=Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width))+'px';
 popover.style.top=Math.max(12,rect.bottom+8)+'px';
}
function closePopover(restoreFocus=false){
 if(!popover||popover.hidden)return;
 // Capture focus before moving the single inbox out of the open card. Closing
 // due to a viewport change or a refresh must not strand keyboard focus.
 const focusWasInside=popover.contains(document.activeElement);
 notificationHome.append(notificationCard);popover.hidden=true;
 if(desktopBell.matches)bell.setAttribute('aria-expanded','false');
 if(restoreFocus||focusWasInside)bell.focus({preventScroll:true});
}
function bellMode(){
 if(desktopBell.matches){bell.setAttribute('aria-controls','activity-popover');bell.setAttribute('aria-expanded',String(!popover.hidden));}
 else{closePopover();bell.removeAttribute('aria-expanded');bell.setAttribute('aria-controls','screen-activity');}
}
function openPopover(){
 if(!desktopBell.matches)return;
 if(!popover.hidden){closePopover(true);return;}
 $('activity-popover-inbox').append(notificationCard);popover.hidden=false;bell.setAttribute('aria-expanded','true');
 positionPopover();render();if(!popover.hidden)$('activity-notifications-title').focus({preventScroll:true});
}
function openActivity(){closePopover();window.StewardBridge?.openActivity?.();}
bellMode();desktopBell.addEventListener?.('change',bellMode);
bell.addEventListener('click',e=>{if(!desktopBell.matches)return;e.preventDefault();e.stopPropagation();if(!$('screen-activity').hidden){closePopover();return;}openPopover();});
$('activity-popover-close').onclick=()=>closePopover(true);
$('activity-popover-all').onclick=openActivity;
document.addEventListener('click',e=>{if(!popover.hidden&&!popover.contains(e.target)&&!bell.contains(e.target))closePopover();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!popover.hidden){e.preventDefault();closePopover(true);}});
window.addEventListener('resize',positionPopover);window.addEventListener('scroll',positionPopover,{passive:true});
function placeQueue(){const panel=$('narration-queue'),holder=$('activity-queue');if(!panel||!holder)return;const open=!$('screen-activity').hidden;if(open&&panel.parentNode!==holder){holder.append(panel);panel.open=true;}else if(!open&&panel.parentNode===holder){document.body.append(panel);panel.open=false;}}
const mib=n=>(Number(n||0)/1048576).toFixed(1)+' MiB';
// Browser quota estimates are approximate and cover this website, not the
// whole phone. No account identifiers, filenames or storage data leave it.
let capacityBusy=false,capacityCheckedAt=0,protectionBusy=false,protectionRequested=false;
async function checkCapacity(force=false){
 const status=$('storage-capacity-status'),protection=$('storage-protection-status'),check=$('storage-check-capacity'),protect=$('storage-protect');
 if(!status||capacityBusy||protectionBusy||(!force&&capacityCheckedAt&&Date.now()-capacityCheckedAt<30000))return;
 capacityBusy=true;if(check)check.disabled=true;if(protect)protect.disabled=true;
 try{
  let estimate=null;try{estimate=await navigator.storage?.estimate?.();}catch{}
  const usage=estimate?.usage,quota=estimate?.quota;
  if(Number.isFinite(usage)&&Number.isFinite(quota)&&usage>=0&&quota>0){
   const remaining=Math.max(0,quota-usage);
   status.textContent='About '+mib(remaining)+' available to Steward in this browser ('+mib(usage)+' used of '+mib(quota)+'). '+(remaining<150*1048576?'Large downloads may not fit. ':'')+'This is an estimate, not the phone’s total free storage.';
  }else status.textContent='This browser does not provide a reliable storage estimate. Check device storage before large downloads.';
  let persisted=null;try{persisted=await navigator.storage?.persisted?.();}catch{}
  if(protect)protect.hidden=persisted===true||typeof navigator.storage?.persist!=='function';
  if(protection){
   if(persisted===true)protection.textContent='Browser storage protection is on. It reduces automatic eviction, but cannot prevent manual removal. Keep private backups.';
   else if(!protectionRequested)protection.textContent=typeof navigator.storage?.persist==='function'?'You can ask the browser to protect local files from automatic eviction. This is optional, free and not a backup.':'Storage protection is unavailable here. Keep private backups and check important offline copies.';
  }
 }finally{
  capacityCheckedAt=Date.now();capacityBusy=false;
  if(check)check.disabled=false;if(protect)protect.disabled=false;
 }
}
async function requestStorageProtection(){
 const status=$('storage-protection-status'),button=$('storage-protect');
 if(protectionBusy||capacityBusy||typeof navigator.storage?.persist!=='function')return;
 protectionBusy=true;protectionRequested=true;if(button)button.disabled=true;
 try{
  const granted=await navigator.storage.persist();
  if(status)status.textContent=granted?'The browser accepted storage protection. Keep private backups; manual removal is still possible.':'The browser did not grant storage protection. Existing files are kept; maintain private backups.';
 }catch{if(status)status.textContent='Storage protection could not be requested. Existing files are unchanged; keep private backups.';}
 finally{protectionBusy=false;if(button)button.disabled=false;await checkCapacity(true);}
}
$('storage-check-capacity')?.addEventListener('click',()=>void checkCapacity(true));
$('storage-protect')?.addEventListener('click',()=>void requestStorageProtection());
function renderStorage(){
 void checkCapacity();
 const d=window.StewardDriveArchive?.status?.(),s=window.StewardSavedAudio?.status?.();
 if(!d)return;
 $('storage-drive-status').textContent=d.connecting||d.recovering?'Connecting…':d.connected?(d.paused||d.bookPaused?'Needs attention':d.receiving||d.active||d.bookBusy?'Syncing…':'Connected'):d.previouslyVerified?'Needs attention — reconnect Drive':'Not connected';
 $('storage-book-sync').checked=d.receive&&d.bookAuto&&d.auto;$('storage-book-sync').disabled=!d.connected||d.connecting;$('storage-book-sync').indeterminate=!!d.receive&&!(d.bookAuto&&d.auto);
 $('storage-incoming-reset').hidden=!d.connected||!d.receive||!(window.StewardBridge?.snapshot?.().books||[]).some(b=>window.StewardDriveArchive.isExcluded(b.id,'book')||window.StewardDriveArchive.isExcluded(b.id,'audio'));
 $('storage-backup-summary').textContent=d.connected?(d.bookAuto&&d.bibleAuto&&d.auto&&d.receive?'Automatic book, Bible and audio sync is on.':d.bookAuto||d.bibleAuto||d.auto||d.receive?'Some automatic backups or receiving are enabled. Review Backup settings.':'Automatic backups are off.'):'Backup preferences return when Drive reconnects.';
 $('storage-drive-details').textContent=(d.receiveNotice?d.receiveNotice+' ':'')+(d.bookNotice||d.notice||'')+(d.connected?' '+d.bookCount+' book archives ('+mib(d.bookBytes)+'), '+d.bibleCount+' Bible archives ('+mib(d.bibleBytes)+'), '+d.count+' audio portions ('+mib(d.bytes)+').'+(d.freeBytes!=null?' Drive available: '+mib(d.freeBytes)+'.':''):'');
 $('storage-connect').hidden=d.connected||d.connecting||d.recovering;$('storage-connect').disabled=!d.available||d.connecting;
 $('storage-connect').textContent=d.previouslyVerified?'Reconnect Drive':'Connect Drive';
 const pilot=$('storage-renewable'),mode=d.pilot?.mode;
 if(pilot){
  pilot.hidden=!d.pilot?.available||mode==='disconnect-pending'||d.connected&&mode==='active';
  pilot.disabled=d.connecting||d.active||d.bookBusy||d.picking||d.receiving||d.updateHeld||!!d.manualOperations?.length;
  pilot.textContent=mode==='pending'&&d.pilot.returning?'Finish Google authorization':mode==='pending'?'Restart automatic authorization':mode==='active'||mode==='granted'?'Reconnect automatic Drive':'Keep Drive connected automatically';
 }
 if(mode==='pending'||mode==='disconnect-pending'||d.pilot?.available&&['active','granted'].includes(mode))$('storage-connect').hidden=true;
 $('storage-disconnect').hidden=!d.connected&&!d.connecting&&!d.recovering&&!d.rememberSession&&(!mode||mode==='off');
 $('storage-disconnect').textContent=mode==='disconnect-pending'?'Retry Disconnect Drive':'Disconnect Drive';
 $('storage-retry').hidden=!d.connected||d.recovering||!(d.paused||d.bookPaused);
 $('storage-books').checked=d.bookAuto&&d.bibleAuto;$('storage-books').indeterminate=!!d.bookAuto!==!!d.bibleAuto;$('storage-audio').checked=d.auto;
 $('storage-books').disabled=!d.connected||d.bookBusy;$('storage-audio').disabled=!d.connected;$('storage-library').disabled=!d.connected||d.bookBusy||d.active||d.picking;
 const locate=$('storage-find-folder'),folderStatus=$('storage-folder-status'),folderLink=$('storage-folder-link');
 const reason=!d.connected?'Connect Drive first.':d.updateHeld?'Finish the app update first.':d.receiving?'Checking incoming files; folder actions become available when this finishes.':d.bookBusy||d.active||d.picking||d.manualOperations?.length?'Another Drive operation is active. Folder actions become available when it finishes.':'';
 if(locate)locate.disabled=folderBusy||!!reason;
 if(folderStatus)folderStatus.textContent=folderBusy?folderMessage:[folderMessage,reason].filter(Boolean).join(' ');
 if(folderLink){const valid=d.connected&&typeof folderId==='string'&&/^[A-Za-z0-9_-]{8,150}$/.test(folderId);folderLink.hidden=!valid;if(valid)folderLink.href='https://drive.google.com/drive/folders/'+encodeURIComponent(folderId);else folderLink.removeAttribute('href');}
 const detail=d.bookNotice||d.notice||'';
 $('storage-remember-hint').textContent=d.recovering?'Steward will retry when the connection is available.':d.connected&&d.authorizationKind==='renewable'?'Automatic reconnection is on. Local copies stay on this device.':d.connected?'Temporary connection (up to 45 minutes). '+(d.pilot?.available?'Choose automatic connection to avoid frequent authorization.':'Reconnect when Google authorization expires.'):d.pilot?.mode==='active'?'Your automatic connection is remembered. '+(detail||'Unlock private sync and reconnect when needed.'):detail||'Sign in and unlock private sync to connect. Your local files remain available.';
 $('storage-unmetered').checked=read(METER,true)!==false;
 if(s)$('storage-local-status').textContent=s.count+' saved audio portions · '+mib(s.bytes)+' / '+mib(s.limit);
 const compact=window.StewardCompactAudio;
 $('storage-compact').checked=!!compact?.enabled?.();$('storage-compact').disabled=!compact;
}
function render(){
 scheduled=false;lastRender=Date.now();load();
 const items=all(),count=items.filter(x=>!x.read).length,badge=$('activity-count');
 if(badge){badge.hidden=!count;badge.textContent=count>99?'99+':String(count);$('activity-bell').setAttribute('aria-label','Notifications and activity'+(count?', '+count+' unread':''));}
 if(navigator.setAppBadge){try{void (count?navigator.setAppBadge(count):navigator.clearAppBadge?.())?.catch(()=>{});}catch{}}
 placeQueue();if(window.StewardBridge?.activeTab?.()==='settings'&&$('settings-category-grid')?.dataset.category==='sync')renderStorage();
 if($('screen-activity').hidden&&popover.hidden)return;
 const inbox=$('activity-inbox'),signature=JSON.stringify(items);if(signature!==inboxSignature){inboxSignature=signature;inbox.replaceChildren();
 if(!items.length)inbox.append(node('p','You are all caught up.','field-hint'));
 for(const row of items){
  const article=node('article',undefined,'activity-item'+(row.read?'':' unread')),body=node('div');
  body.append(node('strong',row.title),node('p',row.body),node('time',new Date(row.at).toLocaleString()));
  const btn=node('button',actions[row.action],'btn secondary');btn.type='button';btn.onclick=()=>{mark(row.id);closePopover();if(row.action==='activity')openActivity();else document.querySelector('[data-tab="'+row.action+'"]')?.click();};article.append(body,btn);inbox.append(article);
 }
 }
 if($('screen-activity').hidden)return;
 const live=$('activity-live');live.replaceChildren();const entries=[...tasks.values()],d=previousDrive,v=previousVoice;
 if(d?.active)entries.push({label:'Archiving saved narration to Drive'});
 if(d?.bookBusy)entries.push({label:'Checking or archiving book files'});if(d?.receiving)entries.push({label:'Syncing books and saved audio'});
 if(d?.connecting)entries.push({label:'Checking Drive connection'});
 if(v?.installing)entries.push({label:v.totalBytes?'Downloading natural voices · '+(v.downloadedBytes/1000000).toFixed(1)+' / '+(v.totalBytes/1000000).toFixed(1)+' MB':'Checking natural voice files',progress:v.progress});
 if(d?.connected&&window.StewardActivity?.metered())entries.push({label:'Automatic uploads deferred on detected metered network'});
 for(const t of entries){const row=node('div',undefined,'activity-item'),label=node('div',t.label);if(t.progress!=null){const bar=node('progress');bar.max=100;bar.value=t.progress;label.append(bar);}row.append(label);live.append(row);}
 $('activity-live-status').textContent=entries.length?'Transfers and tasks may pause when your browser suspends.':'No active transfers. Preparation tasks are shown below.';
 $('activity-system').checked=read(PREF,false)===true&&window.Notification?.permission==='granted';
 $('activity-system').disabled=!window.Notification||!navigator.serviceWorker;
 $('activity-permission').textContent=!window.Notification?'Device notifications are not supported in this browser.':Notification.permission==='denied'?'Notifications are blocked in browser settings. In-app notices still work.':$('activity-system').checked?'Device notifications enabled on this browser.':'Device notifications are optional.';
}
function schedule(){if(scheduled)return;scheduled=true;setTimeout(render,Math.max(0,300-(Date.now()-lastRender)));}
function metered(){const c=navigator.connection;return read(METER,true)!==false&&!!(c?.saveData||c?.type==='cellular');}
$('activity-read').onclick=()=>mark();
$('activity-system').onchange=async e=>{
 if(!e.target.checked){write(PREF,false);render();return;}
 try{const p=await Notification.requestPermission();write(PREF,p==='granted');}catch{write(PREF,false);}render();
};
$('storage-connect').onclick=async()=>{
 if(!window.StewardDriveArchive.status().previouslyVerified&&!window.confirm('Connect personal Google Drive with limited file access? Steward verifies the connection with a tiny encrypted synthetic test file, not a personal file. On an already remembered private device, a short-lived encrypted authorization lets Steward reconnect automatically until Google requires renewal. Disconnect stops this.'))return;
 try{await window.StewardDriveArchive.connect();}catch(e){window.StewardBridge?.notice?.(e.message);}renderStorage();
};
if($('storage-renewable'))$('storage-renewable').onclick=async()=>{
 const a=window.StewardDriveArchive,d=a.status();
 if(!d.pilot?.available)return;
 try{
  if(d.pilot.mode==='pending'&&d.pilot.returning){await a.connect({renewable:true,finishOAuth:true});return;}
  if(!window.confirm('Enable automatic Google Drive authorization on this remembered private device? During limited rollout, only eligible accounts may connect. Steward uses your own existing account grant if available, otherwise opens Google consent. Review archive visibility before automatic transfers resume. Disconnect removes the account grant.'))return;
  if(d.pilot.mode!=='pending'){
   const adopt=!d.pilot.mode||d.pilot.mode==='off';
   try{await a.connect({renewable:true,adoptOAuth:adopt});return;}catch(e){if(e.code!=='reconnect_required')throw e;}
  }
  await a.beginRenewable();
 }catch(e){window.StewardBridge?.notice?.(e.message);}finally{renderStorage();}
};
$('storage-disconnect').onclick=async()=>{
 const d=window.StewardDriveArchive.status();
 if(d.pilot?.mode&&d.pilot.mode!=='off'&&!window.confirm('Disconnect automatic Drive authorization for your account? Other devices will need to authorize again when their access tokens expire. Your local files and backups stay unchanged.'))return;
 try{await window.StewardDriveArchive.disconnect();}catch(e){window.StewardBridge?.notice?.(e.message);}renderStorage();
};
$('storage-retry').onclick=()=>{window.StewardDriveArchive.retryBooks();window.StewardDriveArchive.retry();};
function approveLibrary(entries,enableAuto){
 return new Promise(resolve=>{
  const dialog=node('dialog',undefined,'reader-cleanup-dialog library-review-dialog'),heading=node('h2','Review your library backup');
  const message=node('p',entries.length+' attached file(s), '+mib(entries.reduce((sum,r)=>sum+r.size,0))+'. Confirm these are your personal copies. Older device-only files are included. '+(enableAuto?'New signed-in books and imported Bibles will also back up automatically. ':'')+'A reviewed local Bible edition may replace its linked edition, but old cloud copies and local files are kept.');
  const list=node('ul');for(const r of entries)list.append(node('li',r.label+' · '+mib(r.size)+(r.legacy?' · older attachment':'')));
  if(!entries.length)list.append(node('li','No existing attached files. You can still enable future automatic backups.'));
  const net=metered(),meter=node('p',net?'Detected mobile data or data-saving mode. Continue this backup using the current connection?':'');
  meter.hidden=!net;
  const actions=node('div',undefined,'data-actions'),cancel=node('button','Cancel','btn secondary'),accept=node('button',enableAuto?'Enable & back up':'Back up all','btn primary');
  cancel.type=accept.type='button';actions.append(cancel,accept);dialog.append(heading,message,list,meter,actions);document.body.append(dialog);
  let done=false;const finish=value=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(value);};
  cancel.onclick=()=>finish(false);accept.onclick=()=>finish({metered:net});dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  const ownerChanged=()=>finish(false);window.addEventListener('steward:narration-owner',ownerChanged,{once:true});dialog.addEventListener('close',()=>{window.removeEventListener('steward:narration-owner',ownerChanged);finish(false);},{once:true});
  dialog.showModal();
 });
}
async function reviewLibrary(enableAuto){
 const d=window.StewardDriveArchive;
 try{
  const result=await d.backupLibrary(entries=>approveLibrary(entries,enableAuto),enableAuto);
  if(result?.issues?.length){const target=$('storage-library-issues');target.replaceChildren();for(const item of result.issues)target.append(node('p',item.label+': '+item.message));target.hidden=false;}else $('storage-library-issues').hidden=true;
 }catch(e){window.StewardBridge?.notice?.(e.message);}renderStorage();
}
$('storage-library').onclick=()=>void reviewLibrary(false);
async function findFolder(){
 if(folderBusy)return;
 const d=window.StewardDriveArchive,run=++folderRun;
 folderBusy=true;folderId=null;folderMessage='Looking for the private Steward folder…';renderStorage();
 const current=()=>run===folderRun&&d.status().connected;
 try{
  const id=await d.locateExistingFolder();if(!current())return;
  folderId=id;folderMessage=id?'Private Steward folder verified. Open it using the link below.':'No marked private Steward folder found yet. Steward creates it when saving a new backup.';
 }catch(e){if(run===folderRun)folderMessage='Folder lookup needs attention: '+String(e.message||e)+'. Existing copies are kept.';}
 finally{if(run===folderRun){folderBusy=false;renderStorage();}}
}
if($('storage-find-folder'))$('storage-find-folder').onclick=()=>void findFolder();
$('storage-book-sync').onchange=e=>{if(e.target.checked&&!window.confirm('Automatically upload account-owned books and saved narration, and download verified matching files and audio on this device? This uses your Drive quota and device storage. Existing files are kept; older unreviewed attachments still require the library review. Transfers run while Steward is open and Drive is authorized.')){renderStorage();return;}try{window.StewardDriveArchive.setBookSync(e.target.checked);}catch(err){window.StewardBridge?.notice?.(err.message);}renderStorage();};
$('storage-incoming-reset').onclick=async()=>{if(!window.confirm('Allow automatically receiving previously removed book and audio copies on this device again?'))return;try{const d=window.StewardDriveArchive;for(const b of window.StewardBridge.snapshot().books){for(const kind of ['book','audio'])if(d.isExcluded(b.id,kind))await d.changeIncomingExclusion(b.id,kind,false);}}catch(err){window.StewardBridge?.notice?.(err.message);}renderStorage();};
$('storage-books').onchange=async e=>{
 if(e.target.checked){await reviewLibrary(true);}
 else{try{window.StewardDriveArchive.setLibraryAuto(false);}catch(err){window.StewardBridge?.notice?.(err.message);}renderStorage();}
};
for(const [id,method,what] of [['storage-audio','setAuto','saved narration']])$(id).onchange=e=>{
 if(e.target.checked&&!window.confirm('Automatically encrypt and archive your personal '+what+' to private Drive? Existing local files stay. Your Drive quota is used.')){e.target.checked=false;return;}
 try{window.StewardDriveArchive[method](e.target.checked);}catch(err){window.StewardBridge?.notice?.(err.message);}renderStorage();
};
$('storage-unmetered').onchange=e=>{write(METER,e.target.checked);window.StewardDriveArchive?.retryBooks();window.StewardDriveArchive?.retry();schedule();};
$('storage-compact').onchange=async e=>{
 const c=window.StewardCompactAudio;if(e.target.checked&&!await c.supported()){window.StewardBridge?.notice?.('Compact audio is unsupported here. WAV will be retained.');e.target.checked=false;return;}
 c.setEnabled?.(e.target.checked);renderStorage();
};
window.addEventListener('steward:narration-owner',()=>void account());
window.addEventListener('storage',e=>{if(e.key==='steward.cloud.owner'){closePopover();resetFolderFeedback();++serial;scope='';rows=[];tasks.clear();previousDrive=previousVoice=null;const issues=$('storage-library-issues');if(issues){issues.replaceChildren();issues.hidden=true;}schedule();}else if(e.key?.startsWith(NS))schedule();});
window.addEventListener('steward:whole-audio',queueNotice);
window.addEventListener('steward:voices',voiceNotice);
window.addEventListener('steward:saved-audio',schedule);
window.StewardDriveArchive?.subscribe(driveNotice);
navigator.connection?.addEventListener?.('change',()=>{if(!metered()){window.StewardDriveArchive?.retryBooks();window.StewardDriveArchive?.retry();}schedule();});
navigator.serviceWorker?.addEventListener?.('message',e=>{if(e.data?.type==='STEWARD_OPEN_ACTIVITY')openActivity();});
window.StewardActivity=Object.freeze({post,mark,remove,clearUpdates,start,progress,finish,render,placeQueue,closePopover,metered,activeTasks:()=>[...tasks.values()].map(t=>t.label),busy:()=>tasks.size>0});
load();void account();voiceNotice();driveNotice();render();
if(new URL(location.href).searchParams.get('activity')==='1')openActivity();
})();
