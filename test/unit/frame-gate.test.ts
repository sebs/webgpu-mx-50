import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameGate } from '../../src/engine/frame-gate.js';
import { reduce } from '../../src/state/reducer.js';
import { FACTORY_PRESET } from '../../src/state/state.js';
import type { AvSynchroEffect } from '../../src/state/state.js';

const fresh = () => structuredClone(FACTORY_PRESET);
const NONE: readonly AvSynchroEffect[] = [];

test('the first frame is always needed', () => {
  const gate = new FrameGate();
  assert.equal(gate.needsFrame(fresh(), 0, NONE, false), true);
});

test('a frame whose inputs match the one presented is not needed', () => {
  const gate = new FrameGate();
  const s = fresh();
  gate.presented(s, 10, NONE, false);
  assert.equal(gate.needsFrame(s, 10, NONE, false), false);
  assert.equal(gate.needsFrame(s, 10, [], false), false); // another empty array is the same pulse set
});

test('a new snapshot needs a frame; a command that changes nothing does not', () => {
  const gate = new FrameGate();
  const s = fresh();
  gate.presented(s, 10, NONE, false);
  // The idle runners hand the same snapshot back (the every-frame case in the loop).
  const idle = reduce(s, { type: 'ADVANCE_TIMELINE', tick: 11 });
  assert.equal(idle, s);
  assert.equal(gate.needsFrame(idle, 10, NONE, false), false);
  const moved = reduce(s, { type: 'SET_LEVER', position: 0.5 });
  assert.equal(gate.needsFrame(moved, 10, NONE, false), true);
});

test('a source with a new picture needs a frame', () => {
  const gate = new FrameGate();
  const s = fresh();
  gate.presented(s, 10, NONE, false);
  assert.equal(gate.needsFrame(s, 10, NONE, true), true);
});

test('the clock alone needs a frame only while the picture follows it', () => {
  const s = fresh();
  const still = new FrameGate();
  still.presented(s, 10, NONE, false);
  assert.equal(still.needsFrame(s, 11, NONE, false), false);
  assert.equal(still.needsFrame(s, 500, NONE, false), false);

  const moving = new FrameGate(); // a Trail, a Strobe, a Special-Mode macro
  moving.presented(s, 10, NONE, true);
  assert.equal(moving.needsFrame(s, 10, NONE, false), false); // the same tick shown again
  assert.equal(moving.needsFrame(s, 11, NONE, false), true);
});

test('a change in the A/V Synchro pulse set needs a frame', () => {
  const gate = new FrameGate();
  const s = fresh();
  gate.presented(s, 10, ['nega'], false);
  assert.equal(gate.needsFrame(s, 10, ['nega'], false), false);
  assert.equal(gate.needsFrame(s, 10, NONE, false), true);
  assert.equal(gate.needsFrame(s, 10, ['mono'], false), true);
  assert.equal(gate.needsFrame(s, 10, ['nega', 'strobe'], false), true);
});

test('the gate keeps its own copy of the pulse set', () => {
  const gate = new FrameGate();
  const s = fresh();
  const pulsed: AvSynchroEffect[] = ['nega'];
  gate.presented(s, 10, pulsed, false);
  pulsed.push('mono'); // a caller reusing its array
  assert.equal(gate.needsFrame(s, 10, pulsed, false), true);
});

test('invalidate() makes the next frame needed, whatever its inputs', () => {
  const gate = new FrameGate();
  const s = fresh();
  gate.presented(s, 10, NONE, false);
  gate.invalidate();
  assert.equal(gate.needsFrame(s, 10, NONE, false), true);
  gate.presented(s, 10, NONE, false);
  assert.equal(gate.needsFrame(s, 10, NONE, false), false);
});
