import { roundDecimal } from '../core/numeric.ts';
import { readFileSync } from 'node:fs';
import { PROFILE_TYPOGRAPHY } from '../presentation/visual-policy.mjs';

// Independent SVG image documents share a nominal period, not a runtime clock.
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

export const precision = (x) => roundDecimal(x, 8);

export const pose = (x, y, angle, face) => ({ x, y, angle, face });

export const reversePose = (p) => ({ ...p, face: -p.face });
