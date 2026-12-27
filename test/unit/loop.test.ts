import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RenderLoop } from '../../src/engine/loop.js';
import type { FrameScheduler } from '../../src/engine/loop.js';
import { LogicalClock } from '../../src/engine/clock.js';
import { TICK_MS } from '../../src/constants.js';

/** A scheduler the test fires by hand: one pending callback, like requestAnimationFrame. */
function manualScheduler(): { scheduler: FrameScheduler; frame(timestamp: number): void } {
  let pending: ((timestamp: number) => void) | null = null;
  let handle = 0;
  return {
    scheduler: {
      request(callback) {
        pending = callback;
        return ++handle;
      },
      cancel() {
        pending = null;
      },
    },
    frame(timestamp) {
      const callback = pending;
      pending = null;
      if (callback) callback(timestamp);
    },
  };
}

test('every display frame steps the clock by the time that passed and renders once', () => {
  const { scheduler, frame } = manualScheduler();
  const clock = new LogicalClock();
  const ticks: number[] = [];
  const loop = new RenderLoop(clock, (_alpha, tick) => ticks.push(tick), scheduler);
  loop.start();
  frame(0);
  frame(TICK_MS * 1.5);
  frame(TICK_MS * 1.75); // a faster display: this frame lands inside the same tick
  frame(TICK_MS * 3.5); // a slow frame: two ticks at once
  assert.deepEqual(ticks, [0, 1, 1, 3]);
});

test('the first frame after start() is flagged as resumed, the following ones are not', () => {
  const { scheduler, frame } = manualScheduler();
  const flags: boolean[] = [];
  const loop = new RenderLoop(new LogicalClock(), (_alpha, _tick, resumed) => flags.push(resumed), scheduler);
  loop.start();
  frame(0);
  frame(16);
  frame(32);
  assert.deepEqual(flags, [true, false, false]);

  loop.stop();
  frame(48); // nothing is scheduled while stopped
  loop.start();
  frame(5000);
  frame(5016);
  assert.deepEqual(flags, [true, false, false, true, false]);
});
