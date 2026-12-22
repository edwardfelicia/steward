# Steward official ESV gateway (staged)

Worker: https://steward-esv-api.edwardjohnfelicia.workers.dev . Keep separate from Drive OAuth. The owner created the Worker and reported a replacement key. Verify ESV_API_KEY is a Secret, not a plaintext variable. Never copy it into a source file, build output or chat.

## Before activation

Run `node --test server/esv-api/worker.test.mjs` and all protected checks. Use only synthetic fixtures for automated tests. Verify Wrangler's SQLite binding on the free plan. From the tested branch on an owner-authenticated workstation, run `npx wrangler deploy --config server/esv-api/wrangler.jsonc`; confirm the selected Cloudflare account and Worker name, and preserve the existing secret. No Drive deployment. No paid plan. Do not connect the app until the public /health returns service steward-esv-api, protocol 1, ready true, and owner confirms one real text and audio request through the browser against the same reference. Disable ESV_API_ENABLED if verification fails. Verify actual audio URL and response schema; if publisher changes their host, fail closed rather than forwarding credentials.

## Contract

GET /health returns readiness only, not proof the key works. GET /v1/text?q=John%2011%3A35 returns reference, canonical, start, end, text with publisher notice. GET /v1/audio?q=John%2011%3A35 returns publisher audioUrl, start and end; play directly from the publisher, not a mirrored recording. Origin is restricted to the Steward GitHub Pages origin; this is a browser restriction, not authentication. Global durable quota protects publisher limits even if a caller spoofs Origin. Retain only minute counts; no saved text, audio or passage log. Short books require bounded verse ranges. Client must compare numeric text/audio bounds, display returned text unchanged and the required copyright notice plus esv.org link, and never give ESV API text to any AI/TTS or persistent storage, export or sync path. No prefetching or bulk chapter downloads. An approved application is not permission for synthetic ESV audio. See https://api.esv.org/ and https://api.esv.org/docs/passage-audio/ and https://api.esv.org/docs/passage-text/ .

This draft also includes a session-only online reader and native official audio controls, with matching verse bounds, no stored API text, and no local generation path. The app release remains blocked on exact-head CI and actual Worker acceptance. No changes to the live app, personal imports, public narration or user data until protected merge. The health route does not make paid/provider requests.
