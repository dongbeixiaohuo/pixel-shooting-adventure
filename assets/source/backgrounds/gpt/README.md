# GPT Image battlefield masters

These eleven source images were generated with GPT Image on 2026-07-27. They are source art, not runtime files.

`npm run assets:backgrounds` reads each 1536x1024 master as a 3x2 grid and crops the central 4:3 safe area from the first five cells. It area-downsamples each crop to 200x150, applies a quiet-center low-pass/desaturation treatment, quantizes without dithering to at most 48 colors, and doubles the result on an exact pixel grid into five 400x300 runtime backgrounds. The sixth cell is intentionally blank. If a master is missing, the build script uses the retained procedural fallback.

## Shared prompt constraints

- Production-quality top-down orthographic 16-bit/32-bit pixel-art battlefield.
- Exact 3x2 contact sheet; first five cells show a five-stage progression and the sixth is blank.
- Central 55% stays open, uses large readable floor shapes, and avoids microtexture; landmarks and dense detail stay near the perimeter.
- No text, labels, UI, characters, enemies, weapons, projectiles, health bars, isometric view, or side view.
- Stages progress through arrival, structure introduction, system activation, boss corruption, and a dedicated boss arena.

## Prompt set

| File | Ecosystem direction |
| --- | --- |
| `thorn-court-master.png` | Bioluminescent forest, braided roots, thorn fences, crown altar |
| `verdant-core-master.png` | World-tree interior, amber sap, seed archives, heart-seed reactor |
| `solar-array-master.png` | Sandstone heliostat complex, brass rails, cyan solar glass |
| `heat-ledger-master.png` | Iron furnace district, slag channels, chains, cyan coolant |
| `seventh-anchor-master.png` | Submerged anchor station, brass chronometer, chains, echo water |
| `memory-tide-master.png` | Celestial whale-bone archive, mirror water, violet memory glass |
| `fallen-poles-master.png` | Split polar observatory, cyan and magenta crystals, star abyss |
| `atlas-gate-master.png` | Mountain gravity fortress, moving gates, jade fault rails |
| `entropy-forge-master.png` | Obsidian foundry, ember cracks, disintegrating machinery |
| `collapse-protocol-master.png` | Rewriting command center, white modules, red and cyan conduits |
| `null-court-master.png` | Final black-white prism palace, void mirrors, prior-world fragments |
