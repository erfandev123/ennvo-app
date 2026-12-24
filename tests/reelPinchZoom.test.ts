import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PINCH_STATE,
  MAX_PINCH_SCALE,
  MIN_PINCH_SCALE,
  beginPinchGesture,
  updatePinchGesture,
  resetPinchGesture,
  shouldHideOverlaysForPinch,
} from '../src/utils/reelPinchZoom.ts';

describe('reelPinchZoom', () => {
  it('starts pinch gesture at base scale and updates smoothly on spread', () => {
    const start = beginPinchGesture({ x: 150, y: 400 }, { x: 250, y: 400 }, 1);
    assert.equal(start.active, true);
    assert.equal(start.scale, 1);
    assert.equal(start.initialDistance, 100);

    // Fingers spread from 100px to 220px and shift midpoint by (+20, -30)
    const updated = updatePinchGesture(
      start,
      { x: 110, y: 370 },
      { x: 330, y: 370 },
      390,
      844
    );
    assert.equal(updated.active, true);
    assert.equal(updated.scale, 2.2);
    assert.equal(updated.panX, 20);
    assert.equal(updated.panY, -30);
    assert.equal(shouldHideOverlaysForPinch(updated), true);
  });

  it('clamps scale to [1.0, 3.2] and clamps pan offsets within bounds', () => {
    const start = beginPinchGesture({ x: 180, y: 400 }, { x: 220, y: 400 }, 1);
    const overZoom = updatePinchGesture(
      start,
      { x: 0, y: 900 },
      { x: 400, y: 900 },
      390,
      844
    );
    assert.equal(overZoom.scale, MAX_PINCH_SCALE);
    const maxAllowedPanY = ((MAX_PINCH_SCALE - 1) * 844) / 2;
    assert.ok(overZoom.panY <= maxAllowedPanY + 0.01);

    const underZoom = updatePinchGesture(
      start,
      { x: 195, y: 400 },
      { x: 205, y: 400 },
      390,
      844
    );
    assert.equal(underZoom.scale, MIN_PINCH_SCALE);
    assert.equal(underZoom.panX, 0);
    assert.equal(underZoom.panY, 0);
  });

  it('resets back to default unzoomed state on release', () => {
    const reset = resetPinchGesture();
    assert.deepEqual(reset, DEFAULT_PINCH_STATE);
    assert.equal(shouldHideOverlaysForPinch(reset), false);
  });
});
