import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const liveOrigin = 'https://prism-era-time-hunter.bloodsmickey.chatgpt.site';
const meta = (key) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]+)"`))?.[1];

test('full campaign and short play are distinct visible entry choices before the demo or collapsed options', () => {
  const opening = html.slice(html.indexOf('class="menu-copy"'), html.indexOf('<figure class="entry-demo"'));
  assert.match(opening, /id="startQuickBtn"[^>]*>轻松短局/);
  assert.match(opening, /id="startNormalBtn"[^>]*>开始完整战役/);
  assert.match(opening, /55 关/);
  assert.equal([...html.matchAll(/id="startNormalBtn"/g)].length, 1, 'reuse the existing start action');
});

test('initial HTML disables game controls until bindings are ready, with a native reload fallback', () => {
  const controls = html.match(/<fieldset\b[^>]*id="entryControls"[^>]*>[\s\S]*?<\/fieldset>/)?.[0];
  assert.ok(controls, 'early visitors must not see a falsely actionable start button');
  assert.match(controls.split('>')[0], /\bdisabled\b/);
  for (const id of ['startQuickBtn', 'startNormalBtn', 'startSurvivalBtn', 'startDailyBtn', 'replayTutorialBtn', 'menuMusicToggle']) {
    assert.match(controls, new RegExp(`id="${id}"`));
  }
  const status = html.match(/<p\b[^>]*id="startupStatus"[^>]*>[\s\S]*?<\/p>/)?.[0];
  assert.match(status ?? '', /role="status"/);
  assert.match(status ?? '', /正在准备/);
  assert.match(status ?? '', /<a href="">刷新重试<\/a>/);
});

test('the start screen offers a silent opt-in real-game demo without preloading video', () => {
  const video = html.match(/<video\b[^>]*id="entryDemo"[^>]*>/)?.[0];
  assert.ok(video, 'the game-native start screen needs an actual gameplay demo');
  assert.match(video, /\bcontrols\b/);
  assert.match(video, /\bmuted\b/);
  assert.match(video, /\bplaysinline\b/);
  assert.match(video, /preload="none"/);
  assert.doesNotMatch(video, /\bautoplay\b|\bloop\b/);
  assert.match(html, /<track[^>]*kind="captions"/);
  assert.match(html, /实机画面.*脚本操作/);
});

test('the existing story survives as a closed secondary native disclosure', () => {
  const story = html.match(/<details\b[^>]*id="storyEntry"[^>]*>[\s\S]*?<\/details>/)?.[0];
  assert.ok(story, 'preserve the story without blocking immediate play');
  assert.doesNotMatch(story.split('>')[0], /\bopen\b/);
  assert.match(story, /<summary>[^<]*故事/);
  assert.match(story, /世界曾经不会死亡/);
  assert.match(story, /锚点零号/);
});

test('metadata describes current action rules and uses the verified public origin', () => {
  assert.match(meta('description') ?? '', /移动.*开火.*时间/);
  assert.equal(meta('og:title'), '棱镜纪元：时骸猎手');
  assert.equal(meta('og:url'), `${liveOrigin}/`);
  assert.equal(meta('og:image'), `${liveOrigin}/assets/entry/social-preview.png`);
  assert.equal(meta('twitter:image'), meta('og:image'));
  assert.equal(meta('twitter:card'), 'summary_large_image');
  assert.equal(meta('og:description'), meta('description'));
  assert.equal(meta('twitter:description'), meta('description'));
});

test('favicon is a real project asset rather than an empty data URL', () => {
  const icon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
  assert.equal(icon, '/assets/entry/favicon-32.png');
  assert.ok(existsSync(new URL(`..${icon}`, import.meta.url)), 'favicon must be packaged with the game');
});

test('the browser icon uses a delivery-size PNG within a 4 KiB budget', () => {
  const icon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
  const bytes = readFileSync(new URL(`..${icon}`, import.meta.url));
  assert.ok(bytes.length > 0 && bytes.length <= 4096, `favicon is ${bytes.length} bytes; budget is 4096`);
  assert.equal(bytes.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(bytes.readUInt32BE(16), 32);
  assert.equal(bytes.readUInt32BE(20), 32);
});

test('statically loaded entry artwork stays within 256 KiB before opting in to video', () => {
  const icon = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
  const poster = html.match(/<video[^>]*poster="([^"]+)"/)?.[1];
  assert.ok(icon && poster, 'keep a real icon and a visible gameplay poster');
  const images = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
  const bytes = [icon, poster, ...images].reduce((sum, path) => sum + readFileSync(new URL(`..${path}`, import.meta.url)).length, 0);
  assert.ok(bytes <= 256 * 1024, `entry artwork is ${bytes} bytes; budget is 262144`);
});
