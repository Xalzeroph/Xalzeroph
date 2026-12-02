// Refresh the local CC0 Simple Icons data using the locked dependency.
import * as icons from 'simple-icons';
import { readFileSync, writeFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../node_modules/simple-icons/package.json', import.meta.url), 'utf8'));
const records = Object.values(icons).filter(icon => icon?.slug && icon?.path)
  .map(({slug,title,hex,path}) => [slug,title,hex,path]).sort((a,b) => a[0].localeCompare(b[0]));
writeFileSync(new URL('./profile-brand-catalog.json', import.meta.url),
  JSON.stringify({source:'https://github.com/simple-icons/simple-icons',version:pkg.version,license:pkg.license,icons:records})+'\n');
