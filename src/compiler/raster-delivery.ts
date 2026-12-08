import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { hash, hashFile } from '../core/hash.ts';
import { artworkDisplayBoxes } from '../presentation/visual-policy.mjs';
import { appearanceCatalog } from '../naiwa/configuration.mjs';
import { mapConcurrent } from '../core/concurrency.ts';
import { writeJson } from '../core/storage.ts';

const encoder = new URL('../../python/profile_atelier/textures/raster.py', import.meta.url);
const run = promisify(execFile);

interface RasterEncoding {
  source: string;
  file: string;
  mime: string;
}
export type RasterIndex = Record<string, RasterEncoding>;

/** Decode dimensions directly from a small image header, not its pixels. */
export function rasterDimensions(b: Buffer, kind: string): [number, number] {
  if (kind === 'png' && b.length >= 24) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (kind !== 'webp' || b.length < 30 || b.toString('ascii',0,4) !== 'RIFF') return [0,0];
  const chunk = b.toString('ascii',12,16);
  if (chunk === 'VP8X') return [b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1];
  if (chunk === 'VP8L' && b[20] === 0x2f) {
    const bits=b.readUInt32LE(21);
    return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];
  }
  if (chunk === 'VP8 ' && b[23]===0x9d && b[24]===1 && b[25]===0x2a)
    return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  return [0,0];
}
interface RasterManifest {
  encoder?: string;
  files?: RasterIndex;
}
interface RasterOptions {
  plan?: boolean;
  sourceHash?: (name: string) => Promise<string>;
}

/** Derive delivery encodings from the canonical PNG sources. */
export function prepareRasterDelivery(
  root: string,
  options: RasterOptions & { plan: true },
): Promise<boolean>;
export function prepareRasterDelivery(
  root: string,
  options?: RasterOptions & { plan?: false },
): Promise<RasterIndex>;
export async function prepareRasterDelivery(
  root: string,
  { plan = false, sourceHash }: RasterOptions = {},
): Promise<boolean | RasterIndex> {
  const directory = path.join(root, 'assets', 'atelier');
  const manifest = path.join(directory, 'raster-encodings.json');
  const entries = new Set(await fs.readdir(directory));
  const names = [...entries].filter((name) => name.endsWith('.png')).sort();
  const readHash = sourceHash ?? ((name: string) => hashFile(path.join(directory, name)));
  const boxes = artworkDisplayBoxes(appearanceCatalog.raster.devicePixelRatio);
  const [encoderHash, prior, hashes] = await Promise.all([
    hashFile(encoder).then(digest => hash([digest, boxes])),
    fs
      .readFile(manifest, 'utf8')
      .then((text) => JSON.parse(text) as RasterManifest)
      .catch((): RasterManifest => ({})),
    mapConcurrent(names, async (name) => [name, await readHash(name)] as const),
  ]);
  const next: RasterIndex = {};
  const dirty: string[] = [];
  for (const [name, source] of hashes) {
    const value = prior.files?.[name];
    if (prior.encoder === encoderHash && value?.source === source && entries.has(value.file))
      next[name] = value;
    else dirty.push(name);
  }
  const changed = dirty.length > 0 || Object.keys(prior.files ?? {}).length !== names.length;
  if (plan) return changed;
  if (dirty.length) {
    const { stdout } = await run('python', [fileURLToPath(encoder), directory, JSON.stringify(boxes), ...dirty], {
      env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
    });
    const packed = JSON.parse(stdout) as Record<string, Omit<RasterEncoding, 'source'>>;
    const byName = new Map(hashes);
    for (const name of dirty) next[name] = { source: byName.get(name)!, ...packed[name] };
  }
  if (changed) {
    const active = new Set(names);
    for (const [name, value] of Object.entries(prior.files ?? {}))
      if (!active.has(name) && value.file !== name)
        await fs.unlink(path.join(directory, value.file)).catch(() => {});
    await writeJson(manifest, {
      encoder: encoderHash,
      files: Object.fromEntries(names.map((name) => [name, next[name]])),
    });
  }
  return next;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  console.log(
    process.argv.includes('--plan')
      ? await prepareRasterDelivery(root, { plan: true })
      : await prepareRasterDelivery(root),
  );
}
