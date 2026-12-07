import fs from 'node:fs/promises';
import path from 'node:path';
import { mapConcurrent } from '../../core/concurrency.ts';
import { copyAtomic, writeIfChanged } from '../../core/storage.ts';

async function readIndex(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

async function materialize(source, destination) {
  try {
    await fs.link(source, destination);
  } catch (error) {
    if (error.code !== 'EEXIST') await copyAtomic(source, destination);
  }
}

/** Recover live pages and retain the finite valid physical asset catalog. */
export async function openDeliveryCache(root, live, valid) {
  const directory = path.join(root, '.cache/naiwa-delivery');
  const atlas = path.join(root, 'assets/atelier');
  const index = path.join(directory, 'index.json');
  await fs.mkdir(directory, { recursive: true });
  const [published, cached, existing, stored] = await Promise.all([
    readIndex(path.join(root, 'data/profile/wardrobe-cache.json')),
    readIndex(index),
    fs.readdir(atlas).then((files) => new Set(files)),
    fs.readdir(directory).then((files) => new Set(files)),
  ]);
  const journal = Object.fromEntries(
    await mapConcurrent(
      [...valid.keys()].filter((key) => stored.has('recipe-' + key + '.json')),
      async (key) => [key, await readIndex(path.join(directory, 'recipe-' + key + '.json'))],
    ),
  );
  const ready = new Map();
  const restore = new Set();
  for (const key of live.keys()) {
    const value = published[key];
    if (value === null || (value && existing.has(value.texture))) {
      ready.set(key, value);
      continue;
    }
    const saved = Object.hasOwn(journal, key) ? journal[key] : cached[key];
    if (saved === null) {
      ready.set(key, null);
    } else if (saved && stored.has(saved.texture)) {
      if (!existing.has(saved.texture)) restore.add(saved.texture);
      ready.set(key, saved);
    }
  }
  await mapConcurrent([...restore], (file) =>
    materialize(path.join(directory, file), path.join(atlas, file)),
  );

  return {
    ready,
    async snapshot() {
      const entries = Object.fromEntries([...ready].sort(([a], [b]) => a.localeCompare(b)));
      const files = new Set(Object.values(entries).flatMap((value) => value ? [value.texture] : []));
      await mapConcurrent([...files].filter((file) => !stored.has(file)), (file) =>
        materialize(path.join(atlas, file), path.join(directory, file)),
      );
      const retained = { ...entries };
      let historicalCount = 0;
      for (const [key, value] of Object.entries({ ...cached, ...journal })) {
        if (ready.has(key) || !valid.has(key) ||
            (value !== null && !stored.has(value?.texture))) continue;
        retained[key] = value;
        if (value) files.add(value.texture);
        historicalCount++;
      }
      const persistIndex = (file, records) => writeIfChanged(
        file,
        JSON.stringify(Object.fromEntries(
          Object.entries(records).sort(([a], [b]) => a.localeCompare(b)),
        )) + '\n',
      );
      await persistIndex(index, retained);
      const current = await fs.readdir(directory);
      await mapConcurrent(
        current.filter((file) => file !== 'index.json' && !files.has(file)),
        (file) => fs.rm(path.join(directory, file), { force: true }),
      );
      console.log(JSON.stringify({ naiwaDeliveryHistory: historicalCount }));
      return JSON.stringify(entries) + '\n';
    },
  };
}
