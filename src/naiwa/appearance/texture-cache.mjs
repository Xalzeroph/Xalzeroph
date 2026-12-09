import fs from 'node:fs/promises';
import path from 'node:path';
import { hash, hashBytes } from '../../core/hash.ts';
import { mapConcurrent } from '../../core/concurrency.ts';
import { rendererSignature } from '../../compiler/dependency-graph.ts';
import { rasterDimensions } from '../../compiler/raster-delivery.ts';
import { appearanceCatalog } from '../configuration.mjs';
import { compileWardrobeTextures, wardrobeEncoder } from './wardrobe.mjs';
import { openDeliveryCache } from './delivery-cache.mjs';
import { materializeProjections, projectionSignature } from './projection.mjs';

function dominates(candidate, baseline) {
  return Number.isFinite(candidate.pixels) && Number.isFinite(baseline.pixels) &&
    candidate.bytes <= baseline.bytes && candidate.pixels <= baseline.pixels &&
    (candidate.bytes < baseline.bytes || candidate.pixels < baseline.pixels ||
      (candidate.count ?? 1) < (baseline.count ?? 1));
}

// Charge content-addressed raster bytes and decode pixels once per candidate.
function textureCost(values) {
  const unique = new Map(values.map(value => [value.file, value]));
  let bytes = 0, pixels = 0;
  for (const value of unique.values()) {
    bytes += value.bytes;
    pixels += value.pixels;
  }
  return { bytes, pixels, count: unique.size };
}

// Resolve the physical family bottom-up. A mixed cover is selected only
// when it dominates the complete atlas or flat leaf cover selected before
// subdivision. Account for shared content identities across siblings.
export function resolveTextureCover(roots, demand, measured) {
  const cost = ids => textureCost(ids.map(id => measured.get(id)));
  const memo = new Map();
  const solve = id => {
    if (memo.has(id)) return memo.get(id);
    const children = demand.get(id).alternatives ?? [];
    const whole = [id], wholeCost = cost(whole);
    if (!children.length) {
      const result = { parts: whole, leaves: whole, cost: wholeCost, leafCost: wholeCost };
      memo.set(id, result);
      return result;
    }
    const subtrees = children.map(solve);
    const leaves = subtrees.flatMap(row => row.leaves);
    const leafCost = cost(leaves);
    const merged = dominates(wholeCost, leafCost);
    const baseline = merged ? whole : leaves;
    const baselineCost = merged ? wholeCost : leafCost;
    const mixed = subtrees.flatMap(row => row.parts);
    const mixedCost = cost(mixed);
    const selectMixed = dominates(mixedCost, baselineCost);
    const result = {
      parts: selectMixed ? mixed : baseline,
      cost: selectMixed ? mixedCost : baselineCost,
      leaves,
      leafCost,
      baselineCost,
    };
    memo.set(id, result);
    return result;
  };
  return new Map(roots.map(id => [id, solve(id)]));
}

/** Source atlas ownership, recipe identity and batched encoding demand. */
export async function createTextureCache(root, manifest, assets, catalog, palettes, pixelNeeds) {
  const [motionHash, appearanceHash] = await Promise.all([
    assets.sourceHash('assets/naiwa/motion.json'),
    assets.sourceHash('assets/naiwa/appearance.json'),
  ]);
  // Only cache misses request encoded texture data, with shared in-flight reads.
  const atlasReads = new Map(),
    wardrobeDemand = new Map(),
    activeWardrobeDemand = new Map(),
    deliveryDemand = new Map(),
    activeDeliveryDemand = new Map(),
    textureFiles = new Map();
  let wardrobePromise;
  const resolveWardrobe = () => (wardrobePromise ??= materializeRequestedAtlases());
  const atlas = (file) => {
    if (!atlasReads.has(file))
      atlasReads.set(file, fs.readFile(path.join(root, 'assets/naiwa', file)));
    return atlasReads.get(file);
  };
  // Cache a compact intermediate surface and its content-addressed raster.
  // The public delivery compiler embeds the bytes once per document.
  const persistTexture = (data) => {
    const name = 'naiwa-texture-' + hashBytes(data) + '.webp';
    if (!textureFiles.has(name))
      textureFiles.set(
        name,
        assets.saveContentAddressed(name, data).then(() => name),
      );
    return textureFiles.get(name);
  };
  // A texture is owned by its encoder recipe, not its destination surface.
  // Persistent metadata references the existing content-addressed rasters.
  const textureSources = [...new Set(Object.values(manifest.clips).map((c) => c.file))].sort();
  const modules = new Map();
  const [encoderHash, nativeHash, trackingHash, frameHash, lockHash, manifestHash, sourceDigests, projectorHash] = await Promise.all([
    rendererSignature(new URL('./encoding.py', wardrobeEncoder), undefined, modules),
    rendererSignature(new URL('./native.py', wardrobeEncoder), undefined, modules),
    rendererSignature(new URL('./tracking.py', wardrobeEncoder), undefined, modules),
    rendererSignature(new URL('./frames.py', wardrobeEncoder), undefined, modules),
    assets.sourceHash('uv.lock'),
    assets.sourceHash('assets/naiwa/manifest.json'),
    mapConcurrent(textureSources, async (file) => [file, await assets.sourceHash('assets/naiwa/' + file)]),
    projectionSignature(),
  ]);
  const sourceHashes = new Map(sourceDigests);
  const roleHashes = new Map(
    Object.entries(appearanceCatalog.roles).map(([role, spec]) => [
      role,
      hash(
        JSON.stringify([
          spec,
          [...new Set(spec.accessories.flatMap((a) => [
            a.material, ...a.paths.map((p) => p.material ?? a.material),
          ]))]
            .sort()
            .map((name) => [name, appearanceCatalog.materials[name]]),
        ]),
      ),
    ]),
  );
  // A new ornament or material should invalidate only the roles that
  // actually depend on it; native frogs do not depend on the catalog.
  // Dressed frames also depend on the reference body and canonical rigs
  // from other native clips, not only the immediate source texture.
  const rigSignature = hash(JSON.stringify([
    motionHash, manifestHash, sourceDigests, appearanceCatalog.motion,
  ]));
  const textureSignature = hash(JSON.stringify([
    encoderHash, nativeHash, trackingHash, frameHash, lockHash, rigSignature, projectorHash,
  ]));
  // Canonical requests for distinct pages share the same physical frame
  // recipe. Intern at the source/appearance level, not by request object.
  const frameRecipes = new Map();
  const frameRecipe = (request) => {
    let family = frameRecipes.get(request.name);
    if (!family) {
      family = new Map();
      frameRecipes.set(request.name, family);
    }
    const appearance = JSON.stringify([request.role, request.palette]);
    if (family.has(appearance)) return family.get(appearance);
    const clip = manifest.clips[request.name];
    // Frame IDs refer to a physical atlas, not a playback alias or destination.
    const source = [clip.file, clip.x, clip.y, clip.w, clip.h, clip.columns, clip.rows, clip.rasterScale,
      sourceHashes.get(clip.file), nativeHash, lockHash];
    const digest = hash(JSON.stringify(request.role === 'native' ? source : [
      source, trackingHash, frameHash, rigSignature, roleHashes.get(request.role),
      request.role, request.palette,
    ]));
    family.set(appearance, digest);
    return digest;
  };
  const pageRecipes = new WeakMap();
  const pageRecipe = (frame, indices, pixelNeed) => {
    let family = pageRecipes.get(indices);
    if (!family) {
      family = new Map();
      pageRecipes.set(indices, family);
    }
    const key = JSON.stringify([frame, pixelNeed]);
    if (!family.has(key))
      family.set(key, hash(JSON.stringify([encoderHash, frame, indices, pixelNeed])));
    return family.get(key);
  };
  const recipes = new WeakMap();
  const recipe = (request) => {
    if (!recipes.has(request)) recipes.set(request,
      pageRecipe(frameRecipe(request), request.indices, request.pixelNeed));
    return recipes.get(request);
  };
  async function materializeRequestedAtlases() {
    const cacheFile = 'data/profile/wardrobe-cache.json';
    const live = new Set([...wardrobeDemand.values()].map(recipe));
    const valid = new Set(), groups = new Set();
    for (const { name, physicalPages } of catalog.values()) {
      for (const role of ['native', ...Object.keys(appearanceCatalog.roles)]) {
        const frame = frameRecipe({ name, role, palette: palettes[role] ?? null });
        if (role !== 'native') groups.add(frame);
        for (const pixelNeed of pixelNeeds)
          for (const page of physicalPages)
            valid.add(pageRecipe(frame, page.indices, pixelNeed));
      }
    }
    // Exact frame subsets are retained only while actually requested.
    for (const key of live) valid.add(key);
    const cache = await openDeliveryCache(root, live, valid);
    const { ready } = cache;
    const pending = new Map();
    const active = new Map([...activeWardrobeDemand].map(([id, request]) => [id, recipe(request)]));
    for (const [id, key] of active)
      if (!ready.has(key)) {
        const request = activeWardrobeDemand.get(id);
        pending.set(key, { ...request, frameRecipe: frameRecipe(request) });
      }
    if (pending.size) {
      const encoded = await compileWardrobeTextures(root, pending);
      // The encoder writes binary content-addressed textures directly;
      // its stdout contains only the compact recipe metadata.
      for (const [key, value] of Object.entries(encoded)) ready.set(key, value);
    }
    await assets.write(
      path.join(root, cacheFile),
      await cache.snapshot(),
    );
    // Retire obsolete physical families, not temporarily inactive motion.
    const directory = path.join(root, '.cache/naiwa-frames');
    await fs.mkdir(directory, { recursive: true });
    const entries = (await fs.readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory());
    const index = (await mapConcurrent(entries, async ({ name }) => {
      const location = path.join(directory, name);
      if (groups.has(name)) return [name, (await fs.readdir(location)).sort()];
      await fs.rm(location, { recursive: true, force: true });
      return null;
    })).filter(Boolean).sort(([a], [b]) => a.localeCompare(b));
    await assets.write(path.join(directory, 'index.json'), JSON.stringify(index) + '\n');
    const unique = new Set(active.values()).size;
    console.log(
      JSON.stringify({
        wardrobeRequests: active.size,
        uniqueRecipes: unique,
        encoded: pending.size,
        reused: unique - pending.size,
      }),
    );
    const physical = Object.fromEntries([...active].map(([id, key]) => [id, ready.get(key)]));
    // Compare complete alternatives in the actual encoded byte and decode
    // domains. A count reduction never pays for more transferred bytes or
    // more decoded pixels. Identical content is charged only once.
    const candidates = [...new Set([...activeDeliveryDemand.values()].map(v => v.source))]
      .filter(id => wardrobeDemand.get(id).alternatives);
    const files = new Map();
    const measureTexture = (metadata, request) => {
      const file = metadata ? 'assets/atelier/' + metadata.texture :
        'assets/naiwa/' + manifest.clips[request.name].file;
      if (!files.has(file)) files.set(file, (async () => {
        const handle = await fs.open(path.join(root, file), 'r');
        try {
          const header = Buffer.alloc(32);
          const [{ size }] = await Promise.all([handle.stat(), handle.read(header, 0, header.length, 0)]);
          const [w,h] = rasterDimensions(header, file.endsWith('.png') ? 'png' : 'webp');
          return { file, bytes: 4 * Math.ceil(size / 3), pixels: w && h ? w*h : Infinity };
        } finally {
          await handle.close();
        }
      })());
      return files.get(file);
    };
    const measure = id => measureTexture(physical[id], wardrobeDemand.get(id));
    const ids = new Set();
    const include = id => {
      if (ids.has(id)) return;
      ids.add(id);
      for (const part of wardrobeDemand.get(id).alternatives ?? []) include(part);
    };
    candidates.forEach(include);
    const measured = new Map(await mapConcurrent([...ids], async id => [id, await measure(id)]));
    const covers = resolveTextureCover(candidates, wardrobeDemand, measured);
    const selections = new Map();
    const stats = {
      candidates: candidates.length, merged: 0, hierarchical: 0,
      baselineTextures: 0, selectedTextures: 0, bytesSaved: 0, pixelsSaved: 0,
      hierarchicalBytesSaved: 0, hierarchicalPixelsSaved: 0,
    };
    for (const [id, cover] of covers) {
      const { parts, cost, leafCost, baselineCost } = cover;
      selections.set(id, parts);
      if (parts.length === 1 && parts[0] === id) stats.merged++;
      if (dominates(cost, baselineCost)) {
        stats.hierarchical++;
        stats.hierarchicalBytesSaved += baselineCost.bytes - cost.bytes;
        stats.hierarchicalPixelsSaved += baselineCost.pixels - cost.pixels;
      }
      stats.baselineTextures += leafCost.count;
      stats.selectedTextures += cost.count;
      stats.bytesSaved += leafCost.bytes - cost.bytes;
      if (Number.isFinite(leafCost.pixels) && Number.isFinite(cost.pixels))
        stats.pixelsSaved += leafCost.pixels - cost.pixels;
    }
    console.log(JSON.stringify({textureCover:stats}));
    const projected = await materializeProjections(root, assets, hash([projectorHash, lockHash]), physical, activeDeliveryDemand);
    const sparseStats = { requested: 0, selected: 0, bytesSaved: 0, pixelsSaved: 0,
      coverCandidates: 0, projectedCovers: 0, coverBytesSaved: 0, coverPixelsSaved: 0 };
    const resolved = await mapConcurrent([...activeDeliveryDemand], async ([id, { source, indices, sparse }]) => {
      const request = wardrobeDemand.get(source);
      const texture = projected[id];
      const projectedParts = [{ indices, texture }];
      let parts = projectedParts;
      let cost;
      if (selections.has(source)) {
        const used = new Set(indices);
        const cover = selections.get(source).flatMap(part => {
          const frames = wardrobeDemand.get(part).indices.filter(index => used.has(index));
          return frames.length ? [{ part, indices: frames, texture: physical[part] }] : [];
        });
        parts = cover.map(({ indices, texture }) => ({ indices, texture }));
        cost = textureCost(await Promise.all(cover.map(({ part }) => measure(part))));
        const candidate = textureCost([await measureTexture(texture, request)]);
        sparseStats.coverCandidates++;
        // Compare the actual selected frame subset, not the unprojected
        // parent atlas. Unused leaves never become delivery dependencies.
        if (dominates(candidate, cost)) {
          sparseStats.projectedCovers++;
          sparseStats.coverBytesSaved += cost.bytes - candidate.bytes;
          sparseStats.coverPixelsSaved += cost.pixels - candidate.pixels;
          parts = projectedParts;
          cost = candidate;
        }
      }
      if (sparse && physical[sparse]) {
        sparseStats.requested++;
        const baseline = cost ?? textureCost([await measureTexture(texture, request)]);
        const exact = textureCost([await measure(sparse)]);
        // Master-derived sparse encoding competes against the actual
        // selected cover, with the same perceptual and pixel constraints.
        if (dominates(exact, baseline)) {
          parts = [{ indices, texture: physical[sparse] }];
          sparseStats.selected++;
          sparseStats.bytesSaved += baseline.bytes - exact.bytes;
          sparseStats.pixelsSaved += baseline.pixels - exact.pixels;
        }
      }
      return [id, parts];
    });
    console.log(JSON.stringify({ sparseTextureDelivery: sparseStats }));
    return Object.fromEntries(resolved);
  }

  return {
    motionHash,
    appearanceHash,
    textureSignature,
    wardrobeDemand,
    activeWardrobeDemand,
    deliveryDemand,
    activeDeliveryDemand,
    atlas,
    persistTexture,
    resolveWardrobe,
  };
}
