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


## v43 faster preparation, compact audio and private Drive pilot (supersedes earlier local-only limits)

**Faster whole books:** start whole-book preparation and open the app-wide Audio preparation panel. Automatic chooses up to two independent local CPU models on well-provisioned desktop browsers. Reliable keeps one model. Faster CPU explicitly requests two on a compatible device; return to Reliable if memory pressure, heat, battery drain or throttling make it worse. Graphics uses one worker. Segments are saved in original order; completed checkpoints stay usable and playback takes priority. A parallel inference failure retries with one worker. No fixed speedup or locked/closed-app processing is promised.

**Smaller files:** under the reader gear > Saved audio, enable Compact saved narration when supported. New saved audio may use 48 kbps Opus in Ogg; this is lossy and optional, not a faster Kokoro model. WAV recordings and earlier transfers still work. Unsupported/failed encoders keep WAV; the same conservative uncompressed storage preflight is used. Existing recordings are never automatically recompressed or deleted. The full Chrome synthetic sample saved 15,086 bytes instead of 102,622 (about 85% reduction) with native decode/play and matching duration. Actual book sizes and listening quality vary. Receiving devices need a browser that plays Ogg Opus; use WAV on incompatible devices.

**Drive connection and activation:** in gear > Saved audio > Private Google Drive archives (pilot), sign in to Steward with the same Google account and unlock private sync. Choose Connect & test Drive. Confirm the narrow drive.file access and a tiny encrypted synthetic file upload/download/authentication/trash test. This sends no book or narration in the test. The test must succeed before the session is connected. The app never grants itself access without Google consent. The project owner reported enabling Google Drive API; the OAuth consent setup and live account still need to be verified through this button. If permission is denied, configure the Drive file scope in Google Auth Platform > Data Access, verify the existing Firebase OAuth client and consent audience, then retry in a normal Chrome tab. No Firebase billing or bucket change is needed.

**Desktop archive:** after the test passes, separately opt in to Automatically archive saved narration to my Drive. Existing saved portions and newly completed portions are encrypted and uploaded while connected and visible. The queue checks quota where Google reports it, skips matching archive names without overwriting, verifies new upload checksums and keeps local copies. A discovered archive is not proof of a verified backup. A connection interruption pauses or retries whole portions; no cross-reload byte resume or closed-app upload guarantee. The Google access token is kept in memory; reconnect and repeat the synthetic test when reopening or when authorization expires. Concurrent uploads from two devices can produce duplicates. Drive filenames and app properties expose opaque source/voice fingerprints, sizes and timing, not titles/text; archive payloads use the unlocked private-sync key with authenticated account/source binding. No audio bytes are stored in Firestore. Only unshared files owned by the current Drive account and marked as Steward archives are used. No original book/Bible files are uploaded by this feature.

**Receiving device:** connect with the same account and recovery key, attach the matching original EPUB or Bible source, then choose the matching Kokoro voice if needed. Local Audio ready takes precedence. Drive audio available indicates a matching archive in the connected catalog, not local readiness. Listen fetches, decrypts, validates and caches matching audio before considering generation. Download this reading in the Drive panel saves it without playback for offline use. The current source is still required; a new device cannot restore an EPUB from a narration archive. An active connection is required for a cloud download. Ordinary local listening remains available if you disconnect Drive; do not regenerate a missing archive merely because a network request failed.

**Cleanup:** after real 100% reading completion, choose whether to delete local narration; cloud copies, if any, remain. Check archive coverage before deleting the only copy. Cloud Trash is an explicit current-reading action and disables auto-archiving to avoid immediate recreation. It does not erase local audio, progress or source files. Google controls Trash retention and quota. Deleting your Steward account does not remove Drive archives; restore/export wanted recordings or remove archives separately before account deletion because a recreated account may have a different UID and be unable to decrypt them. Original source file synchronization and general Drive picker remain separate from this pilot. No independent signed-in Google or physical Fold 7 test is claimed by synthetic CI.

See NARRATION-NEXT.md for implementation, test boundaries and known limitations.


## v44 original book file archives

The separate original-book archive pilot uses the same verified private Drive connection. In Books > Your offline book file > Private Google Drive book files, explicitly back up older local EPUB/PDF attachments and optionally enable automatic backups of new signed-in and previously verified files. On another updated device, open the synced reading to fetch the exact missing book before using the existing narration restore. Book and audio archive consent, storage, and cleanup are separate. See [Book Drive guide](BOOK-DRIVE.md). Imported Bible files remain local.

## v1.3.1 download and save reliability

Use Saved audio > Prepare & save on this device for the current reading. The app checks the exact reading, available storage and any existing recording before preparing. Follow percentage and stored size in the reader or the generic Activity task. Keep Steward and the reading visible during generation. If interrupted, Retry save can reuse temporary segments while still in the same reading; closing/reloading is not a promise of persistent partial progress. Completed saves are read back and validated before reporting success. Verify saved narration checks the stored matching recording without generating it again. Export starts a browser download; check Downloads or Files rather than treating the click as proof that the OS saved a file. Whole-book tasks retain their separate resumable checkpoints. Official ESV online streaming has no new offline download path. Public WEB Updated packs use a dedicated cache, with migration from the selected older shell before applying a release. Voice repair declined before confirmation preserves installed voices; completed verified files can be reused after interrupted downloads.
