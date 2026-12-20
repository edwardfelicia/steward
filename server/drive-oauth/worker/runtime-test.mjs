// Local-only runtime regression. Never deploy this entry point or use live secrets.
import {Buffer} from 'node:buffer';
import core from '../core.cjs';
import worker,{DriveGrant} from './worker.mjs';
const {createService,DRIVE}=core;
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const owner={uid:'runtime-test-owner',sub:'runtime-test-google'};
const fakeGoogle={
 async exchange(){return {id_token:'synthetic-id',scope:'openid '+DRIVE,refresh_token:'synthetic-runtime-refresh'};},
 async verifyIdentity(){return {sub:owner.sub};},
 async refresh(){return {access_token:'synthetic-runtime-access',token_type:'Bearer',expires_in:3600};}
};
async function rejects(fn,code){let actual;try{await fn();}catch(e){actual=e.code;}assert(actual===code,'Expected '+code+', got '+actual);}
export class RuntimeProbe extends DriveGrant{
 async fetch(){
  try{
   const svc=createService({store:{change:(uid,fn)=>this.change(uid,fn)},google:fakeGoogle,key:Buffer.alloc(32,17),clientId:'synthetic-client',redirectUri:'https://example.test/oauth2callback',deferred:true,callbackAllowed:uid=>uid===owner.uid,lookupPrincipal:async()=>owner});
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
