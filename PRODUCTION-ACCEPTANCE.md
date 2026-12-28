# Steward production acceptance and operator handoff

28 December 2026. This runbook consolidates current behavior after stabilization and the outstanding live-provider gates. It is an acceptance protocol, not a completed test report. Use the latest AI Handoff and GitHub release to determine the exact baseline. Do not substitute emulator, mocked OAuth or Playwright results for real-device/account evidence.

## 1. Safe coordination

Two operators may work on independent tasks, but only one production-intended client batch at a time. Record planned branch/PR, exact head, scope and owner in the AI Handoff before consequential writes. Re-read main, the latest release and the latest handoff before changing a branch or deploying. Use non-forced expected-head updates and revision-guarded document writes. If someone else changes a head, stop that overlapping write and reconcile. Never copy secrets, report text, prayer data, IDs or private filenames into the handoff.

At the start of testing, record the published app tag, loaded build on each device (What's new), OS/browser version, installed app or browser mode, orientation and connectivity. Update both devices before long-history sync tests; older clients can truncate records. Use a disposable browser profile and synthetic accounts/files for fault injection, deletion, rollback and restore. For the owner's normal device, first confirm an existing private backup and perform read-only or ordinary-use checks only. Do not clear site data, uninstall, replace genuine data, disconnect the owner's grant, or delete private archives to test failure modes.

## 2. Device acceptance matrix

All results below are **not yet recorded** unless a subsequent handoff explicitly records a real test with evidence. Use pass/fail/not attempted; a browser limitation may be an observed limitation rather than a defect in Steward. Expected behavior describes the released design, not a guarantee about the browser or operating system.

| Test | Safe steps | Expected observation |
| --- | --- | --- |
| D01 fresh guest | Disposable profile, open public URL, open Quick Bible before setup | Official ESV is preferred; only the requested passage loads on demand; no sign-in or import required |
| D02 installed update | Online, open installed PWA and What's new; if update offered, accept and reopen | Correct loaded build; existing plan, preferences and lawful local files remain; no forced clearing |
| D03 offline shell | After a healthy online load, disconnect; reopen and choose BSB for a passage | Plan and included BSB work; ESV reports unavailable and offers retry or explicit local fallback; saved ESV preference remains |
| D04 damaged shell | Disposable profile only; use automated missing-index/asset test or controlled developer-tools fixture | Recover verified same-version shell when online; otherwise safe retry page; no private storage deletion |
| D05 foldable layout | Folded, unfolded and rotate while Today, Books, reader and settings are open | No clipping, inaccessible controls or accidental task completion; reading location remains usable |
| D06 TalkBack/keyboard | Enable TalkBack or use keyboard; open/close reader, advance worship steps and change settings | Named controls, visible focus, coherent reading order; modal focus returns appropriately; record OS-specific limitations |
| D07 text size | Increase device text size and reader font size; check official ESV and BSB | Readable wrapped text, no horizontal clipping, usable controls and line spacing |
| D08 official ESV | Open one passage; play official audio; pause, seek if supported and reopen | Matched passage/recording; no generated narration from API text; useful retry on failure |
| D09 natural voice | Use authorized synthetic EPUB or offline BSB; download optional pack; generate and play | Clear progress; verified files reused on retry; no healthy pack marked missing merely because verification is cancelled |
| D10 interruptions | During prepared native playback use Bluetooth play/pause, lock screen, an ordinary media interruption, then resume | One controller; generic media metadata by default; deliberate resume; actual OS controls/position recorded, not promised |
| D11 large downloads | Disposable profile, stop a synthetic voice or WEB download and retry | Accurate interrupted state; verified partial files retained where supported; no personal records cleared |
| D12 storage | More/Storage: Check storage; optionally request protection | Approximate browser-specific capacity; denial is non-destructive; protection is optional and not a backup |
| D13 plan restore | Synthetic local backup; import and reopen; simulate failed write only in disposable profile | Readback before success; failure preserves displayed plan; valid history beyond 400 days survives; plan JSON does not include file bytes |
| D14 worship | Ordinary use or synthetic routine; open Private/Family Worship and Sunday fixture | Existing routine and completion remain intentional; no weekday work gate on Sunday |
| D15 two-device sync | Same disposable account, save on A then B after receipt; separately test conflicting edits | Revision-based sync and clear conflict handling; offline is distinct from failed cloud sync; no silent replacement |
| D16 account switch | Two disposable accounts and synthetic plan; sign out/switch after save and then simulate failed cleanup | No cross-account plan disclosure; unsafe cleanup blocks account change; ownership and private data remain recoverable |
| D17 archive restore | Synthetic lawful EPUB/PDF/audio, verify upload and restore with matching account and keys | Verify actual file bytes and fingerprint; no false success; separate backup coverage; no real files trashed |
| D18 optional activation | Only after separate authorization, matching live rules/config and isolated acceptance | One capability at a time; use PRIVACY-ACTIVATION.md; no automatic feature activation |

## 3. Provider gates and division of work

| Gate | What can be tested without account access | Live acceptance needed |
| --- | --- | --- |
| Drive renewal, R01 (#67) | Reviewed source, account isolation, local runtime, transport, mandatory public health gate | Authenticated Cloudflare operator deploys exact reviewed Worker, preserves existing grant namespace/binding/secrets and owner issuance, verifies protocol 2 / enabled true / multiuserMode off, actual deployment ID and owner archive access. General app flag false. Then reversion/reconcile client and full protected release. Controlled second-account test before broader admission. |
| ESV gateway (#81) | Synthetic quota ledger, rolling ceilings, malformed state and failure paths | Authenticated operator reviews exact Worker commit and deployment ID; preserves existing ledger, binding, key, Free plan and enabled flag. Health and one ordinary-use text/audio check; no live load test. Existing audio-path-v2 health label identifies the audio protocol, not the exact quota-hardening bytes. |
| Firebase optional features R04–R06 (#80) | Emulator rules, consent/permission, lease and bookmark regression tests | Compare deployed rules and config; keep flags off until separate acceptance and approval. Do not grant broad roles or run retention purge merely because client code ships. |
| Public narration | Catalog/source inventory, format/rights documentation | Owner confirmation of display credit and actual rights; review component terms. Leave empty catalog hidden until approval. |

Do not change provider settings from an unauthenticated environment. Keep Cloudflare Free and existing Firebase/Drive quotas; a provider plan shown in source does not prove an account's live billing status. No API keys or tokens in screenshots, code, logs or test evidence. If another operator is deploying a Worker, do not alter its source head without coordinating.

## 4. Incident and rollback

- Shell issue: record loaded and expected version, network and failing UI. Reopen online and use the recovery screen. Do not clear site data or uninstall.
- Bad client release: use the protected PR workflow to revert the specific defect and allocate a new build; never overwrite an announced tag. Verify actual deployment before declaring recovery.
- Drive: if expansion is unsafe, return admission to off and keep v2 cleanup/fence paths reachable. Master false pauses owner issuance too; use only if needed. Never drop grant storage or restore an ambiguous deletion fence. Follow the existing Drive Worker runbook.
- ESV: retain quota ledger. If abuse threatens availability, use the documented master flag only under operator review; local Bible fallbacks remain explicit. Do not reset counters to bypass quota.
- Firebase: roll back the affected capability flag, retain supported rule-version markers and required cleanup paths; do not weaken owner isolation or delete real records. No automatic retention purge.
- Uncertain local writes: preserve original bytes and current in-memory copy where available; export privately and reopen. Avoid competing writes. No blanket cache reset.

## 5. Evidence to record

For every attempted test record ID, date/time, loaded build, exact commit or provider deployment version where relevant, test profile type (synthetic or ordinary-use; no identifier), device/browser, pass/fail/not attempted, expected vs observed, sanitized reproduction and next action. For a production release record exact head, all six mandatory job results, protected merge SHA, Pages live verification run, and current published tag. For a provider deployment record the reviewed source commit, deployment ID, health result, observed configuration (not secrets), Free-plan confirmation and rollback. Record blockers honestly. No physical-device, real-account or live-provider acceptance is implied by adding this runbook.
