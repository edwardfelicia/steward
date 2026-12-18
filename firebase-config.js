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

/* Enable only after Drive API + narrow OAuth consent and signed-in round-trip verification. */
window.STEWARD_DRIVE_ARCHIVE_ENABLED = false;
