// Bind groups memoised by the textures they bind. A pass's sampler and uniform buffer
// never change, so its input textures ARE the key: the pass asks for the group of this
// frame's inputs instead of building a new one (and new texture views) every frame.
// Inputs do change — a bus source is reassigned, a held frame replaces the live one, the
// Trail accumulators swap — so every combination seen keeps its group. WeakMaps hold
// them, so a group goes when any texture it binds does (a resized VideoSource, a
// replaced still). Pure identity bookkeeping: no GPU calls, node-testable.

/** Builds the bind group for one combination of input textures, in binding order. */
export type BindGroupBuilder = (a: GPUTexture, b?: GPUTexture, c?: GPUTexture) => GPUBindGroup;

interface Node {
  group: GPUBindGroup | null;
  next: WeakMap<GPUTexture, Node> | null;
}

function child(map: WeakMap<GPUTexture, Node>, key: GPUTexture): Node {
  let node = map.get(key);
  if (!node) {
    node = { group: null, next: null };
    map.set(key, node);
  }
  return node;
}

export class BindGroupCache {
  private readonly root = new WeakMap<GPUTexture, Node>();

  constructor(private readonly build: BindGroupBuilder) {}

  /** The bind group for these textures (in binding order), built on first request. */
  get(a: GPUTexture, b?: GPUTexture, c?: GPUTexture): GPUBindGroup {
    let node = child(this.root, a);
    if (b) {
      node = child(node.next ?? (node.next = new WeakMap()), b);
      if (c) node = child(node.next ?? (node.next = new WeakMap()), c);
    }
    return node.group ?? (node.group = this.build(a, b, c));
  }
}
