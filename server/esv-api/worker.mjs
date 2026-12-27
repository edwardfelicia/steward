// Separate read-only ESV gateway. Never send ESV content to narration/AI.
const ORIGIN="https://edwardfelicia.github.io";
const BOOKS=Object.freeze([["Genesis",50],["Exodus",40],["Leviticus",27],["Numbers",36],["Deuteronomy",34],["Joshua",24],["Judges",21],["Ruth",4],["1 Samuel",31],["2 Samuel",24],["1 Kings",22],["2 Kings",25],["1 Chronicles",29],["2 Chronicles",36],["Ezra",10],["Nehemiah",13],["Esther",10],["Job",42],["Psalms",150],["Proverbs",31],["Ecclesiastes",12],["Song of Solomon",8],["Isaiah",66],["Jeremiah",52],["Lamentations",5],["Ezekiel",48],["Daniel",12],["Hosea",14],["Joel",3],["Amos",9],["Obadiah",1],["Jonah",4],["Micah",7],["Nahum",3],["Habakkuk",3],["Zephaniah",3],["Haggai",2],["Zechariah",14],["Malachi",4],["Matthew",28],["Mark",16],["Luke",24],["John",21],["Acts",28],["Romans",16],["1 Corinthians",16],["2 Corinthians",13],["Galatians",6],["Ephesians",6],["Philippians",4],["Colossians",4],["1 Thessalonians",5],["2 Thessalonians",3],["1 Timothy",6],["2 Timothy",4],["Titus",3],["Philemon",1],["Hebrews",13],["James",5],["1 Peter",5],["2 Peter",3],["1 John",5],["2 John",1],["3 John",1],["Jude",1],["Revelation",22]]);
const SHORT_LIMITS=Object.freeze({"Obadiah":10,"Philemon":12,"2 John":6,"3 John":7,"Jude":12,"Haggai":19});
const WINDOWS=[[2,45],[61,800],[1441,4000]];
const baseHeaders={"Cache-Control":"no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Vary":"Origin"};
function json(value,status=200,origin="",extra={}){
 const headers={...baseHeaders,"Content-Type":"application/json; charset=utf-8",...extra};
 if(origin===ORIGIN)headers["Access-Control-Allow-Origin"]=ORIGIN;
 return new Response(JSON.stringify(value),{status,headers});
}
export function parseReference(value){
 if(typeof value!=="string"||value.length>64)return null;
 const m=/^([1-3]?[ ]?[A-Za-z]+(?: [A-Za-z]+)*) ([1-9]\d{0,2})(?::([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?)?$/.exec(value);
 if(!m)return null;
 const index=BOOKS.findIndex(b=>b[0]===m[1]),book=BOOKS[index],chapter=Number(m[2]);
 if(!book||chapter>book[1])return null;
 const first=m[3]?Number(m[3]):null,last=m[4]?Number(m[4]):first,limit=SHORT_LIMITS[book[0]]||176;
 if(first===null&&SHORT_LIMITS[book[0]])return null;
 if(first!==null&&(last<first||last>176||last-first+1>limit))return null;
 const chapterId=(index+1)*1000+chapter;
 return {reference:value,chapterId,first,last,limit};
}
export function validRange(ref,start,end){
 return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&end>=start&&Math.floor(start/1000)===ref.chapterId&&Math.floor(end/1000)===ref.chapterId&&start%1000>=1&&end%1000<=176&&end-start+1<=ref.limit&&
  (ref.first===null||(start%1000===ref.first&&end%1000===ref.last));
}
// Diagnostics are fixed enums only: never include provider bodies, raw URLs,
// query values, headers, Scripture, or credentials.
function inspectAudioLink(location,ref){
 let u;try{u=new URL(location);}catch{return {diagnostic:"AUDIO_LINK_NOT_ABSOLUTE"};}
 if(u.protocol!=="https:")return {diagnostic:"AUDIO_LINK_NOT_HTTPS"};
 if(u.origin!=="https://audio.esv.org")return {diagnostic:u.hostname.endsWith(".esv.org")?"AUDIO_LINK_OTHER_ESV_HOST":"AUDIO_LINK_OTHER_HOST"};
 if(u.username||u.password)return {diagnostic:"AUDIO_LINK_CREDENTIALS"};
 if(u.search||u.hash)return {diagnostic:"AUDIO_LINK_QUERY_OR_FRAGMENT"};
 const m=/^\/(?:[a-zA-Z0-9_-]{1,64}\/){1,8}(\d{8})-(\d{8})\.mp3$/.exec(u.pathname);
 if(!m){
  const shape=u.pathname.match(/(\d{8})-(\d{8})\.mp3$/);
  return {diagnostic:shape?"AUDIO_LINK_PATH_SHAPE":u.pathname.toLowerCase().endsWith(".mp3")?"AUDIO_LINK_FILENAME_SHAPE":"AUDIO_LINK_NOT_MP3"};
 }
 const start=Number(m[1]),end=Number(m[2]);
 if(!validRange(ref,start,end))return {diagnostic:"AUDIO_LINK_REFERENCE_MISMATCH"};
 return {audio:{audioUrl:u.href,start,end}};
}
export function audioResult(location,ref){return inspectAudioLink(location,ref).audio||null;}
// Crossway's documented HTML response contains an official passage audio link.
// Extract only its validated URL; never serve or render publisher HTML.
export function inspectHtmlAudio(passage,ref,start,end){
 if(typeof passage!=="string"||!validRange(ref,start,end))return {diagnostic:"AUDIO_PASSAGE_MISMATCH"};
 const links=[];let otherValid=false;
 for(const match of passage.matchAll(/<a\b([^<>]{1,4096})>/gi)){
  const attrs=new Map();let duplicate=false;
  for(const attr of match[1].matchAll(/(?:^|\s)([a-zA-Z][a-zA-Z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){
   const name=attr[1].toLowerCase();
   if(attrs.has(name)){duplicate=true;break;}
   attrs.set(name,attr[2]??attr[3]);
  }
  if(!attrs.get("class")?.split(/\s+/).includes("mp3link")){
   if(!duplicate&&audioResult(attrs.get("href"),ref))otherValid=true;
   continue;
  }
  if(duplicate)return {diagnostic:"AUDIO_LINK_DUPLICATE_ATTRIBUTE"};
  const found=inspectAudioLink(attrs.get("href"),ref);
  if(!found.audio)return found;
  if(found.audio.start!==start||found.audio.end!==end)return {diagnostic:"AUDIO_LINK_PASSAGE_MISMATCH"};
  links.push(found.audio);
 }
 if(links.length===1)return {audio:links[0]};
 return {diagnostic:links.length>1?"AUDIO_LINK_MULTIPLE":otherValid?"AUDIO_LINK_OTHER_CLASS":"AUDIO_LINK_MISSING"};
}
export function htmlAudioResult(passage,ref,start,end){return inspectHtmlAudio(passage,ref,start,end).audio||null;}
// Conservative rolling windows: include one extra minute bucket to account for
// boundaries. Retain only numeric minute/count pairs, never references or IPs.
export function reserve(previous,now){
 const minute=Math.floor(now/60000);
 if(!Number.isSafeInteger(minute)||minute<0)return null;
 // Undefined is the normal first-use KV result. Any malformed stored
 // ledger fails closed; never reset a used allowance by discarding bad rows.
 if(previous!==undefined){
  if(!previous||typeof previous!=="object"||Array.isArray(previous)||!Number.isSafeInteger(previous.last)||previous.last<0||minute<previous.last||!Array.isArray(previous.buckets)||previous.buckets.length<1||previous.buckets.length>1441)return null;
  let last=-1,total=0;
  for(const row of previous.buckets){
   if(!Array.isArray(row)||row.length!==2||!Number.isSafeInteger(row[0])||row[0]<0||row[0]<=last||row[0]>previous.last||row[0]<=previous.last-1441||!Number.isSafeInteger(row[1])||row[1]<1||row[1]>45)return null;
   last=row[0];total+=row[1];
  }
  if(last!==previous.last||total>4000)return null;
 }
 const buckets=(previous?.buckets||[]).filter(b=>b[0]>minute-1441).map(b=>[b[0],b[1]]);
 if(WINDOWS.some(([window,cap])=>buckets.reduce((sum,b)=>sum+(b[0]>minute-window?b[1]:0),0)>=cap))return null;
 const current=buckets.find(b=>b[0]===minute);
 if(current)current[1]++;else buckets.push([minute,1]);
 return {last:minute,buckets};
}
export class ESVBudget{
 constructor(ctx){this.storage=ctx.storage;}
 async fetch(request){
  if(request.method!=="POST"||new URL(request.url).pathname!=="/reserve")return new Response(null,{status:404});
  const allowed=this.storage.transactionSync(()=>{
   const state=reserve(this.storage.kv.get("budget"),Date.now());
   if(!state)return false;
   this.storage.kv.put("budget",state);return true;
  });
  return new Response(null,{status:allowed?204:429});
 }
}
export async function handle(request,env,fetcher=fetch){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"";
 const ready=typeof env.ESV_API_KEY==="string"&&!!env.ESV_API_KEY.trim()&&!!env.ESV_BUDGET&&env.ESV_API_ENABLED==="true";
 if(url.pathname==="/health"&&request.method==="GET"&&!url.search)return json({service:"steward-esv-api",protocol:1,ready,revision:"audio-path-v2"},ready?200:503,origin);
 if(origin!==ORIGIN)return json({error:"ORIGIN_NOT_ALLOWED"},403);
 if(!["/v1/text","/v1/audio"].includes(url.pathname))return json({error:"NOT_FOUND"},404,origin);
 if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405,origin);
 if(url.searchParams.size!==1||url.searchParams.getAll("q").length!==1)return json({error:"INVALID_QUERY"},400,origin);
 const ref=parseReference(url.searchParams.get("q"));
 if(!ref)return json({error:"INVALID_OR_OVERSIZE_PASSAGE"},400,origin);
 if(!ready)return json({error:"ESV_UNAVAILABLE"},503,origin);
 try{
  const budget=await env.ESV_BUDGET.get(env.ESV_BUDGET.idFromName("global-v1")).fetch("https://budget.internal/reserve",{method:"POST"});
  if(budget.status===429)return json({error:"REQUEST_LIMIT"},429,origin,{"Retry-After":"60"});
  if(budget.status!==204)return json({error:"ESV_UNAVAILABLE"},503,origin);
  const isText=url.pathname==="/v1/text";
  const upstream=new URL("https://api.esv.org/v3/passage/"+(isText?"text":"html")+"/");
  upstream.searchParams.set("q",ref.reference);
  if(isText){
   for(const [k,v] of Object.entries({"include-passage-references":"false","include-verse-numbers":"true","include-first-verse-numbers":"true","include-footnotes":"false","include-footnote-body":"false","include-headings":"false","include-short-copyright":"false","include-copyright":"true"}))upstream.searchParams.set(k,v);
  }else{
   for(const [k,v] of Object.entries({"include-passage-references":"true","include-audio-link":"true","attach-audio-link-to":"passage","include-headings":"false","include-footnotes":"false","include-footnote-body":"false","include-crossrefs":"false","include-short-copyright":"true","include-copyright":"false"}))upstream.searchParams.set(k,v);
  }
  // Never follow redirects with the Authorization header.
  const response=await fetcher(upstream.href,{method:"GET",headers:{Authorization:"Token "+env.ESV_API_KEY,Accept:"application/json"},redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(response.status===429)return json({error:"REQUEST_LIMIT"},429,origin,{"Retry-After":"60"});
  const unavailable=isText?"TEXT_UNAVAILABLE":"AUDIO_UNAVAILABLE";
  const failure=diagnostic=>json(isText?{error:unavailable}:{error:unavailable,diagnostic},502,origin);
  if(!response.ok)return failure("AUDIO_UPSTREAM_HTTP_"+response.status);
  if(!response.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return failure("AUDIO_UPSTREAM_NOT_JSON");
  const length=Number(response.headers.get("Content-Length")||0);
  if(length>262144)return failure("AUDIO_UPSTREAM_OVERSIZE");
  // Bound the response even when the upstream omits Content-Length.
  const reader=response.body?.getReader();if(!reader)return failure("AUDIO_UPSTREAM_EMPTY");
  let size=0,parts=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return failure("AUDIO_UPSTREAM_OVERSIZE");}parts.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  const data=JSON.parse(new TextDecoder().decode(bytes)),range=data?.parsed?.[0],passage=data?.passages?.[0];
  if(!Array.isArray(data?.parsed)||data.parsed.length!==1||!Array.isArray(range)||range.length!==2||!validRange(ref,range[0],range[1])||!Array.isArray(data.passages)||data.passages.length!==1||typeof passage!=="string"||!passage.trim()||typeof data.canonical!=="string"||data.canonical.length>100)return isText?json({error:"PASSAGE_MISMATCH"},502,origin):failure("AUDIO_PASSAGE_MISMATCH");
  if(!isText){
   const found=inspectHtmlAudio(passage,ref,range[0],range[1]);
   if(!found.audio)return failure(found.diagnostic);
   return json({reference:ref.reference,...found.audio},200,origin);
  }
  return json({reference:ref.reference,canonical:data.canonical,start:range[0],end:range[1],text:passage},200,origin);
 }catch{return json({error:"ESV_UNAVAILABLE"},503,origin);}
}
export default {fetch:(request,env)=>handle(request,env)};
