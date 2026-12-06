import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { prepareRasterDelivery } from './raster-delivery.mjs';
import { hash } from '../core/hash.ts';
import { availableParallelism } from 'node:os';

// Per-build asset ownership: source reads share in-flight promises.
export function createAssetStore(ROOT) {
  const A = path.join(ROOT, 'assets', 'atelier'),
    generated = new Set(),
    sourceReads = new Map();
  const source = (file) => {
    if (!sourceReads.has(file)) sourceReads.set(file, fs.readFile(file));
    return sourceReads.get(file);
  };
  // Generated SVGs can collectively be hundreds of megabytes. Read them
  // on demand; only source digests retain shared immutable inputs.
  const readText = (file) => fs.readFile(path.join(ROOT, file), 'utf8');
  const readJson = async (file) => JSON.parse(await readText(file));
  const sourceDigests = new Map();
  const sourceHash = (file) => {
    if (!sourceDigests.has(file))
      sourceDigests.set(
        file,
        source(path.join(ROOT, file)).then((data) =>
          createHash('sha256').update(data).digest('hex'),
        ),
      );
    return sourceDigests.get(file);
  };
  const write = async (file, s) => {
    const data = Buffer.from(s, 'utf8');
    const old = await fs.readFile(file).catch(() => null);
    if (!old?.equals(data)) await fs.writeFile(file, data);
  };
  const save = async (name, s) => {
    generated.add(name);
    await write(path.join(A, name), s);
  };
  const pngCache = new Map();
  const dataUri = async (file, mime) =>
    'data:' + mime + ';base64,' + (await fs.readFile(path.join(ROOT, file))).toString('base64');
  let delivery;
  const png = (key, theme) => {
    const name = key + '-' + theme + '.png';
    delivery ??= prepareRasterDelivery(ROOT, {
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
    return pngCache.get(name);
  };
  const prune = async () => {
    for (const file of await fs.readdir(A))
      if (
        (file.endsWith('.svg') || /^naiwa-texture-[a-f0-9]+\.webp$/.test(file)) &&
        !generated.has(file)
      )
        await fs.unlink(path.join(A, file));
  };
  // Reuse only an artifact whose recipe and renderer closure are unchanged.
  const cacheFile = path.join(ROOT, 'data', 'profile', 'render-cache.json');
  const prior = fs
    .readFile(cacheFile, 'utf8')
    .then(JSON.parse)
    .catch(() => ({}));
  const existingFiles = fs.readdir(A).then((files) => new Set(files));
  const jobKey = (job, signature) =>
    hash(JSON.stringify([job.signature ?? signature, job.name, job.input]));
  const resolve = async (job, signature) => {
    const [previous, existing] = await Promise.all([prior, existingFiles]);
    if (previous[job.name] === jobKey(job, signature) && existing.has(job.name))
      return fs.readFile(path.join(A, job.name), 'utf8');
    return job.render();
  };
  const execute = async (jobs, signature) => {
    const [previous, existing] = await Promise.all([prior, existingFiles]),
      next = new Map(),
      reused = new Set();
    // Plan cache misses once before any render starts. Shared producers
    // only receive demands from artifacts that will actually be regenerated.
    const pending = [];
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
    const ioParallelism = Number(process.env.UV_THREADPOOL_SIZE) || 4;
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
    png,
    dataUri,
    prune,
    resolve,
    execute,
    generated,
  };
}
