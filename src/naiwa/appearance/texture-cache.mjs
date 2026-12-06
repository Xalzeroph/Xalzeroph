import fs from 'node:fs/promises';
import path from 'node:path';
import { hash, hashBytes } from '../../core/hash.ts';
import { rendererSignature } from '../../compiler/dependency-graph.ts';
import { appearanceCatalog } from '../configuration.mjs';
import { compileWardrobeTextures, wardrobeEncoder } from './wardrobe.mjs';

/** Source atlas ownership, recipe identity and batched encoding demand. */
export async function createTextureCache(root, manifest, assets) {
  const [motionHash, appearanceHash] = await Promise.all([
    assets.sourceHash('assets/naiwa/motion.json'),
    assets.sourceHash('assets/naiwa/appearance.json'),
  ]);
  // Only cache misses request encoded texture data, with shared in-flight reads.
  const atlasReads = new Map(),
    wardrobeDemand = new Map(),
    activeWardrobeDemand = new Map(),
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
        assets.write(path.join(root, 'assets', 'atelier', name), data).then(() => name),
      );
    return textureFiles.get(name);
  };
  // A texture is owned by its encoder recipe, not its destination surface.
  // Persistent metadata references the existing content-addressed rasters.
  const textureSources = [...new Set(Object.values(manifest.clips).map((c) => c.file))].sort();
  const [encoderHash, manifestHash, sourceDigests] = await Promise.all([
    rendererSignature(wardrobeEncoder),
    assets.sourceHash('assets/naiwa/manifest.json'),
    Promise.all(
      textureSources.map(async (file) => [file, await assets.sourceHash('assets/naiwa/' + file)]),
    ),
  ]);
  const sourceHashes = new Map(sourceDigests);
  const roleHashes = new Map(
    Object.entries(appearanceCatalog.roles).map(([role, spec]) => [
      role,
      hash(
        JSON.stringify([
          spec,
          [...new Set(spec.accessories.map((a) => a.material))]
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
  const textureSignature = hash(JSON.stringify([encoderHash, rigSignature]));
  const recipe = (request) =>
    hash(
      JSON.stringify([
        encoderHash,
        manifestHash,
        sourceHashes.get(manifest.clips[request.name].file),
        request.role === 'native' ? null : rigSignature,
        roleHashes.get(request.role) ?? null,
        request,
      ]),
    );
  async function materializeRequestedAtlases() {
    const cacheFile = 'data/profile/wardrobe-cache.json';
    const [previous, files] = await Promise.all([
      fs.readFile(path.join(root, cacheFile), 'utf8').then(JSON.parse, (error) => {
        if (error.code === 'ENOENT') return {};
        throw error;
      }),
      fs.readdir(path.join(root, 'assets', 'atelier')).then((v) => new Set(v)),
    ]);
    const ready = new Map(),
      pending = new Map(),
      live = new Set();
    for (const request of wardrobeDemand.values()) live.add(recipe(request));
    for (const key of live)
      if (
        Object.hasOwn(previous, key) &&
        (previous[key] === null || files.has(previous[key].texture))
      )
        ready.set(key, previous[key]);
    const active = new Map([...activeWardrobeDemand].map(([id, request]) => [id, recipe(request)]));
    for (const [id, key] of active)
      if (!ready.has(key)) pending.set(key, activeWardrobeDemand.get(id));
    if (pending.size) {
      const encoded = await compileWardrobeTextures(root, pending);
      // The encoder writes binary content-addressed textures directly;
      // its stdout contains only the compact recipe metadata.
      for (const [key, value] of Object.entries(encoded)) ready.set(key, value);
    }
    await assets.write(
      path.join(root, cacheFile),
      JSON.stringify(Object.fromEntries([...ready].sort(([a], [b]) => a.localeCompare(b)))) + '\n',
    );
    const unique = new Set(active.values()).size;
    console.log(
      JSON.stringify({
        wardrobeRequests: active.size,
        uniqueRecipes: unique,
        encoded: pending.size,
        reused: unique - pending.size,
      }),
    );
    return Object.fromEntries([...active].map(([id, key]) => [id, ready.get(key)]));
  }

  return {
    motionHash,
    appearanceHash,
    textureSignature,
    wardrobeDemand,
    activeWardrobeDemand,
    atlas,
    persistTexture,
    resolveWardrobe,
  };
}
