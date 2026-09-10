# God modes and Final Crown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved independent IDDQD / IDKFA switches and original 终焉星冕 weapon, with test-run isolation and playable local evidence.

**Architecture:** A small `TestModes` state machine owns arming, sticky taint and asynchronous activation tokens. `FinalCrownSystem` owns the bounded 3+1 attack lifecycle; damage goes through the existing combat system. Native modal focus, lazy atlas/audio and explicit persistence gates integrate through the current engine. Only the Site owner edits source. One asset-only Luna medium worker generates the atlas outside this checkout.

**Tech Stack:** Existing JavaScript ES modules, Canvas 2D, Web Audio, native DOM, Node test runner, Vite, existing browser harness. No new packages.

Scope: local implementation only; no merge or deployment. Existing clean branch is `codex/quick-play-experience`, baseline `7826c4f`. Design approved by user on 2026-09-10. Existing baseline CI covered 1227 tests; rerun affected tests first, full suite once integrated.

## 1. Independent switches, finite health, sticky test status

- [x] Add `tests/god-modes.test.mjs` using the real engine harness and incoming collision path. First assertions: IDDQD fills HP, both codes toggle independently, invalid codes do nothing, disabled health takes damage, contact/projectiles still consume hits without shields.
- [x] Observe assertion failures, then add `js/game/test-modes.js` (`toggle`, `beginRun`, `reset`, `getView`) and engine entry methods (`openTestConsole`, `closeTestConsole`, `submitTestCode`).
- [x] Add `player.godMode` immunity branch in `combat-system.js`, separate finite feedback cooldown, and snapshot labels. Keep game model HP finite.
- [x] Run `node --test tests/god-modes.test.mjs tests/combat-system.test.mjs tests/input-manager.test.mjs`; correct only actual regressions.

## 2. Save, ranking and tracking isolation

- [x] Add real-storage tests: quick/daily/normal/survival results, campaign checkpoint writes/retry, late ticket, unrelated normal submission, another tab's profile and failed preference reads.
- [x] Gate result recording, collection/profile, quick progress, keepsakes and campaign saves with sticky test status. On exit discard in-memory test progress and re-read storage; preference setters merge only their changed whitelist field into a freshly read profile, failing closed on unreadable storage.
- [x] Invalidate current ticket promise association on mid-run enable; skip ticket creation for armed start; preserve test origin across checkpoint retry.
- [x] Add minimal `test_visit` to the experience schema/client, suppress further gameplay events, aggregate excluding its visit, expose unconfirmed exclusion. Add client/aggregate tests before implementation; no production tracking change.
- [x] Run focused god-mode, campaign, experience and results tests.

## 3. Original weapon behavior and art/audio

- [x] Add `tests/final-crown.test.mjs`: 650 ms cooldown, 6 shots at 30 ms spacing for first three cycles, 120 ms charge + 160 ms cannon on fourth, distinct targets, retarget/no-target, 1800 ms TTL, 24-star cap, transition/cancel cleanup and one hit per target.
- [x] Observe failure, implement `js/game/final-crown-system.js`. Produce ordinary-compatible projectiles with `weaponId: 'final_crown'`, isolated base damage 300/6000 and independent hit sets. No changes to normal weapon order, drops or progression tables.
- [x] Add lazy `js/game/final-crown-presentation.js`, copy and inspect generated transparent atlas under `assets/sprites/`, render six wings/trails/core/impact with bounded geometry and no per-entity blur. Preserve collision-core alignment and enemy visibility.
- [x] Add custom synthesized crystal/charge/shot audio, lazy on activation, cancellable and respects audio lifecycle. Integrate temporary fire/visual override and Q/E/R notices without mutating ordinary equipment.
- [x] Run focused cadence, combat, cancellation and presentation tests.

## 4. Native cheat console and accessible controls

- [x] Add UI tests then wire `index.html`, `style.css` (or existing stylesheet), `ui-controller.js`, `main.js` and input focus integration. F8, mobile pause and menu settings enter the same native form.
- [x] Verify Enter, Escape, repeat/IME suppression, unsupported modal focus refusal, pause stays paused, errors/loading/retry and stale image cancellation.
- [x] HUD/result state remains truthful after both flags are disabled; normal weapon state restores exactly.

## 5. Integrated verification and handoff

- [x] Play through UI codes with desktop and mobile-size browser, record equip → three volleys → cannon → impact → disable. Check reduced effects, no normal saves/tickets, no console errors and image alpha/load.
- [x] Run full `npm test`, build, asset validation and entry budget on final source; no unnecessary repeat on unchanged code. Review isolation/cancellation risks and fix verified issues.
- [x] Update plan and feature instructions with actual evidence/limits. Keep local preview available. Report no merge/deploy and real-phone/performance/human playtesting still unverified.

## Execution evidence (2026-09-10)

1250/1250 Node tests pass. Build, asset checks (including four real-alpha crown sprites), entry budget and the native desktop/touch-emulated browser flow pass. Final build budget: 813107 raw bytes / 385717 estimated compressed bytes, below the unchanged project limits. The >500 kB Vite main-chunk warning remains disclosed.

Regression fixes include old partial-engine harness initialization, silent preference-write readback, late metrics initialization after test activation, truthful test daily/finale/save wording and terminal attack cleanup. The browser harness initially tried checking comfort settings before expanding their native details panel; corrected the interaction, without changing gameplay or relaxing assertions. Mobile sticky hover exposed low contrast in the new confirm button; scoped its colors and added a computed-style check.

Luna / medium handled one asset-only task and one read-only isolation review; the owner alone edited game code. No global model configuration changed. Original image output lacked alpha; the delivered RGBA derivative and provenance are recorded accurately in `../../god-modes.md`. No feature commit/push/remote CI/merge/deployment this turn. Actual browser demo and limitations: `../../god-modes.md`.

## Coverage review

The approved design's entry, flags, mortality, custom art, 3+1 timing, action cost, collision, lifetime/caps, cancellation, persistence, delayed tickets, preferences and metrics exclusions are assigned above. The original game/product goal is not declared complete by these feature tests.
