# Steward: quiet by default

Permanent release acceptance criteria, not just one screen redesign.

- Daily use shows the next meaningful action. Administration, technical settings, storage counts, configuration and destructive options belong in a labelled contextual gear or the central Settings categories. Show first-time setup only when genuinely needed; remember the choice and do not repeatedly advertise it. Keep user-facing reading history, notes and explicit completion accessible.
- Preserve device-local navigation, reader position, selected book, and current guided worship step on refresh. Provide explicit Back, Previous, Next, Overview or Close where appropriate. Navigation does not record spiritual or reading completion. Respect disabled modules and Sunday rules.
- Offer clear plain-language contextual help, an optional guided first session, and sensible defaults; users may adapt. Scripture is final authority, 1689 LBCF a subordinate confessional summary. AI prompts are copy-only, reference-only, cite Scripture and applicable confession paragraphs, and explain doctrines of grace without imposing them on unrelated texts.
- One settings home per concern, with contextual shortcuts rather than duplicate controls. Accent palettes and independent reader settings are device preferences; ensure contrast, keyboard focus, touch targets and mobile/foldable/desktop layouts.
- Errors tell users what failed and how to recover. Once verified, Drive authorization can reconnect with a fresh short-lived token and read access check; do not force repeat consent or synthetic writes without reason. No persisted OAuth tokens or broadened permission. Explicit initial consent and first synthetic write/read/trash test remain required. The browser-only OAuth flow cannot guarantee silent renewal or closed-app transfers.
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
