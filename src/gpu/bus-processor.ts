// The per-bus processing pass (ADR-0004 per-bus stages): applies Colour Correction and
// the filter Digital Effects to one bus's frame, into an owned output texture. One
// instance per bus. Reads the panel snapshot to decide which effects apply to this bus
// (the Digital Effect block targets a single bus). Records into the frame's command
// encoder — the Renderer submits it once. A bus with nothing to do is a pass-through
// (ADR-0004): its shader pass is skipped and the source frame goes on as it is, unless
// the source is larger than the working picture and the pass is needed to scale it down.

import { WORKING_FORMAT } from '../constants.js';
import { busEffectWGSL } from './shaders/bus-effect.wgsl.js';
import { TrailPass } from './trail.js';
import { BindGroupCache } from './bind-group-cache.js';
import { ccActive, joystickActive } from '../core/colour-correct.js';
import { freezeActiveOn, intervalTicks, multiTilesPerAxis, strobeInterval, trailInterval } from '../core/digital-effect.js';
import {
  IDLE_AV_STROBE_HOLD,
  avSynchroPulsedOn,
  busShaderPassesThrough,
  effectiveFilterOn,
  effectiveStillOn,
  stepAvSynchroStrobe,
} from '../core/av-synchro.js';
import type { AvSynchroStrobeHold, AvSynchroStrobeStep } from '../core/av-synchro.js';
import type { Size } from '../core/types.js';
import type { BusId } from '../core/types.js';
import type { AvSynchroEffect, PanelState } from '../state/state.js';

/** Shared empty pulsed set — avoids a per-frame allocation when A/V Synchro is disarmed. */
export const NO_PULSE: readonly AvSynchroEffect[] = [];

export class BusProcessor {
  private readonly pipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;
  private readonly uniform: GPUBuffer;
  private readonly output: GPUTexture;
  private readonly outputView: GPUTextureView;
  /** One bind group per source texture this bus has been fed. */
  private readonly binds: BindGroupCache;
  /** Held frame for Still/Strobe (the freeze texture, ADR-0007). */
  private readonly freeze: GPUTexture;
  private captured = false;
  private lastStrobeTick = Number.NEGATIVE_INFINITY;
  private avStrobeHold: AvSynchroStrobeHold = IDLE_AV_STROBE_HOLD;
  /** The Trail frame-memory accumulator (reference §8.8, ADR-0007). */
  private readonly trail: TrailPass;
  /**
   * After render(): whether the same inputs at a later tick could give a different frame —
   * a latched Strobe waiting to re-capture, a pulsed hold running out, a Trail spawning
   * copies. Whatever reads `tick` in here must be reflected in it (engine/frame-gate.ts).
   */
  followsClock = false;
  private readonly scratch = new Float32Array(16);

  constructor(
    private readonly device: GPUDevice,
    private readonly size: Size,
  ) {
    const module = device.createShaderModule({ code: busEffectWGSL });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: WORKING_FORMAT }] },
      primitive: { topology: 'triangle-list' },
    });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.uniform = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.output = device.createTexture({
      size: { width: size.width, height: size.height },
      format: WORKING_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.freeze = device.createTexture({
      size: { width: size.width, height: size.height },
      format: WORKING_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.trail = new TrailPass(device, size);
    this.outputView = this.output.createView();
    const layout = this.pipeline.getBindGroupLayout(0);
    this.binds = new BindGroupCache((source) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: source.createView() },
          { binding: 2, resource: { buffer: this.uniform } },
        ],
      }),
    );
  }

  /**
   * Apply this bus's colour correction + active filters to `sourceTex`, hold the frame if
   * Still/Strobe is engaged or A/V Synchro is pulsing a freeze (ADR-0007, reference §8.9),
   * then accumulate the Trail (reference §8.8). The filter flags are EFFECTIVE flags —
   * latched ON or pulsed this frame (core/av-synchro.ts). Records into `encoder` and
   * returns the frame to composite — `sourceTex` itself when the bus has nothing to do.
   */
  render(
    encoder: GPUCommandEncoder,
    sourceTex: GPUTexture,
    state: PanelState,
    bus: BusId,
    tick: number,
    pulsed: readonly AvSynchroEffect[] = NO_PULSE,
  ): GPUTexture {
    const de = state.digitalEffect;

    // Freeze family: Still (latched or pulsed) holds one captured frame; latched Strobe
    // re-captures on its interval; a PULSED Strobe captures on the audio trigger edge and
    // holds for the Effect Interval Timer window (ADR-0007, reference §8.9). All sample
    // the freeze texture between captures. The bookkeeping comes first: it decides
    // whether this frame is one that gets captured.
    const stillOn = effectiveStillOn(de, bus, pulsed);
    const strobeLatched = freezeActiveOn(de, bus, 'strobe');
    const period = intervalTicks(strobeInterval(de.strobeTime));
    let step: AvSynchroStrobeStep;
    if (strobeLatched) {
      // Latched Strobe dominates; kill any residual pulsed window.
      this.avStrobeHold = IDLE_AV_STROBE_HOLD;
      step = { hold: IDLE_AV_STROBE_HOLD, capture: false, holding: false };
    } else {
      // The stepper advances EVERY frame so pulse edge detection never desyncs.
      step = stepAvSynchroStrobe(this.avStrobeHold, avSynchroPulsedOn(de, bus, 'strobe', pulsed), tick, period);
      this.avStrobeHold = step.hold;
    }

    const holding = stillOn || strobeLatched || step.holding;
    const trailOn = freezeActiveOn(de, bus, 'trail');
    this.followsClock = strobeLatched || step.holding || trailOn;
    let capture = false;
    if (!holding) {
      this.captured = false;
      this.lastStrobeTick = Number.NEGATIVE_INFINITY;
    } else if (stillOn) {
      capture = !this.captured;
    } else if (strobeLatched) {
      if (tick - this.lastStrobeTick >= period) {
        capture = true;
        this.lastStrobeTick = tick;
      }
    } else {
      capture = step.capture || !this.captured;
    }

    // The shader pass. With no colour correction, filter or Multi grid on this bus it
    // would hand the frame on unchanged, so it is skipped and the source frame is the live
    // one. Two exceptions: a captured frame, because the hold copies from `output`; and a
    // source larger than the working picture, because the pass is then what scales it
    // down once — without it every later resample (a PiP inset, a compressed wipe, a
    // trail copy) would read the big texture with no filtering in between.
    const untouched =
      busShaderPassesThrough(state, bus, pulsed) &&
      sourceTex.width <= this.size.width &&
      sourceTex.height <= this.size.height;
    let live = sourceTex;
    if (capture || !untouched) {
      live = this.shade(encoder, sourceTex, state, bus, pulsed);
    }
    if (capture) {
      this.captured = true;
      encoder.copyTextureToTexture(
        { texture: this.output },
        { texture: this.freeze },
        { width: this.size.width, height: this.size.height },
      );
    }
    const held = holding ? this.freeze : live;

    // Trail (reference §8.8, ADR-0007): trails whatever the freeze family yields — the
    // live frame, the Still-held frame (LED-blink case), or the Strobe-refreshed frame —
    // with zero special cases.
    if (!trailOn) {
      this.trail.reset();
      return held;
    }
    return this.trail.render(encoder, held, de.trailCorner, intervalTicks(trailInterval(de.trailTime)), tick);
  }

  /**
   * The shader pass: colour correction, the effective filters and the Multi grid, into
   * `output`. Whatever is uploaded here that can change the picture must also make
   * busShaderPassesThrough() (core/av-synchro.ts) false.
   */
  private shade(
    encoder: GPUCommandEncoder,
    sourceTex: GPUTexture,
    state: PanelState,
    bus: BusId,
    pulsed: readonly AvSynchroEffect[],
  ): GPUTexture {
    const cc = bus === 'A' ? state.busA.colourCorrect : state.busB.colourCorrect;
    const de = state.digitalEffect;
    const s = this.scratch;
    s[0] = this.size.width;
    s[1] = this.size.height;
    s[2] = ccActive(cc) ? 1 : 0;
    s[3] = joystickActive(cc) ? 1 : 0;
    s[4] = cc.chroma;
    s[5] = cc.joystickX;
    s[6] = cc.joystickY;
    s[7] = effectiveFilterOn(de, bus, 'nega', pulsed) ? 1 : 0;
    s[8] = effectiveFilterOn(de, bus, 'mosaic', pulsed) ? 1 : 0;
    s[9] = effectiveFilterOn(de, bus, 'mono', pulsed) ? 1 : 0;
    s[10] = effectiveFilterOn(de, bus, 'paint', pulsed) ? 1 : 0;
    s[11] = de.mosaicSize;
    s[12] = de.paintLevel;
    s[13] = de.bus === bus && de.freeze.multi > 0 ? multiTilesPerAxis(de.freeze.multi) : 1;
    this.device.queue.writeBuffer(this.uniform, 0, s);

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: this.outputView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.binds.get(sourceTex));
    pass.draw(3);
    pass.end();
    return this.output;
  }
}
