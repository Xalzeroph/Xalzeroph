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

/** Recover live recipes and retain a bounded working set of valid history. */
export async function openDeliveryCache(root, live, families) {
  const directory = path.join(root, '.cache/naiwa-delivery');
  const atlas = path.join(root, 'assets/atelier');
  const index = path.join(directory, 'index.json');
  const historyIndex = path.join(directory, 'history.json');
  await fs.mkdir(directory, { recursive: true });
  const [published, cached, historyIndexData, existing, stored] = await Promise.all([
    readIndex(path.join(root, 'data/profile/wardrobe-cache.json')),
    readIndex(index),
    readIndex(historyIndex),
    fs.readdir(atlas).then((files) => new Set(files)),
    fs.readdir(directory).then((files) => new Set(files)),
  ]);
  const journal = Object.fromEntries(await Promise.all(
    [...live.keys()].filter((key) => stored.has('recipe-' + key + '.json')).map(async (key) => [
      key, await readIndex(path.join(directory, 'recipe-' + key + '.json')),
    ]),
  ));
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
      const latest = Object.values(historyIndexData).reduce((generation, entry) =>
        Math.max(generation, entry.generation), 0);
      const lastActive = Object.keys(historyIndexData).filter((key) => historyIndexData[key].generation === latest);
      const generation = lastActive.length === ready.size && lastActive.every((key) => ready.has(key))
        ? latest : latest + 1;
      const retained = { ...entries };
      const history = Object.fromEntries([...ready].map(([key]) => [
        key, { family: live.get(key), generation },
      ]));
      const candidates = Object.entries(cached).filter(([key, value]) =>
        !live.has(key) && families.has(historyIndexData[key]?.family) &&
        (value === null || stored.has(value?.texture)),
      ).sort(([a], [b]) => historyIndexData[b].generation - historyIndexData[a].generation || a.localeCompare(b));
      // Allocate one measured active working set to historical variants,
      // including index metadata. Count each raster only once.
      const sizes = new Map(await Promise.all([...new Set([
        ...files, ...candidates.flatMap(([, value]) => value ? [value.texture] : []),
      ])].map(async (file) => [file, (await fs.stat(path.join(directory, file))).size])));
      const bytes = (key, value, record) => Buffer.byteLength(JSON.stringify([key, value, record]));
      let allowance = [...files].reduce((total, file) => total + sizes.get(file), 0) +
        Object.entries(retained).reduce((total, [key, value]) => total + bytes(key, value, history[key]), 0);
      let historicalCount = 0;
      for (const [key, value] of candidates) {
        const texture = value?.texture;
        const record = historyIndexData[key];
        const cost = bytes(key, value, record) + (texture && !files.has(texture) ? sizes.get(texture) : 0);
        if (cost > allowance) continue;
        allowance -= cost;
        retained[key] = value;
        history[key] = record;
        if (texture) files.add(texture);
        historicalCount++;
      }
      const persistIndex = async (file, records, previous) => {
        const data = JSON.stringify(Object.fromEntries(
          Object.entries(records).sort(([a], [b]) => a.localeCompare(b)),
        ));
        if (stored.has(path.basename(file)) && data === JSON.stringify(previous)) return;
        const temporary = file + '.tmp';
        await fs.writeFile(temporary, data + '\n');
        await fs.rename(temporary, file);
      };
      await Promise.all([
        persistIndex(index, retained, cached),
        persistIndex(historyIndex, history, historyIndexData),
      ]);
      const current = await fs.readdir(directory);
      await Promise.all(current.filter((file) => file !== 'index.json' && file !== 'history.json' && !files.has(file))
        .map((file) => fs.rm(path.join(directory, file), { force: true })));
      console.log(JSON.stringify({ naiwaDeliveryHistory: historicalCount }));
      return JSON.stringify(entries) + '\n';
    },
  };
}
