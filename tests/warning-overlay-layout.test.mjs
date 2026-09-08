import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../js/game/renderer.js';
import { WarningOverlayLayout } from '../js/game/warning-overlay-layout.js';

test('warning layout observes shell mode changes when the canvas has a sizing wrapper', () => {
  const shell = {}, wrapper = {}, observed = [];
  const canvas = { parentElement: wrapper, closest: selector => selector === '.game-shell' ? shell : null,
    ownerDocument: { querySelectorAll: () => [], defaultView: {
      MutationObserver: class { observe(element) { observed.push(element); } }
    } } };
  new WarningOverlayLayout(canvas);
  assert.ok(observed.includes(shell), 'mode changes belong to the shell, not the canvas sizing wrapper');
});

test('warning layout measures visible text rather than the empty full-width status row and invalidates on text changes', () => {
  let reads = 0;
  const observed = [];
  const status = { matches: selector => selector.includes('#rankedRunStatus'),
    getBoundingClientRect: () => ({ left: 0, top: 130, width: 800, height: 25 }) };
  let ink = [{ left: 300, top: 132, width: 200, height: 18 }];
  const canvas = { width: 800, height: 600, parentElement: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    ownerDocument: { querySelectorAll: () => [status],
      createRange: () => ({ selectNodeContents: () => {},
        getClientRects: () => { reads += 1; return ink; } }),
      defaultView: { MutationObserver: class {
        constructor(callback) { this.callback = callback; }
        observe(element, options) { observed.push({ element, options, invalidate: this.callback }); }
      } } } };
  const layout = new WarningOverlayLayout(canvas);
  assert.deepEqual(layout.read(), [{ x: 300, y: 132, width: 200, height: 18 }]);
  for (let i = 0; i < 20; i += 1) layout.read();
  assert.equal(reads, 1, 'stable frames must not remeasure text');
  ink = [{ left: 200, top: 132, width: 400, height: 18 }];
  const textObserver = observed.find(item => item.element === status);
  assert.ok(textObserver?.options.childList && textObserver?.options.characterData
    && textObserver?.options.subtree, 'same-size status row still invalidates when its text changes');
  textObserver.invalidate();
  assert.deepEqual(layout.read(), [{ x: 200, y: 132, width: 400, height: 18 }]);
});

test('actual renderer supplies cached canvas-relative UI bounds only for incoming wall cues', () => {
  let reads = 0, resize, modeChange;
  const headerRect = { left: 200, top: 80, width: 500, height: 140 };
  const header = { getBoundingClientRect: () => { reads += 1; return headerRect; } };
  const view = {
    ResizeObserver: class { constructor(callback) { resize = callback; } observe() {} },
    MutationObserver: class { constructor(callback) { modeChange = callback; } observe() {} }
  };
  const canvas = { width: 800, height: 600, getContext: () => ({}), parentElement: {},
    getBoundingClientRect: () => { reads += 1; return { left: 100, top: 100, width: 800, height: 600 }; },
    ownerDocument: { defaultView: view, querySelectorAll: () => [header] } };
  const renderer = new Renderer(canvas), seen = [];
  renderer.hostileProjectileRenderer.drawTelegraph = (_warning, options) => seen.push(options);
  const state = { enemies: [{ attackTelegraphs: [{ kind: 'wall', entryCue: { paths: [[{}, {}, {}]] } }] }] };
  renderer.drawTelegraphs({});
  assert.equal(reads, 0, 'no layout measurement with no incoming walls');
  renderer.drawTelegraphs(state);
  assert.deepEqual(seen[0].warningOcclusions, [{ x: 100, y: 0, width: 500, height: 120 }]);
  const initialReads = reads;
  for (let i = 0; i < 20; i += 1) renderer.drawTelegraphs(state);
  assert.equal(reads, initialReads, 'stable frames must reuse measured rectangles');
  headerRect.height = 180;
  resize();
  renderer.drawTelegraphs(state);
  assert.equal(seen.at(-1).warningOcclusions[0].height, 160);
  headerRect.width = 0;
  modeChange();
  renderer.drawTelegraphs(state);
  assert.deepEqual(seen.at(-1).warningOcclusions, [], 'hidden UI must not displace arrows');
});
