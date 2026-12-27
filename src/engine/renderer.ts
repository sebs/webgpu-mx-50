// The two-bus GPU renderer (ADR-0004 signal flow). Each frame it reads a panel snapshot
// and drives: resolve A/B sources (mixWipe context, so Matte is allowed) → per-bus
// pass-through stages (with the A/V-Synchro pulsed set, reference §8.9) → Mix/NAM/Wipe
// combine — or a Special-Mode macro picture (reference §14) — → VIDEO-element fade →
// Downstream Key → present. Program Out A/B short-circuit to the raw direct-out bus,
// bypassing every stage (reference §2).
//
// The Fade stage is observationally still last (STAGE_ORDER untouched): the VIDEO element
// fades the pre-DSK composite and the DSK element is applied inside the DSK pass as
// key-mask opacity, which commutes with keying — that is what lets a VIDEO-only fade
// leave the title on screen and a DSK-only fade remove only the title (reference §11).
//
// One frame is one command buffer: every pass records into the same encoder and the
// renderer submits it once. Sources still do their own queue work inside
// getFrameTexture (a video import, the matte repainting after a change); that lands
// ahead of the frame's submit, so the passes read the fresh pictures.
//
// The renderer also knows when a frame would be the one already on the canvas
// (needsRender, frame-gate.ts): it notes which sources each frame read and whether its
// picture follows the clock, so the present loop can skip a display frame with nothing
// new to show.
//
// It reads the store snapshot but never calls into the UI (ADR-0011/0012).

import { resolveBusSource } from '../core/resolve.js';
import { compositeRule } from '../core/transition.js';
import { directOutSource } from '../core/program.js';
import { dskKeyFeed } from '../core/dsk.js';
import { fadeVideoTarget, videoFadeAmount } from '../core/fade.js';
import { specialFrame } from '../core/special-mode-geometry.js';
import type { GrabCapture, StillPixels, StillRecord } from '../core/positioner.js';
import { BusProcessor, NO_PULSE } from '../gpu/bus-processor.js';
import { CombinePass } from '../gpu/combine.js';
import { WipePass } from '../gpu/wipe.js';
import { DskPass } from '../gpu/dsk.js';
import { FadePass } from '../gpu/fade.js';
import { PresentPass } from '../gpu/present.js';
import { SpecialFxPass } from '../gpu/special-fx.js';
import { FrameGate } from './frame-gate.js';
import type { Size } from '../core/types.js';
import type { GpuContext } from '../gpu/device.js';
import type { RegistrySlot, SourceRegistry } from '../sources/registry.js';
import type { Source } from '../sources/source.js';
import type { GeneratedSource } from '../sources/generated-source.js';
import type { MatteSource } from '../sources/matte-source.js';
import type { AvSynchroEffect, PanelState } from '../state/state.js';

export interface RendererDeps {
  gpu: GpuContext;
  registry: SourceRegistry;
  /** Generated sources whose animation phase the renderer advances each frame. */
  generated: readonly GeneratedSource[];
  /** The Matte source, fed the current MatteState each frame. */
  matte: MatteSource;
  size: Size;
}

export class Renderer {
  // The per-bus stages (Colour Correction + Digital Effect) are realised by BusProcessor.
  private readonly busProcA: BusProcessor;
  private readonly busProcB: BusProcessor;
  private readonly combine: CombinePass;
  private readonly wipe: WipePass;
  private readonly specialFx: SpecialFxPass;
  private readonly dsk: DskPass;
  private readonly fade: FadePass;
  private readonly present: PresentPass;

  private readonly gate = new FrameGate();
  /** The registry slots the last frame read, and the Source each one held then. */
  private readonly readSlots: RegistrySlot[] = [];
  private readonly readSources: Source[] = [];
  /** The External Camera as the last frame's Downstream Key found it, if it looked. */
  private camChecked = false;
  private camSeen: Source | null = null;
  private camReady = false;

  constructor(private readonly deps: RendererDeps) {
    this.busProcA = new BusProcessor(deps.gpu.device, deps.size);
    this.busProcB = new BusProcessor(deps.gpu.device, deps.size);
    this.combine = new CombinePass(deps.gpu.device, deps.size);
    this.wipe = new WipePass(deps.gpu.device, deps.size);
    this.specialFx = new SpecialFxPass(deps.gpu.device, deps.size);
    this.dsk = new DskPass(deps.gpu.device, deps.size);
    this.fade = new FadePass(deps.gpu.device, deps.size);
    this.present = new PresentPass(deps.gpu.device, deps.gpu.srgbView);
  }

  /**
   * Render one frame. `avPulsed` is the transient per-frame A/V-Synchro set (ADR-0010) —
   * never stored, never dispatched; the render loop measures it and threads it here.
   *
   * Without `encoder` the frame is submitted here. A composition root that draws several
   * renderers per display frame (the wipe wall) passes one encoder to all of them and
   * submits it itself, once. Nothing recorded has run until that submit, so until then:
   * each renderer records at most once, and whatever the renderers share — the registry's
   * sources, the matte — must show the same picture to all of them.
   */
  render(
    state: PanelState,
    tick: number,
    avPulsed: readonly AvSynchroEffect[] = NO_PULSE,
    encoder?: GPUCommandEncoder,
  ): void {
    if (encoder) {
      this.record(encoder, state, tick, avPulsed);
      return;
    }
    const device = this.deps.gpu.device;
    const own = device.createCommandEncoder();
    this.record(own, state, tick, avPulsed);
    device.queue.submit([own.finish()]);
  }

  /**
   * Whether render() with these inputs could present a different picture than the frame
   * last rendered. False means the canvas already shows it: the panel snapshot and the
   * pulse set are the same, no source that frame read has a new picture or was replaced,
   * and nothing in it follows the clock (or the tick has not moved).
   */
  needsRender(state: PanelState, tick: number, avPulsed: readonly AvSynchroEffect[] = NO_PULSE): boolean {
    return this.gate.needsFrame(state, tick, avPulsed, this.sourcesChanged());
  }

  /**
   * Make the next needsRender() answer true whatever the inputs. For whoever needs the
   * canvas presented although the picture has not changed — a MediaRecorder on the
   * canvas's captureStream gets a frame only when the canvas presents.
   */
  invalidate(): void {
    this.gate.invalidate();
  }

  private sourcesChanged(): boolean {
    const { registry } = this.deps;
    for (let i = 0; i < this.readSlots.length; i++) {
      const source = registry.get(this.readSlots[i]!);
      if (source !== this.readSources[i] || source.hasNewFrame !== false) return true;
    }
    if (this.camChecked) {
      // The camera's readiness picks the key feed, and it changes with no command.
      const cam = registry.has('ext-camera') ? registry.get('ext-camera') : null;
      if (cam !== this.camSeen || (cam !== null && cam.isReady) !== this.camReady) return true;
    }
    return false;
  }

  /** This frame's picture from a registry slot, noted for needsRender(). */
  private read(slot: RegistrySlot): GPUTexture {
    const source = this.deps.registry.get(slot);
    this.readSlots.push(slot);
    this.readSources.push(source);
    return source.getFrameTexture(this.deps.gpu.device);
  }

  private record(
    encoder: GPUCommandEncoder,
    state: PanelState,
    tick: number,
    avPulsed: readonly AvSynchroEffect[],
  ): void {
    const { gpu, registry, generated, matte } = this.deps;
    const device = gpu.device;

    this.readSlots.length = 0;
    this.readSources.length = 0;
    this.camChecked = false;

    // A generated source's picture is its phase, which is the tick.
    for (const source of generated) source.phase = tick;
    let followsClock = generated.length > 0;
    matte.setMatte(state.matte);

    // Program Out A/B: raw direct-out bus, every stage bypassed (reference §2).
    if (state.programOut === 'A' || state.programOut === 'B') {
      const tex = this.read(directOutSource(state, state.programOut));
      this.present.render(encoder, gpu.context, tex, gpu.srgbView);
      this.gate.presented(state, tick, avPulsed, followsClock);
      return;
    }

    // EFFECT: full composite through the signal graph.
    const aSrc = this.read(resolveBusSource(state.busA, 'mixWipe'));
    const bSrc = this.read(resolveBusSource(state.busB, 'mixWipe'));
    const aTex = this.busProcA.render(encoder, aSrc, state, 'A', tick, avPulsed);
    const bTex = this.busProcB.render(encoder, bSrc, state, 'B', tick, avPulsed);

    // Scene Grabber (reference §7): track the grab edge every effect frame so the capture
    // fires the instant SCENE GRABBER is pressed, whatever the current transition type.
    this.wipe.trackGrab(encoder, bTex, state);

    // Combine stage: a Special-Mode macro picture (reference §14) replaces the normal
    // Mix/NAM/Wipe composite while one drives the picture.
    const sf = specialFrame(state, tick);
    // The holds and the Trail keep time in the bus processors; a macro's orbit and shake
    // read the tick directly.
    followsClock = followsClock || this.busProcA.followsClock || this.busProcB.followsClock || sf !== null;
    const composite = sf
      ? this.specialFx.render(encoder, aTex, bTex, matte.getFrameTexture(device), sf)
      : state.transition.type === 'wipe'
        ? this.wipe.render(encoder, aTex, bTex, state)
        : this.combine.render(
            encoder,
            aTex,
            bTex,
            compositeRule(state.transition.type),
            state.transition.lever,
            state.transition.slice,
            state.transition.hue,
          );

    // Fade (reference §11), VIDEO element — realised before the key so the title can
    // survive a video-only fade. Fade-to-A/B binds the RAW (uneffected) source texture,
    // bypassing effects and Mix/Wipe.
    let base = composite;
    if (videoFadeAmount(state.fade) > 0) {
      const target = fadeVideoTarget(state);
      const targetTex =
        target.kind === 'bus'
          ? this.read(target.source)
          : matte.getFrameTexture(device); // flat-colour path ignores the texture; matte is a valid bind
      base = this.fade.render(encoder, composite, targetTex, state);
    }

    // Downstream Key (reference §10) over the (possibly faded) picture; the DSK fade
    // element dissolves the title independently inside the pass. Key source is a bus
    // texture, the live External Camera, or — while no camera is granted/delivering —
    // the UNFADED composite stand-in (so the key window stays stable during a
    // video-only fade).
    let out = base;
    if (state.dsk.on) {
      const cam = registry.has('ext-camera') ? registry.get('ext-camera') : null;
      this.camChecked = true;
      this.camSeen = cam;
      this.camReady = cam !== null && cam.isReady;
      const feed = dskKeyFeed(state.dsk.keySource, this.camReady);
      const keyTex =
        feed === 'A' ? aTex : feed === 'B' ? bTex : feed === 'camera' ? this.read('ext-camera') : composite;
      out = this.dsk.render(encoder, base, keyTex, state);
    }
    this.present.render(encoder, gpu.context, out, gpu.srgbView);
    this.gate.presented(state, tick, avPulsed, followsClock);
  }

  // --- still tier delegates (ADR-0015): the Renderer structurally implements the
  // GpuStillPort the persistence StillStore drives. ---

  readStill(): Promise<StillPixels> {
    return this.wipe.readStill();
  }

  currentGrab(): GrabCapture {
    return this.wipe.currentGrab();
  }

  injectStill(record: StillRecord): void {
    this.wipe.injectStill(record);
    this.invalidate(); // the recalled still may be on screen, and no command says so
  }
}
