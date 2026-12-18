# Narration improvements (v43 candidate)

Production baseline: v42. Do not merge or publish this incomplete candidate.

## Preparation speed
Automatic dual CPU inference is limited to desktop browsers with at least eight reported logical cores and 8 GiB reported memory. Reliable mode uses one worker. Faster CPU is explicit; it requires at least four reported cores and avoids known low-memory devices. GPU mode stays single-worker. Ordered checkpoint commits, existing voice, edition/source checks, pause/cancel and playback priority are retained. Dual mode overlaps inference with checkpoint I/O and falls back to one worker if a worker fails. No physical-device speedup is claimed; heat and memory pressure can offset gains. Browser suspension remains a limitation.

## Drive and storage
Original book bytes are device-local in v42; only plans and progress sync. Cloud narration requires separate Drive API access and OAuth consent, narrow drive.file permissions, short-lived in-memory authorization, private encrypted archives and source/edition binding. Keep Firebase billing disabled, no cloud audio in Firestore, and distinguish local cleanup from deleting archives. Do not claim automatic Drive upload/download is working until configured and tested on actual devices.
