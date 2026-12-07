import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { prepareRasterDelivery } from './raster-delivery.ts';
import type { RasterIndex } from './raster-delivery.ts';
import { hash, hashFile } from '../core/hash.ts';
import { availableParallelism } from 'node:os';

/** Compare existing bytes without allocating a second complete artifact. */
async function matchesFile(file: string, bytes: Buffer): Promise<boolean> {
  try {
    if ((await fs.stat(file)).size !== bytes.length) return false;
    let offset = 0;
    for await (const chunk of createReadStream(file)) {
      if (!chunk.equals(bytes.subarray(offset, offset + chunk.length))) return false;
      offset += chunk.length;
    }
    return offset === bytes.length;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export interface ArtifactRecipe {
  readonly name: string;
  readonly input: string;
  readonly signature?: string;
  readonly prepare?: () => void;
  render: () => string | Promise<string>;
}

/** Owns materialized recipes and source fingerprints for one build. */
export function createAssetStore(root: string) {
  const directory = path.join(root, 'assets', 'atelier');
  const generated = new Set<string>();
  const sourceDigests = new Map<string, Promise<string>>();
  const readText = (file: string) => fs.readFile(path.join(root, file), 'utf8');
  const readJson = async <T = unknown>(file: string): Promise<T> =>
    JSON.parse(await readText(file)) as T;
  const sourceHash = (file: string): Promise<string> => {
    if (!sourceDigests.has(file)) sourceDigests.set(file, hashFile(path.join(root, file)));
    return sourceDigests.get(file)!;
  };
  const write = async (file: string, content: string | Uint8Array) => {
    const bytes =
      typeof content === 'string'
        ? Buffer.from(content, 'utf8')
        : Buffer.from(content.buffer, content.byteOffset, content.byteLength);
    if (!(await matchesFile(file, bytes))) await fs.writeFile(file, bytes);
  };
  const save = async (name: string, s: string) => {
    generated.add(name);
    await write(path.join(directory, name), s);
  };
  const pngCache = new Map<string, Promise<string>>();
  const dataUri = async (file: string, mime: string) =>
    'data:' + mime + ';base64,' + (await fs.readFile(path.join(root, file))).toString('base64');
  let delivery: Promise<RasterIndex> | undefined;
  const png = (key: string, theme: string) => {
    const name = key + '-' + theme + '.png';
    delivery ??= prepareRasterDelivery(root, {
      sourceHash: (name) => sourceHash('assets/atelier/' + name),
    });
    if (!pngCache.has(name))
      pngCache.set(
        name,
        delivery.then((files) => {
          const { file, mime } = files[name];
          return dataUri('assets/atelier/' + file, mime);
        }),
      );
    return pngCache.get(name)!;
  };
  const prune = async () => {
    for (const file of await fs.readdir(directory))
      if (
        (file.endsWith('.svg') || /^naiwa-texture-[a-f0-9]+\.webp$/.test(file)) &&
        !generated.has(file)
      )
        await fs.unlink(path.join(directory, file));
  };
  // Reuse only an artifact whose recipe and renderer closure are unchanged.
  const cacheFile = path.join(root, 'data', 'profile', 'render-cache.json');
  const prior = fs
    .readFile(cacheFile, 'utf8')
    .then((text) => JSON.parse(text) as Record<string, string>)
    .catch((): Record<string, string> => ({}));
  const existingFiles = fs.readdir(directory).then((files) => new Set(files));
  // Delivery filenames already contain a digest of their complete bytes.
  // Immutable products need an existence lookup, not a second full read.
  const contentWrites = new Map<string, Promise<void>>();
  const saveContentAddressed = async (name: string, content: string) => {
    generated.add(name);
    const existing = await existingFiles;
    if (existing.has(name)) return;
    let pending = contentWrites.get(name);
    if (!pending) {
      pending = fs
        .writeFile(path.join(directory, name), content)
        .then(() => {
          existing.add(name);
        })
        .finally(() => contentWrites.delete(name));
      contentWrites.set(name, pending);
    }
    await pending;
  };
  const jobKey = (job: ArtifactRecipe, signature: string) =>
    hash(JSON.stringify([job.signature ?? signature, job.name, job.input]));
  const resolve = async (job: ArtifactRecipe, signature: string) => {
    const [previous, existing] = await Promise.all([prior, existingFiles]);
    if (previous[job.name] === jobKey(job, signature) && existing.has(job.name))
      return fs.readFile(path.join(directory, job.name), 'utf8');
    return job.render();
  };
  const execute = async (jobs: readonly ArtifactRecipe[], signature: string) => {
    const [previous, existing] = await Promise.all([prior, existingFiles]),
      next = new Map<string, string>(),
      reused = new Set<string>();
    // Plan cache misses once before any render starts. Shared producers
    // only receive demands from artifacts that will actually be regenerated.
    const pending: ArtifactRecipe[] = [];
    for (const job of jobs) {
      const { name } = job,
        key = jobKey(job, signature);
      next.set(name, key);
      if (previous[name] === key && existing.has(name)) {
        generated.add(name);
        reused.add('assets/atelier/' + name);
      } else pending.push(job);
    }
    for (const job of pending) job.prepare?.();
    let cursor = 0,
      rendered = 0;
    async function worker() {
      while (cursor < pending.length) {
        const { name, render } = pending[cursor++];
        await save(name, await render());
        rendered++;
      }
    }
    const ioParallelism = Math.max(1, Math.trunc(Number(process.env.UV_THREADPOOL_SIZE) || 4));
    await Promise.all(
      Array.from(
        { length: Math.min(pending.length, availableParallelism(), ioParallelism) },
        worker,
      ),
    );
    await write(
      cacheFile,
      JSON.stringify(
        Object.fromEntries([...next].sort(([a], [b]) => a.localeCompare(b))),
        null,
        2,
      ) + '\n',
    );
    return { reused, rendered };
  };
  return {
    readText,
    readJson,
    sourceHash,
    write,
    saveContentAddressed,
    png,
    dataUri,
    prune,
    resolve,
    execute,
    generated,
  };
}
