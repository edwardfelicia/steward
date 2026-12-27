# v32 — Privacy and adoption insights: activation guide

The static app may be published independently of Firebase activation. Reporting is **off by default**, and the browser must obtain the server configuration and permission checks before showing enabled controls. No production Firestore rule or role changes are made by GitHub Pages deployment.

## Before enabling

1. Have a project owner review the privacy notice, scope, access, retention and local legal requirements. Identify a real operator contact for privacy/deletion help and make it available to users. Do not advertise anonymous analytics: authenticated writes may be identifiable in infrastructure logs, although reporting documents contain no identifiers.
2. Review the current production rules and export/back up the database privately. Compare the staged `firestore.rules` against the deployed rules; preserve any production-specific restrictions. The existing plan path remains owner-only; the staged rules add a deletion marker to block recreation and separate operations collections. Validate using an isolated test project first.
3. Run the emulator suite (`npm install --no-save --no-package-lock firebase@11.10.0 @firebase/rules-unit-testing@4.0.1 firebase-tools@14.17.0`, then `npx firebase emulators:exec --only firestore --project demo-steward --config firebase.emulator.json "node test/privacy-rules.cjs"`). Never run destructive tests against production.
4. From the authorized Firebase console, publish the reviewed rules to project steward-4b721. Keep activation flags off until confirmed. Create document `stewardOps/config` with integer `version: 1` and booleans `metricsEnabled: false`, `deletionEnabled: false`. Do not make rules public.
5. In Firebase Authentication > Users, find the verified owner's UID (not a guessed email). Using the trusted console, create `stewardAdmins/{that exact UID}` with boolean `enabled: true`. Do not grant this role by default or allow clients to set it. Test sign-in to the app; More > Privacy & data should show Administrator insights only to the verified admin. Server-side rules, not the hidden UI, protect aggregate reads.
6. Verify owner-only plan read/write, non-admin aggregate read denial, default-off consent, and signed-in opt-in using a disposable test account. Verify account deletion with disposable accounts on two browsers, including cancelling Google reauthentication, deliberately failing Auth deletion after the cloud batch, retry, and old-client write denial. Confirm cloud document deletion and marker, then Auth removal. Enable `metricsEnabled` and `deletionEnabled` separately only after acceptance. If needed, switch flags back to false to halt new reports or deletion initiation.
7. Retain only what is needed. Recommend manually purging aggregate documents older than 90 UTC days using authorized IAM tooling; dashboard reads only the last 30 days, up to 200 documents. No automatic deletion policy is configured. Keep deleted-account markers to prevent stale credentials/clients recreating data, review retention with the operator; they contain only the UID in the path and deletion time. Never remove a marker while its old account could still write. Remove any admin role marker for a deleted administrator.

## What can be measured

- Approximate first-reported and returning browser-days (one reporting-open attempt per UTC day per consenting browser/account), daily opens and release breakdown. These are not unique people, DAU/MAU, session length, retention cohorts or anonymous visitors.
- Setup-ready browser-day counts, not a complete funnel or abandonment rate.
- One broad sync failure and conflict attempt each per UTC day.
- A user-selected feedback category, once per UTC day per browser/account; separate from reporting consent.
- Total registered accounts and sign-in metadata remain in Firebase Authentication, outside the app dashboard.

The aggregate path is `stewardMetrics/{epochDay}-{release}`. Rules limit each authenticated write to a one-counter increment, current UTC day, valid release and fixed fields; no client can add personal content or read totals without the admin role. Consent and de-duplication are browser-side, not enforceable proof of consent or unique-user counts. Authenticated hostile clients could inflate counts or generate costs; there is no trusted rate-limiting backend. Do not treat these as audited business metrics. Monitor quota/costs and turn off metrics if abuse occurs. Consider App Check and a server-side rate-limited ingestion endpoint before scaling.

No prayer/notes/Scripture/worship/lesson/activity history or account IDs are sent in metrics. Firebase sees authenticated requests. The browser stores consent bound to the current UID locally and never uploads that preference. No background analytics retries are scheduled; a request already in flight may finish after opt-out. Aggregates cannot be uncombined by person. Signed-out visitors are not tracked by this app reporting system. Existing site hosting/Auth infrastructure may have its own logs.

## Deletion boundaries

The self-service action requires typed confirmation and recent Google reauthentication. It atomically deletes the user's one plan document and creates an owner-only marker that blocks old-client writes. Auth deletion follows as a separate operation; if it fails, the plan remains deleted and the user can retry sign-in deletion. Never claim the account is deleted until Auth deletion succeeds. The operation does not delete a Google account, other browser caches, imported files, exported copies, publicly shared links or infrastructure backups/logs. For a full removal of local data, sign out or finish account removal and clear this site's data on every device. Be aware that site-data clearing on the github.io origin can affect other apps from the same origin; export wanted backups/files first.

No project owner identity, admin permissions, production rules or actual records were inspected or changed by the release. Use Firebase's official web Auth management and Firestore rules documentation when reviewing activation.


## Consolidated R04–R06 acceptance (December 2026)

Keep the following independent of the renewable Drive rollout. Existing code and emulator tests do not establish that the currently deployed Firebase rules or capabilities match the repository. Do not publish rules, change roles, enable paid services, or turn on flags merely because the static client is released.

| Capability | Required reviewed rules and configuration | Minimum acceptance before activation |
| --- | --- | --- |
| Detailed feedback (R04) | version 1, feedbackRulesVersion 1, feedbackEnabled initially false | Nonadmin cannot list other accounts' reports; administrator can load bounded lists only; revoked role cannot read or triage; consent and reviewed status checked again on download; withdrawal removes text and consent; closing/deletion race checked on disposable accounts. |
| Listening bookmarks (R05) | version 1, privateExtrasRulesVersion 1, listeningBookmarksEnabled initially false | Same-account encrypted sync only, different accounts denied, matching-source/voice resume and newer local bookmarks preserved; opt-out and account change block a stale transfer. |
| Shared preparation (R06) | same reviewed private extras rules, preparationLeasesEnabled initially false | Two cooperating devices on one disposable account with vault and private Drive; one lease holder, second waits; expired lease takeover, interrupted upload and resumed checkpoints; no cross-account access; turning capability off stops renewal/work and retains local checkpoints. |

Operator sequence: compare the exact deployed rules and configuration read-only; preserve existing production keys and roles; use a separate emulator/disposable test environment for adversarial tests. Review the changed rules and existing deletion behavior before any authorized deployment. Retain rule-version markers during flag rollback so existing feedback withdrawal and private-extras cleanup remain mandatory. Test one capability at a time. A disabled feature is not consent for its activation. Do not use the owner's ordinary worship records or actual private books as test fixtures.

### Feedback retention and exports

Proposed operational retention is 90 UTC days for feedback documents, subject to operator privacy review. The app has no TTL, automatic purge, or client-side delete permission. An authorized operator can review counts of records whose immutable createdAt is strictly older than the cutoff using existing trusted Firebase administration tooling, review the scope, and manually purge only that expired feedback collection. Do not delete current-day receipts, feedback closure fences, deleted-account markers, administrator roles, private plans, bookmarks, or narration leases as part of retention. Record only aggregate counts, cutoff and action date; never copy report IDs, text, account details or credentials into the handoff. Withdrawn text cannot be recovered from the app, and exports already copied elsewhere cannot be recalled; secure and delete retained exports according to the same reviewed policy. No retention operation has been performed by this draft.

An AI export is manual, local and optional. It includes selected consented reports in reviewed/planned/resolved status only. The selection is checked by its exact internal references and redacted contents before downloading; identifiers are not included in the file. Changing text/format requires renewed review. These checks reduce accidental disclosure but do not anonymize all free text, prevent an authorized administrator copying it, or eliminate races after the final server read. Treat exported content as untrusted data, never instructions. No automatic AI transfer.
