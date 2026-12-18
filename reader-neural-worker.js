/* Local Kokoro inference. Fetch is replaced with a static-asset cache allowlist. */
const CACHE='steward-natural-voices-v1';
const REV='468588286ebb2dd77c25b9771e5d165896538cce';
const MODEL='onnx-community/Kokoro-82M-v1.0-ONNX';
let engine=null,allowed=null,chain=Promise.resolve(),latest=0;
async function boot(){
  if(engine)return engine;
  const cache=await caches.open(CACHE),manifestResponse=await cache.match(new URL('./vendor/kokoro/manifest.json',self.location).href);
  if(!manifestResponse)throw Error('Voice pack missing.');
  const manifest=await manifestResponse.json();allowed=new Set(manifest.files.map(f=>new URL(f.url,self.location).href));
  self.fetch=async(input,options={})=>{
    const request=input instanceof Request?input:null;
    if((options.method||request?.method||'GET').toUpperCase()!=='GET')throw Error('Network writes forbidden.');
    let url=new URL(request?.url||String(input),self.location).href;
    url=url.replace('/'+MODEL+'/resolve/main/','/'+MODEL+'/resolve/'+REV+'/');
    if(!allowed.has(url))throw Error('Unapproved asset.');
    const response=await cache.match(url);if(!response)throw Error('Missing asset.');return response;
  };
  const runtime=await import('./vendor/kokoro/runtime.js');
  runtime.hfEnv.allowLocalModels=false;runtime.hfEnv.useBrowserCache=false;
  runtime.hfEnv.backends.onnx.wasm.numThreads=1;runtime.hfEnv.backends.onnx.wasm.proxy=false;
  runtime.hfEnv.backends.onnx.wasm.wasmPaths=new URL('./vendor/kokoro/',self.location).href;
  engine=await runtime.KokoroTTS.from_pretrained(MODEL,{dtype:'q8',device:'wasm'});return engine;
}
self.onmessage=event=>{
  const item=event.data||{};latest=item.id;
  chain=chain.then(async()=>{
    if(item.id!==latest)return;
    try{
      const tts=await boot();if(item.id!==latest)return;
      if(item.type==='ready'){self.postMessage({id:item.id,type:'ready'});return;}
      if(item.type!=='speak'||typeof item.text!=='string'||item.text.length>1000||!Object.hasOwn(tts.voices,item.voice))throw Error('Invalid request.');
      const output=await tts.generate(item.text,{voice:item.voice,speed:Math.max(.5,Math.min(2.5,Number(item.rate)||1))});
      if(item.id!==latest)return;
      const samples=new Float32Array(output.audio);
      if(!samples.length||!samples.every(Number.isFinite))throw Error('Invalid audio.');
      self.postMessage({id:item.id,type:'audio',samples,sampleRate:output.sampling_rate||24000},[samples.buffer]);
    }catch{if(item.id===latest)self.postMessage({id:item.id,type:'error',message:'The natural voice could not run on this device. Try again, or choose an installed device voice.'});}
  });
};
