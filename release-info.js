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
let checking=false,knownHistory=null;
function readManifest(value){
 if(!value||!Number.isSafeInteger(value.version)||value.version<1||!Array.isArray(value.history))throw Error("Invalid release information");
 const history=value.history.filter(item=>item&&Number.isSafeInteger(item.version)&&item.version>0&&item.version<=value.version&&
   typeof item.title==="string"&&typeof item.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)&&
   Array.isArray(item.changes)&&item.changes.every(x=>typeof x==="string")&&Array.isArray(item.prs));
 if(!history.some(item=>item.version===value.version))throw Error("Release information is incomplete");
 return {version:value.version,history:history.slice().sort((a,b)=>b.version-a.version)};
}
function describeVersion(latest){
 if(latest>loaded)return {text:"Update available: v"+latest+". Reload or reopen Steward to receive it.",reload:true};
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
 if(checking)return;
 checking=true;checkButton.disabled=true;reloadButton.hidden=true;
 status.textContent="Checking the published version…";
 try{
   const manifest=await getManifest(true);
   knownHistory=manifest;
   const result=describeVersion(manifest.version);
   status.textContent=result.text;reloadButton.hidden=!result.reload;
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
checkButton.addEventListener("click",check);
reloadButton.addEventListener("click",()=>window.location.reload());
window.StewardRelease=Object.freeze({check});
if(document.getElementById("screen-updates")?.hidden===false)check();
})();
