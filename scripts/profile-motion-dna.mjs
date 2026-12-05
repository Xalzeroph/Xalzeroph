import {
  clamp,
  clamp01,
  normalizedBurstiness,
  normalizedEntropy,
  saturating,
  symmetricMomentum,
  topShare
} from './profile-scale-contracts.mjs';

export const fnv1a32 = value => {
  const bytes = new TextEncoder().encode(String(value));
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

export const stableUnit = (identity, surface, channel) =>
  fnv1a32(String(identity) + '::' + String(surface) + '::' + String(channel)) / 0xffffffff;

export const stableSigned = (identity, surface, channel, magnitude = 1) =>
  (stableUnit(identity, surface, channel) * 2 - 1) * Number(magnitude || 0);

const weeklyTotals = days => {
  const clean = (days || []).map(day => Math.max(0, Number(day?.count ?? day?.contributionCount ?? 0) || 0));
  const weeks = [];
  for (let i = 0; i < clean.length; i += 7) {
    weeks.push(clean.slice(i, i + 7).reduce((sum, value) => sum + value, 0));
  }
  return weeks;
};

export const deriveProfileSignals = ({
  languageWeights = [],
  repositories = [],
  externalContributions = [],
  contributionDays = [],
  previousContributionDays = [],
  researchSignals = [],
  starHistory = []
} = {}) => {
  const currentTotal = (contributionDays || []).reduce(
    (sum, day) => sum + Math.max(0, Number(day?.count ?? day?.contributionCount ?? 0) || 0), 0
  );
  const previousTotal = (previousContributionDays || []).reduce(
    (sum, day) => sum + Math.max(0, Number(day?.count ?? day?.contributionCount ?? 0) || 0), 0
  );
  const activeDays = (contributionDays || []).filter(
    day => Number(day?.count ?? day?.contributionCount ?? 0) > 0
  ).length;
  const repoWeights = (repositories || []).map(repo =>
    Math.max(1,
      Number(repo?.stargazers_count ?? repo?.stars ?? 0) +
      Number(repo?.forks_count ?? repo?.forks ?? 0) + 1
    )
  );
  const now = Date.now();
  const activeRepos = (repositories || []).filter(repo => {
    const pushed = Date.parse(repo?.pushed_at || repo?.pushedAt || '');
    return Number.isFinite(pushed) && now - pushed <= 30 * 24 * 60 * 60 * 1000;
  }).length;
  const collaborationTotal = (externalContributions || []).reduce(
    (sum, item) => sum + Number(item?.total ??
      (Number(item?.commits || 0) + Number(item?.pullRequests || 0) + Number(item?.reviews || 0))), 0
  );
  const cleanStars = (starHistory || []).map(item => Number(item?.total)).filter(Number.isFinite);
  const starMomentum = cleanStars.length >= 2
    ? symmetricMomentum(cleanStars.at(-1), cleanStars[0])
    : .5;

  return Object.freeze({
    languageDiversity: normalizedEntropy(languageWeights),
    repositoryConcentration: topShare(repoWeights),
    repositoryActivity: repositories.length ? clamp01(activeRepos / repositories.length) : 0,
    contributionBurstiness: normalizedBurstiness(weeklyTotals(contributionDays)),
    contributionMomentum: symmetricMomentum(currentTotal, previousTotal),
    activityIntensity: saturating(currentTotal, 1800),
    continuity: clamp01(activeDays / 365),
    collaborationBreadth: saturating(externalContributions.length, 4),
    collaborationIntensity: saturating(collaborationTotal, 16),
    researchBreadth: clamp01(researchSignals.length / 9),
    starMomentum
  });
};

const domainEnergy = (domain, s = {}) => {
  switch (domain) {
    case 'hero':
      return .28 * s.activityIntensity +
        .24 * s.researchBreadth +
        .20 * s.repositoryActivity +
        .16 * s.collaborationBreadth +
        .12 * s.languageDiversity;
    case 'galaxy':
      return .24 * s.repositoryActivity +
        .22 * s.researchBreadth +
        .20 * s.languageDiversity +
        .18 * (1 - s.repositoryConcentration) +
        .16 * s.starMomentum;
    case 'research':
      return .46 * s.researchBreadth + .34 * s.repositoryActivity + .20 * s.languageDiversity;
    case 'systems':
      return .48 * s.languageDiversity + .30 * (1 - s.repositoryConcentration) + .22 * s.repositoryActivity;
    case 'open':
      return .48 * s.collaborationBreadth + .30 * s.collaborationIntensity + .22 * s.activityIntensity;
    case 'observatory':
      return .44 * s.starMomentum + .31 * s.repositoryActivity + .25 * s.activityIntensity;
    case 'activity':
      return .42 * s.contributionBurstiness + .34 * s.contributionMomentum + .24 * s.activityIntensity;
    case 'long':
      return .44 * s.continuity + .34 * s.activityIntensity + .22 * (1 - s.contributionBurstiness);
    default:
      return .5;
  }
};

export const deriveDomainMotionDNA = ({
  identity,
  domain,
  signals,
  baseDrifts = [[-1,.5],[1.5,-.7],[-2,.9]],
  baseDurations = [150,112,86]
}) => {
  const energy = clamp01(domainEnergy(domain, signals));
  const personality = stableSigned(identity, domain, 'personality', .055);
  const amplitudeScale = clamp(.90 + energy * .26 + personality, .88, 1.22);
  const durationScale = clamp(1.10 - energy * .25 - personality * .55, .82, 1.14);
  const twinkleScale = clamp(.94 + energy * .14 + stableSigned(identity, domain, 'twinkle', .035), .90, 1.12);
  const phase = stableUnit(identity, domain, 'phase');
  const seed = fnv1a32(String(identity) + '::' + String(domain)).toString(16).padStart(8, '0');

  const composition = Object.freeze({
    centerX: Number((.5 + stableSigned(identity, domain, 'composition-x', .12) * (1 - energy * .22)).toFixed(4)),
    centerY: Number((.5 + stableSigned(identity, domain, 'composition-y', .10) * (1 - energy * .18)).toFixed(4)),
    rotationDirection: stableUnit(identity, domain, 'rotation-direction') >= .5 ? 1 : -1,
    baseRotation: Number((stableSigned(identity, domain, 'base-rotation', 22) + energy * 7).toFixed(3)),
    eccentricity: Number((.48 + energy * .20 + stableSigned(identity, domain, 'eccentricity', .08)).toFixed(4)),
    dustDensity: Number(clamp(.52 + energy * .34 + stableSigned(identity, domain, 'dust-density', .08), .42, .94).toFixed(4)),
    starDensity: Number(clamp(.58 + energy * .30 + stableSigned(identity, domain, 'star-density', .07), .48, .96).toFixed(4)),
    glow: Number(clamp(.46 + energy * .28 + stableSigned(identity, domain, 'glow', .06), .38, .82).toFixed(4)),
    armTwist: Number(clamp(.48 + energy * .18 + stableSigned(identity, domain, 'arm-twist', .06), .40, .74).toFixed(4))
  });

  return Object.freeze({
    domain, seed, energy, phase, amplitudeScale, durationScale, twinkleScale, composition,
    drifts: Object.freeze((baseDrifts || []).map((pair, index) => Object.freeze([
      Number((Number(pair?.[0] || 0) * amplitudeScale * (1 + stableSigned(identity, domain, 'drift-x-' + index, .035))).toFixed(3)),
      Number((Number(pair?.[1] || 0) * amplitudeScale * (1 + stableSigned(identity, domain, 'drift-y-' + index, .035))).toFixed(3))
    ]))),
    durations: Object.freeze((baseDurations || []).map((duration, index) =>
      Number((Number(duration || 1) * durationScale * (1 + stableSigned(identity, domain, 'duration-' + index, .025))).toFixed(3))
    ))
  });
};

const deriveMotionSet = ({ identity, signals, manifest, domains }) =>
  Object.freeze(Object.fromEntries(
    domains.map(domain => {
      const spec = manifest?.[domain] || {};
      return [domain, deriveDomainMotionDNA({
        identity,
        domain,
        signals,
        baseDrifts: spec.drifts,
        baseDurations: spec.durations
      })];
    })
  ));

export const deriveProfileMotionDNA = ({ identity, signals, manifest }) =>
  deriveMotionSet({
    identity,
    signals,
    manifest,
    domains: Object.entries(manifest || {})
      .filter(([, spec]) => Boolean(spec?.motion))
      .map(([domain]) => domain)
  });

export const deriveEditorialMotionDNA = ({ identity, signals, manifest }) =>
  deriveMotionSet({
    identity,
    signals,
    manifest,
    domains: Object.entries(manifest || {})
      .filter(([, spec]) => Boolean(spec?.stem && spec?.motion))
      .map(([domain]) => domain)
  });
