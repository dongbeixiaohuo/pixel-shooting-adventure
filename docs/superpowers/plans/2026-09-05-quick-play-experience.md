# Quick Play Experience Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans and test-driven-development. Sites checkout changes are performed by the owning agent only. No commit, push, merge or public deployment in this implementation pass.

**Goal:** Deliver the first two approved review batches: frictionless entry and reliable controls/network/rank validation, then a self-contained short casual run with onboarding and demand-loaded assets.

**Architecture:** Preserve the Canvas engine and long campaign. Add a small quick-run rules module and an input-driven tutorial state module; integrate through existing run lifecycle hooks. Quick runs use device-local best scores, never mint ranked tickets, and never overwrite long-campaign achievements. No new dependencies, tracking services, schema changes, or broad combat refactor.

**Tech Stack:** JavaScript ES modules, Canvas 2D, Web Audio, Node test runner, Vite/Cloudflare Workers.

## Scope and decisions

- Short run: three waves plus one existing forest Boss, few meaningful free choices between waves; no real-time countdown that punishes frozen thinking.
- First-time quick entry: move, release to freeze, shoot, then face a readable opening attack. Instructions respond to actual input; skip and replay remain available.
- Quick mode is explicitly local/casual; normal and survival remain available in the advanced entry. Anonymous names allowed. Public ranking remains opt-in through the selected long modes, with ticket status shown.
- Resource loading is on demand with bounded audio concurrency and current/next scene preload; preserve procedural fallbacks.
- No new imagery, external analytics, daily challenge, checkpoint restore, new monetization, or production changes. These remain subsequent iterations from the review.

## Task 1 — Entry, restart and rules

Files: `index.html`, `style.css`, `js/game/ui-controller.js`, `tests/quick-play-ui.test.mjs`.

- [x] Add failing assertions for anonymous start, enabled entry and direct restart binding (`assert.deepEqual(started, ['normal', '匿名猎手'])`).
- [x] Run `node --test tests/quick-play-ui.test.mjs` and observe the intended failures.
- [x] Allow empty names, preserve explicitly entered names, bind the result primary button to restart, keep a separate quit button, and use accurate action/time copy.
- [x] Run the focused suite; start the retained local preview after the coherent entry slice compiles.

## Task 2 — Reliable input and leaderboard boundary

Files: `js/game/input-manager.js`, `js/game/game-engine.js`, `js/game/leaderboard-client.js`, `js/shared/leaderboard-rules.js`, focused tests.

- [x] Add failing tests for button Tab/Space and paused controls; preserve movement and canvas fire.
- [x] Add a stalled-response-body test backed by a local HTTP server; timeout must reject and release its timer.
- [x] Add anomalous combo/dodge and implausible progress rejection tests plus generous legitimate burst cases.
- [x] Implement scoped key capture, `await response.json()` inside the timeout lifecycle, and documented conservative event budgets; do not claim server-authoritative anti-cheat.
- [x] Verify focused tests and both existing server suites; preserve ticket anti-replay and rate limits.

## Task 3 — Short run and onboarding

Files: `js/game/quick-run-system.js`, `js/game/tutorial-system.js`, `js/game/game-engine.js`, `js/game/ui-controller.js`, `js/main.js`, `index.html`, `style.css`, `tests/quick-run.test.mjs`, `tests/tutorial-system.test.mjs`.

- [x] Add failing tests for four-stage ending, safe between-wave choices, frozen-time behavior, no ranked ticket/submission, local best persistence and normal/survival unchanged.
- [x] Add tutorial transition tests driven by movement, stillness and actual shot; verify skip/replay and non-blocking input recovery.
- [x] Implement state modules and integrate at reset, spawn, update, damage, clear and result hooks. Use existing forest content; do not simulate completion with a timer.
- [x] Make quick play the primary menu action, show stage progress and contextual tutorial, reduce quick-mode controls, give replay/quit on the result.
- [x] Verify full lifecycle tests including keyboard, pause, repeated runs and persistence failure fallback.

## Task 4 — Demand-loaded assets

Files: `js/game/battlefield-background-renderer.js`, `js/game/character-sprite-renderer.js`, `js/game/renderer.js`, `js/game/audio-system.js`, asset tests.

- [x] Add failing tests asserting constructors do not request the entire catalog and drawing requests only relevant scenes/characters.
- [x] Add audio tests for requested-cue loading, bounded concurrency, deduplication, failure retry and music scene changes while loading.
- [x] Implement cached lazy loading, current/next scene preloading and a bounded audio work queue. Keep all original assets and fallback rendering/audio.
- [x] Verify existing asset and audio suites; record request-count reduction without claiming unmeasured FPS gains.

## Task 5 — Integration and handoff

Files: `README.md`, this plan, focused integration tests; no source package upgrades.

- [x] Run the complete Node test suite, asset verification, balance check and production build after source stabilizes.
- [x] Perform an independent read-only review when useful; reviewer uses Luna and does not edit Sites files.
- [x] Verify the local endpoint and preserve the preview for the user. Browser/real-device testing limitations must be stated if not performed.
- [x] Record completed work, test evidence, exact worktree and remaining player-testing work. Do not commit or deploy automatically.

## 2026-09-06 状态补充

这一轮本地实现已完成并验证。用户随后要求完整对齐原评审，后续范围与未完成项以 `2026-09-06-review-alignment.md` 为核对表；不能把本切片完成当作整个目标完成。未提交、推送、合并或部署。真实设备、目标玩家和首局时长验收仍未完成。
