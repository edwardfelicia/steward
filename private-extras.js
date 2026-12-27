/* Explicit private extras; server capabilities are default-off. */
(function(root){
'use strict';
const doc=root.document,panel=doc?.getElementById('private-extras');
if(!panel)return;
let conn=null,caps=null,epoch=0;
const key=uid=>'steward.shared-preparation.v1.'+uid;
function requested(){try{return !!root.__stewardNarrationOwner&&localStorage.getItem(key(root.__stewardNarrationOwner))==='1';}catch{return false;}}
function render(){
 const enabled=caps?.privateExtrasRulesVersion===1,bookmark=enabled&&caps?.listeningBookmarksEnabled===true,coord=enabled&&caps?.preparationLeasesEnabled===true;
 panel.hidden=!(bookmark||coord||requested());panel.replaceChildren();
 const heading=doc.createElement('h3');heading.textContent='Private listening across devices';panel.append(heading);
 const status=doc.createElement('p');status.setAttribute('role','status');
 if(bookmark){const info=doc.createElement('p');info.textContent='Sync up to 40 encrypted listening bookmarks with matching sources and voices. Other devices receive them when you choose Sync. Device clock differences may affect which bookmark wins. No audio is uploaded by this action.';const b=doc.createElement('button');b.type='button';b.className='btn secondary';b.textContent='Sync listening bookmarks';
 b.onclick=async()=>{const token=epoch;b.disabled=true;try{const n=await conn.syncListeningBookmarks();if(token===epoch)status.textContent=n+' encrypted bookmarks synchronized. Reopen the matching reading to resume.';}catch(e){if(token===epoch)status.textContent=e.message||'Bookmark sync not confirmed.';}finally{if(token===epoch)b.disabled=false;}};panel.append(info,b);}
 if(coord||requested()){
 const label=doc.createElement('label'),check=doc.createElement('input');check.type='checkbox';check.checked=requested();check.disabled=!coord&&!check.checked;
 label.append(check,doc.createTextNode(' Coordinate whole-book preparation across my devices'));
 const info=doc.createElement('p');info.textContent='Optional. Requires unlocked private sync, connected Drive, automatic narration backup and receiving. Only one cooperating device prepares at a time. If coordination is unavailable, the queue pauses and keeps checkpoints. Turn off to prepare locally. Old clients and network partitions can still duplicate unfinished work.';
 check.onchange=()=>{const uid=root.__stewardNarrationOwner;if(!uid||check.checked&&(!coord||!conn)){render();return;}try{localStorage.setItem(key(uid),check.checked?'1':'0');root.StewardLocalReader?.suspendQueue?.();status.textContent=check.checked?'Coordination enabled on this device.':'Local preparation enabled.';}catch{render();}};
 panel.append(label,info);
 }
 panel.append(status);
}
function connect(next,config=null){epoch++;conn=next;caps=config;render();}
const coordinationReady=()=>requested()&&!!conn&&conn.uid===root.__stewardNarrationOwner&&caps?.privateExtrasRulesVersion===1&&caps?.preparationLeasesEnabled===true&&navigator.onLine;
async function acquire(){
 if(!requested())return null;
 const unavailable=()=>Error('Shared preparation is unavailable. Resume when online or turn off coordination.');
 if(!coordinationReady())throw unavailable();
 const token=epoch,connection=conn,uid=conn.uid;
 const current=()=>token===epoch&&conn===connection&&root.__stewardNarrationOwner===uid&&coordinationReady();
 const lease=await connection.acquirePreparationLease();
 if(!current()){await lease?.release(false);throw unavailable();}
 if(!lease)return null;
 // Recheck the local capability and account at every preparation
 // checkpoint, not only on the next server-side lease renewal.
 return Object.freeze({
  valid:()=>current()&&lease.valid(),
  release:confirmed=>lease.release(confirmed===true&&current()&&lease.valid())
 });
}
root.StewardPrivateExtras=Object.freeze({connect,requested,acquire});
root.addEventListener('steward:narration-owner',()=>connect(null));render();
})(window);
