# Steward — Worship & Work (v1.1 — phases 1 and 2)

Steward is a calm, local-first personal planning and Scripture-preparation app. It protects ordinary paid work and professional development, while helping a father systematically study Scripture and teach his family from passages he has already prepared. Steward preserves the existing Today, Later, reflection, Google sign-in and cross-device sync workflows.

## Phase 1 proposal: full-Bible reading plans (feature branch, not yet deployed)

This branch adds a canonical 66-book / 1,189-chapter reading plan catalog based on the existing public-domain BSB manifest, while retaining the original curated 64-passage Mark study as a selectable legacy plan.

- On **Worship → Private / Family**, choose **Change reading plan**, then use **Settings → Bible reading plans** to select, create, or edit a saved plan.
- Presets: **Whole Bible** (Genesis through Revelation), **One book**, and **Custom book order** (enter exact canonical book names, comma- or newline-separated). Each plan has its own starting book/chapter and suggested reading days per week. Plans read by complete chapter; a custom range-of-verses planner is **not** implemented in this initial phase.
- Whole-Bible plans wrap around to the original starting chapter so that all 1,189 chapters remain in the sequence, even if you begin in the middle. Existing Mark history is preserved in its original plan and is *not* silently represented as completed whole-Bible chapters.
- Each saved plan stores **separate** private read/prepared progress, family taught progress, and private notes. Switching plans keeps other plans intact. Explicit confirmations and Undo are retained.
- The new plan catalog uses **Scripture references only**. It does not add copyrighted Bible text. The existing reader still supports navigating all 66 books in BSB, and online ESV/LSB/NASB with existing permissions.
- Sunday still prompts **corporate worship only**. Reading plans remain accessible voluntarily, but there is no forced calendar-driven advancement or streak scoring.
- **Known limitations:** whole-chapter plan steps (not user-specified verse spans), suggested pace is metadata rather than scheduled notifications, and progress remains in the existing monolithic Firebase document. Avoid simultaneously changing plans on different devices until per-item sync lands. The editor supports up to 12 plans; users with exceptionally large note libraries should back up often and watch Firestore's 1 MiB document limit.

**Validation:** run `node tests/reading-plan.test.cjs` for canonical book-order, plan-rotation, and legacy-Mark preservation tests. Before release, manually check on desktop and Samsung Fold: create a whole-Bible plan, start at Mark 2, create a Jude plan, create custom Psalms/Romans plan, switch to the original Mark plan, mark/undo a passage in private and family, reload, export/import a backup, test Sunday, test offline BSB, sign in on the second device and confirm history remains intact. Do **not** deploy to production until owner sign-off.

## Live site

After GitHub Pages has been enabled under **Settings → Pages → Source: GitHub Actions**:

https://edwardfelicia.github.io/steward/

The workflow in `.github/workflows/deploy-pages.yml` publishes updates from `main`.

## What's available in v1.1

- **Today:** Important paid-work tasks and optional career/certification steps appear ahead of optional ministry and church follow-up. Keep optional commitments in **Later** until you have capacity. In **Settings → Protect my work time**, set work start/end times and the weekdays on which shifts **start**. Overnight shifts such as Monday 9 PM–Tuesday 2 AM belong to Monday until Tuesday 2 AM, so the checklist doesn't unexpectedly reset at midnight. Work protection highlights the shift but does not modify your employer's schedule or silence notifications.
- **Worship → Private:** A curated 64-passage reading plan through the Gospel of Mark (each segment is a coherent portion of a chapter); explicit confirmed **Mark as read**, separate **Ready to teach**, passage notes with local autosave, and a copyable passage-reference-only AI study prompt. Missing a date does not skip the passage. Read and preparation checks can be undone.
- **Worship → Family:** An independent family teaching queue using the same passages. Review your saved private study notes and deliberately mark **Taught** with confirmation/undo. About six passages of private preparation ahead is recommended, not mandatory or a hard blocker. Configure the lead and enable/disable Private/Family modules in Settings.
- **Sunday:** Only the corporate-worship checklist and optional reflection are presented. Sunday bypasses energy selection. The Scripture plan is paused, but passages remain accessible voluntarily from Worship.
- **Offline:** The app shell, interface, passage map, notes, completion state, **complete 66-book Berean Standard Bible (BSB)**, and two historical public-domain source packs are cached after an online visit. Offline edits are saved in the browser and synchronized after you reconnect while signed in. The installed app can read the BSB without an internet connection.
- **Historical texts bundled for a later tracker release:** `assets/lbcf-1689.json` (all 32 chapters of the 1689 Confession) and `assets/baptist-catechism-1695.json` (114 Q&As from the historically distinct 1695 edition) are sourced from the public-domain materials in NonlinearFruit/Creeds.json, with provenance embedded in each asset. **Trackers for these texts, prayers and hymns are not yet part of phases 1–2.**

### Overnight and late-night scheduling

The work scheduler groups an overnight shift with the date it **started**. For example, a Monday 9:00 PM–Tuesday 1:00 AM shift shows Monday's plan at 12:30 AM Tuesday; it switches to Tuesday at 1:00 AM. The same works for a 2:00 AM or later end time. A Saturday overnight shift intentionally assigned to Saturday remains Saturday's work plan until the shift ends, after which Sunday begins with the corporate-worship checklist. Without configured hours (or on unscheduled days), Steward uses calendar midnight as usual.

The app uses the current device's local time zone. It assumes the schedule is recurring; leave hours blank for variable shifts. This is not an automatic calendar integration, time tracker, reminder system, or notification blocker.

### Full offline BSB and selectable Bible translations

**Worship → Private/Family → Read Bible** opens a mobile-friendly reader. Pick a translation from inside the reader, or use **Settings → Bible translation** to save your preference. The same Scripture passage and progress remain attached to the reading plan regardless of translation.

- **BSB (Berean Standard Bible):** all 66 books and 1,189 chapters are included in 10 versioned JSON volumes under `assets/bibles/`, with a book/chapter navigator. These files are self-hosted and pre-cached by `sw.js` so the entire BSB works offline after the updated PWA downloads. Go to **Settings → Bible translation → Save BSB offline** to verify or re-download any missing volumes.
- **ESV:** preference, passage navigation and link to the official ESV.org reader; no copyrighted ESV text is distributed or stored offline by Steward.
- **LSB:** preference and link to the authorized LSB reader; no copyrighted LSB text is bundled.
- **NASB (1995):** preference and link to a licensed Bible Gateway reader; no copyrighted NASB text is bundled.
- **Personal device-only import:** When ESV, LSB or NASB is selected, an authorized JSON Bible copy (book/chapter/verse data) may be imported into **IndexedDB** for offline reading. Files are **never pushed to Firestore** or the public GitHub repo. This is intended only for copies the user has permission to store; the import feature does not grant new copyright rights. EPUB and PDF import are not implemented. A device may need a separate import even when the selected translation preference syncs.
- **When offline:** BSB works automatically once cached. If a selected copyrighted translation hasn't been imported on the current device, Steward makes that clear and offers **Use offline BSB**. It never relabels BSB as ESV/LSB/NASB.

**BSB source and provenance:** the text was obtained from the normalized public-domain BSB dataset at [ScriptureDesk](https://github.com/malexander-ogletree/ScriptureDesk/blob/847ee02ed0d2ee19cad3c474b96d757287c3dc0a/bible-bsb.json), pinned to a specific upstream commit. The publisher dedicated BSB to the public domain in 2023; see [Berean Bible terms](https://berean.bible/terms.htm). The app retains BSB name and publisher attribution and a manifest with provenance.

**Copyright boundaries:** unofficial GitHub mirrors of ESV, NASB, and LSB do not override Crossway's and Lockman's licenses. Crossway's official ESV API permits limited caching, not bundling the whole translation; the NASB/LSB quotation permissions similarly do not authorize distributing complete books. Authorized API integration is a potential separate future step. Study prompts copy Scripture references, not copyrighted text or the user's private notes.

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

This is a simple static site with no build tooling. `index.html` contains the UI, styles and core local-first daily planner. `cloud-sync.js` is the Firebase adapter, `firebase-config.js` supplies its public configuration, `reading-data.js` provides offline Scripture passage references, `shift-utils.js` handles cross-midnight local workdays, `worship.js` and `worship.css` implement the worship flows, `bible-reader.js` and `bible-reader.css` implement the Bible reader and local-only import, and `assets/bibles/` contains the 66-book BSB manifest and text volumes. `install.js` manages optional installation, `manifest.webmanifest` describes the PWA, and `sw.js` caches the shell and offline BSB. The deployment runs `node test/smoke.cjs`, `node test/shift.cjs`, `node test/bible.cjs`, and `node test/reader.cjs`.

The app emphasizes realistic priorities and legitimate rest. It is not a spiritual scoring tool.
