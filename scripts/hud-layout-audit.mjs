import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { readHudLayout } from '../tests/helpers/hud-layout-readback.mjs';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4178';
const address = new URL(baseUrl);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname), 'QA must only run against a local preview');
const outputDirectory = resolve(process.argv[3] ?? 'output/playwright/hud-layout');
await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const reports = [];
let clientScripts;
try {
  for (const viewport of [
    { width: 1280, height: 720, touch: false },
    { width: 844, height: 390, touch: false },
    { width: 390, height: 844, touch: false },
    { width: 844, height: 390, touch: true },
    { width: 390, height: 844, touch: true },
    { width: 740, height: 360, touch: true },
    { width: 360, height: 740, touch: true }
  ]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.touch, isMobile: viewport.touch });
    const isolatedApiRequests = [];
    await context.route('**/api/**', route => {
      isolatedApiRequests.push({ method: route.request().method(), path: new URL(route.request().url()).pathname });
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"QA isolated"}' });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const mode of ['normal', 'survival', 'quick']) {
      await page.goto(baseUrl);
      const observedScripts = await page.locator('script[src]').evaluateAll(nodes => nodes.map(node => node.src).sort());
      clientScripts ??= observedScripts;
      assert.deepEqual(observedScripts, clientScripts, 'All layout cases must use the same client build');
      if (mode === 'survival') await page.locator('.advanced-entry > summary').click();
      await page.locator(`#start${mode === 'normal' ? 'Normal' : mode === 'survival' ? 'Survival' : 'Quick'}Btn`).click();
      await page.waitForFunction(() => globalThis.pixelShootingAdventure?.areGameplayControlsEnabled());
      if (viewport.touch) await page.locator('#touchPause').waitFor({ state: 'visible' });
      for (const cinematic of [false, true]) {
        if (cinematic) {
          await page.locator('#gameCanvas').focus();
          await page.keyboard.down('Shift');
          try {
            await page.keyboard.press('c');
            await page.waitForFunction(() => document.getElementById('gameShell').dataset.cinematic === 'true');
          } finally {
            await page.keyboard.up('Shift');
          }
        }
        const layout = await page.evaluate(readHudLayout);
        const name = `${viewport.width}x${viewport.height}-${viewport.touch ? 'touch' : 'pointer'}-${mode}-${cinematic ? 'cinematic' : 'standard'}`;
        reports.push({ name, layout, errors: [...errors], isolatedApiRequests: [...isolatedApiRequests] });
        if (layout.issues.length || errors.length || (viewport.touch && mode === 'normal')) {
          await page.screenshot({ path: resolve(outputDirectory, `${name}.png`) });
        }
        assert.deepEqual(errors, [], `${name}: browser errors`);
        assert.deepEqual(layout.issues, [], `${name}: ${layout.issues.join('; ')}`);
        if (viewport.width === 1280 && mode === 'normal' && !cinematic) {
          await page.locator('.hud').evaluate(el => { el.style.opacity = '0'; });
          const invisible = await page.evaluate(readHudLayout);
          assert.ok(invisible.issues.includes('healthValue is not readable'), 'Geometry alone must not accept an invisible HUD');
          await page.locator('.hud').evaluate(el => { el.style.removeProperty('opacity'); });
        }
      }
      // Deliberately seeded display boundaries, not evidence of a real completed run.
      await page.evaluate(() => {
        const game = globalThis.pixelShootingAdventure;
        game.toggleCinematic();
        if (game.mode === 'quick') {
          game.skipTutorial();
          game.quickRun.stage = 4;
          game.spawnLevel();
        } else {
          for (const key of Object.keys(game.gems)) game.gems[key] = 9999;
          game.upgradeDraftCharges = 3;
          game.level = 55;
          game.spawnLevel();
          game.player.maxHealth = 1000;
          game.player.health = 999;
        }
      });
      await page.waitForFunction(() => document.getElementById('gameShell').dataset.cinematic === 'false');
      // Spawning the last level can still be loading sprites after cinematic mode clears.
      await page.waitForFunction(() => globalThis.pixelShootingAdventure.areGameplayControlsEnabled());
      if (viewport.touch) await page.locator('#touchPause').waitFor({ state: 'visible' });
      const boundary = await page.evaluate(readHudLayout);
      reports.push({ name: `${viewport.width}x${viewport.height}-${viewport.touch ? 'touch' : 'pointer'}-${mode}-seeded-boundary`, layout: boundary, errors: [...errors] });
      if (boundary.issues.length) await page.screenshot({ path: resolve(outputDirectory, `${viewport.width}x${viewport.height}-${viewport.touch ? 'touch' : 'pointer'}-${mode}-boundary.png`) });
      assert.deepEqual(errors, [], `${mode} seeded boundary: browser errors`);
      assert.deepEqual(boundary.issues, [], `${mode} seeded display boundary`);
      if (viewport.touch && mode === 'normal') {
        for (const rotated of [true, false]) {
          await page.setViewportSize(rotated ? { width: viewport.height, height: viewport.width } : viewport);
          await page.evaluate(() => new Promise(resolveFrame => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))));
          const layout = await page.evaluate(readHudLayout);
          const rotationName = `${viewport.width}x${viewport.height}-touch-${rotated ? 'rotated' : 'restored'}-boundary`;
          reports.push({ name: rotationName, layout, errors: [...errors] });
          if (layout.issues.length) {
            await page.screenshot({ path: resolve(outputDirectory, `${rotationName}.png`) });
            console.error(JSON.stringify({ case: rotationName, geometry: await page.evaluate(() => ({
              header: { scroll: document.querySelector('.combat-header').scrollHeight, client: document.querySelector('.combat-header').clientHeight },
              panels: [...document.querySelectorAll('.hud, .battle-guidance, .threat-panel, .time-badge, .time-resources, .ranked-run-status')]
                .map((element) => ({ name: element.className, rect: element.getBoundingClientRect().toJSON(), gap: getComputedStyle(element).gap }))
            })) }));
          }
          assert.deepEqual(layout.issues, [], `${rotationName}: rotation must retain non-overlapping status, controls and battlefield`);
          if (layout.viewport.width > layout.viewport.height) {
            const hud = layout.cues.find(c => c.label === 'hud');
            const pause = layout.cues.find(c => c.label === 'touchPause');
            assert.ok(hud && pause && pause.x - hud.right >= 4,
              `${rotationName}: after rotation health and pause belong on opposite sides`);
          }
        }
      }
      if (viewport.width === 390 && mode === 'normal') {
        await page.evaluate(() => {
          const fonts = [...document.querySelectorAll('.combat-header, .combat-header *')].map(el => [el, parseFloat(getComputedStyle(el).fontSize)]);
          for (const [el, size] of fonts) el.style.fontSize = `${size * 2}px`;
        });
        const enlarged = await page.evaluate(readHudLayout, { allowHeaderScroll: true });
        const beforeScroll = await page.evaluate(() => ({ world: pixelShootingAdventure.worldTimeMs, x: pixelShootingAdventure.player.x, y: pixelShootingAdventure.player.y }));
        await page.locator('.combat-header').focus();
        await page.keyboard.press('End');
        const scrollable = await page.locator('.combat-header').evaluate(el => el.scrollHeight > el.clientHeight + 1);
        if (viewport.touch && scrollable) await page.waitForFunction(() => document.querySelector('.combat-header').scrollTop > 0);
        const afterScroll = await page.evaluate(() => ({ world: pixelShootingAdventure.worldTimeMs, x: pixelShootingAdventure.player.x, y: pixelShootingAdventure.player.y }));
        assert.deepEqual(afterScroll, beforeScroll, 'Scrolling status must not move the player or advance world time');
        enlarged.textAccess = await page.evaluate(() => {
          const header = document.querySelector('.combat-header'), results = [];
          for (const el of header.querySelectorAll('.hud-group > *, #timeBadge, #rankedRunStatus, .threat-panel')) {
            if (!el.getClientRects().length || el.closest('.hidden, [hidden]')) continue;
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const r = el.getBoundingClientRect(), h = header.getBoundingClientRect();
            results.push({ label: el.id || el.textContent.trim(), reachable: r.top >= h.top - 1 && r.bottom <= h.bottom + 1 });
          }
          header.scrollTop = 0;
          return results;
        });
        reports.push({ name: `390x844-${viewport.touch ? 'touch' : 'pointer'}-text200`, layout: enlarged, errors: [...errors] });
        await page.screenshot({ path: resolve(outputDirectory, `390x844-${viewport.touch ? 'touch' : 'pointer'}-text200.png`) });
        assert.deepEqual(errors, [], '200% text: browser errors');
        assert.deepEqual(enlarged.issues, [], '200% text must not displace or cover the battlefield');
        assert.ok(enlarged.textAccess.length && enlarged.textAccess.every(field => field.reachable), 'All enlarged status fields must be reachable by scrolling, without shrinking their text');
      }
    }
    // Feature fallback, not an old-browser compatibility claim.
    await page.addStyleTag({ content: '.battlefield-viewport { container-type: normal !important; } #gameCanvas { width: auto !important; height: auto !important; }' });
    const fallback = await page.evaluate(readHudLayout);
    reports.push({ name: `${viewport.width}x${viewport.height}-${viewport.touch ? 'touch' : 'pointer'}-intrinsic-fallback`, layout: fallback, errors: [...errors] });
    assert.deepEqual(fallback.issues, [], 'Intrinsic canvas fallback must retain size, aspect ratio and separation');
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(resolve(outputDirectory, 'report.json'), JSON.stringify(reports.map(report => ({ ...report, clientScripts })), null, 2));
}
console.log(JSON.stringify({ ok: true, cases: reports.length, outputDirectory }));
