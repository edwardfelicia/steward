/* Browser-side OAuth transport. Disabled unless the reviewed rollout is enabled.
 * Inject the current Firebase account and private-sync guard from cloud-sync.js.
 * Only the fixed Steward Worker receives Firebase ID tokens. Google access
 * tokens are cached in memory, never persisted. No Google refresh token is
 * exposed to this module. No request is made until a caller explicitly opts in.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.StewardDriveOAuthTransport=Object.freeze(api);
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const BASE='https://steward-drive-auth.edwardjohnfelicia.workers.dev';
 const FLOW='steward.drive.oauth.flow.v1';
 const flowOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
 const makeError=(code,message,retryable=false)=>Object.assign(Error(message),{code,retryable});
 const errors={
  not_enabled:'Permanent Drive authorization is not enabled for this account.',
  unauthenticated:'Sign in again to continue private Drive sync.',
  account_deleted:'This Steward account has been deleted.',
  deletion_pending:'Account removal was started. Finish removing the account in Privacy & data before using automatic Drive.',
  account_changed:'Steward account or private sync changed.',
  authorization_pending:'Finish the Google authorization in this tab.',
  reconnect_required:'Google Drive authorization needs to be renewed.',
  invalid_callback:'The Google authorization could not be completed. Connect again.',
  consent_incomplete:'Google Drive permission was not granted.',
  retry_later:'Drive authorization is temporarily busy. Try again online.',
  temporarily_unavailable:'Drive authorization is temporarily unavailable. Local files are unchanged.'
 };
 function error(code){return makeError(code,errors[code]||'Drive authorization could not be completed.',code==='retry_later'||code==='temporarily_unavailable');}
 function create({uid,getIdToken,valid,enabled=false,storage,fetcher=globalThis.fetch?.bind(globalThis),now=Date.now}={}){
  if(typeof uid!=='string'||!uid||typeof getIdToken!=='function'||typeof valid!=='function'||typeof fetcher!=='function')throw Error('Missing OAuth transport context.');
  let generation=0,credential=null,pendingToken=null,disconnected=false,closed=false;
  const active=()=>enabled===true&&!closed&&valid()===true;
  function check(epoch=generation){if(!enabled)throw error('not_enabled');if(!active()||generation!==epoch)throw error('account_changed');}
  function readFlow(){
   try{
    const raw=storage?.getItem(FLOW);
    if(!raw||raw.length>2048)return null;
    const r=JSON.parse(raw);
    if(r.uid!==uid||!flowOK(r.flowId)||!Number.isSafeInteger(r.expiresAt)||r.expiresAt<=now()||r.expiresAt>now()+300000)return null;
    return r;
   }catch{return null;}
  }
  function clearFlow(flowId){try{const r=JSON.parse(storage?.getItem(FLOW)||'null');if(r?.uid===uid&&(!flowId||r.flowId===flowId))storage.removeItem(FLOW);}catch{}}
  async function call(route,epoch,flowId){
   check(epoch);
   let idToken;
   try{idToken=await getIdToken();}catch{check(epoch);throw error('unauthenticated');}
   check(epoch);
   if(typeof idToken!=='string'||!idToken||idToken.length>16000)throw error('unauthenticated');
   let response;
   try{
    response=await fetcher(BASE+'/v1/drive/'+route,{method:'POST',headers:{Authorization:'Bearer '+idToken,'X-Steward-Request':'drive-oauth-v2',...(flowId?{'X-Steward-Flow':flowId}:{})},credentials:'omit',cache:'no-store',redirect:'error',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(45000):undefined});
   }catch{check(epoch);throw error('temporarily_unavailable');}
   check(epoch);
   let body;try{body=await response.json();}catch{throw error('temporarily_unavailable');}
   check(epoch);
   if(!response.ok){
    const code=Object.hasOwn(errors,body?.error)?body.error:response.status===429?'retry_later':response.status>=500?'temporarily_unavailable':response.status===401?'unauthenticated':'invalid_callback';
    throw error(code);
   }
   return body;
  }
  async function begin(){
   check();
   if(pendingToken)throw error('retry_later');
   const epoch=++generation;credential=null;disconnected=false;clearFlow();
   const body=await call('begin',epoch);
   let url;try{url=new URL(body.url);}catch{throw error('invalid_callback');}
   if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||url.searchParams.get('redirect_uri')!==BASE+'/oauth2callback'||url.searchParams.get('response_type')!=='code'||url.searchParams.get('access_type')!=='offline'||url.searchParams.get('code_challenge_method')!=='S256'||!url.searchParams.get('state')||!flowOK(body.flowId)||!Number.isSafeInteger(body.expiresAt)||body.expiresAt<=now()||body.expiresAt>now()+300000)throw error('invalid_callback');
   // Store only the one-use flow reference in this tab. The caller performs
   // navigation after validating that the same account is still unlocked.
   try{storage.setItem(FLOW,JSON.stringify({uid,flowId:body.flowId,expiresAt:body.expiresAt}));if(readFlow()?.flowId!==body.flowId)throw Error();}catch{clearFlow(body.flowId);throw error('invalid_callback');}
   check(epoch);
   return {url:url.href,expiresAt:body.expiresAt};
  }
  async function finalize(){
   check();const f=readFlow();if(!f)throw error('invalid_callback');
   const epoch=generation,body=await call('finalize',epoch,f.flowId);
   if(body?.connected!==true)throw error('invalid_callback');
   clearFlow(f.flowId);credential=null;disconnected=false;
   return true;
  }
  async function token(){
   check();if(disconnected)throw error('reconnect_required');
   if(credential&&credential.expiresAt-now()>60000)return {...credential};
   if(pendingToken)return pendingToken;
   const epoch=generation;
   const work=(async()=>{
    try{
     const t=await call('token',epoch);
     if(typeof t?.accessToken!=='string'||!t.accessToken||t.accessToken.length>16384||/[\r\n]/.test(t.accessToken)||!Number.isSafeInteger(t.expiresAt)||t.expiresAt-now()<60000||t.expiresAt-now()>45*60000)throw error('invalid_callback');
     check(epoch);credential={accessToken:t.accessToken,expiresAt:t.expiresAt};return {...credential};
    }catch(e){
     if(generation===epoch){credential=null;if(e.code==='reconnect_required')disconnected=true;}
     throw e;
    }
   })();
   pendingToken=work;try{return await work;}finally{if(pendingToken===work)pendingToken=null;}
  }
  // Only invalidate the exact access token rejected by Google. A concurrent
  // request may already have replaced it. The archive layer must decide whether
  // an operation is safe to retry; this module never repeats Drive writes.
  function invalidate(rejected){if(credential?.accessToken===rejected)credential=null;}
  function close(){generation++;closed=true;credential=null;pendingToken=null;clearFlow();}
  async function disconnect(){
   check();const epoch=++generation;credential=null;pendingToken=null;disconnected=true;clearFlow();
   // Failure is not success: the caller must report that server removal could
   // not be confirmed and allow an explicit retry without silently reconnecting.
   const r=await call('disconnect',epoch);if(r?.connected!==false)throw error('temporarily_unavailable');return true;
  }
  async function prepareDelete(){
   check();const epoch=++generation;credential=null;pendingToken=null;disconnected=true;clearFlow();
   // Require an explicit, idempotent server acknowledgment before plan deletion.
   const r=await call('prepare-delete',epoch);
   if(r?.connected!==false||r?.deletionFenced!==true)throw error('temporarily_unavailable');
   return true;
  }
  return Object.freeze({begin,finalize,token,invalidate,disconnect,prepareDelete,close,hasFlow:()=>active()&&!!readFlow()});
 }
 return {create};
});
