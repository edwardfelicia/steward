/* Official ESV online reader: remote text is transient, not a narration source. */
(function(){
 "use strict";
 const ENDPOINT="https://steward-esv-api.edwardjohnfelicia.workers.dev";
 const SHORT={"Obadiah":[10,21],"Philemon":[12,25],"2 John":[6,13],"3 John":[7,15],"Jude":[12,25],"Haggai":[19,15,23]};
 function plan(book,chapter,from,to,offset=0){
  const short=SHORT[book];
  if(!Number.isInteger(chapter)||chapter<1||!Number.isInteger(offset)||offset<0)throw Error("Choose a valid passage.");
  if(!short&&!from&&!to)return {reference:book+" "+chapter,offset:0,prev:null,next:null};
  const first=Number(from||1),end=Number(to||short?.[chapter]);
  if(!Number.isInteger(first)||!Number.isInteger(end)||first<1||end<first||end>176||first+offset>end||(short&&end>short[chapter]))throw Error("Choose a valid verse range.");
  const max=short?.[0]||176,start=first+offset,last=Math.min(start+max-1,end);
  return {reference:book+" "+chapter+":"+start+(last>start?"-"+last:""),offset,prev:offset>0?Math.max(0,offset-max):null,next:last<end?last-first+1:null};
 }
 function sameBounds(a,b){return a.reference===b.reference&&a.start===b.start&&a.end===b.end;}
 function audioUrl(value,start,end){
  try{
   const u=new URL(value),m=/^\/(?:[a-zA-Z0-9_-]{1,64}\/){1,8}(\d{8})-(\d{8})\.mp3$/.exec(u.pathname);
   if(u.origin==="https://audio.esv.org"&&!u.username&&!u.password&&!u.search&&!u.hash&&m&&Number(m[1])===start&&Number(m[2])===end)return u.href;
  }catch{}
  return null;
 }
 async function request(kind,reference,signal){
  if(!["text","audio"].includes(kind))throw Error("Unsupported ESV request.");
  const url=new URL(ENDPOINT+"/v1/"+kind);url.searchParams.set("q",reference);
  // A stalled provider, including a stalled response body, has a bounded
  // lifetime. Relay cancellation without depending on AbortSignal.any.
  const controller=new AbortController(),relay=()=>controller.abort();
  if(signal?.aborted)relay();else signal?.addEventListener("abort",relay,{once:true});
  const timer=setTimeout(()=>controller.abort(),20000);
  try{
   let res;
   try{res=await fetch(url.href,{credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal});}
   catch(e){if(signal?.aborted)throw e;throw Error("Official ESV connection timed out or failed. Retry or use an offline Bible.");}
   if(res.status===429)throw Error("ESV is temporarily busy. Try again later or use your offline Bible.");
   if(!res.ok||!res.headers.get("Content-Type")?.includes("application/json"))throw Error("Official ESV is temporarily unavailable. Try your offline copy or BSB.");
   let data;
   try{data=await res.json();}catch(e){if(signal?.aborted)throw e;if(controller.signal.aborted)throw Error("Official ESV response timed out. Retry or use an offline Bible.");throw Error("The ESV response could not be read.");}
   if(!data||data.reference!==reference||!Number.isSafeInteger(data.start)||!Number.isSafeInteger(data.end)||data.start>data.end||data.end-data.start>=176||Math.floor(data.start/1000)!==Math.floor(data.end/1000))throw Error("The ESV passage could not be matched.");
   if(kind==="text"&&(typeof data.text!=="string"||!data.text.trim()||data.text.length>262144||typeof data.canonical!=="string"||data.canonical.length>100))throw Error("The ESV text could not be verified.");
   if(kind==="audio"&&!audioUrl(data.audioUrl,data.start,data.end))throw Error("The official recording could not be verified.");
   return data;
  }finally{clearTimeout(timer);signal?.removeEventListener("abort",relay);}
 }
 window.StewardESV=Object.freeze({plan,request,sameBounds,audioUrl});
})();
