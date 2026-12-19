'use strict';
const assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const d=require('../reader-drive.js');
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json',...headers}});
(async()=>{
 const key=await d.archiveKey('a'.repeat(64),'am_michael'),secret=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 let valid=true;
 // Opt-in tab authorization is encrypted, scoped, non-renewable on reload,
 // and cannot be read after expiry, locking, or a different account/key.
 let now=1000000;const kv=new Map(),storage={getItem:k=>kv.get(k)??null,setItem:(k,v)=>kv.set(k,v),removeItem:k=>kv.delete(k)};
 const tab=d.tabAuthorization(secret,'synthetic-owner',()=>valid,storage,()=>now),expiry=now+60000;
 assert.equal(await tab.write('synthetic-tab-token',expiry),true);
 const saved=[...kv.values()][0];assert.ok(!saved.includes('synthetic-tab-token'));
 assert.deepEqual(await d.tabAuthorization(secret,'synthetic-owner',()=>valid,storage,()=>now).read(),{accessToken:'synthetic-tab-token',expiresAt:expiry});
 valid=false;assert.equal(await tab.read(),null);assert.equal(await tab.write('other',expiry),false);valid=true;
 const other=d.tabAuthorization(secret,'different-owner',()=>true,storage,()=>now);
 assert.equal(await other.read(),null);assert.equal(kv.size,0);
 await tab.write('synthetic-tab-token',expiry);
 const wrongKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 assert.equal(await d.tabAuthorization(wrongKey,'synthetic-owner',()=>true,storage,()=>now).read(),null);
 await tab.write('synthetic-tab-token',expiry);now=expiry;assert.equal(await tab.read(),null);assert.equal(kv.size,0);
 assert.equal(await tab.write('new-token',now+d.tabAuthorizationLifetime+1),false);
 await tab.write('new-token',now+1000);tab.clear();assert.equal(kv.size,0);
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
 const row={id:'syntheticDriveId1',size:String(encrypted.size),sha256Checksum:digest,ownedByMe:true,shared:false,trashed:false,appProperties:{stewardArchive:'steward-narration-v1',stewardKey:key,voice:'am_michael'}};
 row.parents=['syntheticRootId'];row.mimeType='application/octet-stream';row.capabilities={canMoveItemWithinDrive:true};
 const folder={id:'syntheticFolderId',name:'Steward',mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,appProperties:{stewardArchiveFolder:'v1'},createdTime:'2026-01-01T00:00:00Z'};
 let folderCreated=false,folderCreates=0,moves=0,folderShared=false;
 let calls=[],badLocation=false,space=1000000,probeRow=null,uploadMeta=null,uploadBlob=null;
 const mock=async(url,opts)=>{
  const u=new URL(url);calls.push([u.pathname,opts.method||'GET']);
  assert.equal(u.origin,'https://www.googleapis.com');assert.equal(opts.headers.Authorization,'Bearer synthetic-test-token');assert.equal(opts.redirect,'error');
  if(u.pathname.endsWith('/about'))return json({storageQuota:{limit:String(space),usage:'0'}});
  if(u.pathname==='/drive/v3/files'&&u.searchParams.has('q')){
   const q=u.searchParams.get('q');
   if(q.includes('stewardArchiveFolder'))return json({files:folderCreated?[{...folder,shared:folderShared}]:[]});
   return json({files:q.includes('steward-narration-v1')?[row,{...row,id:'foreignFileId123',ownedByMe:false},{...row,id:'notArchiveId123',appProperties:{}}]:[]});
  }
  if(u.pathname==='/drive/v3/files'&&opts.method==='POST'){const m=JSON.parse(opts.body);assert.equal(m.name,'Steward');assert.equal(m.mimeType,folder.mimeType);assert.deepEqual(m.appProperties,folder.appProperties);folderCreated=true;folderCreates++;return json(folder);}
  if(u.pathname.endsWith('/'+folder.id))return json({...folder,shared:folderShared});
  if(opts.method==='PATCH'&&u.searchParams.has('addParents')){assert.equal(u.searchParams.get('addParents'),folder.id);assert.equal(u.searchParams.get('removeParents'),row.parents[0]);assert.equal(u.pathname.split('/').pop(),row.id);assert.deepEqual(JSON.parse(opts.body),{});row.parents=[folder.id];moves++;return json(row);}
  if(u.pathname==='/upload/drive/v3/files'&&opts.method==='POST'){const m=JSON.parse(opts.body);uploadMeta=m;assert.ok(!m.name.includes('synthetic-owner'));if(m.appProperties.stewardArchive==='steward-narration-v1')assert.equal(m.appProperties.stewardKey,key);return new Response('',{headers:{Location:badLocation?'https://example.invalid/upload?upload_id=bad':'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}});}
  if(u.pathname==='/upload/drive/v3/files'&&opts.method==='PUT'){if(uploadMeta.appProperties.stewardArchive==='steward-drive-probe-v1'){uploadBlob=opts.body;probeRow={...row,id:'syntheticProbeId1',size:String(uploadBlob.size),sha256Checksum:Buffer.from(await crypto.subtle.digest('SHA-256',await uploadBlob.arrayBuffer())).toString('hex'),appProperties:uploadMeta.appProperties};return json(probeRow);}assert.equal(opts.body.size,encrypted.size);assert.deepEqual(uploadMeta.parents,[folder.id]);row.parents=[folder.id];return json(row);}
  if(u.searchParams.get('alt')==='media')return new Response(u.pathname.endsWith('syntheticProbeId1')?uploadBlob:encrypted);
  if(opts.method==='PATCH'){assert.deepEqual(JSON.parse(opts.body),{trashed:true});return json({id:u.pathname.split('/').pop(),trashed:true});}
  return json(u.pathname.endsWith('syntheticProbeId1')?probeRow:row);
 };
 const c=d.createClient(session,mock);
 assert.deepEqual(await c.catalog(),[row]);assert.equal(await (await c.get(row)).text(),await encrypted.text());
 assert.equal(await c.locateFolder(),null);assert.equal(folderCreates,0,'Read-only folder lookup never creates a folder');
 assert.equal((await c.organize(()=>false)).cancelled,true);assert.equal(folderCreates,0);assert.equal(moves,0);
 const progress=[];
 assert.deepEqual(await c.organize(count=>{assert.equal(count,1);return true;},message=>progress.push(message)),{moved:1,already:0,skipped:0,failed:0,cancelled:false,folderId:folder.id});
 assert.ok(progress.some(x=>x.includes('Checked 1 of 1 archives')));assert.equal(await c.locateFolder(),folder.id);
 assert.equal(folderCreates,1);assert.equal(moves,1);
 assert.equal((await c.organize(()=>true)).already,1);assert.equal(moves,1);
 assert.equal((await c.put(encrypted,key,'am_michael')).id,row.id);assert.equal(folderCreates,1);
 folderShared=true;await assert.rejects(()=>c.locateFolder(),/not private/);await assert.rejects(()=>c.put(encrypted,key,'am_michael'),/not private/);folderShared=false;
 await c.trash(row);
 assert.equal(await c.probe(),true,'synthetic encrypted write/read/trash connection test');
 assert.equal(d.validFile(probeRow),false,'connection probe is not narration');
 await assert.rejects(()=>c.trash({...row,ownedByMe:false}),/Only matching/);
 space=1;await assert.rejects(()=>c.put(encrypted,key,'am_michael'),/Not enough/);space=1000000;
 badLocation=true;await assert.rejects(()=>c.put(encrypted,key,'am_michael'),/Unapproved upload session/);
 // The renewable path is optional; legacy behavior above remains unchanged.
 let currentToken='synthetic-old-access',invalidated=[],readCalls=0,writeCalls=0;
 const renewable={...session,accessToken:undefined,async getAccessToken(){return currentToken;},invalidateAccessToken(t){invalidated.push(t);if(currentToken===t)currentToken='synthetic-new-access';}};
 const renewing=d.createClient(renewable,async(url,opts)=>{
  const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');
  if(opts.method==='PATCH'){writeCalls++;return json({},401);}
  if(u.searchParams.has('q')){readCalls++;return opts.headers.Authorization==='Bearer synthetic-old-access'?json({},401):json({files:[row]});}
  return json(row);
 });
 assert.deepEqual(await renewing.catalog(),[row]);assert.equal(readCalls,2);assert.deepEqual(invalidated,['synthetic-old-access']);
 await assert.rejects(()=>renewing.trash(row),e=>e.authExpired===true);assert.equal(writeCalls,1,'Write must never be automatically replayed');
 let driveRequests=0;const blocked=d.createClient({...renewable,async getAccessToken(){valid=false;return 'synthetic-access';}},async()=>{driveRequests++;return json({files:[]});});
 await assert.rejects(()=>blocked.catalog(),/connection or account changed/);assert.equal(driveRequests,0);valid=true;
 valid=false;await assert.rejects(()=>c.catalog(),/connection or account changed/);await assert.rejects(()=>session.open(encrypted,key),/Private sync or account changed/);
 console.log('Drive archive PASS: AES-GCM account/source binding, corruption rejection, narrow owned-file catalog, checksum, quota, destination guard, explicit trash, and account change (mock API only).');
})().catch(e=>{console.error(e);process.exitCode=1;});
