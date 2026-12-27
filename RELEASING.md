# Steward release process

Starting with v29, collect improvements into numbered batches instead of releasing each small adjustment separately.

## For each approved batch

1. Start a feature branch from the current production main branch. Agree the batch scope; keep changes reversible and preserve existing records.
2. Implement and test the requested items together. Do not publish unfinished items or unrelated new features.
3. Increase the release number once for the whole batch. Update the footer data-release-version and displayed v-number, the loaded-version text in the What's new screen, the top-level version and newest history entry in release.json, and both steward-shell cache constants in sw.js and bible-reader.js. Keep all previous notes intact.
4. Add a concise user-facing title, date (YYYY-MM-DD), list of changes and relevant merged/approved PR references. Record technical decisions and known limitations separately in the handoff or PR. The in-app log is release history, not private user activity or an analytics log.
5. Run the full verification workflow, including Chromium journeys and release integrity checks. Fix failed checks before merging. Do not claim real-device or signed-in testing from isolated browser tests.
6. Merge once, check the production deployment, then verify the publicly served release.json matches the published HTML. A device can be running an older cached page; its loaded version must not be relabeled as the newest version. Ask the user to reopen or reload only if a newer version is available.
7. Record the deployed version, date, commit and verification result in the handoff. For urgent defects, use the same checks with a clearly identified smaller hotfix batch.

No automatic forced reload, tracking, new user data collection, or cloud schema changes are required for release metadata. Light/dark appearance is device-local and does not initiate plan sync.

Historical notes for v9–v28 are reconstructed from the existing shell numbers and merged PRs 1–24; they group changes that shared a shell version. Earlier prototype versions lack a reliable per-release mapping and are not invented.


## Concurrent operators and provider-source batches (December 2026)

Read the latest handoff and confirm exact branch heads, main and published tag before each write; use an expected-SHA ref update and a revision-guarded handoff append. An already allocated but blocked draft version can be superseded by a verified independent batch only when explicitly marked superseded, with the blocked draft remaining unmergeable until reconciled and reversioned. A provider-source change in GitHub is not a Worker deployment. A Pages release cannot establish a Cloudflare Worker revision, Firebase rule deployment, consent or real-account isolation. For an app-shell release that stages server source, disclose that provider operation as pending unless separately evidenced. Do not re-use or re-tag an announced version. See [Production acceptance](PRODUCTION-ACCEPTANCE.md) for evidence and rollback rules.
