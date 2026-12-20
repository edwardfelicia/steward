/* Curated public Bible audio only. No access to private libraries or Drive. */
(function(root){
'use strict';
const SOURCES=Object.freeze([
 Object.freeze({id:'web-public-mpj',label:'World English Bible — Michael Paul Johnson',edition:'World English Bible (source edition, not WEB Updated)',url:'https://ebible.org/webaudio/',rights:'Public-domain recording; publisher source page identifies the narrator.'}),
 Object.freeze({id:'web-public-henson',label:'World English Bible — Winfred W. Henson',edition:'World English Bible (source edition, not WEB Updated)',url:'https://ebible.org/eng-web/audio/',rights:'Publisher explicitly permits free download, copy and listening.'})
]);
function validateCatalog(raw){
 if(!raw||raw.version!==1||!Array.isArray(raw.entries)||raw.entries.length>24)throw Error('Invalid public narration catalog.');
 let total=0;const keys=new Set();
 const entries=raw.entries.map(e=>{
  const fields=['id','edition','reference','voice','path','bytes','sha256','source','rightsReviewed'];
  if(!e||Object.keys(e).length!==fields.length||fields.some(k=>!Object.hasOwn(e,k))||!['BSB','WEB Updated'].includes(e.edition)||typeof e.id!=='string'||!/^[a-z0-9-]{1,64}$/.test(e.id)||keys.has(e.id)||e.path!=='assets/public-narration/'+e.id+'.ogg'||typeof e.reference!=='string'||!/^[1-3]? ?[A-Za-z ]{2,30} [1-9][0-9]{0,2}$/.test(e.reference)||typeof e.voice!=='string'||!/^Kokoro [A-Za-z ]{2,40}$/.test(e.voice)||!Number.isSafeInteger(e.bytes)||e.bytes<128||e.bytes>8*1024*1024||typeof e.sha256!=='string'||!/^[a-f0-9]{64}$/.test(e.sha256)||e.source!==(e.edition==='BSB'?'https://berean.bible/terms.htm':'https://ebible.org/Scriptures/details.php?id=engwebu')||e.rightsReviewed!==true)throw Error('Unapproved public narration entry.');
  keys.add(e.id);total+=e.bytes;return {...e};
 });
 if(total>48*1024*1024)throw Error('Public narration catalog exceeds release allowance.');
 return entries;
}
if(typeof module==='object'&&module.exports){module.exports={SOURCES,validateCatalog};return;}
const doc=root.document,open=doc?.getElementById('public-narration-open');
if(!open)return;
const dialog=doc.createElement('dialog');dialog.className='steward-extension-dialog';dialog.id='public-narration-dialog';dialog.setAttribute('aria-labelledby','public-narration-title');doc.body.append(dialog);
let objectUrl=null,controller=null,player=null,epoch=0;
function clear(){epoch++;controller?.abort();controller=null;if(player){player.pause();player.removeAttribute('src');player.load();player.remove();player=null;}if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;}
const make=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const title=()=>{const n=make('h2','Public Bible narration');n.id='public-narration-title';return n;};
function btn(text,fn){const b=make('button',text);b.type='button';b.className='btn secondary';b.onclick=fn;return b;}
async function bytesFor(e,signal){
 const url=new URL(e.path,new URL('./',location.href)),res=await fetch(url,{signal,credentials:'omit',redirect:'error'});
 if(!res.ok||!res.body)throw Error('Recording unavailable.');
 const reader=res.body.getReader(),parts=[];let count=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>e.bytes)throw Error('Unexpected recording size.');parts.push(value);}}finally{if(count!==e.bytes)try{await reader.cancel();}catch{}}
 if(count!==e.bytes)throw Error('Incomplete recording.');
 const data=new Uint8Array(count);let at=0;for(const part of parts){data.set(part,at);at+=part.length;}
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==e.sha256||String.fromCharCode(...data.slice(0,4))!=='OggS')throw Error('Recording integrity check failed.');return data;
}
async function browse(){
 if(doc.querySelector('dialog[open]:not(#public-narration-dialog)')||!doc.getElementById('public-family-view')?.hidden)return;
 clear();const token=epoch,close=btn('Close',()=>dialog.close()),status=make('p','Loading the small curated catalog…'),list=make('div');status.setAttribute('role','status');
 const external=make('section');external.append(make('h3','Publisher-hosted recordings'),make('p','These open the publisher’s own site. No account, private Drive or personal file is shared by Steward. The source edition may differ from WEB Updated.'));
 for(const s of SOURCES){const link=make('a',s.label);link.href=s.url;link.target='_blank';link.rel='noopener noreferrer';external.append(link,make('p',s.edition+' — '+s.rights));}
 dialog.replaceChildren(title(),make('p','Public recordings are separate from your private books and saved narration. Listening never completes a reading.'),external,make('h3','Steward-curated recordings'),status,list,close);
 if(!dialog.open)dialog.showModal();
 try{controller=new AbortController();const res=await fetch(new URL('assets/public-narration/catalog.json',new URL('./',location.href)),{signal:controller.signal,credentials:'omit',redirect:'error'});if(!res.ok)throw Error();const entries=validateCatalog(await res.json());if(token!==epoch||!dialog.open)return;
 status.textContent=entries.length?'Choose a verified recording.':'No Steward-curated recordings have been published yet. The publisher links above are available online.';
 for(const e of entries){const row=make('section');row.className='panel';row.append(make('strong',e.edition+' '+e.reference),make('p',e.voice),btn('Load recording',async()=>{
  clear();const t=epoch;controller=new AbortController();status.textContent='Verifying recording…';
  try{const data=await bytesFor(e,controller.signal);if(t!==epoch||!dialog.open)return;objectUrl=URL.createObjectURL(new Blob([data],{type:'audio/ogg'}));player=make('audio');player.controls=true;player.preload='none';player.src=objectUrl;player.addEventListener('play',()=>root.StewardReaderAudio?.stop?.());row.append(player);status.textContent='Verified. Press Play to listen.';}catch(err){if(t===epoch)status.textContent=err.message||'Recording not available.';}
 }));list.append(row);}
 }catch{if(token===epoch)status.textContent='Curated catalog unavailable. Publisher links are still shown.';}
}
dialog.addEventListener('close',clear);root.StewardReaderAudio?.subscribe?.(s=>{if(player&&['playing','buffering','preparing'].includes(s.state))player.pause();});root.addEventListener('pagehide',clear);
open.addEventListener('click',browse);
})(typeof window!=='undefined'?window:globalThis);
