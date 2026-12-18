'use strict';
const {chromium}=require('playwright'),http=require('node:http'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const server=http.createServer((req,res)=>res.end('<!doctype html><title>Compact audio test</title>'));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.addScriptTag({path:path.resolve('reader-compact.js')});await page.addScriptTag({path:path.resolve('reader-saved.js')});await page.addScriptTag({path:path.resolve('reader-pocket.js')});
  const result=await page.evaluate(async()=>{
   const c=StewardCompactAudio,s=StewardSavedAudio;
   if(!await c.supported())throw Error('Chrome codec support: '+JSON.stringify({encoder:!!window.AudioEncoder,data:!!window.AudioData,play:new Audio().canPlayType(c.MIME),config:window.AudioEncoder?await AudioEncoder.isConfigSupported({codec:'opus',sampleRate:48000,numberOfChannels:1,bitrate:48000,opus:{format:'opus',frameDuration:20000,complexity:5,signal:'voice',application:'audio'}}):null}));
   const rate=24000,frames=51289,buf=new ArrayBuffer(44+2*frames),v=new DataView(buf);
   const put=(at,t)=>[...t].forEach((x,i)=>v.setUint8(at+i,x.charCodeAt(0)));
   put(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,2*rate,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,2*frames,true);
   for(let i=0;i<frames;i++)v.setInt16(44+2*i,Math.round(9000*Math.sin(i*.031)*Math.sin(i*.0009)),true);
   const wav=new Blob([buf],{type:'audio/wav'});c.setEnabled(true);
   const compressed=await c.encodeWav(wav);if(compressed.type===wav.type)throw Error('Native Opus encoding unexpectedly fell back to WAV.');
   const duration=c.info(await compressed.arrayBuffer());
   const decoded=await new OfflineAudioContext(1,rate*3,rate).decodeAudioData(await compressed.arrayBuffer());
   let dot=0,aa=0,bb=0;const samples=decoded.getChannelData(0);
   for(let i=0;i<Math.min(samples.length,frames);i++){const a=v.getInt16(44+i*2,true)/32768,b=samples[i];dot+=a*b;aa+=a*a;bb+=b*b;}
   const correlation=dot/Math.sqrt(aa*bb);
   const joined=await StewardPocket.build([{blob:wav,duration:frames/rate,paragraphEnd:true},{blob:compressed,duration,paragraphEnd:true}],200);
   const joinedDecoded=await new OfflineAudioContext(1,rate*6,rate).decodeAudioData(await joined.blob.arrayBuffer());
   if(Math.abs(joinedDecoded.duration-(2*frames/rate+.2))>.05)throw Error('Mixed Opus/WAV pocket duration is wrong.');
   const corrupt=new Uint8Array(await compressed.arrayBuffer());corrupt[corrupt.length-1]^=1;
   let rejected=false;try{c.info(corrupt.buffer);}catch{rejected=true;}
   window.StewardBufferedAudio={chunksFor:()=>[{start:0,end:4,segment:0,paragraphEnd:true}]};
   const doc={id:'original-test',owner:'bible',title:'Test',blocks:[{text:'Original synthetic test text.'}],words:[{},{},{},{}]};
   await s.setOwner(null);
   const rec=await s.save({doc,voice:'am_michael',chunks:[{start:0,end:4,segment:0,paragraphEnd:true,blob:wav}]});
   const file=await s.exportFile(doc,'am_michael'),parsed=await s.parseFile(file,doc);
   await s.remove(rec.id);await s.importFile(file,doc,()=>true);
   const loaded=await s.load(doc,'am_michael');
   const audio=new Audio(URL.createObjectURL(loaded.blobs[0]));await audio.play();audio.pause();URL.revokeObjectURL(audio.src);
   c.setEnabled(false);const retained=await c.encodeWav(wav);
   return {wav:wav.size,compressed:compressed.size,duration,expected:frames/rate,decoded:decoded.duration,correlation,rejected,version:rec.version,parsed:parsed.manifest.version,loaded:loaded.blobs[0].type,retained:retained.size};
  });
  console.log('Compact native browser evidence',result);
  assert.ok(result.compressed<result.wav*.3,'at least 70% size reduction for this synthetic sample');
  assert.ok(Math.abs(result.duration-result.expected)<.002);assert.ok(Math.abs(result.decoded-result.expected)<.03);
  assert.ok(result.correlation>.7,'decoded audio must retain the synthetic signal, including priming alignment');assert.equal(result.rejected,true);assert.equal(result.version,2);assert.equal(result.parsed,2);assert.match(result.loaded,/ogg/);assert.equal(result.retained,result.wav);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
