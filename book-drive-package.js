/* Encrypted Drive book archive payload. The original filename and bytes are
   included only inside the encrypted envelope, preserving reader identity. */
(function(root){
'use strict';
const MAX=40000000,HEADER=8192,MAGIC='STWBOOK1',TYPE='steward-book-v1';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),hex=/^[a-f0-9]{64}$/;
async function hash(data){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof data==='string'?enc.encode(data):data)),b=>b.toString(16).padStart(2,'0')).join('');}
function kindOK(kind){return kind==='epub'||kind==='pdf';}
function nameOK(name,kind){return typeof name==='string'&&name.length>0&&name.length<=255&&!/[\x00-\x1f\x7f/\\]/.test(name)&&name.toLowerCase().endsWith('.'+kind);}
function outlineOK(kind,id){return kind==='pdf'?id==='':/^outline-v1-[a-f0-9]{8}$/.test(id);}
function bookOK(b){return b&&typeof b.id==='string'&&b.id.length>0&&b.id.length<=120&&kindOK(b.type);}
function metaOK(m){return m&&m.version===1&&typeof m.bookId==='string'&&m.bookId.length>0&&m.bookId.length<=120&&kindOK(m.kind)&&nameOK(m.name,m.kind)&&Number.isSafeInteger(m.size)&&m.size>0&&m.size<=MAX&&typeof m.digest==='string'&&hex.test(m.digest)&&outlineOK(m.kind,m.outlineId);}
async function verifyBytes(blob,kind,size,digest){
 if(!(blob instanceof Blob)||blob.size!==size||size<=0||size>MAX)throw Error('Invalid book file size.');
 const sig=new Uint8Array(await blob.slice(0,8).arrayBuffer()),text=String.fromCharCode(...sig);
 if(kind==='epub'?!text.startsWith('PK'):!text.startsWith('%PDF-'))throw Error('Invalid book file signature.');
 const actual=await hash(await blob.arrayBuffer());if(digest&&actual!==digest)throw Error('Book file checksum failed.');
 return actual;
}
function matches(book,m){
 return bookOK(book)&&metaOK(m)&&book.id===m.bookId&&book.type===m.kind&&Number(book.mediaSize)===m.size&&(book.epubOutlineId||'')===m.outlineId&&(!book.driveFileDigest||book.driveFileDigest===m.digest)&&(!book.plan?.outlineId||book.plan.outlineId===m.outlineId);
}
async function pack(book,r){
 if(!bookOK(book)||!r||r.id!==book.id||r.kind!==book.type||r.size!==r.blob?.size)throw Error('This attachment does not match the selected book.');
 const m={version:1,bookId:book.id,kind:r.kind,name:r.name,size:r.size,digest:await verifyBytes(r.blob,r.kind,r.size),outlineId:r.kind==='epub'?r.outline?.id||'':''};
 if(!matches(book,m))throw Error('Local book differs from the synced edition. Attach the correct file; existing copies were kept.');
 const header=enc.encode(JSON.stringify(m));if(header.length>HEADER)throw Error('Book archive header too large.');
 const prefix=new Uint8Array(12);prefix.set(enc.encode(MAGIC));new DataView(prefix.buffer).setUint32(8,header.length,true);
 return {meta:m,blob:new Blob([prefix,header,r.blob],{type:'application/octet-stream'})};
}
async function parse(blob,book,expectedDigest){
 if(!(blob instanceof Blob)||blob.size<14||blob.size>MAX+HEADER+12||!bookOK(book)||!hex.test(expectedDigest||''))throw Error('Invalid book archive.');
 const prefix=await blob.slice(0,12).arrayBuffer();if(dec.decode(new Uint8Array(prefix,0,8))!==MAGIC)throw Error('Unknown book archive format.');
 const len=new DataView(prefix).getUint32(8,true);if(!len||len>HEADER||12+len>=blob.size)throw Error('Invalid book archive header.');
 const m=JSON.parse(dec.decode(await blob.slice(12,12+len).arrayBuffer()));
 if(!matches(book,m)||m.digest!==expectedDigest||blob.size!==12+len+m.size)throw Error('Book archive does not match the exact selected edition.');
 const data=blob.slice(12+len,blob.size,m.kind==='epub'?'application/epub+zip':'application/pdf');
 await verifyBytes(data,m.kind,m.size,m.digest);
 return {meta:m,blob:data};
}
async function key(bookId,digest,kind){
 if(typeof bookId!=='string'||!bookId||bookId.length>120||!hex.test(digest||'')||!kindOK(kind))throw Error('Invalid book archive identity.');
 return hash(JSON.stringify([TYPE,bookId,digest,kind]));
}
const api=Object.freeze({TYPE,MAX,hash,pack,parse,key,matches});
root.StewardBookPackage=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
