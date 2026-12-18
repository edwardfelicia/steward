'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const d=require('../reader-drive.js');
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json',...headers}});
(async()=>{
 const key=await d.archiveKey('a'.repeat(64),'am_michael'),secret=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 let valid=true;
 const session={valid:()=>valid,accessToken:'synthetic-test-token',...d.envelope(secret,'synthetic-owner',()=>valid)};
 const plaintext=new Blob(['original synthetic audio package']);
 const encrypted=await session.seal(plaintext,key);
 assert.equal(await (await session.open(encrypted,key)).text(),await plaintext.text());
 assert.notEqual(await (await session.seal(plaintext,key)).text(),await encrypted.text(),'fresh nonce');
 await assert.rejects(()=>session.open(encrypted,'b'.repeat(64)),/authentication failed/);
 await assert.rejects(()=>d.envelope(secret,'another-owner',()=>true).open(encrypted,key),/authentication failed/);
 const broken=new Uint8Array(await encrypted.arrayBuffer());broken[broken.length-1]^=1;
 await assert.rejects(()=>session.open(new Blob([broken]),key),/authentication failed/);
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',await encrypted.arrayBuffer())).toString('hex');
 const row={id:'syntheticDriveId1',size:String(encrypted.size),sha256Checksum:digest,ownedByMe:true,trashed:false,appProperties:{stewardArchive:'steward-narration-v1',stewardKey:key,voice:'am_michael'}};
 let calls=[],badLocation=false,space=1000000;
 const mock=async(url,opts)=>{
  const u=new URL(url);calls.push([u.pathname,opts.method||'GET']);
  assert.equal(u.origin,'https://www.googleapis.com');assert.equal(opts.headers.Authorization,'Bearer synthetic-test-token');assert.equal(opts.redirect,'error');
  if(u.pathname.endsWith('/about'))return json({storageQuota:{limit:String(space),usage:'0'}});
  if(u.pathname==='/drive/v3/files'&&u.searchParams.has('q'))return json({files:[row,{...row,id:'foreignFileId123',ownedByMe:false},{...row,id:'notArchiveId123',appProperties:{}}]});
  if(u.pathname==='/upload/drive/v3/files'&&opts.method==='POST'){const m=JSON.parse(opts.body);assert.equal(m.appProperties.stewardKey,key);assert.ok(!m.name.includes('synthetic-owner'));return new Response('',{headers:{Location:badLocation?'https://example.invalid/upload?upload_id=bad':'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}});}
  if(u.pathname==='/upload/drive/v3/files'&&opts.method==='PUT'){assert.equal(opts.body.size,encrypted.size);return json(row);}
  if(u.searchParams.get('alt')==='media')return new Response(encrypted);
  if(opts.method==='PATCH'){assert.deepEqual(JSON.parse(opts.body),{trashed:true});return json({id:row.id,trashed:true});}
  return json(row);
 };
 const c=d.createClient(session,mock);
 assert.deepEqual(await c.catalog(),[row]);assert.equal(await (await c.get(row)).text(),await encrypted.text());
 assert.equal((await c.put(encrypted,key,'am_michael')).id,row.id);
 await c.trash(row);
 await assert.rejects(()=>c.trash({...row,ownedByMe:false}),/Only matching/);
 space=1;await assert.rejects(()=>c.put(encrypted,key,'am_michael'),/Not enough/);space=1000000;
 badLocation=true;await assert.rejects(()=>c.put(encrypted,key,'am_michael'),/Unapproved upload session/);
 valid=false;await assert.rejects(()=>c.catalog(),/connection or account changed/);await assert.rejects(()=>session.open(encrypted,key),/Private sync or account changed/);
 console.log('Drive archive PASS: AES-GCM account/source binding, corruption rejection, narrow owned-file catalog, checksum, quota, destination guard, explicit trash, and account change (mock API only).');
})().catch(e=>{console.error(e);process.exitCode=1;});
