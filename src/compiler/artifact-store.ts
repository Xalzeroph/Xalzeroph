import path from 'node:path';
import fs from 'node:fs/promises';
import { prepareRasterDelivery } from './raster-delivery.ts';
import type { RasterBoxes, RasterIndex } from './raster-delivery.ts';
import { hash, hashBytes, hashFile } from '../core/hash.ts';
import { mapConcurrent } from '../core/concurrency.ts';
import { writeAtomic, writeIfChanged } from '../core/storage.ts';
import { captureMessages, messageDependencyFingerprint } from '../presentation/typography/messages.ts';
import type { MessageRead } from '../presentation/typography/messages.ts';

interface SvgDeliveryRecord {
  readonly input: string;
  readonly output: string;
  readonly bytes: number;
  readonly independentBytes: number;
  readonly textures: readonly string[];
  readonly visual: {
    readonly width: number;
    readonly height: number;
    readonly aspect: number | null;
    readonly animationCount: number;
    readonly textCount: number;
    readonly shapeCount: number;
    readonly reducedMotion: boolean;
  };
  readonly work: {
    readonly animationNodes: number;
    readonly rasterPixels: number;
    readonly rasters: number;
    readonly unknownRasters: number;
  };
}

interface ProjectionRecord {
  readonly input: string;
  readonly output: string;
  readonly textures: readonly string[];
  readonly projection: {
    readonly texture: string;
    readonly width: number;
    readonly height: number;
    readonly offsets: Readonly<Record<string, readonly [number, number]>>;
  } | null;
}

type DeliveryRecord = SvgDeliveryRecord | ProjectionRecord;

interface LocalizationReceipt {
  readonly base: string;
  readonly dependencies: readonly MessageRead[];
}
interface RenderReceipt {
  readonly key: string;
  readonly digest: string;
  readonly localization?: LocalizationReceipt;
}
export interface ArtifactRecipe {
  readonly name: string;
  input: string;
  readonly localized?: boolean;
  readonly signature?: string;
  readonly prepare?: () => void;
  readonly dependency?: () => Promise<unknown>;
  render: () => string | Promise<string>;
}

export const sourceArtifactName = (digest: string): string => 'source-' + digest + '.svg';

/** Owns materialized recipes and source fingerprints for one build. */
export function createAssetStore(root: string, rasterBoxes: RasterBoxes) {
  const directory = path.join(root, 'assets', 'atelier');
  const generated = new Set<string>();
  const sourceDigests = new Map<string, Promise<string>>();
  const sourceProducts = new Map<string, string>();
  const outputName = (name: string): string => {
    const digest = sourceProducts.get(name);
    return digest ? sourceArtifactName(digest) : name;
  };
  const atelier = 'assets/atelier/';
  const physicalFile = (file: string) => file.startsWith(atelier)
    ? atelier + outputName(file.slice(atelier.length)) : file;
  const readText = (file: string) => fs.readFile(path.join(root, physicalFile(file)), 'utf8');
  const byteSize = async (file: string) => (await fs.stat(path.join(root, physicalFile(file)))).size;
  const readJson = async <T = unknown>(file: string): Promise<T> =>
    JSON.parse(await readText(file)) as T;
  const sourceHash = (file: string): Promise<string> => {
    const physical = physicalFile(file);
    if (!sourceDigests.has(physical))
      sourceDigests.set(physical, hashFile(path.join(root, physical)));
    return sourceDigests.get(physical)!;
  };
  const write = writeIfChanged;
  const pngCache = new Map<string, Promise<string>>();
  const dataUri = async (file: string, mime: string) =>
    'data:' + mime + ';base64,' + (await fs.readFile(path.join(root, physicalFile(file)))).toString('base64');
  let delivery: Promise<RasterIndex> | undefined;
  const png = (key: string, theme: string, viewport: string) => {
    const name = key + '-' + theme + '.png|' + viewport;
    delivery ??= prepareRasterDelivery(root, {
      boxes: rasterBoxes,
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
    const obsolete = (await fs.readdir(directory)).filter(
      (file) =>
        (file.endsWith('.svg') || /^naiwa-texture-[a-f0-9]+\.webp$/.test(file)) &&
        !generated.has(file),
    );
    await mapConcurrent(obsolete, (file) => fs.unlink(path.join(directory, file)));
  };
  // Reuse only an artifact whose recipe and renderer closure are unchanged.
  const cacheFile = path.join(root, 'data', 'profile', 'render-cache.json');
  const prior = fs
    .readFile(cacheFile, 'utf8')
    .then((text) => JSON.parse(text) as Record<string, RenderReceipt>)
    .catch((): Record<string, RenderReceipt> => ({}));
  const existingFiles = fs.readdir(directory).then((files) => new Set(files));
  // Delivery filenames already contain a digest of their complete bytes.
  // Immutable products need an existence lookup, not a second full read.
  const contentWrites = new Map<string, Promise<void>>();
  const retainContentAddressed = async (name: string): Promise<boolean> => {
    if (!(await existingFiles).has(name)) return false;
    generated.add(name);
    return true;
  };
  const saveContentAddressed = async (name: string, content: string | Uint8Array) => {
    if (await retainContentAddressed(name)) return;
    const existing = await existingFiles;
    let pending = contentWrites.get(name);
    if (!pending) {
      pending = writeAtomic(path.join(directory, name), content)
        .then(() => {
          existing.add(name);
        })
        .finally(() => contentWrites.delete(name));
      contentWrites.set(name, pending);
    }
    await pending;
    generated.add(name);
  };
  const saveSource = async (content: string) => {
    const bytes = Buffer.from(content, 'utf8');
    const digest = hashBytes(bytes), output = sourceArtifactName(digest);
    await saveContentAddressed(output, bytes);
    sourceDigests.set(atelier + output, Promise.resolve(digest));
    return digest;
  };
  // A delivery product is derived from an independent SVG and immutable texture names.
  // Preserve its materialized output and measured metadata together.
  const deliveryFile = path.join(root, 'data', 'profile', 'delivery-cache.json');
  const priorDelivery = fs.readFile(deliveryFile, 'utf8')
    .then((text) => JSON.parse(text) as Record<string, DeliveryRecord>)
    .catch((): Record<string, DeliveryRecord> => ({}));
  const nextDelivery = new Map<string, DeliveryRecord>();
  const plannedDelivery = new Set<string>();
  const keepDelivery = (name: string) => { plannedDelivery.add(name); };
  const resolveDelivery = async (name: string, input: string) => {
    const [previous, existing] = await Promise.all([priorDelivery, existingFiles]);
    const record = previous[name];
    if (record?.input !== input || !existing.has(record.output) ||
        !record.textures.every((file) => existing.has(file) || generated.has(file))) return;
    nextDelivery.set(name, record);
    generated.add(record.output);
    for (const file of record.textures) generated.add(file);
    return record;
  };
  const recordDelivery = (name: string, record: DeliveryRecord) => {
    nextDelivery.set(name, record);
  };
  const saveDelivery = async () => {
    // A reused source program need not rerun its projection producer. Keep
    // its receipt and the physical parent only while the actual plan uses it.
    const [previous, existing] = await Promise.all([priorDelivery, existingFiles]);
    for (const name of plannedDelivery) {
      if (nextDelivery.has(name)) continue;
      const record = previous[name];
      if (!record || !('projection' in record) || !generated.has(record.output) ||
          !record.textures.every(file => existing.has(file) || generated.has(file))) continue;
      nextDelivery.set(name, record);
      for (const file of record.textures) generated.add(file);
    }
    return write(
      deliveryFile,
      JSON.stringify(Object.fromEntries([...nextDelivery].sort(([a], [b]) => a.localeCompare(b)))) + '\n',
    );
  };
  const jobKey = (job: ArtifactRecipe, signature: string) =>
    hash([job.signature ?? signature, job.input]);
  // Index retained products by computation identity rather than their
  // publication address. A renamed or newly added alias can use old bytes.
  const retained = Promise.all([prior, existingFiles]).then(([previous, existing]) => {
    const byKey = new Map<string, string>();
    for (const receipt of Object.values(previous))
      if (receipt.digest && existing.has(sourceArtifactName(receipt.digest)) && !byKey.has(receipt.key))
        byKey.set(receipt.key, receipt.digest);
    return byKey;
  });
  // The simulation requests its source projections in document order.
  // Retain one promise per computation through planning, not just while
  // it is pending, so subsequent language aliases reuse completed bytes.
  const resolved = new Map<string, Promise<string>>();
  const localization = new Map<string, LocalizationReceipt>();
  // Resolve the exact message dependency closure before geometry and motion
  // consume source identities. A changed recipe is rendered only once.
  const bindMessages = async (jobs: readonly ArtifactRecipe[], signature: string) => {
    const [previous, existing] = await Promise.all([prior, existingFiles]);
    let reused = 0, captured = 0;
    await mapConcurrent(jobs.filter(job => job.localized), async job => {
      const input = job.input, base = jobKey(job, signature);
      const old = previous[job.name];
      const receipt = old?.localization;
      const identify = (dependencies: readonly MessageRead[]) =>
        hash([input, messageDependencyFingerprint(dependencies)]);
      if (receipt?.base === base) {
        job.input = identify(receipt.dependencies);
        if (old.key === jobKey(job, signature) && old.digest &&
            existing.has(sourceArtifactName(old.digest))) {
          localization.set(job.name, receipt);
          reused++;
          return;
        }
      }
      const { value, dependencies } = await captureMessages(job.render);
      job.input = identify(dependencies);
      localization.set(job.name, { base, dependencies });
      resolved.set(jobKey(job, signature), Promise.resolve(value));
      captured++;
    });
    console.log(JSON.stringify({ messageProjection: { reused, captured } }));
  };
  const resolve = (job: ArtifactRecipe, signature: string): Promise<string> => {
    const key = jobKey(job, signature);
    let pending = resolved.get(key);
    if (!pending) {
      pending = retained.then(index => {
        const cached = index.get(key);
        return cached === undefined ? job.render() : readText(atelier + sourceArtifactName(cached));
      });
      resolved.set(key, pending);
    }
    return pending;
  };
  const execute = async (jobs: readonly ArtifactRecipe[], signature: string) => {
    const [previous, available] = await Promise.all([prior, retained]),
      next = new Map<string, RenderReceipt>(),
      reused = new Set<string>();
    let reusedAliases = 0, reusedPlanning = 0;
    // A logical address is a receipt, never a second copy of the bytes.
    const register = (job: ArtifactRecipe, key: string, digest: string) => {
      const messages = localization.get(job.name);
      next.set(job.name, { key, digest, ...(messages ? { localization: messages } : {}) });
      sourceProducts.set(job.name, digest);
      const output = sourceArtifactName(digest);
      sourceDigests.set(atelier + output, Promise.resolve(digest));
      generated.add(output);
    };
    const groups = new Map<string, ArtifactRecipe[]>();
    for (const job of jobs) {
      const key = jobKey(job, signature), digest = available.get(key);
      if (digest !== undefined) {
        register(job, key, digest);
        reused.add(atelier + job.name);
        if (previous[job.name]?.key !== key) reusedAliases++;
      } else {
        const group = groups.get(key);
        if (group) group.push(job);
        else groups.set(key, [job]);
      }
    }
    const pending = [...groups.values()].map(group => group[0]);
    // A planning read may already have produced this exact independent
    // artifact. Retain only work needed by a cache miss, and release it
    // immediately after the corresponding publication.
    const prepared = new Map<string, Promise<string>>();
    for (const job of pending) {
      const key = jobKey(job, signature);
      const result = resolved.get(key);
      if (result && !job.prepare && !job.dependency) prepared.set(key, result);
      else job.prepare?.();
    }
    resolved.clear();
    // Start shared producers once after all demand has been registered.
    // Independent recipes occupy the existing I/O pool while the expensive
    // native producer runs; dependent recipes wait for that same promise.
    const dependencies = new Map<() => Promise<unknown>, Promise<unknown>>();
    const independent: ArtifactRecipe[] = [], dependent: ArtifactRecipe[] = [];
    for (const job of pending) {
      if (!job.dependency) {
        independent.push(job);
        continue;
      }
      dependent.push(job);
      if (!dependencies.has(job.dependency)) {
        const promise = Promise.resolve().then(job.dependency);
        void promise.catch(() => {});
        dependencies.set(job.dependency, promise);
      }
    }
    try {
      await mapConcurrent([...independent, ...dependent], async (job) => {
        if (job.dependency) await dependencies.get(job.dependency);
        const key = jobKey(job, signature);
        const group = groups.get(key)!;
        const ready = prepared.get(key);
        const content = await (ready ?? job.render());
        if (ready) {
          prepared.delete(key);
          reusedPlanning++;
        }
        const digest = await saveSource(content);
        for (const [i, alias] of group.entries()) {
          register(alias, key, digest);
          if (i) {
            reused.add(atelier + alias.name);
            reusedAliases++;
          }
        }
      });
    } finally {
      await Promise.allSettled(dependencies.values());
    }
    await write(
      cacheFile,
      JSON.stringify(
        Object.fromEntries([...next].sort(([a], [b]) => a.localeCompare(b))),
        null,
        2,
      ) + '\n',
    );
    console.log(JSON.stringify({ artifactProjection: {
      computed: pending.length - reusedPlanning, reusedAliases, reusedPlanning,
      logicalSources: next.size, physicalSources: new Set(sourceProducts.values()).size,
    } }));
    return { reused, rendered: pending.length - reusedPlanning };
  };
  return {
    readText,
    outputName,
    byteSize,
    readJson,
    sourceHash,
    write,
    saveContentAddressed,
    bindMessages,
    resolveDelivery,
    recordDelivery,
    keepDelivery,
    saveDelivery,
    png,
    dataUri,
    prune,
    resolve,
    execute,
    generated,
  };
}
