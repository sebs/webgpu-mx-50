// Decides whether a display frame has anything new to show (ADR-0012). The present layer
// runs once per display frame, but the picture changes only when something that feeds it
// does: the panel snapshot, the A/V-Synchro pulse set, a source's picture, or — while an
// effect follows the clock (a Trail, a Strobe, a Special-Mode macro) — the logical tick.
// When none of them moved, the frame would be the one already on the canvas, so the
// renderer is not run and the canvas keeps it. A display faster than the 60 Hz logical
// rate therefore costs nothing extra, and a still picture costs nothing at all.
//
// Pure bookkeeping, no GPU: the renderer reports each frame it presents and asks before
// the next.

import type { AvSynchroEffect, PanelState } from '../state/state.js';

export class FrameGate {
  /** The snapshot last presented; null while nothing valid is on the canvas. */
  private state: PanelState | null = null;
  private tick = 0;
  private readonly pulsed: AvSynchroEffect[] = [];
  private followsClock = false;

  /**
   * Whether presenting these inputs could differ from the frame last presented.
   * `sourcesChanged`: a source that frame read has a new picture, or was replaced.
   */
  needsFrame(
    state: PanelState,
    tick: number,
    pulsed: readonly AvSynchroEffect[],
    sourcesChanged: boolean,
  ): boolean {
    if (state !== this.state || sourcesChanged) return true;
    if (this.followsClock && tick !== this.tick) return true;
    if (pulsed.length !== this.pulsed.length) return true;
    for (let i = 0; i < pulsed.length; i++) {
      if (pulsed[i] !== this.pulsed[i]) return true;
    }
    return false;
  }

  /**
   * Record the frame just presented. `followsClock`: the same inputs at a later tick
   * could give a different picture.
   */
  presented(state: PanelState, tick: number, pulsed: readonly AvSynchroEffect[], followsClock: boolean): void {
    this.state = state;
    this.tick = tick;
    this.pulsed.length = 0;
    for (let i = 0; i < pulsed.length; i++) this.pulsed.push(pulsed[i]!);
    this.followsClock = followsClock;
  }

  /** The canvas no longer shows what was recorded: the next frame is needed. */
  invalidate(): void {
    this.state = null;
  }
}
