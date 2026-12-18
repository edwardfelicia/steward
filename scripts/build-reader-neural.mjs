// Build a pinned, self-hosted runtime. Models are downloaded by the owner only after consent.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),root=process.cwd();
const pkg=path.join(root,'tools/reader-neural');
const {build}=await import(path.join(pkg,'node_modules/esbuild/lib/main.js'));
const out=path.join(root,'vendor/kokoro');await fs.mkdir(out,{recursive:true});
await fs.writeFile(path.join(pkg,'entry.mjs'),'export { KokoroTTS } from "kokoro-js";\nexport { env as hfEnv } from "@huggingface/transformers";\n');
await build({entryPoints:[path.join(pkg,'entry.mjs')],outfile:path.join(out,'runtime.js'),bundle:true,minify:true,format:'esm',platform:'browser',target:['es2022'],legalComments:'linked'});
const resolve=createRequire(path.join(pkg,'package.json'));
const ort=path.dirname(resolve.resolve('onnxruntime-web/package.json'));
const dist=path.join(ort,'dist');
for(const name of await fs.readdir(dist))if(/^ort-wasm.*\.(wasm|mjs)$/.test(name))await fs.copyFile(path.join(dist,name),path.join(out,name));
const licenseInfo=[];
for(const name of ['kokoro-js','@huggingface/transformers','phonemizer','onnxruntime-web','onnxruntime-common']){
 const directory=path.join(pkg,'node_modules',name),p=JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8'));
 licenseInfo.push({name,version:p.version,license:p.license,repository:p.repository});
 for(const f of await fs.readdir(directory))if(/^(LICEN[CS]E|NOTICE|COPYING)/i.test(f))await fs.copyFile(path.join(directory,f),path.join(out,name.replaceAll('/','-')+'-'+f));
}
await fs.writeFile(path.join(out,'THIRD-PARTY.json'),JSON.stringify(licenseInfo,null,2)+'\n');
const files=[];const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
for(const name of await fs.readdir(out)){
 if(name==='manifest.json')continue;const data=await fs.readFile(path.join(out,name));
 const mime=/\.wasm$/.test(name)?'application/wasm':/\.(mjs|js)$/.test(name)?'text/javascript':/\.json$/.test(name)?'application/json':'text/plain';
 files.push({url:'vendor/kokoro/'+name,bytes:data.length,sha256:sha(data),mime});
}
const revision='468588286ebb2dd77c25b9771e5d165896538cce';
const ids='af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' ');
for(const file of ['config.json','tokenizer.json','tokenizer_config.json','onnx/model_quantized.onnx',...ids.map(id=>'voices/'+id+'.bin')]){
 const url='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/'+revision+'/'+file;
 let response;for(let i=0;i<3;i++){response=await fetch(url);if(response.ok)break;await new Promise(r=>setTimeout(r,1500));}
 if(!response?.ok)throw Error('Cannot verify model asset '+file);
 const data=Buffer.from(await response.arrayBuffer()),hash=sha(data);
 if(file==='onnx/model_quantized.onnx'&&hash!=='fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478')throw Error('Model hash mismatch');
 files.push({url,bytes:data.length,sha256:hash,mime:file.endsWith('.json')?'application/json':'application/octet-stream'});
}
await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify({version:1,model:'Kokoro-82M-v1.0 q8',revision,voices:ids.length,bytes:files.reduce((n,f)=>n+f.bytes,0),files},null,2)+'\n');
console.log('Natural voice assets verified:',files.length,'files,',files.reduce((n,f)=>n+f.bytes,0),'bytes on optional install.');
