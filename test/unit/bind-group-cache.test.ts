import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BindGroupCache } from '../../src/gpu/bind-group-cache.js';

// Plain objects stand in for GPUTexture and GPUBindGroup: the cache only compares identity.
const texture = (): GPUTexture => ({}) as GPUTexture;

function countingCache(): { cache: BindGroupCache; builds: Array<Array<GPUTexture | undefined>> } {
  const builds: Array<Array<GPUTexture | undefined>> = [];
  const cache = new BindGroupCache((a, b, c) => {
    builds.push([a, b, c]);
    return { build: builds.length } as unknown as GPUBindGroup;
  });
  return { cache, builds };
}

test('the same textures get the same bind group, built once', () => {
  const { cache, builds } = countingCache();
  const a = texture();
  const b = texture();
  const first = cache.get(a, b);
  assert.equal(cache.get(a, b), first);
  assert.equal(cache.get(a, b), first);
  assert.equal(builds.length, 1);
  assert.deepEqual(builds[0], [a, b, undefined]);
});

test('a different texture in any position builds its own bind group', () => {
  const { cache, builds } = countingCache();
  const a = texture();
  const b = texture();
  const other = texture();
  const base = cache.get(a, b);
  assert.notEqual(cache.get(other, b), base);
  assert.notEqual(cache.get(a, other), base);
  assert.equal(builds.length, 3);
});

test('texture order is part of the key', () => {
  const { cache, builds } = countingCache();
  const a = texture();
  const b = texture();
  assert.notEqual(cache.get(a, b), cache.get(b, a));
  assert.equal(builds.length, 2);
});

test('the number of textures is part of the key', () => {
  const { cache, builds } = countingCache();
  const a = texture();
  const b = texture();
  const c = texture();
  const one = cache.get(a);
  const two = cache.get(a, b);
  const three = cache.get(a, b, c);
  assert.notEqual(one, two);
  assert.notEqual(two, three);
  assert.equal(cache.get(a), one);
  assert.equal(cache.get(a, b), two);
  assert.equal(cache.get(a, b, c), three);
  assert.equal(builds.length, 3);
});

test('alternating inputs reuse their groups (the Trail ping-pong, a Still toggling on and off)', () => {
  const { cache, builds } = countingCache();
  const ping = texture();
  const pong = texture();
  const source = texture();
  const viaPing = cache.get(ping, source);
  const viaPong = cache.get(pong, source);
  for (let i = 0; i < 10; i++) {
    assert.equal(cache.get(ping, source), viaPing);
    assert.equal(cache.get(pong, source), viaPong);
  }
  assert.equal(builds.length, 2);
});

test('a replaced texture never gets the group built for the one it replaced', () => {
  // A resized VideoSource destroys its texture and allocates a new one.
  const { cache, builds } = countingCache();
  const before = texture();
  const after = texture();
  const stale = cache.get(before);
  assert.notEqual(cache.get(after), stale);
  assert.equal(builds.length, 2);
});
