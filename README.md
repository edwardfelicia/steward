# Steward — Daily Rhythm

A calm, responsive daily-planning app for an intentional life. The first usable feature is the guided daily plan: faith and family reminders, an energy check-in, a manageable priority list, a Later inbox, and a brief optional reflection.

## Live site

After GitHub Pages has been enabled under **Settings → Pages → Source: GitHub Actions**:

https://edwardfelicia.github.io/steward/

The workflow in `.github/workflows/deploy-pages.yml` publishes updates from `main`.

## Optional cloud sync (Firebase)

The application still works in **local-only mode** while `firebase-config.js` is set to `null`. Google sign-in and cloud synchronization are **not active** until an owned Firebase project is connected.

1. Create or select a Firebase project and register a **Web app**.
2. In **Authentication → Sign-in method**, enable **Google**.
3. In **Authentication → Settings → Authorized domains**, add `edwardfelicia.github.io`.
4. Create a **Cloud Firestore** database, then publish the owner-only policy in `firestore.rules`. Do **not** use test-mode/public rules for personal plans.
5. Replace `null` in `firebase-config.js` with the **Firebase web app configuration** returned by the console (e.g. `apiKey`, `authDomain`, `projectId`, `appId`). This is public **client configuration**, not a secret.
6. Commit the config. Reload Steward, open **Settings → Sync across devices**, and choose **Continue with Google**.

Sign into the **same Google account** on all devices. Firestore stores the user data at `users/{uid}/private/steward` and listens for updates. Browser local storage continues to save edits when offline. Pending edits are retried on reconnect.

### Safeguards

- The Firestore policy restricts the document to `request.auth.uid == userId`. **Publish the rules before enabling client sync.**
- The GitHub repository contains only source code and public Firebase web config, never your actual plans.
- **Never commit** service-account JSON, admin SDK credentials, passwords or private keys.
- Existing local browser data is uploaded to a new cloud account if that account has no cloud plan. If a cloud plan already exists, the cloud copy takes precedence; a separate local backup is retained in the browser.
- Export periodic JSON backups under **Settings**. Clearing browser data can erase unsynced changes.
- **V1 limitation:** the cloud plan is one Firestore document (last-write-wins). Avoid making conflicting edits simultaneously on different devices; a future version can use per-day documents for more granular conflict handling.
- There is no background sync without an open tab. Changes made offline persist locally and are sent when Steward opens again with an internet connection.

## Development

This is a simple static site with no build tooling. `index.html` contains the UI, styles and core local-first daily planner. `cloud-sync.js` is an optional Firebase adapter loaded after the app. `firebase-config.js` controls whether it activates.

The app emphasizes realistic priorities and legitimate rest. It is not a spiritual scoring tool.
