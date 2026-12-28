# Steward — Worship & Work

**Current operations:** See [Production acceptance and operator handoff](PRODUCTION-ACCEPTANCE.md), [Releasing](RELEASING.md) and the current published GitHub release. The phase notes below are historical implementation notes, not a current feature matrix: some earlier descriptions of default translations, local files, synchronization and backup limits have been superseded. The application displays the loaded build; do not infer device update status from this README.

Steward is a calm, local-first personal planning and Scripture-preparation app. It protects ordinary paid work and professional development, while helping a father systematically study Scripture and teach his family from passages he has already prepared. Steward preserves the existing Today, Later, reflection, Google sign-in and cross-device sync workflows.

## Calm onboarding, independent Today and household care (December 2026)

**First-time users:** Steward now opens with a small three-step setup instead of asking everyone about certifications, work-hour limits and daily energy. Step 1 offers independently opt-in sections: Scripture/prayer (suggested), Books, Family Worship preparation/leadership (OFF by default), unhurried household presence (OFF by default), and optional responsibilities planning (OFF by default). Nobody is assumed to be a family-worship leader based on gender, relationship status or account. Shared public family worship links remain available to visitors without login or setup. Step 2 chooses the Bible translation, optional name, and, if household features were selected, household member count including the user and a separate spouse toggle. Step 3 confirms the modules and enters the app without an energy gate. Reader-only accounts can begin Scripture immediately. Future denominational profiles remain separate; the packaged resource collection remains Reformed Baptist.

**Existing accounts and safety:** Previously completed profiles retain their current feature choices, imported books, hymn and catechism practice, family prep, prayers, old work plans, reading history and personal notes. New toggles deliberately default to legacy behavior when missing from *an existing synced profile*. Users may open **More → Settings → Review my setup** to customize their visible modules without deleting records. Hidden modules preserve their private data and can be reenabled. Personal uploaded books remain device-local as before. Preferences and household size synchronize in the existing per-user state. The old work-hours numeric field and single career growth field remain accepted from backups only; they do not drive daily automatic tasks.

**Daily experience:** Today is a compact hub rather than a long series of cards. The app shows an existing Bible/Worship continuation, only the first due book session with other books collapsed, a small optional household presence suggestion, and (only when enabled) a compact optional priority list. One suggested priority receives the expanded card; other unfinished priorities are still selectable or completable in ANY order without blocking; finished items collapse behind a completed checklist. Changing energy alters only a recommendation and never deletes or moves recorded tasks. Energy is asked only before *creating* an optional responsibilities plan; it never blocks Bible reading or Books. Learning interests in Settings accept several separate topics, such as project management or fire protection design, and are not automatically scheduled or prompted each day. Work duration is calculated from **Work schedule** start/end times and scheduled weekdays (including overnight shifts), instead of asking for an unrelated hour-limit dropdown. The original overnight day-boundary logic is preserved.

**Later:** The Saved for Later inbox is under **More**, where users can continue saving suggestions, church-member follow-ups and future responsibilities. Items do not silently enter Today. The user explicitly promotes a saved item when optional responsibilities planning is enabled. Previous Later items are preserved.

**Family presence:** Enabling the optional household module unlocks 42 curated activities across spouse, individual children and the household. Steward uses household size and spouse inclusion to rotate suggestions *after an explicitly completed activity*, e.g. Child 1 → Spouse → Child 2 → Spouse → Whole family in a four-person household. Viewing, browsing or saving an idea never counts as completed. Multiple suggestions for the same person are available, a different person can be selected, and custom ideas can be entered, saved privately and reused. Completion has Undo, and completed suggestions minimize. Family presence is not scheduled as a Sunday obligation. The public share viewer never exposes personal family data or custom presence ideas.

**UI and data limitations:** Household count is a simple household model: the user, optional spouse, and remaining child labels (Child 1, Child 2...). More granular household relationships/names may be introduced later if genuinely needed. The responsibilities planner remains opt-in and is not a replacement for a full task manager. The underlying local-first per-user Firestore document and its last-write-wins sync behavior remain unchanged. No account-to-account sharing or security rules were altered. Test a new user's flow, an existing account's preserved data, the Fold's folded/unfolded screens, Sunday and offline navigation after deployment.

## Built-in Reformed Baptist hymn library and Crossway ESV import

### First eight hymns with offline lyrics

Steward ships a versioned starter catalog of **eight historic, public-domain hymn texts** in `hymn-library.js`: Holy, Holy, Holy; Come, Thou Fount; Amazing Grace; When I Survey the Wondrous Cross; Rock of Ages; All Hail the Power of Jesus' Name; A Mighty Fortress; and Be Thou My Vision. There are **34 separate stanzas** across those eight hymn versions. Each carries a hymn title, author or English versifier, tune, public-domain text credit and source URL. Traditional wordings differ across hymnals: modernized spellings and some verse variants in the bundled catalog should not be presented as every hymnbook's exact text. No performances, arrangements or recordings are bundled.

**Where lyrics appear:** The current hymn section in Family Worship shows its stanzas without leaving Steward. The Family Worship **Prepare session** dropdown previews the chosen hymn immediately and updates the preview when the selection changes, without discarding the leader's unsaved questions or explanation. **Begin Family Worship** opens the complete lyrics directly on the Hymn step. **Public shared Family Worship links** load these known public-domain stanzas from Steward's static catalog, with no account or login. A small metadata-only link includes a stable hymn ID for new shares; old links that include only the exact known title are still supported. For custom or unmatched hymns, keep the configured HTTPS resource link or a general Hymnary search rather than inventing lyrics. Each built-in hymn also links to its source/tune. Hymn selection, previous/next navigation, independent memorization state, and distinct practice-day counters with Undo remain unchanged.

**Offline support:** `hymn-library.js` and `hymn-library.css` are included in the precached PWA shell. Once the installed app updates, its known-hymn lyrics can be used without network access. A public guest needs to open the website at least once while connected; external source/audio links require connectivity. Historical source URLs are recorded in the catalog for attribution and comparison. This catalog is a starting point for a larger searchable Reformed Baptist hymn collection, not a claim to contain every hymn or an authorized arrangement from a modern hymnal.

### Free ESV Classic Reference Bible EPUB via Crossway

Crossway currently lists the **ESV Classic Reference Bible (Ebook)** with a **$0.00 retail price**. The app's **Settings → Bible translation → ESV** section provides a simple guide with direct links to the official [Crossway product page](https://www.crossway.org/books/esv-classic-reference-bible-ebook/) and the user's [Crossway ebook library](https://www.crossway.org/customer/library/detail/esv-classic-reference-bible-ebook/).

The intended one-time-per-device setup is: **sign in or create a Crossway account → get the free ESV Classic Reference Bible ebook → open the Crossway library → download the EPUB file → in Steward Settings choose ESV → Import EPUB/PDF/JSON and select that EPUB**. Only the supported EPUB edition with the recognizable `bNN.xx.*.text.xhtml` book layout and `hNNCCCVVV` verse anchors is automatically mapped. When the status confirms **ESV automatic navigation ready**, both **Quick Bible** and **Worship → Private/Family → Read Bible** open directly to the requested book/chapter or exact verse range from the imported local file. Automatic passage progress remains attached to the user's reading plan and is only marked complete by the user. The file itself is never uploaded to Firestore or redistributed to public guests; it must be imported again on each separate device. Importing the same EPUB under Books does not configure it as a Bible translation.

**Honest limitations:** No Crossway login or purchase is performed by Steward. A Crossway account is needed to acquire the publisher's file. Crossway may change its price or checkout process. Different EPUB layouts and DRM-protected files may not map and will continue to open in the general EPUB reader. The file recognizer verifies the known book and anchor structure; it is not a guarantee that every third-party variant will behave identically without testing.

## Guided Private and Family Worship + public outline sharing

**Private Worship:** Open Worship → Private or use the Private button on Today. Read the queued Bible passage, open a reader-specific Day/Night toggle without closing, and optionally use the side note pane on desktop or an unfolded Fold to record original observations. Tapping a verse **number** inserts that verse reference into the private passage note; note text is saved with the Scripture plan. A simple optional Observe / Understand / Connect / Apply question guide encourages personal interpretation before consulting outside study resources, which are only available in a separate optional Study Further prompt. Mark a passage read deliberately and use the immediate Undo if tapped by mistake. Prayer requests appear below the study, and Finish returns to Today. The Quick Bible button in the main navigation opens free Bible browsing without changing planned passage completion.

**Family Worship preparation:** Worship → Family → Prepare session. Choose a hymn, the passage to teach, an optional private explanation, approved discussion questions, a Baptist Catechism question, and an optional private prayer cue. Preparing does not auto-complete the passage or send personal notes to another account. This preparation stays under the owner's signed-in worship data, tied to the passage and plan. The last prepared passage and the selected hymn/question remain available across refreshes until the owner changes the selection or finishes teaching it.

**Family Worship presentation:** Choose Begin family worship and follow the calm five-step preset **Hymn → Word → Questions → Catechism → Prayer**, with Previous/Next actions. Within Hymn and Catechism, browse multiple selections and explicitly mark practiced today for any item; the app tracks the number of distinct dates practiced and offers Undo, without counting taps, views, or choosing a hymn as practice. Catechism memorization/learning progress stays separate. Only the leader can access the optional explanation and private prayer cue through collapsed details in the local signed-in view. Finishing family worship asks for deliberate confirmation before recording the taught passage and returning to Today.

**Public share reader improvements:** The public card now offers a prominent hymn-resource action. When the host provided a custom HTTPS hymn link, guests can open that site; otherwise the action opens a hymn-title search on the existing Hymnary resource. Lyrics are not stored automatically in Steward. The Word card renders the actual passage as a verse-numbered quotation from the **public-domain Berean Standard Bible (BSB)**, fetched on demand from the public Bible packs already shipped with Steward. It explicitly identifies the BSB even if the leader's private reader is ESV or another translation; personally imported translations are never copied into public links. Full chapter references (Genesis 1) and specific verse ranges (Mark 1:1–8) are supported. The host share preview shows the quotation as well. Optional sections now receive consecutive visible numbers, so omitting Questions no longer leaves a gap. Older share links gain both features automatically; content remains a metadata-only URL snapshot, so previously described forwarding/revocation limits still apply. The Bible source requires the public site or cached public asset pack to be accessible, and provides a fallback message when unavailable.

**Public family worship snapshot:** Choose Share public view to inspect the exact public outline before copying. Its link opens **without a Steward account or any sign-in**, including on devices that have never installed Steward. The stateless URL fragment includes **only** deliberately approved hymn title/author/tune, the Scripture reference, leader-authored questions, and the catechism question/answer. No private exhortation, preparation research, note text, prayer requests, paid Bible text, or uploaded books are included. Guests can read the outline freely and see an optional Get Steward web-app invitation at the end. **This first-version public link cannot be revoked or updated after copying; anyone with the link may forward it.** Never include sensitive personal information in approved questions. A future server-backed share can add revocation if needed.

**Current doctrine and later sharing:** The present experience deliberately retains **Reformed Baptist 1689** defaults and historical **114-question Baptist Catechism**. Later optional profiles may introduce Presbyterian Westminster standards, Dutch Reformed Three Forms of Unity, dispensational views and other non-denominational user preferences without replacing current users' sources or settings. Likewise future book-study invitation pages should be public and readable without signing in, with a nonmandatory Get Steward action; an account should only be necessary for genuinely private group participation, permissions, RSVP or progress. This future feature needs separate secured group storage and membership rules; it is not part of the public family snapshot release.

**Compatibility:** Existing Bible plans, prayer logs, taught/read/prepared events, books, offline caches and Sunday corporate-only Today behavior are retained. These changes do not synchronize user-uploaded ebook file bytes between devices, implement a fully anchored EPUB/PDF/LBCF split-pane note engine, or provide public-group editing. Service-worker shell v14 includes these new local files; reopen while connected and verify on your actual phone before relying on offline access. GitHub test coverage checks privacy, safe public markup, practice-day uniqueness, theme switching, and preserved historical source editions.

## Steward discipleship modules: prayer, hymn, catechism, confession, presence

This release adds five optional, account-private modules without replacing Scripture plans, Today, Later or Books.

**Unified prayer (Worship → Private or Family):** Add people and requests once, with category, optional details and a **Private only** / **Also in family worship** visibility choice per record. A private request is never rendered in the Family view. The user can separately tap **Prayed privately today** or **Prayed with family today** and Undo each context. Requests stay active until intentionally answered or archived (both reversible); optional answered-prayer notes and **Follow up → Later** are included. No prayer data is shared with other accounts or sent to AI.

**Family hymn (Worship → Family):** Choose one hymn of the month from a small historic starter catalog or add your own hymn metadata. Select Introduced, Learning, Comfortable or Review later. Steward never automatically changes the monthly choice. Publisher lyrics, modern arrangements, recordings and scores are not bundled; the app links to externally licensed searches or a user-supplied lawful source.

**Baptist Catechism (Worship → Family):** Practice one question at a time from the **bundled historical 1695 Baptist Catechism, 114 questions**. Reveal the exact historical answer and Scripture proof references on request. Mark New, Learning, Can recite or Review later, keep an original parent-authored explanation and navigate to the next or a suggested due-for-review question. Suggested spaced reviews are gentle, never mandatory. Do not mix this edition with 118-question alternatives.

**1689 London Baptist Confession (Worship → Private):** Study the 32 sourced historical chapters at your own pace. Open paragraphs when needed, bookmark a specific paragraph, save personal notes and choose Not started, Reading, Studied or Review later. No daily quotas; the notes are private to the signed-in user's account.

**Family presence (Today, weekdays):** One curated idea for spouse, older child, younger child or family. Choose **Try another**, **Save for Later** or **Mark done today / Undo**. Suggestions are optional, offline-capable and do not appear in Sunday's corporate-worship-only Today view.

Under **Settings → Worship sections**, toggle these modules individually without losing saved history. All personal records are validated and bounded before being stored in Steward's existing owner-private cloud document. Existing sync still uses a single Firestore document and may conflict under simultaneous multi-device edits. Export backups and check the experience on your actual Fold 7; no destructive migration or Firestore rule change is part of this release.

### Next: invitation-driven book study (designed, not launched)

A host will be able to publish an invitation to a book study. A link should first display a **public, intentionally shareable preview** of the book's title/author/edition, host-approved description, reading cadence, upcoming session dates and meeting details chosen for publication. People can inspect this preview without registering. The prominent action is **Join Steward to participate**, followed by Google sign-in, acceptance of the specific invitation and private member access. Existing Steward accounts skip the generic signup step and proceed to accept. Hosts control membership, revocation and whether members can share another invitation link. Attendees may later schedule book-study meetings with optional RSVP and calendar files.

Security is essential: public previews must never contain prayer notes, family information, private member records, personal EPUB/PDF bytes or paid Bible translations. Members acquire/import their own lawful copies unless a verified sharing license permits redistribution. Invitation tokens must be unpredictable/revocable; access requires group-scoped Firestore rules, explicit invitation acceptance and secure role checks. This sharing feature is **future scope** until a safe backend and privacy review are implemented.

## Personal ESV EPUB: automatic navigation from the Bible reading plan

If you already acquired the **Crossway ESV Classic Reference Bible EPUB** and are permitted to keep a local app copy, you no longer have to scroll through its table of contents or manually find each passage. Go to **Settings → Bible translation → ESV**, and import the DRM-free EPUB. Steward detects the Crossway book/chapter/verse anchor structure locally, then on **Worship → Private / Family → Read Bible** it opens the exact assigned passage automatically. When a reading is a specific verse range, only those verses appear. For chapter-sized readings, the entire chapter opens. The 66-book Bible navigator stays available for optional browsing.

**Already imported this ESV EPUB?** Refresh Steward while online; the app automatically checks and indexes the existing device-local import the next time you open ESV. No second upload is required as long as the original file is still stored on that device. The ESV text and EPUB remain in IndexedDB on that device; only a small publisher-layout descriptor is stored with the file. Nothing is uploaded to GitHub, Firestore, Claude, or other users.

The imported edition must contain the publisher's supported canonical `bNN.xx.Book.text.xhtml` and `hNNCCCVVV` verse anchors. The known ESV Classic Reference EPUB has this structure, but other Crossway, NASB, LSB or differently formatted EPUB editions may not. Such files still open in the general EPUB reader and display an honest compatibility message, rather than pretending to know their verses. The reader retains deliberate completion: navigating or scrolling **does not automatically mark the Bible passage as read**. If a public PWA cache was previously installed, updating the service worker may require a connected reopen.

This Bible-specific feature is different from the **Books → Claude reading-plan flow** below, which creates schedules for ordinary nonfiction/fiction EPUBs. Your existing Book reading schedule and progress are not changed by importing a personal ESV Bible.

## Automatic EPUB-to-Claude reading plans (one-time setup)

**Updated workflow:** In **Books**, choose **Upload EPUB**. Steward creates the book, reads the EPUB structure locally, extracts the chapter headings and approximate word counts, and groups the actual EPUB contents into stable, numbered reading units. It shows a fully prepared **Copy for Claude** prompt using those verified units. Nothing is automatically sent to Claude, and the prompt does not contain the book's full copyrighted text. Copy it into Claude, copy the JSON response, paste it **once** under the book's AI reading plan, select Preview, and explicitly Confirm. You do **not** need to invent print page numbers, identify EPUB spine files, or map each session by hand.

The Claude prompt requests `schemaVersion: 3`, the exact `outlineId`, and ordered inclusive `unitStart`/`unitEnd` ranges. Steward rejects invalid, overlapping, out-of-order or out-of-edition assignments. It warns about uncovered reading units and never auto-marks any session complete. Once confirmed, the app schedules weekdays, shows only the due/current reading on **Today**, and opens only the exact selected portion when reading. It preserves a percent and scroll/reading-unit bookmark for next-day continuation.

For previously imported EPUBs, use the existing book's **Prepare and copy prompt for Claude** button: Steward analyzes the saved local file when necessary and needs no re-upload if that file still exists on the device. The book file bytes and analyzed unit outline stay in device-local IndexedDB. Only the chosen session IDs/ranges and user reading progress sync; the exact same EPUB edition must be available on each device for the automated reader to reopen the correct segments.

Existing physical-book plans, PDF page plans and older manually mapped EPUB plans still work; their data is not deleted. Some highly unusual EPUBs (DRM, malformed chapters, no extractable text, or over 700 independent reading units) cannot be automatically planned and will display an explanation. EPUB content isn't copied to Claude; Claude's decisions are based on the extracted headings, verified unit ordering and approximate word counts rather than automatically reading the full book text. If you choose to upload the actual book to Claude separately, that is your own action and may be subject to publisher terms.

Regression checks: `node test/epub-auto-plan.cjs`, plus existing `test/books.cjs`, `test/scheduled-reading.cjs`, `test/reader-focus.cjs`. Real-device EPUB compatibility still requires testing. Git commits are separate and reversible.

## Focused book reading on Today

The Books tab now configures a book **once** with a start date, selected reading weekdays, and either manual sessions or an AI-generated reading plan. A session is assigned the next selected weekday. The **Today** screen shows only the earliest scheduled, unfinished session for each book (including carryover from earlier days). Completing a reading removes it from Today until another session is due. Sunday stays free of scheduled book targets to preserve the corporate-worship-only Today experience; optional reading remains available in Books.

Tap **Continue this reading** on Today to go to the corresponding book in Books; if a local EPUB/PDF file is available the focused reader opens automatically. Physical books open their page tracker. A per-session progress bar, saved page or EPUB section/scroll position, and explicit **Finished** action let you stop and resume the same planned reading another day. Reading progress is not automatically marked complete by opening or scrolling.

The AI prompt has been updated to produce `schemaVersion: 2` ordered sessions with verified chapter/page ranges and optional `epubStart` / `epubEnd` mappings. It is a copyable prompt, not an automatic AI request. You can import older `schemaVersion: 1` plans too. When EPUB sections or PDF pages are not mapped, the reader offers a one-time setup, or the Books tab provides **Match PDF pages or EPUB sections** to configure all sessions at once. Do not invent section indexes or page ranges.

The digital **reader** defaults to the **assigned** chapter(s) or page range, with clear progress feedback, a responsive reading column, comfortable serif typography, preserved emphasis, and A− / A+ size controls. Its **Day / Night** button persists a device preference independent of the new quick **light/dark** toggle in the application's top bar. For PDFs we use the browser's built-in viewer anchored to the selected page, so the app's controls stay within the assigned page range, but the browser's own PDF navigation may still expose the rest of the file. EPUB chapter navigation is restricted to the mapped assigned sections. If a user opens a licensed Bible EPUB/PDF without a personal-book session, its existing general reader behavior remains available.

Implementation is additive to existing books and their completed history. Uploaded EPUB/PDF bytes are still device-only in IndexedDB, while session metadata and partial progress sync to the authenticated account through the existing Firestore state. The existing monolithic Firestore document can still have last-write-wins conflicts: avoid simultaneous multi-device edits. Verify offline resume on a phone; browser storage eviction remains possible. No licensed book bytes are sent to AI, shared to invitees, or put in GitHub.

Manual QA: add a physical book with Tue/Thu schedule; create three sessions; verify Today appears Tue, remains Wed until complete, disappears until Thu; undo completion; test Sunday; add EPUB and map one or more sections; scroll midway, close and resume after reload; add PDF and map pages, switch day/night and app theme, export/restore a backup; verify that private book file bytes do not sync between devices. Run `node test/scheduled-reading.cjs` and `node test/reader-focus.cjs` for automated regression coverage.

## New worship and reading features (phases 1 through 5)

This release includes Bible plan customization and a private personal-book library. The legacy curated **64-passage Mark plan remains available**, including previously recorded read/prepare/teach dates and notes.

**Phase 1: Whole-Bible reading plans.** Worship → Private/Family → Change reading plan opens Settings. Create a whole-Bible plan (all 66 books and 1,189 chapters), a one-book plan or a custom book-order plan, with a starting chapter and optional days-per-week preference. Plans advance by chapter, not date; explicit read/teach confirmation and Undo are preserved. Individual plans keep private read, prepared, family taught and notes separately. Unfinished reading remains next, and Sunday does not impose new obligations. Full custom verse-span scheduling is not yet implemented.

**Phase 2: Eight Bible translations.** ESV, LSB, NASB 1995, NASB 2020, CSB, NKJV, BSB and WEB Updated are selectable; they have different availability badges. The six copyrighted editions link to lawful online readers and cannot be automatically downloaded by Steward. The BSB is built in offline.

**Phase 3: WEB Updated offline pack.** Settings → Bible translation → Save WEB Updated offline downloads the verified 66-book Protestant subset of the publisher's `engwebu` public-domain text. It is built from eBible.org's official USFX edition during deployment and is not pre-cached (to avoid unnecessary storage). It is versioned by source SHA-256 in `assets/bibles/webu-manifest.json`. If offline WEB is not installed, use the BSB fallback. WEB has 31,098 nonempty verse entries in this edition. Source: https://ebible.org/Scriptures/details.php?id=engwebu .

**Phase 4A: Physical books.** A new Books tab lets you register printed books, keep a current session/page, mark and undo completed readings, add notes and build a plan manually. **Copy AI reading-plan prompt** does not call AI; paste the result or upload .json/.txt/.md, review and explicitly confirm before replacing the plan. Reimport saves old completion history and keeps matched sessions' checkmarks. No automatic skips, streaks or mandatory pace.

**Phase 4B: Personal EPUB/PDF reader.** In Books, upload an authorized DRM-free EPUB (reflowed chapter text) or PDF (embedded browser view where supported, with open-in-browser fallback). Files are stored in IndexedDB **only on the current device**, never in the GitHub repository or Firestore. Reading position and book metadata can sync through the existing account data. Large files have size limits; some browsers do not support EPUB raw-deflate decompression or embedded PDFs. Steward sanitizes EPUB markup and never loads active scripts or remote media. Keep your own copy: browsers can evict offline files.

**Phase 5: Owned Bible files.** After choosing ESV, LSB, NASB 1995/2020, CSB or NKJV, you can import an authorized EPUB/PDF (up to 40 MB) and read it inside the same offline reader. Imported EPUB/PDF contents are **not automatically verse-mapped**, and reading them does not auto-complete Scripture plans. Structured JSON imports remain supported for personally licensed book/chapter/verse data. The app does not break DRM, redistribute files to invitees or claim that a purchased file is necessarily exportable.

**After phase 5:** Invitation-based book/plan sharing belongs to Phase 6 and is not yet implemented. Uploaded copyrighted book files must not be shared automatically. The current Firestore single-document synchronization still uses last-write-wins; avoid simultaneous changes from different devices and export regular backups.

### Verification and rollback

PR verification runs the existing smoke, BSB, shift and reader checks plus the 66-book plan tests, AI-plan parser checks and publisher-source WEB validation. The GitHub Pages production deployment repeats the core tests before publication. Real-device offline storage, long EPUB/PDF files and cross-device conflict behavior still need hands-on acceptance checks.

Every feature phase was implemented in **separately labeled Git commits** (`Phase 1` through `Phase 5`) on the feature branch. For rollback, prefer GitHub's **Revert pull request** option for the complete release. For surgical reversions, revert commit groups in reverse dependency order (5 → 4B → 4A → 3 → 2 → 1); do not revert an earlier phase while later dependent modules remain active. Preserve JSON backups and current Firestore data before any rollback. No destructive migration or Firebase security-rule change is part of this release.

## Live site

After GitHub Pages has been enabled under **Settings → Pages → Source: GitHub Actions**:

https://edwardfelicia.github.io/steward/

The workflow in `.github/workflows/deploy-pages.yml` publishes updates from `main`.

## Original v1.1 features retained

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
