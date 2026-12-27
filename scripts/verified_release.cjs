'use strict';
// Public release metadata only. No personal data, Google credentials or paid service.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const SITE='https://edwardfelicia.github.io/steward/',MARKER='release-deployment.json';
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const shaOK=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const displayOK=v=>typeof v==='string'&&/^[1-9]\d{0,3}\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/.test(v);
function releaseInfo(m){
 assert.ok(Number.isSafeInteger(m.version)&&m.version>=57,'Release build must remain monotonic');
 const note=m.history?.[0];
 assert.ok(displayOK(m.displayVersion)&&note?.version===m.version&&note.displayVersion===m.displayVersion,'Public release label must match newest note');
 assert.ok(typeof note.title==='string'&&note.title.trim()&&Array.isArray(note.changes)&&note.changes.every(s=>typeof s==='string')&&note.changes.length);
 return {build:m.version,displayVersion:m.displayVersion,tag:'v'+m.displayVersion,note};
}
function makeMarker(dir,commit){
 assert.ok(shaOK(commit),'Expected exact GitHub commit');
 const release=fs.readFileSync(path.join(dir,'release.json')),html=fs.readFileSync(path.join(dir,'index.html'));
 const info=releaseInfo(JSON.parse(release));
 assert.ok(html.includes(Buffer.from('data-release-version="'+info.build+'"'))&&html.includes(Buffer.from('data-display-version="'+info.displayVersion+'"')),'Shell release mismatch');
 const sw=fs.readFileSync(path.join(dir,'sw.js'),'utf8');
 const paths=JSON.parse(sw.match(/const PRELOAD = (\[[\s\S]*?\]);/)?.[1]||'null');
 assert.ok(Array.isArray(paths)&&paths.length<=200,'Expected public shell inventory');
 const names=[...new Set(paths.map(p=>p==='./'?'index.html':p.startsWith('./')?p.slice(2):''))].sort();
 assert.ok(names.includes('index.html')&&names.includes('release.json')&&names.every(p=>p.length<=180&&/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(p)&&!p.split('/').some(x=>x==='.'||x==='..')),'Invalid public shell inventory');
 const assets=Object.fromEntries(names.map(p=>[p,digest(fs.readFileSync(path.join(dir,p)))]));
 return {schema:2,commit,build:info.build,displayVersion:info.displayVersion,releaseSha256:digest(release),shellSha256:digest(html),assets};
}
async function verifyLive(expected,fetcher=globalThis.fetch,attempts=15){
 async function read(name){
  const url=new URL(name,SITE);url.searchParams.set('verify',expected.commit+'-'+Date.now());
  const r=await fetcher(url.href,{cache:'no-store',redirect:'error',credentials:'omit',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(12000)});
  assert.ok(r.ok,'Published asset unavailable: '+name);return Buffer.from(await r.arrayBuffer());
 }
 let error;
 for(let n=0;n<attempts;n++){
  try{
   const [marker,release,html]=await Promise.all([read(MARKER),read('release.json'),read('index.html')]);
   assert.deepEqual(JSON.parse(marker),expected,'Live deployment does not match exact release commit');
   assert.equal(digest(release),expected.releaseSha256,'Live release metadata mismatch');
   assert.equal(digest(html),expected.shellSha256,'Live shell mismatch');
   const info=releaseInfo(JSON.parse(release));
   assert.equal(info.build,expected.build);assert.equal(info.displayVersion,expected.displayVersion);
   const paths=Object.keys(expected.assets).filter(p=>!['index.html','release.json'].includes(p));
   for(let i=0;i<paths.length;i+=6)await Promise.all(paths.slice(i,i+6).map(async p=>{
    assert.equal(digest(await read(p)),expected.assets[p],'Live shell asset mismatch: '+p);
   }));
   // The deployment build verifies all 28 generated clips. Also check the
   // published manifest and actual bytes of every advertised public clip.
   const preview=JSON.parse(await read('assets/voice-previews-v1/manifest.json'));
   assert.equal(preview.version,1);
   const expectedVoices=fs.readFileSync(path.join(__dirname,'..','reader-neural.js'),'utf8').match(/const VOICES='([^']+)'\.split\(' '\)/)?.[1].split(' ');
   assert.equal(expectedVoices?.length,28);
   assert.deepEqual(Object.keys(preview.files||{}).sort(),[...expectedVoices].sort());
   for(let i=0;i<expectedVoices.length;i+=7)await Promise.all(expectedVoices.slice(i,i+7).map(async voice=>{
    assert.match(voice,/^(af|am|bf|bm)_[a-z]+$/);
    const meta=preview.files[voice];assert.ok(Number.isSafeInteger(meta.bytes)&&meta.bytes>=46&&meta.bytes<=524288&&/^[a-f0-9]{64}$/.test(meta.sha256));
    const b=await read('assets/voice-previews-v1/'+voice+'.wav');assert.equal(b.length,meta.bytes);assert.equal(digest(b),meta.sha256);
   }));
   return info;
  }catch(e){error=e;console.log('Live verification attempt '+(n+1)+'/'+attempts+': '+e.message);if(n+1<attempts)await new Promise(r=>setTimeout(r,8000));}
 }
 throw Error('Release not announced: '+error?.message);
}
function notes(info,expected){
 return ['Steward '+info.tag+' is verified live at '+SITE,'','## '+info.note.title,...info.note.changes.map(s=>'- '+s),'','## Update your devices','- Desktop: the stable version updates automatically when idle.','- Phone/tablet: open Steward, review What’s new, then choose Update now and Reload Steward.','','Verified build '+expected.build+'; deployed commit '+expected.commit+'.',''].join('\n');
}
function runGh(args){return execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();}
async function main(){
 const [action,dir,commit]=process.argv.slice(2);
 const expected=makeMarker(dir,commit);
 if(action==='stage'){
  fs.writeFileSync(path.join(dir,MARKER),JSON.stringify(expected,null,2)+'\n');
  console.log('Staged public deployment marker for build '+expected.build);return;
 }
 assert.equal(action,'publish');assert.equal(process.env.GITHUB_REF,'refs/heads/main');assert.equal(process.env.GITHUB_REPOSITORY,'edwardfelicia/steward');assert.equal(process.env.GITHUB_SHA,commit);
 const info=await verifyLive(expected);
 const repo=process.env.GITHUB_REPOSITORY;
 // Idempotence: a previously published version is never overwritten/re-tagged.
 // A new build must use a new semantic label. Metadata-only redeployments
 // of the same build are allowed without another notification.
 let existing=null;
 try{existing=JSON.parse(runGh(['release','view',info.tag,'--repo',repo,'--json','tagName,isDraft,isPrerelease,body,url']));}catch{}
 let url;
 if(existing){
  assert.equal(existing.tagName,info.tag);assert.equal(existing.isDraft,false);assert.equal(existing.isPrerelease,false);
  assert.ok(existing.body.includes('Verified build '+expected.build+';'),'Version label already belongs to a different build');
  url=existing.url;console.log('Already published; no duplicate announcement.');
 }else{
  const tmp=path.join(process.env.RUNNER_TEMP||process.cwd(),'steward-verified-release-notes.md');
  fs.writeFileSync(tmp,notes(info,expected));
  // If an existing tag points elsewhere, do not silently publish it.
  const tags=runGh(['api','repos/'+repo+'/git/matching-refs/tags/'+info.tag,'--jq','.[].ref']);
  assert.ok(!tags.split('\n').includes('refs/tags/'+info.tag),'Existing tag requires manual review; not overwritten');
  url=runGh(['release','create',info.tag,'--repo',repo,'--target',commit,'--title','Steward '+info.tag,'--notes-file',tmp,'--latest']);
 }
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Steward '+info.tag+' verified live\n\n[Open Steward]('+SITE+') | [GitHub release]('+url+')\n\nBuild '+expected.build+'; commit '+expected.commit+'\n');
 console.log('Verified live release: '+url);
}
module.exports={releaseInfo,makeMarker,verifyLive,notes,digest,SITE,MARKER};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
