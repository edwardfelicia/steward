# Steward — Worship & Work (v1.1 — phases 1 and 2)

Steward is a calm, local-first personal planning and Scripture-preparation app. It protects ordinary paid work and professional development, while helping a father systematically study Scripture and teach his family from passages he has already prepared. Steward preserves the existing Today, Later, reflection, Google sign-in and cross-device sync workflows.

## Live site

After GitHub Pages has been enabled under **Settings → Pages → Source: GitHub Actions**:

https://edwardfelicia.github.io/steward/

The workflow in `.github/workflows/deploy-pages.yml` publishes updates from `main`.

## What's available in v1.1

- **Today:** Important paid-work tasks and optional career/certification steps appear ahead of optional ministry and church follow-up. Keep optional commitments in **Later** until you have capacity. In **Settings → Protect my work time**, set work start/end times and the weekdays on which shifts **start**. Overnight shifts such as Monday 9 PM–Tuesday 2 AM belong to Monday until Tuesday 2 AM, so the checklist doesn't unexpectedly reset at midnight. Work protection highlights the shift but does not modify your employer's schedule or silence notifications.
- **Worship → Private:** A curated 64-passage reading plan through the Gospel of Mark (each segment is a coherent portion of a chapter); explicit confirmed **Mark as read**, separate **Ready to teach**, passage notes with local autosave, and a copyable non-ESV AI study prompt. Missing a date does not skip the passage. Read and preparation checks can be undone.
- **Worship → Family:** An independent family teaching queue using the same passages. Review your saved private study notes and deliberately mark **Taught** with confirmation/undo. About six passages of private preparation ahead is recommended, not mandatory or a hard blocker. Configure the lead and enable/disable Private/Family modules in Settings.
- **Sunday:** Only the corporate-worship checklist and optional reflection are presented. Sunday bypasses energy selection. The Scripture plan is paused, but passages remain accessible voluntarily from Worship.
- **Offline:** The app shell, interface, passage map, notes, completion state and two complete historical public-domain source data packs are cached after an online visit. Offline edits are saved in the browser and synchronized after you reconnect while signed in.
- **Historical texts bundled for a later tracker release:** `assets/lbcf-1689.json` (all 32 chapters of the 1689 Confession) and `assets/baptist-catechism-1695.json` (114 Q&As from the historically distinct 1695 edition) are sourced from the public-domain materials in NonlinearFruit/Creeds.json, with provenance embedded in each asset. **Trackers for these texts, prayers and hymns are not yet part of phases 1–2.**

### Overnight and late-night scheduling

The work scheduler groups an overnight shift with the date it **started**. For example, a Monday 9:00 PM–Tuesday 1:00 AM shift shows Monday's plan at 12:30 AM Tuesday; it switches to Tuesday at 1:00 AM. The same works for a 2:00 AM or later end time. A Saturday overnight shift intentionally assigned to Saturday remains Saturday's work plan until the shift ends, after which Sunday begins with the corporate-worship checklist. Without configured hours (or on unscheduled days), Steward uses calendar midnight as usual.

The app uses the current device's local time zone. It assumes the schedule is recurring; leave hours blank for variable shifts. This is not an automatic calendar integration, time tracker, reminder system, or notification blocker.

### ESV status — important legal limitation

The user prefers the **English Standard Version**. The current Worship reader gives the exact reading reference and an **official Read ESV link to esv.org**; it does **not** render ESV text inside the app yet. This is deliberate: Crossway requires an official API key accessed from a secure server, the standard ESV API places limits on storage/caching, and copyrighted ESV text must not be passed into an AI model. Do not bundle ESV text in the public GitHub repo, service worker, or Firestore. Proper in-app ESV integration is a separate deployment step once a licensed server-side proxy is available.

Current linked study prompts include the passage **reference only**, not ESV text or the user's personal notes. The study and lesson-preparation records themselves work offline.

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

This is a simple static site with no build tooling. `index.html` contains the UI, styles and core local-first daily planner. `cloud-sync.js` is the Firebase adapter, `firebase-config.js` supplies its public configuration, `reading-data.js` provides offline Scripture passage references, `shift-utils.js` handles cross-midnight local workdays, `worship.js` and `worship.css` implement the two worship flows, `install.js` manages optional installation, `manifest.webmanifest` describes the PWA, and `sw.js` caches the shell and public-domain reference packs. `node test/smoke.cjs` and `node test/shift.cjs` run syntax, structure, and midnight-boundary tests before deployment.

The app emphasizes realistic priorities and legitimate rest. It is not a spiritual scoring tool.
