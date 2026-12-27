/* Optional aggregate reporting; never sends private spiritual records. */
(()=>{
"use strict";
const $=id=>document.getElementById(id),consent=$("privacy-consent"),reportStatus=$("privacy-report-status"),feedback=$("privacy-feedback-send"),feedbackStatus=$("privacy-feedback-status"),deletion=$("privacy-delete"),deleteStatus=$("privacy-delete-status"),admin=$("privacy-admin"),adminStatus=$("privacy-admin-status"),results=$("privacy-admin-results"),refresh=$("privacy-admin-refresh");
if(!consent||!admin||!results)return;
const key="steward.privacy.reporting.v1",day=()=>Math.floor(Date.now()/86400000),release=Number($("app-version")?.dataset.releaseVersion);
const labels={first_open:"First reported browser-days",return_open:"Returning browser-days",setup_ready:"Setup-ready browser-days",sync_failure:"Sync failure reports",sync_conflict:"Sync conflict reports",feedback_navigation:"Navigation feedback",feedback_technical:"Technical feedback",feedback_other:"Other feedback"};
let connection=null,caps=null,authorized=false,loading=false,deleteBusy=false,blocked=false,epoch=0,deleteMessage="";
const withdrawn=new Set();
const read=()=>{try{const v=JSON.parse(localStorage.getItem(key)||"null");return v&&v.uid===connection?.uid?v:null;}catch{return null;}};
function write(v){try{localStorage.setItem(key,JSON.stringify(v));return true;}catch{return false;}}
const choice=()=>read()?.enabled===true&&!withdrawn.has(connection?.uid),available=()=>Boolean(connection&&caps?.metricsEnabled===true&&!blocked);
function render(){
 consent.checked=choice();consent.disabled=!available()&&!choice();
 reportStatus.textContent=available()?(choice()?"Reporting is on for this browser and account.":"Reporting is off. Plan sync works independently."):(choice()?"Reporting is paused. You may withdraw consent now.":"Reporting is off. Sign in and connect to an enabled reporting service to opt in.");
 feedback.disabled=!available()||!navigator.onLine;
 deletion.disabled=deleteBusy||!connection||!caps?.deletionEnabled||!navigator.onLine;
 deleteStatus.textContent=deleteMessage||(blocked?"Cloud plan deletion is locked. Retry account removal to finish.":!connection?"Sign in to manage your cloud account.":caps?.deletionEnabled?"Ready. Export a backup first if needed.":"Account deletion is not activated yet. Contact the project administrator for assistance.");
 admin.hidden=!authorized||blocked;
}
async function send(metric,slot,requiresConsent=true){
 if(!available()||!navigator.onLine||!Number.isInteger(release)||release<32||!Object.hasOwn(labels,metric))return "unavailable";
 const old=read()||{uid:connection.uid,enabled:false,seen:false};
 if(requiresConsent&&!choice())return "off";
 const today=day(),sent=old.day===today&&old.sent&&typeof old.sent==="object"?old.sent:{};
 if(sent[slot])return "already";
 if(!write({uid:connection.uid,enabled:choice(),seen:old.seen===true||slot==="open",day:today,sent:{...sent,[slot]:true}}))return "unavailable";
 if(metric==="first_open"&&old.seen===true)metric="return_open";
 try{await connection.send(today,release,metric);return "sent";}catch{return "unconfirmed";}
}
function openReport(){if(!choice()||!available())return;void send("first_open","open");if(window.StewardBridge?.isSetupReady?.()===true)reportSetup();}
function reportSetup(){void send("setup_ready","setup");}
function technical(kind){if(kind==="failure"||kind==="conflict")void send("sync_"+kind,"sync_"+kind);}
consent.addEventListener("change",()=>{
 if(!connection||consent.checked&&!available()){render();return;}
 const old=read()||{uid:connection.uid,seen:false,sent:{}};
 const enabled=consent.checked;
 if(!enabled)withdrawn.add(connection.uid);
 const saved=write({...old,uid:connection.uid,enabled});
 if(saved&&enabled)withdrawn.delete(connection.uid);
 render();
 if(!saved){withdrawn.add(connection.uid);render();reportStatus.textContent="Reporting stopped for this session, but your choice could not be stored. Clear site data or update browser storage before reopening.";return;}
 if(enabled)openReport();
});
feedback.addEventListener("click",async()=>{
 const metric=$("privacy-feedback-kind").value;
 if(!["feedback_navigation","feedback_technical","feedback_other"].includes(metric))return;
 const token=epoch;feedback.disabled=true;
 const result=await send(metric,"feedback",false);
 if(token!==epoch)return;
 feedbackStatus.textContent=result==="sent"?"Thank you. Your category was added to the combined totals.":result==="already"?"A feedback report has already been attempted today on this browser.":result==="unconfirmed"?"Delivery could not be confirmed. No automatic retry.":"Feedback is unavailable right now.";render();
});
function node(tag,value,cls){const el=document.createElement(tag);if(value!==undefined)el.textContent=String(value);if(cls)el.className=cls;return el;}
function renderTotals(rows){
 const sums=Object.fromEntries(Object.keys(labels).map(k=>[k,0])),byRelease=new Map(),byDay=new Map();
 for(const row of rows){
  if(!Number.isInteger(row.day)||!Number.isInteger(row.release))continue;
  const count=k=>Number.isSafeInteger(row[k])&&row[k]>=0?row[k]:0;
  for(const k of Object.keys(labels))sums[k]+=count(k);
  const opens=count("first_open")+count("return_open");
  byDay.set(row.day,(byDay.get(row.day)||0)+opens);byRelease.set(row.release,(byRelease.get(row.release)||0)+opens);
 }
 const grid=node("div",undefined,"privacy-metrics");
 for(const [label,value] of [["Reported browser-days",sums.first_open+sums.return_open],...Object.entries(labels).map(([k,v])=>[v,sums[k]])]){
  const tile=node("div",undefined,"privacy-metric");tile.append(node("strong",value),node("span",label));grid.append(tile);
 }
 function section(title,entries,format){const wrap=node("section");wrap.append(node("h3",title));const list=node("ul");for(const [k,v] of entries)list.append(node("li",format(k)+" — "+v+" reporting opens"));wrap.append(entries.length?list:node("p","No reported opens."));return wrap;}
 results.replaceChildren(grid,section("Reporting opens by UTC day",[...byDay].sort((a,b)=>b[0]-a[0]),n=>new Date(n*86400000).toISOString().slice(0,10)),section("Reporting opens by release",[...byRelease].sort((a,b)=>b[0]-a[0]),n=>"v"+n));
}
refresh.addEventListener("click",async()=>{
 if(!authorized||blocked||!connection||loading)return;
 const token=epoch;loading=true;refresh.disabled=true;results.replaceChildren();adminStatus.textContent="Checking administrator access…";
 try{const rows=await connection.loadTotals(day()-29);if(token!==epoch)return;renderTotals(rows);adminStatus.textContent=rows.length>=200?"Showing up to 200 daily release documents; totals may be incomplete.":"Loaded "+rows.length+" daily release documents.";}
 catch{if(token===epoch){results.replaceChildren();adminStatus.textContent="Totals unavailable or access no longer authorized.";}}
 finally{if(token===epoch){loading=false;refresh.disabled=false;}}
});
deletion.addEventListener("click",async()=>{
 if(!connection||!caps?.deletionEnabled||deleteBusy||!navigator.onLine)return;
 if(window.prompt("Permanently delete your Steward sign-in and synced plan? Export a backup first. This does not delete your Google account, original book files or separate Google Drive book/narration archives. If you want those archives removed, manage them in Drive first. Restore or export wanted recordings before account deletion; a recreated Steward account may not be able to decrypt old archives, even with the recovery key. Type DELETE to confirm.")!=="DELETE")return;
 const token=epoch;deleteBusy=true;deleteMessage="Confirm your Google identity to continue.";render();
 try{const outcome=await connection.deleteAccount();if(token!==epoch)return;deleteMessage=outcome==="plan-deleted"?"Cloud plan removed and protected from recreation. Sign-in removal did not finish. Retry account deletion.":outcome==="deleted"?"Steward account removed. Clear site data on your other devices if needed.":outcome==="cancelled"?"Deletion cancelled or unavailable. No deletion was attempted.":"Deletion was not confirmed. Reopen online and check account status before retrying.";}
 catch{if(token===epoch)deleteMessage="Deletion was not confirmed. Reopen online and check account status before retrying.";}
 finally{if(token===epoch){deleteBusy=false;render();}}
});
async function connect(next){
 const token=++epoch;connection=next;caps=null;authorized=false;loading=false;deleteBusy=false;blocked=false;deleteMessage="";
 admin.hidden=true;results.replaceChildren();adminStatus.textContent="";refresh.disabled=false;feedbackStatus.textContent="";render();
 window.StewardDetailedFeedback?.reset?.();window.StewardPrivateExtras?.connect?.(null);
 if(!next||!navigator.onLine)return;
 try{const config=await next.loadConfig();if(token!==epoch||config?.version!==1)return;
  const deleted=await next.isDeleted();if(token!==epoch)return;
  const allowed=deleted?false:await next.isAdmin();if(token!==epoch)return;
  caps=config;blocked=deleted;authorized=allowed;render();openReport();window.StewardDetailedFeedback?.connect?.(next,config,allowed,deleted);window.StewardPrivateExtras?.connect?.(deleted?null:next,config);
 }catch{if(token===epoch){caps=null;authorized=false;render();}}
}
function markDeleted(){window.StewardDetailedFeedback?.reset?.();window.StewardPrivateExtras?.connect?.(null);blocked=true;authorized=false;results.replaceChildren();if(connection)withdrawn.add(connection.uid);const v=read();if(v)write({...v,enabled:false});render();}
window.StewardPrivacy=Object.freeze({connect,render,reportSetup,technical,markDeleted});
window.addEventListener("online",()=>{if(connection&&!deleteBusy)void connect(connection);});
window.addEventListener("offline",render);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)openReport();});
render();
})();
