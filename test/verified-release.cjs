'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {releaseInfo,makeMarker,verifyLive,notes,digest,SITE,MARKER}=require('../scripts/verified_release.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'steward-release-'));
 try{
  const m={version:57,displayVersion:'1.0.0',history:[{version:57,displayVersion:'1.0.0',title:'Synthetic release',changes:['Synthetic improvement']}]};
  const manifest=Buffer.from(JSON.stringify(m)),html=Buffer.from('<button data-release-version="57" data-display-version="1.0.0">Steward</button>');
  fs.writeFileSync(path.join(dir,'release.json'),manifest);fs.writeFileSync(path.join(dir,'index.html'),html);
  const app=Buffer.from('window.synthetic=true;');
  fs.writeFileSync(path.join(dir,'dummy.js'),app);
  fs.writeFileSync(path.join(dir,'sw.js'),'const PRELOAD = ["./","./index.html","./release.json","./dummy.js"];');
  const expected=makeMarker(dir,'a'.repeat(40));
  assert.equal(expected.build,57);assert.equal(releaseInfo(m).tag,'v1.0.0');
  assert.throws(()=>releaseInfo({...m,displayVersion:'v1.0.0'}));
  assert.throws(()=>makeMarker(dir,'main'));
  const voices=fs.readFileSync(path.join(__dirname,'..','reader-neural.js'),'utf8').match(/const VOICES='([^']+)'\.split\(' '\)/)[1].split(' ');
  const clip=Buffer.alloc(100,1);
  const files=Object.fromEntries(voices.map(v=>[v,{bytes:clip.length,sha256:digest(clip)}]));
  const responses=new Map([[MARKER,Buffer.from(JSON.stringify(expected))],['release.json',manifest],['index.html',html],['dummy.js',app],['assets/voice-previews-v1/manifest.json',Buffer.from(JSON.stringify({version:1,files}))]]);
  for(const voice of voices)responses.set('assets/voice-previews-v1/'+voice+'.wav',clip);
  const visited=[];
  const fetcher=async(url,opts)=>{
   assert.ok(url.startsWith(SITE));assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
   const name=new URL(url).pathname.slice(new URL(SITE).pathname.length);
   visited.push(name);const b=responses.get(name);
   return new Response(b||'',{status:b?200:404});
  };
  const verified=await verifyLive(expected,fetcher,1);
  assert.equal(verified.tag,'v1.0.0');assert.equal(visited.length,33);
  assert.match(notes(verified,expected),/Verified build 57;/);
  // Never announce the wrong commit, stale shell, missing clip, or corrupt clip.
  responses.set(MARKER,Buffer.from(JSON.stringify({...expected,commit:'b'.repeat(40)})));
  await assert.rejects(()=>verifyLive(expected,fetcher,1),/not announced/);
  responses.set(MARKER,Buffer.from(JSON.stringify(expected)));
  responses.set('index.html',Buffer.from('stale HTML'));
  await assert.rejects(()=>verifyLive(expected,fetcher,1),/not announced/);
  responses.set('index.html',html);
  responses.set('dummy.js',Buffer.from('wrong build'));
  await assert.rejects(()=>verifyLive(expected,fetcher,1),/not announced/);
  responses.set('dummy.js',app);
  responses.set('assets/voice-previews-v1/'+voices[0]+'.wav',Buffer.alloc(100,2));
  await assert.rejects(()=>verifyLive(expected,fetcher,1),/not announced/);
  console.log('PASS: exact live build/commit verification and fail-closed release announcement.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
