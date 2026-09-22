const numeric = value => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const scoreEntries = signal => {
  const value = signal?.repoScores ?? signal?.repositoryScores;
  if (value instanceof Map) return [...value.entries()];
  if (Array.isArray(value)) {
    return value.map(item => [
      String(item?.repository || ''),
      numeric(item?.score)
    ]);
  }
  return [];
};

const repoIdentity = repo =>
  String(repo?.name || repo?.repository || repo?.fullName || repo?.full_name || '').trim();

const repoLanguage = repo =>
  String(repo?.language || '').trim();

const repoPushedAt = repo =>
  String(repo?.pushed_at || repo?.pushedAt || '').trim();

const repoStars = repo =>
  numeric(repo?.stargazers_count ?? repo?.stars);

export const deriveRepositoryFamilies = ({
  repositories = [],
  researchSignals = [],
  selectedSignalSlugs = [],
  minSignalScore = 2.5
} = {}) => {
  const selected = new Set(
    (Array.isArray(selectedSignalSlugs) ? selectedSignalSlugs : [])
      .map(value => String(value || '').trim())
      .filter(Boolean)
  );

  const signals = (Array.isArray(researchSignals) ? researchSignals : [])
    .filter(signal => selected.has(String(signal?.slug || '').trim()))
    .map(signal => ({
      slug: String(signal?.slug || '').trim(),
      scores: new Map(scoreEntries(signal))
    }))
    .filter(signal => signal.slug);

  const assignments = (Array.isArray(repositories) ? repositories : [])
    .filter(repo => repoIdentity(repo))
    .map(repo => {
      const name = repoIdentity(repo);
      let bestSignal = null;

      for (const signal of signals) {
        const score = numeric(signal.scores.get(name));
        if (
          !bestSignal ||
          score > bestSignal.score ||
          (score === bestSignal.score && signal.slug.localeCompare(bestSignal.slug) < 0)
        ) {
          bestSignal = { slug: signal.slug, score };
        }
      }

      if (bestSignal && bestSignal.score >= Number(minSignalScore || 0)) {
        return {
          familyKey: 'signal:' + bestSignal.slug,
          familyKind: 'signal',
          familyValue: bestSignal.slug,
          confidence: bestSignal.score,
          repo
        };
      }

      const language = repoLanguage(repo) || 'Source';
      return {
        familyKey: 'language:' + language,
        familyKind: 'language',
        familyValue: language,
        confidence: 0,
        repo
      };
    });

  const families = new Map();
  for (const assignment of assignments) {
    if (!families.has(assignment.familyKey)) {
      families.set(assignment.familyKey, {
        key: assignment.familyKey,
        kind: assignment.familyKind,
        value: assignment.familyValue,
        confidence: 0,
        latest: 0,
        repositories: []
      });
    }

    const family = families.get(assignment.familyKey);
    family.confidence += assignment.confidence;
    family.latest = Math.max(
      family.latest,
      Date.parse(repoPushedAt(assignment.repo) || '') || 0
    );
    family.repositories.push(assignment.repo);
  }

  return Object.freeze(
    [...families.values()]
      .map(family => Object.freeze({
        ...family,
        repositories: Object.freeze(
          [...family.repositories].sort((a, b) =>
            repoStars(b) - repoStars(a) ||
            (Date.parse(repoPushedAt(b) || '') || 0) -
              (Date.parse(repoPushedAt(a) || '') || 0) ||
            repoIdentity(a).localeCompare(repoIdentity(b))
          )
        )
      }))
      .sort((a, b) =>
        (a.kind === 'signal' ? 0 : 1) - (b.kind === 'signal' ? 0 : 1) ||
        b.repositories.length - a.repositories.length ||
        b.latest - a.latest ||
        b.confidence - a.confidence ||
        a.key.localeCompare(b.key)
      )
  );
};
