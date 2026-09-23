import fs from 'node:fs/promises';
import { PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';
import { PROFILE_MOBILE_GIF_FALLBACK_STEMS, PROFILE_MOBILE_NATIVE_SVG_STEMS } from './profile-platform-contracts.mjs';

const files=[new URL('../README.md',import.meta.url),new URL('../README.zh-CN.md',import.meta.url)];

const routeStem=(source,stem,extension)=>{
  const pattern=new RegExp(
    '(https:\\/\\/raw\\.githubusercontent\\.com\\/[^"\']+\\/assets\\/profile-'+stem+'-mobile(?:-zh)?-(?:dark|light))\\.(?:svg|gif)(?:\\?v=\\d+)?',
    'g'
  );
  return source.replace(pattern,'$1.'+extension+'?v='+PROFILE_RENDER_CONTRACT);
};

for (const file of files) {
  let source=await fs.readFile(file,'utf8');
  for (const stem of PROFILE_MOBILE_NATIVE_SVG_STEMS) source=routeStem(source,stem,'svg');
  for (const stem of PROFILE_MOBILE_GIF_FALLBACK_STEMS) source=routeStem(source,stem,'gif');
  await fs.writeFile(file,source);
}
