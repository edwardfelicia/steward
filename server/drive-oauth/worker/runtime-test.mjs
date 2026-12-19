// Local-only runtime regression. Never deploy this entry point or use live secrets.
import {Buffer} from 'node:buffer';
import core from '../core.cjs';
import worker,{DriveGrant} from './worker.mjs';
const {createService,DRIVE}=core;
export {DriveGrant};
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const owner={uid:'runtime-test-owner',sub:'runtime-test-google'};
const fakeGoogle={
 async exchange(){return {id_token:'synthetic-id',scope:'openid '+DRIVE,refresh_token:'synthetic-runtime-refresh'};},
 async verifyIdentity(){return {sub:owner.sub};},
 async refresh(){return {access_token:'synthetic-runtime-access',token_type:'Bearer',expires_in:3600};}
};
async function rejects(fn,code){let actual;try{await fn();}catch(e){actual=e.code;}assert(actual===code,'Expected '+code+', got '+actual);}
export class RuntimeProbe extends DriveGrant{
 // Local synthetic probe has its own class/namespace; production uses the
 // real object-ID check, exercised separately below and by the routing tests.
 assertAccount(uid){assert(uid===owner.uid,'Unexpected synthetic account');}
 async fetch(){
  try{
   const svc=createService({store:{change:(uid,fn)=>this.change(uid,fn)},google:fakeGoogle,key:Buffer.alloc(32,17),clientId:'synthetic-client',redirectUri:'https://example.test/oauth2callback',deferred:true,callbackAllowed:uid=>uid===owner.uid,lookupPrincipal:async()=>owner});
   await this.ctx.storage.delete('deleteFence');
   await this.ctx.storage.delete('legacyUntil');
   await svc.disconnect(owner);
   const a=await svc.begin(owner),url=new URL(a.url);
   await svc.finish({state:url.searchParams.get('state'),code:'synthetic-code'});
   await rejects(()=>svc.token(owner),'authorization_pending');
   const record=await this.ctx.storage.get('grant');
   assert(!JSON.stringify(record).includes('synthetic-runtime-refresh'),'Refresh credential not encrypted');
   assert(Number.isFinite(await this.ctx.storage.getAlarm()),'Pending record alarm missing');
   await svc.finalize(owner,a.flowId);
   assert(await this.ctx.storage.getAlarm()===null,'Alarm not cleared');
   await rejects(()=>svc.finalize(owner,a.flowId),'invalid_callback');
   const t=await svc.token(owner);
   assert(t.accessToken==='synthetic-runtime-access','Access token mismatch');
   let release;const waiting=new Promise(r=>release=r);let entered;const started=new Promise(r=>entered=r);
   const slow=createService({store:{change:(uid,fn)=>this.change(uid,fn)},google:{...fakeGoogle,async refresh(){entered();await waiting;return fakeGoogle.refresh();}},key:Buffer.alloc(32,17),clientId:'synthetic-client',redirectUri:'https://example.test/oauth2callback',deferred:true,lookupPrincipal:async()=>owner});
   const pending=slow.token(owner);const result=pending.then(()=>null,e=>e.code);await started;
   await rejects(()=>svc.token(owner),'retry_later');
   await svc.disconnect(owner);release();
   assert(await result==='account_changed','Disconnected request was not fenced');
   assert(!await this.ctx.storage.get('grant'),'Grant still stored');
   await rejects(()=>svc.token(owner),'reconnect_required');
   const b=await svc.begin(owner),state=new URL(b.url).searchParams.get('state');
   await this.clearAccount(owner.uid,{deletion:true});
   await rejects(()=>svc.finish({state,code:'synthetic-code'}),'deletion_pending');
   await rejects(()=>svc.begin(owner),'deletion_pending');
   await this.clearAccount(owner.uid);await this.alarm();
   assert(await this.ctx.storage.get('deleteFence')===true,'Deletion fence lost');
   assert(!await this.ctx.storage.get('grant'),'Deleted grant resurrected');
   assert(await this.ctx.storage.getAlarm()===null,'Alarm not cleared after deletion');
   const ns=this.env.DRIVE_GRANTS,req=()=>new Request('https://steward-drive-auth.edwardjohnfelicia.workers.dev/_internal/drive-admission',{method:'POST',headers:{'X-Steward-Quota-Lane':'general'}});
   const good=await ns.get(ns.idFromName('admission:v2')).fetch(req());
   assert(good.status===204,'Real quota object failed');
   const wrong=await ns.get(ns.idFromName('pilot:runtime-test-owner')).fetch(req());
   assert(wrong.status===401,'Wrong object accepted quota route');
   const publicQuota=await worker.fetch(req(),this.env);
   assert(publicQuota.status===404,'Public quota route exposed');
   return Response.json({ok:true});
  }catch(e){return Response.json({ok:false,error:String(e.message).slice(0,250)},{status:500});}
 }
}
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(u.pathname==='/runtime-probe')return env.RUNTIME_PROBE.get(env.RUNTIME_PROBE.idFromName('synthetic')).fetch(req);
 // Exercise the actual production router with the disabled configuration.
 const target=new URL('https://steward-drive-auth.edwardjohnfelicia.workers.dev'+u.pathname+u.search);
 return worker.fetch(new Request(target,req),env);
}};
