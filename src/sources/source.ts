// The uniform Source interface (ADR-0008). The signal graph, buses, and render loop
// program against this one type and never branch on kind. Every implementation
// delivers a GPU texture for the current frame in the linear working space (ADR-0005),
// plus its intrinsic size and a readiness flag.
//
// Implemented: GeneratedSource (GPU test patterns), MatteSource, VideoSource
// (an HTMLVideoElement copied per-frame — covers files, canvas streams, and cameras),
// and CanvasSource (a canvas the page paints, imported directly — the pattern feeds).
// Still images and the zero-copy importExternalTexture path (GPUExternalTexture,
// which needs texture_external WGSL bindings) remain deferred.

import type { Size } from '../core/types.js';

export type SourceKind = 'camera' | 'video' | 'image' | 'generated';

export interface Source {
  readonly kind: SourceKind;

  /** False until async setup completes (permission, metadata load, GPU alloc). */
  readonly isReady: boolean;

  /** Native size of the source content. */
  readonly intrinsicSize: Size;

  /** Perform async setup (permission prompt, decode, GPU resource allocation). */
  acquire(): Promise<void>;

  /** A GPU texture for the current frame in the linear working space (ADR-0005). */
  getFrameTexture(device: GPUDevice): GPUTexture;

  /**
   * Whether the next getFrameTexture() would deliver a different picture than the last
   * one did (a new video frame, a repainted canvas). The renderer uses it to tell a
   * display frame with nothing new to show (engine/frame-gate.ts). A source that leaves
   * it out is taken to change every frame; a source whose picture can change must not
   * report false while it has.
   */
  readonly hasNewFrame?: boolean;

  /** Release GPU/media resources. */
  release(): void;
}
