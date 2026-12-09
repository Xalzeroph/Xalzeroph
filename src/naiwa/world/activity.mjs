import { PROFILE_SECTIONS, EVENT_SECTIONS, eventGroup } from '../../domain/profile/sections.ts';

// Event-driven semi-Markov control. Activity is observable in the source
// descriptors; time allocation is balanced against empirical clip duration.
// No hand-tuned emotion-specific action weights.
// Semantic preferences describe the agreed character identities. All
// probabilities are still normalized by the same source activity model.
// Reuse the recorded GitHub event stream and contribution calendar.
// Event ownership is semantic, not a table of numeric behavior parameters.
export function activityContext(snapshot) {
  const asOf = snapshot.platform.temporal.date;
  const completed = snapshot.contributions.current.days.filter(([date]) => date < asOf);
  const [date, count] = completed.at(-1) ?? [asOf, 0];
  // A rank is accompanied by its effective non-tied sample support.
  // Constant histories carry no local evidence.
  const empirical = (values, x, zeros = 0) => {
    let less = x > 0 ? zeros : 0,
      equal = x === 0 ? zeros : 0;
    const frequencies = new Map();
    if (zeros) frequencies.set(0, zeros);
    for (const n of values) {
      if (n < x) less++;
      else if (n === x) equal++;
      frequencies.set(n, (frequencies.get(n) || 0) + 1);
    }
    const samples = values.length + zeros;
    return {
      rank: samples ? (less + equal / 2) / samples : 0.5,
      evidence: samples
        ? samples - [...frequencies.values()].reduce((n, c) => n + c * c, 0) / samples
        : 0,
    };
  };
  const rank = (values, x) => empirical(values, x).rank;
  // Compute all tied midranks and their shared evidence in one ordered pass.
  const distribution = (values) => {
    const frequencies = new Map();
    for (const n of values) frequencies.set(n, (frequencies.get(n) ?? 0) + 1);
    const ranks = new Map();
    let less = 0,
      squares = 0;
    for (const [n, count] of [...frequencies].sort(([a], [b]) => a - b)) {
      ranks.set(n, (less + count / 2) / values.length);
      less += count;
      squares += count * count;
    }
    return {
      ranks,
      evidence: values.length ? values.length - squares / values.length : 0,
    };
  };
  const now = Date.parse(asOf);
  const ageOf = (timestamp) => {
    const time = Date.parse(timestamp);
    return Number.isFinite(time) ? Math.max(0, (now - time) / 86400000) : Infinity;
  };
  const cadenceOf = (days) => {
    const gaps = days.slice(1).map((d, i) => (d - days[i]) / 86400000);
    return gaps.length ? gaps.reduce((n, d) => n + d, 0) / gaps.length : null;
  };
  const combine = (a, b) => a + (1 - a) * b;
  const daily = completed.map(([, n]) => n),
    active = daily.filter((n) => n > 0);
  const weekday = new Date(asOf + 'T00:00:00Z').getUTCDay();
  const sameWeekday = completed.filter(([d]) => new Date(d + 'T00:00:00Z').getUTCDay() === weekday);
  const weekdayCadence = sameWeekday.length
    ? sameWeekday.filter(([, n]) => n > 0).length / sameWeekday.length
    : active.length / Math.max(1, daily.length);
  const global = {
    date,
    count,
    rank: rank(daily, count),
    activeRank: rank(active, count),
    cadence: active.length / Math.max(1, daily.length),
    weekdayCadence,
    samples: completed.length,
  };
  const ownership = (type) => EVENT_SECTIONS[eventGroup(type)];
  // Decay on observed cadence, not on workflow invocations. A partial
  // contribution day is evidence of work already done, never a forecast.
  const activeDates = completed.filter(([, n]) => n > 0).map(([day]) => Date.parse(day));
  const cadence = cadenceOf(activeDates) ?? completed.length / Math.max(1, active.length);
  const freshness = (timestamp) =>
    Math.exp(-ageOf(timestamp) / Math.max(Number.EPSILON, cadence));
  const today = snapshot.contributions.current.days.find(([day]) => day === asOf)?.[1] ?? 0;
  const intraday = { date: asOf, count: today, rank: today > 0 ? rank(daily, today) : 0 };
  const observations = new Map(PROFILE_SECTIONS.map((s) => [s.id, new Map()]));
  const sharedEvents = new Map(),
    sharedByRepository = new Map();
  const isShared = (e) => e.type === 'ReleasePublished' || e.type === 'ExternalPRMerged';
  for (const event of snapshot.platform.events) {
    const channel = ownership(event.type);
    if (!channel) continue;
    const day = (event.dateKind === 'occurred' ? event.occurredAt : event.observedAt).slice(0, 10);
    if (day >= asOf) continue;
    const series = observations.get(channel);
    series.set(day, (series.get(day) || 0) + 1);
    if (isShared(event)) sharedEvents.set(day, (sharedEvents.get(day) || 0) + 1);
  }
  const calendar = new Map(completed.map(([day], index) => [day, index]));
  const calendarTimes = completed.map(([day]) => Date.parse(day));
  const lastDay = Date.parse(date);
  const eventSignal = (series) => {
    // Only nonzero event days need materializing. All other calendar days
    // contribute identical zero observations to the empirical distribution.
    const days = [];
    let recorded = 0;
    for (const [day, value] of series) {
      const index = calendar.get(day);
      if (index !== undefined && value > 0) {
        days.push([index, value]);
        recorded += value;
      }
    }
    days.sort(([a], [b]) => a - b);
    const count = series.get(date) || 0;
    const observed = empirical(
      days.map(([, value]) => value),
      count,
      completed.length - days.length,
    );
    const dates = days.map(([index]) => calendarTimes[index]);
    const gaps = dates.slice(1).map((d, i) => (d - dates[i]) / 86400000);
    const age = dates.length ? (lastDay - dates.at(-1)) / 86400000 : Infinity;
    const recency = empirical(gaps, age);
    const evidence = observed.evidence + recency.evidence;
    return {
      date,
      count,
      rank: evidence
        ? (observed.rank * observed.evidence + (1 - recency.rank) * recency.evidence) / evidence
        : observed.rank,
      evidence,
      samples: completed.length,
      source: 'platform.events',
      recorded,
    };
  };
  const sections = Object.fromEntries(
    PROFILE_SECTIONS.map((s) => [
      s.id,
      eventSignal(observations.get(s.id)),
    ]),
  );
  // Reuse the existing repository momentum authority; ranks remove units.
  const rows = snapshot.platform.analytics.repositoryMomentum,
    ownDistribution = distribution(rows.map((r) => r.score));
  const repos = new Map(
    snapshot.repositories.source.map((r) => [r.name, r.fullName.toLowerCase()]),
  );
  const repositories = Object.fromEntries(
    rows
      .filter((r) => repos.has(r.repository))
      .map((r) => [repos.get(r.repository), ownDistribution.ranks.get(r.score)]),
  );
  const repositorySources = Object.fromEntries(
    Object.keys(repositories).map((id) => [id, 'platform.analytics.repositoryMomentum']),
  );
  const ownEvidence = ownDistribution.evidence;
  const repositoryEvidence = Object.fromEntries(
    Object.keys(repositories).map((id) => [id, ownEvidence]),
  );
  const external = snapshot.contributions.collaboration.repositories,
    externalDistribution = distribution(external.map((r) => r.total));
  for (const r of external) {
    const id = r.repository.toLowerCase();
    if (!Object.hasOwn(repositories, id)) {
      repositories[id] = externalDistribution.ranks.get(r.total);
      repositorySources[id] = 'contributions.collaboration.repositories';
      repositoryEvidence[id] = externalDistribution.evidence;
    }
  }
  // Join the existing event archive by repository identity, not display text.
  const repositoryEvents = new Map();
  const sectionPulse = Object.fromEntries(PROFILE_SECTIONS.map((s) => [s.id, 0]));
  const eventPulses = {};
  const repositoryPulses = {};
  const seenEvents = new Set();
  for (const event of snapshot.platform.events) {
    if (seenEvents.has(event.id)) continue;
    seenEvents.add(event.id);
    const timestamp = event.dateKind === 'occurred' ? event.occurredAt : event.observedAt;
    if (timestamp.slice(0, 10) > asOf) continue;
    const pulse = freshness(timestamp);
    const channel = ownership(event.type);
    if (channel) sectionPulse[channel] = Math.max(sectionPulse[channel], pulse);
    const previous = eventPulses[event.type];
    if (!previous || pulse > previous.strength)
      eventPulses[event.type] = { id: event.id, date: timestamp, strength: pulse };
    const raw =
      event.repository ?? event.release?.split('@')[0] ?? event.pullRequest?.split('#')[0];
    if (!raw) continue;
    const id = repos.get(raw) ?? raw.toLowerCase();
    if (!Object.hasOwn(repositories, id)) continue;
    const signal = (repositoryPulses[id] ??= { attention: 0, social: 0 });
    signal.attention = Math.max(signal.attention, pulse);
    if (isShared(event) || channel === 'impact') signal.social = Math.max(signal.social, pulse);
    const day = timestamp.slice(0, 10);
    if (day >= asOf) continue;
    if (!repositoryEvents.has(id)) repositoryEvents.set(id, new Map());
    const series = repositoryEvents.get(id);
    series.set(day, (series.get(day) || 0) + 1);
    if (isShared(event)) {
      if (!sharedByRepository.has(id)) sharedByRepository.set(id, new Map());
      const shared = sharedByRepository.get(id);
      shared.set(day, (shared.get(day) || 0) + 1);
    }
  }
  const repositorySignals = {};
  for (const [id, series] of repositoryEvents) {
    const signal = eventSignal(series),
      prior = repositoryEvidence[id];
    repositorySignals[id] = signal;
    const weight = prior + signal.evidence;
    if (weight)
      repositories[id] = (prior * repositories[id] + signal.evidence * signal.rank) / weight;
    repositoryEvidence[id] = weight;
  }
  const shared = {
    global: eventSignal(sharedEvents),
    repositories: Object.fromEntries(
      [...sharedByRepository].map(([id, series]) => [id, eventSignal(series)]),
    ),
  };
  const workflow = {};
  const activeGaps = activeDates.slice(1).map((day, i) => (day - activeDates[i]) / 86400000);
  for (const row of snapshot.platform.analytics.workflowHealth.byRepository) {
    const id = repos.get(row.repository);
    if (!id || !row.latestAt) continue;
    const age = Math.max(0, (Date.parse(asOf) - Date.parse(row.latestAt)) / 86400000);
    // A stale latest run has no claim to be a current failure. The
    // empirical survival function shrinks its effect toward neutrality.
    const freshness = activeGaps.length
      ? activeGaps.filter((g) => g >= age).length / activeGaps.length
      : 0;
    const reliability = row.completed / (row.completed + 1);
    const outcome =
      row.latestConclusion === 'success' ? 1 : row.latestConclusion === 'failure' ? -1 : 0;
    const running = Boolean(row.latestStatus && row.latestStatus !== 'completed');
    const pressure = row.latestStatus === 'completed' ? outcome * freshness * reliability : 0;
    workflow[id] = {
      latestStatus: row.latestStatus,
      attention: running ? 1 : Math.abs(pressure),
      maintenance: outcome < 0 ? -pressure : 0,
      age,
      freshness,
      reliability,
      pressure,
      latestConclusion: row.latestConclusion,
      source: 'platform.analytics.workflowHealth',
    };
  }
  const githubRepositories = {};
  const ownRepositories = new Map(
    snapshot.repositories.source.map((r) => [r.fullName.toLowerCase(), r]),
  );
  for (const id of Object.keys(repositories)) {
    const repo = ownRepositories.get(id);
    const events = repositoryPulses[id] ?? { attention: 0, social: 0 };
    const push = repo ? freshness(repo.pushedAt) : 0;
    const issues = repo?.hasIssues ? (repo.openIssues ?? 0) : 0;
    const issueLoad = issues / (1 + issues);
    const run = workflow[id];
    githubRepositories[id] = {
      push,
      issues,
      maintenance: combine(issueLoad, run?.maintenance ?? 0),
      attention: combine(combine(push, events.attention), run?.attention ?? 0),
      social: events.social,
    };
  }
  sectionPulse.works = Math.max(sectionPulse.works, intraday.rank);
  sectionPulse.evolution = intraday.rank;
  const links = {};
  for (const e of snapshot.platform.projectGraph.edges) {
    const a = repos.get(e.source),
      b = repos.get(e.target);
    if (a && b) {
      (links[a] ??= {})[b] = e.weight;
      (links[b] ??= {})[a] = e.weight;
    }
  }
  const languageColors = snapshot.visualModel.languageColorAuthority.colors;
  const rgb = (value) =>
    /^#[0-9a-f]{6}$/i.test(value ?? '')
      ? [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16))
      : null;
  const palette = (rows) => {
    const grouped = new Map();
    for (const [color, weight] of rows)
      if (rgb(color) && weight > 0) {
        const key = color.toLowerCase();
        grouped.set(key, (grouped.get(key) || 0) + weight);
      }
    const colors = [...grouped].map(([color, weight]) => [rgb(color), weight]),
      total = colors.reduce((n, [, w]) => n + w, 0);
    const linear = (x) => {
      x /= 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    const srgb = (x) =>
      Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
    return total
      ? [
          ...Array.from({ length: 3 }, (_, i) =>
            srgb(colors.reduce((n, [c, w]) => n + linear(c[i]) * w, 0) / total),
          ),
          colors.reduce((n, [, w]) => n + (w / total) ** 2, 0),
        ]
      : null;
  };
  const own = snapshot.repositories.source,
    collaboration = snapshot.contributions.collaboration.repositories;
  const languages = snapshot.languages.map((v) => [languageColors[v.name], v.bytes]);
  const palettes = {
    cosmos: palette(languages),
    works: palette(own.map((v) => [languageColors[v.language], v.sizeKiB])),
    contributions: palette(
      collaboration.map((v) => [v.languageColor ?? languageColors[v.language], v.total]),
    ),
    impact: palette(
      own.map((v) => [languageColors[v.language], v.stars + v.forks + v.subscribers]),
    ),
    evolution: palette(
      own.map((v) => [languageColors[v.language], repositories[v.fullName.toLowerCase()]]),
    ),
    about: palette(languages),
  };
  return {
    ...global,
    asOf,
    sections,
    repositories,
    repositorySources,
    repositoryEvidence,
    repositorySignals,
    shared,
    workflow,
    links,
    palettes,
    github: {
      cadence,
      intraday,
      sections: sectionPulse,
      events: eventPulses,
      repositories: githubRepositories,
    },
  };
}

// A native card's existing GitHub URL identifies its repository. Never
// infer a repository from display text or locale-specific labels.
export function surfaceActivity(entry, markup, context, byName) {
  const section = context.sections[entry.territory],
    source =
      entry.sourceEnd === undefined
        ? (entry.markup ?? '')
        : markup.slice(entry.sourceAt, entry.sourceEnd);
  const refs = new Set(
    [...source.matchAll(/https:\/\/github\.com\/([^/"?#\s]+)\/([^/"?#\s]+)/g)]
      .map((m) => (m[1] + '/' + m[2]).toLowerCase())
      .filter((id) => Object.hasOwn(context.repositories, id)),
  );
  for (const id of byName.get(entry.variants?.[0]?.name)?.repositories ?? [])
    if (Object.hasOwn(context.repositories, id)) refs.add(id);
  // One global prior observation regularizes sparse local evidence.
  // Listing more links does not artificially amplify the local signal.
  let weighted = context.rank,
    evidence = 1;
  if (section && section.source !== 'contributions.current.days') {
    const weight = section.evidence ?? 0;
    weighted += section.rank * weight;
    evidence += weight;
  }
  for (const id of refs) {
    const weight = (context.repositoryEvidence[id] ?? 0) / refs.size;
    weighted += context.repositories[id] * weight;
    evidence += weight;
  }
  const common = context.shared.global;
  let social = common.rank,
    sharedEvidence = 1,
    workflowPressure = 0;
  for (const id of refs) {
    const signal = context.shared.repositories[id];
    if (!signal) continue;
    const weight = signal.evidence / refs.size;
    social += signal.rank * weight;
    sharedEvidence += weight;
  }
  let attention = context.github.sections[entry.scope] ?? 0,
    maintenance = 0,
    repositoryAttention = 0,
    repositorySocial = 0;
  for (const id of refs) {
    workflowPressure += (context.workflow[id]?.pressure ?? 0) / refs.size;
    const signal = context.github.repositories[id];
    if (!signal) continue;
    repositoryAttention += signal.attention / refs.size;
    repositorySocial += signal.social / refs.size;
    maintenance += signal.maintenance / refs.size;
  }
  attention = attention + (1 - attention) * repositoryAttention;
  if (repositorySocial) {
    social += repositorySocial;
    sharedEvidence += repositorySocial;
  }
  const visitor = context.visitor,
    habitat = entry.scope === 'preface';
  const linked = visitor && [...refs].reduce((n, id) => n + (visitor.repositories[id] ?? 0), 0);
  const local = visitor?.targets?.[entry.scope === 'preface' ? 'cosmos' : entry.scope];
  const incoming = visitor?.audience?.repositories ?? {};
  const socialEvidence = [...refs].reduce((n, id) => n + (incoming[id] ?? 0), 0);
  if (socialEvidence) {
    social += socialEvidence / (1 + socialEvidence);
    sharedEvidence += socialEvidence / (1 + socialEvidence);
  }
  if (local) {
    const drive = (local.activity ?? 0) + (local.explore ?? 0) + (local.gift ?? 0),
      rest = local.rest ?? 0;
    weighted += drive;
    evidence += drive + rest;
    social += local.social ?? 0;
    sharedEvidence += local.social ?? 0;
  }
  const relevance = habitat ? 1 : linked / (1 + linked);
  const stimulus = visitor?.signals;
  if (habitat && visitor?.audience?.people) {
    const evidence = visitor.audience.people / (1 + visitor.audience.people);
    social += evidence;
    sharedEvidence += evidence;
  }
  if (stimulus && relevance) {
    const drive = stimulus.activity + stimulus.explore + stimulus.gift,
      calm = stimulus.rest;
    const strength = relevance * (drive + calm);
    weighted += relevance * drive;
    evidence += strength;
    social += relevance * stimulus.social;
    sharedEvidence += relevance * stimulus.social;
  }
  return {
    section: entry.territory,
    repositories: [...refs].sort(),
    rank: weighted / evidence,
    evidence: evidence - 1,
    sharedRank: social / sharedEvidence,
    sharedEvidence: sharedEvidence - 1,
    workflowPressure,
    attention,
    maintenance,
  };
}

// Relation weights are the profile's existing graph, with identity self-links.
const repositoryIdentities = new WeakMap(), relationWeights = new WeakMap();
function repositoryIdentity(repositories) {
  if (!repositoryIdentities.has(repositories))
    repositoryIdentities.set(repositories, JSON.stringify(repositories));
  return repositoryIdentities.get(repositories);
}
export function affinity(a, b, context) {
  if (!a || !b) return 0;
  const A = a.activity.repositories,
    B = b.activity.repositories;
  if (!A.length || !B.length) return 0;
  let weights = relationWeights.get(context);
  if (!weights) relationWeights.set(context, (weights = new Map()));
  const left = repositoryIdentity(A), right = repositoryIdentity(B);
  let row = weights.get(left);
  if (!row) weights.set(left, (row = new Map()));
  if (row.has(right)) return row.get(right);
  let sum = 0;
  for (const x of A) for (const y of B) sum += x === y ? 1 : (context.links[x]?.[y] ?? 0);
  const value = sum / (A.length * B.length);
  row.set(right, value);
  return value;
}

// Each collapsed ancestor has a binary visibility state. Without reader
// telemetry, the maximum-entropy visibility prior never forbids a visit.
export const visibilityPrior = (s) => 2 ** -s.entry.closedDepth;

export const interest = (s, previous, context) =>
  visibilityPrior(s) *
  Math.exp(s.activity.rank - 0.5 + affinity(previous, s, context)) *
  (1 + s.activity.attention + s.activity.maintenance);

// A semantic habitat is independent of render offset, locale text and theme.
export const habitatKeys = (s) =>
  s.activity.repositories.length
    ? s.activity.repositories.map((id) => 'repo:' + id)
    : ['section:' + (s.territory ?? 'profile')];

export const exposure = (memory, s) =>
  habitatKeys(s).reduce((n, key) => n + (memory?.[key] || 0), 0) / habitatKeys(s).length;
