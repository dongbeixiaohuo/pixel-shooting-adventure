import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const LEVELS = [5, 25, 40, 55];
const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4178';
const outputDirectory = resolve(process.argv[3] ?? 'output/hostile-attacks');
await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
const report = [];

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#playerNameInput').fill('敌弹验收');
  await page.locator('#startNormalBtn').click();
  await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');

  for (const level of LEVELS) {
    await page.evaluate((targetLevel) => {
      const game = globalThis.pixelShootingAdventure;
      game.level = targetLevel;
      game.spawnLevel();
      game.player.y = 540;
      game.player.maxHealth = 100000;
      game.player.health = 100000;
      game.player.shieldCharges = 99;
    }, level);
    await page.keyboard.down('ArrowUp');
    const screenshotPath = resolve(outputDirectory, `level-${level}.png`);
    let result = null;
    let hostilePeak = 0;
    let maxThreatReserved = 0;
    let maxLegacyCount = 0;
    let maxInvalidCount = 0;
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
    await page.keyboard.up('ArrowUp');
    assert.equal(result.pageState, 'playing');
    assert.equal(maxLegacyCount, 0);
    assert.equal(maxInvalidCount, 0);
    assert.ok(hostilePeak > 0);
    assert.ok(maxThreatReserved <= result.threatLimit);
    report.push({ ...result, hostilePeak, maxThreatReserved, maxLegacyCount, maxInvalidCount, screenshotPath });
  }
  assert.deepEqual(report.map((entry) => entry.level), LEVELS);
  assert.deepEqual(pageErrors, []);
  const reportPath = resolve(outputDirectory, 'report.json');
  await writeFile(reportPath, JSON.stringify({ ok: true, pageErrors, report }, null, 2), 'utf8');
  console.log(JSON.stringify({ ok: true, reportPath, levels: LEVELS }));
} finally {
  await context.close();
  await browser.close();
}
