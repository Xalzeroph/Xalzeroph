import { hash } from '../../core/hash.ts';
import { runWardrobeModule } from './wardrobe.mjs';
import { rendererSignature } from '../../compiler/dependency-graph.ts';

const projector = new URL('../../../python/profile_atelier/wardrobe/projection.py', import.meta.url);

export const projectionSignature = () => rendererSignature(projector);

// A projection belongs to the actual frame set. For sparse playback a
// direct master-derived encoding competes with the ordinary decoded crop.
// The same source recipe is shared across all equivalent consumers.
export function collectDeliveryRequests(footage, links, physical, delivery, assets) {
  const selected = new Map();
  for (const { role, name, indices } of footage)
    for (const id of links[role][name]) {
      let used = selected.get(id);
      if (!used) selected.set(id, used = new Set());
      for (const frame of physical.get(id).indices)
        if (indices.has(frame)) used.add(frame);
    }
  const variants = new Map();
  for (const [source, used] of selected) {
    const full = physical.get(source).indices;
    const indices = full.filter(frame => used.has(frame));
    const id = indices.length === full.length ? source :
      'projection-' + hash([source, indices]).slice(0, 32);
    if (!delivery.has(id)) {
      const request = physical.get(source);
      let sparse;
      // Bound speculative encoder work by the omitted source frame count.
      // Dense pages keep their canonical encoding and cheap projection.
      if (indices.length < full.length - indices.length) {
        const exact = { role: request.role, name: request.name, indices,
          pixelNeed: request.pixelNeed, palette: request.palette };
        sparse = hash(JSON.stringify(exact)).slice(0, 24);
        if (!physical.has(sparse)) physical.set(sparse, exact);
      }
      delivery.set(id, { source, indices, sparse });
    }
    if (id !== source) assets.keepDelivery(id);
    variants.set(source, id);
  }
  return Object.fromEntries(Object.entries(links).map(([role, clips]) => [
    role, Object.fromEntries(Object.entries(clips).map(([name, ids]) => [
      name, ids.map(id => variants.get(id)).sort(),
    ])),
  ]));
}

export async function materializeProjections(root, assets, signature, physical, demand) {
  const output = {}, pending = new Map(), consumers = [];
  await Promise.all([...demand].map(async ([id, { source, indices }]) => {
    const original = physical[source];
    output[id] = original;
    if (!original || id === source) return;
    const slots = [...new Set(indices.map(index => original.index[index]))].sort((a, b) => a - b);
    if (slots.length === original.cells.length) return;
    const input = hash([signature, original.file, original.texture, slots]);
    const record = await assets.resolveDelivery(id, input);
    if (!record) {
      if (!pending.has(input)) pending.set(input, {
        texture: original.texture,
        atlasWidth: original.atlasWidth, atlasHeight: original.atlasHeight,
        cells: Object.fromEntries(slots.map(slot => [slot, original.cells[slot]])),
      });
      consumers.push({ id, input, original });
    } else {
      consumers.push({ id, input, original, record });
    }
  }));
  const results = pending.size
    ? await runWardrobeModule('projection', root, Object.fromEntries(pending))
    : {};
  let retained = 0, smaller = 0;
  for (const { id, input, original, record } of consumers) {
    const projection = record ? record.projection : results[input];
    if (projection) {
      const cells = original.cells.map((cell, slot) => {
        const offset = projection.offsets[slot];
        return offset ? [...cell.slice(0, 4), cell[4] + offset[0], cell[5] + offset[1]] : cell;
      });
      output[id] = { ...original, file: 'projected-' + input + '.webp',
        texture: projection.texture, atlasWidth: projection.width,
        atlasHeight: projection.height, cells };
      smaller++;
    }
    const file = projection?.texture ?? original.texture;
    assets.generated.add(file);
    assets.generated.add(original.texture);
    assets.recordDelivery(id, {
      input, output: file, textures: [original.texture], projection,
    });
    if (record) retained++;
  }
  console.log(JSON.stringify({
    textureProjections: { requested: consumers.length, compiled: pending.size, retained, smaller },
  }));
  return output;
}
