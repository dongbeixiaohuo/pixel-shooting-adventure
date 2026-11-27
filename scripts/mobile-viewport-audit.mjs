import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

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
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.pixelShootingAdventure);
    await page.locator('.advanced-entry > summary').click();
    await page.locator('#playerNameInput').fill(`移动验收-${viewport.name}`);
    await page.locator('#startNormalBtn').click();
    await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');
    await page.waitForTimeout(350);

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
    assert.deepEqual(layout.buttonCodes, ['Escape', 'KeyE', 'KeyI', 'KeyR', 'Space'], `${viewport.name}: only initially available actions`);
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
    report.push({ viewport, screenshotPath, layout, multiTouch, pageErrors });
    await context.close();
  }
} finally {
  await browser.close();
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
