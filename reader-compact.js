/* Optional native Opus speech storage. No network calls. WAV fallback on unsupported encoders. */
(function(root){
'use strict';
const KEY='steward.saved-audio.compact.v1',MIME='audio/ogg; codecs=opus',MAX=64*1024*1024;
const enc=new TextEncoder(),sig=(a,i,s)=>[...s].every((c,n)=>a[i+n]===c.charCodeAt(0));
const table=Uint32Array.from({length:256},(_,n)=>{let c=n<<24;for(let k=0;k<8;k++)c=(c<<1)^((c&0x80000000)?0x04c11db7:0);return c>>>0;});
function crc(a){let c=0;for(let i=0;i<a.length;i++)c=((c<<8)^table[((c>>>24)^((i>=22&&i<26)?0:a[i]))&255])>>>0;return c;}
function enabled(){try{return localStorage.getItem(KEY)==='1';}catch{return false;}}
function setEnabled(v){localStorage.setItem(KEY,v?'1':'0');root.dispatchEvent?.(new Event('steward:compact-mode'));}
function canPlay(){try{return !!root.Audio&&!!new root.Audio().canPlayType(MIME);}catch{return false;}}
function config(rate){return {codec:'opus',sampleRate:rate,numberOfChannels:1,bitrate:48000,opus:{format:'opus',frameDuration:20000,complexity:5,signal:'voice',application:'audio'}};}
async function supported(){try{return !!root.AudioData&&!!root.AudioEncoder&&canPlay()&&(await root.AudioEncoder.isConfigSupported(config(48000))).supported===true;}catch{return false;}}
function headInfo(head){
 if(head.length!==19||!sig(head,0,'OpusHead')||head[8]!==1||head[9]!==1||head[18]!==0)throw Error('Unsupported Opus header.');
 const v=new DataView(head.buffer,head.byteOffset,head.byteLength),pre=v.getUint16(10,true),rate=v.getUint32(12,true);
 if(pre>5760||![0,8000,12000,16000,24000,48000].includes(rate)||v.getInt16(16,true)!==0)throw Error('Invalid Opus header.');
 return pre;
}
function packetOK(p){
 if(p.length<1||p.length>1275)return false;
 const c=p[0]>>3,n=p[0]&3,frames=n===0?1:n===3?(p[1]&63):2;
 const frame=c<12?[480,960,1920,2880][c%4]:c<16?[480,960][c%2]:[120,240,480,960][c%4];
 return !(p[0]&4)&&frames*frame===960;
}
function page(packet,serial,seq,flags,granule){
 const count=Math.floor(packet.length/255)+1,a=new Uint8Array(27+count+packet.length),v=new DataView(a.buffer);
 a.set(enc.encode('OggS'));a[5]=flags;v.setUint32(6,granule,true);v.setUint32(14,serial,true);v.setUint32(18,seq,true);a[26]=count;
 for(let i=0;i<count;i++)a[27+i]=Math.min(255,packet.length-i*255);
 a.set(packet,27+count);v.setUint32(22,crc(a),true);return a;
}
function tags(){const a=new Uint8Array(23);a.set(enc.encode('OpusTags'));new DataView(a.buffer).setUint32(8,7,true);a.set(enc.encode('Steward'),12);return a;}
function mux(head,packets,frames,rate){
 const pre=headInfo(head),end=pre+frames*48000/rate;
 if(!Number.isSafeInteger(end)||end<=pre||end>14405760)throw Error('Invalid Opus duration.');
 const serial=crypto.getRandomValues(new Uint32Array(1))[0],pages=[page(head,serial,0,2,0),page(tags(),serial,1,0,0)];
 let g=0,seq=2;
 for(const packet of packets){if(!packetOK(packet))throw Error('Invalid Opus packet.');g+=960;const last=g>=end;pages.push(page(packet,serial,seq++,last?4:0,last?end:g));if(last)return new Blob(pages,{type:MIME});}
 throw Error('Opus output did not cover the original audio.');
}
function info(buffer){
 if(buffer.byteLength<80||buffer.byteLength>MAX)throw Error('Invalid compact audio size.');
 const a=new Uint8Array(buffer),v=new DataView(buffer);let at=0,seq=0,serial,pre=0,last=0,eos=false;
 while(at<a.length){
  if(eos||at+28>a.length||!sig(a,at,'OggS')||a[at+4]!==0||a[at+26]===0)throw Error('Invalid Ogg page.');
  const flags=a[at+5],g=v.getUint32(at+6,true),n=a[at+26],start=at+27+n;
  if(start>a.length||v.getUint32(at+10,true)!==0||v.getUint32(at+18,true)!==seq)throw Error('Invalid Ogg sequence.');
  const s=v.getUint32(at+14,true);if(seq===0)serial=s;else if(s!==serial)throw Error('Mixed Ogg streams.');
  let len=0;for(let i=0;i<n;i++){const l=a[at+27+i];if(i<n-1?l!==255:l===255)throw Error('Invalid Ogg packet boundary.');len+=l;}
  const end=start+len;if(end>a.length||v.getUint32(at+22,true)!==crc(a.subarray(at,end)))throw Error('Damaged Ogg page.');
  const p=a.subarray(start,end);
  if(seq===0){if(flags!==2||g!==0)throw Error('Invalid Opus start.');pre=headInfo(p);}
  else if(seq===1){if(flags!==0||g!==0||p.length!==23||!p.every((x,i)=>x===tags()[i]))throw Error('Invalid Opus tags.');}
  else{if(!packetOK(p)||![0,4].includes(flags)||g<=last||g>last+960||g>14405760||(!flags&&g!==last+960))throw Error('Invalid compact audio granule.');last=g;eos=flags===4;}
  at=end;seq++;if(seq>15002)throw Error('Compact narration too long.');
 }
 if(!eos||last<=pre||last-pre>14400000)throw Error('Incomplete compact audio.');
 return (last-pre)/48000;
}
async function encodeWav(blob){
 if(!enabled()||blob.type.includes('ogg')||!(await supported()))return blob;
 let encoder;
 try{
  const data=await blob.arrayBuffer(),v=new DataView(data),rate=v.getUint32(24,true),frames=(data.byteLength-44)/2;
  if(![16000,24000,48000].includes(rate)||frames<rate/20||frames>rate*300||!(await root.AudioEncoder.isConfigSupported(config(48000))).supported)return blob;
  let head=null,failed=null;const packets=[];
  encoder=new root.AudioEncoder({output(chunk,meta){
   try{if(meta?.decoderConfig?.description){const d=meta.decoderConfig.description;head=new Uint8Array(d instanceof ArrayBuffer?d:d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength));}
    const p=new Uint8Array(chunk.byteLength);chunk.copyTo(p);packets.push(p);if(packets.length>15002)throw Error('Too many compact frames.');
   }catch(e){failed=e;}
  },error(e){failed=e;}});
  // Chromium emits raw Opus packets plus a native OpusHead description.
  // Feed 48 kHz so the encoder's reported lookahead uses Ogg granule units.
  // 16/24 kHz input is resampled by integer-ratio interpolation; never guess
  // encoder priming or discard source samples when the header is unavailable.
  const outRate=48000,ratio=outRate/rate,outFrames=frames*ratio;
  encoder.configure(config(outRate));
  const pcm=new Int16Array(outFrames+Math.ceil(outRate*.04));
  for(let i=0;i<outFrames;i++){
   const n=i/ratio,a=Math.floor(n),t=n-a,x=v.getInt16(44+a*2,true),y=v.getInt16(44+Math.min(frames-1,a+1)*2,true);
   pcm[i]=Math.round(x+(y-x)*t);
  }
  for(let at=0;at<pcm.length;at+=outRate){
   const input=pcm.subarray(at,Math.min(at+outRate,pcm.length)),ad=new root.AudioData({format:'s16',sampleRate:outRate,numberOfFrames:input.length,numberOfChannels:1,timestamp:Math.round(at/outRate*1e6),data:input});
   try{encoder.encode(ad);}finally{ad.close();}
  }
  await encoder.flush();if(failed||!head)throw failed||Error('Missing Opus header.');
  const compact=mux(head,packets,frames,rate);
  if(Math.abs(info(await compact.arrayBuffer())-frames/rate)>.002||compact.size>=blob.size)return blob;
  return compact;
 }catch{return blob;}finally{if(encoder&&encoder.state!=='closed')try{encoder.close();}catch{}}
}
const api=Object.freeze({MIME,enabled,setEnabled,supported,canPlay,encodeWav,info,mux});
root.StewardCompactAudio=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
