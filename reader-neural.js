/* Optional natural English voices: explicitly downloaded public assets, local synthesis only. */
(function(){
'use strict';
const CACHE='steward-natural-voices-v1',KEY='steward.natural-voices.v1';
const ROOT=new URL('./',document.baseURI),MANIFEST=new URL('vendor/kokoro/manifest.json',ROOT).href;
const VOICES='af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' ');
const supported=Boolean(window.Worker&&window.Audio&&window.WebAssembly&&window.crypto?.subtle&&window.caches);
let installed=false,installing=false,notice='',progress=0,aborter=null,worker=null,audio=null,objectURL=null,serial=0,current=null;
const ui=new Set();
const stored=()=>{try{return localStorage.getItem(KEY)==='installed';}catch{return false;}};
const save=value=>{try{value?localStorage.setItem(KEY,'installed'):localStorage.removeItem(KEY);}catch{}};
function update(){for(const fn of ui)fn();window.dispatchEvent(new Event('steward:voices'));}
function voiceList(){return installed?VOICES.map(id=>({name:'Kokoro '+id.slice(3).replace(/^./,c=>c.toUpperCase())+(id==='af_heart'?' (recommended)':''),
  voiceURI:'kokoro:'+id,lang:id[0]==='a'?'en-US':'en-GB',localService:true,neural:true,default:id==='af_heart'})):[];}
function cancel(){++serial;current=null;if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null;}if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}}
function dispose(){cancel();if(worker){worker.terminate();worker=null;}}
function wav(samples,rate){
  const bytes=new ArrayBuffer(44+samples.length*2),v=new DataView(bytes),put=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));};
  put(0,'RIFF');v.setUint32(4,36+samples.length*2,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++){const n=Math.max(-1,Math.min(1,samples[i]));v.setInt16(44+i*2,n<0?n*32768:n*32767,true);}
  return new Blob([bytes],{type:'audio/wav'});
}
function ensureWorker(){
  if(worker)return;
  worker=new Worker(new URL('reader-neural-worker.js',ROOT),{type:'module'});
  worker.onmessage=event=>{
    const data=event.data,u=current;
    if(!u||data.id!==serial)return;
    if(data.type==='error'){u.onerror?.({error:'synthesis-failed'});return;}
    if(data.type!=='audio')return;
    try{
      objectURL=URL.createObjectURL(wav(data.samples,data.sampleRate));
      audio=new Audio(objectURL);audio.volume=u.volume;
      const token=serial;
      audio.onplaying=()=>{if(token===serial)u.onstart?.();};
      audio.onended=()=>{if(token===serial){u.onend?.();}};
      audio.onerror=()=>{if(token===serial)u.onerror?.({error:'audio-unavailable'});};
      audio.play().catch(()=>{if(token===serial)u.onerror?.({error:'not-allowed'});});
    }catch{u.onerror?.({error:'audio-unavailable'});}
  };
  worker.onerror=()=>{const u=current;dispose();u?.onerror?.({error:'synthesis-unavailable'});};
}
function speak(u){
  cancel();if(!installed||!supported){u.onerror?.({error:'voice-unavailable'});return;}
  try{ensureWorker();current=u;worker.postMessage({type:'speak',id:serial,text:u.text,voice:u.voice.voiceURI.slice(7),rate:u.rate});}
  catch{u.onerror?.({error:'synthesis-unavailable'});}
}
const hex=data=>Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');
async function install(){
  if(installing||!supported)return;
  installing=true;installed=false;save(false);progress=0;notice='Preparing the natural voice download...';aborter=new AbortController();update();
  try{
    const response=await fetch(MANIFEST,{cache:'no-cache',signal:aborter.signal,credentials:'omit'});
    if(!response.ok)throw Error('manifest');
    const manifest=await response.json();
    if(manifest.version!==1||!Array.isArray(manifest.files)||manifest.files.length>80)throw Error('manifest');
    const total=manifest.files.reduce((n,f)=>n+f.bytes,0);
    if(!window.confirm('Download the natural voice pack ('+Math.ceil(total/1000000)+' MB) to this device? Use Wi-Fi. Public model files come from Hugging Face; your book text is not uploaded.')){notice='Download not started.';return;}
    const cache=await caches.open(CACHE);let done=0;
    for(const f of manifest.files){
      const url=new URL(f.url,ROOT),local=url.origin===ROOT.origin&&url.pathname.startsWith(new URL('vendor/kokoro/',ROOT).pathname);
      const model=url.origin==='https://huggingface.co'&&url.pathname.startsWith('/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/468588286ebb2dd77c25b9771e5d165896538cce/');
      if((!local&&!model)||url.search||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>100000000||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('manifest');
      let data=null;const previous=await cache.match(url.href);
      if(previous){const candidate=await previous.arrayBuffer();if(candidate.byteLength===f.bytes&&hex(await crypto.subtle.digest('SHA-256',candidate))===f.sha256)data=candidate;}
      if(!data){
        notice='Downloading natural voices: '+Math.round(done/total*100)+'%';update();
        const res=await fetch(url.href,{signal:aborter.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!res.ok)throw Error('download');
        const chunks=[];let loaded=0;const reader=res.body?.getReader();
        if(reader){for(;;){const part=await reader.read();if(part.done)break;chunks.push(part.value);loaded+=part.value.length;if(loaded>f.bytes+1024)throw Error('size');progress=Math.round((done+loaded)/total*100);notice='Downloading natural voices: '+progress+'%';update();}
          const joined=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.length;}data=joined.buffer;
        }else data=await res.arrayBuffer();
        if(data.byteLength!==f.bytes||hex(await crypto.subtle.digest('SHA-256',data))!==f.sha256)throw Error('integrity');
        await cache.put(url.href,new Response(data,{headers:{'Content-Type':f.mime||'application/octet-stream'}}));
      }
      done+=f.bytes;progress=Math.round(done/total*100);
    }
    await cache.put(MANIFEST,new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
    installed=true;save(true);notice='Natural voices installed. Heart (American English) is the recommended default.';
    window.StewardReaderAudio?.setPreferences({voice:''});
  }catch(error){notice=error.name==='AbortError'?'Download cancelled. Completed voice files can be reused when you retry.':'Voice download did not complete. Check your connection and free storage, then retry. Installed device voices still work.';}
  finally{installing=false;aborter=null;update();}
}
async function remove(){
  aborter?.abort();dispose();installed=false;save(false);await caches.delete(CACHE);notice='Natural voice pack removed from this device.';window.StewardReaderAudio?.reset();window.StewardReaderAudio?.setPreferences({voice:''});update();
}
function mount(controls){
  const target=controls.querySelector('.reader-settings-scroll');if(!target)return;
  const host=document.createElement('div');host.className='reader-neural-card';
  host.innerHTML='<strong>Natural voices (recommended)</strong><p class="reader-help">Kokoro Heart is our recommended American English voice. Add 28 natural US/UK voices with a one-time download of 100+ MB (exact size is confirmed before download). Synthesis runs on this device; no book text is uploaded. Use Wi-Fi. Slower devices may pause between phrases.</p><div class="reader-secondary-actions"><button type="button" data-neural-install>Download natural voices</button><button type="button" data-neural-cancel hidden>Cancel download</button><button type="button" data-neural-remove hidden>Remove voice pack</button></div><p data-neural-status class="reader-help" role="status" aria-live="polite"></p><progress data-neural-progress max="100" value="0" hidden aria-label="Natural voice download progress"></progress><p class="reader-help">Heart is a recommendation, not a guarantee of the best voice for everyone. Use Preview to compare. AU and other accents use installed device voices. Natural voices keep their original pitch; speed, volume and paragraph pauses remain adjustable.</p>';
  target.prepend(host);const get=s=>host.querySelector(s);
  get('[data-neural-install]').onclick=()=>install();get('[data-neural-cancel]').onclick=()=>aborter?.abort();
  get('[data-neural-remove]').onclick=()=>{if(window.confirm('Remove the downloaded natural voices? Your books, progress and notes will not change.'))remove();};
  const render=()=>{
    get('[data-neural-install]').disabled=installing||!supported;
    get('[data-neural-install]').textContent=installed?'Repair / redownload natural voices':'Download natural voices';
    get('[data-neural-cancel]').hidden=!installing;get('[data-neural-remove]').hidden=!installed||installing;
    get('[data-neural-progress]').hidden=!installing;get('[data-neural-progress]').value=progress;
    get('[data-neural-status]').textContent=!supported?'This browser cannot run the natural voice pack. Use an installed device voice.':notice||(installed?'Natural voices ready. Heart is selected automatically unless you choose another voice.':'Optional download. Installed device voices work without the pack.');
  };ui.add(render);render();
}
// A marker is not proof of a complete pack; verify cached entries before offering voices.
if(supported&&stored())(async()=>{try{const cache=await caches.open(CACHE),r=await cache.match(MANIFEST);if(r){const m=await r.json();let complete=m.version===1;for(const f of m.files||[]){if(!await cache.match(new URL(f.url,ROOT).href)){complete=false;break;}}installed=complete;}}
  catch{}finally{if(!installed)save(false);update();}})();
window.StewardNeuralSpeech=Object.freeze({supported,voices:voiceList,speak,cancel,dispose,install,remove,mount,wav,
  status:()=>({installed,installing,progress,notice})});
})();
