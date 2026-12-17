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
  let pendingTimer = null;
  let baseRevision=null,conflict=null;
  let deleting=false,deletedAccount=false;
  const vault=window.StewardVault;
  let vaultKey=null,vaultMode="checking",vaultCap=false,vaultBusy=false,generated="",restartVault=null,loadVaultConfig=null,authSerial=0,deferredSnapshot=false;
  const vaultMarker=uid=>"steward.cloud.encrypted."+uid;
  const wasEncrypted=uid=>{try{return localStorage.getItem(vaultMarker(uid))==="1";}catch{return false;}};
  function rememberEncrypted(uid){try{localStorage.setItem(vaultMarker(uid),"1");}catch{}}
  function clearGenerated(){generated="";if($("vault-generated"))$("vault-generated").value="";if($("vault-confirm"))$("vault-confirm").value="";if($("vault-setup"))$("vault-setup").hidden=true;}
  function renderVault(message){
    const el=$("vault-status");if(!el)return;
    el.textContent=message||(deletedAccount?"Cloud plan deleted.":!user?"Sign in to check encrypted sync availability.":vaultMode==="locked"?"Encrypted cloud plan locked. Enter your saved recovery key to resume sync.":vaultMode==="unlocked"?"Encrypted cloud sync is unlocked for this session. Your recovery key is not saved by Steward.":vaultMode==="checking"?"Checking your cloud plan…":vaultCap?"Ordinary cloud sync. You can encrypt your synced plan once all changes are saved.":"Ordinary cloud sync. Encryption setup is not activated yet.");
    if($("vault-start")){$("vault-start").hidden=!user||vaultMode!=="plain"||!vaultCap||!vault?.available?.()||Boolean(generated);$("vault-start").disabled=vaultBusy||uploading||pending||!initialized||Boolean(conflict)||deleting||deletedAccount;}
    if($("vault-unlock"))$("vault-unlock").hidden=!user||vaultMode!=="locked"||deletedAccount;
    if($("vault-enable"))$("vault-enable").disabled=vaultBusy||uploading||pending||!initialized||Boolean(conflict)||deleting||deletedAccount;
    if($("vault-open"))$("vault-open").disabled=vaultBusy||!navigator.onLine;
  }
  function vaultError(code){const e=Error("Encrypted sync needs attention.");e.code=code;return e;}
  function encryptedDoc(snap){return snap.exists()&&Boolean(vault?.isEncrypted?.(snap.data())||Object.prototype.hasOwnProperty.call(snap.data()||{},"cipherVersion"));}
  function pauseVault(message){
    initialized=false;vaultKey=null;vaultMode="locked";clearGenerated();showConflict(null);clearTimeout(pendingTimer);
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
  const current=(uid,serial)=>user?.uid===uid&&authSerial===serial&&!deleting&&!deletedAccount;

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
    if(retryButton){retryButton.hidden=!user||!pending||Boolean(conflict);retryButton.disabled=!navigator.onLine||uploading;}
    renderVault();
    if (user) {
      headerAccountLabel.textContent = badge === 'Cloud synced' ? 'Synced'
        : badge === 'Syncing…' || badge === 'Connecting' ? 'Syncing…'
        : badge === 'Saved offline' || badge === 'Not synced' ? 'Offline'
        : badge === 'Sync paused' ? 'Review sync' : 'My account';
      headerAccountButton.dataset.sync = badge === 'Cloud synced' ? 'synced'
        : badge === 'Saved offline' || badge === 'Not synced' ? 'offline' : 'pending';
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
    if(deletedAccount)return;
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
    if(vaultMode==="locked"){status("Encrypted sync locked","Your edits are saved on this device. Enter your recovery key in Privacy & data to sync.","Sync paused");return;}
    if(conflict){showConflict(conflict);return;}
    status('Saved on this device', navigator.onLine ? 'Sending your changes to the cloud…' : 'Offline. Your plan will sync when you reconnect.', navigator.onLine ? 'Syncing…' : 'Saved offline');
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flush, 500);
  }

  async function flush() {
    if (!user || !initialized || uploading || !pending || !navigator.onLine || conflict || deleting || deletedAccount) return;
    const currentUserId=user.uid,version=changeSerial,payload=bridge.snapshot(),ref=firestoreDoc;
    const expected=baseRevision,session=authSerial,key=vaultKey,mode=vaultMode;
    const nextRevision="r-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
    uploading=true;
    status("Sending changes","Checking the current cloud copy before saving.","Syncing…");
    try {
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
      rememberRevision(result.revision);
      if(version===changeSerial){
        pending=false;
        try{localStorage.removeItem(pendingKey(currentUserId));}catch{}
        status("Up to date","Your changes have reached the cloud.","Cloud synced");
      }
    }catch(e){
      if(current(currentUserId,session)){
        if(String(e?.code||"").startsWith("vault-"))pauseVault(e.code==="vault-downgrade"?"Encrypted cloud format changed unexpectedly. Your local data is untouched.":"Encrypted cloud plan needs your recovery key. Local edits are preserved.");
        else{status("Saved on this device",mode==="unlocked"?"Encrypted sync could not finish. Your local plan is unchanged; reconnect or export a backup.":describeError(e),"Not synced");window.StewardPrivacy?.technical?.("failure");}
      }
      if(!String(e?.code||"").startsWith("vault-"))console.warn("Steward sync failed.");
    }finally{
      if(authSerial===session){
        uploading=false;
        if(retryButton)retryButton.disabled=!navigator.onLine;
        renderVault();
        const recheck=deferredSnapshot;deferredSnapshot=false;
        if(current(currentUserId,session)&&initialized&&!conflict&&recheck&&restartVault){
          initialized=false;restartVault();
        }else if(current(currentUserId,session)&&initialized&&pending&&navigator.onLine&&!conflict&&version!==changeSerial){
          clearTimeout(pendingTimer);pendingTimer=setTimeout(flush,150);
        }
      }
    }
  }

  retryButton?.addEventListener("click",flush);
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
      if(conflict)showConflict(conflict);else if(pending)flush();
    }
  });
  window.addEventListener('offline', () => {
    if(user&&conflict)showConflict(conflict);else if(user)status('Offline', 'Changes continue saving on this device and will sync after reconnecting.', 'Saved offline');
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
    if (!firebaseAuth || !firebaseSignOut || !user || deleting || uploading || vaultBusy) return;
    if (pending) {
      window.alert('Some changes have not reached the cloud. Reconnect and wait for “Cloud synced” before signing out.');
      return;
    }
    if (!window.confirm('Sign out of Steward on this browser? Your cloud plan will remain available after signing back in. Locally cached plans will be cleared for privacy.')) return;
    signOutButton.disabled = true;
    try {
      if (unsubscribe) { unsubscribe(); unsubscribe = null; }
      await firebaseSignOut(firebaseAuth);
      try { localStorage.removeItem(OWNER_KEY); if(user?.uid)localStorage.removeItem(revisionKey(user.uid)); } catch {}
      bridge.resetLocal();
      status('Signed out', 'Your data remains in your Google account and can be loaded again.', 'Local only');
      showButtons(false);
    } catch (e) {
      status('Could not sign out', describeError(e), 'Cloud connection');
    } finally {
      signOutButton.disabled = false;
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
          frozen=true;initialized=false;clearTimeout(pendingTimer);
          if(unsubscribe){unsubscribe();unsubscribe=null;}
          const existing=await getDocFromServer(marker);
          assertCurrent(uid);
          if(!existing.exists()){
            const batch=storeApi.writeBatch(firestore);
            batch.set(marker,{deletedAt:serverTimestamp()});
            batch.delete(ref);
            await batch.commit();
          }
          committed=true;assertCurrent(uid);
          deletedAccount=true;pending=false;vaultKey=null;clearGenerated();
          try{localStorage.removeItem(pendingKey(uid));localStorage.removeItem(revisionKey(uid));}catch{}
          window.StewardPrivacy?.markDeleted?.();
          status("Cloud plan deleted","Finish removing the Steward sign-in in Privacy & data.","Sync paused");
          await authApi.deleteUser(account);
          // Never clear a newly signed-in, different account's data.
          if(!firebaseAuth.currentUser||firebaseAuth.currentUser.uid===uid){
            try{localStorage.removeItem(OWNER_KEY);localStorage.removeItem("steward.privacy.reporting.v1");}catch{}
            bridge.resetLocal();
            bridge.notice("Steward account and synced plan removed. Clear site data for local-only files.");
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
              try{localStorage.removeItem(pendingKey(uid));}catch{}
              window.StewardPrivacy?.markDeleted?.();
              status("Cloud plan deleted","Account sign-in removal is incomplete. Retry in Privacy & data.","Sync paused");
              return "plan-deleted";
            }
            // A failed or ambiguous operation must not resume writes automatically.
            initialized=false;clearTimeout(pendingTimer);
            if(unsubscribe){unsubscribe();unsubscribe=null;}
            status("Deletion not confirmed","Reopen Steward online to check the account state before resuming sync.","Sync paused");
          }
          return "unconfirmed";
        }finally{
          deleting=false;
          if(!frozen&&user?.uid===uid&&initialized&&pending&&!deletedAccount){clearTimeout(pendingTimer);pendingTimer=setTimeout(flush,150);}
        }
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
          deleteAccount:()=>deleteOwnAccount(uid)
        };
      }
      authApi.onAuthStateChanged(firebaseAuth, async(nextUser) => {
        setSignInBusy(false);
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        initialized = false;
        authSerial++;uploading=false;deferredSnapshot=false;
        vaultKey=null;vaultMode="checking";vaultCap=false;vaultBusy=false;restartVault=null;clearGenerated();
        if($("vault-key"))$("vault-key").value="";
        user = nextUser;
        pending = false;baseRevision=null;deletedAccount=false;showConflict(null);
        clearTimeout(pendingTimer);
        if (!nextUser) {
          void window.StewardPrivacy?.connect?.(null);
          showButtons(false);
          status('Sign in to sync', 'Use the same Google account on your phone, computer, and tablet.', 'Local only');
          return;
        }

        // A new account may never inherit another account's cached plan.
        let owner = null;
        try { owner = localStorage.getItem(OWNER_KEY); } catch {}
        if (owner && owner !== nextUser.uid) bridge.resetLocal();
        showButtons(true);
        status('Loading your plan', 'Checking for your saved cloud plan…', 'Connecting');
        firestoreDoc = storeApi.doc(firestore, 'users', nextUser.uid, 'private', 'steward');
        try{
          pending=Boolean(localStorage.getItem(pendingKey(nextUser.uid))==="1"&&owner===nextUser.uid);
          baseRevision=owner===nextUser.uid?localStorage.getItem(revisionKey(nextUser.uid)):null;
        }catch{pending=false;baseRevision=null;}
        try { localStorage.setItem(OWNER_KEY, nextUser.uid); } catch {}

        const session=authSerial;
        void window.StewardPrivacy?.connect?.(privacyConnection(nextUser.uid));
        void loadVaultConfig().then(enabled=>{if(current(nextUser.uid,session)){vaultCap=enabled;renderVault();}}).catch(()=>{});
        // Older rules deny this new marker path; preserve normal sync until activation.
        if(navigator.onLine){
          try{
            const marker=await getDocFromServer(deletedRef(nextUser.uid));
            if(user?.uid!==nextUser.uid)return;
            if(marker.exists()){
              deletedAccount=true;pending=false;initialized=false;
              window.StewardPrivacy?.markDeleted?.();
              status("Cloud plan deleted","This account cannot recreate its deleted plan. Finish account removal in Privacy & data.","Sync paused");
              return;
            }
          }catch{}
          if(user?.uid!==nextUser.uid)return;
        }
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
            if(uploading){deferredSnapshot=true;return;}
            const encrypted=encryptedDoc(snap);
            if(encrypted&&!vaultKey){
              rememberEncrypted(nextUser.uid);firstSnapshot=true;pauseVault();return;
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
                if(!owner&&hasUsefulLocalContent(local)){
                  try{localStorage.setItem("steward.precloud."+Date.now(),JSON.stringify(local));}
                  catch{initialized=false;status("Sync paused","Could not save an earlier local backup. Export it before continuing.","Sync paused");return;}
                  bridge.notice("Your earlier local plan was saved as a readable browser backup.");
                }
                if(!bridge.applyRemote(remote)){initialized=false;return;}
                rememberRevision(cloudRevision(snap));
                status("Up to date",encrypted?"Encrypted cloud plan unlocked on this device.":"Your plan is available across your signed-in devices.","Cloud synced");
              }
              return;
            }
            if(remote?.version===1){
              if(canonical(remote)!==canonical(bridge.snapshot())&&!bridge.applyRemote(remote))return;
              rememberRevision(cloudRevision(snap));
              status("Up to date",encrypted?"Encrypted cloud plan is up to date.":"Your latest plan is here.","Cloud synced");
            }else{initialized=false;status("Cloud format problem","Your local records are unchanged.","Sync paused");}
          }
          unsubscribe=storeApi.onSnapshot(firestoreDoc,{includeMetadataChanges:true},snap=>{
            if(!active())return;
            if(uploading&&!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites){deferredSnapshot=true;return;}
            queue=queue.then(()=>consume(snap)).catch(()=>{if(active()){initialized=false;status("Cloud sync paused","Could not safely load the cloud plan. Local records are unchanged.","Sync paused");}});
          },()=>{
            if(active()){initialized=false;status("Cloud sync paused","Cloud connection could not be verified.","Sync paused");}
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

  $("vault-start")?.addEventListener("click",()=>{
    if(!vaultCap||!vault?.available?.()||vaultMode!=="plain"||!initialized||pending||uploading||conflict||!user||deleting||deletedAccount)return;
    generated=vault.generate();$("vault-generated").value=generated;$("vault-confirm").value="";$("vault-setup").hidden=false;renderVault("Save the generated key before confirming. Nothing has been encrypted yet.");
  });
  $("vault-copy")?.addEventListener("click",async()=>{
    if(!generated)return;
    try{await navigator.clipboard.writeText(generated);renderVault("Recovery key copied. Save it in a password manager and clear your clipboard afterward.");}
    catch{renderVault("Copy unavailable. Select and copy the recovery key manually.");}
  });
  $("vault-cancel")?.addEventListener("click",()=>{if(vaultBusy)return;clearGenerated();renderVault();});
  $("vault-enable")?.addEventListener("click",async()=>{
    if(!user||!generated||vaultMode!=="plain"||!vaultCap||vaultBusy||uploading||!initialized||pending||conflict||deleting||deletedAccount||!navigator.onLine)return;
    if($("vault-confirm").value.trim()!==generated){renderVault("Paste the exact saved recovery key to confirm.");return;}
    if(!window.confirm("Encrypt your current cloud plan? Save your key and a secure backup first. Older versions cannot sync afterward. Steward cannot reset your recovery key."))return;
    const uid=user.uid,session=authSerial,expected=baseRevision,ref=firestoreDoc,serial=changeSerial,secret=generated;
    const revision="r-"+globalThis.crypto.randomUUID(),payload=bridge.snapshot();
    vaultBusy=true;uploading=true;renderVault("Checking and encrypting your confirmed cloud copy…");
    try{
      if(!await loadVaultConfig()||!current(uid,session))throw Error("Encryption unavailable.");
      const key=await vault.importKey(secret);
      const envelope=await vault.seal(key,uid,revision,payload);
      const result=await runTransaction(firestore,async tx=>{
        if(!current(uid,session))throw Error("Account changed.");
        const snap=await tx.get(ref);
        if(!current(uid,session)||!snap.exists()||encryptedDoc(snap)||cloudRevision(snap)!==expected||canonical(snap.data()?.state)!==canonical(payload))return false;
        tx.set(ref,{...envelope,updatedAt:serverTimestamp()});return true;
      });
      if(!current(uid,session))return;
      if(!result){initialized=false;clearGenerated();status("Sync paused","Cloud plan changed before encryption. Reopen Steward online and review your copies. No migration was committed by this attempt.","Sync paused");return;}
      rememberEncrypted(uid);vaultKey=key;vaultMode="unlocked";rememberRevision("rev:"+revision);
      // Invalidate queued pre-migration snapshots. A fresh server snapshot
      // confirms the encrypted envelope before the next edit can be sent.
      initialized=false;clearGenerated();status("Encrypted sync enabled","Confirming your encrypted cloud plan. Keep your recovery key safe.","Syncing…");
      deferredSnapshot=true;
    }catch{
      if(current(uid,session)){initialized=false;vaultMode="checking";clearGenerated();status("Encryption not confirmed","Keep your saved recovery key and backup. Reopen Steward online to check whether migration completed before making changes.","Sync paused");}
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
  $("vault-open")?.addEventListener("click",async()=>{
    if(!user||vaultMode!=="locked"||vaultBusy||deleting||deletedAccount||!navigator.onLine||!vault?.available?.())return;
    const uid=user.uid,session=authSerial,ref=firestoreDoc,input=$("vault-key"),secret=input.value;input.value="";
    vaultBusy=true;renderVault("Checking your recovery key…");
    try{
      const key=await vault.importKey(secret),snap=await getDocFromServer(ref);
      if(!current(uid,session))return;
      if(!encryptedDoc(snap))throw Error("Encrypted plan unavailable.");
      await readRemote(snap,key,uid);
      if(!current(uid,session))return;
      vaultKey=key;initialized=false;vaultMode="unlocked";restartVault?.();
    }catch{if(current(uid,session))pauseVault("Could not unlock. Check your recovery key and connection. No cloud data was changed.");}
    finally{if(current(uid,session)){vaultBusy=false;renderVault(vaultMode==="locked"?"Could not unlock. Check your recovery key and connection. No cloud data was changed.":undefined);}}
  });

  start();
})();
