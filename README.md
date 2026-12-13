# Steward — Daily Rhythm

A calm, responsive daily-planning app for an intentional life. The first usable feature is the guided daily plan: faith and family reminders, an energy check-in, a manageable priority list, a Later inbox, and a brief optional reflection.

## Live site

After GitHub Pages has been enabled under **Settings → Pages → Source: GitHub Actions**:

https://edwardfelicia.github.io/steward/

The workflow in `.github/workflows/deploy-pages.yml` publishes updates from `main`.

## Install Steward on your phone or tablet

Steward is an installable Progressive Web App (PWA) with an icon, standalone window, and cached app shell.

- **Samsung Galaxy Z Fold / Android:** Open the live link in Chrome and tap **Install Steward** when the in-app prompt appears. Or use Chrome's **⋮ → Add to Home screen → Install**.
- **iPhone / iPad:** Open the link in Safari, tap **Share → Add to Home Screen → Add**. Enable **Open as Web App** if available.
- After installation, open Steward from its home-screen icon rather than from a browser bookmark.
- The install invitation can be dismissed; an install option remains in **Settings → One-tap access**.
- The app shell can open offline after a successful online install and cache. Online access is required for the initial Google sign-in and for syncing changes across devices.

On Sundays, Steward shows **corporate worship** as the only worship checkbox; weekday private prayer and family worship reminders remain customizable.

## Optional cloud sync (Firebase)

The repository includes the Firebase client configuration for project `steward-4b721`. The app still works in local-only mode if Firebase cannot be reached. Google sign-in and Firestore synchronization also require that the Google provider, authorized domain, Firestore database, and server-side security rules be enabled in Firebase Console.

1. Create or select a Firebase project and register a **Web app**.
2. In **Authentication → Sign-in method**, enable **Google**.
3. In **Authentication → Settings → Authorized domains**, add `edwardfelicia.github.io`.
4. Create a **Cloud Firestore** database, then publish the owner-only policy in `firestore.rules`. Do **not** use test-mode/public rules for personal plans.
5. The project's public Firebase web configuration lives in `firebase-config.js` (`apiKey`, `authDomain`, `projectId`, `appId`). This is client configuration, **not** a secret.
6. Reload Steward, choose **Sign in to sync** in the header, and use **Continue with Google**.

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

This is a simple static site with no build tooling. `index.html` contains the UI, styles and core local-first daily planner. `cloud-sync.js` is the Firebase adapter, `firebase-config.js` supplies its public configuration, `install.js` manages the optional home-screen install experience, `manifest.webmanifest` describes the app, and `sw.js` caches the static shell for offline use.

The app emphasizes realistic priorities and legitimate rest. It is not a spiritual scoring tool.
