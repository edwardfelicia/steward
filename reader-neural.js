/* Optional natural English voices: explicitly downloaded public assets, local synthesis only. */
(function(){
'use strict';
const CACHE='steward-natural-voices-v1',KEY='steward.natural-voices.v1';
const ROOT=new URL('./',document.baseURI),MANIFEST=new URL('vendor/kokoro/manifest.json',ROOT).href;
const VOICES='af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' ');
const supported=Boolean(window.Worker&&window.Audio&&window.WebAssembly&&window.crypto?.subtle&&window.caches);
let installed=false,installing=false,notice='',progress=0,downloadOutcome='',downloadedBytes=0,totalBytes=0,aborter=null,worker=null,audio=null,objectURL=null,serial=0,current=null;
const ui=new Set();
const stored=()=>{try{return localStorage.getItem(KEY)==='installed';}catch{return false;}};
const save=value=>{try{value?localStorage.setItem(KEY,'installed'):localStorage.removeItem(KEY);}catch{}};
function update(){for(const fn of ui)fn();window.dispatchEvent(new Event('steward:voices'));}
function previewVoices(){return supported?VOICES.map(id=>({name:'Kokoro '+id.slice(3).replace(/^./,c=>c.toUpperCase())+(id==='am_michael'?' (recommended)':''),
  voiceURI:'kokoro:'+id,lang:id[0]==='a'?'en-US':'en-GB',localService:true,neural:true,default:id==='am_michael'})):[];}
function voiceList(){return installed?previewVoices():[];}
function cancel(){invalidate();++serial;current=null;if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null;}if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}}
function dispose(){cancel();if(worker){worker.terminate();worker=null;}}
function wav(samples,rate){
  const bytes=new ArrayBuffer(44+samples.length*2),v=new DataView(bytes),put=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));};
  put(0,'RIFF');v.setUint32(4,36+samples.length*2,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++){const n=Math.max(-1,Math.min(1,samples[i]));v.setInt16(44+i*2,n<0?n*32768:n*32767,true);}
  return new Blob([bytes],{type:'audio/wav'});
}
// Every request has its own ID; generation epochs discard stale work without
// invalidating the next prepared segment. One model stays warm in its worker.
let rpc=0,epoch=0,idleTimer=null;
const pending=new Map();
function dropPending(reason='cancelled'){
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(reason));}
  pending.clear();
}
function invalidate(){++epoch;previewRequest?.abort();previewRequest=null;dropPending();worker?.postMessage({type:'reset',epoch});}
function ensureWorker(){
  if(worker)return;
  worker=new Worker(new URL('reader-neural-worker.js',ROOT),{type:'module'});
  worker.postMessage({type:'reset',epoch});
  worker.onmessage=event=>{
    const d=event.data,p=pending.get(d.id);
    if(!p||d.epoch!==epoch)return;
    pending.delete(d.id);clearTimeout(p.timer);
    clearTimeout(idleTimer);idleTimer=setTimeout(()=>{if(!pending.size)dispose();},90000);
    if(d.type==='error')p.reject(Error(d.message||'synthesis-failed'));
    else p.resolve(d);
  };
  worker.onerror=()=>{dropPending('The natural voice worker stopped. Try again or use an installed device voice.');worker?.terminate();worker=null;};
}
function request(type,fields={}){
  if(!installed||!supported)return Promise.reject(Error('Natural voices are not installed on this device.'));
  clearTimeout(idleTimer);ensureWorker();const id=++rpc;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('Natural speech took too long. Prepare a shorter passage or choose a device voice.'));},120000);
    pending.set(id,{resolve,reject,timer});
    try{worker.postMessage({type,id,epoch,...fields});}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
  });
}
function render(text,voice,backend='cpu'){return request('speak',{text,voice,rate:1,backend});}
// Only the fixed public voice sample is cached; never retain book or Bible text.
// Bounded in-memory LRU survives worker idle disposal, not app reload or pack removal.
const PREVIEW_TEXT='Welcome to Steward. This is my reading voice.',previewCache=new Map(),PREVIEW_BYTES=4*1024*1024;
let previewRequest=null;
function decodePreview(bytes){
 if(bytes.byteLength<46||bytes.byteLength>512*1024||bytes.byteLength%2)throw Error('Invalid voice sample.');
 const d=new DataView(bytes),tag=(o,s)=>[...s].every((c,i)=>d.getUint8(o+i)===c.charCodeAt(0)),size=bytes.byteLength-44,rate=d.getUint32(24,true);
 if(!tag(0,'RIFF')||!tag(8,'WAVE')||!tag(12,'fmt ')||!tag(36,'data')||d.getUint32(4,true)!==size+36||d.getUint32(16,true)!==16||d.getUint16(20,true)!==1||d.getUint16(22,true)!==1||d.getUint16(34,true)!==16||d.getUint16(32,true)!==2||d.getUint32(28,true)!==rate*2||d.getUint32(40,true)!==size||rate<16000||rate>48000||size/(2*rate)>10||size/(2*rate)<.5)throw Error('Invalid voice sample.');
 const samples=new Float32Array(size/2);for(let i=0;i<samples.length;i++)samples[i]=d.getInt16(44+i*2,true)/32768;
 return {samples,sampleRate:rate,backend:'voice sample',generationMs:0};
}
async function renderPreview(text,voice,backend='cpu'){
 if(text!==PREVIEW_TEXT||!VOICES.includes(voice)||!supported)return render(text,voice,backend);
 const key=voice,hit=previewCache.get(key);
 if(hit){previewCache.delete(key);previewCache.set(key,hit);return {...hit,samples:hit.samples.slice(),generationMs:0,cached:true};}
 const token=epoch,controller=new AbortController();
 previewRequest?.abort();previewRequest=controller;
 const timer=setTimeout(()=>controller.abort(),4000);let result;
 try{
  // Fixed public audio, served from Steward's own origin. No personal data or
  // synthesis request is sent. The service worker can reuse the clip offline.
  const url=new URL('assets/voice-previews-v1/'+voice+'.wav',ROOT);
  const response=await fetch(url.href,{signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Voice sample unavailable.');
  const length=Number(response.headers.get('content-length')||0);
  if(length>512*1024)throw Error('Voice sample too large.');
  result=decodePreview(await response.arrayBuffer());
 }catch(e){
  if(token!==epoch)throw Error('cancelled');
  if(!installed)throw Error('This voice sample is not available offline yet. Connect to the internet or download the natural voices to this device.');
 }finally{clearTimeout(timer);if(previewRequest===controller)previewRequest=null;}
 if(token!==epoch)throw Error('cancelled');
 if(!result)result=await render(text,voice,backend);
 if(token===epoch&&result.samples.byteLength<=PREVIEW_BYTES){
  previewCache.set(key,{...result,samples:result.samples.slice()});
  while(previewCache.size>8||[...previewCache.values()].reduce((n,x)=>n+x.samples.byteLength,0)>PREVIEW_BYTES)previewCache.delete(previewCache.keys().next().value);
 }
 return result;
}
function warmup(backend='cpu'){return request('ready',{backend});}
// A queue worker has its own lifecycle. Reader resets must not cancel its work.
function createBatchRenderer(){
 if(!installed||!supported)throw Error('Install the natural voice pack before preparing narration.');
 let closed=false,seq=0,current=null;
 const w=new Worker(new URL('reader-neural-worker.js',ROOT),{type:'module'});
 function dispose(reason='Preparation interrupted.'){
  if(closed)return;closed=true;w.terminate();if(current){clearTimeout(current.timer);current.reject(Error(reason));current=null;}
 }
 w.onmessage=e=>{const d=e.data;if(!current||d.id!==current.id||d.epoch!==0)return;const task=current;current=null;clearTimeout(task.timer);if(d.type==='error')task.reject(Error(d.message));else task.resolve(d);};
 w.onerror=()=>dispose('Natural narration worker stopped. Resume to retry.');
 return {dispose,render(text,voice,backend='cpu'){
  if(closed||current||!installed)return Promise.reject(Error('Narration preparation is unavailable.'));
  return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>dispose('Natural speech took too long. Resume to retry.'),120000);current={id,timer,resolve,reject};try{w.postMessage({type:'speak',id,epoch:0,text,voice,rate:1,backend});}catch(e){dispose(e.message);}});
 }};
}
// Compatibility for unbuffered callers; the main reader uses the buffered queue.
function speak(u){
  cancel();current=u;const token=serial;
  render(u.text,u.voice.voiceURI.slice(7)).then(d=>{
    if(token!==serial)return;
    objectURL=URL.createObjectURL(wav(d.samples,d.sampleRate));audio=new Audio(objectURL);
    audio.volume=u.volume;audio.playbackRate=u.rate;audio.preservesPitch=true;
    audio.onplaying=()=>{if(token===serial)u.onstart?.();};
    audio.onended=()=>{if(token===serial)u.onend?.();};
    audio.onerror=()=>{if(token===serial)u.onerror?.({error:'audio-unavailable'});};
    audio.play().catch(()=>{if(token===serial)u.onerror?.({error:'not-allowed'});});
  }).catch(()=>{if(token===serial)u.onerror?.({error:'synthesis-failed'});});
}
const hex=data=>Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');
function validateManifest(manifest){
 if(manifest?.version!==1||!Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>80)throw Error('The voice file index is invalid.');
 const files=[],seen=new Set();
 for(const f of manifest.files){
  const url=new URL(f.url,ROOT),local=url.origin===ROOT.origin&&url.pathname.startsWith(new URL('vendor/kokoro/',ROOT).pathname);
  const model=url.origin==='https://huggingface.co'&&url.pathname.startsWith('/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/468588286ebb2dd77c25b9771e5d165896538cce/');
  if((!local&&!model)||url.search||url.hash||url.username||url.password||seen.has(url.href)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>100000000||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('The voice file index is invalid.');
  seen.add(url.href);files.push({f,url});
 }
 const total=files.reduce((n,x)=>n+x.f.bytes,0);
 if(total!==manifest.bytes||total>200000000)throw Error('The voice package size does not match its index.');
 return {files,total};
}
async function install(){
  if(installing||!supported)return;
  installing=true;progress=downloadedBytes=totalBytes=0;downloadOutcome='checking';notice='Checking natural voice files…';aborter=new AbortController();update();
  const controller=aborter;let timer=null,timedOut=false,accepted=false,incomplete=false;
  const clear=()=>{clearTimeout(timer);timer=null;};
  const arm=()=>{clear();timer=setTimeout(()=>{timedOut=true;controller.abort();},45000);};
  const stopped=()=>controller.signal.throwIfAborted();
  const failure=(message)=>Error(message);
  try{
    arm();
    const response=await fetch(MANIFEST,{cache:'no-cache',signal:controller.signal,credentials:'omit'});
    if(!response.ok)throw failure('Voice index unavailable (HTTP '+response.status+').');
    const manifest=await response.json();clear();stopped();
    const {files,total}=validateManifest(manifest);totalBytes=total;
    if(!window.confirm('Download or verify the natural voice pack ('+Math.ceil(total/1000000)+' MB)? Use Wi-Fi. Verified files already on this device are reused. Public model files come from Hugging Face; your book text is not uploaded.')){downloadOutcome='cancelled';notice=installed?'Existing natural voices kept. Download not started.':'Download not started.';return;}
    accepted=true;downloadOutcome='downloading';update();
    const cache=await caches.open(CACHE);let done=0;
    // Verification of an otherwise available pack must not stop playback or
    // clear its marker. Only a known missing or invalid file invalidates it.
    async function markIncomplete(){
      if(incomplete)return;incomplete=true;
      if(installed){window.StewardLocalReader?.suspendQueue?.();dispose();}
      installed=false;previewCache.clear();save(false);update();
      await cache.delete(MANIFEST);
    }
    const display=(n)=>{downloadedBytes=n;const pct=Math.min(99,Math.round(n/total*100));const next='Downloading and verifying natural voices: '+pct+'% · '+(n/1000000).toFixed(1)+' / '+(total/1000000).toFixed(1)+' MB';
      if(progress!==pct||notice!==next){progress=pct;notice=next;update();}
    };
    for(const {f,url} of files){
      stopped();
      let data=null;const previous=await cache.match(url.href);
      if(previous?.ok){
        const candidate=await previous.arrayBuffer();
        if(candidate.byteLength===f.bytes&&hex(await crypto.subtle.digest('SHA-256',candidate))===f.sha256)data=candidate;
      }
      stopped();
      if(!data){
        await markIncomplete();
        if(previous)await cache.delete(url.href); // Do not serve known invalid cached data.
        stopped();
        let free=null;try{const e=await navigator.storage?.estimate?.();if(Number.isFinite(e?.quota)&&Number.isFinite(e?.usage))free=Math.max(0,e.quota-e.usage);}catch{}
        if(free!==null&&free<f.bytes)throw failure('Not enough browser storage for the next voice file. Free storage and retry.');
        display(done);arm();
        const res=await fetch(url.href,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
        if(!res.ok)throw failure('A voice file could not download (HTTP '+res.status+').');
        const chunks=[];let loaded=0;const reader=res.body?.getReader();
        if(reader){for(;;){arm();const part=await reader.read();if(part.done)break;chunks.push(part.value);loaded+=part.value.length;if(loaded>f.bytes){await reader.cancel();throw failure('A voice file is larger than expected.');}display(done+loaded);}
          const joined=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.length;}data=joined.buffer;
        }else data=await res.arrayBuffer();
        clear();stopped();
        if(data.byteLength!==f.bytes||hex(await crypto.subtle.digest('SHA-256',data))!==f.sha256)throw failure('A voice file did not pass integrity verification. Retry to download it again.');
        await cache.put(url.href,new Response(data,{headers:{'Content-Type':f.mime||'application/octet-stream'}}));
      }
      done+=f.bytes;display(done);
    }
    stopped();
    await cache.put(MANIFEST,new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
    installed=true;save(true);progress=100;downloadOutcome='ready';notice='Natural voices installed and verified. Michael (American English) is the recommended default.';
    // Installation never replaces an explicitly chosen voice. Automatic selects Michael.
  }catch(error){
    const why=timedOut?'Connection stalled during a voice download.':error.name==='AbortError'?'Download cancelled.':error.name==='QuotaExceededError'?'Browser storage is full.':error instanceof TypeError?'Network connection failed.':error.message||'Voice download could not finish.';
    downloadOutcome=error.name==='AbortError'&&!timedOut?'cancelled':'error';notice=why+' '+(incomplete||accepted&&!installed?'Verified files already downloaded are kept. Retry when ready.':accepted?'Existing pack was not changed; verification did not finish.':'Existing installed voices have not been changed.');
  }finally{clear();installing=false;aborter=null;update();}
}
async function remove(){
  if(installing)return false;
  window.StewardLocalReader?.suspendQueue?.();dispose();previewCache.clear();installed=false;save(false);await caches.delete(CACHE);notice='Natural voice pack removed from this device.';window.StewardReaderAudio?.reset();window.StewardReaderAudio?.setPreferences({voice:''});update();
}
function mount(controls){
  const target=controls.querySelector('.reader-settings-scroll');if(!target)return;
  const host=document.createElement('div');host.className='reader-neural-card';
  host.innerHTML='<strong>Natural voices (recommended)</strong><p class="reader-help">Kokoro Michael is our recommended American English voice. Add 28 natural US/UK voices with a one-time download of 100+ MB (exact size is confirmed before download). Synthesis runs on this device; no book text is uploaded. Use Wi-Fi. Audio is prepared ahead. Slower devices can use Prepare this reading before listening.</p><div class="reader-secondary-actions"><button type="button" data-neural-install>Download natural voices</button><button type="button" data-neural-cancel hidden>Cancel download</button><button type="button" data-neural-remove hidden>Remove voice pack</button></div><p data-neural-status class="reader-help" role="status" aria-live="polite"></p><progress data-neural-progress max="100" value="0" hidden aria-label="Natural voice download progress"></progress><p class="reader-help">Michael is a recommendation, not a guarantee of the best voice for everyone. Use Preview to compare. AU and other accents use installed device voices. Natural voices keep their original pitch; speed, volume and paragraph pauses remain adjustable.</p>';
  target.prepend(host);const get=s=>host.querySelector(s);
  get('[data-neural-install]').onclick=()=>install();get('[data-neural-cancel]').onclick=()=>aborter?.abort();
  get('[data-neural-remove]').onclick=()=>{if(window.confirm('Remove the downloaded natural voices? Your books, progress and notes will not change.'))remove();};
  const render=()=>{
    get('[data-neural-install]').disabled=installing||!supported;
    get('[data-neural-install]').textContent=installed?'Repair / redownload natural voices':'Download natural voices';
    get('[data-neural-cancel]').hidden=!installing;get('[data-neural-remove]').hidden=!installed||installing;
    get('[data-neural-progress]').hidden=!installing;get('[data-neural-progress]').value=progress;
    get('[data-neural-status]').textContent=!supported?'This browser cannot run the natural voice pack. Use an installed device voice.':notice||(installed?'Natural voices ready. Michael is selected automatically unless you choose another voice.':'Optional download. Installed device voices work without the pack.');
  };ui.add(render);render();
}
// A marker is not proof of a complete pack; verify cached entries before offering voices.
if(supported&&stored())(async()=>{try{const cache=await caches.open(CACHE),r=await cache.match(MANIFEST);if(r?.ok){const {files}=validateManifest(await r.json());let complete=true;for(const {url} of files){if(!(await cache.match(url.href))?.ok){complete=false;break;}}installed=complete;}}
  catch{}finally{if(!installed)save(false);update();}})();
window.StewardNeuralSpeech=Object.freeze({supported,voices:voiceList,previewVoices,speak,render,renderPreview,previewText:PREVIEW_TEXT,warmup,createBatchRenderer,cancelGeneration:invalidate,cancel,dispose,install,remove,mount,wav,
  cancelDownload:()=>aborter?.abort(),status:()=>({installed,installing,progress,notice,downloadOutcome,downloadedBytes,totalBytes})});
})();
