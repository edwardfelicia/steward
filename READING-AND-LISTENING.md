# Reading and listening in Steward v39

## Start listening

Open a Bible passage or an imported DRM-free EPUB section, then choose **Listen**. The control becomes Pause / Resume. **Stop** (inside the gear) preserves the listening place; **Restart passage** starts again. Listening never marks a passage read, a book session finished, or a worship task completed.

In **gear > Voice & playback**, choose **Download natural voices** for the recommended experience. The confirmation shows the exact download size: this release is approximately 142 MB. Use Wi-Fi and allow sufficient device storage. Nothing large downloads merely because you open Steward.

After installation, **Kokoro Michael (American English, male)** is the automatic recommendation. The pack includes 20 US and 8 UK voices. Michael is a recommendation, not a claim of an objectively best voice; use **Preview voice** to compare. The preview uses a fixed original sentence, not your book text.

Before installation, Steward prefers an available local US voice whose name indicates Natural/Neural, then Enhanced/Premium, then a device default. These names are a selection heuristic, not an audio-quality measurement. A voice you explicitly choose takes precedence over automatic selection.

## Voices and playback controls

Filter US, UK, Australia, Canada, Ireland, New Zealand, South Africa, all English, or all installed languages; search voice names. Filtering narrows the menu; choosing a voice changes playback. Australian and other accents outside the Kokoro US/UK pack depend on installed system voices exposed by your browser. Steward offers only system voices reported as on-device (`localService === true`), with no silent online-voice fallback. It does not promise hundreds of voices on every device.

Natural, Calm, Clear study and Brisk presets adjust speed and paragraph pauses, plus pitch on supported system voices. Custom controls offer speed 0.5-2.5x, pitch 0.5-1.5 for system voices, volume and a pause of 0-1,200 ms between verses or paragraphs. These are pacing presets, not generative emotions or actor styles. Kokoro preserves its original pitch, so that control is disabled for natural voices. Some system engines also ignore pitch or volume.

Back/forward skips can be 5, 10 or 15 seconds, with 10 seconds the default. Natural narration uses actual generated-audio time when the target is prepared. An unprepared target is explained instead of falsely claiming an exact seek. System voices retain approximate word-based jumps. There is also a listening-position slider, previous/next verse or paragraph, selected-text narration, optional highlighting, a device-local listening bookmark and a 5/10/15/30/45/60-minute sleep timer.

For a Bible plan's highlighted passage, narration defaults to the planned verses. Choose **All displayed verses** explicitly for a wider reading. EPUB narration is limited to the displayed section or portion; it does not silently advance your plan. Open the next section and press Listen to continue.

## Reading appearance

Choose the **gear icon** in either reader, then **Appearance**. Text size ranges from 16-34 px. Choose book serif, clean sans-serif or a wider sans-serif. Adjust line height, paragraph spacing, letter/word spacing, margins and maximum text width. Left alignment is recommended on narrow screens; justification is optional. Bible text supports one verse per line or continuous text. EPUB paragraphs can be indented. Themes: Match Steward, Day, Warm paper, Sepia and Night.

Margins adapt to narrow screens. Preferences are saved locally and separately for Bible and books. **Reset appearance** affects only the current reader. **Use appearance in both readers** deliberately copies its settings. Existing quick size/theme controls use the same saved preferences. In the Bible, **Focus** reduces navigation clutter while reading. Advanced appearance and voice panels can be closed to return space to the text.

These controls affect Bible/EPUB text, not private notes or fixed-layout PDF text. PDFs retain their browser viewer's own zoom and accessibility controls. This release does not extract PDF text, use OCR, bypass DRM or claim PDF narration/reflow support.

## Privacy, storage and offline use

Kokoro synthesis runs in a worker on this device. Installation downloads public model/runtime assets from the Steward site and Hugging Face; it does not upload book text. The model revision, package versions and asset hashes are pinned. Downloads are SHA-256 checked and stored in a separate optional cache. Cancelled downloads can reuse already verified files when retried. **Remove voice pack** removes only this optional cache, not personal books, prayer notes, Bible imports or private-sync keys.

The inference worker allows only cached static-asset reads. There is no remote narration API, API key, usage billing or text upload in this feature. System-voice locality is reported by the operating system/browser; verify actual offline behavior on each device. Additional system voices can be installed through device text-to-speech/accessibility settings, followed by **Refresh voices** in Steward.

Voice preferences are device-wide; Bible and book appearance remain separate. Listening bookmarks contain non-secret hashes and numeric positions, not text, and are limited to 40 entries. Disabling remembered position or changing/resetting accounts clears them. Narration reads sanitized, currently available reader text, not prayers or notes. No Firestore schema, security rule, permission, metrics, encryption or pairing-flag changes are required.

## Timing and platform limits

System-voice skipping and incomplete-reading totals are estimates. Natural narration seeks within generated audio by actual media time; totals become measured once all segments have been generated. Word-level positions and highlighting within a spoken paragraph remain estimates. System word-boundary events improve pause position where available; resuming can repeat a few words without timing information. The active verse or paragraph is highlighted without automatic scrolling, avoiding unintended saved reading-progress changes.

Playback pauses when Steward is hidden or the screen locks, and stops when changing chapter, translation or source, leaving the reader, signing out or resetting the account. Background/lock-screen audio is not promised. One controller prevents overlapping Bible/book narration. Slower phones may pause between synthesized phrases; natural voice quality, latency and battery use vary by device.

## Verification and acceptance

Release-candidate automation passed code/data regressions, privacy-rule emulator checks, Chromium reader controls at 360/780/1280 px, an original synthetic EPUB and no automatic completion. A separate Chromium test generated playable audio using real Kokoro Heart (US) and Emma (UK), then verified the UK voice with a fresh worker while offline. These are functional tests, not human listening-quality scores or physical Fold 7 certification.

On the actual phone, compare Preview voices, read a short Bible and EPUB passage, and check Pause/Resume, skips, speed, offline playback and screen-lock interruption. Do not clear browser site data to update Steward: that may remove imported books and remembered private-sync keys.

Implementation: [PR #40](https://github.com/edwardfelicia/steward/pull/40). See [open-source notices](OPEN-SOURCE-NOTICES.md), [Kokoro model card](https://huggingface.co/hexgrad/Kokoro-82M), [voice catalogue](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), and [Web Speech specification](https://webaudio.github.io/web-speech-api/).

## v38 natural voice repair

v37 incorrectly assigned a Kokoro voice descriptor to the native browser speech-voice property. Real browsers reject that type before any inference starts, leaving a misleading playing state. v38 separates neural requests from native system utterances and catches voice-setup errors. The downloaded pack and all user files/preferences remain unchanged; do not redownload or clear site data for this repair.

The original voice-engine test bypassed the shared Listen-button path, and the UI test used a permissive speech stub. The replacement regression retains native SpeechSynthesisUtterance and exercises Bible Listen, EPUB Listen, Preview, pause/resume and offline replay under the normal browser autoplay policy. Real-device latency and audible quality still require on-device acceptance.

## Compact reader settings

The gear opens a separate settings sheet with Appearance and Voice & playback sections. Settings are closed when a reader opens and do not reduce the underlying text area. Done, Escape or a tap outside closes the sheet and returns focus to the gear. Voice selection, speed, margins, fonts and all existing preferences are preserved. Book/chapter navigation and a compact playback row remain visible. Translation selection is inside Appearance.


## v39 smoother listening and male default

Automatic now recommends **Kokoro Michael (US male)**. Kokoro does not publish a male version of Heart; Michael is a separate voice, not a claim of matching quality or identity. Explicit selections, including Heart, are kept. The existing 28-voice download already includes Michael, so no redownload is required.

**Listen now** prepares an initial buffer, then renders upcoming sentences while the current audio plays. Sentence-sized chunks can contain up to 680 characters; paragraph boundaries and all source words are retained. Look-ahead targets 30 seconds of audio, increasing to 45 on slower generation, and scales with listening speed. The initial target is 12 seconds (or the complete short passage). These describe audio held ready, not a guaranteed waiting time. Two preloaded media elements reduce handoff delays; this is not a promise of sample-perfect gapless playback on every browser. The user's paragraph-pause setting and natural punctuation pauses remain.

**Prepare this reading** lives under gear > Voice & playback. It generates the current displayed/planned reading without playing it. Progress and Cancel are available. When ready, tap Listen. Preparation is limited to 3,600 words (roughly 20 minutes at a typical pace) and 64 MiB of audio in memory. Select a smaller passage if it exceeds the limit. Normal streaming retains bounded recent audio and look-ahead instead of an entire audiobook. Prepared audio is not stored in the cloud, localStorage or IndexedDB; it is cleared on leaving the source, changing voice/engine, account reset, or closing/reloading the page. Pause and Stop retain it only while that reading remains active.

Pause/Resume keeps the actual audio position and does not generate the same speech again. Speed and volume changes reuse generated audio, with the media element's pitch-preservation enabled. Natural voices keep their original pitch; device-voice pitch remains an engine-dependent control. Changing voices or the performance engine invalidates the prepared audio. After reloading, listening bookmarks remain word-based and approximate, rather than retaining private audio.

**Performance** defaults to Reliable CPU. Try graphics acceleration is experimental: it probes for WebGPU, attempts the already downloaded q8 model, and falls back to CPU on initialization or generation failure. It neither changes your voice nor downloads a new model. Local generation speed is compared with audio duration. When it is slower than playback, use Prepare this reading or explicitly choose a device voice; finite buffering cannot sustain slower-than-real-time generation forever. No benchmark or book text is transmitted. The model worker stays warm during use, then releases itself after 90 seconds with no synthesis requests. Real-phone GPU support, latency, sound quality, battery behavior and hidden-screen playback are not certified by browser automation.

**Follow narrated text** is optional and off by default. It scrolls only the active reader to the highlighted paragraph/verse. Manual touch, wheel or keyboard interaction pauses following; Resume following text is inside the gear. Programmatic narration scrolls do not advance reading-plan progress or overwrite the manually saved Bible place. Listening still never completes a reading task.

The main player is Back / Listen or Pause / Forward. Stop, preparation, timings, follow-text and diagnostics remain inside the gear. Loading text is shown only during actual buffering/preparation or an error, not every successful paragraph handoff. Background/lock-screen narration remains unsupported: hiding Steward pauses playback.

Technical sources: [Kokoro voice catalogue](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), [ONNX Runtime performance](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html), [media pitch preservation](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch).


## v40 saved narration

v40 adds opt-in saved audio and private desktop-to-phone narration files. See [Saved narration guide](SAVED-NARRATION.md). Earlier descriptions of temporary audio still apply to ordinary Listen and Prepare; only the explicit Prepare & save action persists audio.


## v41 reader setup

The gear has three tabs: **Appearance** (presets plus detailed typography), **Playback** (voice, style, speed, volume, skips, sleep and follow; advanced settings and downloads collapsed), and **Saved audio** (prepare, save, transfer and storage). Preferences remain device-local; presets are optional and do not change the current theme or font. Michael remains the automatic US male recommendation. No voice pack redownload is required. For EPUB-wide preparation and completion cleanup, see [Saved narration](SAVED-NARRATION.md).


## v42 narration task manager

Whole-book preparation is no longer tied to the reader. Once confirmed, use Close reader & continue, or navigate elsewhere in Steward. The compact Audio preparation manager displays queued, active, paused and ready tasks. Playback takes priority and the queue resumes afterward. A saved checkpoint is validated before reuse. See [Saved narration](SAVED-NARRATION.md). Browser suspension and lock-screen/closed-app execution are not guaranteed.


## v43 preparation speed and optional Drive pilot

The app-wide Audio preparation panel adds Automatic, Reliable and experimental Faster CPU modes. Saved audio adds optional native Opus compression and an explicitly connected, encrypted personal Drive archive/restore pilot. See [Saved narration](SAVED-NARRATION.md#v43-faster-preparation-compact-audio-and-private-drive-pilot-supersedes-earlier-local-only-limits). Ordinary listening is local by default. No model redownload, Firebase billing change or source-file upload is required. Drive requires actual signed-in Connect & test, the same private-sync key, and separate auto-archive consent.

## v1.0.5 hands-free playback refinement

System Media Session actions request fixed ten-second backward and forward skips, independently of the existing configurable in-reader skip length. Previous/next track commands are also mapped to these same skips, for Android media panels and headset controls that expose those commands instead of rewind/forward; they do not switch chapters or book sections. When supported, the phone/desktop system player receives generic Steward reading metadata, Play/Pause, Stop and accurate position state for fully measured natural audio. System metadata is generic by default. In Reader settings > Playback, enable Show reading title in playback notifications to display the current book/session title or Bible reference on this device and connected media devices. Turning it off restores generic metadata during playback. Reading text, notes and file paths are never used for this metadata. The choice is local to the device. The operating system/browser controls which actions are shown, how they look, and Bluetooth/headset behavior. System voices remain approximate and visible-app only.

Prepared pocket audio now seeks on the same continuous native track, including intentional paragraph silence, rather than rebuilding or replacing it. Paused seeks keep playback paused, update the remembered place, and resume within the same active track. Native media interruptions pause safely and save the listening place; resume remains deliberate. The sleep timer includes End of this passage or section, which prevents optional automatic EPUB continuation. Existing speed, sleep-minute choices, private saved audio reuse, local progress and the one-controller rule remain intact. No listening action completes worship or a reading task.

Optional owner smoke check during normal use: try the Android/Chrome/Samsung Fold 7 system controls, Bluetooth play/pause, seek and pause/resume on prepared audio. The automated suite covers these controller behaviors with synthetic inputs; exact physical-device notification placement and background behavior remain unverified. Browser/OS suspension and system UI availability remain limitations. An app-wide persistent mini-player, explicit Bible chapter continuation, cross-section hardware navigation and optional interruption-context rewind need separate lifecycle/privacy review; cross-device exact audio bookmarks must remain private. Do not assume those are implemented by this candidate.
