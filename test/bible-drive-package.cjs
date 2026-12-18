'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const p=require('../bible-drive-package.js'),d=require('../reader-drive.js');
(async()=>{
 for(const [kind,bytes] of [['epub','PK\x03\x04original synthetic'],['pdf','%PDF-1.4\noriginal synthetic'],['json','{"books":[{"name":"Mark","chapters":[["Original test verse."]]}]}']]){
  const blob=new Blob([bytes]),r=await p.pack('ESV',{kind,name:'test.'+kind,blob}),m=r.meta,link={kind,digest:m.digest,size:m.size},key=await p.key('ESV',kind,m.digest);
  assert.equal(await (await p.parse(r.blob,'ESV',link)).blob.text(),bytes);
  await assert.rejects(()=>p.parse(r.blob,'NASB',link),/exact linked edition/);
  await assert.rejects(()=>p.parse(r.blob,'ESV',{...link,size:2}),/exact linked edition/);
  const secret=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),env=d.envelope(secret,'account-a',()=>true);
  const sealed=await env.seal(r.blob,key,p.TYPE);assert.equal(await sealed.slice(0,8).text(),'STWBI01\n');
  assert.equal((await env.open(sealed,key,p.TYPE)).size,r.blob.size);
  await assert.rejects(()=>env.open(sealed,key,'steward-book-v1'),/format/);
  await assert.rejects(()=>d.envelope(secret,'account-b',()=>true).open(sealed,key,p.TYPE),/authentication failed/);
  const row={id:'syntheticBibleId',ownedByMe:true,shared:false,trashed:false,size:String(sealed.size),appProperties:{stewardArchive:p.TYPE,stewardKey:key,fileKind:kind}};
  assert.equal(d.validFile(row,p.TYPE),true);assert.equal(d.validFile(row),false);assert.equal(d.validFile({...row,shared:true},p.TYPE),false);
 }
 await assert.rejects(()=>p.pack('BSB',{kind:'pdf',name:'test.pdf',blob:new Blob(['%PDF-1.4'])}),/Invalid Bible/);
 console.log('Bible archive PASS: exact translation/format/bytes, separate authenticated domain, owned private files and wrong-account rejection.');
})().catch(e=>{console.error(e);process.exitCode=1;});
