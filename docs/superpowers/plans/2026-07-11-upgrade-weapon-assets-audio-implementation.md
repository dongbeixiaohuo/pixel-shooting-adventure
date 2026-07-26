# Complete Weapon Assets and Upgrade Flow Implementation Plan

> **Execution status (2026-07-26): completed and merged into `main`.** The upgrade readiness flow, inherited weapon level, 75 weapon outfit frames, 15 reveals, and 69 routed WAV assets are active. Checkboxes below preserve the original execution recipe; current status is tracked in [`../../implementation-progress.md`](../../implementation-progress.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove forced upgrade interruptions, inherit new-weapon levels, give all 15 weapons distinct five-frame player presentations, and ship a complete routed sound-effect asset pack.

**Architecture:** Keep progression decisions in `GameEngine`, expose one readiness object to `UIController`, and keep rendering/audio consumers data driven. Generate deterministic PNG atlases and WAV files from checked-in manifests so every runtime asset is reproducible; retain the current procedural sprite and oscillator paths as load-failure fallbacks.

**Tech Stack:** Vanilla ES modules, Canvas 2D, Web Audio API, Node.js built-ins (`fs`, `zlib`), Node test runner, HTML/CSS.

---

## File Map

- Modify `index.html`: add explicit readiness badge and reveal image element.
- Modify `style.css`: add HUD readiness states, forge CTA states, and reveal image sizing.
- Modify `js/core/weapon-system.js`: implement first-unlock level inheritance.
- Modify `js/game/game-engine.js`: stop automatic menu opening, publish readiness, expose weapon presentation state, and emit audio events.
- Modify `js/game/ui-controller.js`: render readiness and unambiguous forge actions.
- Modify `js/game/renderer.js`: render PNG atlas frames with fallback to current sprites.
- Modify `js/game/audio-system.js`: route sampled assets, buses, cooldowns, and fallback synthesis.
- Create `js/game/weapon-presentation-data.js`: single source of truth for all weapon silhouettes, frame anchors, icons, and reveal composition.
- Create `js/game/weapon-audio-data.js`: single source of truth for 15 weapon sound signatures and shared cue names.
- Create `scripts/generate-visual-assets.mjs`: deterministic PNG atlas/reveal generator.
- Create `scripts/generate-audio-assets.mjs`: deterministic 44.1 kHz PCM WAV generator.
- Create `scripts/verify-asset-pack.mjs`: dimensions, manifest coverage, bounds, and WAV header checks.
- Create `assets/source/weapon-character-reference.png`: generated art-direction reference retained with the asset source.
- Create `assets/sprites/player-weapons.png` and `assets/sprites/player-weapons.json`: 75-frame runtime atlas.
- Create `assets/sprites/weapon-icons.png` and `assets/sprites/weapon-icons.json`: 15-icon runtime atlas.
- Create `assets/reveals/<weapon-id>.png`: 15 reveal images.
- Create `assets/audio/manifest.json` and 69 WAV files: weapon, combat, progression, event, and UI cues.
- Create `tests/presentation-assets.test.mjs`: asset coverage, frame resolution, renderer selection, and reveal-path tests.
- Create `tests/audio-assets.test.mjs`: audio manifest, WAV validity, routing, and cooldown tests.
- Modify `tests/progression-redesign.test.mjs`: upgrade interruption and readiness regressions.
- Modify `tests/core.test.mjs`: weapon inheritance and player presentation regressions.
- Modify `package.json`: add `assets:visual`, `assets:audio`, and `assets:verify` scripts.
- Modify `README.md`: document the player-controlled upgrade flow and reproducible asset commands.

### Task 1: Player-Controlled Upgrade Readiness

**Files:**
- Modify: `tests/progression-redesign.test.mjs`
- Modify: `js/game/game-engine.js`
- Modify: `js/game/ui-controller.js`
- Modify: `index.html`
- Modify: `style.css`

- [ ] **Step 1: Write failing engine and UI tests**

Add tests proving that a clear grants a draft without calling `openUpgrade()`, and that readiness reaches the HUD:

```js
test('clearing a level grants an upgrade draft without opening the menu', () => {
  const engine = makeClearTransitionEngine();
  let opened = 0;
  engine.openUpgrade = () => { opened += 1; };

  engine.advanceLevelIfClear(1);

  assert.equal(engine.upgradeDraftCharges, 1);
  assert.equal(opened, 0);
  assert.match(engine.message, /按 U/);
});

test('upgrade readiness marks the HUD and exposes forge availability', () => {
  const ui = Object.create(UIController.prototype);
  ui.refs = {
    openUpgradeBtn: makeDatasetButton(),
    upgradeReadyCount: { textContent: '', hidden: true }
  };

  ui.updateUpgradeReadiness({ draftCharges: 2, forgeReady: true });

  assert.equal(ui.refs.openUpgradeBtn.dataset.ready, 'both');
  assert.equal(ui.refs.upgradeReadyCount.textContent, '2');
  assert.equal(ui.refs.upgradeReadyCount.hidden, false);
});

function makeDatasetButton() {
  return { dataset: {} };
}

function makeClearTransitionEngine() {
  const engine = Object.create(GameEngine.prototype);
  Object.assign(engine, {
    level: 1,
    mode: 'normal',
    enemies: [],
    boss: null,
    nextLevelDelayMs: -1,
    upgradeDraftCharges: 0,
    upgradeDraft: [],
    progression: createPlayerProgression(),
    audio: { playUpgradeReady() {} },
    message: ''
  });
  engine.spawnLevel = () => {};
  engine.refreshUpgradeOptions = () => {};
  engine.setMessage = (message) => { engine.message = message; };
  return engine;
}
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `node --test tests/progression-redesign.test.mjs`

Expected: FAIL because the clear still calls `openUpgrade()` and `updateUpgradeReadiness()` does not exist.

- [ ] **Step 3: Implement the readiness state and remove forced opening**

Use one engine-owned readiness object:

```js
getUpgradeReadiness() {
  const weapon = this.getWeaponUpgradeState();
  return {
    draftCharges: this.upgradeDraftCharges ?? 0,
    forgeReady: isWeaponActionReady(weapon, this.gems)
  };
}

function isWeaponActionReady(weapon, gems) {
  if (!weapon) return false;
  if (weapon.masteryState === 'ready') {
    return weapon.masteries.some((mastery) => (gems.advanced ?? 0) >= mastery.cost);
  }
  if (weapon.evolutionState === 'ready') return true;
  return Boolean(weapon.next && weapon.forgeQuote?.affordable);
}
```

After a clear, replace `this.openUpgrade()` with:

```js
this.setMessage('协议强化已就绪，按 U 选择。', 1600);
this.audio?.playUpgradeReady?.();
this.refreshUpgradeOptions();
```

Cache `openUpgradeBtn` and `upgradeReadyCount` in `UIController`, add:

```js
updateUpgradeReadiness({ draftCharges = 0, forgeReady = false } = {}) {
  const ready = draftCharges > 0 && forgeReady
    ? 'both'
    : draftCharges > 0
      ? 'draft'
      : forgeReady ? 'forge' : 'idle';
  this.refs.openUpgradeBtn.dataset.ready = ready;
  this.refs.upgradeReadyCount.textContent = String(draftCharges);
  this.refs.upgradeReadyCount.hidden = draftCharges <= 0;
}
```

Add a badge inside the existing button:

```html
<button id="openUpgradeBtn" class="hud-button upgrade-entry" type="button">
  升级 U <strong id="upgradeReadyCount" class="upgrade-ready-count" hidden>0</strong>
</button>
```

Add restrained breathing and badge styles only for `data-ready="draft"`, `forge`, or `both`.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/progression-redesign.test.mjs`

Expected: all progression redesign tests PASS.

- [ ] **Step 5: Commit the interaction change**

```powershell
git add tests/progression-redesign.test.mjs js/game/game-engine.js js/game/ui-controller.js index.html style.css
git commit -m "fix: keep upgrade choices under player control"
```

### Task 2: New-Weapon Level Inheritance

**Files:**
- Modify: `tests/core.test.mjs`
- Modify: `tests/progression-redesign.test.mjs`
- Modify: `js/core/weapon-system.js`
- Modify: `js/game/game-engine.js`
- Modify: `js/game/ui-controller.js`

- [ ] **Step 1: Write failing inheritance tests**

```js
test('first-time weapon pickup inherits active weapon level minus one', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife'],
    weaponLevels: { basic_knife: 5, combat_knife: 1 }
  };

  const result = applyWeaponGemPickup(loadout, 'combat_knife');

  assert.equal(result.mode, 'unlock');
  assert.equal(result.level, 4);
  assert.equal(loadout.weaponLevels.combat_knife, 4);
});

test('owned weapon keeps its higher saved level when switched back', () => {
  const loadout = {
    activeWeaponId: 'basic_knife',
    unlockedWeapons: ['basic_knife', 'combat_knife'],
    weaponLevels: { basic_knife: 2, combat_knife: 5 }
  };

  applyWeaponGemPickup(loadout, 'combat_knife');
  assert.equal(loadout.weaponLevels.combat_knife, 5);
});
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/core.test.mjs tests/progression-redesign.test.mjs`

Expected: FAIL because a first unlock currently uses the target weapon's default Lv.1 and returns `switch`.

- [ ] **Step 3: Implement inheritance before mutating unlock ownership**

```js
const wasUnlocked = Array.isArray(loadout.unlockedWeapons)
  && loadout.unlockedWeapons.includes(weaponId);
const activeLevel = clamp(Math.floor(loadout.weaponLevels[currentId] ?? 1), 1, 5);
const storedLevel = clamp(Math.floor(loadout.weaponLevels[weaponId] ?? 1), 1, 5);
const switchedLevel = wasUnlocked ? storedLevel : Math.max(1, activeLevel - 1);

if (!wasUnlocked) loadout.unlockedWeapons.push(weaponId);
loadout.activeWeaponId = weaponId;
loadout.weaponLevels[weaponId] = switchedLevel;
```

Return `mode: wasUnlocked ? 'switch' : 'unlock'`. Update reveal copy to `继承锻造等级 Lv.${level}` and keep duplicate conversion unchanged.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/core.test.mjs tests/progression-redesign.test.mjs`

Expected: both files PASS.

- [ ] **Step 5: Commit inheritance behavior**

```powershell
git add tests/core.test.mjs tests/progression-redesign.test.mjs js/core/weapon-system.js js/game/game-engine.js js/game/ui-controller.js
git commit -m "feat: inherit levels on first weapon unlock"
```

### Task 3: Deterministic Visual Asset Pack

**Files:**
- Create: `js/game/weapon-presentation-data.js`
- Create: `scripts/generate-visual-assets.mjs`
- Create: `scripts/verify-asset-pack.mjs`
- Create: `tests/presentation-assets.test.mjs`
- Modify: `package.json`
- Generate: `assets/sprites/player-weapons.png`
- Generate: `assets/sprites/player-weapons.json`
- Generate: `assets/sprites/weapon-icons.png`
- Generate: `assets/sprites/weapon-icons.json`
- Generate: `assets/reveals/*.png`

- [ ] **Step 1: Generate one visual-direction reference with image generation**

Use the image generation tool with this exact art-direction prompt and retain the output at `assets/source/weapon-character-reference.png` as a source reference, not a runtime dependency:

```text
Create a clean pixel-art production reference sheet for one consistent sci-fi hunter character holding fifteen visibly different weapons: throwing blade, great combat blade, long spear, orbiting ring blades, fan knife rack, pulse rifle, dual void repeaters, thunder bow, shoulder chrono cannon, floating singularity lotus, prism staff, two-handed beam emitter, floating rune codex, spirit bell, and corrosive curse sigil. Dark neutral background, strict 16-bit game sprite language, front three-quarter view, readable silhouettes, consistent character face and body proportions, no text, no gradients, no blur, no mockup frame.
```

Inspect the result with `view_image`; use it only to align silhouette and color decisions in the manifest.

- [ ] **Step 2: Write failing coverage tests**

```js
test('every weapon owns five player frames, one icon, and one reveal', () => {
  for (const weaponId of WEAPON_ORDER) {
    const entry = WEAPON_PRESENTATIONS[weaponId];
    assert.deepEqual(Object.keys(entry.frames), ['idle', 'move-a', 'move-b', 'attack-a', 'attack-b']);
    assert.equal(existsSync(resolve(`assets/reveals/${weaponId}.png`)), true);
  }
});

test('generated atlas entries stay inside PNG dimensions', () => {
  const atlas = readJson('assets/sprites/player-weapons.json');
  const png = readPngHeader('assets/sprites/player-weapons.png');
  for (const frame of Object.values(atlas.frames)) {
    assert.ok(frame.x >= 0 && frame.y >= 0);
    assert.ok(frame.x + frame.w <= png.width);
    assert.ok(frame.y + frame.h <= png.height);
  }
});

function readJson(path) {
  return JSON.parse(readFileSync(resolve(path), 'utf8'));
}

function readPngHeader(path) {
  const bytes = readFileSync(resolve(path));
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
```

- [ ] **Step 3: Run the asset tests and verify RED**

Run: `node --test tests/presentation-assets.test.mjs`

Expected: FAIL because the presentation manifest and PNG files do not exist.

- [ ] **Step 4: Define all 15 presentation entries**

Export exactly the five poses and declarative shape data:

```js
export const PLAYER_WEAPON_POSES = Object.freeze(['idle', 'move-a', 'move-b', 'attack-a', 'attack-b']);

export const WEAPON_PRESENTATIONS = Object.freeze({
  basic_knife: presentation('blade', '#00ff88', { grip: [19, 16], muzzle: [29, 12], recoil: 1 }),
  combat_knife: presentation('great-blade', '#5ee7ff', { grip: [18, 17], muzzle: [31, 9], recoil: 2 }),
  pierce_lance: presentation('lance', '#74ffd6', { grip: [17, 17], muzzle: [31, 13], recoil: 1 }),
  orbit_blade: presentation('orbit-ring', '#8d7cff', { grip: [16, 16], muzzle: [29, 8], recoil: 1 }),
  scatter_fang: presentation('knife-rack', '#ffb84a', { grip: [19, 16], muzzle: [30, 11], recoil: 2 }),
  pulse_rifle: presentation('rifle', '#49a7ff', { grip: [18, 17], muzzle: [31, 14], recoil: 3 }),
  void_repeater: presentation('dual-repeater', '#8d7cff', { grip: [18, 16], muzzle: [30, 12], recoil: 2 }),
  thunder_bow: presentation('longbow', '#ffcd54', { grip: [18, 16], muzzle: [31, 13], recoil: 2 }),
  chrono_cannon: presentation('shoulder-cannon', '#ff6f5c', { grip: [17, 16], muzzle: [31, 10], recoil: 4 }),
  singularity_lotus: presentation('floating-lotus', '#ff58d2', { grip: [17, 14], muzzle: [26, 7], recoil: 1 }),
  starfall_staff: presentation('prism-staff', '#5ee7ff', { grip: [18, 17], muzzle: [25, 3], recoil: 1 }),
  prism_beam: presentation('beam-emitter', '#f1fff8', { grip: [17, 17], muzzle: [31, 12], recoil: 3 }),
  rune_codex: presentation('floating-codex', '#74ffd6', { grip: [17, 15], muzzle: [27, 8], recoil: 1 }),
  spirit_bell: presentation('spirit-bell', '#ffcd54', { grip: [19, 15], muzzle: [27, 8], recoil: 2 }),
  corrosive_hex: presentation('curse-sigil', '#ff58d2', { grip: [16, 15], muzzle: [26, 8], recoil: 1 })
});

function presentation(silhouette, color, anchors) {
  return Object.freeze({
    silhouette,
    color,
    ...anchors,
    frames: Object.fromEntries(PLAYER_WEAPON_POSES.map((pose) => [pose, `${silhouette}:${pose}`]))
  });
}
```

The final file must contain all 15 literal weapon IDs; do not infer missing entries at runtime.

- [ ] **Step 5: Implement the dependency-free PNG generator**

Generate RGBA scanlines, prepend filter byte `0` per row, compress with `node:zlib`, and write standard PNG chunks:

```js
function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])) >>> 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}
```

Generate a 32x32 frame atlas with 5 columns and 15 rows, a 64x64 icon atlas, and one 256x256 reveal PNG per weapon. Draw a stable hunter body first, then apply pose offsets and the weapon's unique primitive silhouette. Write JSON entries with source rectangle, hand anchor, muzzle anchor, branch color, and recoil.

- [ ] **Step 6: Add generation and verification scripts**

```json
{
  "scripts": {
    "assets:visual": "node scripts/generate-visual-assets.mjs",
    "assets:verify": "node scripts/verify-asset-pack.mjs"
  }
}
```

- [ ] **Step 7: Generate assets and verify GREEN**

Run:

```powershell
npm run assets:visual
node --test tests/presentation-assets.test.mjs
npm run assets:verify
```

Expected: 75 player frames, 15 icons, 15 reveal images, and all tests PASS.

- [ ] **Step 8: Inspect generated atlases without a browser**

Use `view_image` on `assets/sprites/player-weapons.png`, `assets/sprites/weapon-icons.png`, and at least three reveal PNGs representing blade, gun, and magic families. Reject any atlas with clipped silhouettes or inconsistent feet alignment.

- [ ] **Step 9: Commit visual assets**

```powershell
git add js/game/weapon-presentation-data.js scripts/generate-visual-assets.mjs scripts/verify-asset-pack.mjs tests/presentation-assets.test.mjs package.json assets/source assets/sprites assets/reveals
git commit -m "feat: add complete weapon presentation asset pack"
```

### Task 4: Reveal and Armory Image Integration

**Files:**
- Modify: `index.html`
- Modify: `style.css`
- Modify: `js/game/ui-controller.js`
- Modify: `tests/presentation-assets.test.mjs`

- [ ] **Step 1: Write failing reveal-image tests**

```js
test('new weapon reveal uses the generated illustration and inherited level copy', () => {
  const ui = Object.create(UIController.prototype);
  ui.dismissedLootKeys = new Set();
  ui.visibleLootKey = null;
  ui.refs = {
    lootRevealPanel: { classList: { remove() {} }, style: { setProperty() {} } },
    lootRevealImage: { src: '' },
    lootRevealRarity: { textContent: '' },
    lootRevealTitle: { textContent: '' },
    lootRevealBranch: { textContent: '' },
    lootRevealLore: { textContent: '' },
    lootRevealArt: { dataset: {} },
    lootRevealArtLabel: { textContent: '' }
  };
  ui.updateLootReveal({ weaponId: 'thunder_bow', level: 4, title: '新武器入手：雷相长弓' });
  assert.match(ui.refs.lootRevealImage.src, /assets\/reveals\/thunder_bow\.png$/);
  assert.match(ui.refs.lootRevealBranch.textContent, /继承锻造等级 Lv\.4/);
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/presentation-assets.test.mjs`

Expected: FAIL because `lootRevealImage` is absent.

- [ ] **Step 3: Add image-first reveal rendering with fallback**

Add:

```html
<img id="lootRevealImage" class="loot-reveal-image" alt="" width="256" height="256">
```

Set `src` to `assets/reveals/${weaponId}.png`, update the branch line to `继承锻造等级 Lv.X`, and reveal the existing CSS weapon art only from the image `error` handler.

Reuse icon atlas coordinates in armory cards through CSS background positioning; keep locked entries grayscale.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `node --test tests/presentation-assets.test.mjs tests/core.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit reveal integration**

```powershell
git add index.html style.css js/game/ui-controller.js tests/presentation-assets.test.mjs
git commit -m "feat: show authored weapon reveal and armory art"
```

### Task 5: Five-Frame Weapon-Aware Player Rendering

**Files:**
- Modify: `js/game/renderer.js`
- Modify: `js/game/game-engine.js`
- Modify: `tests/presentation-assets.test.mjs`
- Modify: `tests/visual-identity.test.mjs`

- [ ] **Step 1: Write failing frame-resolution and renderer tests**

```js
test('player frame selection changes by weapon and combat pose', () => {
  assert.equal(resolvePlayerWeaponFrame('combat_knife', 'shoot', 0).key, 'combat_knife:attack-a');
  assert.equal(resolvePlayerWeaponFrame('thunder_bow', 'move', 1).key, 'thunder_bow:move-b');
});

test('renderer mirrors the atlas frame when the player faces left', () => {
  const calls = renderPlayerWithMockContext({ weaponId: 'pulse_rifle', facingX: -1 });
  assert.ok(calls.some((call) => call.name === 'scale' && call.args[0] === -1));
  assert.ok(calls.some((call) => call.name === 'drawImage'));
});

function renderPlayerWithMockContext(player) {
  const calls = [];
  const context = new Proxy({}, {
    get(target, name) {
      if (!(name in target)) target[name] = (...args) => calls.push({ name, args });
      return target[name];
    },
    set(target, name, value) {
      target[name] = value;
      return true;
    }
  });
  const renderer = Object.create(Renderer.prototype);
  renderer.ctx = context;
  renderer.playerWeaponAtlas = { complete: true };
  renderer.drawPlayer({ x: 0, y: 0, width: 24, height: 24, pose: 'idle', visualScale: 1, ...player });
  return calls;
}
```

- [ ] **Step 2: Run the tests and verify RED**

Run: `node --test tests/presentation-assets.test.mjs tests/visual-identity.test.mjs`

Expected: FAIL because frame resolution and atlas rendering do not exist.

- [ ] **Step 3: Add presentation state to the player**

On weapon switch and each pose update, maintain:

```js
this.player.weaponId = this.activeWeaponId;
this.player.facingX = aim.x === 0 ? (this.player.facingX ?? 1) : Math.sign(aim.x);
this.player.moveFrame = Math.floor(this.fireClockMs / 140) % 2;
```

Do not alter player width, height, collision position, or combat origin.

- [ ] **Step 4: Load and draw the atlas**

Export a pure resolver, preload the atlas through `Image`, and draw source rectangles:

```js
const frame = resolvePlayerWeaponFrame(player.weaponId, player.pose, player.moveFrame);
ctx.scale(player.facingX < 0 ? -1 : 1, 1);
ctx.drawImage(atlasImage, frame.x, frame.y, frame.w, frame.h, -visualSize / 2, -visualSize / 2, visualSize, visualSize);
```

If the image is not ready, use the existing `getPlayerSprite()` path. Remove the generic yellow shoot line only after atlas rendering succeeds.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `node --test tests/presentation-assets.test.mjs tests/visual-identity.test.mjs tests/core.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit player rendering**

```powershell
git add js/game/renderer.js js/game/game-engine.js tests/presentation-assets.test.mjs tests/visual-identity.test.mjs
git commit -m "feat: render weapon-specific hunter animations"
```

### Task 6: Generate the Complete WAV Asset Pack

**Files:**
- Create: `js/game/weapon-audio-data.js`
- Create: `scripts/generate-audio-assets.mjs`
- Create: `tests/audio-assets.test.mjs`
- Modify: `scripts/verify-asset-pack.mjs`
- Modify: `package.json`
- Generate: `assets/audio/manifest.json`
- Generate: `assets/audio/**/*.wav`

- [ ] **Step 1: Write failing audio coverage and WAV tests**

```js
test('every weapon ships shot impact and special sounds', () => {
  const manifest = readJson('assets/audio/manifest.json');
  for (const weaponId of WEAPON_ORDER) {
    for (const cue of ['shot', 'impact', 'special']) {
      assert.ok(manifest.cues[`weapon:${weaponId}:${cue}`]);
    }
  }
});

test('all audio files are valid mono 44.1 kHz PCM WAV assets', () => {
  for (const relativePath of Object.values(manifest.cues)) {
    const header = readWavHeader(resolve('assets/audio', relativePath));
    assert.equal(header.sampleRate, 44100);
    assert.equal(header.channels, 1);
    assert.equal(header.bitsPerSample, 16);
  }
});

function readWavHeader(path) {
  const bytes = readFileSync(path);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  return {
    channels: bytes.readUInt16LE(22),
    sampleRate: bytes.readUInt32LE(24),
    bitsPerSample: bytes.readUInt16LE(34)
  };
}
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test tests/audio-assets.test.mjs`

Expected: FAIL because the audio profile, manifest, and WAV files are absent.

- [ ] **Step 3: Define 15 literal audio signatures**

Each entry must define transient, body, tail, duration, gain, and cooldown:

```js
export const WEAPON_AUDIO_PROFILES = Object.freeze({
  basic_knife: profile('blade', { baseHz: 760, sweep: -420, noise: 0.42, durationMs: 90, cooldownMs: 45 }),
  combat_knife: profile('heavy-blade', { baseHz: 390, sweep: -250, noise: 0.58, durationMs: 180, cooldownMs: 90 }),
  pierce_lance: profile('lance', { baseHz: 620, sweep: -180, noise: 0.32, durationMs: 150, cooldownMs: 70 }),
  orbit_blade: profile('orbit', { baseHz: 510, sweep: 170, noise: 0.18, durationMs: 220, cooldownMs: 90 }),
  scatter_fang: profile('scatter', { baseHz: 680, sweep: -330, noise: 0.65, durationMs: 120, cooldownMs: 70 }),
  pulse_rifle: profile('rifle', { baseHz: 240, sweep: 90, noise: 0.24, durationMs: 85, cooldownMs: 38 }),
  void_repeater: profile('void-rifle', { baseHz: 190, sweep: -80, noise: 0.20, durationMs: 110, cooldownMs: 42 }),
  thunder_bow: profile('electric-bow', { baseHz: 430, sweep: 480, noise: 0.12, durationMs: 260, cooldownMs: 100 }),
  chrono_cannon: profile('cannon', { baseHz: 82, sweep: -34, noise: 0.78, durationMs: 420, cooldownMs: 160 }),
  singularity_lotus: profile('gravity', { baseHz: 150, sweep: -70, noise: 0.15, durationMs: 360, cooldownMs: 130 }),
  starfall_staff: profile('magic', { baseHz: 540, sweep: 310, noise: 0.08, durationMs: 260, cooldownMs: 90 }),
  prism_beam: profile('beam', { baseHz: 690, sweep: 120, noise: 0.06, durationMs: 480, cooldownMs: 180 }),
  rune_codex: profile('rune', { baseHz: 470, sweep: -110, noise: 0.10, durationMs: 320, cooldownMs: 120 }),
  spirit_bell: profile('bell', { baseHz: 740, sweep: -20, noise: 0.02, durationMs: 520, cooldownMs: 170 }),
  corrosive_hex: profile('curse', { baseHz: 135, sweep: 95, noise: 0.28, durationMs: 380, cooldownMs: 135 })
});

function profile(type, values) {
  return Object.freeze({ type, gain: 0.72, ...values });
}
```

- [ ] **Step 4: Implement deterministic PCM synthesis**

Use a fixed-seed PRNG, additive oscillators, filtered noise, pitch sweeps, and attack/decay envelopes. Write RIFF/WAVE headers directly:

```js
function writeWav(samples, sampleRate = 44100) {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  samples.forEach((sample, index) => buffer.writeInt16LE(Math.round(clamp(sample, -1, 1) * 32767), 44 + index * 2));
  return buffer;
}
```

Generate exactly 69 WAV files: 45 weapon cues, 6 combat cues, 6 progression cues, 7 event cues, and 5 UI cues.

- [ ] **Step 5: Add scripts and generate assets**

```json
{
  "scripts": {
    "assets:audio": "node scripts/generate-audio-assets.mjs",
    "assets:verify": "node scripts/verify-asset-pack.mjs"
  }
}
```

Run:

```powershell
npm run assets:audio
node --test tests/audio-assets.test.mjs
npm run assets:verify
```

Expected: 69 generated files and all audio checks PASS.

- [ ] **Step 6: Commit the audio pack**

```powershell
git add js/game/weapon-audio-data.js scripts/generate-audio-assets.mjs scripts/verify-asset-pack.mjs tests/audio-assets.test.mjs package.json assets/audio
git commit -m "feat: ship complete weapon and combat sound pack"
```

### Task 7: Sample Playback, Mixing, and Fallback

**Files:**
- Modify: `js/game/audio-system.js`
- Modify: `tests/audio-assets.test.mjs`
- Modify: `tests/core.test.mjs`

- [ ] **Step 1: Write failing routing and cooldown tests**

```js
test('weapon shots route to their authored sample key', async () => {
  const played = [];
  const audio = new AudioFeedback({ assetPlayer: { play: (key) => played.push(key), activate: async () => true } });
  await audio.activate();
  audio.playShot({ id: 'thunder_bow' });
  assert.deepEqual(played, ['weapon:thunder_bow:shot']);
});

test('high-rate shots respect the weapon retrigger cooldown', () => {
  let now = 100;
  const played = [];
  const audio = new AudioFeedback({
    clock: () => now,
    assetPlayer: { play: (key) => { played.push(key); return true; }, activate: async () => true }
  });
  audio.playShot({ id: 'pulse_rifle' });
  now = 110;
  audio.playShot({ id: 'pulse_rifle' });
  now = 160;
  audio.playShot({ id: 'pulse_rifle' });
  assert.equal(played.length, 2);
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test tests/audio-assets.test.mjs tests/core.test.mjs`

Expected: FAIL because only oscillator cues exist.

- [ ] **Step 3: Add manifest loading and four buses**

Create `weapon`, `impact`, `ui`, and `event` gain nodes feeding a dynamics compressor and master gain. Load and decode manifest assets after the first user gesture. Keep constructor injection for tests:

```js
constructor(options = {}) {
  this.assetPlayer = options.assetPlayer ?? new WebAudioAssetPlayer(options);
  this.clock = options.clock ?? (() => performance.now());
  this.lastPlayedAt = new Map();
}
```

- [ ] **Step 4: Route cue methods and retain synthesis fallback**

Route `playShot`, `playImpact`, `playHighlight`, `playReveal`, `playClear`, `playUpgradeReady`, `playUpgrade`, `playForge`, `playEvolve`, `playBossEnter`, `playPlayerHit`, and `playPerfectDodge`. When `assetPlayer.play()` returns false, call the existing `playCue()` oscillator implementation.

Apply profile cooldowns and a maximum of eight simultaneous weapon/impact voices. Apply +/-2.5% playback-rate variation only to repeated weapon cues.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `node --test tests/audio-assets.test.mjs tests/core.test.mjs`

Expected: PASS, including fallback-history assertions.

- [ ] **Step 6: Commit playback system**

```powershell
git add js/game/audio-system.js tests/audio-assets.test.mjs tests/core.test.mjs
git commit -m "feat: route layered audio assets with safe fallback"
```

### Task 8: Wire Progression and Combat Audio Events

**Files:**
- Modify: `js/game/game-engine.js`
- Modify: `js/game/combat-system.js`
- Modify: `tests/progression-redesign.test.mjs`
- Modify: `tests/core.test.mjs`
- Modify: `tests/combat-resource.test.mjs`

- [ ] **Step 1: Write failing event-wiring tests**

Add spies that assert these event boundaries:

```js
test('successful forge and evolution use distinct audio events', () => {
  const events = [];
  const engine = makeForgeEngine({ level: 1, catalysts: [] });
  engine.gems.ultimate = 8;
  engine.audio = { playForge: () => events.push('forge') };
  engine.performUpgrade('weapon');
  assert.deepEqual(events, ['forge']);
});

test('player shield hit and health hit emit different cues', () => {
  assert.equal(resolvePlayerHitCue({ shieldAbsorbed: true }), 'shield-hit');
  assert.equal(resolvePlayerHitCue({ shieldAbsorbed: false }), 'player-hit');
});

export function resolvePlayerHitCue(result) {
  return result.shieldAbsorbed ? 'shield-hit' : 'player-hit';
}
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `node --test tests/progression-redesign.test.mjs tests/core.test.mjs tests/combat-resource.test.mjs`

Expected: FAIL because these audio methods are not called.

- [ ] **Step 3: Wire stable event boundaries**

Call audio only from committed game events:

- Draft grant: `playUpgradeReady()` once per clear.
- Normal upgrade success: `playUpgrade()`.
- Weapon level purchase: `playForge()`.
- Evolution or mastery lock: `playEvolve()`.
- Unaffordable action: `playDenied()` with a 180 ms cooldown.
- Shield absorption: `playShieldHit()`.
- Health damage: `playPlayerHit()`.
- Perfect dodge: `playPerfectDodge()`.
- Boss spawn: `playBossEnter()` once.
- Boss death: existing `playClear(true)` routed to `boss-kill`.

Do not emit impact audio once per damage tick for zones, beams, or curses; emit on their authored pulse boundary.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test tests/progression-redesign.test.mjs tests/core.test.mjs tests/combat-resource.test.mjs tests/audio-assets.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit event wiring**

```powershell
git add js/game/game-engine.js js/game/combat-system.js tests/progression-redesign.test.mjs tests/core.test.mjs tests/combat-resource.test.mjs
git commit -m "feat: add distinct progression and combat audio feedback"
```

### Task 9: Documentation and Final Verification

**Files:**
- Modify: `README.md`
- Modify: `docs/narrative-integration.md`
- Modify: `docs/project-intro-for-expert-review.md`

- [ ] **Step 1: Update player-facing and developer documentation**

Document these confirmed rules:

```text
- 清关只积累升级机会，不自动打开菜单；按 U 主动选择。
- 首次获得新武器时继承当前武器等级减一，最低 Lv.1。
- 15 把武器均具有五帧持械角色表现和独立音效签名。
- npm run assets:visual / assets:audio / assets:verify 可重建和验证资产。
```

- [ ] **Step 2: Run the full automated suite**

Run: `npm test`

Expected: all tests PASS with zero failures.

- [ ] **Step 3: Rebuild and verify all assets from source**

Run:

```powershell
npm run assets:visual
npm run assets:audio
npm run assets:verify
```

Expected: exactly 75 player frames, 15 icons, 15 reveals, and 69 valid WAV files.

- [ ] **Step 4: Run balance and syntax regressions**

Run:

```powershell
npm run balance
node --check js/game/game-engine.js
node --check js/game/ui-controller.js
node --check js/game/renderer.js
node --check js/game/audio-system.js
git diff --check
```

Expected: all commands exit `0`; the previous economy and TTK budgets remain unchanged.

- [ ] **Step 5: Verify the local service without prohibited plugins**

Start or reuse port 5174 and use command-line HTTP only:

```powershell
$env:PORT=5174
npm run serve
```

In another shell:

```powershell
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5174/).StatusCode
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5174/assets/audio/manifest.json).StatusCode
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5174/assets/sprites/player-weapons.png).StatusCode
```

Expected: all three responses are `200`. Do not invoke Browser, Chrome, Computer Use, or resume any prior browser operation.

- [ ] **Step 6: Inspect final image assets locally**

Use `view_image` on both atlases and at least five reveal images covering blade, rifle, cannon, magic, and summon families. Confirm distinct silhouettes and stable framing.

- [ ] **Step 7: Commit documentation and any final scoped corrections**

```powershell
git add README.md docs/narrative-integration.md docs/project-intro-for-expert-review.md
git commit -m "docs: document player-controlled upgrades and asset pipeline"
```

## Completion Criteria

- No level transition opens the upgrade panel automatically.
- The HUD and weapon card make every currently executable upgrade obvious.
- Every first-time weapon unlock follows `max(1, oldLevel - 1)`.
- All 15 weapons visibly alter the player's held silhouette across five authored frames.
- The repository contains and serves all declared PNG and WAV assets.
- Weapon, hit, progression, reveal, Boss, and UI sounds are routed distinctly with cooldown protection.
- Asset generation is deterministic and independently verifiable.
- Full tests, asset verification, balance audit, syntax checks, and command-line HTTP smoke all pass.
