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

async function materialize(source, destination) {
  try {
    await fs.link(source, destination);
  } catch (error) {
    if (error.code !== 'EEXIST') await fs.copyFile(source, destination);
  }
}

/** Recover published and checkpointed recipe outputs before compiling misses. */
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
  const journal = Object.fromEntries(await Promise.all(
    [...live].filter((key) => stored.has('recipe-' + key + '.json')).map(async (key) => [
      key, await readIndex(path.join(directory, 'recipe-' + key + '.json')),
    ]),
  ));
  const ready = new Map();
  const restore = new Set();
  for (const key of live) {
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
  await Promise.all([...restore].map((file) =>
    materialize(path.join(directory, file), path.join(atlas, file)),
  ));

  return {
    ready,
    async snapshot() {
      const entries = Object.fromEntries([...ready].sort(([a], [b]) => a.localeCompare(b)));
      const files = new Set(Object.values(entries).flatMap((value) => value ? [value.texture] : []));
      await Promise.all([...files].filter((file) => !stored.has(file)).map((file) =>
        materialize(path.join(atlas, file), path.join(directory, file)),
      ));
      const data = JSON.stringify(entries) + '\n';
      const temporary = index + '.tmp';
      await fs.writeFile(temporary, data);
      await fs.rename(temporary, index);
      const current = await fs.readdir(directory);
      await Promise.all(current.filter((file) => file !== 'index.json' && !files.has(file))
        .map((file) => fs.rm(path.join(directory, file), { force: true })));
      return data;
    },
  };
}
