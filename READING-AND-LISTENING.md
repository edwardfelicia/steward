# Reading and listening in Steward v37

## Read Aloud

Open a Bible passage or an imported DRM-free EPUB section, then choose **Listen**. The control becomes Pause / Resume. **Stop** preserves the listening place; **Restart passage** starts again. Listening never marks a passage read, a book session finished, or a worship task completed.

Open **Voice & playback settings** for all on-device voices exposed by your browser, with American English preferred automatically. Filter US, UK, Australia, Canada, Ireland, New Zealand, South Africa, all English, or all installed languages; search voice names. A filter narrows the menu: choose a voice to change playback. **Preview voice** uses a fixed original sentence, not your book text.

Natural, Calm, Clear study and Brisk presets adjust speed, pitch and pauses. Custom controls offer speed 0.5-2.5x, pitch 0.5-1.5, volume, and a pause of 0-1,200 ms between verses or paragraphs. They are not generative emotional or actor styles. Some device engines may ignore pitch or volume.

Back/forward skips can be approximately 5, 10 or 15 seconds (10 by default). There is also a listening-position slider, previous/next verse or paragraph, selected-text narration, optional highlighting, a device-local listening bookmark and a 5/10/15/30/45/60-minute sleep timer.

In a Bible plan's highlighted passage, narration defaults to the planned verses. Choose **All displayed verses** explicitly for a wider reading. EPUB narration is limited to the displayed section or portion. It does not silently advance your reading plan.

## Voice availability and privacy

Steward does not bundle a fixed voice catalogue or call an AI/cloud narration service. It uses only voices for which the browser reports `localService === true`, and never falls back silently to an online voice. Voice quantity and quality depend on the operating system, installed voice packs and browser. Installing US, UK or Australian English packs may expand the list, but not every system voice is necessarily exposed to a browser. Hundreds of voices are not promised.

Download voices using your device's text-to-speech/accessibility settings, then choose **Refresh voices**. Verify offline operation on your actual device before relying on it for sensitive text. Steward's narration code makes no network requests; the local voice classification is supplied by the device/browser.

Voice preferences are device-wide, while Bible and book appearance are saved separately. Listening bookmarks contain hashes and numeric positions, not book text. They are bounded to 40 entries and cleared when remembering is disabled or the account changes/resets. Narration uses sanitized, currently available reader text, not prayers or notes. No Firestore schema, security rule, account permission, metrics, encryption or pairing flag changes are required.

## Timing and platform limits

Browser speech is not a prerecorded audio file. Skip seconds, remaining duration and the position slider are approximate word-based estimates (180 words/minute at 1x). Word-boundary callbacks improve pause position where available; resuming can repeat a few words on engines without timing information. The active verse or paragraph is highlighted without auto-scrolling, avoiding unintended reading-progress changes.

Playback pauses when Steward is hidden or the screen locks. It stops when changing chapter, translation or source, leaving the reader, signing out or resetting the account. Background/lock-screen narration is not promised. One controller prevents Bible and book narration from overlapping. Missing voices, unsupported speech, interruptions and stalled engines have explicit messages.

Embedded PDFs retain the browser's PDF viewer. This release does not extract PDF text, apply OCR, bypass DRM, or claim PDF narration/reflow support. Use the viewer's zoom/accessibility tools or a lawful EPUB edition.

## Reading appearance

Use **Aa** in either reader. Text size ranges from 16-34 px. Choose book serif, clean sans-serif or a wider sans-serif. Adjust line height, paragraph spacing, letter/word spacing, margins and maximum text width. Left alignment is recommended on narrow screens; justification is optional. Bible text supports one verse per line or continuous text; EPUB paragraphs can be indented. Themes: Match Steward, Day, Warm paper, Sepia and Night.

Margins adapt to narrow screens. Settings affect Bible/EPUB text, not private notes or fixed-layout PDF text. Preferences survive reload locally. **Reset appearance** resets only that reader; **Use appearance in both readers** deliberately copies its settings. Existing quick size/theme controls remain connected to the same preferences.

## Acceptance and support

Automated tests use synthetic speech voices and an original synthetic EPUB. They test control wiring, state transitions, layout and privacy invariants, not audible quality, every installed voice, physical-phone interruptions or operating-system offline behavior.

On each target device, check preview, US/UK/AU availability, a short Bible and EPUB passage, Pause/Resume, skips, speed/pitch/volume, screen-lock interruption and offline playback with downloaded voices. Confirm appearance survives reopening and manual completion checkmarks remain unchanged. Do not clear browser site data to update Steward: it may remove imported books and private-sync keys.

Technical references: [Web Speech specification](https://webaudio.github.io/web-speech-api/), [local voice classification](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService), and [voice discovery](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/voiceschanged_event).

## Optional natural voice pack (owner-approved addition)

Kokoro Heart (US) is the recommended default after a deliberate one-time download. The pinned model offers 20 American and 8 British English voices. Australian and other accents remain available through installed device voices when exposed by the browser. Before installation, automatic voice selection prefers local US voices whose names indicate Natural/Neural, then Enhanced/Premium, then a device default. Such names are a heuristic, not an objective quality measurement.

Install via Voice & playback settings > Download natural voices. Confirm the exact size shown before downloading; use Wi-Fi and sufficient storage. No model is silently downloaded on app launch. Assets are verified against SHA-256 hashes and retained in a separate optional cache. They are public model/runtime files; book text is never sent to the model host. Narration runs in a worker on the device. The runtime is vendored from pinned packages, with dependency licenses and source metadata in vendor/kokoro.

Natural voices preserve original pitch; the pitch control is disabled for them. Speed, volume, paragraph pauses, bookmarks and approximate skip controls still work. Synthesis may pause between phrases on slower phones. This is not a promise of professional audiobook quality or reliable background playback. Remove voice pack deletes only this optional voice cache, not personal books, prayer notes, Bible imports or private-sync keys. Physical Fold 7 audio quality, battery use and platform interruption tests remain owner acceptance items.
