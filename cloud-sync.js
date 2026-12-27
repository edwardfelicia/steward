/* Steward Cloud Sync — Firebase Authentication + Cloud Firestore.
   Public Firebase web configuration is provided in firebase-config.js.
   No user content is stored in the GitHub repository. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const bridge = window.StewardBridge;
  const settings = window.STEWARD_FIREBASE_CONFIG;
  const signInButton = $('cloud-sign-in');
  const headerSignInButton = $('header-google-signin');
  const inviteSignInButton = $('invite-google-signin');
  const headerAccountButton = $('header-cloud-account');
  const headerAccountLabel = $('header-account-label');
  const invite = $('cloud-invite');
  const inviteDismissButton = $('invite-dismiss');
  const signOutButton = $('cloud-sign-out');
  const statusTitle = $('cloud-heading');
  const statusDetail = $('cloud-status');
  const indicator = $('sync-indicator');
  const retryButton=$('cloud-retry'),recoveryInfo=$('cloud-recovery-info'),conflictActions=$('cloud-conflict-actions');
  const downloadRemote=$('cloud-recovery-export'),useRemote=$('cloud-use-remote'),keepLocal=$('cloud-keep-local');

  if (!bridge || !signInButton || !headerSignInButton || !inviteSignInButton ||
      !headerAccountButton || !headerAccountLabel || !invite ||
      !inviteDismissButton || !signOutButton) return;
  // Never authenticate or sync an empty placeholder for an unreadable plan.
  if(bridge.storageBlocked?.())return;
  const signInButtons = [signInButton, headerSignInButton, inviteSignInButton];

  const OWNER_KEY = 'steward.cloud.owner';
  const INVITE_DISMISSED_KEY = 'steward.cloud.invite.dismissed';
  const pendingKey = (uid) => 'steward.cloud.pending.' + uid;
  let firebaseAuth = null;
  let googleProvider = null;
  let firebaseSignIn = null;
  let firebaseSignOut = null;
  let firestore = null;
  let firestoreDoc = null;
  let runTransaction = null,getDocFromServer=null;
  let serverTimestamp = null;
  let unsubscribe = null;
  let user = null;
  let initialized = false;
  let pending = false;
  let uploading = false;
  let changeSerial = 0;
  let pendingTimer = null, retryCount=0, accountBlocked=false, listenerFailed=false;
  const RETRY_DELAYS=[2000,5000,15000,30000];
  const retryable=e=>["unavailable","deadline-exceeded","aborted","internal","auth/network-request-failed"].includes(String(e?.code||"").replace(/^firestore\//,""));
  function clearRetry(reset=false){clearTimeout(pendingTimer);pendingTimer=null;if(reset)retryCount=0;}
  function scheduleRetry(e,session,operation){
    if(!retryable(e)||!navigator.onLine||!user||accountBlocked||conflict||deleting||deletedAccount||retryCount>=RETRY_DELAYS.length)return false;
    const uid=user.uid,delay=RETRY_DELAYS[retryCount++];
    clearRetry();
    pendingTimer=setTimeout(()=>{pendingTimer=null;if(current(uid,session)&&!accountBlocked&&!conflict&&navigator.onLine)operation();},delay);
    return true;
  }
  let baseRevision=null,conflict=null;
  let deleting=false,deletedAccount=false;
  const vault=window.StewardVault;
  let vaultKey=null,vaultMode="checking",vaultCap=false,vaultBusy=false,generated="",restartVault=null,loadVaultConfig=null,authSerial=0,deferredSnapshot=false;
  let vaultRemembered=false,vaultRememberWarning="",autoKeyAttempted=false,regularSelected=false,configKnown=false,inviteDismissedMode="";
  const driveDeviceSessionKey=uid=>'steward.drive.device-session.v1.'+uid;
  function clearDriveTabSession(uid=user?.uid){try{sessionStorage.removeItem('steward.drive.tab-session.v1');}catch{}if(uid)try{localStorage.removeItem(driveDeviceSessionKey(uid));}catch{}}
  const deviceScope=uid=>"steward:"+(settings?.projectId||"test")+":"+uid;
  async function forgetDevice(uid){
    clearDriveTabSession(uid);
    try{window.StewardDriveOAuthSession?.forget(localStorage,sessionStorage,uid);}catch{}
    try{await vault?.forgetDeviceKey?.(deviceScope(uid));return true;}catch{return false;}
  }
  async function rememberDevice(uid,session,key,choice,secret=null,pairConsent=false){
    vaultRemembered=false;vaultRememberWarning="";
    if(!choice){
      if(!await forgetDevice(uid)&&current(uid,session))vaultRememberWarning="Could not remove a previously remembered key. Clear this site's data after exporting wanted records if using a shared device.";
      return;
    }
    try{
      if(!vault?.rememberDeviceKey)throw Error("Device storage unavailable.");
      await vault.rememberDeviceKey(deviceScope(uid),key);
      if(!current(uid,session)){await forgetDevice(uid);return;}
      vaultRemembered=true;
      // Pairing escrow is a distinct, unchecked-by-default choice. No raw
      // recovery code is stored: a nonextractable local key encrypts a copy.
      if(pairConsent&&secret&&vault?.rememberPairingMaterial){
        try{await vault.rememberPairingMaterial(deviceScope(uid),secret);}
        catch{vaultRememberWarning="This device was remembered, but QR pairing storage could not be enabled. Keep your saved recovery key.";}
      }else if(vault?.forgetPairingMaterial){
        try{await vault.forgetPairingMaterial(deviceScope(uid));}
        catch{vaultRememberWarning="Could not verify removal of old QR pairing material. Review this browser's site data before sharing it.";}
      }
    }catch{
      if(current(uid,session)){
        const removed=await forgetDevice(uid);
        if(current(uid,session))vaultRememberWarning=removed?"This browser could not remember your key. Keep your saved key handy; you may need it next time.":"Device-key storage could not be verified or cleared. Keep your recovery key and review this browser's site data before sharing it.";
      }
    }
  }
  const vaultEligible=()=>Boolean(!bridge.hasUnsavedPlan?.()&&user&&vaultCap&&vault?.available?.()&&!deleting&&!deletedAccount&&!vaultBusy&&!uploading&&!conflict&&navigator.onLine&&((vaultMode==="plain"&&initialized&&!pending)||(vaultMode==="choice"&&baseRevision==="missing")));
  const inviteKey=(uid,mode)=>"steward.cloud.private.invite."+uid+"."+mode;
  function renderVaultInvite(){
    const banner=$("vault-invite");if(!banner)return;
    const mode=vaultMode==="choice"?"choice":vaultMode==="locked"?"locked":"plain";
    let dismissed=inviteDismissedMode===mode;
    try{if(user&&localStorage.getItem(inviteKey(user.uid,mode))==="1")dismissed=true;}catch{}
    const offer=Boolean(user&&!deletedAccount&&!deleting&&!dismissed&&bridge.isSetupReady?.()&&(mode==="choice"||mode==="locked"||(vaultMode==="plain"&&vaultCap&&vault?.available?.()&&initialized&&!pending)));
    banner.hidden=!offer;
    if(!offer)return;
    $("vault-invite-title").textContent=mode==="locked"?"Unlock private sync once on this device.":mode==="choice"?"Choose how to sync your plan.":"Keep your cloud plan private.";
    $("vault-invite-detail").textContent=mode==="locked"?"Open your saved recovery key. You can keep using Steward in the meantime.":mode==="choice"?"Your plan is saved here. Private sync is recommended; setup can wait.":"Set up once, then focus on Scripture and prayer.";
    $("vault-invite-open").textContent=mode==="locked"?"Unlock sync":mode==="choice"?"Choose sync":"Set up private sync";
  }

  const vaultMarker=uid=>"steward.cloud.encrypted."+uid;
  const wasEncrypted=uid=>{try{return localStorage.getItem(vaultMarker(uid))==="1";}catch{return false;}};
  function rememberEncrypted(uid){try{localStorage.setItem(vaultMarker(uid),"1");}catch{}}
  function clearGenerated(){generated="";if($("vault-generated"))$("vault-generated").value="";if($("vault-saved"))$("vault-saved").checked=false;if($("vault-setup"))$("vault-setup").hidden=true;}
  function renderVault(message){
    window.dispatchEvent?.(new Event('steward:drive-auth'));
    const el=$("vault-status");if(!el)return;
    const defaultMessage=deletedAccount?"Cloud plan deleted.":!user?"Sign in to check private sync availability.":vaultMode==="choice"?(vaultCap?"Your plan is on this device. Private sync is recommended, or choose regular sync. You can keep using Steward without deciding now.":"Your plan is saved here. Private sync availability could not be verified. Reopen online, or explicitly choose regular sync.") :vaultMode==="locked"?"Private sync is locked. Open your saved recovery key to continue syncing; your local plan stays available.":vaultMode==="unlocked"?(vaultRemembered?"Private sync is on. This browser is remembered; future opens unlock automatically.":"Private sync is on for this session. Keep your recovery key for next time."):vaultMode==="checking"?"Checking your cloud plan…":vaultCap?"Your current cloud plan is not encrypted. Protect it with a one-time setup.":"Ordinary cloud sync. Private sync setup is not activated yet.";
    el.textContent=(message||defaultMessage)+(vaultRememberWarning?" "+vaultRememberWarning:"");
    if($("vault-start")){$("vault-start").hidden=!user||!["plain","choice"].includes(vaultMode)||!vaultCap||!vault?.available?.()||Boolean(generated)||deletedAccount;$("vault-start").disabled=!vaultEligible();}
    if($("vault-regular")){$("vault-regular").hidden=!user||vaultMode!=="choice"||Boolean(generated)||deletedAccount;$("vault-regular").disabled=vaultBusy||uploading||!navigator.onLine;}
    if($("vault-unlock"))$("vault-unlock").hidden=!user||vaultMode!=="locked"||deletedAccount;
    if($("vault-enable"))$("vault-enable").disabled=!vaultEligible()||!generated||$("vault-saved")?.checked!==true;
    if($("vault-open"))$("vault-open").disabled=vaultBusy||!navigator.onLine;
    if($("vault-recovery-file"))$("vault-recovery-file").disabled=vaultBusy||!navigator.onLine;
    if($("vault-forget")){$("vault-forget").hidden=!user||vaultMode!=="unlocked"||deletedAccount;$("vault-forget").disabled=vaultBusy||uploading||deleting;}
    renderVaultInvite();
    window.StewardPairing?.refresh?.();
  }
  function vaultError(code){const e=Error("Encrypted sync needs attention.");e.code=code;return e;}
  function encryptedDoc(snap){return snap.exists()&&Boolean(vault?.isEncrypted?.(snap.data())||Object.prototype.hasOwnProperty.call(snap.data()||{},"cipherVersion"));}
  function pauseVault(message){
    clearDriveTabSession();
    initialized=false;vaultKey=null;vaultRemembered=false;vaultMode="locked";clearGenerated();showConflict(null);clearTimeout(pendingTimer);
    status("Encrypted sync locked",message||"Open Privacy & data and enter your recovery key. Local edits remain on this device.","Sync paused");
    renderVault(message);
  }
  async function readRemote(snap,key,uid){
    if(encryptedDoc(snap)){
      rememberEncrypted(uid);
      if(!key||!vault)throw vaultError("vault-locked");
      try{return await vault.open(key,uid,snap.data());}catch{throw vaultError("vault-invalid");}
    }
    if(wasEncrypted(uid)||key)throw vaultError("vault-downgrade");
    return snap.exists()?snap.data()?.state:null;
  }
  const current=(uid,serial)=>user?.uid===uid&&authSerial===serial&&!accountBlocked&&!deleting&&!deletedAccount&&(!firebaseAuth||firebaseAuth.currentUser?.uid===uid)&&(!bridge.storageOwnerMatches||bridge.storageOwnerMatches(uid));

  const revisionKey=uid=>'steward.cloud.revision.'+uid;
  function cloudRevision(snap){
    if(!snap.exists())return "missing";
    const data=snap.data()||{};
    // The server timestamp also detects writes from older app versions.
    const stamp=data.updatedAt;
    return typeof data.revision==="string"&&data.revision.startsWith("r-")?"rev:"+data.revision:
      Number.isInteger(stamp?.seconds)&&Number.isInteger(stamp?.nanoseconds)?"time:"+stamp.seconds+":"+stamp.nanoseconds:
      "legacy:"+canonical(data.state??null);
  }
  function canonical(value){
    if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
    if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k])).join(",")+"}";
    return JSON.stringify(value);
  }
  function writeDecision(snap,expected,payload,remote=snap.exists()?snap.data()?.state:null){
    const revision=cloudRevision(snap);
    if(remote&&canonical(remote)===canonical(payload))return {kind:"same",revision};
    if(expected!==null&&revision===expected)return {kind:"write",revision};
    return {kind:"conflict",revision,remote};
  }
  function rememberRevision(value){
    baseRevision=value;
    if(!user)return;
    try{if(value===null)localStorage.removeItem(revisionKey(user.uid));else localStorage.setItem(revisionKey(user.uid),value);}catch{}
  }
  function showConflict(value){
    conflict=value;
    if(conflictActions)conflictActions.hidden=!value;
    if(recoveryInfo){
      recoveryInfo.hidden=!value;
      recoveryInfo.textContent=value?"Another copy of your plan differs from the changes on this device. Nothing was overwritten. Download both copies before deciding which to keep.":"";
    }
    if(downloadRemote)downloadRemote.disabled=!value?.remote;
    if(useRemote)useRemote.disabled=!value?.remote||value.remote.version!==1;
    if(keepLocal)keepLocal.disabled=!value||value.revision===null;
    if(value){status("Sync paused","Review both copies in Settings before choosing which to keep.","Sync paused");window.StewardPrivacy?.technical?.("conflict");}
  }
  function exportState(data,name){
    if(!data)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download=name;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  window.StewardCloud = Object.freeze({ isSignedIn: () => Boolean(user) });

  const configured = Boolean(
    settings && typeof settings === 'object' &&
    settings.apiKey && settings.authDomain && settings.projectId && settings.appId
  );

  function status(title, detail, badge) {
    statusTitle.textContent = title;
    statusDetail.textContent = detail;
    indicator.textContent = badge || title;
    if(retryButton){retryButton.hidden=!user||(!pending&&!listenerFailed)||Boolean(conflict)||accountBlocked;retryButton.disabled=!navigator.onLine||uploading;}
    renderVault();
    if (user) {
      headerAccountButton.dataset.tab=["locked","choice"].includes(vaultMode)?"privacy":"settings";
      headerAccountLabel.textContent = vaultMode==="choice"?'Set up sync':badge === 'Cloud synced' ? (vaultMode==="unlocked"?'Private sync':'Synced')
        : badge === 'Syncing…' || badge === 'Connecting' ? 'Syncing…'
        : badge === 'Saved offline' ? 'Offline'
        : badge === 'Not synced' ? 'Retry sync'
        : badge === 'Sync paused' ? 'Review sync' : 'My account';
      headerAccountButton.dataset.sync = badge === 'Cloud synced' ? 'synced'
        : badge === 'Saved offline' ? 'offline' : 'pending';
      headerAccountButton.setAttribute('aria-label',
        'Signed in as ' + (user.email || 'your Google account') + '. ' +
        (badge || title) + '. Open account and sync settings.');
      headerAccountButton.title = detail;
    }
  }

  function inviteDismissed() {
    try { return localStorage.getItem(INVITE_DISMISSED_KEY) === '1'; }
    catch { return false; }
  }

  function showButtons(isSignedIn) {
    for (const button of signInButtons) button.hidden = isSignedIn || !configured;
    signOutButton.hidden = !isSignedIn;
    headerAccountButton.hidden = !isSignedIn;
    invite.hidden = isSignedIn || !configured || inviteDismissed();
  }

  function setSignInBusy(value) {
    for (const button of signInButtons) button.disabled = value;
  }

  function describeError(e) {
    if (e && e.code === 'auth/popup-blocked') return 'Please allow the Google sign-in popup, then try again.';
    if (e && e.code === 'auth/unauthorized-domain') return 'This website must be added under Firebase Authentication → Authorized domains.';
    if (e && e.code === 'auth/operation-not-allowed') return 'Google sign-in must be enabled in Firebase Authentication.';
    if (e && e.code === 'permission-denied') return 'Firestore security rules are denying access. Check that the owner-only rules are published.';
    if (e && e.code === 'unavailable') return 'The cloud is temporarily unavailable. Your plan remains on this device.';
    return 'Cloud connection failed. Your local plan is still available.';
  }

  function hasUsefulLocalContent(data) {
    return Boolean(data && (
      data.profileReady || Object.keys(data.days || {}).length || (data.later || []).length
    ));
  }

  function recordPending() {
    if(deletedAccount||accountBlocked)return;
    if(!user){
      // Firebase may not have initialized yet on an offline device. Keep the
      // pending flag attached to the owner of the currently cached plan.
      try{const owner=localStorage.getItem(OWNER_KEY);if(owner)localStorage.setItem(pendingKey(owner),"1");}catch{}
      return;
    }
    pending = true;
    changeSerial++;
    try { localStorage.setItem(pendingKey(user.uid), '1'); } catch {}
    if(deleting)return;
    if(vaultMode==="choice"){status("Saved on this device","Choose private or regular sync whenever you are ready.","Local only");return;}
    if(vaultMode==="locked"){status("Encrypted sync locked","Your edits are saved on this device. Enter your recovery key in Privacy & data to sync.","Sync paused");return;}
    if(conflict){showConflict(conflict);return;}
    status('Saved on this device', navigator.onLine ? 'Sending your changes to the cloud…' : 'Offline. Your plan will sync when you reconnect.', navigator.onLine ? 'Syncing…' : 'Saved offline');
    clearRetry(true);
    pendingTimer = setTimeout(flush, 500);
  }

  async function flush() {
    if (!user || !initialized || uploading || !pending || !navigator.onLine || conflict || deleting || deletedAccount || accountBlocked) return;
    clearRetry();
    if(bridge.hasUnsavedPlan?.()){status("Device save needed","The current plan has not been saved on this device. Export a private backup or retry the device save before syncing.","Sync paused");return;}
    const currentUserId=user.uid,version=changeSerial,payload=bridge.snapshot(),ref=firestoreDoc;
    const expected=baseRevision,session=authSerial,key=vaultKey,mode=vaultMode;
    const nextRevision="r-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
    uploading=true;
    let retryScheduled=false;
    status("Sending changes","Checking the current cloud copy before saving.","Syncing…");
    try {
      // Keep larger histories on device when a single Firestore document
      // would exceed its safe envelope. Never trim historical records to sync.
      const bytes=new Blob([JSON.stringify(payload)]).size;
      if(bytes>(mode==="unlocked"?700000:850000)){const e=Error("Plan exceeds cloud size limit.");e.code="plan-too-large";throw e;}
      const envelope=mode==="unlocked"?await vault.seal(key,currentUserId,nextRevision,payload):null;
      const result=await runTransaction(firestore,async tx=>{
        if(!current(currentUserId,session))throw Error("Account changed.");
        const remote=await tx.get(ref);
        const decoded=await readRemote(remote,key,currentUserId);
        if(!current(currentUserId,session))throw Error("Account changed.");
        const decision=writeDecision(remote,expected,payload,decoded);
        if(decision.kind==="conflict"||decision.kind==="same")return decision;
        tx.set(ref,envelope?{...envelope,updatedAt:serverTimestamp()}:{state:payload,revision:nextRevision,updatedAt:serverTimestamp()});
        return {kind:"write",revision:"rev:"+nextRevision};
      });
      if(!current(currentUserId,session))return;
      if(result.kind==="conflict"){showConflict(result);return;}
      clearRetry(true);
      rememberRevision(result.revision);
      if(version===changeSerial){
        pending=false;
        try{localStorage.removeItem(pendingKey(currentUserId));}catch{}
        status("Up to date","Your changes have reached the cloud.","Cloud synced");
      }
    }catch(e){
      if(current(currentUserId,session)){
        if(String(e?.code||"").startsWith("vault-"))pauseVault(e.code==="vault-downgrade"?"Encrypted cloud format changed unexpectedly. Your local data is untouched.":"Encrypted cloud plan needs your recovery key. Local edits are preserved.");
        else{
          retryScheduled=scheduleRetry(e,session,flush);
          const detail=e?.code==="plan-too-large"?"This plan is too large for one cloud document. Keep a private backup; no historical records were trimmed or uploaded.":mode==="unlocked"?"Encrypted sync could not finish. Your local plan is unchanged.":describeError(e);
          status("Saved on this device",detail+(retryScheduled?" Steward will retry automatically while open.":" Use Retry sync when ready."),navigator.onLine?"Not synced":"Saved offline");
          window.StewardPrivacy?.technical?.("failure");
        }
      }
      if(!String(e?.code||"").startsWith("vault-"))console.warn("Steward sync failed.");
    }finally{
      if(authSerial===session){
        uploading=false;
        if(retryButton)retryButton.disabled=!navigator.onLine;
        renderVault();
        const recheck=deferredSnapshot;deferredSnapshot=false;
        if(!retryScheduled&&current(currentUserId,session)&&initialized&&!conflict&&recheck&&restartVault){
          initialized=false;restartVault();
        }else if(!retryScheduled&&current(currentUserId,session)&&initialized&&pending&&navigator.onLine&&!conflict&&version!==changeSerial){
          clearTimeout(pendingTimer);pendingTimer=setTimeout(flush,150);
        }
      }
    }
  }

  function retrySync(){
    if(!user||accountBlocked||conflict||deleting||deletedAccount||!navigator.onLine)return;
    clearRetry(true);
    if(listenerFailed&&restartVault){listenerFailed=false;restartVault();}else flush();
  }
  retryButton?.addEventListener("click",retrySync);
  downloadRemote?.addEventListener("click",()=>exportState(conflict?.remote,"steward-cloud-conflict-"+Date.now()+".json"));
  useRemote?.addEventListener("click",async()=>{
    if(!user||!conflict?.remote||conflict.remote.version!==1)return;
    if(!window.confirm("Replace this device's unsynced records with the reviewed cloud copy? Your current device copy will be downloaded first."))return;
    const choice=conflict,uid=user.uid,serial=changeSerial,session=authSerial,key=vaultKey;
    useRemote.disabled=true;keepLocal.disabled=true;
    try{
      const latest=await getDocFromServer(firestoreDoc);
      if(user?.uid!==uid||conflict!==choice)return;
      const revision=cloudRevision(latest),remote=await readRemote(latest,key,uid);
      if(!current(uid,session)||conflict!==choice)return;
      if(revision!==choice.revision||serial!==changeSerial){showConflict({kind:"conflict",revision,remote});return;}
      if(!remote||remote.version!==1){showConflict({kind:"conflict",revision,remote});return;}
      exportState(bridge.snapshot(),"steward-device-before-cloud-"+Date.now()+".json");
      if(!bridge.applyRemote(remote))return;
      pending=false;try{localStorage.removeItem(pendingKey(uid));}catch{}
      rememberRevision(revision);showConflict(null);
      status("Cloud copy loaded","Your previous device copy was offered as a backup.","Cloud synced");
    }catch(e){
      if(current(uid,session)&&conflict===choice){if(String(e?.code||"").startsWith("vault-"))pauseVault();else status("Sync paused","Could not verify the latest cloud copy. Reconnect and review again.","Sync paused");}
    }finally{
      if(user?.uid===uid&&conflict){useRemote.disabled=!conflict.remote||conflict.remote.version!==1;keepLocal.disabled=conflict.revision===null;}
    }
  });
  keepLocal?.addEventListener("click",()=>{
    if(!user||!conflict||conflict.revision===null)return;
    if(!window.confirm("Replace the reviewed cloud copy with this device's plan? Download both copies first. If the cloud changes again, sync will pause again."))return;
    const choice=conflict;
    exportState(choice.remote,"steward-cloud-before-replacement-"+Date.now()+".json");
    rememberRevision(choice.revision);showConflict(null);recordPending();flush();
  });

  window.addEventListener('steward:local-change', () => {
    recordPending();
  });
  window.addEventListener('online', () => {
    if (user) {
      status('Back online', 'Checking for unsent changes…', 'Connecting');
      if(conflict)showConflict(conflict);else if(listenerFailed||pending)retrySync();
    }
  });
  window.addEventListener('offline', () => {
    clearRetry();
    if(user&&conflict)showConflict(conflict);else if(user)status('Offline', 'Changes continue saving on this device and will sync after reconnecting.', 'Saved offline');
  });

  const accountDialog=$("account-plan-recovery"),accountStatus=$("account-plan-recovery-status");
  function blockAccount(detail){
    accountBlocked=true;initialized=false;vaultKey=null;vaultMode="checking";clearRetry(true);
    if(unsubscribe){unsubscribe();unsubscribe=null;}
    window.__stewardNarrationOwner=undefined;window.dispatchEvent?.(new Event("steward:narration-owner"));
    window.StewardPairing?.disconnect?.();
    void window.StewardPrivacy?.connect?.(null);
    window.StewardReaderAudio?.reset?.({forget:true,hideMediaTitles:true});
    window.StewardLocalReader?.close?.({discard:true});window.StewardBible?.leavePage?.({discard:true});
    status("Account change paused",detail,"Sync paused");
    const line=$("account-plan-recovery-detail");if(line)line.textContent=detail;
    if(accountDialog&&!accountDialog.open)accountDialog.showModal();
  }
  accountDialog?.addEventListener("cancel",event=>event.preventDefault());
  $("account-plan-retry")?.addEventListener("click",()=>location.reload());
  $("account-plan-signin")?.addEventListener("click",async()=>{
    if(!firebaseAuth||!firebaseSignIn||!navigator.onLine)return;
    if(accountStatus)accountStatus.textContent="Choose the Google account that owns the previous local plan.";
    try{await firebaseSignIn(firebaseAuth,googleProvider);}catch{if(accountStatus)accountStatus.textContent="Sign-in was not completed. Try again or reopen Steward.";}
  });
  async function beginGoogleSignIn() {
    if (!firebaseAuth || !firebaseSignIn) {
      status('Preparing Google sign-in', 'Please check your connection and try again.', 'Connecting');
      return;
    }
    if (!navigator.onLine) {
      status('You are offline', 'Reconnect to sign in. Your existing plan is still saved on this device.', 'Local only');
      return;
    }
    setSignInBusy(true);
    status('Opening Google sign-in', 'Choose the account you want to use on every device.', 'Signing in…');
    try {
      await firebaseSignIn(firebaseAuth, googleProvider);
    } catch (e) {
      console.warn('Steward sign-in:', e);
      if (e?.code !== 'auth/popup-closed-by-user') {
        status('Sign-in not completed', describeError(e), 'Local only');
      } else {
        status('Sign in when ready', 'Your plan is still saved on this device.', 'Local only');
      }
    } finally {
      setSignInBusy(false);
    }
  }

  for (const button of signInButtons) button.addEventListener('click', beginGoogleSignIn);
  inviteDismissButton.addEventListener('click', () => {
    try { localStorage.setItem(INVITE_DISMISSED_KEY, '1'); } catch {}
    invite.hidden = true;
  });

  signOutButton.addEventListener('click', async () => {
    if (!firebaseAuth || !firebaseSignOut || !user || deleting || uploading || vaultBusy||accountBlocked) return;
    const keepDevice=vaultMode==="choice"&&baseRevision==="missing",uid=user.uid,session=authSerial;
    if (bridge.hasUnsavedPlan?.()||(pending&&!keepDevice)) {
      window.alert('Some changes have not reached the cloud. Reconnect and wait for sync before signing out.');
      return;
    }
    if (!window.confirm(keepDevice?'Sign out and keep this unsynced plan on this device?':'Sign out of Steward on this browser? Your cloud plan remains available. The local plan and remembered private-sync key will be removed from this browser.')) return;
    signOutButton.disabled = true;vaultBusy=true;renderVault();
    try {
      const forgotten=await forgetDevice(uid);
      if(!current(uid,session))return;
      if(forgotten)vaultRemembered=false;
      if(bridge.hasUnsavedPlan?.()||(pending&&!keepDevice)){window.alert("New changes are waiting to save or sync. Sign-out was cancelled.");return;}
      if (unsubscribe) { unsubscribe(); unsubscribe = null; }
      initialized=false;clearTimeout(pendingTimer);
      await firebaseSignOut(firebaseAuth);
      if(user&&user.uid!==uid)return;
      if(!keepDevice&&bridge.resetLocal()!==true){
        blockAccount("The local plan could not be removed safely. The previous ownership marker is retained. Sign back into your previous account before continuing.");
        return;
      }
      try {
        if(!bridge.changeStoredOwner(uid,null))throw Error("Ownership cleanup was not confirmed.");
        localStorage.removeItem(revisionKey(uid));if(keepDevice)localStorage.removeItem(pendingKey(uid));
      } catch {
        blockAccount("The previous ownership marker could not be removed. Reopen Steward before continuing.");return;
      }
      status('Signed out', (keepDevice?'Your plan remains on this device.':'Your cloud plan can be loaded again after signing in.')+(forgotten?'':' Could not confirm removal of the browser key. Export wanted records and clear site data on a shared device.'), 'Local only');
      showButtons(false);
    } catch (e) {
      status('Could not sign out', describeError(e), 'Cloud connection');
    } finally {
      signOutButton.disabled = false;
      if(authSerial===session){vaultBusy=false;renderVault();}
    }
  });

  // The original app still functions without Firebase being configured.
  if (!configured) {
    status('Sync is not connected yet', 'This version continues saving locally. Connect a Firebase project to enable Google sign-in and secure cloud sync.', 'Local only');
    showButtons(false);
    return;
  }

  async function start() {
    showButtons(false);
    setSignInBusy(true);
    status('Connecting to Firebase', 'Preparing secure Google sign-in…', 'Connecting');
    try {
      const base = 'https://www.gstatic.com/firebasejs/13.5.0/';
      const [{ initializeApp }, authApi, storeApi] = await Promise.all([
        import(base + 'firebase-app.js'),
        import(base + 'firebase-auth.js'),
        import(base + 'firebase-firestore.js')
      ]);
      const app = initializeApp(settings);
      firebaseAuth = authApi.getAuth(app);
      googleProvider = new authApi.GoogleAuthProvider();
      firebaseSignIn = authApi.signInWithPopup;
      firebaseSignOut = authApi.signOut;
      // Optional Drive access is independent of normal sign-in and never enables
      // Firebase Storage. Keep the private-sync key inside this closure.
      const driveReady=()=>window.STEWARD_DRIVE_ARCHIVE_ENABLED===true&&!!user&&!!vaultKey&&vaultMode==='unlocked'&&!deleting&&!deletedAccount&&!vaultBusy;
      const verifiedDriveKey=uid=>'steward.drive.verified.v1.'+uid;
      const driveVerified=()=>{try{return driveReady()&&localStorage.getItem(verifiedDriveKey(user.uid))==='1';}catch{return false;}};
      const rememberDriveKey=uid=>'steward.drive.tab-consent.v1.'+uid;
      const canRememberSession=()=>driveReady()&&vaultRemembered;
      const pilotEnabled=()=>window.STEWARD_DRIVE_OAUTH_ENABLED===true&&window.STEWARD_DRIVE_OAUTH_CLEANUP_ENABLED===true&&!!window.StewardDriveOAuthTransport&&(window.STEWARD_DRIVE_OAUTH_GENERAL_ENABLED===true||window.StewardDriveOAuthSession?.pilotRequested?.(pilotMode(user?.uid),window.location?.search||'')===true);
      const pilotMode=uid=>uid?window.StewardDriveOAuthSession?.mode(localStorage,uid)||null:null;
      const rememberSessionEnabled=()=>{try{if(!canRememberSession())return false;const mode=pilotMode(user?.uid),choice=localStorage.getItem(rememberDriveKey(user.uid));return window.StewardDriveOAuthSession?.rememberAllowed?.(mode,choice,pilotEnabled())??((!mode||mode==='off')&&choice==='1');}catch{return false;}};
      const setRememberSession=v=>{if(v&&!canRememberSession())throw Error('Remember private sync on this trusted device first.');if(!user)return;try{localStorage.setItem(rememberDriveKey(user.uid),v?'1':'0');}catch{throw Error('This browser could not save the preference.');}if(!v)clearDriveTabSession();};
      function driveContext(){
        if(!driveReady())throw Error('Unlock private sync first.');
        const uid=user.uid,serial=authSerial,key=vaultKey,account=user;
        const valid=()=>driveReady()&&current(uid,serial)&&firebaseAuth.currentUser?.uid===uid&&vaultKey===key;
        const tab=()=>{try{return window.StewardDriveArchive.tabAuthorization(key,uid,()=>valid()&&rememberSessionEnabled(),sessionStorage);}catch{return null;}};
        // A trusted browser may restore the same encrypted short-lived token
        // after closing/reopening the app. Account-specific storage avoids
        // mixing identities. The nonextractable remembered vault key is needed.
        const device=()=>{try{const name=driveDeviceSessionKey(uid),storage={getItem:()=>localStorage.getItem(name),setItem:(_k,v)=>localStorage.setItem(name,v),removeItem:()=>localStorage.removeItem(name)};return window.StewardDriveArchive.tabAuthorization(key,uid,()=>valid()&&rememberSessionEnabled(),storage);}catch{return null;}};
        async function session(accessToken,expiresAt,verified){
          const ownerKey=await window.StewardSavedAudio.hash('steward-drive-consent:'+uid);
          const live=()=>valid()&&Date.now()<expiresAt;
          if(!live())throw Error('Private sync or account changed.');
          return {accessToken,expiresAt,ownerKey,valid:live,verified,markVerified:()=>{if(live())try{localStorage.setItem(verifiedDriveKey(uid),'1');}catch{}},
            rememberToken:async()=>{if(!live()||!rememberSessionEnabled())return false;const saved=await device()?.write(accessToken,expiresAt);if(saved){tab()?.clear();return true;}return (await tab()?.write(accessToken,expiresAt))===true;},
            ...window.StewardDriveArchive.envelope(key,uid,live)};
        }
        function pilot(){
          if(!window.StewardDriveOAuthSession||!window.StewardDriveOAuthTransport)throw Error('Automatic Drive authorization is unavailable in this version.');
          return window.StewardDriveOAuthSession.create({uid,storage:localStorage,flowStorage:sessionStorage,valid,enabled:pilotEnabled(),remembered:()=>vaultRemembered,getIdToken:()=>account.getIdToken(),transportFactory:window.StewardDriveOAuthTransport.create});
        }
        async function renewable(options){
          const part=await pilot().connect(options),ownerKey=await window.StewardSavedAudio.hash('steward-drive-consent:'+uid);
          if(!part.valid())throw Error('Private sync or account changed.');
          return {...part,ownerKey,markVerified:()=>{part.markVerified();if(part.valid()){try{localStorage.setItem(verifiedDriveKey(uid),'1');}catch{}clearDriveTabSession(uid);}},...window.StewardDriveArchive.envelope(key,uid,part.valid)};
        }
        return {uid,account,valid,tab,device,session,pilot,renewable};
      }
      window.StewardDriveAuth=Object.freeze({available:driveReady,previouslyVerified:driveVerified,canRememberSession,rememberSessionEnabled,setRememberSession,clearSession:clearDriveTabSession,
        pilotState:()=>({available:pilotEnabled()&&canRememberSession(),mode:pilotMode(user?.uid),returning:new URL(window.location.href).searchParams.get('drive-auth')==='return'}),
        async beginRenewable(){
          const ctx=driveContext();
          if(!pilotEnabled()||!vaultRemembered)throw Error('Automatic Drive authorization is not enabled for this trusted device.');
          if(bridge.saveBeforeUpdate?.()!==true)throw Error('Save your current changes before opening Google authorization.');
          const url=await ctx.pilot().begin();if(!ctx.valid())throw Error('Private sync or account changed.');
          // A same-tab redirect preserves the one-use reference; no token enters the URL.
          window.location.assign(url);
        },
        async disconnectRenewable(){
          const mode=pilotMode(user?.uid);
          if(!mode||mode==='off')return false;
          return driveContext().pilot().disconnect();
        },
        async resume(){
          if(!rememberSessionEnabled())return null;
          const ctx=driveContext();
          if(pilotMode(ctx.uid)==='active')return ctx.renewable();
          if(!driveVerified())return null;
          const cached=await ctx.device()?.read()||await ctx.tab()?.read();
          return cached&&ctx.valid()?ctx.session(cached.accessToken,cached.expiresAt,true):null;
        },
        async connect({renewable=false,finishOAuth=false,adoptOAuth=false}={}){
          const ctx=driveContext(),mode=pilotMode(ctx.uid);
          if(renewable||mode&&mode!=='off'){
            if(!pilotEnabled()||!vaultRemembered)throw Error('Automatic Drive authorization requires the enabled pilot and remembered private sync. Disconnect the pilot before switching modes.');
            if(finishOAuth&&new URL(window.location.href).searchParams.get('drive-auth')!=='return')throw Error('Return from Google in the same tab first.');
            const result=await ctx.renewable({finish:finishOAuth,adopt:adoptOAuth});
            if(finishOAuth&&ctx.valid()){
              const url=new URL(window.location.href);url.searchParams.delete('drive-auth');window.history.replaceState(window.history.state,'',url.href);
            }
            return result;
          }
          const provider=new authApi.GoogleAuthProvider();provider.addScope('https://www.googleapis.com/auth/drive.file');
          const verified=driveVerified();
          if(!verified)provider.setCustomParameters({prompt:'consent'});
          const result=await authApi.reauthenticateWithPopup(ctx.account,provider);
          if(!ctx.valid()||result.user.uid!==ctx.uid)throw Error('Google account changed.');
          const accessToken=authApi.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
          if(!accessToken)throw Error('Drive consent did not provide authorization.');
          return ctx.session(accessToken,Date.now()+window.StewardDriveArchive.tabAuthorizationLifetime,verified);
        }
      });
      firestore = storeApi.getFirestore(app);
      runTransaction = storeApi.runTransaction;
      getDocFromServer=storeApi.getDocFromServer;
      serverTimestamp = storeApi.serverTimestamp;

      const opsRef=storeApi.doc(firestore,"stewardOps","config");
      loadVaultConfig=async()=>{const s=await getDocFromServer(opsRef);return s.exists()&&s.data()?.version===1&&s.data()?.encryptionEnabled===true;};
      const deletedRef=uid=>storeApi.doc(firestore,"stewardDeletedAccounts",uid);
      const adminRef=uid=>storeApi.doc(firestore,"stewardAdmins",uid);
      const assertCurrent=uid=>{if(user?.uid!==uid||firebaseAuth.currentUser?.uid!==uid)throw Error("Account changed.");};
      async function deleteOwnAccount(uid){
        assertCurrent(uid);
        if(deleting||uploading||vaultBusy||!navigator.onLine)return "unconfirmed";
        const account=user,ref=storeApi.doc(firestore,"users",uid,"private","steward"),marker=deletedRef(uid);
        deleting=true;
        let committed=false,frozen=false;
        try{
          // Reconfirm activation with the server, then require fresh Google authentication.
          const cap=await getDocFromServer(opsRef);
          if(!cap.exists()||cap.data()?.version!==1||cap.data()?.deletionEnabled!==true)throw Error("Deletion is not activated.");
          assertCurrent(uid);
          await authApi.reauthenticateWithPopup(account,googleProvider);
          assertCurrent(uid);
          await account.getIdToken(true);
          assertCurrent(uid);
          // A grant is account-scoped, even if this device never used the pilot.
          // Keep cleanup enabled during rollback until all pilot grants are removed.
          if(window.STEWARD_DRIVE_OAUTH_CLEANUP_ENABLED===true||window.StewardDriveOAuthSession?.mode(localStorage,uid)){
            const transport=window.StewardDriveOAuthTransport;
            if(!transport)throw Error('Drive authorization cleanup is unavailable. Update Steward before removing the account.');
            const t=transport.create({uid,getIdToken:()=>account.getIdToken(),valid:()=>deleting&&user?.uid===uid&&firebaseAuth.currentUser?.uid===uid,enabled:true,storage:sessionStorage});
            frozen=true;initialized=false;clearTimeout(pendingTimer);
            if(unsubscribe){unsubscribe();unsubscribe=null;}
            await t.prepareDelete();assertCurrent(uid);
            window.StewardDriveOAuthSession?.removed(localStorage,sessionStorage,uid);
          }
          frozen=true;initialized=false;clearTimeout(pendingTimer);
          if(unsubscribe){unsubscribe();unsubscribe=null;}
          const existing=await getDocFromServer(marker);
          assertCurrent(uid);
          if(!existing.exists()){
            if(cap.data()?.feedbackRulesVersion===1){
              // Fence new reports before the first withdrawal query.
              const fence=storeApi.doc(firestore,'stewardFeedbackClosures',uid);
              await runTransaction(firestore,async tx=>{
                assertCurrent(uid);const snap=await tx.get(fence);
                if(!snap.exists())tx.set(fence,{closedAt:serverTimestamp(),complete:false});
              });
              assertCurrent(uid);await withdrawAllFeedback(uid);assertCurrent(uid);
              await runTransaction(firestore,async tx=>{
                assertCurrent(uid);const snap=await tx.get(fence);
                if(!snap.exists())throw Error('Feedback closure not confirmed.');
                if(snap.data()?.complete!==true)tx.update(fence,{complete:true});
              });
              assertCurrent(uid);
            }
            const batch=storeApi.writeBatch(firestore);
            batch.set(marker,{deletedAt:serverTimestamp()});
            batch.delete(ref);
            if(cap.data()?.privateExtrasRulesVersion===1){batch.delete(storeApi.doc(firestore,'users',uid,'private','listening'));batch.delete(storeApi.doc(firestore,'users',uid,'coordination','narration'));}
            await batch.commit();
          }
          committed=true;assertCurrent(uid);
          try{await window.StewardSavedAudio?.purgeOwner(uid);}catch{bridge.notice('Cloud deletion succeeded, but local saved audio cleanup needs retry. Delete saved audio on this device.');}
          assertCurrent(uid);
          deletedAccount=true;pending=false;vaultKey=null;clearGenerated();
          await forgetDevice(uid);assertCurrent(uid);
          try{localStorage.removeItem(pendingKey(uid));localStorage.removeItem(revisionKey(uid));}catch{}
          window.StewardPrivacy?.markDeleted?.();
          status("Cloud plan deleted","Finish removing the Steward sign-in in Privacy & data.","Sync paused");
          await authApi.deleteUser(account);
          // Never clear a newly signed-in, different account's data.
          if(!firebaseAuth.currentUser||firebaseAuth.currentUser.uid===uid){
            window.StewardStudyRhythm?.forget?.(uid);
            if(bridge.resetLocal()===true&&bridge.changeStoredOwner(uid,null)){
              try{localStorage.removeItem("steward.privacy.reporting.v1");}catch{}
              bridge.notice("Steward account and synced plan removed. Clear site data for local-only files.");
            }else blockAccount("Cloud account removed, but local plan or ownership cleanup was not verified. Reopen Steward and review local storage.");
          }
          return "deleted";
        }catch(e){
          if(user?.uid===uid){
            if(!frozen){
              status("Deletion cancelled or unavailable","No deletion was attempted. Your plan remains available.",pending?"Not synced":"Cloud synced");
              return "cancelled";
            }
            if(!committed){
              try{const check=await getDocFromServer(marker);committed=check.exists();}catch{}
            }
            if(committed){
              deletedAccount=true;initialized=false;pending=false;vaultKey=null;clearGenerated();
              await forgetDevice(uid);
              if(user?.uid!==uid)return "plan-deleted";
              try{localStorage.removeItem(pendingKey(uid));}catch{}
              window.StewardPrivacy?.markDeleted?.();
              status("Cloud plan deleted","Account sign-in removal is incomplete. Retry in Privacy & data.","Sync paused");
              return "plan-deleted";
            }
            // A failed or ambiguous operation must not resume writes automatically.
            initialized=false;clearTimeout(pendingTimer);
            if(unsubscribe){unsubscribe();unsubscribe=null;}
            status("Deletion not confirmed","The plan or Drive deletion safeguard may be incomplete. Reopen Steward online and retry account removal. Feedback may already be closed or withdrawn.","Sync paused");
          }
          return "unconfirmed";
        }finally{
          deleting=false;
          if(!frozen&&user?.uid===uid&&initialized&&pending&&!deletedAccount){clearTimeout(pendingTimer);pendingTimer=setTimeout(flush,150);}
        }
      }
      const feedbackRef=(uid,day)=>storeApi.doc(firestore,'stewardFeedback',uid+'-'+String(day));
      const withdrawnFeedback={happened:'',expected:'',suggestion:'',aiConsent:false,status:'withdrawn'};
      function feedbackRow(d){const v=d.data();return {ref:d.id,day:v.day,release:v.release,feature:v.feature,kind:v.kind,impact:v.impact,rating:v.rating,device:v.device,happened:v.happened,expected:v.expected,suggestion:v.suggestion,aiConsent:v.aiConsent,status:v.status};}
      async function feedbackOwn(uid){
        assertCurrent(uid);
        const q=storeApi.query(storeApi.collection(firestore,'stewardFeedback'),storeApi.where('uid','==',uid),storeApi.limit(100));
        const snap=await storeApi.getDocsFromServer(q);assertCurrent(uid);return snap.docs;
      }
      async function withdrawAllFeedback(uid){
        assertCurrent(uid);
        let after=null;
        for(let page=0;page<20;page++){
          const parts=[storeApi.where('uid','==',uid),storeApi.orderBy(storeApi.documentId()),storeApi.limit(100)];
          if(after)parts.push(storeApi.startAfter(after));
          const q=storeApi.query(storeApi.collection(firestore,'stewardFeedback'),...parts),snap=await storeApi.getDocsFromServer(q);
          assertCurrent(uid);const batch=storeApi.writeBatch(firestore),rows=snap.docs.filter(d=>d.data().status!=='withdrawn');
          for(const d of rows)batch.update(d.ref,withdrawnFeedback);
          if(rows.length)await batch.commit();assertCurrent(uid);
          if(snap.size<100)return;after=snap.docs.at(-1);
        }
        throw Error('Feedback withdrawal needs administrator assistance.');
      }
      function privacyConnection(uid){
        return {
          uid,
          async loadConfig(){assertCurrent(uid);const snap=await getDocFromServer(opsRef);return snap.exists()?snap.data():null;},
          async isDeleted(){assertCurrent(uid);return (await getDocFromServer(deletedRef(uid))).exists();},
          async isAdmin(){assertCurrent(uid);const snap=await getDocFromServer(adminRef(uid));return snap.exists()&&snap.data()?.enabled===true;},
          async send(day,release,metric){
            assertCurrent(uid);
            if(deleting||deletedAccount||!["first_open","return_open","setup_ready","sync_failure","sync_conflict","feedback_navigation","feedback_technical","feedback_other"].includes(metric))throw Error("Reporting unavailable.");
            // Only a fixed counter, UTC day and release number enter the aggregate document.
            await storeApi.setDoc(storeApi.doc(firestore,"stewardMetrics",String(day)+"-"+String(release)),{day,release,[metric]:storeApi.increment(1)},{merge:true});
          },
          async loadTotals(fromDay){
            assertCurrent(uid);
            const q=storeApi.query(storeApi.collection(firestore,"stewardMetrics"),storeApi.where("day",">=",fromDay),storeApi.orderBy("day","desc"),storeApi.limit(200));
            const snap=await storeApi.getDocsFromServer(q);assertCurrent(uid);
            return snap.docs.map(d=>d.data());
          },
          async sendDetailed(row){
            assertCurrent(uid);if(deleting||deletedAccount)throw Error('Feedback unavailable.');
            const day=Math.floor(Date.now()/86400000);
            await storeApi.setDoc(feedbackRef(uid,day),{...row,uid,day,status:'new',createdAt:serverTimestamp()});
            assertCurrent(uid);return {day};
          },
          async loadOwnDetailed(){return (await feedbackOwn(uid)).map(feedbackRow).sort((a,b)=>b.day-a.day);},
          async withdrawDetailed(day){assertCurrent(uid);await storeApi.updateDoc(feedbackRef(uid,day),withdrawnFeedback);assertCurrent(uid);},
          async loadDetailedAdmin(){
            assertCurrent(uid);const a=await getDocFromServer(adminRef(uid));assertCurrent(uid);if(a.data()?.enabled!==true)throw Error('Admin permission required.');
            const q=storeApi.query(storeApi.collection(firestore,'stewardFeedback'),storeApi.orderBy('createdAt','desc'),storeApi.limit(100));
            const snap=await storeApi.getDocsFromServer(q);assertCurrent(uid);return snap.docs.map(feedbackRow);
          },
          async setDetailedStatus(ref,status){
            assertCurrent(uid);if(typeof ref!=='string'||!ref||ref.includes('/')||!['new','reviewed','planned','resolved','dismissed'].includes(status))throw Error('Invalid feedback status.');
            await storeApi.updateDoc(storeApi.doc(firestore,'stewardFeedback',ref),{status});assertCurrent(uid);
          },
          async syncListeningBookmarks(){
            assertCurrent(uid);const key=vaultKey,serial=authSerial,api=window.StewardReaderAudio;
            const valid=()=>current(uid,serial)&&firebaseAuth.currentUser?.uid===uid&&vaultMode==='unlocked'&&vaultKey===key&&!deleting&&!deletedAccount;
            if(!key||!valid()||!api?.bookmarkSnapshot)throw Error('Unlock encrypted private sync first.');
            const ref=storeApi.doc(firestore,'users',uid,'private','listening'),purpose=uid+':listening-bookmarks';
            const local=api.bookmarkSnapshot();
            const merged=await runTransaction(firestore,async tx=>{
              if(!valid())throw Error('Account or private sync changed.');
              const snap=await tx.get(ref),remote=snap.exists()?await vault.open(key,purpose,snap.data()):{version:1,places:{}};
              const places=api.mergeBookmarkSnapshots(local,remote.places);
              const sealed=await vault.seal(key,purpose,'r-'+crypto.randomUUID(),{version:1,places});
              if(!valid())throw Error('Account or private sync changed.');
              tx.set(ref,{...sealed,updatedAt:serverTimestamp()});return places;
            });
            if(!valid())throw Error('Account or private sync changed.');api.applyBookmarks(merged);return Object.keys(merged).length;
          },
          async acquirePreparationLease(){
            assertCurrent(uid);const key=vaultKey,serial=authSerial,drive=window.StewardDriveArchive;
            const live=()=>current(uid,serial)&&firebaseAuth.currentUser?.uid===uid&&key&&vaultKey===key&&vaultMode==='unlocked'&&!deleting&&!deletedAccount&&drive?.status().connected&&drive?.status().auto&&drive?.status().receive;
            if(!live())throw Error('Shared preparation needs unlocked private sync, Drive backup and receiving.');
            const ref=storeApi.doc(firestore,'users',uid,'coordination','narration'),holder=crypto.randomUUID();let closed=false,deadline=0,busy=false,timer;
            const valid=()=>!closed&&live()&&performance.now()<deadline;
            const attempt=performance.now();
            const acquired=await runTransaction(firestore,async tx=>{
              if(!live())throw Error('Account changed.');
              const snap=await tx.get(ref),row=snap.data();
              if(row&&row.updatedAt?.toMillis()+125000>Date.now())return false;
              tx.set(ref,{holder,updatedAt:serverTimestamp()});return true;
            });
            if(!acquired)return null;
            deadline=attempt+90000;
            const renew=async()=>{
              if(busy||closed)return;if(!valid()){closed=true;clearInterval(timer);return;}busy=true;
              const attempt=performance.now();
              try{await runTransaction(firestore,async tx=>{const snap=await tx.get(ref);if(!valid()||snap.data()?.holder!==holder)throw Error('Lease changed.');tx.update(ref,{updatedAt:serverTimestamp()});});if(live()&&!closed)deadline=attempt+90000;else throw Error('Account changed.');}
              catch{closed=true;clearInterval(timer);}finally{busy=false;}
            };
            timer=setInterval(()=>void renew(),30000);
            return {valid,async release(confirmed=false){closed=true;clearInterval(timer);if(!confirmed||!live())return;try{await runTransaction(firestore,async tx=>{const snap=await tx.get(ref);if(live()&&snap.data()?.holder===holder)tx.delete(ref);});}catch{/* bounded lease expires */}}};
          },
          deleteAccount:()=>deleteOwnAccount(uid)
        };
      }
      authApi.onAuthStateChanged(firebaseAuth, async(nextUser) => {
        setSignInBusy(false);
        window.StewardPairing?.disconnect?.();
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        initialized = false;
        const previousUid=user?.uid;
        let priorOwner=previousUid;try{priorOwner=priorOwner||localStorage.getItem(OWNER_KEY);}catch{}
        // Stop stale audio on startup, but preserve the user's device-local
        // title preference for the same account. Sign-out/switch hides it.
        window.StewardReaderAudio?.reset?.({forget:true,hideMediaTitles:!nextUser||!!priorOwner&&priorOwner!==nextUser.uid});
        window.StewardLocalReader?.close?.({discard:true});
        authSerial++;uploading=false;deferredSnapshot=false;clearRetry(true);listenerFailed=false;
        vaultKey=null;vaultMode="checking";vaultCap=false;vaultBusy=false;restartVault=null;clearGenerated();
        vaultRemembered=false;vaultRememberWarning="";autoKeyAttempted=false;regularSelected=false;configKnown=false;inviteDismissedMode="";
        if(previousUid&&previousUid!==nextUser?.uid)void forgetDevice(previousUid);
        if($("vault-key"))$("vault-key").value="";
        // Do not publish the new account identity to private readers until
        // the previous plan has been safely separated.
        let owner=null;
        try {
          owner=localStorage.getItem(OWNER_KEY);
          if(nextUser&&owner&&owner!==nextUser.uid){
            if(localStorage.getItem(pendingKey(owner))==="1"||bridge.hasUnsavedPlan?.())throw Error("Previous plan has unsaved or unsynced changes.");
            if(bridge.resetLocal()!==true)throw Error("Previous plan removal could not be verified.");
          }
          if(nextUser&&!bridge.changeStoredOwner(owner,nextUser.uid))throw Error("Account ownership could not be verified. Reopen Steward before continuing.");
        }catch(e){
          user=nextUser;
          blockAccount(e.message||"Local account ownership could not be verified.");return;
        }
        if(accountBlocked&&!nextUser)return;
        accountBlocked=false;if(accountDialog?.open)accountDialog.close();
        user = nextUser;
        window.__stewardNarrationOwner=nextUser?.uid||null;
        if(window.dispatchEvent)window.dispatchEvent(new Event('steward:narration-owner'));
        pending = false;baseRevision=null;deletedAccount=false;showConflict(null);
        clearTimeout(pendingTimer);
        if (!nextUser) {
          clearDriveTabSession();
          if(!previousUid){try{const cachedOwner=localStorage.getItem(OWNER_KEY);if(cachedOwner)void forgetDevice(cachedOwner);}catch{}}
          void window.StewardPrivacy?.connect?.(null);
          showButtons(false);
          status('Sign in to sync', 'Use the same Google account on your phone, computer, and tablet.', 'Local only');
          return;
        }

        if(owner&&owner!==nextUser.uid)void forgetDevice(owner);
        let guestBackupNeeded=!owner;
        showButtons(true);
        status('Loading your plan', 'Checking for your saved cloud plan…', 'Connecting');
        firestoreDoc = storeApi.doc(firestore, 'users', nextUser.uid, 'private', 'steward');
        try{
          pending=Boolean(localStorage.getItem(pendingKey(nextUser.uid))==="1"&&owner===nextUser.uid);
          baseRevision=owner===nextUser.uid?localStorage.getItem(revisionKey(nextUser.uid)):null;
        }catch{pending=false;baseRevision=null;}
        const session=authSerial;
        void window.StewardPrivacy?.connect?.(privacyConnection(nextUser.uid));
        const capPromise=loadVaultConfig().then(enabled=>{if(current(nextUser.uid,session)){vaultCap=enabled;configKnown=true;renderVault();}}).catch(()=>{});
        // Older rules deny this new marker path; preserve normal sync until activation.
        if(navigator.onLine){
          try{
            const marker=await getDocFromServer(deletedRef(nextUser.uid));
            if(user?.uid!==nextUser.uid)return;
            if(marker.exists()){
              deletedAccount=true;pending=false;initialized=false;
              void forgetDevice(nextUser.uid);
              window.StewardPrivacy?.markDeleted?.();
              status("Cloud plan deleted","This account cannot recreate its deleted plan. Finish account removal in Privacy & data.","Sync paused");
              return;
            }
          }catch{}
          if(user?.uid!==nextUser.uid)return;
        }
        window.StewardPairing?.connect?.({
          uid:nextUser.uid,scope:deviceScope(nextUser.uid),db:firestore,api:storeApi,
          isUnlocked:()=>current(nextUser.uid,session)&&vaultMode==="unlocked"&&!pending&&!conflict&&!uploading&&!deleting&&!deletedAccount,
          async verifySecret(secret){
            if(!current(nextUser.uid,session))return false;
            try{
              const key=await vault.importKey(secret),snap=await getDocFromServer(firestoreDoc);
              if(!current(nextUser.uid,session)||!encryptedDoc(snap))return false;
              await readRemote(snap,key,nextUser.uid);
              return current(nextUser.uid,session);
            }catch{return false;}
          },
          async receiveSecret(secret,remember){
            if(!current(nextUser.uid,session)||pending||conflict)return false;
            // The initial authenticated Firestore snapshot may be in flight.
            for(let n=0;n<40&&vaultMode==="checking"&&current(nextUser.uid,session);n++)
              await new Promise(resolve=>setTimeout(resolve,100));
            if(!current(nextUser.uid,session)||vaultMode!=="locked")return false;
            if($("vault-unlock-remember"))$("vault-unlock-remember").checked=Boolean(remember);
            if($("vault-unlock-pair-consent"))$("vault-unlock-pair-consent").checked=Boolean(remember&&$("pair-join-share")?.checked);
            await unlockSecret(secret);
            return current(nextUser.uid,session)&&vaultMode==="unlocked";
          }
        });
        let listenerGeneration=0;
        function subscribe(){
          if(unsubscribe)unsubscribe();
          const generation=++listenerGeneration;
          let firstSnapshot=true,queue=Promise.resolve();
          const active=()=>current(nextUser.uid,session)&&generation===listenerGeneration;
          async function consume(snap){
            if(!active())return;
            if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){
              if(firstSnapshot&&!conflict&&vaultMode!=="locked")status(navigator.onLine?"Connecting to the cloud":"Offline","Waiting for the server; your local records stay available.",navigator.onLine?"Connecting":"Saved offline");
              return;
            }
            listenerFailed=false;
            if(uploading){deferredSnapshot=true;return;}
            const encrypted=encryptedDoc(snap);
            if(encrypted&&!vaultKey){
              rememberEncrypted(nextUser.uid);
              if(!autoKeyAttempted&&!vaultBusy&&vault?.recallDeviceKey){
                autoKeyAttempted=true;
                try{
                  const candidate=await vault.recallDeviceKey(deviceScope(nextUser.uid));
                  if(candidate&&active()&&!vaultBusy){
                    await vault.open(candidate,nextUser.uid,snap.data());
                    if(!active()||vaultBusy)return;
                    vaultKey=candidate;vaultRemembered=true;
                  }
                }catch{}
                if(!active())return;
              }
              if(!vaultKey){firstSnapshot=true;if(!vaultBusy)pauseVault();return;}
            }
            if(!encrypted&&(vaultKey||wasEncrypted(nextUser.uid))){
              firstSnapshot=true;pauseVault("Encrypted cloud format changed unexpectedly. Your local data is untouched.");return;
            }
            if(!firstSnapshot&&(pending||conflict))return;
            const key=vaultKey,serial=changeSerial,priorRevision=baseRevision;
            let remote;
            try{remote=await readRemote(snap,key,nextUser.uid);}
            catch{if(active()){firstSnapshot=true;pauseVault("Could not unlock the encrypted cloud plan. Check your recovery key; local data is unchanged.");}return;}
            if(!active()||key!==vaultKey)return;
            if(uploading){deferredSnapshot=true;return;}
            if(!firstSnapshot&&(pending||conflict||serial!==changeSerial||priorRevision!==baseRevision))return;
            if(firstSnapshot&&!snap.exists()&&!regularSelected&&(baseRevision===null||baseRevision==="missing")){
              await capPromise;
              if(!active())return;
              if(vaultCap||!configKnown){
                rememberRevision("missing");initialized=false;vaultMode="choice";recordPending();return;
              }
            }
            vaultMode=encrypted?"unlocked":"plain";
            if(firstSnapshot){
              firstSnapshot=false;initialized=true;
              const local=bridge.snapshot();
              if(!snap.exists()){
                if(baseRevision===null)rememberRevision("missing");
                recordPending();flush();
              }else if(!remote||remote.version!==1){
                initialized=false;status("Cloud format problem","The saved data could not be loaded. Your local data is untouched.","Sync paused");
              }else if(pending){
                status("Checking offline changes","Comparing this device with the current cloud copy…","Syncing…");flush();
              }else{
                if(guestBackupNeeded&&hasUsefulLocalContent(local)&&canonical(local)!==canonical(remote)){
                  try{localStorage.setItem("steward.precloud."+Date.now(),JSON.stringify(local));}
                  catch{initialized=false;status("Sync paused","Could not save an earlier local backup. Export it before continuing.","Sync paused");return;}
                  bridge.notice("Your earlier local plan was saved as a readable browser backup.");
                }
                guestBackupNeeded=false;
                if(!bridge.applyRemote(remote)){initialized=false;status("Cloud restore paused","The current device plan was not safely replaced. Export a backup or reopen Steward before retrying.","Sync paused");return;}
                rememberRevision(cloudRevision(snap));
                status("Up to date",encrypted?"Encrypted cloud plan unlocked on this device.":"Your plan is available across your signed-in devices.","Cloud synced");
              }
              return;
            }
            if(remote?.version===1){
              if(canonical(remote)!==canonical(bridge.snapshot())&&!bridge.applyRemote(remote)){initialized=false;status("Cloud restore paused","The current device plan was not safely replaced. Export a backup or reopen Steward before retrying.","Sync paused");return;}
              rememberRevision(cloudRevision(snap));
              status("Up to date",encrypted?"Encrypted cloud plan is up to date.":"Your latest plan is here.","Cloud synced");
            }else{initialized=false;status("Cloud format problem","Your local records are unchanged.","Sync paused");}
          }
          unsubscribe=storeApi.onSnapshot(firestoreDoc,{includeMetadataChanges:true},snap=>{
            if(!active())return;
            if(uploading&&!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites){deferredSnapshot=true;return;}
            queue=queue.then(()=>consume(snap)).catch(()=>{if(active()){initialized=false;status("Cloud sync paused","Could not safely load the cloud plan. Local records are unchanged.","Sync paused");}});
          },error=>{
            if(active()){
              initialized=false;listenerFailed=true;
              const scheduled=scheduleRetry(error,session,subscribe);
              status("Cloud connection not verified",describeError(error)+(scheduled?" Steward will retry while open.":" Use Retry sync when ready."),navigator.onLine?"Not synced":"Saved offline");
            }
          });
        }
        restartVault=subscribe;
        subscribe();
      }, (error) => {
        console.warn('Steward authentication:', error);
        status('Sign-in unavailable', describeError(error), 'Local only');
      });
    } catch (e) {
      console.warn('Steward Firebase loading:', e);
      status('Cloud is not available', 'Could not load Firebase. Steward continues working locally.', 'Local only');
      showButtons(false);
      setSignInBusy(true);
    }
  }

  $("vault-invite-dismiss")?.addEventListener("click",()=>{
    if(!user)return;
    const mode=vaultMode==="choice"?"choice":vaultMode==="locked"?"locked":"plain";
    inviteDismissedMode=mode;try{localStorage.setItem(inviteKey(user.uid,mode),"1");}catch{}
    renderVaultInvite();
  });
  $("vault-start")?.addEventListener("click",()=>{
    if(!vaultEligible())return;
    generated=vault.generate();$("vault-generated").value=generated;$("vault-saved").checked=false;$("vault-remember").checked=true;$("vault-setup").hidden=false;
    renderVault("Save your recovery key, then enable private sync.");
  });
  $("vault-saved")?.addEventListener("change",()=>renderVault());
  $("vault-download")?.addEventListener("click",()=>{
    if(!generated)return;
    const url=URL.createObjectURL(new Blob([generated+"\n"],{type:"text/plain"})),link=document.createElement("a");
    link.href=url;link.download="steward-private-recovery-key.txt";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    renderVault("Recovery key file offered for download. Make sure you have saved it somewhere safe before enabling.");
  });
  $("vault-copy")?.addEventListener("click",async()=>{
    if(!generated)return;
    const secret=generated;
    try{await navigator.clipboard.writeText(secret);if(generated===secret)renderVault("Key copied. Save it securely and clear your clipboard afterward.");}
    catch{renderVault("Copy unavailable. Save the key file or use the manual recovery key.");}
  });
  $("vault-cancel")?.addEventListener("click",()=>{if(vaultBusy)return;clearGenerated();renderVault();});
  $("vault-regular")?.addEventListener("click",()=>{
    if(!user||vaultMode!=="choice"||vaultBusy||uploading||deleting||deletedAccount||!navigator.onLine)return;
    if(!window.confirm("Use regular cloud sync? Authorized Firebase project administrators may technically read the cloud plan. You can turn on private sync later."))return;
    regularSelected=true;initialized=false;clearGenerated();restartVault?.();
  });
  $("vault-enable")?.addEventListener("click",async()=>{
    if(!vaultEligible()||!generated||$("vault-saved").checked!==true)return;
    const uid=user.uid,session=authSerial,expected=baseRevision,ref=firestoreDoc,serial=changeSerial,secret=generated,first=vaultMode==="choice",remember=$("vault-remember").checked;
    const revision="r-"+globalThis.crypto.randomUUID(),payload=bridge.snapshot();
    vaultBusy=true;uploading=true;renderVault("Protecting your cloud plan…");
    try{
      if(!await loadVaultConfig()||!current(uid,session))throw Error("Encryption unavailable.");
      const key=await vault.importKey(secret),envelope=await vault.seal(key,uid,revision,payload);
      const result=await runTransaction(firestore,async tx=>{
        if(!current(uid,session))throw Error("Account changed.");
        const snap=await tx.get(ref);
        if(!current(uid,session)||encryptedDoc(snap)||cloudRevision(snap)!==expected)return false;
        if(first?snap.exists():!snap.exists()||canonical(snap.data()?.state)!==canonical(payload))return false;
        tx.set(ref,{...envelope,updatedAt:serverTimestamp()});return true;
      });
      if(!current(uid,session))return;
      if(!result){initialized=false;clearGenerated();status("Sync paused","Cloud plan changed before encryption. Reopen Steward online and review your copies. No migration was committed by this attempt.","Sync paused");return;}
      rememberEncrypted(uid);vaultKey=key;vaultMode="unlocked";autoKeyAttempted=true;rememberRevision("rev:"+revision);
      if(serial===changeSerial){pending=false;try{localStorage.removeItem(pendingKey(uid));}catch{}}
      await rememberDevice(uid,session,key,remember,secret,$("vault-pair-consent")?.checked===true);
      if(!current(uid,session))return;
      initialized=false;clearGenerated();status("Private sync enabled","Confirming your encrypted cloud plan. Keep your recovery key safe.","Syncing…");
      deferredSnapshot=true;
    }catch{
      if(current(uid,session)){initialized=false;vaultMode="checking";clearGenerated();status("Encryption not confirmed","Keep your saved recovery key. Reopen Steward online to check whether encryption completed before changing sync settings.","Sync paused");}
    }finally{
      if(authSerial===session){
        uploading=false;
        if(current(uid,session)){
          vaultBusy=false;renderVault();
          if(deferredSnapshot&&vaultMode==="unlocked"){deferredSnapshot=false;restartVault?.();}
          else{deferredSnapshot=false;if(initialized&&pending)flush();}
        }
      }
    }
  });
  async function unlockSecret(secret){
    if(!user||vaultMode!=="locked"||vaultBusy||deleting||deletedAccount||!navigator.onLine||!vault?.available?.())return;
    const uid=user.uid,session=authSerial,ref=firestoreDoc,remember=$("vault-unlock-remember")?.checked===true;
    vaultBusy=true;autoKeyAttempted=true;vaultRememberWarning="";renderVault("Checking your recovery key…");
    try{
      const key=await vault.importKey(secret),snap=await getDocFromServer(ref);
      if(!current(uid,session))return;
      if(!encryptedDoc(snap))throw Error("Encrypted plan unavailable.");
      await readRemote(snap,key,uid);
      if(!current(uid,session))return;
      await rememberDevice(uid,session,key,remember,secret,$("vault-unlock-pair-consent")?.checked===true);
      if(!current(uid,session))return;
      vaultKey=key;initialized=false;vaultMode="unlocked";restartVault?.();
    }catch{if(current(uid,session))pauseVault("Could not unlock. Check your recovery key and connection. No cloud data was changed.");}
    finally{if(current(uid,session)){vaultBusy=false;renderVault(vaultMode==="locked"?"Could not unlock. Check your recovery key and connection. No cloud data was changed.":undefined);}}
  }
  $("vault-open")?.addEventListener("click",async()=>{const input=$("vault-key"),secret=input.value;input.value="";await unlockSecret(secret);});
  $("vault-recovery-file")?.addEventListener("change",async()=>{
    const input=$("vault-recovery-file"),file=input.files?.[0],uid=user?.uid,session=authSerial;input.value="";
    if(!file||!uid)return;
    if(file.size>512){renderVault("Choose the small Steward recovery key file, not a plan backup.");return;}
    try{const secret=await file.text();if(current(uid,session))await unlockSecret(secret);}
    catch{if(current(uid,session))renderVault("Could not read that recovery key file.");}
  });
  $("vault-forget")?.addEventListener("click",async()=>{
    if(!user||vaultMode!=="unlocked"||uploading||vaultBusy||deleting||deletedAccount)return;
    const uid=user.uid,session=authSerial;vaultBusy=true;renderVault();
    initialized=false;autoKeyAttempted=true;clearTimeout(pendingTimer);
    const removed=await forgetDevice(uid);
    if(!current(uid,session))return;
    vaultBusy=false;vaultRememberWarning=removed?"":"Could not verify removal of the remembered key. Export wanted records and clear site data before sharing this device.";
    pauseVault("Private sync locked. Enter your recovery key to resume.");restartVault?.();
  });

  start();
})();
