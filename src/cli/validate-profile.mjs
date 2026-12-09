import { msg } from '../presentation/typography/messages.ts';
import fs from 'node:fs';
import { PROFILE_PAGES } from '../presentation/layout/variants.mjs';
import { PROFILE_SECTIONS } from '../domain/profile/sections.ts';
import { profileAssetReferences } from '../compiler/svg-delivery.mjs';
const root = new URL('../../', import.meta.url);
const data = JSON.parse(fs.readFileSync(new URL('profile-data.json', root), 'utf8'));
const checkedAssets = new Set();
for (const { file, locale: lang } of PROFILE_PAGES) {
  const names = PROFILE_SECTIONS.map((s) => msg(lang, s.message));
  const s = fs.readFileSync(new URL(file, root), 'utf8');
  const actual = [
    ...s.matchAll(
      /^<h2\b[^>]*\balign="center"[^>]*><picture>.*?<img[^>]+alt="\d{2} · ([^"]+)"[^>]*><\/picture><\/h2>$/gm,
    ),
  ].map((m) => m[1]);
  if (JSON.stringify(actual) !== JSON.stringify(names))
    throw Error(file + ': incorrect section ownership');
  for (const { file: asset } of profileAssetReferences(s)) {
    if (checkedAssets.has(asset)) continue;
    if (!fs.existsSync(new URL(asset, root))) throw Error(file + ': missing ' + asset);
    checkedAssets.add(asset);
  }
  for (const r of data.repositories.source)
    if (!s.includes(r.url)) throw Error(file + ': missing repository ' + r.name);
  for (const social of data.identity.social || [])
    if (!s.includes(social.url)) throw Error(file + ': missing identity link ' + social.label);
}
if (process.env.PROFILE_PREVIEW === 'true' && process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `previewPaths<<PROFILE_ASSETS\n${[...PROFILE_PAGES.map(page => page.file), ...[...checkedAssets].sort()].join('\n')}\nPROFILE_ASSETS\n`);
}
console.log(
  JSON.stringify({
    ok: true,
    chapters: PROFILE_SECTIONS.length,
    locales: PROFILE_PAGES.length,
    sourceHash: data.snapshotHash,
  }),
);
