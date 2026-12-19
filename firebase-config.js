/* Public Firebase client configuration for the Steward web app.
   Never put service account keys or other private credentials here.
   The Firestore database and security rules must be configured separately. */
window.STEWARD_FIREBASE_CONFIG = {
  "apiKey": "AIzaSyDpfm8HBUtRjAI3VO-sqEqJQjt3M34ypbc",
  "authDomain": "steward-4b721.firebaseapp.com",
  "projectId": "steward-4b721",
  "storageBucket": "steward-4b721.firebasestorage.app",
  "messagingSenderId": "938617731786",
  "appId": "1:938617731786:web:7c42b50a7332e443b29233"
};

/* Explicit pilot entry point. Every connection must pass a synthetic authenticated write/read/trash test before any personal archive operations. */
window.STEWARD_DRIVE_ARCHIVE_ENABLED = true;

/* Optional Google Picker browser key override, same Cloud project and drive.file scope.
   Enable Google Picker API and restrict any dedicated key to this web origin and Picker API.
   Blank uses the existing public Firebase browser key; it may need a Picker-specific key. */
window.STEWARD_DRIVE_PICKER = {apiKey:"",appId:window.STEWARD_FIREBASE_CONFIG.messagingSenderId};

/* Controlled owner acceptance. The normal app hides first-time renewable setup;
 * the explicit ?drive-pilot=1 entry only reveals the controls. Server-side UID
 * authorization is mandatory. Worker renewal stays off until deployment review.
 * During rollback, leave cleanup enabled until the pilot grant is removed. */
window.STEWARD_DRIVE_OAUTH_ENABLED = true;
window.STEWARD_DRIVE_OAUTH_CLEANUP_ENABLED = true;
/* Keep ordinary users on their existing connection until second-account
 * provider acceptance and rollout approval are complete. */
window.STEWARD_DRIVE_OAUTH_GENERAL_ENABLED = false;
