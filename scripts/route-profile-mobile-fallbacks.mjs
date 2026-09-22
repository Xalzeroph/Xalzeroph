import fs from 'node:fs/promises';
import { PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';
import { PROFILE_MOBILE_GIF_FALLBACK_STEMS } from './profile-platform-contracts.mjs';
const stemPattern=PROFILE_MOBILE_GIF_FALLBACK_STEMS.join('|');
const files=[new URL('../README.md',import.meta.url),new URL('../README.zh-CN.md',import.meta.url)];
for (const file of files) {
  let source=await fs.readFile(file,'utf8');
  source=source.replace(new RegExp(`(https:\\/\\/raw\\.githubusercontent\\.com\\/[^"']+\\/assets\\/profile-(?:${stemPattern})-mobile(?:-zh)?-(?:dark|light))\\.(?:svg|gif)(?:\\?v=\\d+)?`,'g'),`$1.gif?v=${PROFILE_RENDER_CONTRACT}`);
  await fs.writeFile(file,source);
}
