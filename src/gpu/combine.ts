// The Mix/Wipe combine pass (ADR-0004 combine stage): composites the A-bus and B-bus
// textures into one, as a cross-dissolve (Mix) or per-pixel brighter (NAM), by the lever
// position. Owns its output texture so it never overwrites the source textures. Records
// into the frame's command encoder.

import { WORKING_FORMAT } from '../constants.js';
import { combineWGSL } from './shaders/combine.wgsl.js';
import { combineMode } from '../core/transition.js';
import { BindGroupCache } from './bind-group-cache.js';
import type { Size } from '../core/types.js';
import type { CompositeRule } from '../core/transition.js';

export class CombinePass {
  private readonly pipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;
  private readonly uniform: GPUBuffer;
  private readonly output: GPUTexture;
  private readonly outputView: GPUTextureView;
  private readonly binds: BindGroupCache;

  constructor(
    private readonly device: GPUDevice,
    size: Size,
  ) {
    const module = device.createShaderModule({ code: combineWGSL });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: WORKING_FORMAT }] },
      primitive: { topology: 'triangle-list' },
    });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.output = device.createTexture({
      size: { width: size.width, height: size.height },
      format: WORKING_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.outputView = this.output.createView();
    const layout = this.pipeline.getBindGroupLayout(0);
    this.binds = new BindGroupCache((texA, texB) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: texA.createView() },
          { binding: 2, resource: texB!.createView() },
          { binding: 3, resource: { buffer: this.uniform } },
        ],
      }),
    );
  }

  /**
   * Composite A and B by the given rule, lever, and key controls; records into `encoder`
   * and returns the composite.
   */
  render(
    encoder: GPUCommandEncoder,
    texA: GPUTexture,
    texB: GPUTexture,
    rule: CompositeRule,
    lever: number,
    slice: number,
    hue: number,
  ): GPUTexture {
    this.device.queue.writeBuffer(this.uniform, 0, new Float32Array([combineMode(rule), lever, slice, hue]));

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: this.outputView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.binds.get(texA, texB));
    pass.draw(3);
    pass.end();

    return this.output;
  }
}
