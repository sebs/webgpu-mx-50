// A Source backed by a canvas the page paints itself (ADR-0008): the procedural pattern
// feeds. The canvas is imported straight into an `rgba8unorm-srgb` texture — the
// VideoSource contract, so sampling yields linear light (ADR-0005) — with no MediaStream
// and no <video> in between. What was painted for a frame is what the mixer composites in
// that frame.
//
// The owner repaints the canvas and says so with invalidate(); the next frame that asks
// imports it once, however many renderers ask. Browser/GPU glue, typechecked but
// CI-excluded.

import type { Size } from '../core/types.js';
import type { Source } from './source.js';

export class CanvasSource implements Source {
  readonly kind = 'generated' as const;
  isReady = false;

  private texture: GPUTexture | null = null;
  /** True while the canvas holds a picture the texture does not. */
  private stale = true;

  constructor(
    private readonly device: GPUDevice,
    readonly canvas: HTMLCanvasElement,
  ) {}

  get intrinsicSize(): Size {
    return { width: this.canvas.width, height: this.canvas.height };
  }

  /** The canvas was repainted: import it on the next frame that asks for it. */
  invalidate(): void {
    this.stale = true;
  }

  get hasNewFrame(): boolean {
    return this.stale;
  }

  async acquire(): Promise<void> {
    this.ensureTexture();
    this.isReady = true;
  }

  getFrameTexture(device: GPUDevice): GPUTexture {
    const texture = this.ensureTexture();
    if (this.stale) {
      device.queue.copyExternalImageToTexture(
        { source: this.canvas },
        { texture, colorSpace: 'srgb' },
        { width: texture.width, height: texture.height },
      );
      this.stale = false;
    }
    return texture;
  }

  release(): void {
    this.texture?.destroy();
    this.texture = null;
    this.isReady = false;
  }

  /** (Re)allocate the texture when the canvas size changes; a new one needs an import. */
  private ensureTexture(): GPUTexture {
    const { width, height } = this.canvas;
    if (this.texture && this.texture.width === width && this.texture.height === height) {
      return this.texture;
    }
    this.texture?.destroy();
    this.texture = this.device.createTexture({
      size: { width, height },
      format: 'rgba8unorm-srgb',
      usage:
        GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.stale = true;
    return this.texture;
  }
}
