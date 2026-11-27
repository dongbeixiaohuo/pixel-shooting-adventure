import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4178/');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'QA must use a local preview');
const output = resolve(process.argv[3] ?? 'output/playwright/entry-experience');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const reports = [];

try {
  for (const viewport of [
    { width: 1280, height: 720, touch: false },
    { width: 844, height: 390, touch: true },
    { width: 390, height: 844, touch: true },
    { width: 320, height: 568, touch: true }
  ]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.touch, isMobile: viewport.touch });
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push({ url: request.url(), method: request.method() }));
    await page.goto(base.href, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'menu');
    const initial = await page.evaluate(() => {
      const panel = document.querySelector('.menu-panel');
      const start = document.getElementById('startQuickBtn');
      const video = document.getElementById('entryDemo');
      return {
        panel: panel.getBoundingClientRect().toJSON(), start: start.getBoundingClientRect().toJSON(),
        campaign: document.getElementById('startNormalBtn').getBoundingClientRect().toJSON(),
        campaignCollapsed: document.getElementById('startNormalBtn').closest('details:not([open])') !== null,
        scrollTop: panel.scrollTop, overflow: panel.scrollWidth - panel.clientWidth,
        bodyOverflow: document.documentElement.scrollWidth - innerWidth,
        videoPaused: video.paused, videoTime: video.currentTime, videoMuted: video.muted,
        storyOpen: document.getElementById('storyEntry').open,
        focused: document.activeElement.id
      };
    });
    assert.ok(initial.start.top >= initial.panel.top && initial.start.bottom <= Math.min(initial.panel.bottom, viewport.height), 'primary action is above the fold');
    assert.equal(initial.campaignCollapsed, false, 'full campaign is not hidden inside an advanced disclosure');
    assert.ok(initial.campaign.top >= initial.panel.top && initial.campaign.bottom <= Math.min(initial.panel.bottom, viewport.height), 'full campaign is also visible on the first screen');
    assert.equal(initial.scrollTop, 0, 'no automatic menu scroll');
    assert.ok(initial.overflow <= 1 && initial.bodyOverflow <= 1, 'no horizontal clipping');
    assert.equal(initial.videoPaused, true);
    assert.equal(initial.videoTime, 0);
    assert.equal(initial.videoMuted, true);
    assert.equal(initial.storyOpen, false);
    assert.equal(initial.focused, 'startQuickBtn');
    assert.equal(requests.filter(({ url }) => /\.(mp4|webm)(?:$|\?)/.test(url)).length, 0, 'video is not downloaded before opting in');
    await page.screenshot({ path: resolve(output, `${viewport.width}x${viewport.height}-initial.png`) });

    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'startNormalBtn', 'full campaign follows short play in keyboard order');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'entryDemo', 'native video is reachable after start with Tab');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.getElementById('entryDemo').currentTime > 0.2);
    const playback = await page.evaluate(() => {
      const video = document.getElementById('entryDemo');
      const image = document.createElement('canvas');
      image.width = 80; image.height = 60;
      const ctx = image.getContext('2d');
      ctx.drawImage(video, 0, 0, 80, 60);
      const pixels = ctx.getImageData(0, 0, 80, 60).data;
      const colors = new Set();
      for (let index = 0; index < pixels.length; index += 16) colors.add(`${pixels[index]},${pixels[index + 1]},${pixels[index + 2]}`);
      return { duration: video.duration, width: video.videoWidth, height: video.videoHeight, colors: colors.size, paused: video.paused };
    });
    assert.equal(playback.width, 800);
    assert.equal(playback.height, 600);
    assert.ok(playback.duration > 6 && playback.duration < 7, 'complete short demo delivered');
    assert.ok(playback.colors > 20, 'decoded actual nonblank video');
    assert.equal(playback.paused, false);
    assert.equal(requests.filter(({ url }) => /\/audio\//.test(url)).length, 0, 'silent demo does not start game music');

    await page.locator('#startQuickBtn').click();
    await page.waitForFunction(() => globalThis.pixelShootingAdventure.state === 'playing');
    assert.equal(await page.locator('#entryDemo').evaluate(video => video.paused), true, 'start pauses menu media');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'gameCanvas');
    await page.keyboard.press('Escape');
    await page.locator('#quitBtn').click();
    await page.waitForFunction(() => globalThis.pixelShootingAdventure.state === 'menu');
    assert.equal(await page.locator('#entryDemo').evaluate(video => video.paused), true, 'return does not autoplay');
    await page.locator('#storyEntry > summary').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#storyEntry').evaluate(node => node.open), true, 'native keyboard story disclosure');
    assert.ok(await page.locator('#storyEntry').innerText().then(value => value.includes('锚点零号')));

    if (viewport.width === 390) {
      // Synthetic lifecycle event: verifies our handler, not a real phone app switch.
      await page.locator('#entryDemo').evaluate(video => video.play());
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
      });
      assert.equal(await page.locator('#entryDemo').evaluate(video => video.paused), true, 'synthetic hidden event pauses media');
      await page.evaluate(() => {
        const fonts = [...document.querySelectorAll('.menu-panel, .menu-panel *')].map(node => [node, parseFloat(getComputedStyle(node).fontSize)]);
        for (const [node, size] of fonts) node.style.fontSize = `${size * 2}px`;
      });
      await page.locator('#startQuickBtn').scrollIntoViewIfNeeded();
      const enlarged = await page.locator('.menu-panel').evaluate(panel => ({
        overflow: panel.scrollWidth - panel.clientWidth,
        buttonOverflow: document.getElementById('startQuickBtn').scrollWidth - document.getElementById('startQuickBtn').clientWidth
      }));
      assert.ok(enlarged.overflow <= 1 && enlarged.buttonOverflow <= 1, '200% text remains within the scrollable menu');
      await page.screenshot({ path: resolve(output, '390x844-text-200.png') });
      reports.push({ scenario: 'synthetic-hidden-and-text-200', enlarged });
    }
    assert.deepEqual(errors, []);
    assert.equal(requests.filter(({ method }) => method === 'POST').length, 0, 'local quick flow makes no ticket or score posts');
    reports.push({ viewport, initial, playback, errors });
    await context.close();
  }

  const failureContext = await browser.newContext();
  const failure = await failureContext.newPage();
  await failure.route('**/time-control-demo*', route => route.abort());
  await failure.goto(base.href, { waitUntil: 'networkidle' });
  await failure.keyboard.press('Tab');
  await failure.keyboard.press('Tab');
  await failure.keyboard.press('Space');
  await failure.waitForFunction(() => document.getElementById('entryDemoStatus').textContent.includes('仍可直接开始'));
  await failure.locator('#startQuickBtn').click();
  await failure.waitForFunction(() => globalThis.pixelShootingAdventure.state === 'playing');
  reports.push({ scenario: 'blocked-media', gameStarted: true });
  await failureContext.close();

  const compatible = await browser.newContext();
  await compatible.addInitScript(() => { globalThis.DecompressionStream = undefined; });
  const page = await compatible.newPage();
  const profileRequests = [];
  page.on('request', request => {
    if (/\/hostile-attack-profiles(?:-[^/]+)?\.json$/.test(new URL(request.url()).pathname)) profileRequests.push(request.url());
  });
  await page.goto(base.href, { waitUntil: 'networkidle' });
  await page.locator('#startQuickBtn').click();
  await page.waitForFunction(() => globalThis.pixelShootingAdventure?.state === 'playing');
  assert.equal(profileRequests.length, 1, 'the HTML preload and the engine share one attack data download');
  reports.push({ scenario: 'without-decompression-stream', gameStarted: true });
  await compatible.close();

  const campaignContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await campaignContext.route('**/api/**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"QA isolated"}' }));
  const campaign = await campaignContext.newPage();
  await campaign.goto(base.href, { waitUntil: 'networkidle' });
  await campaign.locator('#startNormalBtn').click();
  await campaign.waitForFunction(() => window.pixelShootingAdventure.state === 'playing');
  const fullRun = await campaign.evaluate(() => {
    const g = window.pixelShootingAdventure;
    return { mode: g.mode, quickRun: g.quickRun, level: g.level, stage: g.runStage, test: g.testModes.tainted };
  });
  assert.deepEqual(fullRun, { mode: 'normal', quickRun: null, level: 1, stage: 'campaign', test: false });
  reports.push({ scenario: 'visible-campaign-launch', ...fullRun });
  await campaignContext.close();
} finally {
  await browser.close();
  await writeFile(resolve(output, 'report.json'), JSON.stringify(reports, null, 2));
}
console.log(JSON.stringify({ ok: true, scenarios: reports.length, output }));
