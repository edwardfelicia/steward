/* Trusted-device OAuth pilot state. Store consent intent and one-use flow references only. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.StewardDriveOAuthSession=Object.freeze(api);
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const PREFIX='steward.drive.oauth.intent.v1.',FLOW='steward.drive.oauth.flow.v1';
 const modes=new Set(['pending','granted','active','disconnect-pending','off']);
 const keyFor=uid=>PREFIX+uid;
 // This is only a quiet UI entry point. The Worker still authenticates and
 // authorizes the one allowlisted account; the URL is not a credential.
 function pilotRequested(mode,search=''){
  if(['pending','granted','active','disconnect-pending'].includes(mode))return true;
  try{return new URLSearchParams(search).get('drive-pilot')==='1';}catch{return false;}
 }
 // An active mode is itself recorded only after explicit opt-in and archive
 // verification. Missing auxiliary legacy markers must not erase that choice;
 // explicit opt-out, unreviewed grants and pending disconnection still win.
 function rememberAllowed(mode,choice,pilotEnabled){
  if(mode==='active')return pilotEnabled===true&&choice!=='0';
  return (!mode||mode==='off')&&choice==='1';
 }
 function mode(storage,uid){try{const value=storage.getItem(keyFor(uid));return modes.has(value)?value:null;}catch{return null;}}
 function write(storage,uid,value){storage.setItem(keyFor(uid),value);if(mode(storage,uid)!==value)throw Error('This browser could not save the Drive authorization choice.');}
 function clearFlow(storage,uid){try{const flow=JSON.parse(storage.getItem(FLOW)||'null');if(flow?.uid===uid)storage.removeItem(FLOW);}catch{}}
 function removed(storage,flowStorage,uid){
  if(!uid)return;
  write(storage,uid,'off');clearFlow(flowStorage,uid);
 }
 function forget(storage,flowStorage,uid){
  if(!uid)return;
  clearFlow(flowStorage,uid);
  const prior=mode(storage,uid);
  if(prior&&prior!=='disconnect-pending')write(storage,uid,'off');
 }
 function create({uid,storage,flowStorage,valid,enabled=false,remembered,transportFactory,getIdToken}){
  if(!uid||!storage||!flowStorage||typeof valid!=='function'||typeof remembered!=='function'||typeof transportFactory!=='function')throw Error('Missing Drive pilot context.');
  const state=()=>mode(storage,uid);
  const context=()=>valid()===true&&remembered()===true;
  function check(){if(!enabled||!context())throw Error('Automatic Drive authorization requires an enabled pilot and remembered private sync.');}
  function client(allow=false,guard=context){return transportFactory({uid,getIdToken,valid:guard,enabled:enabled||allow,storage:flowStorage});}
  async function begin(){
   check();
   if(state()==='disconnect-pending')throw Error('Finish disconnecting Drive first.');
   // Do not replace the existing device choice on a denied/offline pilot.
   const prior=state(),unchanged=()=>context()&&state()===prior;
   const t=client(false,unchanged);
   try{
    const result=await t.begin();
    check();if(!unchanged())throw Error('Drive authorization choice changed.');
    write(storage,uid,'pending');return result.url;
   }catch(e){clearFlow(flowStorage,uid);throw e;}
  }
  async function connect({finish=false,adopt=false}={}){
   check();
   const prior=state();
   if(prior==='disconnect-pending')throw Error('Finish disconnecting Drive first.');
   // Failed grant adoption must not strand the legacy connection.
   let committed=false;
   const unchanged=()=>context()&&state()===prior;
   const live=()=>context()&&['active','granted'].includes(state());
   const t=client(false,()=>committed?live():unchanged());
   if(finish){
    if(prior!=='pending'||!t.hasFlow())throw Error('No matching Google authorization in this tab. Start again.');
    await t.finalize();check();
    if(!unchanged())throw Error('Drive authorization choice changed.');
    write(storage,uid,'granted');
   }else if(adopt){
    if(prior==='pending')throw Error('Finish or restart the pending Google authorization.');
    await t.token();check();
    if(!unchanged())throw Error('Drive authorization choice changed.');
    if(prior!=='active')write(storage,uid,'granted');
   }else if(!['active','granted'].includes(prior))throw Error('Choose automatic Drive authorization first.');
   committed=true;
   const assertLive=()=>{if(!live())throw Error('Private sync or Drive authorization choice changed.');};
   const access=async()=>{assertLive();const value=await t.token();assertLive();return value.accessToken;};
   await access(); // Verify a grant exists before archive operations or saving active consent.
   return {getAccessToken:access,invalidateAccessToken:token=>t.invalidate(token),valid:live,verified:state()==='active',
    markVerified:()=>{assertLive();write(storage,uid,'active');},
    rememberToken:async()=>live()&&state()==='active'};
  }
  async function disconnect(){
   if(!context())throw Error('Unlock remembered private sync to disconnect automatic Drive authorization.');
   if(!state()||state()==='off')return false;
   // Persist the stop intent before attempting a network request. A failed
   // disconnect must never silently re-enable renewal or report success.
   write(storage,uid,'disconnect-pending');
   const t=client(true,()=>context()&&state()==='disconnect-pending');
   await t.disconnect();
   if(!context()||state()!=='disconnect-pending')throw Error('Drive authorization choice changed.');
   write(storage,uid,'off');clearFlow(flowStorage,uid);return true;
  }
  return Object.freeze({state,begin,connect,disconnect});
 }
 return {create,mode,keyFor,forget,removed,pilotRequested,rememberAllowed};
});
