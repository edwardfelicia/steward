# Steward v35 — secure QR device pairing (staged; not activated)

**Status:** PR #33 requires independent security review and real two-device acceptance. v34 is deployed; its rules do not support QR pairing. Keep pairingEnabled absent/false until reviewed v35 code and rules are deployed and tested. Never activate global pairing before independent review and isolated acceptance.

## Why
A person should be able to connect a new phone using a trusted, already-unlocked Steward device, without typing a long recovery key on the new device. They should **still save the recovery key once** for disaster recovery. This does not replace the recovery backup if every trusted device is lost.

## User journey
1. On an unlocked encrypted account in a trusted private browser, open **More → Privacy & data → Connect a new device**. The owner explicitly opts into QR-pairing material on this device; pre-v35 accounts may need the existing saved recovery key **once on the old device**. It must already be a remembered device.
2. The old device creates a two-minute invitation QR. The QR contains **only** a random 192-bit document ID and an ephemeral P-256 public key; it never includes the user's recovery key.
3. Scan the QR using the **new device's system camera**. Steward opens the invitation and the owner signs in using the **same Google account**.
4. A one-time ephemeral ECDH key agreement runs. Both screens display the same **8-digit verification code**. The old-device owner must read the new device's code and explicitly check that they match before clicking **Approve**. **Never approve if the digits differ or the request is unexpected.**
5. The old device encrypts the recovery material for that ephemeral session. The owner-only Firestore relay holds the encrypted envelope, not plaintext. The new device decrypts, tests the key against its current encrypted plan, then optionally remembers this private device. The old device sees confirmation after the new device reports success.
6. A separate checkbox on the new device optionally authorizes future QR pairing. This checkbox is **off by default**. Shared devices must not be remembered or made pairing-capable. The existing **Lock sync & forget this device** and sign-out operations also remove pairing material.

## Cryptographic boundaries
- P-256 ECDH: fresh ephemeral key pair for each session.
- HKDF-SHA-256: derives separate AES-256-GCM transfer key and 8-digit manual-comparison code with full transcript binding (UID, session, both public keys).
- AES-GCM (12-byte random nonce): encrypts the recovery key with authenticated transcript context. The relay cannot read the clear recovery key.
- Two-minute expiry, high-entropy session IDs, strict owner-only, no collection listing. Backend checks offered → requested → approved → used transitions. The owner can cancel/delete a session.
- The 8-digit code is **out-of-band key confirmation**, not a substitute for Google authentication or trusted old-device approval. Someone holding a stolen QR and the same Google login can try to request pairing; the owner must reject unfamiliar code requests.
- Local encrypted pairing escrow is **optional** and separate from simply remembering an unextractable plan CryptoKey. The browser wraps the recovery key under another randomly generated, nonextractable AES key stored in IndexedDB. **Same-origin code can still decrypt it**; a compromised device, browser extension or modified Steward code can steal recovery material. This convenience choice weakens the protection from raw-key exfiltration relative to storing only a nonextractable plan key.
- Neither a PWA nor a browser can guarantee device hardware binding. Do not market this as hardware security or zero knowledge against compromised clients.
- The original v33 encrypted cloud envelope is unchanged. Prior plaintext copies and backups are not retroactively protected. QR pairing does not rotate the recovery key.

## Feature-flag activation order
1. Ensure v34 is merged and live (after its separate security review), **then** review PR #33 and its exact new `firestore.rules`. Do not publish the old v32 rules.
2. Review passing Node ECDH tests, real Chromium IndexedDB escrow tests and the Firestore emulator rules tests. Perform an independent audit of cryptography, same-account identity, race conditions, relay schema and UX.
3. Use a disposable, non-admin test account and synthetic plan only. Export both test browsers' readable backups separately.
4. In Firebase `steward-4b721`, publish only the **reviewed new v35 rules** before enabling pairing. Never replace existing encrypted-document protections.
5. Under `stewardOps/config`, add `pairingEnabled` **boolean false**; leave `encryptionEnabled`, `deletionEnabled`, and `metricsEnabled` false for testing. Confirm existing v33 encrypted synchronization still works.
6. When ready for a short controlled live test, set `pairingEnabled=true`; **this global flag allows all eligible owners to attempt pairing**, not only the disposable account. Avoid a broad test without approval. Test new phone QR scan, matching code, wrong-code refusal, wrong account, new-device unlock, automatic unlock after reload, sign-out/forget cleanup, invite expiry and replay.
7. Reset `pairingEnabled=false` after tests. Already-paired devices should continue their v34 encrypted sync, but cannot start new QR transfers. Keep original recovery backups safe.
8. Configure an optional Firestore TTL policy for collection group `pairings`, field `expiresAt`, to remove abandoned documents eventually. The rules already deny expired reads/updates; TTL is cleanup, not authorization.

## Rollback / failure safety
- If pairing fails, cancel the invitation and use the saved recovery-key file on the new device. A failed pairing must **not** overwrite the encrypted plan or begin ordinary plaintext sync.
- If the UI reports an unconfirmed transfer, do not delete the trusted device or discard the saved recovery file.
- Never share recovery keys, screenshots of actual pairing QR codes, encrypted envelopes, or private note contents in issues/chat/test logs.
- `pairingEnabled=false` is the containment switch for **new pairing sessions**, not a plan downgrade. Do not restore pre-v33 Firestore rules after migration.
- Production activation requires the project's independent security and privacy review and the operator's approval. This draft PR and CI alone are not that approval.

## Tests
- `node test/device-pair-crypto.cjs`: independent key agreement, code matching, encrypted round trip, wrong account/session/peer and tampering rejection.
- `test/adoption-browser.cjs`: real Chromium IndexedDB consent-based escrow, reload and forget, ECDH encrypted transfer.
- `test/device-pair-rules.cjs`: real Firestore emulator owner isolation, no listing, field restrictions, state transitions, activation gate, expiry, deletion.
- Full two-real-browser pairing journey, including sign-in, camera capture and operator approval, **has not yet been independently observed or passed**.

## Dependency
v34 PR #30 is merged and deployed. Integrate PR #34's mobile Bible Light-mode fix into the final v35 release, re-run CI on the reconciled branch, fix deployment artifacts and review the security of the QR key-transfer flow before activation.
