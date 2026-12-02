import assert from 'node:assert/strict';
import {
  VIEWPORT_PRESETS,
  clampViewportDimension,
  getOrientedDimensions,
  MIN_VIEWPORT_DIM,
  MAX_VIEWPORT_DIM,
} from '../viewportPresets';

assert.equal(VIEWPORT_PRESETS.length, 12, 'Expected 12 viewport presets across Mobile/Tablet/Laptop/Desktop');

const mobileSm = VIEWPORT_PRESETS.find((p) => p.id === 'mobile-sm');
assert.deepEqual({ w: mobileSm?.width, h: mobileSm?.height }, { w: 320, h: 568 });

const desktopFhd = VIEWPORT_PRESETS.find((p) => p.id === 'desktop-fhd');
assert.deepEqual({ w: desktopFhd?.width, h: desktopFhd?.height }, { w: 1920, h: 1080 });

assert.equal(clampViewportDimension(-100, 375), 375);
assert.equal(clampViewportDimension(0, 375), 375);
assert.equal(clampViewportDimension(NaN, 375), 375);
assert.equal(clampViewportDimension(100, 375), MIN_VIEWPORT_DIM);
assert.equal(clampViewportDimension(9999, 375), MAX_VIEWPORT_DIM);

assert.deepEqual(getOrientedDimensions(375, 812, 'landscape'), { width: 812, height: 375 });
assert.deepEqual(getOrientedDimensions(812, 375, 'portrait'), { width: 375, height: 812 });

console.log('VIEWPORT PRESETS TESTS PASSED');
