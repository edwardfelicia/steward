/* Bounded, exact-edition payload for privately acquired Bible files or
 * already normalized structured verse records. No reading positions/notes. */
(function(root){
'use strict';
const TYPE='steward-bible-v1',CODES=['ESV','LSB','NASB','NASB2020','CSB','NKJV'],KINDS=['epub','pdf','json'],MAGIC='STWBIB01',HEADER=8192,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),hex=/^[a-f0-9]{64}$/;
const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof data==='string'?enc.encode(data):data)),b=>b.toString(16).padStart(2,'0')).join('');
const cap=kind=>kind==='json'?20000000:40000000;
function metaOK(m){return m&&m.version===1&&CODES.includes(m.code)&&KINDS.includes(m.kind)&&typeof m.name==='string'&&m.name.length>0&&m.name.length<=255&&!/[\x00-\x1f\x7f/\\]/.test(m.name)&&m.name.toLowerCase().endsWith('.'+m.kind)&&Number.isSafeInteger(m.size)&&m.size>0&&m.size<=cap(m.kind)&&hex.test(m.digest||'');}
async function validate(blob,m){
 if(!metaOK(m)||!(blob instanceof Blob)||blob.size!==m.size)throw Error('Invalid Bible archive metadata or size.');
 const prefix=String.fromCharCode(...new Uint8Array(await blob.slice(0,5).arrayBuffer()));
 if(m.kind==='epub'&&!prefix.startsWith('PK')||m.kind==='pdf'&&prefix!=='%PDF-')throw Error('Invalid Bible file signature.');
 if(await hash(await blob.arrayBuffer())!==m.digest)throw Error('Bible archive checksum failed.');
}
async function key(code,kind,digest){
 if(!CODES.includes(code)||!KINDS.includes(kind)||!hex.test(digest||''))throw Error('Invalid Bible archive identity.');
 return hash(JSON.stringify([TYPE,code,kind,digest]));
}
async function pack(code,record){
 if(!record||!CODES.includes(code)||!KINDS.includes(record.kind))throw Error('Invalid Bible attachment.');
 const blob=record.blob;if(!(blob instanceof Blob)||blob.size<=0||blob.size>cap(record.kind))throw Error('Bible file exceeds its size limit.');
 const m={version:1,code,kind:record.kind,name:record.name,size:blob.size,digest:await hash(await blob.arrayBuffer())};
 await validate(blob,m);const header=enc.encode(JSON.stringify(m));if(header.length>HEADER)throw Error('Bible archive header exceeds its limit.');
 const p=new Uint8Array(12);p.set(enc.encode(MAGIC));new DataView(p.buffer).setUint32(8,header.length,true);
 return {meta:m,blob:new Blob([p,header,blob],{type:'application/octet-stream'})};
}
async function parse(blob,code,link){
 if(!(blob instanceof Blob)||blob.size<14||blob.size>40000000+HEADER+12)throw Error('Invalid Bible archive.');
 const prefix=await blob.slice(0,12).arrayBuffer();if(dec.decode(new Uint8Array(prefix,0,8))!==MAGIC)throw Error('Unknown Bible package.');
 const len=new DataView(prefix).getUint32(8,true);if(!len||len>HEADER||12+len>=blob.size)throw Error('Invalid Bible header.');
 const m=JSON.parse(dec.decode(await blob.slice(12,12+len).arrayBuffer()));
 if(!metaOK(m)||m.code!==code||m.kind!==link?.kind||m.digest!==link.digest||m.size!==link.size||blob.size!==12+len+m.size)throw Error('Bible archive is not the exact linked edition.');
 const data=blob.slice(12+len,blob.size,m.kind==='json'?'application/json':m.kind==='epub'?'application/epub+zip':'application/pdf');
 await validate(data,m);return {meta:m,blob:data};
}
const api=Object.freeze({TYPE,CODES,KINDS,key,pack,parse});root.StewardBiblePackage=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
