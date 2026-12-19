/* Experimental personal Drive archive. Explicit Drive consent + unlocked private sync only.
 * No Firebase Storage, no public sharing, no refresh tokens or plaintext token storage.
 * Explicit connection on a remembered private device keeps an encrypted short-lived session. */
(function(root){
'use strict';
const API='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3/files',TYPE='steward-narration-v1',PROBE='steward-drive-probe-v1',BOOK='steward-book-v1',BIBLE='steward-bible-v1',MAX=66*1024*1024;
const FOLDER_MIME='application/vnd.google-apps.folder',FOLDER_NAME='Steward',FOLDER_MARKER='stewardArchiveFolder',FOLDER_VERSION='v1';
const VOICES=new Set('af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' '));
const hex=/^[a-f0-9]{64}$/,idOK=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{8,150}$/.test(s);
const store=()=>root.StewardSavedAudio;
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof data==='string'?new TextEncoder().encode(data):data)),x=>x.toString(16).padStart(2,'0')).join('');
const archiveKey=(source,voice)=>{if(!hex.test(source)||!VOICES.has(voice))throw Error('Invalid archive identity.');return digest(JSON.stringify([TYPE,source,voice]));};
const field=type=>[BOOK,BIBLE].includes(type)?'fileKind':'voice';
const markerOK=(type,v)=>type===BIBLE?['epub','pdf','json'].includes(v):type===BOOK?['epub','pdf'].includes(v):VOICES.has(v);
function validFolder(f){return idOK(f?.id)&&f.ownedByMe===true&&f.shared===false&&f.trashed===false&&f.mimeType===FOLDER_MIME&&f.appProperties?.[FOLDER_MARKER]===FOLDER_VERSION;}
function validFile(f,type=TYPE){return idOK(f?.id)&&f.ownedByMe===true&&f.shared===false&&f.trashed===false&&f.appProperties?.stewardArchive===type&&hex.test(f.appProperties?.stewardKey||'')&&markerOK(type,f.appProperties?.[field(type)])&&Number.isSafeInteger(Number(f.size))&&Number(f.size)>36&&Number(f.size)<=MAX;}
// Domain-separated authenticated encryption; the key is never serialized or sent to Drive.
function envelope(key,uid,valid){
 const enc=new TextEncoder();
 const magic=kind=>enc.encode(kind===BIBLE?'STWBI01\n':kind===BOOK?'STWBK01\n':'STWDRV1\n');
 const aad=(id,kind)=>{if(!hex.test(id)||![TYPE,BOOK,BIBLE].includes(kind))throw Error('Invalid archive identity.');return enc.encode(JSON.stringify([kind===BIBLE?'steward-drive-bible':kind===BOOK?'steward-drive-book':'steward-drive-narration',1,uid,id]));};
 const check=()=>{if(!valid())throw Error('Private sync or account changed.');};
 return {async seal(file,id,kind=TYPE){
  check();if(!(file instanceof Blob)||file.size<14||file.size>MAX-36)throw Error('Archive exceeds its size limit.');
  const plain=await file.arrayBuffer(),iv=crypto.getRandomValues(new Uint8Array(12));
  try{check();const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,kind),tagLength:128},key,plain);check();return new Blob([magic(kind),iv,cipher],{type:'application/octet-stream'});}finally{new Uint8Array(plain).fill(0);}
 },async open(file,id,kind=TYPE){
  check();if(!(file instanceof Blob)||file.size<50||file.size>MAX)throw Error('Invalid encrypted archive.');
  const prefix=new Uint8Array(await file.slice(0,20).arrayBuffer());if(!magic(kind).every((x,i)=>prefix[i]===x))throw Error('Unknown encrypted archive format.');
  const cipher=await file.slice(20).arrayBuffer();check();
  let plain;try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:prefix.slice(8),additionalData:aad(id,kind),tagLength:128},key,cipher);}catch{throw Error('Drive archive authentication failed. Check the account, recovery key and file.');}
  try{check();return new Blob([plain],{type:'application/octet-stream'});}finally{new Uint8Array(plain).fill(0);}
 }};
}
// This is a trusted-device short-lived access-token envelope, NOT an OAuth refresh token.
const TAB_AUTH_KEY='steward.drive.tab-session.v1',TAB_AUTH_MS=45*60*1000;
function tabAuthorization(key,uid,valid,storage,now=()=>Date.now()){
 const enc=new TextEncoder(),dec=new TextDecoder();
 const aad=expiry=>enc.encode(JSON.stringify(['steward-drive-tab-session',1,uid,expiry]));
 const remove=raw=>{try{if(raw===undefined||storage.getItem(TAB_AUTH_KEY)===raw)storage.removeItem(TAB_AUTH_KEY);}catch{}};
 const acceptable=expiry=>Number.isSafeInteger(expiry)&&expiry>now()&&expiry-now()<=TAB_AUTH_MS;
 return {clear:()=>remove(),async write(token,expiresAt){
  if(!valid()||!acceptable(expiresAt)||typeof token!=='string'||!token||token.length>8192)return false;
  try{const iv=crypto.getRandomValues(new Uint8Array(12)),bytes=enc.encode(token);
   let cipher;try{cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(expiresAt),tagLength:128},key,bytes);}finally{bytes.fill(0);}
   if(!valid()||!acceptable(expiresAt))return false;
   storage.setItem(TAB_AUTH_KEY,JSON.stringify({v:1,expiresAt,iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))}));return true;
  }catch{return false;}
 },async read(){
  if(!valid())return null;let raw;
  try{raw=storage.getItem(TAB_AUTH_KEY);if(!raw)return null;if(raw.length>100000)throw Error('Invalid tab authorization');
   const r=JSON.parse(raw);if(r.v!==1||!acceptable(r.expiresAt)||!Array.isArray(r.iv)||r.iv.length!==12||!Array.isArray(r.cipher)||r.cipher.length<17||r.cipher.length>32784||![...r.iv,...r.cipher].every(n=>Number.isInteger(n)&&n>=0&&n<=255))throw Error('Expired or invalid tab authorization');
   const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(r.iv),additionalData:aad(r.expiresAt),tagLength:128},key,new Uint8Array(r.cipher)));
   try{if(!valid()||!acceptable(r.expiresAt)||storage.getItem(TAB_AUTH_KEY)!==raw)return null;const accessToken=dec.decode(plain);if(!accessToken||accessToken.length>8192)throw Error('Invalid tab authorization');return {accessToken,expiresAt:r.expiresAt};}finally{plain.fill(0);}
  }catch{if(raw!==undefined)remove(raw);return null;}
 }};
}
// Renewable sessions supply a fresh short-lived access token on demand.
// Legacy v55 sessions continue to use their existing static token.
async function accessTokenFor(session){
 const check=()=>{if(!session.valid()||session.signal?.aborted)throw Error('Drive connection or account changed.');};
 check();let token;
 try{token=typeof session.getAccessToken==='function'?await session.getAccessToken():session.accessToken;}
 catch(e){check();if(['reconnect_required','unauthenticated','account_deleted','account_changed','not_enabled'].includes(e?.code))throw Object.assign(Error('Drive authorization needs attention. Reconnect when ready.'),{authExpired:true});throw e;}
 check();
 if(typeof token!=='string'||!token||token.length>16384||/[\r\n]/.test(token))throw Object.assign(Error('Drive authorization is unavailable.'),{authExpired:true});
 return token;
}
function createClient(session,fetcher=root.fetch.bind(root)){
 const signal=session.signal,fields='id,size,sha256Checksum,ownedByMe,shared,trashed,appProperties';
 const folderFields='id,name,mimeType,ownedByMe,shared,trashed,appProperties,createdTime',moveFields=fields+',parents,mimeType,capabilities(canMoveItemWithinDrive)';
 let folderTask=null;

 function check(){if(!session.valid()||signal?.aborted)throw Error('Drive connection or account changed.');}
 async function request(url,opts={},allow308=false){
  check();const u=new URL(url);
  if(u.origin!=='https://www.googleapis.com'||!(u.pathname.startsWith('/drive/v3/')||u.pathname==='/upload/drive/v3/files'))throw Error('Unapproved Drive destination.');
  const renewable=typeof session.getAccessToken==='function',readOnly=(opts.method||'GET').toUpperCase()==='GET';
  for(let attempt=0;attempt<2;attempt++){
   const token=await accessTokenFor(session);check();let res;
   try{
    const timeout=typeof AbortSignal.timeout==='function'&&typeof AbortSignal.any==='function'?AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(opts.method==='PUT'?300000:90000)]):signal;
    res=await fetcher(u.href,{...opts,headers:{...opts.headers,Authorization:'Bearer '+token},signal:timeout,credentials:'omit',redirect:'error',cache:'no-store'});
   }catch{check();throw Object.assign(Error('Drive could not be reached. Transfers will retry when online. Your saved audio is unchanged.'),{retryable:true});}
   check();
   if(res.status===401){
    if(renewable)session.invalidateAccessToken?.(token);
    if(renewable&&readOnly&&attempt===0)continue;
    // Never replay a write here. Explicit retry must reconcile the catalog.
    throw Object.assign(Error('Drive authorization expired. Reconnect when you need to sync. Local files are kept.'),{authExpired:true});
   }
   if(!res.ok&&!(allow308&&res.status===308))throw Object.assign(Error(res.status===403?'Drive permission, API access or storage quota needs attention. Local files were kept.':res.status===429?'Drive request limit reached. Transfers will retry; local audio is kept.':'Drive transfer failed. Local audio is kept.'),{retryable:res.status===429||res.status>=500});
   return res;
  }
 }
 // Discover only folders marked by Steward. Never adopt a folder by name,
 // use a shared folder, broaden the Drive scope, or silently upload to root.
 async function findFolder(){
  const found=[];let pageToken='';const seen=new Set();
  for(let n=0;n<30;n++){
   const p=new URLSearchParams({q:"trashed = false and 'me' in owners and mimeType = '"+FOLDER_MIME+"' and appProperties has { key='"+FOLDER_MARKER+"' and value='"+FOLDER_VERSION+"' }",fields:'nextPageToken,incompleteSearch,files('+folderFields+')',pageSize:'100',spaces:'drive'});
   if(pageToken)p.set('pageToken',pageToken);
   const r=await (await request(API+'/files?'+p)).json();
   if(r.incompleteSearch||!Array.isArray(r.files))throw Error('Could not verify the private Steward folder.');
   found.push(...r.files);
   if(!r.nextPageToken){
    const candidates=found.filter(validFolder).sort((a,b)=>String(a.createdTime||'').localeCompare(String(b.createdTime||''))||a.id.localeCompare(b.id));
    if(found.length&&!candidates.length)throw Error('The Steward folder is not private or accessible. Check Google Drive before backing up.');
    return candidates[0]||null;
   }
   if(typeof r.nextPageToken!=='string'||seen.has(r.nextPageToken))throw Error('Could not finish the Steward folder search.');
   seen.add(r.nextPageToken);pageToken=r.nextPageToken;
  }
  throw Error('Steward folder search exceeds its supported limit.');
 }
 async function checkFolder(id){
  if(!idOK(id))throw Error('Invalid Steward folder.');
  const f=await (await request(API+'/files/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(folderFields))).json();
  if(f.id!==id||!validFolder(f))throw Error('The Steward folder is no longer private or accessible.');
  return f;
 }
 async function ensureFolder(){
  check();if(folderTask)return folderTask;
  const task=(async()=>{
   let f=await findFolder();
   if(!f){
    f=await (await request(API+'/files?fields='+encodeURIComponent(folderFields),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:FOLDER_NAME,mimeType:FOLDER_MIME,appProperties:{[FOLDER_MARKER]:FOLDER_VERSION}})})).json();
    if(!validFolder(f))throw Error('Private Steward folder creation could not be confirmed.');
    // Another device may have created a folder concurrently. Prefer the
    // oldest visible marked private folder. Never delete duplicate folders.
    f=await findFolder()||f;
   }
   return checkFolder(f.id);
  })();
  folderTask=task;try{return await task;}finally{if(folderTask===task)folderTask=null;}
 }
 async function catalog(type=TYPE){
  if(![TYPE,BOOK,BIBLE].includes(type))throw Error('Invalid archive catalog.');
  const rows=[];let pageToken='';const seen=new Set();
  for(let n=0;n<30;n++){
   const p=new URLSearchParams({q:"trashed = false and 'me' in owners and appProperties has { key='stewardArchive' and value='"+type+"' }",fields:'nextPageToken,incompleteSearch,files('+fields+')',pageSize:'100',spaces:'drive'});
   if(pageToken)p.set('pageToken',pageToken);
   const r=await (await request(API+'/files?'+p)).json();if(r.incompleteSearch||!Array.isArray(r.files))throw Error('Drive archive catalog could not be fully verified.');
   for(const f of r.files)if(validFile(f,type))rows.push(f);
   if(!r.nextPageToken)return rows;
   if(typeof r.nextPageToken!=='string'||seen.has(r.nextPageToken))throw Error('Drive catalog could not finish.');seen.add(r.nextPageToken);pageToken=r.nextPageToken;
  }
  throw Error('Archive catalog exceeds the supported limit.');
 }
 async function get(file,type=TYPE,onProgress=()=>{}){
  if(!validFile(file,type))throw Error('Invalid Drive archive.');
  const r=await request(API+'/files/'+encodeURIComponent(file.id)+'?alt=media');
  if(!r.body?.getReader)throw Error('Streaming download unavailable.');
  const reader=r.body.getReader(),parts=[];let size=0;
  try{for(;;){const p=await reader.read();check();if(p.done)break;size+=p.value.length;if(size>MAX||size>Number(file.size))throw Error('Drive archive exceeds its declared size.');parts.push(p.value);onProgress(size/Number(file.size)*100);}}finally{try{await reader.cancel();}catch{}}
  if(size!==Number(file.size))throw Error('Drive archive is incomplete.');
  const blob=new Blob(parts,{type:'application/octet-stream'});
  if(file.sha256Checksum&&await digest(await blob.arrayBuffer())!==String(file.sha256Checksum).toLowerCase())throw Error('Drive archive checksum failed.');
  return blob;
 }
 // Only the one ID explicitly returned by Google Picker is fetched.
 async function selectedBook(id,onProgress=()=>{}){
  if(!idOK(id))throw Error('Invalid selected Drive file.');
  const m=await (await request(API+'/files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,size,trashed,sha256Checksum,capabilities(canDownload)')).json();
  const size=Number(m.size),name=String(m.name||''),kind=/\.epub$/i.test(name)?'epub':/\.pdf$/i.test(name)?'pdf':null;
  if(m.id!==id||m.trashed!==false||m.capabilities?.canDownload!==true||!kind||name.length>255||/[\x00-\x1f\x7f/\\]/.test(name)||!Number.isSafeInteger(size)||size<=0||size>40000000||!['application/epub+zip','application/pdf','application/octet-stream','application/zip'].includes(m.mimeType))throw Error('Choose a downloadable DRM-free EPUB or PDF under 40 MB.');
  if(m.mimeType==='application/pdf'&&kind!=='pdf'||m.mimeType==='application/epub+zip'&&kind!=='epub')throw Error('Selected file type does not match its name.');
  const response=await request(API+'/files/'+encodeURIComponent(id)+'?alt=media');
  if(!response.body?.getReader)throw Error('Streaming download is unavailable.');
  const reader=response.body.getReader(),parts=[];let count=0;
  try{for(;;){const part=await reader.read();check();if(part.done)break;count+=part.value.length;if(count>size||count>40000000)throw Error('Selected book exceeds its declared size.');parts.push(part.value);onProgress(count/size*100);}}finally{try{await reader.cancel();}catch{}}
  if(count!==size)throw Error('The selected book download is incomplete.');
  const file=new File(parts,name,{type:kind==='pdf'?'application/pdf':'application/epub+zip'});
  if(m.sha256Checksum&&await digest(await file.arrayBuffer())!==String(m.sha256Checksum).toLowerCase())throw Error('Selected book checksum failed.');
  check();return file;
 }
 async function quota(){try{const r=await (await request(API+'/about?fields=storageQuota(limit,usage)')).json();const q=r.storageQuota;return q&&q.limit!=null&&q.usage!=null&&Number.isFinite(Number(q.limit))&&Number.isFinite(Number(q.usage))?Math.max(0,Number(q.limit)-Number(q.usage)):null;}catch(e){if(e.authExpired)throw e;return null;}}
 async function locateFolder(){
  check();const f=await findFolder();return f?(await checkFolder(f.id)).id:null;
 }
 async function organize(approve,report=()=>{}){
  const progress=message=>{try{report(message);}catch{}};
  check();if(typeof approve!=='function')throw Error('Archive organization requires confirmation.');
  const entries=[];
  progress('Checking existing private book, Bible and narration archives…');
  for(const type of [BOOK,BIBLE,TYPE])for(const file of await catalog(type))entries.push({file,type});
  check();const unique=new Map(entries.map(r=>[r.file.id,r]));
  const rows=[...unique.values()];
  if(!rows.length)return {moved:0,already:0,skipped:0,failed:0,cancelled:false};
  if(!await approve(rows.length))return {moved:0,already:0,skipped:0,failed:0,cancelled:true};
  check();progress('Verifying the private Steward folder…');
  const folder=await ensureFolder();const result={moved:0,already:0,skipped:0,failed:0,cancelled:false,folderId:folder.id};
  progress('Organizing '+rows.length+' archives. Keep Steward open.');
  let checked=0;
  for(const {file,type} of rows){
   check();
   try{
    const latest=await (await request(API+'/files/'+encodeURIComponent(file.id)+'?fields='+encodeURIComponent(moveFields))).json();
    if(latest.id!==file.id||!validFile(latest,type)||latest.mimeType!=='application/octet-stream'||latest.appProperties.stewardKey!==file.appProperties.stewardKey||latest.appProperties[field(type)]!==file.appProperties[field(type)]||Number(latest.size)!==Number(file.size)||(file.sha256Checksum&&latest.sha256Checksum!==file.sha256Checksum)){result.skipped++;continue;}
    const parents=latest.parents??[];
    if(!Array.isArray(parents)||parents.length>1||parents.some(p=>!idOK(p))){result.skipped++;continue;}
    if(parents[0]===folder.id){result.already++;continue;}
    if(latest.capabilities?.canMoveItemWithinDrive!==true){result.skipped++;continue;}
    await checkFolder(folder.id);check();
    const params=new URLSearchParams({addParents:folder.id,fields:moveFields});
    if(parents.length)params.set('removeParents',parents[0]);
    const moved=await (await request(API+'/files/'+encodeURIComponent(file.id)+'?'+params,{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{}'})).json();
    if(moved.id!==file.id||!validFile(moved,type)||moved.appProperties.stewardKey!==file.appProperties.stewardKey||!Array.isArray(moved.parents)||moved.parents.length!==1||moved.parents[0]!==folder.id)throw Error('Archive move could not be confirmed.');
    result.moved++;
   }catch(e){check();if(e.authExpired)throw e;result.failed++;}
   finally{progress('Checked '+(++checked)+' of '+rows.length+' archives: '+result.moved+' moved, '+result.already+' already organized, '+(result.skipped+result.failed)+' need attention.');}
  }
  await checkFolder(folder.id);check();return result;
 }
 async function put(blob,key,voice,type=TYPE){
  if(![TYPE,PROBE,BOOK,BIBLE].includes(type))throw Error('Invalid archive kind.');
  if(!(blob instanceof Blob)||blob.size<36||blob.size>MAX||!hex.test(key)||!markerOK(type,voice))throw Error('Invalid encrypted archive.');
  const free=await quota();if(free!==null&&blob.size>free)throw Error('Not enough Google Drive storage. Existing local narration is unchanged.');
  const props={stewardArchive:type,stewardKey:key,[field(type)]:voice};
  // The synthetic connection probe stays independent of personal backups.
  // All new personal archives go directly into the private Steward folder.
  const folder=type===PROBE?null:await ensureFolder();
  const r=await request(UPLOAD+'?uploadType=resumable&fields='+encodeURIComponent(fields+(folder?',parents':'')),{method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/octet-stream','X-Upload-Content-Length':String(blob.size)},body:JSON.stringify({name:(type===PROBE?'steward-connection-test-':type===BIBLE?'steward-bible-':type===BOOK?'steward-book-':'steward-audio-')+key+'.steward-private',mimeType:'application/octet-stream',appProperties:props,...(folder?{parents:[folder.id]}:{})})});
  const location=r.headers.get('Location');if(!location)throw Error('Drive did not return an upload session.');
  const target=new URL(location);if(target.origin!=='https://www.googleapis.com'||target.pathname!=='/upload/drive/v3/files'||!target.searchParams.has('upload_id'))throw Error('Unapproved upload session.');
  // Per-portion upload is bounded; incomplete transfers preserve local audio.
  // A fresh retry re-lists completed files rather than overwriting an archive.
  const result=await (await request(target.href,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:blob})).json();
  if(!validFile(result,type)||result.appProperties.stewardKey!==key||result.appProperties[field(type)]!==voice||Number(result.size)!==blob.size||(folder&&(!Array.isArray(result.parents)||result.parents.length!==1||result.parents[0]!==folder.id)))throw Error('Drive upload could not be confirmed.');
  const expected=await digest(await blob.arrayBuffer());
  if(result.sha256Checksum?String(result.sha256Checksum).toLowerCase()!==expected:await digest(await (await get(result,type)).arrayBuffer())!==expected)throw Error('Drive upload integrity could not be verified.');
  return result;
 }
 async function trash(file,type=TYPE){
  if(!validFile(file,type))throw Error('Only matching Steward archives can be removed.');
  const latest=await (await request(API+'/files/'+encodeURIComponent(file.id)+'?fields='+encodeURIComponent(fields))).json();
  if(!validFile(latest,type)||latest.appProperties.stewardKey!==file.appProperties.stewardKey)throw Error('Drive archive changed. Refresh and confirm again.');
  const r=await (await request(API+'/files/'+encodeURIComponent(file.id)+'?fields=id,trashed',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})})).json();
  if(r.id!==file.id||r.trashed!==true)throw Error('Cloud deletion not confirmed.');
 }
 async function probe(){
  // This is synthetic test data, not a book or recording. The user's explicit
  // Connect & test action permits creation and trashing of just this file.
  check();const random=crypto.getRandomValues(new Uint8Array(32));
  const key=await digest(random),plain=new Blob(['Steward connection test ',random]);
  const sealed=await session.seal(plain,key);
  const file=await put(sealed,key,'am_michael',PROBE);
  let verified=false;
  try{
   const read=await session.open(await get(file,PROBE),key);
   if(await digest(await read.arrayBuffer())!==await digest(await plain.arrayBuffer()))throw Error('Drive connection test did not match.');
   verified=true;
  }finally{
   // Only the exact ID returned by this test can be trashed here. If cleanup
   // fails, do not proceed to personal data. Probe files never enter the audio catalog.
   try{await trash(file,PROBE);}catch{throw Error('Connection test cleanup failed. No narration was uploaded. A small steward-connection-test file may remain in your Drive.');}
  }
  if(!verified)throw Error('Drive connection test failed. No narration was uploaded.');
  return true;
 }
 return {catalog,get,put,trash,quota,probe,selectedBook,organize,locateFolder};
}
let connection=null,remote=[],bookRemote=[],bibleRemote=[],auto=false,bookAuto=false,bibleAuto=false,active=false,bookBusy=false,bookPaused=false,bookDirty=false,bookNotice='',paused=false,notice='',generation=0,refreshAt=0,controller=null,refreshTask=null,dirty=false,connecting=false,picking=false,freeBytes=null,catalogVersion=0;
let resumeAttempted=false,expiryTimer=null,updateHold=false,automaticBookBusy=false,interruptedForUpdate=false;
let retryTimer=null,retryDelay=2000,recoverConnection=false,recoverAudio=false,recoverBooks=false;
let receive=false,receiving=false,receiveNotice='',receiveTimer=null,receiveEpoch=0;const receiveScans=new Map();
const manualOperations=new Map();let automaticDownloads=0;
async function automaticDownload(fn){if(updateHold)return null;++automaticDownloads;try{return await fn();}finally{--automaticDownloads;}}
// User-initiated transfers and removals must finish; only automatic work may be interrupted.
async function manual(label,fn){if(updateHold)throw Error('Drive is paused for the Steward update.');const key={};manualOperations.set(key,label);try{return await fn();}finally{manualOperations.delete(key);emit();}}
const listeners=new Set();
function emit(){for(const f of listeners)try{f();}catch{}root.dispatchEvent?.(new Event('steward:voices'));}
function connected(){return !!connection&&connection.session.valid()&&!controller?.signal.aborted;}
function recovering(){return recoverConnection||recoverAudio||recoverBooks;}
function clearRetryTimer(){clearTimeout(retryTimer);retryTimer=null;}
function scheduleRecovery(delay=retryDelay){
 if(retryTimer!==null||!recovering()||updateHold||root.document?.hidden||root.navigator?.onLine===false)return;
 retryTimer=setTimeout(()=>{retryTimer=null;if(updateHold||root.document?.hidden||root.navigator?.onLine===false)return;
  if(recoverConnection&&!connected()){recoverConnection=false;resumeAttempted=false;resumeTrustedTab();return;}
  if(!connected())return;
  const a=recoverAudio,b=recoverBooks;recoverAudio=recoverBooks=false;
  if(b&&(bookAuto||bibleAuto)){bookPaused=false;void pumpBooks();}
  if(a&&auto){paused=false;void pump();}emit();
 },delay);retryDelay=Math.min(60000,Math.max(2000,retryDelay*2));
}
function kickRecovery(){clearRetryTimer();scheduleRecovery(100);}
function status(){return {pilot:root.StewardDriveAuth?.pilotState?.()||null,configured:root.STEWARD_DRIVE_ARCHIVE_ENABLED===true,available:!!root.StewardDriveAuth?.available(),connected:connected(),previouslyVerified:!!root.StewardDriveAuth?.previouslyVerified?.(),canRememberSession:!!root.StewardDriveAuth?.canRememberSession?.(),rememberSession:!!root.StewardDriveAuth?.rememberSessionEnabled?.(),connecting,picking,auto,active,paused,notice,recovering:recovering(),receive,receiving,receiveNotice,updateHeld:updateHold,automaticBookBusy,manualOperations:[...manualOperations.values()],freeBytes,catalogVersion,count:remote.length,bytes:remote.reduce((n,f)=>n+Number(f.size),0),bookAuto,bibleAuto,bookBusy,bookPaused,bookNotice,bookCount:bookRemote.length,bookBytes:bookRemote.reduce((n,f)=>n+Number(f.size),0),bibleCount:bibleRemote.length,bibleBytes:bibleRemote.reduce((n,f)=>n+Number(f.size),0)};}
function disconnect(message='Drive disconnected. Local audio and cloud archives are unchanged.',{keepTabSession=false}={}){clearRetryTimer();recoverConnection=recoverAudio=recoverBooks=false;clearTimeout(receiveTimer);receiveTimer=null;receive=receiving=false;receiveNotice='';receiveScans.clear();clearTimeout(expiryTimer);expiryTimer=null;if(!keepTabSession){resumeAttempted=true;root.StewardDriveAuth?.clearSession?.();}generation++;controller?.abort();controller=null;connection=null;remote=[];bookRemote=[];bibleRemote=[];bookAuto=bibleAuto=bookBusy=bookPaused=bookDirty=false;bookNotice='';freeBytes=null;catalogVersion++;auto=active=paused=dirty=connecting=picking=automaticBookBusy=false;refreshAt=0;refreshTask=null;notice=message;emit();}
async function disconnectUser(){
 const auth=root.StewardDriveAuth;
 try{auth?.setRememberSession?.(false);}catch{}
 disconnect();
 if(auth?.disconnectRenewable)try{await auth.disconnectRenewable();}catch(e){notice='Automatic Drive authorization cleanup not confirmed. Retry Disconnect Drive. '+e.message;emit();throw e;}
 emit();
}
async function beginRenewable(){
 if(updateHold||connecting||active||bookBusy||picking||receiving||manualOperations.size>1)throw Error('Finish current Drive operations before opening Google authorization.');
 const auth=root.StewardDriveAuth;
 if(!auth?.pilotState?.().available)throw Error('Automatic Drive authorization is not enabled for this device.');
 // Fence local transfers before the explicit same-tab consent redirect.
 const prior=auth.pilotState().mode;
 disconnect('Opening Google authorization. Your saved files are kept.',{keepTabSession:true});
 try{await auth.beginRenewable();}
 catch(e){if((!prior||prior==='off')&&auth.pilotState().mode===prior){resumeAttempted=false;resumeTrustedTab();}throw e;}
}
function failure(err){if(err.authExpired||!connected())disconnect(err.message);else{paused=true;notice=err.message;recoverAudio=!!err.retryable&&auto;if(recoverAudio)scheduleRecovery();emit();}}
async function refresh(force=false){
 if(!connected())throw Error('Connect your Google Drive first.');
 if(!force&&Date.now()-refreshAt<15000)return;
 if(refreshTask)return refreshTask;
 const c=connection,n=generation;
 const p=(async()=>{const rows=await c.client.catalog(),books=await c.client.catalog(BOOK),bibles=await c.client.catalog(BIBLE),free=await c.client.quota();if(n!==generation||!connected())throw Error('Drive connection changed.');remote=rows;bookRemote=books;bibleRemote=bibles;freeBytes=free;catalogVersion++;refreshAt=Date.now();emit();})();
 refreshTask=p;try{await p;}finally{if(refreshTask===p)refreshTask=null;}
}
async function connect({resume=false,renewable=false,finishOAuth=false,adoptOAuth=false}={}){
 if(updateHold)throw Error('Drive is paused for the Steward update.');
 if(connecting)throw Error('Drive connection is already being checked.');
 if(renewable&&(active||bookBusy||picking||receiving||manualOperations.size>1))throw Error('Finish current Drive operations before changing authorization.');
 if(!root.STEWARD_DRIVE_ARCHIVE_ENABLED||!root.StewardDriveAuth?.available())throw Error('Drive setup requires the configured Google Drive API and unlocked private sync.');
 const priorMode=root.StewardDriveAuth?.pilotState?.()?.mode||null,trial=renewable&&(!priorMode||priorMode==='off');
 resumeAttempted=true;
 disconnect(resume?'Restoring your trusted device’s Drive connection…':'Connecting Google Drive...', {keepTabSession:true});const n=generation;controller=new AbortController();connecting=true;emit();
 let retryableSession=resume;
 try{
  const auth=resume?await root.StewardDriveAuth.resume?.():await root.StewardDriveAuth.connect({renewable,finishOAuth,adoptOAuth});
  if(n!==generation)return;
  if(!auth&&resume){disconnect('Google authorization needs renewal. Your saved backup preferences remain.',{keepTabSession:true});return;}
  if(!auth?.valid())throw Error('Account changed.');
  const session={...auth,signal:controller.signal},client=createClient(session);
  notice=auth.verified?'Restoring authorization and checking Drive access...':'Testing encrypted upload, download and cleanup using a tiny synthetic file...';emit();
  if(!auth.verified)await client.probe();if(n!==generation||!auth.valid())throw Error('Drive account changed.');
  // User-initiated Connect is the one authorization action on a trusted device.
  // Never remember a private-sync key automatically or persist a refresh token.
  if(!resume&&root.StewardDriveAuth?.canRememberSession?.())try{root.StewardDriveAuth.setRememberSession(true);}catch{}
  if(auth.verified&&root.StewardDriveAuth?.rememberSessionEnabled?.())retryableSession=!!(await auth.rememberToken?.())||retryableSession;
  if(n!==generation||!auth.valid())throw Error('Drive connection changed.');
  connection={session,client};await refresh(true);if(n!==generation)throw Error('Drive connection changed.');
  // First use of a renewable client is controlled owner acceptance.
  // Do not restore automatic transfer preferences until archive visibility is reviewed.
  if(typeof auth.getAccessToken==='function'&&!auth.verified){
   if(!root.confirm?.('Automatic Drive pilot found '+bookRemote.length+' book, '+bibleRemote.length+' Bible, and '+remote.length+' audio archives. Check these against your existing Drive connection. Continue only if the expected archives are visible. Cancel if anything is missing; no personal files will be transferred automatically.'))throw Object.assign(Error('Pilot archive review not confirmed. Reconnect automatic Drive when ready; saved files are unchanged.'),{code:'pilot_review_cancelled'});
   if(n!==generation||!auth.valid())throw Error('Drive connection changed.');
  }
  auth.markVerified?.();const remembered=await auth.rememberToken?.();if(n!==generation||!auth.valid())throw Error('Drive connection changed.');
  if(typeof auth.getAccessToken!=='function'&&Number.isSafeInteger(auth.expiresAt))expiryTimer=setTimeout(()=>{if(n===generation)disconnect('Drive authorization expired. Reconnect when you need to sync.');},Math.max(0,auth.expiresAt-Date.now()));
  connecting=false;recoverConnection=false;retryDelay=2000;
  try{auto=localStorage.getItem('steward.drive-auto.'+auth.ownerKey)==='1';bookAuto=localStorage.getItem('steward.drive-books-auto.'+auth.ownerKey)==='1';bibleAuto=localStorage.getItem('steward.drive-bibles-auto.'+auth.ownerKey)==='1';receive=localStorage.getItem('steward.drive-receive.'+auth.ownerKey)==='1';}catch{}
  notice=auth.verified?'Drive reconnected. Saved preferences restored.':'Drive connection test passed. Saved preferences restored.';if(root.StewardDriveAuth?.rememberSessionEnabled?.()&&!remembered){notice+=' This browser could not save the encrypted session; Google authorization may be needed after refresh.';root.StewardBridge?.notice?.(notice);}emit();void pumpBooks();void pump();scheduleReceive(500);
 }catch(e){if(n===generation){
  const retry=!!e.retryable&&retryableSession&&!e.authExpired&&!!root.StewardDriveAuth?.rememberSessionEnabled?.();
  const unchangedTrial=trial&&(root.StewardDriveAuth?.pilotState?.()?.mode||null)===priorMode;
  disconnect(retry?'Drive temporarily unavailable. Reconnecting automatically.':e.message,{keepTabSession:retry||resume&&!e.authExpired||unchangedTrial});
  if(retry){recoverConnection=true;scheduleRecovery();emit();}
  else if(unchangedTrial&&e.code!=='reconnect_required'){resumeAttempted=false;resumeTrustedTab();}
 }throw e;}
}
function resumeTrustedTab(){const a=root.StewardDriveAuth;if(updateHold||resumeAttempted||connecting||connection||!a?.available?.()||!a?.rememberSessionEnabled?.()||typeof a.resume!=='function'||root.navigator?.onLine===false||root.document?.hidden)return;resumeAttempted=true;void connect({resume:true}).catch(()=>{});}
async function setRememberSession(v){const a=root.StewardDriveAuth;if(!a?.setRememberSession)throw Error('Trusted tab authorization is unavailable.');a.setRememberSession(!!v);if(v&&connected()&&!await connection.session.rememberToken?.()){emit();throw Error('The browser could not save this encrypted tab session. Drive still works until you refresh.');}emit();}
function setAuto(v){
 if(!connected())throw Error('Connect Drive first.');
 localStorage.setItem('steward.drive-auto.'+connection.session.ownerKey,v?'1':'0');auto=!!v;paused=false;recoverAudio=false;emit();if(auto)void pump();
}
async function pump(){
 if(updateHold)return;
 if(active||bookBusy||receiving){dirty=true;return;}
 if(paused||!auto||!connected()||!store()?.status().available||root.document?.hidden||root.StewardActivity?.metered())return;
 dirty=false;active=true;const c=connection,n=generation,epoch=store().status().epoch;
 const guard=()=>n===generation&&connected()&&auto&&store().status().epoch===epoch;
 try{
  await refresh();for(const row of store().list()){
   if(root.document?.hidden||root.StewardActivity?.metered()){dirty=true;break;}
   if(!guard())break;
   const key=await archiveKey(row.source,row.voice);if(!guard())break;
   // Never silently overwrite a remote archive. Restore always checks its authenticated content.
   if(remote.some(f=>f.appProperties.stewardKey===key))continue;
   notice='Archiving a saved narration portion to your private Drive...';emit();
   const file=await store().exportRecord(row.id);if(!guard())break;
   const sealed=await c.session.seal(file,key);if(!guard())break;
   const saved=await c.client.put(sealed,key,row.voice);if(!guard())break;
   remote.push(saved);if(freeBytes!==null)freeBytes=Math.max(0,freeBytes-Number(saved.size));catalogVersion++;notice='Encrypted archive uploaded and checksum verified. Local copy kept.';emit();
  }
 }catch(e){if(n===generation)failure(e);}finally{if(n===generation){active=false;emit();if(bookDirty&&!bookPaused&&(bookAuto||bibleAuto)&&!root.document?.hidden&&!root.StewardActivity?.metered()){queueMicrotask(()=>void pumpBooks());}else if(dirty&&!paused&&auto&&!root.document?.hidden&&!root.StewardActivity?.metered()){dirty=false;queueMicrotask(()=>void pump());}}}
}
async function matching(doc,voice){
 if(!connected()||!doc||!voice)return null;
 const n=generation,desc=await store().descriptor(doc),keys=[await archiveKey(desc.source,voice)];
 if(doc.savedId)keys.push(await archiveKey((await store().descriptor(doc,false)).source,voice));
 if(n!==generation||!connected())return null;
 const rows=remote.filter(f=>keys.includes(f.appProperties.stewardKey));return rows.length?{count:rows.length,bytes:rows.reduce((s,f)=>s+Number(f.size),0)}:null;
}
async function restore(doc,voice,guard=()=>true,forceMiss=true){
 if(!connected())return null;
 const c=connection,n=generation,epoch=store().status().epoch;
 const valid=()=>n===generation&&connected()&&store().status().epoch===epoch&&guard();
 const desc=await store().descriptor(doc),keys=[await archiveKey(desc.source,voice)];
 if(doc.savedId){const old=await store().descriptor(doc,false);keys.push(await archiveKey(old.source,voice));}
 if(!valid())throw Error('Reading or account changed.');
 const activity=root.StewardActivity;let task=null;
 try{
  await refresh(forceMiss&&!remote.some(f=>keys.includes(f.appProperties.stewardKey)));if(!valid())throw Error('Reading or account changed.');
  const candidates=remote.filter(f=>keys.includes(f.appProperties.stewardKey)).sort((a,b)=>keys.indexOf(a.appProperties.stewardKey)-keys.indexOf(b.appProperties.stewardKey)||a.id.localeCompare(b.id));if(!candidates.length)return null;
  if(forceMiss)task=activity?.start('Downloading saved narration','activity');
  let lastError=null;
  // A duplicate is a candidate, not a reason to overwrite a verified local
  // recording. File size alone cannot establish completeness or quality.
  for(const row of candidates){
   let file;
   try{
    const encrypted=await c.client.get(row,TYPE,p=>activity?.progress(task,p));if(!valid())throw Error('Reading or account changed.');
    file=await c.session.open(encrypted,row.appProperties.stewardKey);if(!valid())throw Error('Reading or account changed.');
    const prepared=await store().parseFile(file,doc);
    if(prepared.manifest.voice!==voice||await archiveKey(prepared.manifest.source,voice)!==row.appProperties.stewardKey)throw Error('Drive archive does not match this reading and voice.');
   }catch(err){if(err.authExpired||!valid())throw err;lastError=err;continue;}
   const restored=await store().importFile(file,doc,()=>true,valid,{preserveExisting:!forceMiss});
   activity?.finish(task,'Narration downloaded','Verified audio is available offline.','activity','audio-download:'+row.appProperties.stewardKey);return restored;
  }
  throw lastError||Error('No verified copy of this narration is available.');
 }catch(e){activity?.finish(task,'Narration download needs attention','Try again when connected. Local audio is kept.','storage');if(n===generation&&e.authExpired)failure(e);throw e;}
}
async function trashReading(doc,voice,confirm){
 if(!connected())throw Error('Connect Drive first.');
 const c=connection,n=generation,desc=await store().descriptor(doc),keys=[await archiveKey(desc.source,voice)];
 if(doc.savedId)keys.push(await archiveKey((await store().descriptor(doc,false)).source,voice));
 await refresh(true);const rows=remote.filter(f=>keys.includes(f.appProperties.stewardKey));
 if(!rows.length)return 0;if(!await confirm(rows.length,rows.reduce((s,f)=>s+Number(f.size),0)))return 0;
 // Stop automatic archiving before deleting; otherwise a retained local copy
 // would immediately recreate the cloud copy. No automatic cloud deletion.
 setAuto(false);if(active)throw Error('An archive transfer is active. Retry after it finishes.');
 let count=0;for(const row of rows){if(n!==generation||!connected())throw Error('Drive account changed.');await c.client.trash(row);remote=remote.filter(f=>f.id!==row.id);catalogVersion++;count++;}
 notice='Moved '+count+' matching archive(s) to Drive Trash. Local narration and source text are unchanged.';emit();return count;
}
// Original book archives use a separate catalog, consent and cryptographic domain.
// Never expose Google access tokens or private-sync keys to book/UI modules.
const bookStore=()=>root.StewardBookFiles;
const bookById=id=>root.StewardBridge?.snapshot?.().books?.find(b=>b.id===id);
const pkg=()=>root.StewardBookPackage;
function bookContext(){
 if(!connected())throw Error('Connect & test Google Drive first.');
 const c=connection,n=generation;
 const valid=()=>n===generation&&connected();
 const check=()=>{if(!valid())throw Error('Drive connection or account changed.');};
 return {c,n,valid,check};
}
function bookError(err,n){
 if(n!==generation)return;
 if(err.authExpired||!connected()){disconnect(err.message);return;}
 bookPaused=true;bookNotice=err.message;recoverBooks=!!err.retryable&&(bookAuto||bibleAuto);if(recoverBooks)scheduleRecovery();emit();
}
function setBookAuto(v){
 if(!connected())throw Error('Connect Drive first.');
 localStorage.setItem('steward.drive-books-auto.'+connection.session.ownerKey,v?'1':'0');bookAuto=!!v;bookPaused=false;recoverBooks=false;emit();if(v)void pumpBooks();
}
async function backupBookCore(id,ctx,allowLegacy=false,automatic=false,reviewed=null){
 const {c,check,valid}=ctx,book=bookById(id);
 if(!book)return null;
 const record=await bookStore().archiveCandidate(id,c.session.ownerKey,allowLegacy);check();
 if(!record)return null;
 if(reviewed&&reviewStamp(record)!==reviewed)throw Error('Book file changed since the library review.');
 if(automatic&&record.fileDigest&&book.driveFileDigest===record.fileDigest){
  const prior=await pkg().key(id,record.fileDigest,record.kind);check();
  if(bookRemote.some(f=>f.appProperties.stewardKey===prior&&f.appProperties.fileKind===record.kind))return true;
 }
 const prepared=await pkg().pack(book,record);check();
 const m=prepared.meta,key=await pkg().key(id,m.digest,m.kind);check();
 const current=()=>{const b=bookById(id);return valid()&&(!automatic||bookAuto)&&b&&pkg().matches(b,m);};
 if(!current())throw Error('Book or account changed; local file kept.');
 const matching=bookRemote.find(f=>f.appProperties.stewardKey===key&&f.appProperties.fileKind===m.kind);
 // If the metadata already points to this archive, skip automatic repeat work.
 // An explicit backup verifies even an existing archive before reporting success.
 if(matching&&automatic&&book.driveFileDigest===m.digest)return matching;
 if(matching){
  const plain=await c.session.open(await c.client.get(matching,BOOK),key,BOOK);check();
  await pkg().parse(plain,book,m.digest);check();
 }else{
  bookNotice='Encrypting and archiving a book file…';emit();
  const sealed=await c.session.seal(prepared.blob,key,BOOK);check();
  if(!current())throw Error('Book changed before upload; local file kept.');
  const saved=await c.client.put(sealed,key,m.kind,BOOK);check();
  bookRemote.push(saved);if(freeBytes!==null)freeBytes=Math.max(0,freeBytes-Number(saved.size));catalogVersion++;emit();
 }
 if(!current())throw Error('Book changed during backup. Cloud archive is retained, but was not attached to the plan.');
 await bookStore().confirmArchive(id,record,m,c.session.ownerKey,current);check();
 bookNotice='Book backup verified. The original file is kept on this device.';emit();return true;
}
async function backupBook(id){
 const ctx=bookContext();if(bookBusy||active)throw Error('A Drive upload is active. Retry after it finishes.');
 bookBusy=true;bookPaused=false;bookNotice='Checking the selected book…';emit();
 try{await refresh(true);ctx.check();const r=await backupBookCore(id,ctx,true);if(!r)throw Error('No eligible local attachment for this book.');return r;}
 catch(err){bookError(err,ctx.n);throw err;}
 finally{if(ctx.valid()){bookBusy=false;emit();if(bookDirty&&(bookAuto||bibleAuto)&&!bookPaused)void pumpBooks();else void pump();}}
}
async function pumpBooks(){
 if(updateHold)return;
 if(!(bookAuto||bibleAuto)||bookPaused||!connected()||root.document?.hidden||root.StewardActivity?.metered()||!bookStore()||!pkg())return;
 if(bookBusy||active||receiving){bookDirty=true;return;}
 const ctx=bookContext();automaticBookBusy=bookBusy=true;bookDirty=false;emit();
 try{
  await refresh();ctx.check();
  for(const b of root.StewardBridge?.snapshot?.().books||[]){
   if(!ctx.valid()||!bookAuto)break;if(root.document?.hidden||root.StewardActivity?.metered()){bookDirty=true;break;}
   if(!['epub','pdf'].includes(b.type))continue;
   // Existing legacy attachments need a deliberate per-book Backup & verify.
   // New and previously adopted attachments belong to this verified account.
   await backupBookCore(b.id,ctx,false,true);
  }
  if(bibleAuto&&root.StewardBible&&root.StewardBiblePackage){for(const code of root.StewardBiblePackage.CODES){for(const slot of ['file','json']){if(!ctx.valid()||!bibleAuto)break;if(root.document?.hidden||root.StewardActivity?.metered()){bookDirty=true;break;}await backupBibleCore(code,slot,ctx,false,true);}}}
 }catch(err){bookError(err,ctx.n);}
 finally{if(ctx.valid()){automaticBookBusy=bookBusy=false;emit();if(bookDirty&&(bookAuto||bibleAuto)&&!bookPaused&&!root.document?.hidden&&!root.StewardActivity?.metered())queueMicrotask(()=>void pumpBooks());else void pump();}}
}
const bible=()=>root.StewardBible,biblePkg=()=>root.StewardBiblePackage;
const reviewStamp=r=>JSON.stringify([r.id,r.storedAt||'',r.kind||'',r.name||'',r.size||0,r.driveOwner||'',r.fileDigest||'']);
const sameLink=(a,b)=>JSON.stringify(a||null)===JSON.stringify(b||null);
function setLibraryAuto(v){
 if(!connected())throw Error('Connect Drive first.');
 const key=connection.session.ownerKey;
 localStorage.setItem('steward.drive-books-auto.'+key,v?'1':'0');
 localStorage.setItem('steward.drive-bibles-auto.'+key,v?'1':'0');
 bookAuto=bibleAuto=!!v;bookPaused=false;recoverBooks=false;emit();if(v)void pumpBooks();
}
async function backupBibleCore(code,slot,ctx,allowLegacy=false,automatic=false,reviewed=null){
 const {c,check,valid}=ctx,expected=bible().archiveLink(code,slot);
 const candidate=await bible().archiveCandidate(code,slot,c.session.ownerKey,allowLegacy);check();if(!candidate)return null;
 if(reviewed&&reviewStamp(candidate.record)!==reviewed)throw Error('Bible file changed since the library review.');
 const r=candidate.record;
 // An automatic backup must not silently change a previously linked edition.
 // Only a deliberate library review or a new explicit import can choose a
 // different edition; an automatic restore never replaces a local copy.
 if(automatic&&expected&&r.fileDigest===expected.digest&&(r.kind===expected.kind||slot==='json')){
  const prior=await biblePkg().key(code,expected.kind,expected.digest);check();
  if(bibleRemote.some(x=>x.appProperties.stewardKey===prior&&x.appProperties.fileKind===expected.kind))return true;
 }
 const prepared=await biblePkg().pack(code,candidate);check();
 const m=prepared.meta,link={kind:m.kind,digest:m.digest,size:m.size};
 if(automatic&&expected&&!sameLink(expected,link))throw Error('A local Bible edition differs from its linked archive. Review library backup to choose it; both copies are kept.');
 const key=await biblePkg().key(code,m.kind,m.digest);check();
 const current=()=>valid()&&(!automatic||bibleAuto)&&sameLink(bible().archiveLink(code,slot),expected);
 if(!current())throw Error('Bible or account changed.');
 const match=bibleRemote.find(x=>x.appProperties.stewardKey===key&&x.appProperties.fileKind===m.kind);
 if(match){const plain=await c.session.open(await c.client.get(match,BIBLE),key,BIBLE);check();await biblePkg().parse(plain,code,link);check();}
 else{
  bookNotice='Encrypting and archiving a private Bible…';emit();
  const sealed=await c.session.seal(prepared.blob,key,BIBLE);check();if(!current())throw Error('Bible link changed.');
  const saved=await c.client.put(sealed,key,m.kind,BIBLE);check();bibleRemote.push(saved);if(freeBytes!==null)freeBytes=Math.max(0,freeBytes-Number(saved.size));catalogVersion++;emit();
 }
 if(!current())throw Error('Bible link changed during backup.');
 await bible().confirmBibleArchive(candidate,m,c.session.ownerKey,expected,current);check();return true;
}
// One explicit review of the precise current library. Older unscoped files
// are not silently adopted, and other accounts' stamped files are excluded.
async function locateExistingFolder(){
 const ctx=bookContext();const id=await ctx.c.client.locateFolder();ctx.check();return id;
}
async function organizeExisting(approve,report){
 const ctx=bookContext();if(bookBusy||active||picking||receiving||manualOperations.size>1)throw Error('A Drive operation is active. Try again after it finishes.');
 bookBusy=true;bookNotice='Checking Steward archive locations…';emit();
 try{
  const result=await ctx.c.client.organize(approve,message=>{if(ctx.valid())report?.(message);});ctx.check();
  if(result.cancelled){bookNotice='Folder organization cancelled. No files moved.';return result;}
  bookNotice=result.moved+' archive(s) moved to Steward, '+result.already+' already there.'+(result.skipped||result.failed?' '+(result.skipped+result.failed)+' could not be safely moved; retry when connected.':' No archive contents or local copies changed.');
  await refresh(true);ctx.check();return result;
 }catch(e){if(ctx.valid())bookNotice=e.message;throw e;}
 finally{if(ctx.valid()){bookBusy=false;emit();if(bookDirty&&!bookPaused&&(bookAuto||bibleAuto))void pumpBooks();else if(dirty&&!paused&&auto)void pump();}}
}
async function backupLibrary(approve,enableAuto=true,meteredApproved=false){
 const ctx=bookContext();if(bookBusy||active||picking)throw Error('A Drive operation is active. Try again after it finishes.');
 bookBusy=true;bookPaused=false;bookNotice='Checking your attached library…';emit();
 const result={verified:0,failed:0,skipped:0,issues:[]};let task=null;
 try{
  await refresh(true);ctx.check();const entries=[];
  for(const b of root.StewardBridge?.snapshot?.().books||[]){
   if(!['epub','pdf'].includes(b.type))continue;
   const r=await bookStore().archiveCandidate(b.id,ctx.c.session.ownerKey,true);ctx.check();
   if(r)entries.push({type:'book',id:b.id,label:String(b.title||r.name).slice(0,100),kind:r.kind,size:r.size,legacy:!r.driveOwner,stamp:reviewStamp(r)});
  }
  if(bible()&&biblePkg())for(const code of biblePkg().CODES)for(const slot of ['file','json']){
   const c=await bible().archiveCandidate(code,slot,ctx.c.session.ownerKey,true);ctx.check();
   if(c)entries.push({type:'bible',id:code,slot,label:code+' ('+c.kind.toUpperCase()+')',kind:c.kind,size:c.size,legacy:!c.record.driveOwner,stamp:reviewStamp(c.record)});
  }
  const approval=await approve(entries.map(({stamp,...r})=>r));if(!approval){bookNotice='Library backup cancelled. No files uploaded.';emit();return null;}
  ctx.check();meteredApproved=meteredApproved||approval?.metered===true;
  if(enableAuto){const key=ctx.c.session.ownerKey;localStorage.setItem('steward.drive-books-auto.'+key,'1');localStorage.setItem('steward.drive-bibles-auto.'+key,'1');bookAuto=bibleAuto=true;}
  task=root.StewardActivity?.start('Verifying attached library backups','storage');
  for(const [i,r] of entries.entries()){
   ctx.check();
   if(root.document?.hidden||root.StewardActivity?.metered()&&!meteredApproved){result.skipped=entries.length-i;break;}
   try{
    bookNotice='Verifying library file '+(i+1)+' of '+entries.length+'…';emit();
    const yes=r.type==='book'?await backupBookCore(r.id,ctx,true,false,r.stamp):await backupBibleCore(r.id,r.slot,ctx,true,false,r.stamp);
    if(yes)result.verified++;else result.skipped++;
   }catch(err){if(err.authExpired||!ctx.valid())throw err;result.failed++;result.issues.push({label:r.label,message:String(err.message||'Verification failed.').slice(0,180)});}
   root.StewardActivity?.progress(task,(i+1)/entries.length*100);
  }
  bookNotice=result.verified+' library files verified, '+result.failed+' need attention, '+result.skipped+' not processed. Local files are kept.';
  if(result.failed||result.skipped)bookPaused=true;
  root.StewardActivity?.finish(task,result.failed||result.skipped?'Library backup needs attention':'Library backup finished',bookNotice,'storage');task=null;emit();return result;
 }catch(err){root.StewardActivity?.finish(task,'Library backup needs attention','Reconnect and retry the library review. Local files are kept.','storage');bookError(err,ctx.n);throw err;}
 finally{if(ctx.valid()){bookBusy=false;emit();if(bookDirty&&!bookPaused&&(bookAuto||bibleAuto))void pumpBooks();else void pump();}}
}
async function restoreBible(code,slot,guard=()=>true){
 const ctx=bookContext(),{c,check,valid}=ctx,link=bible()?.archiveLink(code,slot);
 if(!link)return null;
 const current=()=>valid()&&guard()&&sameLink(bible().archiveLink(code,slot),link);
 let task=null;
 try{
  await refresh(true);check();const key=await biblePkg().key(code,link.kind,link.digest);check();
  const row=bibleRemote.find(f=>f.appProperties.stewardKey===key&&f.appProperties.fileKind===link.kind);if(!row)return null;
  if(!current())throw Error('Bible selection changed.');
  task=root.StewardActivity?.start('Downloading private Bible','storage');
  const plain=await c.session.open(await c.client.get(row,BIBLE,p=>root.StewardActivity?.progress(task,p)),key,BIBLE);check();
  const parsed=await biblePkg().parse(plain,code,link);check();if(!current())throw Error('Bible selection changed.');
  const restored=await bible().restoreBibleArchive(code,slot,parsed,c.session.ownerKey,current);check();
  root.StewardActivity?.finish(task,'Bible download completed','The exact private translation is cached for offline reading.','storage','bible-download:'+key);emit();return restored;
 }catch(err){root.StewardActivity?.finish(task,'Bible download needs attention','Check Drive or import the original translation.','storage');if(err.authExpired)bookError(err,ctx.n);throw err;}
}
async function matchingBook(id){
 const book=bookById(id);if(!connected()||!book?.driveFileDigest)return null;
 const n=generation,key=await pkg().key(id,book.driveFileDigest,book.type);
 if(n!==generation||!connected()||bookById(id)?.driveFileDigest!==book.driveFileDigest)return null;
 const rows=bookRemote.filter(f=>f.appProperties.stewardKey===key&&f.appProperties.fileKind===book.type);
 return rows.length?{count:rows.length,bytes:rows.reduce((s,f)=>s+Number(f.size),0)}:null;
}
async function restoreBook(id,guard=()=>true,{automatic=false}={}){
 const ctx=bookContext(),{c,check,valid}=ctx,book=bookById(id);
 if(!book?.driveFileDigest)return null;
 const current=()=>{const b=bookById(id);return valid()&&guard()&&b&&b.driveFileDigest===book.driveFileDigest&&b.type===book.type&&b.mediaSize===book.mediaSize&&b.epubOutlineId===book.epubOutlineId;};
 if(await bookStore().get(id))return null;check();const activity=root.StewardActivity;let task=null;
 try{
  await refresh(!automatic);check();const key=await pkg().key(id,book.driveFileDigest,book.type);check();
  const candidates=bookRemote.filter(f=>f.appProperties.stewardKey===key&&f.appProperties.fileKind===book.type).sort((a,b)=>a.id.localeCompare(b.id));
  if(!candidates.length)return null;
  if(!current())throw Error('Book or account changed.');
  if(!automatic)task=activity?.start('Downloading original book','books');
  let parsed=null,lastError=null;
  for(const row of candidates){
   try{const plain=await c.session.open(await c.client.get(row,BOOK,p=>activity?.progress(task,p)),key,BOOK);check();parsed=await pkg().parse(plain,book,book.driveFileDigest);check();break;}
   catch(err){if(err.authExpired||!current())throw err;lastError=err;}
  }
  if(!parsed)throw lastError||Error('No verified book copy is available.');
  if(!current())throw Error('Book or account changed.');
  const restored=await bookStore().restoreArchive(id,parsed,c.session.ownerKey,current,{quiet:automatic});check();
  bookNotice='Book downloaded and verified for offline reading.';activity?.finish(task);emit();return restored;
 }catch(err){activity?.finish(task,'Book download needs attention','Reconnect or attach the original file. Existing files are kept.','books');if(err.authExpired)bookError(err,ctx.n);throw err;}
}
async function trashBook(id,confirm){
 const ctx=bookContext(),book=bookById(id);if(!book?.driveFileDigest)return 0;
 if(bookBusy||active)throw Error('A Drive upload is active. Retry after it finishes.');
 bookBusy=true;emit();
 try{
  await refresh(true);ctx.check();const key=await pkg().key(id,book.driveFileDigest,book.type);ctx.check();
  const rows=bookRemote.filter(f=>f.appProperties.stewardKey===key&&f.appProperties.fileKind===book.type);
  if(!rows.length||!await confirm(rows.length,rows.reduce((s,f)=>s+Number(f.size),0)))return 0;
  ctx.check();setBookAuto(false);
  let count=0;for(const row of rows){ctx.check();if(bookById(id)?.driveFileDigest!==book.driveFileDigest)throw Error('Book changed. Refresh before removing its archive.');await ctx.c.client.trash(row,BOOK);bookRemote=bookRemote.filter(f=>f.id!==row.id);catalogVersion++;count++;}
  // Keep the edition fingerprint: other devices must never substitute a different
  // file; a later deliberate backup can recreate the archive.
  bookNotice='Book archive moved to Drive Trash. Local book, narration and progress are unchanged.';emit();return count;
 }catch(err){bookError(err,ctx.n);throw err;}
 finally{if(ctx.valid()){bookBusy=false;emit();void pump();}}
}
let pickerLoad=null;
function loadPicker(){
 if(root.google?.picker?.PickerBuilder)return Promise.resolve(root.google.picker);
 if(pickerLoad)return pickerLoad;
 pickerLoad=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Google Picker did not load. Enable Picker API or choose Local file using your device Drive provider.')),20000);
  const ready=()=>{try{root.gapi.load('picker',{callback:()=>{clearTimeout(timeout);root.google?.picker?.PickerBuilder?resolve(root.google.picker):reject(Error('Google Picker unavailable.'));},onerror:()=>{clearTimeout(timeout);reject(Error('Google Picker could not load.'));}});}catch(e){clearTimeout(timeout);reject(e);}};
  if(root.gapi?.load)ready();else{const script=root.document.createElement('script');script.src='https://apis.google.com/js/api.js';script.async=true;script.onload=ready;script.onerror=()=>{clearTimeout(timeout);script.remove();reject(Error('Google Picker could not load. Choose Local file instead.'));};root.document.head.append(script);}
 }).catch(e=>{pickerLoad=null;throw e;});return pickerLoad;
}
async function pickBookFile(){
 const ctx=bookContext();if(picking)throw Error('A Drive selection is already open.');
 const config=root.STEWARD_DRIVE_PICKER||{},firebase=root.STEWARD_FIREBASE_CONFIG||{},key=config.apiKey||firebase.apiKey,appId=String(config.appId||firebase.messagingSenderId||'');
 if(!key||!/^\d+$/.test(appId))throw Error('Google Picker needs a browser API key and the existing Cloud project number. Use Local file in the meantime.');
 picking=true;emit();const activity=root.StewardActivity,task=activity?.start('Selecting a Google Drive book','books');
 try{
  const p=await loadPicker();ctx.check();
  const pickerToken=await accessTokenFor(ctx.c.session);ctx.check();
  const id=await new Promise((resolve,reject)=>{
   let picker=null,done=false;
   const timeout=setTimeout(()=>finish(Error('Drive selection timed out. Open it again when ready.')),300000);
   const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timeout);ctx.c.session.signal?.removeEventListener('abort',cancel);try{picker?.setVisible(false);}catch{}err?reject(err):resolve(value);};
   const cancel=()=>finish(Error('Drive connection changed.'));ctx.c.session.signal?.addEventListener('abort',cancel,{once:true});
   try{
    const view=new p.DocsView(p.ViewId.DOCS).setMimeTypes('application/epub+zip,application/pdf,application/octet-stream,application/zip').setIncludeFolders(true);
    picker=new p.PickerBuilder().addView(view).setOAuthToken(pickerToken).setDeveloperKey(key).setAppId(appId).setOrigin(root.location.origin).setMaxItems(1).setTitle('Choose an EPUB or PDF').setCallback(data=>{
     if(data.action===p.Action.CANCEL)finish(null,null);
     else if(data.action===p.Action.PICKED){const docs=data[p.Response.DOCUMENTS]||[];if(docs.length!==1)finish(Error('Select one book at a time.'));else finish(null,docs[0][p.Document.ID]);}
     else if(data.action===p.Action.ERROR||data.error)finish(Error('Google Picker configuration needs attention. In Google Cloud, enable Picker and Drive APIs and allow them in the browser key. If website restrictions are used, allow this website and https://docs.google.com/*. Choose Local file if needed.'));
    }).build();picker.setVisible(true);
   }catch(e){finish(e);}
  });
  ctx.check();if(!id){activity?.finish(task);return null;}
  const file=await ctx.c.client.selectedBook(id,n=>activity?.progress(task,n));ctx.check();activity?.finish(task,'Drive book downloaded','The selected file is ready to attach locally.','books');return file;
 }catch(e){activity?.finish(task,'Drive import needs attention','Check Picker and Drive API permissions on the browser key; if website-restricted, also check docs.google.com. Or choose Local file.','books');if(e.authExpired)failure(e);throw e;}
 finally{if(ctx.valid()){picking=false;emit();}}
}
// Keep backup consent and the encrypted trusted-tab authorization. A fresh
// catalog check on reconnect skips any archive that finished before interruption.
function holdForUpdate(){
 if(manualOperations.size||picking||bookBusy&&!automaticBookBusy)throw Error('Finish the active Drive file operation before installing.');
 updateHold=true;clearRetryTimer();clearTimeout(receiveTimer);receiveTimer=null;
 if(active||automaticBookBusy||receiving||connecting||refreshTask||automaticDownloads>0){interruptedForUpdate=true;disconnect('Automatic Drive work paused for update. Local files and backup preferences are kept.',{keepTabSession:true});}
}
function releaseUpdateHold(){
 updateHold=false;const interrupted=interruptedForUpdate;interruptedForUpdate=false;
 if(interrupted&&!connected()){resumeAttempted=false;resumeTrustedTab();}
 else{void pumpBooks();void pump();scheduleReceive(500);scheduleRecovery(100);}
 emit();
}
// Device-local receiving consent, independent of upload consent. A manual
// removal creates a device exclusion so a later poll cannot undo it.
const receivePref=key=>'steward.drive-receive.'+key;
const excludedPref=key=>'steward.drive-receive-exclusions.'+key;
function exclusions(key){try{const r=JSON.parse(localStorage.getItem(excludedPref(key))||'{}');return {book:Array.isArray(r.book)?r.book:[],audio:Array.isArray(r.audio)?r.audio:[]};}catch{return {book:[],audio:[]};}}
function isExcluded(id,kind,key=connection?.session.ownerKey){return !!key&&exclusions(key)[kind].includes(String(id));}
async function changeIncomingExclusion(id,kind,exclude=true){
 if(!['book','audio'].includes(kind)||typeof id!=='string'||!id||id.length>120)return;
 const uid=root.__stewardNarrationOwner;if(!uid)return;
 const key=await digest('steward-drive-consent:'+uid);
 if(uid!==root.__stewardNarrationOwner)throw Error('Account changed.');
 const x=exclusions(key),set=new Set(x[kind]);if(exclude)set.add(id);else set.delete(id);
 x[kind]=[...set];if(x[kind].length>2000)throw Error('Too many device sync exclusions.');
 localStorage.setItem(excludedPref(key),JSON.stringify(x));receiveScans.delete(id);emit();
 if(exclude){receiveEpoch++;}else scheduleReceive(500);
}
function setReceive(v){
 if(!connected())throw Error('Connect Drive first.');
 localStorage.setItem(receivePref(connection.session.ownerKey),v?'1':'0');receive=!!v;receiveEpoch++;receiveNotice='';receiveScans.clear();clearTimeout(receiveTimer);receiveTimer=null;emit();if(receive)scheduleReceive(100);
}
function setBookSync(v){
 if(!connected())throw Error('Connect Drive first.');
 // Enable only already account-owned attachments; legacy adoption still needs
 // the existing library review. Imported Bible consent is independent.
 setReceive(v);setBookAuto(v);setAuto(v);
}
function mayReceive(){return receive&&connected()&&!updateHold&&!root.document?.hidden&&root.navigator?.onLine!==false&&!root.StewardActivity?.metered()&&!!store()?.status().available;}
function scheduleReceive(delay=60000){
 if(receiveTimer!==null||!receive||!connected()||updateHold||root.document?.hidden)return;
 receiveTimer=setTimeout(async()=>{receiveTimer=null;try{await receivePass();}finally{scheduleReceive();}},delay);
}
async function receivePass(){
 if(!mayReceive()||!bookStore())return;
 if(receiving||active||bookBusy||connecting||picking||manualOperations.size||root.StewardLocalReader?.queueStatus?.().updateSettling){scheduleReceive(2000);return;}
 receiving=true;receiveNotice='Checking for library files and saved audio from your other devices…';const n=generation,epoch=store().status().epoch,key=connection.session.ownerKey,round=receiveEpoch;
 const valid=()=>n===generation&&round===receiveEpoch&&mayReceive()&&store().status().epoch===epoch;
 const check=()=>{if(!valid())throw Error('Automatic receiving paused. Existing copies are kept.');};
 emit();let books=0,audio=0,issue='';
 try{
  await refresh(true);check();
  const signature=await digest(JSON.stringify(remote.map(f=>[f.id,f.appProperties.stewardKey,f.size,f.sha256Checksum]).sort((a,b)=>a[0].localeCompare(b[0]))));check();
  const catalogVoices=[...new Set(remote.map(f=>f.appProperties.voice))],archiveKeys=new Set(remote.map(f=>f.appProperties.stewardKey));
  for(const book of root.StewardBridge?.snapshot?.().books||[]){
   check();if(!['epub','pdf'].includes(book.type)||!book.driveFileDigest||isExcluded(book.id,'book',key))continue;
   const sameBook=()=>{const b=bookById(book.id);return valid()&&b?.driveFileDigest===book.driveFileDigest&&b.type===book.type&&(b.plan?.outlineId||'')===(book.plan?.outlineId||'')&&(b.narrationVoice||'')===(book.narrationVoice||'')&&!isExcluded(book.id,'book',key);};
   try{
    let local=await bookStore().get(book.id);check();
    if(!local){
     const stats=await root.navigator?.storage?.estimate?.().catch(()=>null);check();
     if(Number.isFinite(stats?.quota)&&Number.isFinite(stats?.usage)&&stats.quota-stats.usage<Number(book.mediaSize||0)){issue='This device needs more storage for incoming books.';continue;}
     local=await restoreBook(book.id,sameBook,{automatic:true});check();if(local)books++;
    }
    if(!local||local.kind!=='epub'||local.fileDigest&&local.fileDigest!==book.driveFileDigest||isExcluded(book.id,'audio',key)||!catalogVoices.length)continue;
    const voices=book.narrationVoice?catalogVoices.filter(v=>v===book.narrationVoice):catalogVoices;
    if(!voices.length)continue;
    const stamp=()=>JSON.stringify([signature,book.driveFileDigest,book.plan?.outlineId||'',book.narrationVoice||'',local.storedAt||'',store().bookSummary(book.id).ids.slice().sort()]);
    if(receiveScans.get(book.id)===stamp())continue;
    const guard=()=>sameBook()&&!isExcluded(book.id,'audio',key);
    const result=await root.StewardLocalReader?.receiveBookAudio?.(book.id,voices,async(doc,voice,guard)=>{
     if(!guard())throw Error('Receiving paused.');
     const desc=await store().descriptor(doc),keys=[await archiveKey(desc.source,voice)];
     if(doc.savedId)keys.push(await archiveKey((await store().descriptor(doc,false)).source,voice));
     if(!keys.some(k=>archiveKeys.has(k)))return null;
     const available=(await store().space()).available;
     const candidates=remote.filter(f=>keys.includes(f.appProperties.stewardKey));if(candidates.length&&candidates.every(f=>Number(f.size)>available+1048576))throw Error('Saved audio storage allowance is full.');
     return restore(doc,voice,guard,false);
    },guard);check();
    audio+=result?.downloaded||0;if(result?.issue)issue=result.issue;
    else if(guard())receiveScans.set(book.id,stamp());
   }catch(e){if(!valid()||e.authExpired)throw e;issue=String(e.message||'A library file needs attention.').slice(0,180);}
  }
  check();receiveNotice=issue||((books||audio)?books+' book(s), '+audio+' audio portion(s) received and verified.':'Incoming library checked. Available matching audio is up to date.');
 }catch(e){if(valid())receiveNotice=String(e.message||'Automatic receiving will retry.').slice(0,180);if(n===generation&&e.authExpired)failure(e);}
 finally{if(n===generation){receiving=false;emit();if(bookDirty&&!bookPaused&&(bookAuto||bibleAuto))void pumpBooks();else if(dirty&&!paused&&auto)void pump();}}
}
function voices(){return connected()?Array.from(new Set(remote.map(f=>f.appProperties.voice))).map(id=>({name:'Kokoro '+id.slice(3).replace(/^./,c=>c.toUpperCase())+' (Drive audio)',voiceURI:'kokoro:'+id,lang:id[0]==='a'?'en-US':'en-GB',localService:true,neural:true,savedOnly:true})):[];}
root.addEventListener?.('pagehide',()=>disconnect('',{keepTabSession:true}));
root.addEventListener?.('pageshow',e=>{if(e.persisted){resumeAttempted=false;resumeTrustedTab();}});
root.addEventListener?.('online',()=>{if(recovering())kickRecovery();if(!connection&&!connecting&&!recoverConnection){resumeAttempted=false;resumeTrustedTab();}else scheduleReceive(100);});
root.addEventListener?.('steward:narration-owner',()=>{if(connection||connecting)disconnect();else{resumeAttempted=false;emit();}});
root.addEventListener?.('storage',e=>{if(e.key==='steward.cloud.owner')disconnect();else if(e.key==='steward.drive.oauth.intent.v1.'+root.__stewardNarrationOwner){disconnect('Automatic Drive authorization choice changed on this device.',{keepTabSession:true});if(e.newValue==='active'){resumeAttempted=false;resumeTrustedTab();}}else if(e.key==='steward.drive.tab-consent.v1.'+root.__stewardNarrationOwner&&e.newValue==='0')disconnect('Drive disconnected on this device.',{keepTabSession:true});else if(e.key==='steward.drive.device-session.v1.'+root.__stewardNarrationOwner){if(!e.newValue&&e.oldValue&&connection)disconnect('Drive authorization was cleared on this device.',{keepTabSession:true});else if(e.newValue&&!connection&&!connecting){resumeAttempted=false;resumeTrustedTab();}}});
root.addEventListener?.('steward:drive-auth',()=>{if(connection&&!connected())disconnect('Private sync is locked or Drive authorization expired. Reconnect when needed.');else{emit();resumeTrustedTab();}});
root.addEventListener?.('steward:saved-audio',()=>{if(connected())void pump();else if(connection)disconnect();});
root.addEventListener?.('steward:book-file-saved',()=>void pumpBooks());

root.document?.addEventListener?.('visibilitychange',()=>{if(!root.document.hidden){void pumpBooks();void pump();scheduleReceive(100);if(recovering())kickRecovery();else resumeTrustedTab();}else{clearTimeout(receiveTimer);receiveTimer=null;clearRetryTimer();}});
root.addEventListener?.('steward:data-updated',()=>scheduleReceive(500));root.addEventListener?.('steward:books-updated',()=>scheduleReceive(500));
const api=Object.freeze({createClient,envelope,tabAuthorization,tabAuthorizationLifetime:TAB_AUTH_MS,archiveKey,validFile,connect:options=>manual('Connecting Google Drive',()=>connect(options)),disconnect:()=>manual('Disconnecting Google Drive',disconnectUser),beginRenewable:()=>manual('Opening Google authorization',beginRenewable),status,setRememberSession,setAuto,setBookAuto,setLibraryAuto,setBookSync,setReceive,changeIncomingExclusion,isExcluded,holdForUpdate,releaseUpdateHold,organizeExisting:(approve,report)=>manual('Organizing existing Steward Drive backups',()=>organizeExisting(approve,report)),locateExistingFolder:()=>manual('Locating the private Steward folder',locateExistingFolder),backupLibrary:(...a)=>manual('Reviewing or backing up library files',()=>backupLibrary(...a)),restoreBible:(...a)=>manual('Downloading a private Bible',()=>restoreBible(...a)),backupBook:(...a)=>manual('Backing up an original book',()=>backupBook(...a)),matchingBook,restoreBook:(...a)=>manual('Downloading an original book',()=>restoreBook(...a)),trashBook:(...a)=>manual('Moving a book archive to Drive Trash',()=>trashBook(...a)),pickBookFile:(...a)=>manual('Choosing or importing a Drive file',()=>pickBookFile(...a)),retryBooks:()=>{recoverBooks=false;bookPaused=false;void pumpBooks();},matching,restore:(doc,voice,guard,forceMiss=true)=>forceMiss?manual('Downloading saved narration',()=>restore(doc,voice,guard,forceMiss)):automaticDownload(()=>restore(doc,voice,guard,false)),trashReading:(...a)=>manual('Moving narration archives to Drive Trash',()=>trashReading(...a)),voices,refresh,retry:()=>{recoverAudio=false;paused=false;void pump();},subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}});
root.StewardDriveArchive=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
