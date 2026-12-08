import { crossedMilestones, daysSince, isoDate } from '../core/time.ts';
import { finite } from '../core/statistics.ts';
import { hash } from '../core/hash.ts';
import { unique } from '../core/collections.ts';
export const buildProfileSnapshot = (profile, portfolio) => {
  const repos = (profile?.repositories?.source || []).map((repo) => ({
    name: repo.name,
    stars: finite(repo.stars),
    forks: finite(repo.forks),
    subscribers: finite(repo.subscribers),
    openIssues: finite(repo.openIssues),
    pushedAt: repo.pushedAt || '',
    updatedAt: repo.updatedAt || '',
    createdAt: repo.createdAt || '',
  }));
  const contributions = profile?.contributions?.current?.summary || {};
  const recentPullRequests = profile?.contributions?.collaboration?.recentPullRequests || [];
  const mergedPullRequestDates = Object.fromEntries(
    recentPullRequests
      .filter((x) => x.mergedAt)
      .map((x) => [`${x.repository}#${x.number}`, String(x.mergedAt).slice(0, 10)]),
  );
  for (const item of profile?.contributions?.collaboration?.contributorPortfolio?.projects || [])
    if (item.lastMergedAt && item.lastPullRequestNumber)
      mergedPullRequestDates[`${item.repository}#${item.lastPullRequestNumber}`] = String(
        item.lastMergedAt,
      ).slice(0, 10);
  const releaseDates = Object.fromEntries(
    (profile?.releases || [])
      .filter((x) => x.published_at)
      .map((x) => [`${x.repo}@${x.tag}`, String(x.published_at).slice(0, 10)]),
  );
  const achievements = (profile?.achievements || [])
    .map((item) => item.slug || item.name || item.title)
    .filter(Boolean)
    .sort();
  const releases = (profile?.releases || [])
    .map((item) => `${item.repo || ''}@${item.tag || ''}`)
    .filter(Boolean)
    .sort();
  const languages = (profile?.languages || [])
    .map((item) => item.name)
    .filter(Boolean)
    .sort();
  const languageShares = Object.fromEntries(
    (profile?.languages || [])
      .map((item) => [item.name, Number(finite(item.percent).toFixed(6))])
      .filter(([name]) => Boolean(name)),
  );
  const topics = unique((profile?.researchSignals || []).map((item) => item.slug)).sort();
  const researchSignals = Object.fromEntries(
    (profile?.researchSignals || [])
      .map((item) => [item.slug, Number(finite(item.score).toFixed(6))])
      .filter(([slug]) => Boolean(slug)),
  );
  const workReception = {};
  for (const item of portfolio.items) {
    const a = item.academic;
    if (item.kind === 'publication' && a?.citationSource) {
      const id = 'publication:' + (item.doi || item.putCode || item.url || item.title) + ':' + a.citationSource;
      workReception[id] = { kind: item.kind, title: item.title, registry: a.citationSource, metrics: { citations: a.citationCount ?? null } };
    } else if (['dataset', 'model', 'space'].includes(item.kind)) {
      workReception[item.kind + ':' + (item.hubId || item.url)] = { kind: item.kind, title: item.title, metrics: { downloads: item.downloads ?? null, likes: item.likes ?? null } };
    }
  }
  return {
    workReception,
    date: isoDate(),
    accountCreatedAt: profile?.identity?.createdAt || '',
    followers: finite(profile?.identity?.followers),
    following: finite(profile?.identity?.following),
    publicRepos: finite(profile?.identity?.publicRepos),
    repositories: repos,
    totals: {
      repos: finite(profile?.repositories?.totals?.repos),
      stars: finite(profile?.repositories?.totals?.stars),
      forks: finite(profile?.repositories?.totals?.forks),
      active30: finite(profile?.repositories?.totals?.active30),
      contributions365: finite(contributions.totalContributions || contributions.total),
      activeDays365: finite(contributions.activeDays),
      releases: releases.length,
      externalPullRequests: finite(profile?.contributions?.collaboration?.contributorPortfolio?.indexedMergedPullRequests),
    },
    achievements,
    releases,
    languages,
    languageShares,
    topics,
    researchSignals,
    mergedPullRequestDates,
    releaseDates,
    recentMergedPullRequests: unique([
      ...recentPullRequests
        .filter((x) => x.mergedAt || String(x.state || '').toUpperCase() === 'MERGED')
        .map((x) => `${x.repository || ''}#${x.number || 0}`),
      ...Object.keys(mergedPullRequestDates),
    ]).sort(),
  };
};

export const updateProfileHistory = (history, snapshot, limit = 3650) => {
  const compact = {
    date: snapshot.date,
    followers: snapshot.followers,
    following: snapshot.following,
    publicRepos: snapshot.publicRepos,
    subscribers: snapshot.repositories.reduce((sum, repo) => sum + repo.subscribers, 0),
    ...snapshot.totals,
    achievementCount: snapshot.achievements.length,
    languageCount: snapshot.languages.length,
    topicCount: snapshot.topics.length,
    repositorySignals: Object.fromEntries(
      snapshot.repositories.map((repo) => [
        repo.name,
        {
          stars: repo.stars,
          forks: repo.forks,
          subscribers: repo.subscribers,
          openIssues: repo.openIssues,
        },
      ]),
    ),
    languageShares: snapshot.languageShares,
    researchSignals: snapshot.researchSignals,
    workReception: snapshot.workReception,
  };
  const out = (history || []).filter((x) => x?.date && x.date !== compact.date);
  out.push(compact);
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out.slice(-limit);
};

export const buildProfileEvents = (previous, current, previousEvents = [], limit = 512) => {
  const events = [];
  const push = (type, key, payload = {}, occurredAt = null) => {
    const when = occurredAt || current.date;
    const id = hash({ type, key, occurredAt: when, payload }).slice(0, 20);
    events.push({
      id,
      type,
      key,
      occurredAt: when,
      dateKind: occurredAt ? 'occurred' : 'observed',
      observedAt: current.date,
      ...payload,
    });
  };
  const anniversaryYears = (createdAt) => {
    const created = Date.parse(createdAt || '');
    const now = Date.parse(current.date + 'T00:00:00Z');
    if (!Number.isFinite(created) || !Number.isFinite(now) || now <= created) return 0;
    const createdDate = new Date(created),
      currentDate = new Date(now);
    if (
      createdDate.getUTCMonth() !== currentDate.getUTCMonth() ||
      createdDate.getUTCDate() !== currentDate.getUTCDate()
    )
      return 0;
    return Math.max(0, currentDate.getUTCFullYear() - createdDate.getUTCFullYear());
  };
  const accountYears = anniversaryYears(current.accountCreatedAt);
  if (accountYears > 0)
    push('ProfileAnniversary', 'profile:' + accountYears, {
      years: accountYears,
      createdAt: current.accountCreatedAt,
    });
  for (const repo of current.repositories || []) {
    const years = anniversaryYears(repo.createdAt);
    if (years > 0)
      push('RepositoryAnniversary', repo.name + ':' + years, {
        repository: repo.name,
        years,
        createdAt: repo.createdAt,
      });
  }
  if (previous) {
    const beforeRepos = new Map((previous.repositories || []).map((x) => [x.name, x])),
      afterRepos = new Map((current.repositories || []).map((x) => [x.name, x]));
    for (const [name, repo] of afterRepos) {
      if (!beforeRepos.has(name))
        push(
          'RepositoryCreated',
          name,
          { repository: name },
          String(repo.createdAt || current.date).slice(0, 10),
        );
      const prior = beforeRepos.get(name);
      if (prior) {
        for (const milestone of crossedMilestones(prior.stars, repo.stars))
          push('StarMilestone', name + ':' + milestone, {
            repository: name,
            milestone,
            stars: repo.stars,
          });
        for (const milestone of crossedMilestones(prior.forks, repo.forks))
          push('ForkMilestone', name + ':' + milestone, {
            repository: name,
            milestone,
            forks: repo.forks,
          });
        for (const milestone of crossedMilestones(prior.subscribers, repo.subscribers))
          push('SubscriberMilestone', name + ':' + milestone, {
            repository: name,
            milestone,
            subscribers: repo.subscribers,
          });
        const beforeDormant = daysSince(prior.pushedAt) >= 90,
          afterDormant = daysSince(repo.pushedAt) >= 90;
        if (beforeDormant && !afterDormant) push('RepositoryActivated', name, { repository: name });
        if (!beforeDormant && afterDormant) push('RepositoryDormant', name, { repository: name });
      }
    }
    const diff = (a, b) => {
      const s = new Set(a || []);
      return (b || []).filter((x) => !s.has(x));
    };
    for (const item of diff(previous.releases, current.releases))
      push('ReleasePublished', item, { release: item }, current.releaseDates?.[item]);
    for (const item of diff(previous.achievements, current.achievements))
      push('AchievementUnlocked', item, { achievement: item });
    for (const item of diff(previous.languages, current.languages))
      push('LanguageEntered', item, { language: item });
    for (const item of diff(previous.topics, current.topics))
      push('TopicEntered', item, { topic: item });
    for (const item of diff(previous.recentMergedPullRequests, current.recentMergedPullRequests))
      push('ExternalPRMerged', item, { pullRequest: item }, current.mergedPullRequestDates?.[item]);
  }
  // Stable one-time event identity. A rolling observation window may rediscover
  // an event, but cannot create a second merger or release.
  const single = new Set([
    'ExternalPRMerged',
    'ReleasePublished',
    'RepositoryCreated',
    'AchievementUnlocked',
    'ProfileAnniversary',
    'RepositoryAnniversary',
    'StarMilestone',
    'ForkMilestone',
    'SubscriberMilestone',
  ]);
  const repoDates = new Map((current.repositories || []).map((r) => [r.name, r.createdAt]));
  const byId = new Map();
  for (const event of [...(previousEvents || []), ...events]) {
    const known =
      event.type === 'ExternalPRMerged'
        ? current.mergedPullRequestDates?.[event.key]
        : event.type === 'ReleasePublished'
          ? current.releaseDates?.[event.key]
          : event.type === 'RepositoryCreated'
            ? repoDates.get(event.key)
            : null;
    const exact = known
      ? String(known).slice(0, 10)
      : event.dateKind === 'occurred'
        ? event.occurredAt
        : null;
    const observed = event.observedAt || event.occurredAt;
    const id = single.has(event.type)
      ? hash({ type: event.type, key: event.key }).slice(0, 20)
      : event.id;
    const prior = byId.get(id),
      first = prior && prior.observedAt < observed ? prior.observedAt : observed;
    if (prior?.dateKind === 'occurred' && !exact) {
      byId.set(id, { ...prior, observedAt: first });
      continue;
    }
    if (prior && !exact && prior.occurredAt <= observed) {
      byId.set(id, { ...prior, observedAt: first });
      continue;
    }
    byId.set(id, {
      ...event,
      id,
      occurredAt: exact || first,
      dateKind: exact ? 'occurred' : 'observed',
      observedAt: first,
    });
  }
  return [...byId.values()]
    .sort(
      (a, b) =>
        String(a.occurredAt).localeCompare(String(b.occurredAt)) || a.id.localeCompare(b.id),
    )
    .slice(-limit);
};

export const buildProfileArchive = (history) => {
  const months = new Map(),
    years = new Map();
  for (const row of history)
    for (const [key, map] of [
      [String(row.date).slice(0, 7), months],
      [String(row.date).slice(0, 4), years],
    ]) {
      const current = map.get(key) || {
        key,
        first: row,
        last: row,
        peakStars: 0,
        peakContributions365: 0,
      };
      current.last = row;
      current.peakStars = Math.max(current.peakStars, finite(row.stars));
      current.peakContributions365 = Math.max(
        current.peakContributions365,
        finite(row.contributions365),
      );
      map.set(key, current);
    }
  const normalize = (map) =>
    [...map.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((x) => ({
        period: x.key,
        first: x.first,
        last: x.last,
        starDelta: finite(x.last.stars) - finite(x.first.stars),
        followerDelta: finite(x.last.followers) - finite(x.first.followers),
        peakStars: x.peakStars,
        peakContributions365: x.peakContributions365,
      }));
  return {
    contract: 'profile-time-machine-v1',
    months: normalize(months),
    years: normalize(years),
  };
};
