'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const p=require('../book-drive-package.js'),d=require('../reader-drive.js');
(async()=>{
 for(const [kind,bytes,outlineId] of [['pdf','%PDF-1.4\nSynthetic test bytes',''],['epub','PK\x03\x04synthetic test bytes','outline-v1-12345678']]){
  const blob=new Blob([bytes]),book={id:'original-book-test',type:kind,mediaSize:blob.size,epubOutlineId:outlineId,plan:{outlineId}};
  const record={id:book.id,kind,name:'Original test.'+kind,size:blob.size,blob,outline:kind==='epub'?{id:outlineId}:null};
  const packed=await p.pack(book,record),m=packed.meta,key=await p.key(book.id,m.digest,kind);
  const linked={...book,driveFileDigest:m.digest};
  const parsed=await p.parse(packed.blob,linked,m.digest);
  assert.equal(parsed.meta.name,record.name);assert.equal(await parsed.blob.text(),bytes);
  await assert.rejects(()=>p.parse(packed.blob,{...linked,id:'other-book'},m.digest),/exact selected edition/);
  await assert.rejects(()=>p.parse(packed.blob,{...linked,mediaSize:999},m.digest),/exact selected edition/);
  await assert.rejects(()=>p.pack({...book,driveFileDigest:'0'.repeat(64)},record),/differs/);
  await assert.rejects(()=>p.pack(book,{...record,name:'../test.'+kind}),/differs/);
  const corrupted=new Uint8Array(await packed.blob.arrayBuffer());corrupted[corrupted.length-1]^=1;
  await assert.rejects(()=>p.parse(new Blob([corrupted]),linked,m.digest),/checksum/);
  const secret=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),env=d.envelope(secret,'account-a',()=>true);
  const sealed=await env.seal(packed.blob,key,p.TYPE);assert.equal(await sealed.slice(0,8).text(),'STWBK01\n');
  assert.equal((await env.open(sealed,key,p.TYPE)).size,packed.blob.size);
  await assert.rejects(()=>env.open(sealed,key),/format/);
  await assert.rejects(()=>d.envelope(secret,'account-b',()=>true).open(sealed,key,p.TYPE),/authentication failed/);
  await assert.rejects(()=>env.open(sealed,'0'.repeat(64),p.TYPE),/authentication failed/);
  const row={id:'syntheticBookId',ownedByMe:true,shared:false,trashed:false,size:String(sealed.size),appProperties:{stewardArchive:p.TYPE,stewardKey:key,fileKind:kind}};
  assert.equal(d.validFile(row,p.TYPE),true);assert.equal(d.validFile(row),false);assert.equal(d.validFile({...row,shared:true},p.TYPE),false);
 }
 console.log('Book package PASS: exact byte/edition binding, filename preservation, type/size/signature/hash validation, separate encrypted domain, wrong account and shared-file rejection.');
})().catch(e=>{console.error(e);process.exitCode=1;});
