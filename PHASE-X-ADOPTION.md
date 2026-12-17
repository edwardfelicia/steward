# Phase X — Adoption validation
17 December 2026

## Purpose and boundaries

Steward should be understandable without an explanation from its creator. This is a usability release, not a new discipleship module. Do not measure spiritual maturity, daily engagement, prayer frequency or religious adherence. No analytics, advertising, tracking, or automated feedback submission has been added.

## Automated browser checks

The adoption workflow runs Chromium on a local copy of the app with isolated, signed-out browser contexts and blocks external services. It uses an ordinary weekday and Sunday on purpose. The viewport dimensions are representative test sizes, not a claim to reproduce a particular physical device. It checks:

- Narrow phone: start without an account, read the Bible before setup, full-viewport reader, independent chapter resume after reload and a separate passage.
- Narrow phone: understand optional help, choose Bible-only, finish the three setup steps and use More, personal study and share fallback.
- Foldable-sized viewport: preview a parenting setup before applying it, keep family leadership opt-in, select it deliberately, and navigate a family worship session.
- Desktop Sunday: no weekday planning gate or worship shortcuts; the Bible remains voluntarily accessible.

Browser test results are separate from unit tests. A passing run does not establish actual adoption, physical-device layout, assistive-technology usability, Google sign-in, or two-device synchronization. See PHASE-T-QA.md for physical-device and sync checks.

## Small, consent-based user trial

Invite 3–5 willing people who have not been coached in the app: for example, a young father, a person who does not lead a household, and someone unfamiliar with terms such as catechism. Ask for volunteers; do not collect a religious profile or personal prayer records. Ask them to use their usual device, starting from the public link. Observe only with their agreement. They may decline any task or stop at any time.

Give this prompt: "Please open Steward and see whether it would help you. Try the tasks below without me explaining the interface. Tell me where anything feels confusing. No sign-in is needed for this trial."

| Task | Observe |
| --- | --- |
| Explain what the app is for after opening it | Can they describe the purpose in their own words? |
| Open the Bible and choose a different chapter | Can they do this before or without committing to a routine? |
| Close and reopen the app | Does the independent Bible return to the expected chapter? |
| Find an explanation for a term they do not know | Can they find and understand the optional helper? |
| Choose a setup appropriate to their goal | Do they understand which features are optional? |
| Find a starting action, then change their setup | Can they begin and change preferences without losing progress? |
| Find Share Steward and copy its public link | Is sharing easy and clearly separate from sharing personal information? |
| If they want to lead worship, navigate the family session | Is preparation understandable and are Back/Next clear? |

Record task outcomes as independent / needed help / blocked / not attempted. These are usability outcomes, not spiritual scores. Ask three questions: What did you think the app was for? Where did you hesitate? What would make you want to return (or not return)? Avoid suggesting answers. No need for a name, account email, faith history or screenshots of private data.

## Feedback record (copy for each issue)

- Device and browser (optional):
- Task attempted:
- Outcome:
- What happened / what was expected:
- Reproduction steps (use dummy data):
- Severity: blocks start / causes confusion / minor polish.
- Proposed fix, after reviewing the feedback:

## Release gate

Keep the production app usable for existing users. Fix repeatable blockers first, then rerun all regression checks. Do not infer adoption from CI or from a single tester. Before adding another feature phase, review actual feedback and prioritize the smallest confirmed usability improvements. Do not wipe personal records to reproduce an issue; use a separate browser profile.
