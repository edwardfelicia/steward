/* Local Kokoro inference. Only verified static assets may be read; no text uploads. */
const CACHE='steward-natural-voices-v1';
const REV='468588286ebb2dd77c25b9771e5d165896538cce';
const MODEL='onnx-community/Kokoro-82M-v1.0-ONNX';
let engine=null,runtime=null,allowed=null,chain=Promise.resolve(),epoch=0,requestedBackend='',activeBackend='wasm';
async function loadRuntime(){
  if(runtime)return runtime;
  const cache=await caches.open(CACHE),r=await cache.match(new URL('./vendor/kokoro/manifest.json',self.location).href);
  if(!r)throw Error('Voice pack missing.');
  const manifest=await r.json();allowed=new Set(manifest.files.map(f=>new URL(f.url,self.location).href));
  self.fetch=async(input,options={})=>{
    const req=input instanceof Request?input:null;
    if((options.method||req?.method||'GET').toUpperCase()!=='GET')throw Error('Network writes forbidden.');
    let url=new URL(req?.url||String(input),self.location).href;
    url=url.replace('/'+MODEL+'/resolve/main/','/'+MODEL+'/resolve/'+REV+'/');
    if(!allowed.has(url))throw Error('Unapproved asset.');
    const response=await cache.match(url);if(!response)throw Error('Missing asset.');return response;
  };
  runtime=await import('./vendor/kokoro/runtime.js');
  runtime.hfEnv.allowLocalModels=false;runtime.hfEnv.useBrowserCache=false;
  // Pages is not cross-origin isolated; do not assume SharedArrayBuffer threads.
  runtime.hfEnv.backends.onnx.wasm.numThreads=1;runtime.hfEnv.backends.onnx.wasm.proxy=false;
  runtime.hfEnv.backends.onnx.wasm.wasmPaths=new URL('./vendor/kokoro/',self.location).href;
  return runtime;
}
async function release(){try{await engine?.model?.dispose?.();}catch{}engine=null;}
async function boot(backend='cpu',forceCPU=false){
  if(engine&&requestedBackend===backend&&!forceCPU)return engine;
  await release();const rt=await loadRuntime();requestedBackend=backend;
  let gpu=false;
  if(backend==='gpu'&&!forceCPU){try{gpu=Boolean(await self.navigator?.gpu?.requestAdapter());}catch{}}
  if(gpu){
    try{engine=await rt.KokoroTTS.from_pretrained(MODEL,{dtype:'q8',device:'webgpu'});activeBackend='webgpu';return engine;}
    catch{await release();}
  }
  engine=await rt.KokoroTTS.from_pretrained(MODEL,{dtype:'q8',device:'wasm'});
  activeBackend=backend==='gpu'?'wasm (graphics unavailable)':'wasm';return engine;
}
self.onmessage=event=>{
  const item=event.data||{};
  if(item.type==='reset'){epoch=item.epoch;return;}
  if(item.epoch!==epoch)return;
  chain=chain.catch(()=>{}).then(async()=>{
    if(item.epoch!==epoch)return;
    try{
      let tts=await boot(item.backend==='gpu'?'gpu':'cpu');if(item.epoch!==epoch)return;
      if(item.type==='ready'){self.postMessage({id:item.id,epoch,type:'ready',backend:activeBackend});return;}
      if(item.type!=='speak'||typeof item.text!=='string'||!item.text.trim()||item.text.length>1000||!Object.hasOwn(tts.voices,item.voice))throw Error('Invalid request.');
      const started=performance.now();let output;
      try{output=await tts.generate(item.text,{voice:item.voice,speed:1});}
      catch(e){
        if(activeBackend!=='webgpu')throw e;
        tts=await boot('gpu',true);if(item.epoch!==epoch)return;
        output=await tts.generate(item.text,{voice:item.voice,speed:1});
      }
      if(item.epoch!==epoch)return;
      const samples=new Float32Array(output.audio),sampleRate=output.sampling_rate||24000;
      if(!samples.length||samples.length>sampleRate*300||!samples.every(Number.isFinite))throw Error('Invalid audio.');
      self.postMessage({id:item.id,epoch,type:'audio',samples,sampleRate,backend:activeBackend,
        generationMs:performance.now()-started},[samples.buffer]);
    }catch{if(item.epoch===epoch)self.postMessage({id:item.id,epoch,type:'error',message:'Natural speech could not run on this device. Keep the downloaded pack; choose Reliable CPU or an installed device voice.'});}
  });
};
