/* Steward QR pairing: optional, same-account, short-lived encrypted relay.
   Requires reviewed Firestore pairing rules and stewardOps/config.pairingEnabled=true.
   A QR carries only a session ID and ephemeral PUBLIC key. The owner must compare
   the 8-digit verification code on both devices and explicitly approve transfer.
   No real data or recovery secret is logged. */
(()=>{"use strict";
const $=id=>document.getElementById(id),P=window.StewardPairCrypto,V=window.StewardVault;
if(!P||!V||!$("pair-panel"))return;
let request=P.parse(window.location.hash);
let account=null,epoch=0,enabled=false,role=null,unsubscribe=null,deadline=null,host=null,guest=null;
let joining=false,completing=false,flowSerial=0;
const message=value=>{if($("pair-status"))$("pair-status").textContent=value||"";};
function visible(id,on){const el=$(id);if(el)el.hidden=!on;}
function cleanupListener(){if(unsubscribe){unsubscribe();unsubscribe=null;}if(deadline){clearTimeout(deadline);deadline=null;}}
function reset({preserveLink=true}={}){
 flowSerial++;cleanupListener();role=null;host=null;guest=null;joining=false;completing=false;
 visible("pair-host-flow",false);visible("pair-join-flow",false);visible("pair-escrow-flow",false);
 visible("pair-host-approve",false);if($("pair-match"))$("pair-match").checked=false;
 if(!preserveLink&&request){history.replaceState(null,"",window.location.pathname+window.location.search);}
}
const current=(uid,token)=>account?.uid===uid&&epoch===token;
function refresh(){
 visible("pair-consent-setup-label",Boolean(account&&enabled));
 visible("pair-consent-unlock-label",Boolean(account&&enabled));
 visible("pair-panel",Boolean(request||role||account&&enabled&&account.isUnlocked()));
 visible("pair-cancel",Boolean(role||!$("pair-escrow-flow")?.hidden));
 visible("pair-host-start",Boolean(!request&&account&&enabled&&account.isUnlocked()&&!role));
 if(request&&!account)message("Sign in to Steward with the SAME Google account as the trusted device to accept its invitation.");
 if(request&&account&&!enabled)message("Device pairing is not activated. Use your saved recovery key file instead.");
}
async function checkEnabled(uid,token){
 try{
  const snap=await account.api.getDocFromServer(account.api.doc(account.db,"stewardOps","config"));
  if(!current(uid,token))return;
  enabled=snap.exists()&&snap.data()?.version===1&&snap.data()?.pairingEnabled===true;
 }catch{if(current(uid,token))enabled=false;}
 if(!current(uid,token))return;
 refresh();
 if(request&&enabled&&!joining&&!role)void beginJoin(uid,token);
}
function connect(next){
 epoch++;const token=epoch;
 reset();account=next||null;enabled=false;
 refresh();
 if(next)void checkEnabled(next.uid,token);
}
function disconnect(){connect(null);}
function checkExpiry(expiresAt){return Number(expiresAt?.toMillis?.()||0)>Date.now()+2000;}
function scheduleExpiry(uid,token,expiresAt){
 const left=Math.min(180000,Number(expiresAt.toMillis())-Date.now());
 if(!(left>0)){message("Pairing invitation expired. Start again.");return;}
 deadline=setTimeout(()=>{
  if(!current(uid,token)||!role)return;
  const stale=role==="host"?host?.ref:null,staleAccount=account;
  reset();refresh();
  message("Pairing invitation expired. Start a new invitation on the trusted device.");
  if(stale&&staleAccount)void staleAccount.api.deleteDoc(stale).catch(()=>{});
 },left);
}
async function offer(){
 if(!account||!enabled||!account.isUnlocked()||role||request)return;
 const connection=account,uid=connection.uid,token=epoch,flow=++flowSerial;
 try{
  const secret=await V.recallPairingMaterial(connection.scope);
  if(!current(uid,token)||flow!==flowSerial)return;
  if(!secret){visible("pair-escrow-flow",true);message("To enable QR pairing on this trusted browser, confirm your saved recovery key once. It will be encrypted in local browser storage for future pairing.");return;}
  const pair=await P.ephemeral(),id=P.sessionId();
  if(!current(uid,token)||flow!==flowSerial)return;
  const ref=connection.api.doc(connection.db,"users",uid,"pairings",id);
  const expiresAt=connection.api.Timestamp.fromMillis(Date.now()+120000);
  await connection.api.setDoc(ref,{v:1,stage:"offered",createdAt:connection.api.serverTimestamp(),expiresAt,hostPub:pair.publicKey});
  if(!current(uid,token)||flow!==flowSerial){void connection.api.deleteDoc(ref).catch(()=>{});return;}
  role="host";host={...pair,id,ref,expiresAt,link:P.link(window.location.origin+window.location.pathname,id,pair.publicKey),guestPublic:null,context:null};
  visible("pair-escrow-flow",false);visible("pair-host-flow",true);visible("pair-host-approve",false);
  if($("pair-qr")){$("pair-qr").replaceChildren();new window.QRCode($("pair-qr"),{text:host.link,width:230,height:230,correctLevel:window.QRCode.CorrectLevel.M});}
  if($("pair-link"))$("pair-link").value=host.link;
  if($("pair-host-code"))$("pair-host-code").textContent="Waiting for the new device…";
  message("Scan this QR with the NEW device's camera. Sign in there using the same Google account.");
  unsubscribe=connection.api.onSnapshot(ref,async snap=>{
   if(!current(uid,token)||flow!==flowSerial||role!=="host"||host?.ref!==ref||!snap.exists()||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   const d=snap.data();
   if(d.stage==="requested"&&P.validPublic(d.guestPub)&&host?.guestPublic!==d.guestPub){
    try{
     const ctx=await P.context(pair.privateKey,d.guestPub,uid,id,pair.publicKey,d.guestPub);
     if(!current(uid,token)||flow!==flowSerial||role!=="host"||host?.ref!==ref)return;
     host.guestPublic=d.guestPub;host.context=ctx;
     $("pair-host-code").textContent=ctx.code;
     visible("pair-host-approve",true);
     if($("pair-match"))$("pair-match").checked=false;
     if($("pair-approve"))$("pair-approve").disabled=true;
     message("New device requested pairing. Compare these 8 digits with the new device, then approve ONLY if they match.");
    }catch{message("The pairing request could not be verified. Cancel and start again.");}
   }else if(d.stage==="used"){
    message("The new device confirmed an encrypted unlock. Pairing completed. You can close this invitation.");
    visible("pair-host-approve",false);
    cleanupListener();
    void connection.api.deleteDoc(ref).catch(()=>{});
   }
  },()=>message("Pairing connection failed. Your recovery key remains on this browser."));
  scheduleExpiry(uid,token,expiresAt);
  refresh();
 }catch{if(current(uid,token))message("Could not open a pairing invitation. Check connection, activation and browser support.");}
}
async function authorizePairing(){
 if(!account||!account.isUnlocked()||role)return;
 const connection=account,uid=connection.uid,token=epoch,flow=flowSerial,field=$("pair-escrow-input");
 const secret=field?.value||"";if(field)field.value="";
 try{
  const valid=await connection.verifySecret(secret);
  if(!valid||!current(uid,token)||flow!==flowSerial)throw Error("Verification failed.");
  await V.rememberPairingMaterial(connection.scope,secret);
  if(!current(uid,token)||flow!==flowSerial){await V.forgetPairingMaterial(connection.scope).catch(()=>{});return;}
  visible("pair-escrow-flow",false);message("Pairing enabled on this trusted browser. Your key was encrypted locally.");
  await offer();
 }catch{if(current(uid,token)&&flow===flowSerial)message("Could not verify and enable pairing. Check the saved key; nothing was uploaded.");}
}
async function approve(){
 if(!account||role!=="host"||!host?.context||!$("pair-match")?.checked||!account.isUnlocked())return;
 const connection=account,uid=connection.uid,token=epoch,flow=flowSerial;
 const {id,ref,publicKey,guestPublic,context:ctx}=host;
 if(!checkExpiry(host.expiresAt)){message("Pairing expired. Start again.");return;}
 $("pair-approve").disabled=true;
 try{
  const secret=await V.recallPairingMaterial(connection.scope);
  if(!secret||!current(uid,token)||flow!==flowSerial||host?.ref!==ref)throw Error("Pairing material unavailable.");
  const wrapped=await P.seal(ctx,uid,id,publicKey,guestPublic,secret);
  await connection.api.runTransaction(connection.db,async tx=>{
   const snap=await tx.get(ref),d=snap.data();
   if(!current(uid,token)||flow!==flowSerial||host?.ref!==ref||!snap.exists()||d.stage!=="requested"||d.guestPub!==guestPublic||!checkExpiry(d.expiresAt))throw Error("Pairing request changed.");
   tx.update(ref,{stage:"approved",approvedAt:connection.api.serverTimestamp(),...wrapped});
  });
  if(current(uid,token)&&flow===flowSerial&&host?.ref===ref){visible("pair-host-approve",false);message("Encrypted transfer sent. The new device is verifying its cloud plan.");}
 }catch{if(current(uid,token)&&flow===flowSerial){message("Approval was not completed. No recovery key was shared.");$("pair-approve").disabled=false;}}
}
async function beginJoin(uid,token){
 if(!account||!request||role||joining||!enabled)return;
 joining=true;const flow=++flowSerial;
 try{
  const connection=account;
  const ref=connection.api.doc(connection.db,"users",uid,"pairings",request.id);
  const existing=await connection.api.getDocFromServer(ref);
  if(!current(uid,token)||flow!==flowSerial)return;
  const d=existing.data();
  if(!existing.exists()||d.stage!=="offered"||d.hostPub!==request.hostPublic||!checkExpiry(d.expiresAt))throw Error("Invalid or expired invitation.");
  const pair=await P.ephemeral(),ctx=await P.context(pair.privateKey,request.hostPublic,uid,request.id,request.hostPublic,pair.publicKey);
  if(!current(uid,token)||flow!==flowSerial)return;
  await connection.api.runTransaction(connection.db,async tx=>{
   const snap=await tx.get(ref),state=snap.data();
   if(!snap.exists()||state.stage!=="offered"||state.hostPub!==request.hostPublic||!checkExpiry(state.expiresAt))throw Error("Invitation already claimed.");
   tx.update(ref,{stage:"requested",guestPub:pair.publicKey,requestAt:connection.api.serverTimestamp()});
  });
  if(!current(uid,token)||flow!==flowSerial)return;
  role="guest";guest={pair,ctx,ref,expiresAt:d.expiresAt};
  visible("pair-join-flow",true);
  if($("pair-join-code"))$("pair-join-code").textContent=ctx.code;
  message("Compare this 8-digit code with the trusted device. Wait for its owner to approve.");
  unsubscribe=connection.api.onSnapshot(ref,async snap=>{
   if(!current(uid,token)||flow!==flowSerial||role!=="guest"||guest?.ref!==ref||completing||!snap.exists()||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   const state=snap.data();
   if(state.stage!=="approved")return;
   if(state.guestPub!==pair.publicKey||state.hostPub!==request.hostPublic||!checkExpiry(state.expiresAt)){message("Pairing details changed or expired. No key was accepted.");return;}
   completing=true;
   try{
    const secret=await P.unseal(ctx,uid,request.id,request.hostPublic,pair.publicKey,{nonce:state.nonce,sealed:state.sealed});
    if(!current(uid,token)||flow!==flowSerial)return;
    const okay=await connection.receiveSecret(secret,$("pair-join-remember")?.checked===true);
    if(!okay)throw Error("Cloud key verification failed.");
    if(!current(uid,token)||flow!==flowSerial)return;
    await connection.api.runTransaction(connection.db,async tx=>{
     const latest=await tx.get(ref);
     if(!current(uid,token)||flow!==flowSerial||guest?.ref!==ref||!latest.exists()||latest.data()?.stage!=="approved"||latest.data()?.guestPub!==pair.publicKey)throw Error("Pairing expired.");
     tx.update(ref,{stage:"used",usedAt:connection.api.serverTimestamp()});
    });
    if(!current(uid,token)||flow!==flowSerial)return;
    message("Device paired! Encrypted sync is unlocked. Keep your recovery key backup for emergencies.");
    cleanupListener();role=null;guest=null;
    history.replaceState(null,"",window.location.pathname+window.location.search);
    request=null;
    visible("pair-join-flow",false);refresh();
   }catch{if(current(uid,token))message("Pairing did not unlock this cloud plan. Keep your recovery key and try again.");}
   finally{completing=false;}
  },()=>message("The pairing connection failed. Use your recovery key file instead."));
  scheduleExpiry(uid,token,d.expiresAt);
  refresh();
 }catch{if(current(uid,token))message("Could not join this invitation. Verify that both devices use the same Google account, and restart pairing if it expired.");}
 finally{if(flow===flowSerial)joining=false;}
}
async function cancel(){
 const ref=role==="host"?host?.ref:null,who=account;
 reset();if(request){request=null;history.replaceState(null,"",window.location.pathname+window.location.search);}
 message("Pairing cancelled. Your encrypted cloud plan was not changed.");
 if(ref&&who)void who.api.deleteDoc(ref).catch(()=>{});
 refresh();
}
$("pair-host-start")?.addEventListener("click",()=>void offer());
$("pair-escrow-save")?.addEventListener("click",()=>void authorizePairing());
$("pair-match")?.addEventListener("change",e=>{if($("pair-approve"))$("pair-approve").disabled=!e.target.checked;});
$("pair-approve")?.addEventListener("click",()=>void approve());
$("pair-cancel")?.addEventListener("click",()=>void cancel());
$("pair-link-copy")?.addEventListener("click",async()=>{
 if(!host?.link)return;
 try{await navigator.clipboard.writeText(host.link);message("Pairing invitation link copied. Open it only on your new device.");}
 catch{message("Copy not available. Scan the QR code instead.");}
});
// Opening an invitation link on an already-open PWA can be a same-document
// hash navigation, not a reload. Handle it without discarding local edits.
window.addEventListener("hashchange",()=>{
 const next=P.parse(window.location.hash);
 if(next){
  if(request?.id===next.id&&request.hostPublic===next.hostPublic)return;
  const ref=role==="host"?host?.ref:null,prior=account;
  reset();request=next;
  if(ref&&prior)void prior.api.deleteDoc(ref).catch(()=>{});
  message("Pairing invitation detected. Sign in with the same Google account to continue.");
  document.querySelector('.app-footer [data-tab="privacy"]')?.click();
  refresh();
  if(account&&enabled)void beginJoin(account.uid,epoch);
 }else if(request){
  reset();request=null;message("Pairing invitation closed.");refresh();
 }
});
if(request){
 visible("pair-panel",true);message("Pairing invitation detected. Sign in with the same Google account to continue.");
 // The core app routes valid QR hashes to Privacy before this script initializes.
}
window.StewardPairing=Object.freeze({connect,disconnect,refresh});
})();