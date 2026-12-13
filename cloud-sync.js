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
  let setDoc = null;
  let serverTimestamp = null;
  let unsubscribe = null;
  let user = null;
  let initialized = false;
  let pending = false;
  let uploading = false;
  let changeSerial = 0;
  let pendingTimer = null;
  window.StewardCloud = Object.freeze({ isSignedIn: () => Boolean(user) });

  const configured = Boolean(
    settings && typeof settings === 'object' &&
    settings.apiKey && settings.authDomain && settings.projectId && settings.appId
  );

  function status(title, detail, badge) {
    statusTitle.textContent = title;
    statusDetail.textContent = detail;
    indicator.textContent = badge || title;
    if (user) {
      headerAccountLabel.textContent = badge === 'Cloud synced' ? 'Synced'
        : badge === 'Syncing…' || badge === 'Connecting' ? 'Syncing…'
        : badge === 'Saved offline' || badge === 'Not synced' ? 'Offline'
        : 'My account';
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
    if (!user) return;
    pending = true;
    changeSerial++;
    try { localStorage.setItem(pendingKey(user.uid), '1'); } catch {}
    status('Saved on this device', navigator.onLine ? 'Sending your changes to the cloud…' : 'Offline. Your plan will sync when you reconnect.', navigator.onLine ? 'Syncing…' : 'Saved offline');
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flush, 500);
  }

  async function flush() {
    if (!user || !initialized || uploading || !pending || !navigator.onLine) return;
    const currentUserId = user.uid;
    const version = changeSerial;
    const payload = bridge.snapshot();
    uploading = true;
    try {
      await setDoc(firestoreDoc, { state: payload, updatedAt: serverTimestamp() });
      if (!user || user.uid !== currentUserId) return;
      if (version === changeSerial) {
        pending = false;
        try { localStorage.removeItem(pendingKey(currentUserId)); } catch {}
        status('Up to date', 'Your plan is available on all devices signed in with this Google account.', 'Cloud synced');
      } else {
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(flush, 100);
      }
    } catch (e) {
      if (user && user.uid === currentUserId) status('Saved on this device', describeError(e), 'Not synced');
      console.warn('Steward sync:', e);
    } finally {
      uploading = false;
      if (user && user.uid === currentUserId && pending && navigator.onLine && version !== changeSerial) {
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(flush, 150);
      }
    }
  }

  window.addEventListener('steward:local-change', () => {
    if (user) recordPending();
  });
  window.addEventListener('online', () => {
    if (user) {
      status('Back online', 'Checking for unsent changes…', 'Connecting');
      if (pending) flush();
    }
  });
  window.addEventListener('offline', () => {
    if (user) status('Offline', 'Changes continue saving on this device and will sync after reconnecting.', 'Saved offline');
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
    if (!firebaseAuth || !firebaseSignOut || !user) return;
    if (pending) {
      window.alert('Some changes have not reached the cloud. Reconnect and wait for “Cloud synced” before signing out.');
      return;
    }
    if (!window.confirm('Sign out of Steward on this browser? Your cloud plan will remain available after signing back in. Locally cached plans will be cleared for privacy.')) return;
    signOutButton.disabled = true;
    try {
      if (unsubscribe) { unsubscribe(); unsubscribe = null; }
      await firebaseSignOut(firebaseAuth);
      try { localStorage.removeItem(OWNER_KEY); } catch {}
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
      setDoc = storeApi.setDoc;
      serverTimestamp = storeApi.serverTimestamp;

      authApi.onAuthStateChanged(firebaseAuth, (nextUser) => {
        setSignInBusy(false);
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        initialized = false;
        user = nextUser;
        pending = false;
        clearTimeout(pendingTimer);
        if (!nextUser) {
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
        pending = Boolean(localStorage.getItem(pendingKey(nextUser.uid)) === '1' && owner === nextUser.uid);
        try { localStorage.setItem(OWNER_KEY, nextUser.uid); } catch {}

        let firstSnapshot = true;
        unsubscribe = storeApi.onSnapshot(firestoreDoc, { includeMetadataChanges: true }, (snap) => {
          if (!user || user.uid !== nextUser.uid) return;
          if (firstSnapshot && snap.metadata.fromCache && !snap.exists()) {
            status('Connecting to the cloud', 'Waiting for confirmation before creating your cloud plan.', 'Connecting');
            return;
          }
          if (firstSnapshot) {
            firstSnapshot = false;
            initialized = true;
            const local = bridge.snapshot();
            if (!snap.exists()) {
              recordPending();
              flush();
            } else if (pending) {
              // Offline edits from this same signed-in account have priority.
              status('Restoring offline changes', 'Uploading changes you made on this device…', 'Syncing…');
              flush();
            } else {
              const remote = snap.data()?.state;
              if (!remote || remote.version !== 1) {
                status('Cloud format problem', 'The saved data could not be loaded. Your local data is untouched.', 'Sync paused');
                return;
              }
              // Don't silently discard earlier guest-mode entries.
              if (!owner && hasUsefulLocalContent(local)) {
                const backupKey = 'steward.precloud.' + Date.now();
                try { localStorage.setItem(backupKey, JSON.stringify(local)); } catch {}
                bridge.notice('Your cloud plan was loaded. Your earlier local plan was saved as a browser backup.');
              }
              bridge.applyRemote(remote);
              status('Up to date', 'Your plan is available across devices signed in with this Google account.', 'Cloud synced');
            }
            return;
          }
          if (snap.metadata.hasPendingWrites || uploading || pending) return;
          if (snap.exists()) {
            const remote = snap.data()?.state;
            if (remote && remote.version === 1 && JSON.stringify(remote) !== JSON.stringify(bridge.snapshot())) {
              bridge.applyRemote(remote);
              status('Updated from another device', 'Your latest plan is here.', 'Cloud synced');
            } else {
              status('Up to date', 'Your plan is available across your signed-in devices.', 'Cloud synced');
            }
          }
        }, (error) => {
          console.warn('Steward Firestore:', error);
          status('Cloud sync paused', describeError(error), 'Local only');
        });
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

  start();
})();
