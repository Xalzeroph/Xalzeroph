import fs from 'node:fs/promises';
import path from 'node:path';

async function readIndex(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

/** Recover recipe-addressed outputs without publishing an obsolete render. */
export async function openDeliveryCache(root, live) {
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
  const ready = new Map();
  for (const key of live) {
    const value = published[key];
    if (value === null || (value && existing.has(value.texture))) {
      ready.set(key, value);
      continue;
    }
    const saved = cached[key];
    if (saved === null) {
      ready.set(key, null);
    } else if (saved && stored.has(saved.texture)) {
      if (!existing.has(saved.texture)) {
        await fs.copyFile(path.join(directory, saved.texture), path.join(atlas, saved.texture));
        existing.add(saved.texture);
      }
      ready.set(key, saved);
    }
  }

  return {
    ready,
    async snapshot() {
      const entries = Object.fromEntries([...ready].sort(([a], [b]) => a.localeCompare(b)));
      const files = new Set(Object.values(entries).flatMap((value) => value ? [value.texture] : []));
      for (const file of files) {
        if (!stored.has(file)) {
          await fs.copyFile(path.join(atlas, file), path.join(directory, file));
        }
      }
      const data = JSON.stringify(entries) + '\n';
      const temporary = index + '.tmp';
      await fs.writeFile(temporary, data);
      await fs.rename(temporary, index);
      for (const file of stored) {
        if (file !== 'index.json' && !files.has(file)) await fs.rm(path.join(directory, file), { force: true });
      }
      return data;
    },
  };
}
