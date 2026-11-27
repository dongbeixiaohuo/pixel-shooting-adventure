import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const LEVELS = [5, 25, 40, 55];

function targetError(baseUrl) {
  let url;
  try { url = new URL(baseUrl); } catch { return new Error(`Invalid audit target: ${baseUrl}`); }
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !localHosts.has(url.hostname)) {
    return new Error('Audit target must be a credential-free local http(s) URL');
  }
  return null;
}

function message(error) { return error instanceof Error ? error.message : String(error); }

export async function runAudit({ baseUrl = 'http://127.0.0.1:4178', outputDirectory = 'output/hostile-attacks', browserType = chromium, writeReport = writeFile } = {}) {
  const output = resolve(outputDirectory);
  await mkdir(output, { recursive: true });
  const reportPath = resolve(output, 'report.json');
  const report = [], pageErrors = [], cleanupErrors = [];
  let browser, context, mainError = targetError(baseUrl);
  try {
    if (mainError) throw mainError;
    browser = await browserType.launch({ channel: 'chrome', headless: true });
    context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(message(error)));
    await page.route('**/api/**', (route) => route.fulfill({ status: 503, body: 'Audit API isolation' }));
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.locator('.advanced-entry > summary').click();
    await page.locator('#playerNameInput').fill('敌弹验收');
    await page.locator('#startNormalBtn').click();
    await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');
    for (const level of LEVELS) {
      let result = null, hostilePeak = 0, maxThreatReserved = 0, maxLegacyCount = 0, maxInvalidCount = 0;
      const screenshotPath = resolve(output, `level-${level}.png`);
      try {
        await page.evaluate((targetLevel) => {
          const game = globalThis.pixelShootingAdventure;
          game.level = targetLevel;
          game.spawnLevel();
          game.player.y = 540;
          game.player.maxHealth = 100000;
          game.player.health = 100000;
          game.player.shieldCharges = 99;
        }, level);
        await page.waitForFunction(() => {
          const game = globalThis.pixelShootingAdventure;
          return game.renderer.isSceneReady(game);
        });
        await page.keyboard.down('ArrowUp');
        for (let sample = 0; sample < 16; sample += 1) {
          await page.waitForTimeout(200);
          const current = await page.evaluate(() => {
            const game = globalThis.pixelShootingAdventure;
            const sources = game.boss ? [...game.enemies, game.boss] : game.enemies;
            return {
              level: game.level,
              profileIds: [...new Set(sources.map((source) => source.attackProfileId))].sort(),
              hostileCount: game.enemyProjectiles.filter((entity) => entity.hostileAttack).length,
              legacyCount: game.enemyProjectiles.filter((entity) => entity.owner === 'enemy' && !entity.hostileAttack).length,
              threatReserved: game.hostileAttackDirector.budget.reserved,
              threatLimit: game.hostileAttackDirector.budget.limit,
              invalidCount: game.enemyProjectiles.filter((entity) => ![entity.x, entity.y, entity.lifeMs].every(Number.isFinite)).length,
              pageState: game.state
            };
          });
          result = current;
          maxThreatReserved = Math.max(maxThreatReserved, current.threatReserved);
          maxLegacyCount = Math.max(maxLegacyCount, current.legacyCount);
          maxInvalidCount = Math.max(maxInvalidCount, current.invalidCount);
          if (current.hostileCount > hostilePeak) {
            hostilePeak = current.hostileCount;
            await page.screenshot({ path: screenshotPath, fullPage: false });
          }
        }
        report.push({ ...result, hostilePeak, maxThreatReserved, maxLegacyCount, maxInvalidCount, screenshotPath });
        assert.equal(result.pageState, 'playing');
        assert.equal(maxLegacyCount, 0);
        assert.equal(maxInvalidCount, 0);
        assert.ok(hostilePeak > 0);
        assert.ok(maxThreatReserved <= result.threatLimit);
      } finally {
        await page.keyboard.up('ArrowUp').catch((error) => cleanupErrors.push(message(error)));
      }
    }
    assert.deepEqual(report.map((entry) => entry.level), LEVELS);
    assert.deepEqual(pageErrors, []);
  } catch (error) {
    if (!mainError) mainError = error;
  } finally {
    for (const resource of [context, browser]) {
      if (!resource) continue;
      try { await resource.close(); } catch (error) { cleanupErrors.push(message(error)); }
    }
  }
  if (cleanupErrors.length && !mainError) mainError = new Error(`Cleanup failed: ${cleanupErrors[0]}`);
  const payload = { ok: !mainError, ...(mainError ? { error: message(mainError) } : {}), pageErrors, report, ...(cleanupErrors.length ? { cleanupErrors } : {}) };
  try {
    await writeReport(reportPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (error) {
    throw mainError ?? error;
  }
  if (mainError) throw mainError;
  return { reportPath, levels: LEVELS };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runAudit({ baseUrl: process.argv[2], outputDirectory: process.argv[3] })
    .then(({ reportPath, levels }) => console.log(JSON.stringify({ ok: true, reportPath, levels })))
    .catch((error) => { console.error(message(error)); process.exitCode = 1; });
}
