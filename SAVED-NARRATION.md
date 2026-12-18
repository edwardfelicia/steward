# Saved narration in Steward v40

## Prepare once, keep the audio

Open the exact Bible passage or EPUB portion you want, then choose **gear > Voice & playback > Prepare & save on this device**. Confirm local storage and lawful personal use. Keep the reading open while it prepares. It never starts playback automatically and never marks a reading complete. You can cancel.

When **Audio ready** appears for the selected voice, ordinary **Listen** loads saved audio instead of running Kokoro. This survives leaving the reader and reloading Steward. First-time generation is still required for unsaved text. Disk reads and integrity checking are not an instant-play guarantee, but they do not synthesize the text again.

Only the currently displayed or planned passage/EPUB portion is saved. A scheduled book session can contain several portions. Its **Saved audio: N portions** indicator is not a claim that the entire session or book is narrated. Whole-book or next-three-session batch generation is not included.

Michael remains the automatic American male recommendation. Explicit voice selections take precedence. Saved recordings are specific to their voice; speed and volume can change during playback without regenerating them.

## Desktop to phone

1. On the computer, open the reading, select the desired voice, and **Prepare & save on this device**.
2. Choose **Export saved narration**. Confirm the private export and keep the `.steward-audio` file.
3. Transfer that file privately using your own chosen file-transfer method. Steward does not automatically upload it or send it to Google Drive.
4. On the phone, open the same Bible translation and passage scope, or the same EPUB file/reading-plan session/portion. Choose **Import narration file**, select the exported file, and confirm.
5. Press **Listen**. A saved recording can play without downloading the natural-voice model to that phone.

The original book or Bible text must still be available in the reader. Narration files do not replace EPUB/Bible imports. Source identity, normalized text, voice, format version, segment layout, WAV structure, sizes and SHA-256 hashes are checked before import. Mismatched editions, passages, altered data and unsupported files are rejected. Use the same EPUB filename and existing synced reading-plan session on both devices; unrelated session IDs deliberately do not match. The hashes establish consistency, not publisher authenticity.

This imports Steward narration packages, not arbitrary MP3/audiobook files. Direct Google Drive browsing and cloud-file synchronization remain separate pending features. The operating system may offer a cloud provider in its normal file chooser, but Steward does not configure or guarantee that provider.

## Storage and privacy

Saving is opt-in per reading. Ordinary Listen or Prepare remains temporary. Saved audio uses a separate local IndexedDB database and never enters Firestore, plan backups, analytics, prompts or the voice-model cache. Transfer files include speech and its matching metadata, not source text, account IDs, prayers or notes. Audio itself reveals the narrated content. Keep copyrighted narration private and use only lawful source copies; no DRM bypass or public sharing is provided.

**Saved audio is not encrypted by private sync.** Use a trusted browser profile. Account-scoped catalogs are hidden when signed out or using another account, not a cryptographic barrier to someone controlling the device. On startup, a previously signed-in library waits for the app to restore that account; if authentication cannot initialize offline, reopen online first. Guest recordings remain separate and are not silently assigned to a signed-in user. Signing back into the same account exposes its own recordings. Account deletion removes that account's saved audio on this device; copies exported or stored on other devices are not remotely erased.

The default saved-audio allowance is **256 MiB**, adjustable to **128 or 512 MiB** under **Saved audio on this device**. Each reading is bounded to 3,600 words and 64 MiB, with at most 40 saved readings per account. The size allowance covers saved narration across accounts on the device; other accounts' titles remain hidden. Reaching a limit does not evict older recordings automatically. Explicitly delete audio or increase the limit. Lowering a limit leaves existing recordings intact but can block additional saves.

Browser storage limits are separate and can be smaller. Failed writes preserve earlier recordings. Steward requests persistent storage on an explicit save; the browser may decline. Export important audio because clearing site data or browser eviction can remove it. **Delete audio** removes only the selected saved narration, never the source book, Bible, progress, notes or voice pack. A currently loaded in-memory playback can remain until leaving the reading.

## Limits and verification

Saved playback avoids repeated synthesis. It does not remove first-time generation, introduce background/lock-screen playback, or promise audible quality/latency on a physical Fold 7. Keep preparing in the visible app. PDFs are not newly supported.

Tests cover strict WAV/package validation, no automatic persistence, save/reopen/reload reuse, source mismatch and corruption rejection, private export/import, fresh-device playback without model inference, account isolation, cancellation and deletion. Browser coverage is run in CI where available; final release notes state actual results, rather than treating test code as a passed run.

Technical references: [Web storage](https://web.dev/articles/storage-for-the-web), [Persistent storage](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist).


## v41 whole-book preparation and cleanup

Open a locally attached EPUB from Books, choose **Audio settings**, or open the reader gear and select **Saved audio**. Choose **Prepare whole book**. Steward scans all supported readable EPUB spine sections, including readable front/back matter, using the current consistent chapter or automatic-unit layout. It estimates additional PCM audio and compares the estimate with app and browser allowance before confirmation. Large or unsupported sections are reported rather than silently omitted. For lengthy chapters use the automatic unit plan; mixed layouts are not supported for whole-book preparation. Existing v40 saved audio remains usable, and new book recordings use edition/content-bound identifiers independent of session IDs.

Keep Steward visible. Pause, Resume and Cancel retain completed verified portions. Leaving the reader, hiding the app, changing voice/engine, starting playback or changing accounts interrupts work. Resume scans again and verifies matching saved portions before synthesizing missing ones; it does not promise work while the app is closed. Whole-book ready means the current scan verified all readable portions for the chosen voice. Saving or listening never marks reading finished. Ordinary playback continues per displayed portion, not as an auto-advancing audiobook. Transfers remain per portion. No PDF extraction or Drive sync is added.

The default allowance remains 256 MiB; 128/512 MiB and 1/2/4 GiB choices are available, up to 2,000 saved portions per account and the existing 64 MiB/3,600-word/500-segment per-portion limits. PCM audio may consume substantial space (a rough estimate is 16 kB per word at 180 wpm). Browser quota and actual generated sizes can be different. No existing recordings are evicted automatically; if space runs out, completed portions stay.

When you explicitly mark the final planned reading finished, Steward checks that all substantive EPUB units are covered by completed sessions. A partial or unverified plan does not trigger the whole-book cleanup prompt. The prompt offers Delete narration, Keep narration and Not now; only confirmed deletion removes the current account/device's matching book audio, including voice variants. A manual Manage saved audio action in Books is available even after completion. Source EPUB, notes, progress, other books' recordings, downloaded voice models and exported files are untouched. Audio remains opt-in, local and not encrypted by private sync. No automatic deletion.


## v42 app-wide preparation queue (supersedes v41 reader-close behavior)

After confirming whole-book preparation, close the reader or move to another Steward screen. The app-wide Audio preparation manager has Pause, Resume, Cancel, Minimize, and an optional Keep screen awake setting. Multiple books are processed sequentially. The queue binds each task to the current account, exact attached EPUB, layout, voice and performance setting. Confirmed queued work is restored automatically when Steward reopens, the account is restored and the voice pack is available. A manually paused or failed task stays paused until Resume. Playback takes priority; the preparation worker is separate from reader resets and releases when yielding. A web lock prevents parallel queue workers in multiple tabs; supported browsers are required for whole-book tasks. No background work is promised when the browser suspends/terminates the page or the device is locked. Wake lock is best effort only when visible.

Each completed segment is saved in a separate local preparation checkpoint, with source/layout/voice and WAV hash verification. A complete portion is atomically promoted to the saved audio library. Partial checkpoints count toward the same storage allowance. Cancel discards that task's unfinished checkpoints but retains completed portions; deleting a book's saved narration cancels its tasks and removes unfinished checkpoints too. Replacing/removing the attached file pauses its queue. Account deletion purges local task/checkpoint data alongside saved narration. No audio or text enters cloud sync. Existing saved recordings, imported books, voice packs and reading progress are preserved.
