// The present pass: blit a texture to the canvas' current sRGB view (ADR-0005). This
// is the terminal Program-Out step of the render loop; in Phase 0 its input is the
// pass-through graph output (the single generated source). Records into the frame's
// command encoder.

import { presentWGSL } from './shaders/present.wgsl.js';
import { BindGroupCache } from './bind-group-cache.js';

export class PresentPass {
  private readonly pipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;
  private readonly binds: BindGroupCache;

  constructor(
    device: GPUDevice,
    /** Must equal the sRGB view format the canvas is configured with (ADR-0005). */
    targetFormat: GPUTextureFormat,
  ) {
    const module = device.createShaderModule({ code: presentWGSL });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: targetFormat }] },
      primitive: { topology: 'triangle-list' },
    });
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });
    const layout = this.pipeline.getBindGroupLayout(0);
    this.binds = new BindGroupCache((source) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: source.createView() },
        ],
      }),
    );
  }

  /** Blit `source` to the canvas' current texture; records into `encoder`. */
  render(encoder: GPUCommandEncoder, context: GPUCanvasContext, source: GPUTexture, srgbView: GPUTextureFormat): void {
    // The swapchain hands out a new texture every frame, so this one view cannot be kept.
    const view = context.getCurrentTexture().createView({ format: srgbView });

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.binds.get(source));
    pass.draw(3);
    pass.end();
  }
}
