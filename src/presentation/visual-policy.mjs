export const PROFILE_RENDER_CONTRACT = 103;
export const PROFILE_ART_DIRECTION = `kinetic-editorial-cosmos-v${PROFILE_RENDER_CONTRACT}`;

// Reading density, not a data-retention limit: long descriptions are disclosed
// in the same native entry without truncating the stored source text.
export const PROFILE_RESOURCE_DENSITY = Object.freeze({
  descriptionVisibleLines: 2,
});

// Primer-compatible inline line boxes and semantic artwork geometry.
export const PROFILE_NATIVE_LAYOUT = Object.freeze({
  iconSize: 16,
  achievementSize: 56,
  brandGlyphSize: 20,
  navigationGlyphSize: 18,
  brandRail: Object.freeze({ height: 34, padding: 9, gap: 7, fontSize: 15, radius: 7 }),
  navigationRail: Object.freeze({ height: 29, padding: 6, gap: 6, endPadding: 13, fontSize: 15 }),
  resourceTitleIconSize: 18,
  resourceTitleSize: 17.5,
  resourceTitleLead: 23,
  resourceTitleGap: 6,
  resourceTitleBadgeSize: 12,
  bodySize: 16,
  cellPadding: 13,
  quoteIndent: 20,
  pageInset: 16,
  languageDotRadius: 5.5,
  lineBox: 20,
  barWidth: 112,
  surfaceIntrinsicWidth: 1200,
  projectionPixels: Object.freeze({ desktop: 76, mobile: 70 }),
});

export const PROFILE_FRAME_STYLE = Object.freeze({
  panel: Object.freeze({
    inset: 1.5,
    innerInset: 4,
    cut: 13,
    cornerLength: 34,
    stroke: 1.25,
    edgeOpacity: 0.47,
    innerOpacity: 0.15,
    cornerOpacity: 0.74,
    cornerStroke: 2.15,
    tint: 0.045,
    quiet: 0.09,
  }),
  chapter: Object.freeze({
    inset: 1.5,
    innerInset: 4.5,
    cut: 15,
    cornerLength: 46,
    stroke: 1.5,
    edgeOpacity: 0.59,
    innerOpacity: 0.22,
    cornerOpacity: 0.86,
    cornerStroke: 2.65,
    tint: 0.095,
    quiet: 0.12,
  }),
});

// The painted outline and the supporting inner edge share one contour.
export function frameContour(w, h, role, contact = false) {
  const frame = PROFILE_FRAME_STYLE[role];
  if (!frame) return { inset: 0, cut: 0 };
  const offset = contact ? frame.stroke / 2 : 0;
  const cut = Math.min(frame.cut, h * 0.12, w * 0.045);
  return {
    inset: frame.inset + offset,
    cut: Math.max(0, cut - (2 - Math.SQRT2) * offset),
  };
}

// A normalized, surface-relative light field shared by every viewport.
export const NAIWA_LIGHTING = Object.freeze({
  spread: 0.24,
  depth: 0.14,
  dark: 0.48,
  light: 0.32,
});

export const PROFILE_TYPOGRAPHY = Object.freeze({
  policy: 'effective-readability-v1',
  renderedWidth: Object.freeze({ desktop: 900, mobile: 390 }),
  sourceFloor: Object.freeze({
    hero: Object.freeze({ desktop: 16, mobile: 20 }),
    primary: Object.freeze({ desktop: 20, mobile: 24 }),
    navigation: Object.freeze({ desktop: 18, mobile: 22 }),
    detail: Object.freeze({ desktop: 17, mobile: 19 }),
    compact: Object.freeze({ desktop: 14, mobile: 17 }),
  }),
  minimumEffectivePx: Object.freeze({
    hero: Object.freeze({ desktop: 12, mobile: 10.8 }),
    primary: Object.freeze({ desktop: 13.5, mobile: 13 }),
    navigation: Object.freeze({ desktop: 13.5, mobile: 11.9 }),
    detail: Object.freeze({ desktop: 12, mobile: 9.7 }),
    compact: Object.freeze({ desktop: 9.75, mobile: 8.7 }),
  }),
  primaryStems: Object.freeze([
    'galaxy',
    'research',
    'systems',
    'footprint',
    'activity',
    'observatory',
  ]),
  detailStems: Object.freeze([
    'archive',
    'capabilities',
    'research-mosaic',
    'topology',
    'contrib',
    'contrib3d',
    'terrain',
    'trajectory',
    'metrics',
    'stars',
    'milestones',
    'cadence',
    'console',
    'name',
    'publications',
  ]),
  compactStems: Object.freeze(['ticker', 'footer']),
});

// Native title width follows the actual catalog nesting at the reference viewport.
export function nativeReadingWidth(viewport, quoteDepth = 0) {
  const n = PROFILE_NATIVE_LAYOUT;
  return PROFILE_TYPOGRAPHY.renderedWidth[viewport] -
    2 * n.pageInset - quoteDepth * n.quoteIndent;
}
export function resourceTitleCapacity(viewport, quoteDepth) {
  return nativeReadingWidth(viewport, quoteDepth) - 2 * PROFILE_NATIVE_LAYOUT.cellPadding;
}

// Authored raster placement is independent of its physical delivery lattice.
// Reuse the same boxes for the scene and the encoder's screen-space demand.
const artworkGeometry = Object.freeze({
  'hero-art': (width, mobile) => [width * (mobile ? .94 : .75), mobile ? 248 : 242],
  composition: (width, mobile, inner) => {
    const w = Math.min(inner, width * (mobile ? .92 : .8));
    return [w, w * .68];
  },
});

export function artworkBox(kind, width, mobile, inner = width) {
  return artworkGeometry[kind](width, mobile, inner);
}

export function artworkDisplayBoxes(density) {
  return Object.fromEntries(Object.keys(artworkGeometry).map(kind => [
    kind,
    Object.fromEntries(['desktop', 'mobile'].map(viewport => {
      const mobile = viewport === 'mobile';
      const canvas = mobile ? 680 : 1200;
      const scale = nativeReadingWidth(viewport) / canvas;
      const [w, h] = artworkBox(kind, canvas, mobile);
      return [viewport, [1, density].map(dpr => [
        Math.ceil(w * scale * dpr), Math.ceil(h * scale * dpr),
      ])];
    })),
  ]));
}

export const PROFILE_AESTHETIC_CONTRACT = Object.freeze({
  policy: 'raster-verified-black-hole-v17',
  heroCore: 'shadow-flattened-lensed-disc-v17',
  visibility: 'raster-verified-v11',
  photonRing: 'integrated-near-band-photon-v17',
  lensing: 'flattened-far-arch-v17',
  hotspots: 'none-v17',
  nebula: 'clean-orbital-veil-v1',
  supportField: 'dust-lane-arcs-v1',
  galaxyField: 'deep-field-spectral-shear-v2',
  galaxyGrade: 'cold-deep-field-v2',
  linkColor: 'chromatic-obsidian-v2',
});

export const PROFILE_SEMANTIC_EMPHASIS = Object.freeze({
  policy: 'live-keyword-hierarchy-v2',
  maxPerSurface: 10,
  projectWeight: 830,
  researchWeight: 790,
  technologyWeight: 770,
  liveWeight: 900,
  minKeywordLength: 3,
});

export const PROFILE_VISUAL_POLISH = Object.freeze({
  policy: 'full-surface-raster-audit-v4',
  lightInk: 'contrast-restored-v1',
  darkInk: 'microcontrast-restored-v1',
  mobileGalaxyLabels: 'collision-free-label-rails-v1',
  desktopGalaxyLabels: 'edge-label-rails-v1',
  mobileResearchHeaders: 'angled-compact-headers-v1',
  desktopResearchHeaders: 'angled-column-headers-v1',
  contribLayout: 'telemetry-metric-grid-v4',
  openSourceTargets: 'fit-right-column-v2',
  identityFooter: 'deduplicated-corner-register-v2',
  singleSnapshotStars: 'single-snapshot-observation-v1',
  primaryStructure: 'high-legibility-data-geometry-v1',
});

export const PROFILE_MOTION_CHOREOGRAPHY = Object.freeze({
  policy: 'stable-negative-offset-v1',
  phaseMin: 0.17,
  phaseMax: 0.83,
  preserveExplicitBegin: true,
});

export const PROFILE_PERCEPTUAL_MOTION = Object.freeze({
  policy: 'visible-without-staring-v1',
  desktopTimeScale: 0.68,
  mobileTimeScale: 0.68,
  transitionTimeScale: 0.58,
  nebulaAmplitudeScale: 0.96,
  starfieldAmplitudeScale: 1.92,
  darkContrast: 1.18,
  lightContrast: 1.24,
  darkBrightness: 1.08,
  lightBrightness: 0.98,
  saturationCeiling: 0.86,
});

export const PROFILE_COSMIC_DENSITY = Object.freeze({
  policy: 'dense-deep-field-v1',
  hero: Object.freeze({
    desktopStarScale: 1.34,
    mobileStarScale: 2.15,
    desktopDeepFieldObjects: 88,
    mobileDeepFieldObjects: 80,
    desktopProminentGalaxies: 13,
    mobileProminentGalaxies: 12,
    desktopSupportNebulae: 8,
    mobileSupportNebulae: 8,
  }),
  primaryDomains: Object.freeze({
    desktopStarScale: 1.48,
    mobileStarScale: 1.82,
    desktopDeepFieldObjects: 28,
    mobileDeepFieldObjects: 26,
    desktopSupportNebulae: 6,
    mobileSupportNebulae: 6,
  }),
  galaxy: Object.freeze({
    desktopStarScale: 1.42,
    mobileStarScale: 1.72,
    desktopDeepFieldObjects: 42,
    mobileDeepFieldObjects: 38,
    desktopSupportNebulae: 8,
    mobileSupportNebulae: 8,
  }),
  warmAccentFractionCeiling: 0.08,
});

export const PROFILE_CROSS_DEVICE_PARITY = Object.freeze({
  policy: 'responsive-visual-parity-v1',
  desktopReferenceWidth: 1200,
  hero: Object.freeze({
    desktopWidth: 1200,
    desktopHeight: 500,
    mobileWidth: 720,
    mobileHeight: 680,
    densityFloor: 0.88,
    nebulaFloor: 1.0,
    contrastParity: true,
    motionParity: 'viewport-normalized',
  }),
  galaxy: Object.freeze({
    desktopWidth: 1200,
    desktopHeight: 640,
    mobileWidth: 720,
    mobileHeight: 730,
    densityFloor: 0.88,
    nebulaFloor: 1.0,
    contrastParity: true,
    motionParity: 'viewport-normalized',
  }),
  primaryDomains: Object.freeze({
    densityFloor: 0.88,
    nebulaFloor: 1.0,
    contrastParity: true,
    motionParity: 'viewport-normalized',
  }),
  fallbackPolicy: 'native-svg-first',
});

export const DOMAIN_VISUAL_MANIFEST = Object.freeze({
  hero: Object.freeze({
    owner: 'identity',
    atmosphere: 'deep-cinematic-field',
    motion: 'nebula-meteor-parallax',
    composition: 'signal-derived-layout',
    intensity: 'high',
    drifts: Object.freeze([
      [-4.0, 1.8],
      [7.0, -3.0],
      [-11.0, 4.8],
    ]),
    durations: Object.freeze([64, 42, 26]),
  }),
  galaxy: Object.freeze({
    owner: 'portfolio',
    atmosphere: 'spiral-galaxy',
    motion: 'spiral-rotation-and-pulse',
    composition: 'signal-derived-layout',
    intensity: 'medium',
    structure: 'elliptical-bulge-with-dust-lanes',
    core: 'elliptical-bulge',
    dustLanes: 4,
    armAccent: 'restrained',
    drifts: Object.freeze([
      [-3.2, 1.5],
      [5.8, -2.4],
      [-9.2, 4.0],
    ]),
    durations: Object.freeze([78, 54, 34]),
  }),
  research: Object.freeze({
    owner: 'research',
    stem: 'research',
    visual: 'nebula-relation-matrix',
    atmosphere: 'signal-nebula',
    motion: 'spectral-nebula-drift',
    atmosphereMotion: 'spectral-parallax',
    handoff: 'spectral-residue',
    accent: 4,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 30 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 24 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [-3.4, 1.6],
      [5.6, -2.4],
      [-8.8, 3.8],
    ]),
    durations: Object.freeze([66, 46, 30]),
  }),
  systems: Object.freeze({
    owner: 'portfolio',
    stem: 'systems',
    visual: 'constellation-lifecycle-map',
    atmosphere: 'constellation-dust',
    motion: 'constellation-orbit-scan',
    atmosphereMotion: 'constellation-orbit',
    handoff: 'constellation-whisper',
    accent: 2,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 44 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 34 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [2.0, -2.6],
      [-4.8, 2.0],
      [7.6, -1.8],
    ]),
    durations: Object.freeze([70, 48, 31]),
  }),
  open: Object.freeze({
    owner: 'open',
    stem: 'footprint',
    visual: 'collaboration-star-river',
    atmosphere: 'collaboration-stream',
    motion: 'alluvial-stellar-current',
    atmosphereMotion: 'current-parallax',
    handoff: 'current-thread',
    accent: 5,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 30 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 24 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [-4.8, 0.6],
      [7.2, 1.6],
      [-10.8, -2.0],
    ]),
    durations: Object.freeze([60, 40, 25]),
  }),
  observatory: Object.freeze({
    owner: 'impact',
    stem: 'observatory',
    visual: 'observatory-adoption-sky',
    atmosphere: 'stellar-observation',
    motion: 'observatory-lens-sweep',
    atmosphereMotion: 'lens-parallax',
    handoff: 'lens-echo',
    accent: 1,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 30 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 24 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [2.2, 1.5],
      [-3.8, -2.8],
      [6.2, 3.4],
    ]),
    durations: Object.freeze([74, 52, 34]),
  }),
  activity: Object.freeze({
    owner: 'activity',
    stem: 'activity',
    visual: 'meteor-chronology',
    atmosphere: 'chronology-comet',
    motion: 'meteor-tracer-current',
    atmosphereMotion: 'temporal-parallax',
    handoff: 'time-tick',
    accent: 0,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 44 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 34 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [-3.4, -1.4],
      [6.4, 2.2],
      [-9.6, 3.8],
    ]),
    durations: Object.freeze([64, 42, 27]),
  }),
  long: Object.freeze({
    owner: 'portfolio',
    stem: 'archive',
    visual: 'stellar-portfolio-timefield',
    atmosphere: 'archive-horizon',
    motion: 'redshift-horizon-flow',
    atmosphereMotion: 'redshift-parallax',
    handoff: 'redshift-trace',
    accent: 3,
    intensity: 'medium',
    stars: Object.freeze({ desktop: 62, mobile: 36 }),
    minimumStars: Object.freeze({ desktop: 46, mobile: 28 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([
      [2.6, -1.8],
      [-5.0, 1.4],
      [7.8, -2.2],
    ]),
    durations: Object.freeze([80, 56, 36]),
  }),
});

export const DETAIL_VISUAL_MANIFEST = Object.freeze({
  capabilities: Object.freeze({
    domain: 'research',
    owner: 'research',
    visual: 'dual-polar-capability',
    motion: 'polar-breathe',
    signature: 'polar-echo',
    accent: 2,
  }),
  'research-mosaic': Object.freeze({
    domain: 'research',
    owner: 'research',
    visual: 'weighted-treemap',
    motion: 'tile-reveal',
    signature: 'spectral-tiles',
    accent: 4,
  }),
  topology: Object.freeze({
    domain: 'research',
    owner: 'research',
    visual: 'bounded-relation-orbit',
    motion: 'graph-locator',
    signature: 'node-whisper',
    accent: 0,
  }),
  contrib: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'contribution-telemetry',
    motion: 'heatmap-pulse',
    signature: 'calendar-dust',
    accent: 2,
  }),
  contrib3d: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'isometric-contribution-field',
    motion: 'isometric-scan',
    signature: 'depth-ray',
    accent: 4,
  }),
  terrain: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'contribution-terrain',
    motion: 'ridge-drift',
    signature: 'contour-ridge',
    accent: 1,
  }),
  trajectory: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'comparative-trajectory',
    motion: 'phase-trace',
    signature: 'phase-arc',
    accent: 3,
  }),
  metrics: Object.freeze({
    domain: 'observatory',
    owner: 'impact',
    visual: 'repository-metrics',
    motion: 'metric-breathe',
    signature: 'scale-ticks',
    accent: 1,
  }),
  stars: Object.freeze({
    domain: 'observatory',
    owner: 'impact',
    visual: 'star-momentum',
    motion: 'stellar-history-pulse',
    signature: 'stellar-pulse',
    accent: 4,
  }),
  milestones: Object.freeze({
    domain: 'observatory',
    owner: 'impact',
    visual: 'milestone-ladder',
    motion: 'beacon-sequence',
    signature: 'event-beacons',
    accent: 0,
  }),
  cadence: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'event-raster',
    motion: 'sweep-cursor',
    signature: 'raster-ticks',
    accent: 2,
  }),
  console: Object.freeze({
    domain: 'activity',
    owner: 'activity',
    visual: 'live-console',
    motion: 'cursor-pulse',
    signature: 'cursor-thread',
    accent: 5,
  }),
  name: Object.freeze({
    domain: 'hero',
    owner: 'identity',
    visual: 'name-geometry',
    motion: 'glyph-breathe',
    signature: 'glyph-orbit',
    accent: 3,
  }),
  publications: Object.freeze({
    domain: 'research',
    owner: 'research',
    visual: 'publication-constellation',
    motion: 'citation-drift',
    signature: 'citation-orbit',
    accent: 4,
  }),
});

export const DETAIL_VISUAL_CONTRACTS = Object.freeze(
  Object.entries(DETAIL_VISUAL_MANIFEST).map(([stem, spec]) =>
    Object.freeze({
      stem,
      domain: spec.domain,
      owner: spec.owner,
      visual: spec.visual,
      motion: spec.motion,
      signature: spec.signature,
    }),
  ),
);

export const MOBILE_ANIMATION_CEILINGS = Object.freeze({
  header: 138,
  galaxy: 136,
  research: 96,
  systems: 90,
  footprint: 88,
  contrib3d: 14,
  observatory: 88,
  activity: 92,
  archive: 84,
});

export const PROFILE_TRANSITION_POLICY = Object.freeze({
  standalonePanels: 'cosmic-continuum',
  style: 'event-horizon-plus-domain-cosmic-continuum',
  heroExit: 'hero-event-horizon',
  galaxyExit: 'galaxy-event-horizon',
  domainBoundary: 'animated-cosmic-horizon',
});

export const EDITORIAL_DOMAIN_IDS = Object.freeze(
  Object.entries(DOMAIN_VISUAL_MANIFEST)
    .filter(([, spec]) => Boolean(spec?.stem))
    .map(([domain]) => domain),
);

export const DOMAIN_VISUAL_CONTRACTS = Object.freeze(
  EDITORIAL_DOMAIN_IDS.map((domain) => {
    const spec = DOMAIN_VISUAL_MANIFEST[domain];
    return Object.freeze({
      domain,
      owner: spec.owner,
      stem: spec.stem,
      visual: spec.visual,
      atmosphere: spec.atmosphere,
      motion: spec.motion,
      atmosphereMotion: spec.atmosphereMotion,
      handoff: spec.handoff,
      desktopStars: spec.minimumStars.desktop,
      mobileStars: spec.minimumStars.mobile,
    });
  }),
);
