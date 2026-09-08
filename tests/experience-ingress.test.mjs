import test from 'node:test';
import assert from 'node:assert/strict';
import { createExperienceIngressLimiter } from '../js/shared/experience-storage-rules.js';

test('the transient network guard is bounded, expires, and never evicts live visitors to admit a flood', () => {
  let now = 0;
  const allow = createExperienceIngressLimiter(() => now);
  for (let i = 0; i < 60; i++) assert.equal(allow('same-network'), true);
  assert.equal(allow('same-network'), false);
  for (let i = 0; i < 511; i++) assert.equal(allow('network-' + i), true);
  assert.equal(allow('one-more-network'), false);
  assert.equal(allow('network-0'), true);
  now = 60000;
  assert.equal(allow('same-network'), true); assert.equal(allow('one-more-network'), true);
});
