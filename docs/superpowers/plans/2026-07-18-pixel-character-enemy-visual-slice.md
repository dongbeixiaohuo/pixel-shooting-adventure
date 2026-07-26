# 像素角色与敌人视觉垂直切片 Implementation Plan

> **执行状态（2026-07-26）：原始范围已完成并合入 `main`。** 原始五对象切片由 `f2ce127` 至 `9c69181` 完成，后续在 `4584251` 扩展到全部 10 类普通敌人，并进一步补齐全部 15 把玩家武器、普通敌人分层实机尺寸和存活敌人动画状态接入。运行时现有 26 张高精度角色图集、553 个动画帧，完整自动测试基线为 269 项通过。下方未勾选框保留原始执行配方，不再作为当前进度跟踪器；当前权威状态见 [`../../implementation-progress.md`](../../implementation-progress.md)。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 制作并接入玩家符文投射刃、冲锋兵、狙击手、坦克和藤冠猎手的原创高精度像素动画图集，使角色在实际游戏尺寸下具有清楚轮廓、持械动作、攻击前摇、受击和死亡表现。

**Architecture:** `character-animation-data.js` 是运行时帧布局的唯一代码来源，图集构建器根据同一份布局把原创源图规范化为 PNG 和 JSON。独立视觉状态机只读取或响应现有战斗事件，不反向改变 AI、碰撞、伤害或时间规则；`CharacterSpriteRenderer` 最初优先绘制五个切片图集，当前注册表已扩展到 26 张，加载失败或对象未覆盖时仍回退现有精灵。

**Tech Stack:** HTML5 Canvas 2D、原生 ES Modules、Node.js test runner、`pngjs` 7.0.0（仅开发期图集处理）、现有 `png-surface.mjs`、OpenAI image generation 与本地 `view_image` 验收。

---

## 范围检查

本规格同时涉及资产、渲染和战斗视觉状态，但三者共同产出一个可独立试玩的垂直切片，不能拆成互不依赖的子项目。原始范围不含其他普通敌人、其余 14 把玩家武器或后续 Boss；后续独立扩展已经完成另外 7 类普通敌人和全部玩家武器，后续 Boss 图集仍未补齐。

## 文件结构

### 新增代码

- `js/game/character-animation-data.js`：五个图集的尺寸、锚点、状态帧和纯函数帧解析。
- `js/game/character-visual-system.js`：视觉状态优先级、世界时间推进、朝向和死亡残影生命周期。
- `js/game/character-sprite-renderer.js`：图集图片加载、整数像素定位、水平镜像和 Canvas 绘制。
- `scripts/character-atlas-config.mjs`：源图路径、运行时输出路径和每个角色的有限色板。
- `scripts/lib/character-atlas-tools.mjs`：PNG 解码、按网格缩采样、透明度二值化、调色板量化、元数据和联系表生成。
- `scripts/build-character-atlases.mjs`：把五张已批准源图构建为运行时 PNG/JSON。
- `scripts/render-character-contact-sheet.mjs`：生成正常色和纯黑轮廓验收图。
- `tests/character-animation.test.mjs`：动画清单、帧边界、非循环钳制和持续时间测试。
- `tests/character-visual-system.test.mjs`：视觉状态优先级、冻结、朝向和死亡生命周期测试。
- `tests/character-atlas-tools.test.mjs`：图集规范化、非空、帧差异和轮廓差异测试。
- `tests/character-sprite-renderer.test.mjs`：Canvas 整数坐标、镜像和未加载回退测试。

### 新增资产

- `assets/source/characters/hunter-basic-knife-source.png`
- `assets/source/characters/charger-source.png`
- `assets/source/characters/sniper-source.png`
- `assets/source/characters/tank-source.png`
- `assets/source/characters/rhythm-gatekeeper-source.png`
- `assets/sprites/characters/hunter-basic-knife.png`
- `assets/sprites/characters/hunter-basic-knife.json`
- `assets/sprites/enemies/charger.png` 与 `charger.json`
- `assets/sprites/enemies/sniper.png` 与 `sniper.json`
- `assets/sprites/enemies/tank.png` 与 `tank.json`
- `assets/sprites/bosses/rhythm-gatekeeper.png` 与 `rhythm-gatekeeper.json`

### 修改文件

- `package.json`：增加 `pngjs` 和角色图集命令；`package-lock.json` 由固定版本安装首次生成。
- `js/game/renderer.js`：接入动画图集，保留旧玩家、敌人和 Boss 精灵回退。
- `js/game/game-engine.js`：触发玩家视觉状态、推进视觉时间并输出死亡残影。
- `js/game/encounter-system.js`：为新建敌人和 Boss 初始化视觉状态。
- `js/game/enemy-ai-system.js`：把现有狙击和 Boss 预警、开火、阶段切换映射到视觉状态。
- `js/game/combat-system.js`：在真实接触伤害发生时报告攻击来源，不修改伤害结果。
- `scripts/verify-asset-pack.mjs`：验证五个图集及元数据。
- `tests/core.test.mjs`、`tests/enemy-ai.test.mjs`、`tests/combat-resource.test.mjs`、`tests/presentation-assets.test.mjs`：覆盖真实事件接入和回退。
- `README.md`：记录角色资产构建与非浏览器验收命令。

## Task 1: 建立动画清单与纯帧解析器

**Files:**
- Create: `js/game/character-animation-data.js`
- Create: `tests/character-animation.test.mjs`

- [ ] **Step 1: 先写动画清单失败测试**

创建 `tests/character-animation.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHARACTER_ANIMATION_SPECS,
  getCharacterAnimationDuration,
  getCharacterAnimationSpec,
  resolveCharacterAnimationFrame
} from '../js/game/character-animation-data.js';

const requiredStates = {
  'player:basic_knife': ['idle', 'move', 'windup', 'attack', 'hurt', 'death'],
  'enemy:charger': ['idle', 'move', 'windup', 'attack', 'hurt', 'death'],
  'enemy:sniper': ['idle', 'move', 'windup', 'attack', 'hurt', 'death'],
  'enemy:tank': ['idle', 'move', 'windup', 'attack', 'hurt', 'death'],
  'boss:rhythm_gatekeeper': ['idle', 'move', 'windup', 'attack', 'hurt', 'phase', 'death']
};

test('visual slice declares exact logical sizes and required states', () => {
  assert.equal(CHARACTER_ANIMATION_SPECS['player:basic_knife'].frameWidth, 48);
  assert.equal(CHARACTER_ANIMATION_SPECS['enemy:charger'].frameWidth, 32);
  assert.equal(CHARACTER_ANIMATION_SPECS['enemy:sniper'].frameWidth, 32);
  assert.equal(CHARACTER_ANIMATION_SPECS['enemy:tank'].frameWidth, 48);
  assert.equal(CHARACTER_ANIMATION_SPECS['boss:rhythm_gatekeeper'].frameWidth, 96);
  for (const [key, states] of Object.entries(requiredStates)) {
    assert.deepEqual(Object.keys(CHARACTER_ANIMATION_SPECS[key].states), states);
  }
});

test('animation resolver loops idle and clamps death on its final frame', () => {
  const idle = resolveCharacterAnimationFrame({
    kind: 'player', weaponId: 'basic_knife', state: 'idle', elapsedMs: 9999
  });
  const death = resolveCharacterAnimationFrame({
    kind: 'player', weaponId: 'basic_knife', state: 'death', elapsedMs: 9999
  });
  assert.ok(idle.frameIndex >= 0 && idle.frameIndex < 4);
  assert.equal(death.frameIndex, 5);
  assert.equal(death.sourceX, 5 * 48);
  assert.equal(death.sourceY, 5 * 48);
});

test('unknown subjects return null and animation duration is deterministic', () => {
  assert.equal(getCharacterAnimationSpec({ kind: 'enemy', id: 'dodger' }), null);
  assert.equal(resolveCharacterAnimationFrame({ kind: 'player', weaponId: 'pulse_rifle' }), null);
  assert.equal(getCharacterAnimationDuration({ kind: 'enemy', id: 'charger' }, 'death'), 360);
});
```

- [ ] **Step 2: 运行测试确认模块尚不存在**

Run: `node --test tests/character-animation.test.mjs`

Expected: FAIL，错误包含 `ERR_MODULE_NOT_FOUND` 和 `character-animation-data.js`。

- [ ] **Step 3: 实现五个精确动画规格和解析函数**

创建 `js/game/character-animation-data.js`。状态数组元素依次是 `row`、帧索引、单帧毫秒、是否循环：

```js
const defineState = (row, frames, frameMs, loop = true) => Object.freeze({
  row,
  frames: Object.freeze(frames),
  frameMs,
  loop
});

const defineSpec = (value) => Object.freeze({
  ...value,
  anchor: Object.freeze(value.anchor),
  states: Object.freeze(value.states)
});

const normalEnemyStates = () => ({
  idle: defineState(0, [0, 1], 180),
  move: defineState(1, [0, 1, 2, 3], 90),
  windup: defineState(2, [0, 1], 110, false),
  attack: defineState(3, [0, 1], 80, false),
  hurt: defineState(4, [0, 1], 70, false),
  death: defineState(5, [0, 1, 2, 3], 90, false)
});

export const CHARACTER_ANIMATION_SPECS = Object.freeze({
  'player:basic_knife': defineSpec({
    key: 'player:basic_knife',
    kind: 'player',
    id: 'hunter',
    weaponId: 'basic_knife',
    image: 'assets/sprites/characters/hunter-basic-knife.png',
    metadata: 'assets/sprites/characters/hunter-basic-knife.json',
    frameWidth: 48,
    frameHeight: 48,
    columns: 6,
    rows: 6,
    drawWidth: 48,
    drawHeight: 48,
    anchor: { x: 24, y: 43 },
    states: {
      idle: defineState(0, [0, 1, 2, 3], 160),
      move: defineState(1, [0, 1, 2, 3, 4, 5], 80),
      windup: defineState(2, [0, 1], 90, false),
      attack: defineState(3, [0, 1, 2, 3], 70, false),
      hurt: defineState(4, [0, 1], 80, false),
      death: defineState(5, [0, 1, 2, 3, 4, 5], 100, false)
    }
  }),
  'enemy:charger': defineSpec({
    key: 'enemy:charger', kind: 'enemy', id: 'charger',
    image: 'assets/sprites/enemies/charger.png', metadata: 'assets/sprites/enemies/charger.json',
    frameWidth: 32, frameHeight: 32, columns: 4, rows: 6,
    drawWidth: 32, drawHeight: 32, anchor: { x: 16, y: 29 },
    states: normalEnemyStates()
  }),
  'enemy:sniper': defineSpec({
    key: 'enemy:sniper', kind: 'enemy', id: 'sniper',
    image: 'assets/sprites/enemies/sniper.png', metadata: 'assets/sprites/enemies/sniper.json',
    frameWidth: 32, frameHeight: 32, columns: 4, rows: 6,
    drawWidth: 32, drawHeight: 32, anchor: { x: 16, y: 29 },
    states: normalEnemyStates()
  }),
  'enemy:tank': defineSpec({
    key: 'enemy:tank', kind: 'enemy', id: 'tank',
    image: 'assets/sprites/enemies/tank.png', metadata: 'assets/sprites/enemies/tank.json',
    frameWidth: 48, frameHeight: 48, columns: 4, rows: 6,
    drawWidth: 48, drawHeight: 48, anchor: { x: 24, y: 43 },
    states: normalEnemyStates()
  }),
  'boss:rhythm_gatekeeper': defineSpec({
    key: 'boss:rhythm_gatekeeper', kind: 'boss', id: 'rhythm_gatekeeper',
    image: 'assets/sprites/bosses/rhythm-gatekeeper.png', metadata: 'assets/sprites/bosses/rhythm-gatekeeper.json',
    frameWidth: 96, frameHeight: 96, columns: 8, rows: 7,
    drawWidth: 96, drawHeight: 96, anchor: { x: 48, y: 86 },
    states: {
      idle: defineState(0, [0, 1, 2, 3], 170),
      move: defineState(1, [0, 1, 2, 3], 120),
      windup: defineState(2, [0, 1, 2], 120, false),
      attack: defineState(3, [0, 1, 2, 3, 4, 5], 85, false),
      hurt: defineState(4, [0, 1], 90, false),
      phase: defineState(5, [0, 1, 2, 3, 4, 5], 100, false),
      death: defineState(6, [0, 1, 2, 3, 4, 5, 6, 7], 120, false)
    }
  })
});

export function getCharacterAnimationSpec(subject = {}) {
  const key = subject.kind === 'player'
    ? `player:${subject.weaponId ?? ''}`
    : `${subject.kind ?? ''}:${subject.id ?? ''}`;
  return CHARACTER_ANIMATION_SPECS[key] ?? null;
}

export function resolveCharacterAnimationFrame(subject = {}) {
  const spec = getCharacterAnimationSpec(subject);
  if (!spec) return null;
  const stateName = spec.states[subject.state] ? subject.state : 'idle';
  const state = spec.states[stateName];
  const elapsedMs = Math.max(0, subject.elapsedMs ?? 0);
  const rawIndex = Math.floor(elapsedMs / state.frameMs);
  const frameIndex = state.loop
    ? rawIndex % state.frames.length
    : Math.min(rawIndex, state.frames.length - 1);
  const column = state.frames[frameIndex];
  return {
    key: spec.key,
    image: spec.image,
    state: stateName,
    frameIndex,
    sourceX: column * spec.frameWidth,
    sourceY: state.row * spec.frameHeight,
    sourceWidth: spec.frameWidth,
    sourceHeight: spec.frameHeight,
    drawWidth: spec.drawWidth,
    drawHeight: spec.drawHeight,
    anchor: spec.anchor
  };
}

export function getCharacterAnimationDuration(subject, stateName) {
  const spec = getCharacterAnimationSpec(subject);
  const state = spec?.states[stateName];
  return state ? state.frames.length * state.frameMs : 0;
}
```

- [ ] **Step 4: 运行清单测试**

Run: `node --test tests/character-animation.test.mjs`

Expected: 3 tests PASS。

- [ ] **Step 5: 提交动画清单**

```powershell
git add js/game/character-animation-data.js tests/character-animation.test.mjs
git commit -m "feat: define character animation manifests"
```

## Task 2: 建立纯视觉状态机

**Files:**
- Create: `js/game/character-visual-system.js`
- Create: `tests/character-visual-system.test.mjs`

- [ ] **Step 1: 写状态优先级和冻结失败测试**

创建 `tests/character-visual-system.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  advanceCharacterVisual,
  advanceDeathVisuals,
  createCharacterVisual,
  createDeathVisual,
  setCharacterVisualState
} from '../js/game/character-visual-system.js';

test('locked hurt state rejects movement until its duration expires', () => {
  const entity = { x: 10, y: 10, visual: createCharacterVisual('idle', 10, 10) };
  assert.equal(setCharacterVisualState(entity, 'hurt', 160), true);
  entity.x = 20;
  advanceCharacterVisual(entity, 80);
  assert.equal(entity.visual.state, 'hurt');
  assert.equal(entity.visual.elapsedMs, 80);
  entity.x = 21;
  advanceCharacterVisual(entity, 80);
  assert.equal(entity.visual.state, 'move');
  assert.equal(entity.visual.facingX, 1);
});

test('zero world delta does not advance combat animation', () => {
  const entity = { x: 0, y: 0, visual: createCharacterVisual('attack', 0, 0) };
  entity.visual.lockMs = 280;
  advanceCharacterVisual(entity, 0);
  assert.equal(entity.visual.elapsedMs, 0);
  assert.equal(entity.visual.lockMs, 280);
});

test('death visuals expire after the authored death duration', () => {
  const source = {
    type: 'charger', x: 100, y: 80, width: 24, height: 24,
    color: '#31d17f', visual: createCharacterVisual('hurt', 100, 80)
  };
  const death = createDeathVisual(source, { kind: 'enemy', id: 'charger' });
  const visuals = [death];
  advanceDeathVisuals(visuals, 359);
  assert.equal(visuals.length, 1);
  advanceDeathVisuals(visuals, 1);
  assert.equal(visuals.length, 0);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/character-visual-system.test.mjs`

Expected: FAIL，错误包含 `ERR_MODULE_NOT_FOUND`。

- [ ] **Step 3: 实现独立视觉状态机**

创建 `js/game/character-visual-system.js`：

```js
import { getCharacterAnimationDuration } from './character-animation-data.js';

const STATE_PRIORITY = Object.freeze({
  idle: 0,
  move: 10,
  windup: 40,
  attack: 50,
  hurt: 70,
  phase: 80,
  death: 100
});

export function createCharacterVisual(state = 'idle', x = 0, y = 0) {
  return {
    state,
    elapsedMs: 0,
    lockMs: 0,
    facingX: 1,
    lastX: x,
    lastY: y
  };
}

export function setCharacterVisualState(entity, state, durationMs = 0, options = {}) {
  entity.visual ??= createCharacterVisual('idle', entity.x, entity.y);
  const currentPriority = STATE_PRIORITY[entity.visual.state] ?? 0;
  const nextPriority = STATE_PRIORITY[state] ?? 0;
  if (!options.force && entity.visual.lockMs > 0 && nextPriority < currentPriority) return false;
  if (entity.visual.state !== state || options.restart) entity.visual.elapsedMs = 0;
  entity.visual.state = state;
  entity.visual.lockMs = Math.max(entity.visual.lockMs, durationMs);
  return true;
}

export function advanceCharacterVisual(entity, deltaMs) {
  entity.visual ??= createCharacterVisual('idle', entity.x, entity.y);
  if (deltaMs <= 0 || entity.visual.state === 'death') return entity.visual;
  const dx = entity.x - entity.visual.lastX;
  const dy = entity.y - entity.visual.lastY;
  const moving = Math.hypot(dx, dy) > 0.01;
  if (Math.abs(dx) > 0.01) entity.visual.facingX = Math.sign(dx);
  entity.visual.elapsedMs += deltaMs;
  entity.visual.lockMs = Math.max(0, entity.visual.lockMs - deltaMs);
  entity.visual.lastX = entity.x;
  entity.visual.lastY = entity.y;
  if (entity.visual.lockMs === 0 && !['idle', 'move'].includes(entity.visual.state)) {
    entity.visual.state = moving ? 'move' : 'idle';
    entity.visual.elapsedMs = 0;
  } else if (entity.visual.lockMs === 0) {
    const baseState = moving ? 'move' : 'idle';
    if (baseState !== entity.visual.state) {
      entity.visual.state = baseState;
      entity.visual.elapsedMs = 0;
    }
  }
  return entity.visual;
}

export function createDeathVisual(entity, subject) {
  const durationMs = getCharacterAnimationDuration(subject, 'death');
  if (durationMs <= 0) return null;
  return {
    ...subject,
    x: entity.x,
    y: entity.y,
    width: entity.width,
    height: entity.height,
    color: entity.color,
    rotation: entity.rotation ?? 0,
    durationMs,
    visual: {
      ...createCharacterVisual('death', entity.x, entity.y),
      facingX: entity.visual?.facingX ?? entity.facingX ?? 1
    }
  };
}

export function advanceDeathVisuals(visuals, deltaMs) {
  if (deltaMs <= 0) return visuals;
  for (let index = visuals.length - 1; index >= 0; index -= 1) {
    const visual = visuals[index];
    visual.visual.elapsedMs += deltaMs;
    if (visual.visual.elapsedMs >= visual.durationMs) visuals.splice(index, 1);
  }
  return visuals;
}
```

- [ ] **Step 4: 运行状态测试**

Run: `node --test tests/character-visual-system.test.mjs`

Expected: 3 tests PASS。

- [ ] **Step 5: 提交视觉状态机**

```powershell
git add js/game/character-visual-system.js tests/character-visual-system.test.mjs
git commit -m "feat: add character visual state machine"
```

## Task 3: 建立图集规范化与验证工具

**Files:**
- Modify: `package.json`
- Create: `package-lock.json`
- Create: `scripts/character-atlas-config.mjs`
- Create: `scripts/lib/character-atlas-tools.mjs`
- Create: `scripts/build-character-atlases.mjs`
- Create: `tests/character-atlas-tools.test.mjs`

- [ ] **Step 1: 安装唯一的开发期 PNG 依赖**

Run: `npm install --save-dev pngjs@7.0.0`

Expected: `package.json` 出现 `devDependencies.pngjs`，`npm audit` 报告 0 vulnerabilities。

- [ ] **Step 2: 写合成图集规范化失败测试**

创建 `tests/character-atlas-tools.test.mjs`，使用 2x1 合成源图验证透明度、最近色量化和帧差异：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

import {
  buildAtlasMetadata,
  normalizeAtlas,
  rgbaSignature
} from '../scripts/lib/character-atlas-tools.mjs';

test('normalizer splits cells quantizes colors and preserves distinct frames', () => {
  const source = new PNG({ width: 8, height: 4 });
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const index = (y * 8 + x) * 4;
      source.data[index] = x < 4 ? 250 : 10;
      source.data[index + 1] = x < 4 ? 20 : 240;
      source.data[index + 2] = 20;
      source.data[index + 3] = 255;
    }
  }
  const output = normalizeAtlas(source, {
    columns: 2,
    rows: 1,
    frameWidth: 2,
    frameHeight: 2,
    palette: ['#ff0000', '#00ff00'],
    alphaThreshold: 96
  });
  assert.equal(output.width, 4);
  assert.equal(output.height, 2);
  assert.notEqual(rgbaSignature(output, 0, 0, 2, 2), rgbaSignature(output, 2, 0, 2, 2));
});

test('metadata expands every authored state into bounded frame rectangles', () => {
  const metadata = buildAtlasMetadata({
    image: 'test.png', frameWidth: 8, frameHeight: 8, columns: 2, rows: 2,
    drawWidth: 8, drawHeight: 8, anchor: { x: 4, y: 7 },
    states: {
      idle: { row: 0, frames: [0, 1], frameMs: 100, loop: true },
      death: { row: 1, frames: [0, 1], frameMs: 120, loop: false }
    }
  });
  assert.deepEqual(metadata.frames['death:1'], { x: 8, y: 8, w: 8, h: 8 });
  assert.equal(metadata.anchor.y, 7);
});
```

- [ ] **Step 3: 运行工具测试确认失败**

Run: `node --test tests/character-atlas-tools.test.mjs`

Expected: FAIL，错误包含 `ERR_MODULE_NOT_FOUND` 和 `character-atlas-tools.mjs`。

- [ ] **Step 4: 实现 PNG 网格规范化工具**

在 `scripts/lib/character-atlas-tools.mjs` 导出以下完整 API：

```js
import { PNG } from 'pngjs';

export function normalizeAtlas(source, options) {
  const output = new PNG({
    width: options.columns * options.frameWidth,
    height: options.rows * options.frameHeight
  });
  const palette = options.palette.map(hexToRgb);
  for (let row = 0; row < options.rows; row += 1) {
    for (let column = 0; column < options.columns; column += 1) {
      for (let y = 0; y < options.frameHeight; y += 1) {
        for (let x = 0; x < options.frameWidth; x += 1) {
          const sx = Math.min(source.width - 1, Math.floor((column + (x + 0.5) / options.frameWidth) * source.width / options.columns));
          const sy = Math.min(source.height - 1, Math.floor((row + (y + 0.5) / options.frameHeight) * source.height / options.rows));
          const sourceIndex = (sy * source.width + sx) * 4;
          const targetX = column * options.frameWidth + x;
          const targetY = row * options.frameHeight + y;
          const targetIndex = (targetY * output.width + targetX) * 4;
          const alpha = source.data[sourceIndex + 3];
          if (alpha < options.alphaThreshold) continue;
          const color = nearestColor([
            source.data[sourceIndex],
            source.data[sourceIndex + 1],
            source.data[sourceIndex + 2]
          ], palette);
          output.data[targetIndex] = color[0];
          output.data[targetIndex + 1] = color[1];
          output.data[targetIndex + 2] = color[2];
          output.data[targetIndex + 3] = 255;
        }
      }
    }
  }
  return output;
}

export function buildAtlasMetadata(spec) {
  const frames = {};
  for (const [stateName, state] of Object.entries(spec.states)) {
    state.frames.forEach((column, index) => {
      frames[`${stateName}:${index}`] = {
        x: column * spec.frameWidth,
        y: state.row * spec.frameHeight,
        w: spec.frameWidth,
        h: spec.frameHeight
      };
    });
  }
  return {
    image: spec.image.split('/').at(-1),
    frameWidth: spec.frameWidth,
    frameHeight: spec.frameHeight,
    drawWidth: spec.drawWidth,
    drawHeight: spec.drawHeight,
    anchor: spec.anchor,
    states: spec.states,
    frames
  };
}

export function rgbaSignature(png, x, y, width, height) {
  const bytes = [];
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const index = (py * png.width + px) * 4;
      bytes.push(png.data[index], png.data[index + 1], png.data[index + 2], png.data[index + 3]);
    }
  }
  return Buffer.from(bytes).toString('base64');
}

export function alphaSignature(png, x, y, width, height) {
  const bytes = [];
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      const alpha = png.data[(py * png.width + px) * 4 + 3];
      bytes.push(alpha > 0 ? 1 : 0);
    }
  }
  return Buffer.from(bytes).toString('base64');
}

export function countOpaquePixels(png, x, y, width, height) {
  let count = 0;
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) {
      if (png.data[(py * png.width + px) * 4 + 3] > 0) count += 1;
    }
  }
  return count;
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function nearestColor(source, palette) {
  return palette.reduce((best, color) => {
    const score = (source[0] - color[0]) ** 2 + (source[1] - color[1]) ** 2 + (source[2] - color[2]) ** 2;
    return score < best.score ? { color, score } : best;
  }, { color: palette[0], score: Number.POSITIVE_INFINITY }).color;
}
```

- [ ] **Step 5: 声明五张源图和有限色板**

创建 `scripts/character-atlas-config.mjs`，每项复用 `CHARACTER_ANIMATION_SPECS` 的尺寸和状态，并声明以下源图及色板：

```js
import { CHARACTER_ANIMATION_SPECS } from '../js/game/character-animation-data.js';

const COMMON = ['#061019', '#132b35', '#f1fff8', '#f0b889'];

export const CHARACTER_ATLAS_JOBS = Object.freeze([
  job('player:basic_knife', 'assets/source/characters/hunter-basic-knife-source.png', [
    ...COMMON, '#1d4960', '#3183a8', '#5ee7ff', '#00ff88', '#ffcd54', '#8d7cff'
  ]),
  job('enemy:charger', 'assets/source/characters/charger-source.png', [
    ...COMMON, '#173b26', '#28683f', '#31d17f', '#7dff9b', '#ff6f5c', '#ffb84a'
  ]),
  job('enemy:sniper', 'assets/source/characters/sniper-source.png', [
    ...COMMON, '#4c3217', '#8a5c1e', '#ffcd54', '#fff2a8', '#ff6f5c', '#5ee7ff'
  ]),
  job('enemy:tank', 'assets/source/characters/tank-source.png', [
    ...COMMON, '#142f20', '#245438', '#3f7f4f', '#7dff9b', '#b6d58a', '#ff6f5c'
  ]),
  job('boss:rhythm_gatekeeper', 'assets/source/characters/rhythm-gatekeeper-source.png', [
    ...COMMON, '#10291b', '#225f39', '#31d17f', '#7dff9b', '#ffcd54', '#ff6f5c', '#5ee7ff', '#8d7cff'
  ])
]);

function job(key, source, palette) {
  return Object.freeze({
    key,
    source,
    output: CHARACTER_ANIMATION_SPECS[key].image,
    metadata: CHARACTER_ANIMATION_SPECS[key].metadata,
    palette: Object.freeze(palette),
    alphaThreshold: 96,
    spec: CHARACTER_ANIMATION_SPECS[key]
  });
}
```

- [ ] **Step 6: 实现确定性构建入口**

创建 `scripts/build-character-atlases.mjs`：

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';
import { buildAtlasMetadata, normalizeAtlas } from './lib/character-atlas-tools.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let built = 0;

for (const job of CHARACTER_ATLAS_JOBS) {
  let bytes;
  try {
    bytes = await readFile(resolve(ROOT, job.source));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`missing character source: ${job.source}`);
    throw error;
  }
  const source = PNG.sync.read(bytes);
  const atlas = normalizeAtlas(source, {
    columns: job.spec.columns,
    rows: job.spec.rows,
    frameWidth: job.spec.frameWidth,
    frameHeight: job.spec.frameHeight,
    palette: job.palette,
    alphaThreshold: job.alphaThreshold
  });
  const outputPath = resolve(ROOT, job.output);
  const metadataPath = resolve(ROOT, job.metadata);
  await mkdir(dirname(outputPath), { recursive: true });
  await mkdir(dirname(metadataPath), { recursive: true });
  await writeFile(outputPath, PNG.sync.write(atlas, { colorType: 6 }));
  await writeFile(metadataPath, `${JSON.stringify(buildAtlasMetadata(job.spec), null, 2)}\n`, 'utf8');
  built += 1;
}

console.log(JSON.stringify({ built }, null, 2));
```

同时在 `package.json` 的 `scripts` 中加入：

```json
"assets:characters": "node scripts/build-character-atlases.mjs",
"assets:character-sheet": "node scripts/render-character-contact-sheet.mjs"
```

- [ ] **Step 7: 运行工具测试**

Run: `node --test tests/character-atlas-tools.test.mjs`

Expected: 2 tests PASS。

- [ ] **Step 8: 提交图集工具链**

```powershell
git add package.json package-lock.json scripts/character-atlas-config.mjs scripts/lib/character-atlas-tools.mjs scripts/build-character-atlases.mjs tests/character-atlas-tools.test.mjs
git commit -m "build: add character atlas pipeline"
```

## Task 4: 制作玩家符文投射刃动画资产

**Files:**
- Create: `assets/source/characters/hunter-basic-knife-source.png`
- Create: `assets/sprites/characters/hunter-basic-knife.png`
- Create: `assets/sprites/characters/hunter-basic-knife.json`

- [ ] **Step 1: 使用 image generation 生成玩家源图**

执行前读取 `imagegen` skill。生成图时使用以下完整提示，并保存到指定源图路径：

```text
Create an original production-ready pixel-art animation source sheet for a top-down action shooter. Subject: a compact chibi hooded time hunter holding a clearly visible rune throwing blade in the right hand and a glowing rune bracer on the left forearm. Original design, no resemblance to an existing game character. Transparent background, no labels, no text, no grid lines, no floor shadows. Right-facing three-quarter top-down view. Crisp clustered pixels, strong black silhouette, limited cool cloth plus cyan, green, gold, and natural skin accents. The weapon, hand, elbow, face opening, boots, and hood must remain anatomically readable at small size. Use exactly 6 equal columns and 6 equal rows with identical character scale and fixed foot baseline in every occupied cell. Row 1: 4 idle breathing frames, then 2 completely empty cells. Row 2: 6 run frames. Row 3: 2 windup frames pulling the blade behind the shoulder, then 4 empty cells. Row 4: 4 throw frames showing compression, release, follow-through, recovery, then 2 empty cells. Row 5: 2 hurt frames with a changed silhouette, then 4 empty cells. Row 6: 6 death frames ending with the rune light extinguished. No duplicated occupied frames. No anti-aliased vector look, no painterly texture, no glow covering the silhouette. Sprite-sheet orthographic consistency is more important than illustration detail.
```

- [ ] **Step 2: 在构建前检查源图**

用 `view_image` 以 original detail 检查：6x6 等分、透明背景、脚底基线、右朝向、所有空白格确实为空、武器在 1x 缩略图仍可见。任一条件不满足时只通过 image generation 编辑该源图，不进入构建。

- [ ] **Step 3: 构建玩家运行时图集**

Run: `npm run assets:characters`

Expected: 若其余四张源图尚未制作，命令在写出玩家图集后明确报告下一张缺失源图；玩家 PNG 尺寸为 288x288，JSON 含 24 个声明帧矩形。

- [ ] **Step 4: 检查玩家运行时图集**

用 `view_image` 查看 `assets/sprites/characters/hunter-basic-knife.png` 的 original detail，确认 48x48 帧没有透明毛边、手臂与武器没有断裂、攻击四帧轮廓互不相同。

- [ ] **Step 5: 提交玩家资产**

```powershell
git add assets/source/characters/hunter-basic-knife-source.png assets/sprites/characters/hunter-basic-knife.png assets/sprites/characters/hunter-basic-knife.json
git commit -m "art: add rune blade hunter animation"
```

## Task 5: 制作三类普通敌人动画资产

**Files:**
- Create: `assets/source/characters/charger-source.png`
- Create: `assets/source/characters/sniper-source.png`
- Create: `assets/source/characters/tank-source.png`
- Create: `assets/sprites/enemies/charger.png` 与 `charger.json`
- Create: `assets/sprites/enemies/sniper.png` 与 `sniper.json`
- Create: `assets/sprites/enemies/tank.png` 与 `tank.json`

- [ ] **Step 1: 生成冲锋兵源图**

```text
Create an original production-ready pixel-art animation source sheet for a top-down action shooter enemy called Root Charger. It is a compact quadruped plant-beast with a forward wedge silhouette, low head, oversized bark shoulder plate, two short root horns, visible eyes, and rear root legs. It must look built to ram, not like an icon or floating blob. Transparent background, no labels, no text, no grid lines, no floor shadows. Right-facing three-quarter top-down view, crisp clustered pixels, limited dark bark, green sap, pale highlight, and restrained red danger accent. Use exactly 4 equal columns and 6 equal rows, fixed scale and foot baseline. Row 1: 2 idle frames then 2 empty cells. Row 2: 4 running frames. Row 3: 2 windup frames lowering the head and compressing the hind legs then 2 empty cells. Row 4: 2 ram attack frames with a long wedge silhouette then 2 empty cells. Row 5: 2 hurt frames then 2 empty cells. Row 6: 4 death frames breaking into roots. No duplicated occupied frames, no anti-aliased vector look, no glow masking the body.
```

- [ ] **Step 2: 生成狙击手源图**

```text
Create an original production-ready pixel-art animation source sheet for a top-down action shooter enemy called Corona Observer. It is a tall narrow masked marksman with a single bright scope eye, a long solar rifle integrated into one arm, thin stabilizer legs, a small sun-disc backpack, and a vertical silhouette distinct from a melee creature. Transparent background, no labels, no text, no grid lines, no floor shadows. Left-facing three-quarter top-down view so the long rifle points toward the player side. Crisp clustered pixels, limited charcoal, brass, gold, ivory, cyan lens, and restrained red danger accent. Use exactly 4 equal columns and 6 equal rows, fixed scale and foot baseline. Row 1: 2 scanning idle frames then 2 empty cells. Row 2: 4 careful strafe frames. Row 3: 2 aim windup frames that deploy the stabilizer and brighten the scope then 2 empty cells. Row 4: 2 firing frames with readable recoil then 2 empty cells. Row 5: 2 hurt frames then 2 empty cells. Row 6: 4 death frames collapsing the rifle and mask. No duplicated occupied frames, no anti-aliased vector look, no beam or glow hiding the silhouette.
```

- [ ] **Step 3: 生成坦克源图**

```text
Create an original production-ready pixel-art animation source sheet for a top-down action shooter enemy called Bark Armor Guard. It is a broad heavy plant golem with a wide low center of gravity, layered bark chest armor, massive shield-like forearms, a small recessed face, thick root feet, and a visible sap core. Its silhouette must be wider than the Root Charger and Corona Observer. Transparent background, no labels, no text, no grid lines, no floor shadows. Left-facing three-quarter top-down view, crisp clustered pixels, limited near-black bark, deep green, moss green, pale wood, sap green, and restrained red danger accent. Use exactly 4 equal columns and 6 equal rows, fixed scale and foot baseline. Row 1: 2 heavy breathing idle frames then 2 empty cells. Row 2: 4 weighty walking frames. Row 3: 2 windup frames pulling both forearms inward then 2 empty cells. Row 4: 2 body-slam attack frames opening the torso and rebounding then 2 empty cells. Row 5: 2 hurt frames exposing the sap core then 2 empty cells. Row 6: 4 death frames with armor plates separating. No duplicated occupied frames, no anti-aliased vector look, no glow masking the armor.
```

- [ ] **Step 4: 检查三个敌人源图轮廓**

分别用 `view_image` 检查 4x6 网格和透明背景。把缩略图临时按 32x32、32x32、48x48 查看，确认冲锋兵前倾、狙击手纵长、坦克横宽；如果去掉颜色后形状仍相近，回到 image generation 编辑轮廓。

- [ ] **Step 5: 构建并检查普通敌人图集**

Run: `npm run assets:characters`

Expected: 在 Boss 源图尚未制作时，四个已有对象成功写出后报告 Boss 源图缺失；`charger.png` 与 `sniper.png` 为 128x192，`tank.png` 为 192x288。

- [ ] **Step 6: 提交普通敌人资产**

```powershell
git add assets/source/characters/charger-source.png assets/source/characters/sniper-source.png assets/source/characters/tank-source.png assets/sprites/enemies/charger.png assets/sprites/enemies/charger.json assets/sprites/enemies/sniper.png assets/sprites/enemies/sniper.json assets/sprites/enemies/tank.png assets/sprites/enemies/tank.json
git commit -m "art: add combat role enemy animations"
```

## Task 6: 制作藤冠猎手 Boss 动画资产

**Files:**
- Create: `assets/source/characters/rhythm-gatekeeper-source.png`
- Create: `assets/sprites/bosses/rhythm-gatekeeper.png`
- Create: `assets/sprites/bosses/rhythm-gatekeeper.json`

- [ ] **Step 1: 生成 Boss 源图**

```text
Create an original production-ready pixel-art animation source sheet for a top-down action shooter chapter boss called Vine-Crown Hunter. It is a large chibi humanoid plant hunter with a branching vine crown, masked face, layered bark mantle, two independent thorn-vine arms, clawed root legs, and a bright rhythmic core in the chest. The silhouette must have at least four readable parts and must not look like an enlarged normal enemy. Transparent background, no labels, no text, no grid lines, no floor shadows. Left-facing three-quarter top-down view, crisp clustered pixels, limited near-black, deep bark green, vivid sap green, pale wood, gold core, cyan rhythm accents, and restrained red danger accents. Use exactly 8 equal columns and 7 equal rows with fixed scale and foot baseline. Row 1: 4 idle frames with crown and core rhythm then 4 empty cells. Row 2: 4 stalking move frames then 4 empty cells. Row 3: 3 volley windup frames spreading both vine arms then 5 empty cells. Row 4: 6 attack frames for a telegraphed projectile volley, showing compression, release, recoil, and recovery, then 2 empty cells. Row 5: 2 hurt frames exposing the core then 6 empty cells. Row 6: 6 phase-change frames where the crown opens and the core changes rhythm then 2 empty cells. Row 7: 8 death frames ending with crown collapse and core extinction. No duplicated occupied frames, no anti-aliased vector look, no aura or particles covering the silhouette.
```

- [ ] **Step 2: 检查 Boss 源图**

用 `view_image` 检查 8x7 网格、透明背景、固定基线、藤冠/双臂/胸核/根足四个部件，以及阶段变化和死亡帧。Boss 缩到 96x96 后仍必须明显比坦克复杂。

- [ ] **Step 3: 构建全部五张运行时图集**

Run: `npm run assets:characters`

Expected: 输出 `{ "built": 5 }`；Boss PNG 为 768x672，JSON 含 33 个声明帧矩形。

- [ ] **Step 4: 提交 Boss 资产**

```powershell
git add assets/source/characters/rhythm-gatekeeper-source.png assets/sprites/bosses/rhythm-gatekeeper.png assets/sprites/bosses/rhythm-gatekeeper.json
git commit -m "art: add vine crown hunter animation"
```

## Task 7: 实现整数像素图集渲染器

**Files:**
- Create: `js/game/character-sprite-renderer.js`
- Create: `tests/character-sprite-renderer.test.mjs`

- [ ] **Step 1: 写 Canvas 合约失败测试**

创建 `tests/character-sprite-renderer.test.mjs`，注入已加载图片，验证左右镜像、整数目标坐标和未知对象返回 `false`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterSpriteRenderer } from '../js/game/character-sprite-renderer.js';

test('atlas renderer draws integer destinations and mirrors left facing subjects', () => {
  const calls = [];
  const ctx = makeContext(calls);
  const renderer = new CharacterSpriteRenderer(() => ({ complete: true, naturalWidth: 288 }));
  const drawn = renderer.draw(ctx, {
    x: 100.4, y: 80.6, width: 20, height: 20,
    visual: { state: 'attack', elapsedMs: 140, facingX: -1 }
  }, { kind: 'player', id: 'hunter', weaponId: 'basic_knife' });
  assert.equal(drawn, true);
  assert.ok(calls.some((call) => call.name === 'scale' && call.args[0] === -1));
  const draw = calls.find((call) => call.name === 'drawImage');
  assert.ok(draw.args.slice(5).every(Number.isInteger));
});

test('atlas renderer declines subjects without a ready authored atlas', () => {
  const renderer = new CharacterSpriteRenderer(() => null);
  assert.equal(renderer.draw(makeContext([]), { x: 0, y: 0, width: 20, height: 20 }, {
    kind: 'enemy', id: 'charger'
  }), false);
  assert.equal(renderer.draw(makeContext([]), { x: 0, y: 0, width: 20, height: 20 }, {
    kind: 'enemy', id: 'dodger'
  }), false);
});

test('failed authored atlas warns once and continues through fallback', () => {
  const warnings = [];
  const renderer = new CharacterSpriteRenderer(
    () => ({ complete: true, naturalWidth: 0 }),
    (message) => warnings.push(message)
  );
  const entity = { x: 0, y: 0, width: 20, height: 20 };
  const subject = { kind: 'enemy', id: 'charger' };
  assert.equal(renderer.draw(makeContext([]), entity, subject), false);
  assert.equal(renderer.draw(makeContext([]), entity, subject), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /enemy:charger/);
});

function makeContext(calls) {
  return new Proxy({}, {
    get(target, name) {
      target[name] ??= (...args) => calls.push({ name, args });
      return target[name];
    }
  });
}
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/character-sprite-renderer.test.mjs`

Expected: FAIL，错误包含 `ERR_MODULE_NOT_FOUND`。

- [ ] **Step 3: 实现图片注册和绘制**

创建 `js/game/character-sprite-renderer.js`：

```js
import {
  CHARACTER_ANIMATION_SPECS,
  getCharacterAnimationSpec,
  resolveCharacterAnimationFrame
} from './character-animation-data.js';

export class CharacterSpriteRenderer {
  constructor(imageFactory = createImage, warningSink = (message) => console.warn(message)) {
    this.warningSink = warningSink;
    this.warned = new Set();
    this.images = new Map(Object.values(CHARACTER_ANIMATION_SPECS).map((spec) => [
      spec.key,
      imageFactory(spec.image)
    ]));
  }

  draw(ctx, entity, subject) {
    const spec = getCharacterAnimationSpec(subject);
    if (!spec) return false;
    const image = this.images.get(spec.key);
    if (!image?.complete) return false;
    if (image.naturalWidth <= 0) {
      if (!this.warned.has(spec.key)) {
        this.warned.add(spec.key);
        this.warningSink(`[character-atlas] failed to load ${spec.key}: ${spec.image}`);
      }
      return false;
    }
    const frame = resolveCharacterAnimationFrame({
      ...subject,
      state: entity.visual?.state ?? 'idle',
      elapsedMs: entity.visual?.elapsedMs ?? 0
    });
    const anchorX = Math.round(entity.x + entity.width / 2);
    const anchorY = Math.round(entity.y + entity.height);
    const destinationX = -frame.anchor.x;
    const destinationY = -frame.anchor.y;
    ctx.save();
    ctx.translate(anchorX, anchorY);
    ctx.scale((entity.visual?.facingX ?? entity.facingX ?? 1) < 0 ? -1 : 1, 1);
    ctx.drawImage(
      image,
      frame.sourceX,
      frame.sourceY,
      frame.sourceWidth,
      frame.sourceHeight,
      destinationX,
      destinationY,
      frame.drawWidth,
      frame.drawHeight
    );
    ctx.restore();
    return true;
  }
}

function createImage(src) {
  if (!globalThis.Image) return null;
  const image = new Image();
  image.src = src;
  return image;
}
```

- [ ] **Step 4: 运行渲染器测试**

Run: `node --test tests/character-sprite-renderer.test.mjs`

Expected: 3 tests PASS。

- [ ] **Step 5: 提交图集渲染器**

```powershell
git add js/game/character-sprite-renderer.js tests/character-sprite-renderer.test.mjs
git commit -m "feat: render authored character atlases"
```

## Task 8: 接入 Renderer 并保留现有回退

**Files:**
- Modify: `js/game/renderer.js:1-14,16-43,141-206,284-327`
- Modify: `tests/presentation-assets.test.mjs:76-103`

- [ ] **Step 1: 写切片优先和旧资源回退测试**

在 `tests/presentation-assets.test.mjs` 增加两个测试：

```js
test('renderer prefers authored basic knife animation but keeps old atlas for other weapons', () => {
  const calls = [];
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => makeContext(calls) });
  renderer.characterSprites.draw = (_ctx, _entity, subject) => subject.weaponId === 'basic_knife';
  renderer.playerWeaponAtlas = { complete: true, naturalWidth: 160 };
  renderer.drawPlayer(makePlayer('basic_knife'));
  assert.equal(calls.some((call) => call.name === 'drawImage'), false);
  renderer.drawPlayer(makePlayer('pulse_rifle'));
  assert.equal(calls.some((call) => call.name === 'drawImage'), true);
});

test('renderer sends slice enemies and boss to authored atlas renderer', () => {
  const subjects = [];
  const renderer = new Renderer({ width: 800, height: 600, getContext: () => makeContext([]) });
  renderer.characterSprites.draw = (_ctx, _entity, subject) => {
    subjects.push(`${subject.kind}:${subject.id}`);
    return true;
  };
  renderer.drawEnemies([makeEnemy('charger'), makeEnemy('dodger')]);
  renderer.drawBoss(makeBoss('rhythm_gatekeeper'));
  assert.deepEqual(subjects, ['enemy:charger', 'enemy:dodger', 'boss:rhythm_gatekeeper']);
});
```

在同一测试文件末尾添加固定夹具：

```js
function makePlayer(weaponId) {
  return {
    x: 100, y: 100, width: 20, height: 20, visualScale: 1,
    color: '#00ff88', pose: 'idle', weaponId, facingX: 1, moveFrame: 0,
    shieldCharges: 0, dualWield: false,
    visual: { state: 'idle', elapsedMs: 0, facingX: 1 }
  };
}

function makeEnemy(type) {
  return {
    type, x: 300, y: 180, width: 24, height: 24,
    rank: 'basic', color: '#31d17f', health: 20, maxHealth: 20,
    shieldActive: false,
    visual: { state: 'move', elapsedMs: 80, facingX: -1 }
  };
}

function makeBoss(archetype) {
  return {
    archetype, x: 600, y: 220, width: 72, height: 72,
    color: '#31d17f', health: 300, maxHealth: 300, rotation: 0,
    visual: { state: 'idle', elapsedMs: 0, facingX: -1 }
  };
}
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/presentation-assets.test.mjs`

Expected: FAIL，错误指出 `characterSprites` 不存在。

- [ ] **Step 3: 接入图集绘制并保持覆盖层**

在 `renderer.js` 导入并初始化：

```js
import { CharacterSpriteRenderer } from './character-sprite-renderer.js';

this.characterSprites = new CharacterSpriteRenderer();
```

在 `render` 的 Boss 与玩家绘制之间加入：

```js
if (state.boss) this.drawBoss(state.boss);
this.drawDeathVisuals(state.deathVisuals ?? []);
drawWeaponProjectileLinks(ctx, state.playerProjectiles);
```

`drawPlayer` 开头先决定是否使用新图集；保留现有光环、护盾和双持绘制，只用 `authored` 包住旧角色主体及旧射击装饰：

```js
if (player.hidden) return;
const authored = this.characterSprites.draw(ctx, player, {
  kind: 'player',
  id: 'hunter',
  weaponId: player.weaponId
});
const sprite = getPlayerSprite(player.pose ?? 'idle');
const visualSize = (Math.max(player.width, player.height) + 8) * (player.visualScale ?? 1);
const frame = resolvePlayerWeaponFrame(player.weaponId, player.pose, player.moveFrame);
const atlasReady = this.playerWeaponAtlas?.complete && this.playerWeaponAtlas.naturalWidth > 0;

ctx.save();
ctx.translate(player.x + player.width / 2, player.y + player.height / 2);
ctx.scale(player.facingX < 0 ? -1 : 1, 1);
if (!authored) {
  if (atlasReady) {
    ctx.drawImage(
      this.playerWeaponAtlas,
      frame.x, frame.y, frame.w, frame.h,
      -visualSize / 2, -visualSize / 2, visualSize, visualSize
    );
  } else {
    drawPixelSprite(ctx, sprite, visualSize);
  }
}
```

把旧射击装饰条件改为 `if (!authored && !atlasReady && player.pose === 'shoot')`。`drawEnemies` 的角色主体改为：

```js
const authored = this.characterSprites.draw(ctx, enemy, { kind: 'enemy', id: enemy.type });
ctx.save();
ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
if (!authored) {
  ctx.shadowBlur = enemy.rank === 'elite' ? 18 : 8;
  ctx.shadowColor = sprite.glow ?? enemy.color;
  drawPixelSprite(ctx, sprite, Math.max(enemy.width, enemy.height) + 8);
}
```

`drawBoss` 的主体改为：

```js
const authored = this.characterSprites.draw(ctx, boss, { kind: 'boss', id: boss.archetype });
if (!authored) {
  ctx.save();
  ctx.translate(boss.x + boss.width / 2, boss.y + boss.height / 2);
  ctx.rotate(boss.rotation);
  ctx.shadowBlur = 26;
  ctx.shadowColor = sprite.glow ?? boss.color;
  drawPixelSprite(ctx, sprite, Math.max(boss.width, boss.height) + 10);
  ctx.restore();
}
```

新增死亡残影方法：

```js
drawDeathVisuals(visuals) {
  for (const visual of visuals) {
    this.characterSprites.draw(this.ctx, visual, {
      kind: visual.kind,
      id: visual.id,
      weaponId: visual.weaponId
    });
  }
}
```

保持 `ctx.imageSmoothingEnabled = false`；新图集目标坐标只由 `CharacterSpriteRenderer` 计算。

- [ ] **Step 4: 运行表现层测试**

Run: `node --test tests/presentation-assets.test.mjs tests/character-sprite-renderer.test.mjs`

Expected: 全部 PASS，原有“15 把武器五帧”和镜像测试不回归。

- [ ] **Step 5: 提交 Renderer 接入**

```powershell
git add js/game/renderer.js tests/presentation-assets.test.mjs
git commit -m "feat: integrate animated character rendering"
```

## Task 9: 接入玩家攻击、受击和死亡视觉状态

**Files:**
- Modify: `js/game/game-engine.js:1-22,78-101,179-252,326-391,460-508,541-562,1073-1107,1982-2019`
- Modify: `tests/core.test.mjs`

- [ ] **Step 1: 写真实玩家事件失败测试**

在 `tests/core.test.mjs` 增加：

```js
test('basic knife release enters authored attack state without changing collision size', () => {
  const engine = makeShootingEngine();
  engine.player.visual = createCharacterVisual('idle', engine.player.x, engine.player.y);
  const before = { width: engine.player.width, height: engine.player.height };
  engine.fireClockMs = 1000;
  engine.tryShoot();
  assert.equal(engine.player.visual.state, 'attack');
  assert.deepEqual({ width: engine.player.width, height: engine.player.height }, before);
});

test('player death queues one authored death visual and hides only the live sprite', () => {
  const engine = Object.create(GameEngine.prototype);
  engine.deathVisuals = [];
  engine.player = {
    x: 10, y: 20, width: 20, height: 20, color: '#00ff88',
    weaponId: 'basic_knife', visual: createCharacterVisual('hurt', 10, 20)
  };
  engine.queuePlayerDeathVisual();
  assert.equal(engine.player.hidden, true);
  assert.equal(engine.deathVisuals.length, 1);
  assert.equal(engine.deathVisuals[0].kind, 'player');
});
```

并在测试文件导入 `createCharacterVisual`。

- [ ] **Step 2: 运行新增测试确认失败**

Run: `node --test tests/core.test.mjs`

Expected: FAIL，攻击后视觉状态仍为 `idle`，且 `queuePlayerDeathVisual` 不存在。

- [ ] **Step 3: 初始化并推进玩家视觉状态**

在 `game-engine.js` 导入：

```js
import {
  advanceCharacterVisual,
  advanceDeathVisuals,
  createCharacterVisual,
  createDeathVisual,
  setCharacterVisualState
} from './character-visual-system.js';
```

`resetRun()` 增加 `this.deathVisuals = []`。`createPlayer()` 保留 20x20 碰撞箱并增加：

```js
hidden: false,
visual: createCharacterVisual('idle', 96, 290)
```

在 `handleAttackCommand` 的 `windup-start` 分支开头加入：

```js
setCharacterVisualState(this.player, 'windup', command.durationMs, { restart: true });
```

在 `releaseAttack` 设置旧 `pose` 后加入；该历史阶段中旧 `pose` 继续服务其余 14 把武器：

```js
this.player.pose = 'shoot';
this.player.poseMs = 150;
setCharacterVisualState(this.player, 'attack', 280, { restart: true });
```

在 `update()` 的 `worldDeltaMs <= 0` 提前返回之后、AI 更新之前推进玩家和已有死亡残影：

```js
advanceCharacterVisual(this.player, worldDeltaMs);
advanceDeathVisuals(this.deathVisuals, worldDeltaMs);
```

将 `frame()` 的更新分支写为：

```js
const worldCanUpdate = this.state === 'playing'
  && !this.paused
  && !this.upgradeOpen
  && !this.armoryOpen
  && !this.lootRevealOpen;
if (worldCanUpdate) {
  this.update(deltaMs);
} else if (this.state === 'gameover') {
  advanceDeathVisuals(this.deathVisuals, deltaMs);
}
```

将 `handleEnemyDamage` 的 `onDamage` 改为接收 outcome：

```js
onDamage: (_player, outcome) => {
  this.particles.burst(this.player.x, this.player.y, '#ff3d5a', 16);
  this.audio?.playPlayerHit?.();
  if (outcome.result === 'dead') {
    this.queuePlayerDeathVisual();
  } else {
    setCharacterVisualState(this.player, 'hurt', 160, { restart: true });
  }
},
```

新增方法：

```js
queuePlayerDeathVisual() {
  const death = createDeathVisual(this.player, {
    kind: 'player',
    id: 'hunter',
    weaponId: this.activeWeaponId
  });
  if (!death) return false;
  this.deathVisuals.push(death);
  this.player.hidden = true;
  return true;
}
```

`getSnapshot()` 在 `boss` 后加入 `deathVisuals: this.deathVisuals`。正常世界静止时 `update()` 在视觉推进前返回；暂停、升级和图鉴状态不进入 `update()`。

- [ ] **Step 4: 运行玩家视觉与时间规则测试**

Run: `node --test tests/core.test.mjs tests/character-visual-system.test.mjs`

Expected: 全部 PASS，尤其 `shooting while stationary does not create an action time pulse` 仍通过。

- [ ] **Step 5: 提交玩家事件接入**

```powershell
git add js/game/game-engine.js tests/core.test.mjs
git commit -m "feat: animate player combat states"
```

## Task 10: 接入敌人和 Boss 战斗视觉状态

**Files:**
- Modify: `js/game/encounter-system.js:56-99,115-136`
- Modify: `js/game/enemy-ai-system.js:1-4,6-97,121-211`
- Modify: `js/game/combat-system.js:517-587`
- Modify: `js/game/game-engine.js:351-390,919-933,1073-1107,1147-1176,1261-1276`
- Modify: `tests/enemy-ai.test.mjs`
- Modify: `tests/combat-resource.test.mjs`
- Modify: `tests/core.test.mjs`

- [ ] **Step 1: 写预警、开火和阶段视觉测试**

扩展现有狙击手和藤冠猎手测试，在对应更新后加入：

```js
assert.equal(enemies[0].visual.state, 'windup');
assert.equal(enemies[0].visual.state, 'attack');

assert.equal(boss.visual.state, 'windup');
assert.equal(boss.visual.state, 'attack');
```

两组断言分别放在第一次预警更新和第二次真实开火更新之后。另加：

```js
test('rhythm gatekeeper enters a locked phase animation when health crosses a threshold', () => {
  const boss = createTestBoss({
    health: 220,
    maxHealth: 350,
    phase: 1,
    visual: createCharacterVisual('idle', 700, 240)
  });
  updateBoss({
    boss,
    enemies: [],
    enemyProjectiles: [],
    player: { x: 100, y: 100, width: 20, height: 20 },
    threat,
    deltaMs: 16,
    worldTimeMs: 16,
    level: 5,
    theme: { enemyColor: '#31d17f' },
    timeState: { actionPulseMs: 0, movementDistance: 0 }
  });
  assert.equal(boss.phase, 2);
  assert.equal(boss.visual.state, 'phase');
  assert.equal(boss.visual.lockMs, 600);
});
```

测试实体显式初始化：

```js
visual: createCharacterVisual('idle', 400, 100)
```

并从 `character-visual-system.js` 导入 `createCharacterVisual`。

- [ ] **Step 2: 写接触攻击来源失败测试**

在 `tests/combat-resource.test.mjs` 增加：

```js
test('incoming contact damage reports the attacking entity without changing damage', () => {
  const contacts = [];
  const player = { x: 0, y: 0, width: 20, height: 20, health: 100, invulnerableMs: 0, shieldCharges: 0 };
  const charger = { type: 'charger', x: 0, y: 0, width: 20, height: 20, damage: 12 };
  resolveIncomingDamage({
    player,
    progression: { shieldCharges: 0 },
    enemies: [charger],
    enemyProjectiles: [],
    boss: null,
    onContactAttack: (source) => contacts.push(source)
  });
  assert.equal(player.health, 88);
  assert.deepEqual(contacts, [charger]);
});
```

在现有 `splitter enemy creates small children when defeated` 末尾加入：

```js
assert.ok(enemies.every((enemy) => enemy.visual?.state === 'move'));
assert.notEqual(enemies[0].visual, enemies[1].visual);
```

- [ ] **Step 3: 运行新增测试确认失败**

Run: `node --test tests/enemy-ai.test.mjs tests/combat-resource.test.mjs`

Expected: FAIL，现有 AI 不写视觉状态，接触回调未执行。

- [ ] **Step 4: 在实体工厂初始化视觉状态**

在 `encounter-system.js` 导入 `createCharacterVisual`。`createEnemy` 在返回对象前计算并复用位置：

```js
const x = randomBetween(WORLD.width + 30, WORLD.width + 300) + index * 12;
const y = laneY;

return {
  id: createId(),
  type: typeId,
  name: base.name,
  rank: base.rank,
  role: getEnemyRole(typeId),
  x,
  y,
  width: size,
  height: size,
  visual: createCharacterVisual('move', x, y),
```

其余现有字段原样跟在该片段之后。`createBoss` 先声明固定位置并在返回对象中复用：

```js
const x = WORLD.width + 80;
const y = WORLD.height / 2 - 40;
return {
  name: spec.name,
  rank: 'boss',
  archetype: spec.archetype,
  timeRule: spec.timeRule,
  x,
  y,
  width: 72,
  height: 72,
  visual: createCharacterVisual('move', x, y),
```

保留现有生命、伤害、阶段、预警和冷却字段，不改变 72x72 碰撞箱。

- [ ] **Step 5: 将现有 AI 时机映射到视觉状态**

在 `enemy-ai-system.js` 导入 `setCharacterVisualState`。每个敌人计算 `distanceToPlayer` 后加入近战预备姿势；该代码不停止位移：

```js
if (enemy.type === 'charger' && distanceToPlayer < 64) {
  setCharacterVisualState(enemy, 'windup', 140);
}
if (enemy.type === 'tank' && distanceToPlayer < 76) {
  setCharacterVisualState(enemy, 'windup', 180);
}
```

狙击手创建和完成预警的两个位置分别加入：

```js
setCharacterVisualState(enemy, 'windup', enemy.telegraph.chargeMs, { restart: true });

setCharacterVisualState(enemy, 'attack', 160, { restart: true });
```

将 `updateBossPose` 的阶段计算替换为先比较再赋值：

```js
const healthRatio = boss.health / boss.maxHealth;
const nextPhase = healthRatio < 0.34 ? 3 : healthRatio < 0.67 ? 2 : 1;
if (nextPhase !== boss.phase) {
  setCharacterVisualState(boss, 'phase', 600, { force: true, restart: true });
}
boss.phase = nextPhase;
```

藤冠猎手创建预警后锁定 windup，真实 volley 生成后锁定 attack：

```js
boss.telegraphs = createSpreadTelegraphs(boss, player, {
  kind: boss.timeRule ?? 'rhythm_gatekeeper',
  color: boss.color,
  count: rule.baseCount + boss.phase * rule.phaseCount,
  spread: rule.spread,
  chargeMs: Math.max(rule.minimumChargeMs, rule.chargeMs - (threat.score ?? 0) * 35),
  width: 4
});
setCharacterVisualState(boss, 'windup', boss.telegraphs[0].chargeMs, { restart: true });
```

```js
fireTelegraphedVolley(boss, enemyProjectiles, rule.projectileSpeed);
setCharacterVisualState(boss, 'attack', 510, { restart: true });
boss.telegraphs = [];
```

未覆盖敌人可以拥有基础视觉状态，但 Renderer 找不到专属图集时继续走旧精灵。

- [ ] **Step 6: 报告真实接触攻击来源**

`resolveIncomingDamage` 解构 `onContactAttack`，并把两个接触分支改为：

```js
for (const enemy of enemies) {
  if (rectsIntersect(player, enemy)) {
    const outcome = applyPlayerDamage({ player, progression, amount: enemy.damage });
    notifyDamageOutcome(outcome, { player, onDamage, onShielded });
    if (outcome.result !== 'ignored') onContactAttack?.(enemy, outcome);
    dead ||= outcome.result === 'dead';
    pushPlayerAway(player, enemy);
  }
}

if (boss && rectsIntersect(player, boss)) {
  const outcome = applyPlayerDamage({ player, progression, amount: boss.damage });
  notifyDamageOutcome(outcome, { player, onDamage, onShielded });
  if (outcome.result !== 'ignored') onContactAttack?.(boss, outcome);
  dead ||= outcome.result === 'dead';
}
```

弹体伤害分支保持原样，不调用接触回调。

同一文件导入 `createCharacterVisual`。`createSplitChildren` 先计算每个子体的 `x`、`y`，返回对象时增加独立状态：

```js
const x = clamp(enemy.x + side * spread, -40, WORLD.width + 280);
const y = clamp(enemy.y + (index - (count - 1) / 2) * 18, 36, WORLD.height - childSize - 36);
return {
  ...enemy,
  id: `${enemy.id ?? enemy.type}-split-${index}`,
  x,
  y,
  visual: createCharacterVisual('move', x, y),
```

其余子体字段保持现状，避免两个子体共享父实体的 `visual` 对象。

- [ ] **Step 7: 在引擎推进受击、攻击和死亡残影**

在 AI 和 Boss 更新后推进实体视觉：

```js
for (const enemy of this.enemies) advanceCharacterVisual(enemy, worldDeltaMs);
if (this.boss) advanceCharacterVisual(this.boss, worldDeltaMs);
```

把玩家投射物回调改为：

```js
onDamageText: (target, damage) => {
  setCharacterVisualState(target, 'hurt', 140, { restart: true });
  this.particles.text(
    target.x + target.width / 2,
    target.y,
    `-${Math.max(1, Math.round(damage))}`,
    '#fff2a8'
  );
},
```

`handleEnemyDamage` 的 `resolveIncomingDamage` 参数增加：

```js
onContactAttack: (source) => {
  setCharacterVisualState(source, 'attack', 180, { restart: true });
},
```

新增通用入队方法：

```js
queueDeathVisual(entity, subject) {
  const death = createDeathVisual(entity, subject);
  if (!death) return false;
  this.deathVisuals.push(death);
  return true;
}
```

在 `defeatEnemy` 第一行加入：

```js
this.queueDeathVisual(enemy, { kind: 'enemy', id: enemy.type });
```

在 `defeatBoss` 保存 `boss` 后加入：

```js
this.queueDeathVisual(boss, { kind: 'boss', id: boss.archetype });
```

`spawnLevel` 与 `resetRun` 都设置 `this.deathVisuals = []`。`createDeathVisual` 对未覆盖对象返回 `null`，因此它们仍使用现有粒子并正常移除。

- [ ] **Step 8: 运行战斗视觉测试**

Run: `node --test tests/enemy-ai.test.mjs tests/combat-resource.test.mjs tests/core.test.mjs tests/character-visual-system.test.mjs`

Expected: 全部 PASS，敌人生命、碰撞尺寸、射击数量和 Boss 攻击时序断言保持不变。

- [ ] **Step 9: 提交敌人与 Boss 接入**

```powershell
git add js/game/encounter-system.js js/game/enemy-ai-system.js js/game/combat-system.js js/game/game-engine.js tests/enemy-ai.test.mjs tests/combat-resource.test.mjs tests/core.test.mjs
git commit -m "feat: animate enemy and boss combat states"
```

## Task 11: 完成资产验证、联系表和项目文档

**Files:**
- Create: `scripts/render-character-contact-sheet.mjs`
- Modify: `scripts/verify-asset-pack.mjs`
- Modify: `tests/character-atlas-tools.test.mjs`
- Modify: `README.md:145-176`
- Generate ignored: `output/character-visual-slice.png`
- Generate ignored: `output/character-visual-slice-silhouettes.png`

- [ ] **Step 1: 增加真实资产失败测试**

在 `tests/character-atlas-tools.test.mjs` 增加 `readFileSync`、`resolve`、`fileURLToPath`、`CHARACTER_ATLAS_JOBS`、`alphaSignature` 和 `countOpaquePixels` 导入，定义 `const ROOT = fileURLToPath(new URL('..', import.meta.url));`，再加入：

```js
test('authored atlases are nonblank bounded and state-distinct', () => {
  for (const job of CHARACTER_ATLAS_JOBS) {
    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const metadata = JSON.parse(readFileSync(resolve(ROOT, job.metadata), 'utf8'));
    assert.equal(png.width, job.spec.columns * job.spec.frameWidth);
    assert.equal(png.height, job.spec.rows * job.spec.frameHeight);
    for (const [stateName, state] of Object.entries(job.spec.states)) {
      const frames = state.frames.map((column) => ({
        x: column * job.spec.frameWidth,
        y: state.row * job.spec.frameHeight
      }));
      const signatures = frames.map((frame) => rgbaSignature(
        png, frame.x, frame.y, job.spec.frameWidth, job.spec.frameHeight
      ));
      assert.ok(frames.every((frame) => countOpaquePixels(
        png, frame.x, frame.y, job.spec.frameWidth, job.spec.frameHeight
      ) > 0), `${job.key}:${stateName} is blank`);
      assert.equal(new Set(signatures).size, signatures.length, `${job.key}:${stateName} repeats a frame`);
    }
    assert.deepEqual(metadata.anchor, job.spec.anchor);
  }
});

test('combat roles have distinct silhouettes and boss mass exceeds tank mass', () => {
  const roleJobs = CHARACTER_ATLAS_JOBS.filter((job) => ['enemy:charger', 'enemy:sniper', 'enemy:tank'].includes(job.key));
  const silhouettes = roleJobs.map((job) => {
    const png = PNG.sync.read(readFileSync(resolve(ROOT, job.output)));
    const idle = job.spec.states.idle;
    return alphaSignature(
      png,
      idle.frames[0] * job.spec.frameWidth,
      idle.row * job.spec.frameHeight,
      job.spec.frameWidth,
      job.spec.frameHeight
    );
  });
  assert.equal(new Set(silhouettes).size, 3);

  const tankJob = CHARACTER_ATLAS_JOBS.find((job) => job.key === 'enemy:tank');
  const bossJob = CHARACTER_ATLAS_JOBS.find((job) => job.key === 'boss:rhythm_gatekeeper');
  const tank = PNG.sync.read(readFileSync(resolve(ROOT, tankJob.output)));
  const boss = PNG.sync.read(readFileSync(resolve(ROOT, bossJob.output)));
  const tankInk = countOpaquePixels(tank, 0, 0, tankJob.spec.frameWidth, tankJob.spec.frameHeight);
  const bossInk = countOpaquePixels(boss, 0, 0, bossJob.spec.frameWidth, bossJob.spec.frameHeight);
  assert.ok(bossInk > tankInk * 1.6);
});
```

- [ ] **Step 2: 运行真实资产测试**

Run: `node --test tests/character-atlas-tools.test.mjs`

Expected: 所有图集尺寸、非空、逐帧差异和轮廓差异断言 PASS。

- [ ] **Step 3: 扩展资产包验证**

`scripts/verify-asset-pack.mjs` 增加导入：

```js
import { PNG } from 'pngjs';
import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';
```

在音频验证后加入：

```js
let characterFrames = 0;
for (const job of CHARACTER_ATLAS_JOBS) {
  const png = PNG.sync.read(await readFile(join(ROOT, job.output)));
  const metadata = await readJson(job.metadata);
  const expectedWidth = job.spec.columns * job.spec.frameWidth;
  const expectedHeight = job.spec.rows * job.spec.frameHeight;
  if (png.width !== expectedWidth || png.height !== expectedHeight) {
    throw new Error(`${job.key}: expected ${expectedWidth}x${expectedHeight}, received ${png.width}x${png.height}`);
  }
  const expectedStates = Object.keys(job.spec.states);
  if (JSON.stringify(Object.keys(metadata.states)) !== JSON.stringify(expectedStates)) {
    throw new Error(`${job.key}: metadata state order differs from runtime manifest`);
  }
  for (const [frameKey, frame] of Object.entries(metadata.frames)) {
    if (frame.x < 0 || frame.y < 0 || frame.x + frame.w > png.width || frame.y + frame.h > png.height) {
      throw new Error(`${job.key}:${frameKey} exceeds atlas bounds`);
    }
    characterFrames += 1;
  }
}
```

最终 JSON 输出增加：

```js
characterAtlases: CHARACTER_ATLAS_JOBS.length,
characterFrames
```

- [ ] **Step 4: 生成正常色和纯黑轮廓联系表**

创建 `scripts/render-character-contact-sheet.mjs`。它按配置顺序纵向排列五张完整图集，使用 2 倍最近邻；正常图使用深灰背景，轮廓图使用浅灰背景和纯黑角色：

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

import { CHARACTER_ATLAS_JOBS } from './character-atlas-config.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCALE = 2;
const GAP = 16;
const sources = [];

for (const job of CHARACTER_ATLAS_JOBS) {
  sources.push(PNG.sync.read(await readFile(join(ROOT, job.output))));
}

const width = Math.max(...sources.map((source) => source.width * SCALE));
const height = sources.reduce((sum, source) => sum + source.height * SCALE, 0) + GAP * (sources.length - 1);
const colorSheet = new PNG({ width, height });
const silhouetteSheet = new PNG({ width, height });
fill(colorSheet, [31, 35, 42, 255]);
fill(silhouetteSheet, [222, 226, 232, 255]);

let offsetY = 0;
for (const source of sources) {
  blitNearest(source, colorSheet, 0, offsetY, false);
  blitNearest(source, silhouetteSheet, 0, offsetY, true);
  offsetY += source.height * SCALE + GAP;
}

const outputDirectory = join(ROOT, 'output');
await mkdir(outputDirectory, { recursive: true });
await writeFile(join(outputDirectory, 'character-visual-slice.png'), PNG.sync.write(colorSheet));
await writeFile(join(outputDirectory, 'character-visual-slice-silhouettes.png'), PNG.sync.write(silhouetteSheet));
console.log(JSON.stringify({ sheets: 2, subjects: sources.length }, null, 2));

function fill(target, color) {
  for (let index = 0; index < target.data.length; index += 4) {
    target.data[index] = color[0];
    target.data[index + 1] = color[1];
    target.data[index + 2] = color[2];
    target.data[index + 3] = color[3];
  }
}

function blitNearest(source, target, offsetX, offsetY, silhouette) {
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const sourceIndex = (y * source.width + x) * 4;
      if (source.data[sourceIndex + 3] === 0) continue;
      const color = silhouette
        ? [0, 0, 0, 255]
        : [source.data[sourceIndex], source.data[sourceIndex + 1], source.data[sourceIndex + 2], 255];
      for (let sy = 0; sy < SCALE; sy += 1) {
        for (let sx = 0; sx < SCALE; sx += 1) {
          const tx = offsetX + x * SCALE + sx;
          const ty = offsetY + y * SCALE + sy;
          const targetIndex = (ty * target.width + tx) * 4;
          target.data[targetIndex] = color[0];
          target.data[targetIndex + 1] = color[1];
          target.data[targetIndex + 2] = color[2];
          target.data[targetIndex + 3] = color[3];
        }
      }
    }
  }
}
```

输出固定为：

```text
output/character-visual-slice.png
output/character-visual-slice-silhouettes.png
```

Run: `npm run assets:character-sheet`

Expected: 两张文件均生成，脚本输出 `{ "sheets": 2, "subjects": 5 }`。

- [ ] **Step 5: 用本地图片工具完成人工验收**

使用 `view_image` 以 original detail 检查两张联系表，逐项确认：

1. 玩家符文刃和手臂不粘连，攻击四帧有压缩、释放、跟随和回收。
2. 三种普通敌人纯黑轮廓无需颜色即可辨认。
3. 每种攻击前摇与攻击帧的重心不同。
4. 受击帧改变轮廓，死亡末帧显著收束。
5. Boss 至少有藤冠、主体、双臂和胸核四个部件，阶段帧不是整体换色。

任一项不通过时，只编辑对应源图并重新运行 `npm run assets:characters` 和联系表命令，直到五项全部通过。

- [ ] **Step 6: 更新 README 资产命令和范围**

在视觉资产章节加入：

```powershell
npm run assets:characters
npm run assets:character-sheet
```

命令块后加入以下正文：

```markdown
角色视觉垂直切片包含符文投射刃猎手、冲锋兵、狙击手、坦克和藤冠猎手五张原创 PNG 动画图集。未覆盖武器与敌人继续使用旧图集或字符精灵；角色图集只替换主体绘制，不改变碰撞箱、AI 或战斗数值。

`npm run assets:character-sheet` 生成 `output/character-visual-slice.png` 与 `output/character-visual-slice-silhouettes.png`，用于检查逐帧动作和纯黑轮廓。这两张本地验收图位于已忽略的 `output/`，不进入版本库。
```

- [ ] **Step 7: 运行完整非浏览器验证链**

```powershell
npm run assets:characters
npm run assets:character-sheet
npm run assets:verify
npm test
npm run balance
```

Expected:

- `assets:characters`：5 atlases built。
- `assets:character-sheet`：2 sheets, 5 subjects。
- `assets:verify`：现有 75 玩家武器帧、15 图标、15 揭晓图、69 音频 cue 全部保留，并新增 5 个角色图集。
- `npm test`：0 failed。
- `npm run balance`：0 failed。

根据任务约束，不调用 Browser、Chrome、Computer Use 或 Playwright。

- [ ] **Step 8: 提交验证与文档**

```powershell
git add scripts/render-character-contact-sheet.mjs scripts/verify-asset-pack.mjs tests/character-atlas-tools.test.mjs README.md
git commit -m "test: verify character visual slice"
```

## Task 12: 最终回归与工作树交付

**Files:**
- Verify only: all changed files

- [ ] **Step 1: 检查没有误改战斗数值和全量资源**

Run: `git diff 2fb2619 -- js/core js/game/world-data.js js/core/weapon-system.js`

Expected: 无输出。若有输出，逐项确认并撤销不属于视觉接入的改动。

- [ ] **Step 2: 检查旧资源回退仍完整**

Run: `node --test tests/sprite-assets.test.mjs tests/visual-identity.test.mjs tests/presentation-assets.test.mjs`

Expected: 全部 PASS，`dodger`、`support`、`shield_guard` 和非 `basic_knife` 武器仍有可绘制资源。

- [ ] **Step 3: 再跑一次完整验证并保存结果摘要**

Run: `npm test && npm run assets:verify && npm run balance`

Expected: 三条命令退出码均为 0。

- [ ] **Step 4: 确认工作树只剩忽略的验收输出**

Run: `git status --short`

Expected: 无输出；`output/character-visual-slice.png` 和轮廓图因 `output/` 规则不会出现。

- [ ] **Step 5: 按 finishing-a-development-branch 流程交付分支**

读取并执行 `superpowers:finishing-a-development-branch`。报告分支名 `codex/pixel-character-visual-slice`、所有提交、测试总数、联系表绝对路径，并明确主工作区仍保留的两处未提交符文投射修复没有被覆盖。

## 最终实施结果（2026-07-26）

- 原始目标的玩家符文投射刃、裂根兽、日冕观测者、树甲守卫和藤冠猎手均已制作并接入。
- 后续补齐闪叶猎手、绿焰幼体、灵蜂祭司、晶盾矿卫、裂隙胃囊、回声复制体和旧秒术士，10 类普通敌人达到全覆盖。
- 后续又完成其余 14 把玩家武器的独立六状态动画；当前资产验证结果为 26 张高精度角色图集、553 个动画帧、75 个后备武器换装帧、15 个图标、15 张揭晓图和 69 条音效。
- 10 类普通敌人后续按职责改为 48–76px 分层绘制尺寸，并同步修正脚底锚点、血条与盾面；18–32px 逻辑碰撞盒保持不变。
- 分裂子体按实际实体尺寸缩放并持有独立视觉状态；普通敌人移动、前摇、攻击、受击和死亡以及藤冠猎手阶段状态进入真实更新循环；全武器有限弹道、前摇目标中心和静止命中均有回归测试。
- 原计划中的 “5 atlases / 5 subjects” 是历史阶段验收值，不再代表当前主分支状态。
