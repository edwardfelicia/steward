# EPUB reading plans: automatic first, AI optional

## What the reader does

1. Open **Books**, choose **Upload EPUB** and select a lawfully acquired DRM-free EPUB.
2. Steward examines the EPUB on this browser/device: the publication spine, chapter headings, approximate word counts and the publisher's EPUB 3 navigation or EPUB 2 NCX table of contents (when present).
3. When there is reliable chapter structure, Steward proposes **balanced daily sessions** automatically, grouping short consecutive chapters and keeping discussion questions inside the chapter. It aims for about 1,750 words/session, normally 800–2,500, and only splits exceptionally long chapters at verified reading-unit boundaries. Clearly identified cover/title/copyright/contents/dedication/advertisement-style front/back matter is omitted, not guessed from the size of an unnamed section.
4. Review the proposed plan and choose **Confirm and update plan**. Nothing is replaced before that confirmation. Existing completion marks are retained only when a session's text boundaries, label and outline ID still match; previous completed readings are preserved in history.
5. Reading days, start date and the **Today** schedule come from Steward's existing book settings. The reader opens only the assigned EPUB units, keeps reading progress, and does not automatically mark a session complete.

**No Claude, ChatGPT, copied prompt, pasted JSON, print page number or manual EPUB-section matching is needed** when the EPUB supplies usable structure.

## Optional custom planning

The Books panel still provides **Optional: custom AI prompt**. Choose it if you want a different pace, the EPUB's chapter structure is poor/absent, or the automatic proposal isn't a good fit. The revised prompt contains only the verified outline (headings, words, unit indices, safe publisher metadata), not book paragraphs. It explicitly instructs the AI to combine short consecutive chapters, keep their questions together, avoid unverified omissions and cover all substantive units. Paste the resulting schemaVersion 3 JSON and preview before applying.

## How exclusions work

- Only reliably identified non-reading sections are excluded: filenames or navigation labels such as `cover.xhtml`, `copyright.xhtml`, `contents.xhtml`, `dedication.xhtml`, `about-the-author.xhtml` and `also-by-*.xhtml`.
- An unknown `EPUB section 3` is **not** automatically classified as copyright or skipped. When metadata cannot prove its role, it is included.
- Introduction, foreword and preface are normal reading material, even when short.
- Part heading units are attached to the first actual chapter in that part when possible.
- The planner preserves an EPUB section's units together, including discussion questions. Unusually long chapters can be broken into verified unit ranges, never imaginary pages.
- A plan is not generated silently from an EPUB lacking chapter/title structure; the AI fallback is available.

## Example from a verified structural outline (no passages)

The EPUB *Enough in Christ* has a usable publisher TOC, an introduction, 12 chapters in four parts, separate question blocks, and 37 reading units. Based only on its verified structural outline, the proposed automatic sessions are:

| Session | Inclusive unit range | Approximate words |
| --- | --- | ---: |
| 1 | 5–9 | 1,457 |
| 2 | 10–13 | 2,024 |
| 3 | 14–18 | 1,909 |
| 4 | 19–23 | 1,895 |
| 5 | 24–27 | 1,747 |
| 6 | 28–32 | 1,647 |
| 7 | 33–35 | 1,220 |

Only units 1–4 and 36–37 are excluded, based on verified title/copyright/dedication/contents and author/bibliography metadata. Questions within chapters are not separated. There are no chapter excerpts, copied copyrighted paragraphs or page ranges.

## Privacy, compatibility, and edge cases

- EPUB **bytes** and extracted text stay on the device. Neither automatic planning nor normal EPUB analysis uploads the book to Firebase or an AI service.
- Only the selected plan's headings, unit indices and reading progress sync when the user has enabled cloud sync, as they already do in v35.
- The stable `outline-v1-...` fingerprint is unchanged. Existing EPUB reading plans and offline files remain valid; older locally cached outlines are reanalyzed only to add structural metadata when requested.
- EPUBs with unreliable structure, DRM protection, unavailable local file or unsupported decompression may need the optional prompt, reupload or a supported DRM-free edition.
- A publisher TOC can be missing or inaccurate; always review the proposal before confirming.
- Personal document/EPUB bytes are never committed into the application repository.

## Acceptance

Run `node test/epub-auto-plan.cjs` and all regular GitHub browser/security checks. For installed PWAs, reopen online once after deployment to receive the updated reader scripts and service worker, then test offline reading. Do not clear browser storage as a troubleshooting shortcut because private local books and other app data may be lost.
