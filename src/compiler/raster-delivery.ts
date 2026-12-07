import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { hashFile } from '../core/hash.ts';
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
  const [encoderHash, prior, hashes] = await Promise.all([
    hashFile(encoder),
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
    const { stdout } = await run('python', [fileURLToPath(encoder), directory, ...dirty]);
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
