import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { readHudLayout } from '../tests/helpers/hud-layout-readback.mjs';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4178';
const outputDirectory = resolve(process.argv[3] ?? 'output/mobile-qa');
const viewports = [
  { name: 'portrait', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 }
];

await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = [];

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      screen: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: true
    });
    await context.route('**/api/**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.pixelShootingAdventure);
    if (viewport.name === 'portrait') {
      const toggle = page.locator('#menu .turn-screen');
      await toggle.tap();
      assert.equal(await toggle.textContent(), '恢复竖屏');
      const start = await page.locator('#startNormalBtn').boundingBox();
      assert.ok(start.height > start.width && start.y + start.height <= viewport.height);
      await toggle.tap();
      assert.equal(await toggle.textContent(), '切换横屏');
    }
    await page.locator('.advanced-entry > summary').click();
    await page.locator('#playerNameInput').fill(`移动验收-${viewport.name}`);
    await page.locator('#startNormalBtn').click();
    await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');
    await page.waitForFunction(() => globalThis.pixelShootingAdventure.areGameplayControlsEnabled());
    await page.locator('#touchPause').waitFor({ state: 'visible' });

    const multiTouch = await page.evaluate(async () => {
      const joystick = document.querySelector('[data-mobile-joystick]');
      const fire = document.querySelector('[data-input-code="Space"]');
      const rect = joystick.getBoundingClientRect();
      joystick.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 11,
        pointerType: 'touch',
        clientX: rect.right - 4,
        clientY: rect.top + rect.height / 2,
        bubbles: true
      }));
      fire.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 22,
        pointerType: 'touch',
        bubbles: true
      }));
      await new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));
      const movement = globalThis.pixelShootingAdventure.input.getMovementVector();
      const shooting = globalThis.pixelShootingAdventure.input.getShootSignal().down;
      fire.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 22,
        pointerType: 'touch',
        bubbles: true
      }));
      joystick.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 11,
        pointerType: 'touch',
        clientX: rect.right - 4,
        clientY: rect.top + rect.height / 2,
        bubbles: true
      }));
      return { movement, shooting };
    });

    const layout = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.mobile-control-button')].filter(button => !button.hidden && button.getClientRects().length);
      const joystick = document.querySelector('[data-mobile-joystick]');
      const canvas = document.querySelector('#gameCanvas');
      const controls = document.querySelector('#mobileControls');
      const interactive = [joystick, ...buttons].map((element) => {
        const box = element.getBoundingClientRect();
        return {
          label: element.getAttribute('aria-label') || element.textContent.trim() || 'joystick',
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
          width: box.width,
          height: box.height
        };
      });
      const overlaps = [];
      for (let leftIndex = 0; leftIndex < interactive.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < interactive.length; rightIndex += 1) {
          const left = interactive[leftIndex];
          const right = interactive[rightIndex];
          const overlapWidth = Math.min(left.right, right.right) - Math.max(left.left, right.left);
          const overlapHeight = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
          if (overlapWidth > 1 && overlapHeight > 1) overlaps.push(`${left.label}/${right.label}`);
        }
      }
      const context = canvas.getContext('2d');
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      let opaqueSamples = 0;
      for (let index = 0; index < pixels.length; index += 1600) {
        const alpha = pixels[index + 3];
        if (alpha > 0) {
          opaqueSamples += 1;
          colors.add(`${pixels[index]},${pixels[index + 1]},${pixels[index + 2]}`);
        }
      }
      const canvasBox = canvas.getBoundingClientRect();
      return {
        coarsePointer: matchMedia('(any-pointer: coarse)').matches,
        controlsDisplay: getComputedStyle(controls).display,
        buttonCount: buttons.length,
        buttonCodes: buttons.map(button => button.dataset.inputCode).sort(),
        interactive,
        overlaps,
        horizontalOverflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
        canvasBox: {
          left: canvasBox.left,
          top: canvasBox.top,
          right: canvasBox.right,
          bottom: canvasBox.bottom,
          width: canvasBox.width,
          height: canvasBox.height
        },
        opaqueSamples,
        sampledColors: colors.size
      };
    });

    assert.equal(pageErrors.length, 0, `${viewport.name}: page errors ${pageErrors.join('; ')}`);
    assert.equal(layout.coarsePointer, true, `${viewport.name}: coarse pointer media query`);
    assert.equal(layout.controlsDisplay, 'block', `${viewport.name}: controls must be visible`);
    const initialActions = ['Escape', 'KeyR', 'Space'];
    assert.deepEqual(layout.buttonCodes, initialActions, `${viewport.name}: only initially available actions`);
    assert.ok(layout.interactive.every((box) => box.width >= 48 && box.height >= 48), `${viewport.name}: 48px targets`);
    assert.ok(layout.interactive.every((box) => (
      box.left >= 0 && box.top >= 0 && box.right <= viewport.width && box.bottom <= viewport.height
    )), `${viewport.name}: controls inside viewport`);
    assert.deepEqual(layout.overlaps, [], `${viewport.name}: controls must not overlap`);
    assert.ok(layout.horizontalOverflow <= 0, `${viewport.name}: no horizontal overflow`);
    assert.ok(layout.canvasBox.width > 0 && layout.canvasBox.height > 0, `${viewport.name}: canvas visible`);
    assert.ok(layout.opaqueSamples > 100 && layout.sampledColors > 12, `${viewport.name}: canvas rendered nonblank game pixels`);
    assert.ok(multiTouch.movement.x > 0.6, `${viewport.name}: joystick movement active`);
    assert.equal(multiTouch.shooting, true, `${viewport.name}: fire active with joystick`);

    const screenshotPath = resolve(outputDirectory, `${viewport.name}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    const checks = viewport.name === 'landscape' ? await checkLandscape(page) : await checkManualTurn(page);
    assert.deepEqual(pageErrors, [], 'Mobile dialog and touch errors');
    report.push({ viewport, screenshotPath, layout, multiTouch, pageErrors, checks });
    await context.close();
  }
} finally {
  await browser.close();
}

// Leave the browser in portrait, just like an orientation-locked phone.
async function checkManualTurn(page) {
  const tap = selector => page.locator(selector).tap();
  const controls = () => page.waitForFunction(() => pixelShootingAdventure.areGameplayControlsEnabled());
  await tap('#touchPause');
  await tap('#pauseMenu .turn-screen');
  await tap('#resumeBtn');
  await controls();
  const layer = page.locator('#landscapeScene');
  await layer.waitFor({ state: 'visible' });
  assert.ok(await page.evaluate(() => innerHeight > innerWidth && document.documentElement.scrollWidth <= innerWidth));
  const stick = await page.locator('[data-mobile-joystick]').boundingBox();
  const fire = await page.locator('[data-input-code="Space"]').boundingBox();
  const canvas = await page.locator('#gameCanvas').boundingBox();
  assert.ok(stick.y + stick.height <= canvas.y && fire.y >= canvas.y + canvas.height);
  const session = await page.context().newCDPSession(page);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const touchPoints = [
      { id: 1, x: stick.x + stick.width * (0.5 - dy * 0.4), y: stick.y + stick.height * (0.5 + dx * 0.4) },
      { id: 2, x: fire.x + fire.width / 2, y: fire.y + fire.height / 2 }
    ];
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    const [move, shot] = await page.evaluate(() => {
      const input = pixelShootingAdventure.input;
      return [input.getMovementVector(), input.getShootSignal().down];
    });
    assert.ok(shot && dx * move.x + dy * move.y > 0.6, 'Manual rotation must match both thumb directions');
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await session.detach();
  await tap('#touchPause');
  await tap('#pauseMenu .turn-screen');
  await layer.waitFor({ state: 'hidden' });
  await tap('#pauseMenu .turn-screen');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => !document.body.hasAttribute('data-turned'));
  await tap('#resumeBtn');
  await controls();
  const box = await layer.boundingBox();
  assert.ok(box.width > box.height, 'Native rotation must cancel the manual turn');
  return [{ manualLandscape: true, directions: 4, simultaneousFire: true, nativeHandoff: true }];
}

async function checkLandscape(page) {
  const gameReady = () => page.waitForFunction(() => pixelShootingAdventure.areGameplayControlsEnabled());
  const tap = selector => page.locator(selector).tap();
  const stableKeys = () => Promise.all(['Space', 'KeyR'].map(code =>
    page.locator(`[data-input-code="${code}"]`).boundingBox()));
  const before = await stableKeys();
  // Seed inventory only. Exercise the real controller, dialogs and touch handlers.
  await page.evaluate(() => {
    const game = pixelShootingAdventure;
    game.unlockedWeapons.push('combat_knife');
    game.upgradeDraftCharges = 1;
    game.player.health = 23;
  });
  await page.locator('#touchPause[data-ready="draft"], #touchPause[data-ready="both"]').waitFor();
  assert.deepEqual(await stableKeys(), before, 'Unlocking secondary actions must not move fire or skill');
  for (const code of ['KeyE', 'KeyQ']) {
    assert.ok(await page.locator(`[data-input-code="${code}"]`).isVisible(), `Missing ${code}`);
  }
  await tap('#touchPause');
  await page.locator('#pauseMenu').waitFor();
  const stopped = await page.evaluate(() => pixelShootingAdventure.worldTimeMs);
  for (const [open, close] of [['pauseUpgradeBtn', 'closeUpgradeBtn'], ['pauseArmoryBtn', 'closeArmoryBtn']]) {
    await tap('#' + open);
    await tap('#' + close);
    assert.ok(await page.locator('#pauseMenu').isVisible());
    assert.equal(await page.evaluate(() => pixelShootingAdventure.worldTimeMs), stopped);
  }
  await tap('#pauseAdjustBtn');
  assert.ok(await page.locator('#pauseOptions').isVisible());
  await tap('#pauseAdjustBtn');
  assert.ok(await page.locator('#pauseDetails').isVisible());
  await tap('#resumeBtn');
  await gameReady();
  assert.ok(await page.evaluate(() => !pixelShootingAdventure.input.getShootSignal().down));
  const checks = [];
  for (const [width, height, inset] of [[852, 300, 0], [852, 393, 49], [672, 393, 0], [667, 320, 0], [568, 320, 0]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async inset => {
      const style = document.getElementById('gameShell').style;
      for (const key of ['--left', '--right']) {
        if (inset) style.setProperty(key, inset + 'px');
        else style.removeProperty(key);
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, inset);
    const layout = await page.evaluate(readHudLayout);
    assert.deepEqual(layout.issues, [], `${width}×${height} landscape HUD`);
    assert.equal(await page.locator('#gameShell').getAttribute('data-critical'), 'true');
    for (const label of ['touchPause', 'KeyR', 'Space', 'KeyQ', 'KeyE', 'mobile-stick']) {
      const action = layout.cues.find(c => c.label === label);
      assert.ok(action && action.x >= inset - 1 && action.right <= width - inset + 1
        && Math.min(action.width, action.height) >= 48, `${label} must be visible, reachable and at least 48px`);
    }
    if (width === 672) {
      // Visible area of a 393px phone turned with browser chrome still present.
      const stick = layout.cues.find(c => c.label === 'mobile-stick');
      assert.ok(stick.width >= 90 && stick.width <= 100, 'keep the visible stick compact');
      assert.ok(layout.battlefield.width >= 448 && layout.battlefield.height >= 336,
        'reserve enough screen space for combat');
    }
    checks.push({ width, height, inset, battlefield: layout.battlefield });
  }
  return checks;
}

const reportPath = resolve(outputDirectory, 'report.json');
await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ ok: true, reportPath, viewports: report.map((entry) => ({
  name: entry.viewport.name,
  controls: entry.layout.buttonCount,
  overlaps: entry.layout.overlaps.length,
  colors: entry.layout.sampledColors,
  multiTouch: entry.multiTouch
})) }));
