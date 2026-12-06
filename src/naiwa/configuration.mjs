import { readFileSync } from 'node:fs';
import { PROFILE_TYPOGRAPHY } from '../presentation/visual-policy.mjs';

// A compile-time world for GitHub's independent, sandboxed SVG image documents.
// Shared nominal time, not a claim that separately loaded images share a clock.
export const appearanceCatalog = JSON.parse(
  readFileSync(new URL('../../assets/naiwa/appearance.json', import.meta.url), 'utf8'),
);

export const policy = {
  playbackRate: 2,
  textureFps: 30,
  readingPixels: appearanceCatalog.raster.readingPixels,
  readingWidth: PROFILE_TYPOGRAPHY.renderedWidth,
  blendTime: 0,
};

export const precision = (x) => Number(x.toFixed(8));

export const pose = (x, y, angle, face) => ({ x, y, angle, face });

export const reversePose = (p) => ({ ...p, face: -p.face });
