# Reading and listening in Steward v38

## Start listening

Open a Bible passage or an imported DRM-free EPUB section, then choose **Listen**. The control becomes Pause / Resume. **Stop** preserves the listening place; **Restart passage** starts again. Listening never marks a passage read, a book session finished, or a worship task completed.

In **gear > Voice & playback**, choose **Download natural voices** for the recommended experience. The confirmation shows the exact download size: this release is approximately 142 MB. Use Wi-Fi and allow sufficient device storage. Nothing large downloads merely because you open Steward.

After installation, **Kokoro Heart (American English)** is the automatic recommendation. The pack includes 20 US and 8 UK voices. Heart is a recommendation, not a claim of an objectively best voice; use **Preview voice** to compare. The preview uses a fixed original sentence, not your book text.

Before installation, Steward prefers an available local US voice whose name indicates Natural/Neural, then Enhanced/Premium, then a device default. These names are a selection heuristic, not an audio-quality measurement. A voice you explicitly choose takes precedence over automatic selection.

## Voices and playback controls

Filter US, UK, Australia, Canada, Ireland, New Zealand, South Africa, all English, or all installed languages; search voice names. Filtering narrows the menu; choosing a voice changes playback. Australian and other accents outside the Kokoro US/UK pack depend on installed system voices exposed by your browser. Steward offers only system voices reported as on-device (`localService === true`), with no silent online-voice fallback. It does not promise hundreds of voices on every device.

Natural, Calm, Clear study and Brisk presets adjust speed and paragraph pauses, plus pitch on supported system voices. Custom controls offer speed 0.5-2.5x, pitch 0.5-1.5 for system voices, volume and a pause of 0-1,200 ms between verses or paragraphs. These are pacing presets, not generative emotions or actor styles. Kokoro preserves its original pitch, so that control is disabled for natural voices. Some system engines also ignore pitch or volume.

Back/forward skips can be approximately 5, 10 or 15 seconds, with 10 seconds the default. There is also a listening-position slider, previous/next verse or paragraph, selected-text narration, optional highlighting, a device-local listening bookmark and a 5/10/15/30/45/60-minute sleep timer.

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

Skipping and remaining time are approximate word-based estimates, not exact prerecorded-audio timestamps. System word-boundary events improve pause position where available; resuming can repeat a few words without timing information. The active verse or paragraph is highlighted without automatic scrolling, avoiding unintended saved reading-progress changes.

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
