import fs from 'node:fs';
import { PROFILE_SECTIONS } from '../domain/profile/sections.mjs';
import { profileAssetReferences } from '../compiler/svg-delivery.mjs';
const root = new URL('../../', import.meta.url);
const data = JSON.parse(fs.readFileSync(new URL('profile-data.json', root), 'utf8'));
const exists = (rel) => fs.existsSync(new URL(rel, root));
for (const [file, lang] of [
  ['README.md', 'en'],
  ['README.zh-CN.md', 'zh'],
]) {
  const names = PROFILE_SECTIONS.map((s) => s[lang]);
  const s = fs.readFileSync(new URL(file, root), 'utf8');
  const actual = [
    ...s.matchAll(
      /^<h2 align="center"><picture>.*?<img[^>]+alt="\d{2} · ([^"]+)"[^>]*><\/picture><\/h2>$/gm,
    ),
  ].map((m) => m[1]);
  if (JSON.stringify(actual) !== JSON.stringify(names))
    throw Error(file + ': incorrect section ownership');
  for (const { file: asset } of profileAssetReferences(s))
    if (!exists(asset)) throw Error(file + ': missing ' + asset);
  for (const r of data.repositories.source)
    if (!s.includes(r.url)) throw Error(file + ': missing repository ' + r.name);
  for (const social of data.identity.social || [])
    if (!s.includes(social.url)) throw Error(file + ': missing identity link ' + social.label);
}
console.log(
  JSON.stringify({
    ok: true,
    chapters: PROFILE_SECTIONS.length,
    locales: 2,
    sourceHash: data.snapshotHash,
  }),
);
