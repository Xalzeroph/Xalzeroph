export const PROFILE_RENDER_CONTRACT = 58;
export const PROFILE_ART_DIRECTION = `kinetic-editorial-cosmos-v${PROFILE_RENDER_CONTRACT}`;

export const PROFILE_MOTION_CHOREOGRAPHY = Object.freeze({
  policy: 'stable-negative-offset-v1',
  phaseMin: 0.17,
  phaseMax: 0.83,
  preserveExplicitBegin: true
});

export const DOMAIN_VISUAL_MANIFEST = Object.freeze({
  hero: Object.freeze({
    owner: 'identity',
    atmosphere: 'deep-cinematic-field',
    motion: 'nebula-meteor-parallax',
    composition: 'signal-derived-layout',
    intensity: 'high',
    drifts: Object.freeze([[-1.8,.8],[2.6,-1.2],[-3.8,1.7]]),
    durations: Object.freeze([136,98,72])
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
    drifts: Object.freeze([[-1.2,.6],[2.1,-.8],[-2.9,1.3]]),
    durations: Object.freeze([172,128,94])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[-1.4,.6],[2.0,-.8],[-2.8,1.0]]),
    durations: Object.freeze([132,101,76])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[.7,-1.0],[-1.6,.7],[2.2,-.5]]),
    durations: Object.freeze([146,109,82])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[-2.0,0],[2.8,.4],[-3.6,-.5]]),
    durations: Object.freeze([124,92,68])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[.8,.5],[-1.2,-.9],[1.8,1.1]]),
    durations: Object.freeze([154,118,89])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[-1.2,-.4],[2.4,.7],[-3.2,1.0]]),
    durations: Object.freeze([138,97,71])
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
    stars: Object.freeze({ desktop: 40, mobile: 20 }),
    minimumStars: Object.freeze({ desktop: 30, mobile: 16 }),
    twinkleEvery: Object.freeze({ desktop: 6, mobile: 7 }),
    drifts: Object.freeze([[.9,-.6],[-1.8,.4],[2.5,-.7]]),
    durations: Object.freeze([162,121,93])
  })
});


export const DETAIL_VISUAL_MANIFEST = Object.freeze({
  capabilities: Object.freeze({ domain: 'research', owner: 'research', visual: 'dual-polar-capability', motion: 'polar-breathe', signature: 'polar-echo', accent: 2 }),
  'research-mosaic': Object.freeze({ domain: 'research', owner: 'research', visual: 'weighted-treemap', motion: 'tile-reveal', signature: 'spectral-tiles', accent: 4 }),
  topology: Object.freeze({ domain: 'research', owner: 'research', visual: 'bounded-relation-orbit', motion: 'graph-locator', signature: 'node-whisper', accent: 0 }),
  contrib: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'contribution-telemetry', motion: 'heatmap-pulse', signature: 'calendar-dust', accent: 2 }),
  contrib3d: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'isometric-contribution-field', motion: 'isometric-scan', signature: 'depth-ray', accent: 4 }),
  terrain: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'contribution-terrain', motion: 'ridge-drift', signature: 'contour-ridge', accent: 1 }),
  trajectory: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'comparative-trajectory', motion: 'phase-trace', signature: 'phase-arc', accent: 3 }),
  metrics: Object.freeze({ domain: 'observatory', owner: 'impact', visual: 'repository-metrics', motion: 'metric-breathe', signature: 'scale-ticks', accent: 1 }),
  stars: Object.freeze({ domain: 'observatory', owner: 'impact', visual: 'star-momentum', motion: 'stellar-history-pulse', signature: 'stellar-pulse', accent: 4 }),
  milestones: Object.freeze({ domain: 'observatory', owner: 'impact', visual: 'milestone-ladder', motion: 'beacon-sequence', signature: 'event-beacons', accent: 0 }),
  cadence: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'event-raster', motion: 'sweep-cursor', signature: 'raster-ticks', accent: 2 }),
  console: Object.freeze({ domain: 'activity', owner: 'activity', visual: 'live-console', motion: 'cursor-pulse', signature: 'cursor-thread', accent: 5 }),
  name: Object.freeze({ domain: 'hero', owner: 'identity', visual: 'name-geometry', motion: 'glyph-breathe', signature: 'glyph-orbit', accent: 3 }),
  publications: Object.freeze({ domain: 'research', owner: 'research', visual: 'publication-constellation', motion: 'citation-drift', signature: 'citation-orbit', accent: 4 })
});

export const DETAIL_VISUAL_CONTRACTS = Object.freeze(
  Object.entries(DETAIL_VISUAL_MANIFEST).map(([stem, spec]) => Object.freeze({
    stem,
    domain: spec.domain,
    owner: spec.owner,
    visual: spec.visual,
    motion: spec.motion,
    signature: spec.signature
  }))
);

export const MOBILE_ANIMATION_CEILINGS = Object.freeze({
  header: 81,
  galaxy: 80,
  research: 52,
  systems: 44,
  footprint: 40,
  contrib3d: 14,
  observatory: 40,
  activity: 45,
  archive: 38
});

export const PROFILE_TRANSITION_POLICY = Object.freeze({
  standalonePanels: 'cosmic-continuum',
  style: 'event-horizon-plus-domain-cosmic-continuum',
  heroExit: 'hero-event-horizon',
  galaxyExit: 'galaxy-event-horizon',
  domainBoundary: 'animated-cosmic-horizon'
});

export const EDITORIAL_DOMAIN_IDS = Object.freeze(
  Object.entries(DOMAIN_VISUAL_MANIFEST)
    .filter(([, spec]) => Boolean(spec?.stem))
    .map(([domain]) => domain)
);

export const DOMAIN_VISUAL_CONTRACTS = Object.freeze(
  EDITORIAL_DOMAIN_IDS.map(domain => {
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
      mobileStars: spec.minimumStars.mobile
    });
  })
);
