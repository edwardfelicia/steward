# Steward: quiet by default

Permanent release acceptance criteria, not just one screen redesign.

- Daily use shows the next meaningful action. Administration, technical settings, storage counts, configuration and destructive options belong in a labelled contextual gear or the central Settings categories. Show first-time setup only when genuinely needed; remember the choice and do not repeatedly advertise it. Keep user-facing reading history, notes and explicit completion accessible.
- Preserve device-local navigation, reader position, selected book, and current guided worship step on refresh. Provide explicit Back, Previous, Next, Overview or Close where appropriate. Navigation does not record spiritual or reading completion. Respect disabled modules and Sunday rules.
- Offer clear plain-language contextual help, an optional guided first session, and sensible defaults; users may adapt. Scripture is final authority, 1689 LBCF a subordinate confessional summary. AI prompts are copy-only, reference-only, cite Scripture and applicable confession paragraphs, and explain doctrines of grace without imposing them on unrelated texts.
- One settings home per concern, with contextual shortcuts rather than duplicate controls. Accent palettes and independent reader settings are device preferences; ensure contrast, keyboard focus, touch targets and mobile/foldable/desktop layouts.
- Errors tell users what failed and how to recover. Once verified, Drive authorization can reconnect with a fresh short-lived token and read access check; do not force repeat consent or synthetic writes without reason. No plaintext OAuth credential or refresh token storage and no broadened permission. An explicitly opted-in trusted browser tab may keep an encrypted short-lived access token (v51); clear it on disconnect, lock, account change and expiry. Explicit initial consent and first synthetic write/read/trash test remain required. The browser-only OAuth flow cannot guarantee silent renewal or closed-app transfers.
- Google Picker: existing project steward-4b721, enable Google Picker API and Drive API. For website-restricted API keys, allow https://edwardfelicia.github.io/* and https://docs.google.com/*; API restrictions must include Google Picker API (and Drive API if used with the key). See https://developers.google.com/workspace/drive/picker/guides/web-picker . Do not remove other Firebase key restrictions or expose OAuth secrets. Local file remains the fallback.
- Protect the current data, files, progress, private sync, recovery key, and offline caches. No automatic deletion or forced upgrade. Automated code, privacy, browser and real neural checks gate a stable release; external Google authorization and physical device acceptance are separate.
- Review reusable feedback for this checklist and the handoff after each release. No new major modules until reliability and everyday usability are refined.

## v48 refinement

Owner confirmed the real Google Picker import issue is resolved after permitting Google Picker API and Google Drive API on the existing Firebase browser key. Application restrictions were None, so missing API permissions are the likely cause, not a missing referrer. Do not change a working key without a planned security review. On restricted keys the documented referrer requirements still apply. Reconnect is user-initiated; no long-lived token is stored.

The normal storage view should summarize readiness and backup state. Put technical counts, disconnect, permissions help and backup changes behind a labelled disclosure. Keep error recovery reachable. Never lose contextual Bible reference, verse position, or an existing private note when resuming the same account and plan.

## v49–v50 refinement

Private worship is Scripture, Reflect, Prayer with an overview; prayer itself is not the optional prayer-request database. Family worship always offers Scripture, discussion and prayer, honoring disabled optional hymn and catechism modules. Changing steps or returning to the overview never completes readings. Keep prior progress and private notes intact. Family preparation and share are explicit actions.

For established libraries, collapse book switching, additions, audio administration, schedule, plan import and removal. Keep the current reading and visible progress first. A Done action closes the settings; missing local files open the appropriate recovery controls. No need to repeatedly configure already-ready books.

v48, v49 and v50 changes are bundled in the v50 release candidate. Each milestone is a separate commit; use one full verification gate and one production update rather than three successive user upgrades.

## v51: no duplicate settings and no ambiguous updates

Audit navigation and controls across Today, More, Help, Settings, private/family worship, Books, Bible and reader settings. More has only Later, Personal study and Settings. Account & sync is the canonical home for plan and file backup settings; context links from activity/readers lead there. Keep one public-app share action under Help & about. The header bell, account status and footer version/legal links are intentional shortcuts, not separate settings. Preserve contextual reading controls, error recovery, privacy disclosures, and item-specific file operations.

An online hard refresh can bypass the service worker without changing the selected release. Display the selected version separately when it differs from the loaded version; offer Finish installing rather than saying up to date. Explicit installation shows confirmation, progress, actionable failure text, and a Reload Steward action after the selected shell is verified. Regression test the hard-refresh/normal-refresh mismatch, multiple-tab refusal, selected version, and offline consistency. Never clear personal site data or silently force an update.

Drive browser OAuth cannot automatically renew expired access tokens. On an unlocked remembered private device, explicitly opting into trusted-tab authorization permits storing only an AES-GCM encrypted short-lived access token in sessionStorage, scoped to that account, with a maximum 45-minute local validity period that does not extend on refresh. No plaintext token, refresh token, cloud credential copy or expanded Drive scope. Recheck Drive catalogs before resuming transfers; clear on lock, sign-out, account changes, explicit disconnect, or expiry. Without consent or when the token is unavailable, request a user-initiated reconnect. Reliable unattended renewal would require a separately reviewed authorization-code backend.

Long-running preparation uses a compact 58px floating progress ring by default, with honest task percentage (or unknown/ready state) and keyboard/touch expansion; minimize without stopping work. Put preparation tuning behind a secondary disclosure. On desktop, the notification bell opens an anchored dismissible card without changing the route; on phone-sized or coarse-pointer displays it opens Activity. Reuse one inbox and one task manager, with shared read state, a full-activity link, accessible focus and no duplicate controls.

## v52: actionable install and synchronized listening

Never use a generic busy flag to block an approved update indefinitely. Distinguish manual file operations from resumable background work. Name noninterruptible operations, allow the install confirmation to checkpoint and hold narration and automatic transfers without changing backup consent or auto-resume intent, and prevent them from restarting until reload or cancellation. A failed update releases temporary holds. Verify the actual offline pin before reporting installation complete. Test an active narration queue, including an unresponsive generation worker, rather than only the idle update fixture.

EPUB Listen defaults to center-follow independently of Bible follow preferences. Seek, resume and highlighting use one playback snapshot. Keep the listening slider outside administration settings. Manual browsing suppresses follow until Recenter, a seek or explicit Listen. Time-based progress is exact only for known audio durations; spoken-word position inside generated audio is estimated. Preserve manual Finished and prior data.
