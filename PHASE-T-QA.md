# Steward Phase T — Acceptance and rollback notes
Updated: 17 December 2026 (Asia/Manila)

## Purpose

Phase T makes the existing worship-first app easier to navigate on a phone and with a keyboard while preserving every account's progress. The work was deliberately split into independent pull requests:

- **T.1 (PR #13):** Comfortable touch targets and visible keyboard focus in Today, onboarding, More, and presence.
- **T.2 (PR #14):** Narrow-screen Bible reader controls, clear online/offline translation notices, offline shell v19.
- **T.3 (PR #15):** Direct Today shortcuts to existing Private and Family Worship views, never on the Lord's Day; offline shell v20.
- **T.4 (PR #16):** Family Worship ordered step progress, focus restoration, clearer labels and accessible mobile controls; offline shell v21.
- **T.5:** Automated regression guard plus this device acceptance protocol.

## Automated acceptance (required before each merge)

The GitHub **Verify Steward feature changes** workflow runs the historical Bible/text checks, reader, import, shift, Sunday, book schedule, private/public worship, family flow, onboarding, Today, and presence tests. The Phase T acceptance guard checks key mobile/focus rules and ensures the reader and service worker share an offline cache version. Passing tests verify code-level behavior, **not actual appearance on a physical phone**.

## Physical device acceptance (not yet independently performed)

Perform on an updated installed PWA while connected first. Refresh/reopen it once to receive the new shell. Record a pass/fail and a screenshot or short reproduction note for any issue.

- [ ] **Folded Samsung Fold 7:** Today shortcuts are visible only for enabled modules; buttons are not clipped and can be tapped comfortably.
- [ ] **Unfolded Samsung Fold 7:** Today, Books, Bible reader, and Worship maintain readable widths, tap targets, and no horizontal clipping.
- [ ] **New reader setup:** Personal Scripture can be selected alone; Family Worship and responsibilities remain optional. Quick Bible opens without an energy survey.
- [ ] **Existing account:** Old reading progress, original notes, prayer requests, family preparation, books, Later items, and personal preferences persist after update.
- [ ] **Today, personal only:** Personal Scripture goes to the next saved Private Worship passage; no Family button when disabled.
- [ ] **Today, family enabled:** Family Worship shortcut opens the existing family session/preparation, without changing completed/unfinished marks.
- [ ] **Sunday (Lord's Day):** Only Corporate Worship is prompted; no weekday shortcut or ordinary work checklist is inserted.
- [ ] **Bible reader:** Next/Previous, Book, Chapter, Close, translation selection, and online/fallback controls remain usable on a narrow screen.
- [ ] **Offline BSB:** Visit online once, ensure BSB downloaded/cached, disconnect, then open a Scripture passage. Confirm offline access is correctly reported.
- [ ] **Copyrighted translations:** Without a personal import, ESV/LSB/NASB are clearly labeled as requiring online reading or a lawful local copy; no Bible text is misrepresented.
- [ ] **Family Worship:** From Begin, move Hymn → Scripture → Discuss → Catechism → Prayer; test Back and Next and verify large readable buttons.
- [ ] **Keyboard/screen reader:** Tab focus is visible; the active Family Worship step is announced and focus follows a step change.
- [ ] **Public family share:** Guest view opens without login, but private prayer requests, leader notes and uploaded personal books never appear in it.
- [ ] **Two-device sync:** Confirm normal saved state on a second signed-in device, without assuming simultaneous offline edits are conflict-safe.

## Known boundaries

Physical Fold 7, cross-device, and independent first-time-user acceptance cannot be claimed from GitHub CI alone. The current Firestore model still has a whole-document, last-write-wins synchronization limitation. Personal licensed EPUB/PDF imports remain device-only; no private files are distributed through public sharing.

## Rollback and investigation

Each T.1–T.4 pull request was merged separately, allowing a targeted revert rather than a wholesale rollback. For a regression, note the affected page, device orientation, installed-PWA versus browser mode, whether the app was offline, and which translation/module was selected. Preserve account data. Do not reset Firestore, delete local IndexedDB, or clear a user's personal Bible/book files merely to troubleshoot a layout problem.


## Updated acceptance protocol (December 2026)

Use [PRODUCTION-ACCEPTANCE.md](PRODUCTION-ACCEPTANCE.md) for the current ESV-first, verified recovery, transactional plan restoration, bounded sync retry, account isolation, storage protection and voice-repair flows. The preceding Phase T descriptions are historical; they do not override the current release behavior. The current revision-based cloud conflict checks improve on the earlier last-write-wins approach, but they are not a cross-browser storage transaction or a promise of conflict-free simultaneous edits. Never reproduce a destructive scenario on the owner's normal browser profile.
