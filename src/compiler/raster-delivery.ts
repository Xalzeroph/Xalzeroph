import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { hash, hashFile } from '../core/hash.ts';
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
export type RasterBoxes = Record<string, Record<string, readonly (readonly number[])[]>>;
interface RasterOptions {
  boxes: RasterBoxes;
  sourceHash: (name: string) => Promise<string>;
}

/** Derive independent display projections from immutable PNG masters. */
export async function prepareRasterDelivery(
  root: string,
  { boxes, sourceHash }: RasterOptions,
): Promise<RasterIndex> {
  const directory = path.join(root, 'assets', 'atelier');
  const manifest = path.join(directory, 'raster-encodings.json');
  const entries = new Set(await fs.readdir(directory));
  const names = [...entries].filter((name) => name.endsWith('.png')).sort();
  const [encoderHash, prior, hashes] = await Promise.all([
    hashFile(encoder).then(digest => hash([digest, boxes])),
    fs
      .readFile(manifest, 'utf8')
      .then((text) => JSON.parse(text) as RasterManifest)
      .catch((): RasterManifest => ({})),
    mapConcurrent(names, async (name) => [name, await sourceHash(name)] as const),
  ]);
  const next: RasterIndex = {};
  const requests: Record<string, { name: string; boxes: readonly (readonly number[])[] }> = {};
  const byName = new Map(hashes);
  for (const [name, source] of hashes) {
    const kind = name.slice(0, -4).replace(/-[^-]+$/, '');
    for (const [viewport, display] of Object.entries(boxes[kind] ?? {})) {
      const key = name + '|' + viewport;
      const value = prior.files?.[key];
      if (prior.encoder === encoderHash && value?.source === source && entries.has(value.file))
        next[key] = value;
      else requests[key] = { name, boxes: display };
    }
  }
  if (Object.keys(requests).length) {
    const { stdout } = await run('python', [fileURLToPath(encoder), directory, JSON.stringify(requests)], {
      env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
    });
    const packed = JSON.parse(stdout) as Record<string, Omit<RasterEncoding, 'source'>>;
    for (const [key, request] of Object.entries(requests))
      next[key] = { source: byName.get(request.name)!, ...packed[key] };
  }
  const active = new Set(Object.values(next).map(v => v.file));
  // Products are content addressed: the two themes can share an identical
  // raster without duplicating its bytes or allocating a second encoder job.
  const obsolete = new Set(Object.values(prior.files ?? {}).map(v => v.file));
  for (const file of entries) if (file.startsWith('artwork-raster-') && file.endsWith('.webp')) obsolete.add(file);
  await mapConcurrent([...obsolete].filter(file => file.endsWith('.webp') && !active.has(file)),
    file => fs.unlink(path.join(directory, file)).catch(() => {}));
  await writeJson(manifest, {
    encoder: encoderHash,
    files: Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))),
  });
  return next;
}
