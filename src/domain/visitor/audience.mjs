import { pages } from './github.mjs';

const incomingKinds = {
  WatchEvent: 'star',
  ForkEvent: 'fork',
  PullRequestEvent: 'pullRequest',
  PullRequestReviewEvent: 'review',
  PullRequestReviewCommentEvent: 'reviewComment',
  IssuesEvent: 'issue',
  IssueCommentEvent: 'issueComment',
  DiscussionEvent: 'discussion',
  DiscussionCommentEvent: 'discussionComment',
};
export function normalizeAudienceEvents(events, owner, profileRepo, issue) {
  const records = new Map();
  for (const e of events) {
    const kind = incomingKinds[e.type],
      name = e.repo?.name,
      actor = e.actor;
    if (
      !kind ||
      e.public === false ||
      !name ||
      !actor?.id ||
      !actor.login ||
      actor.login.toLowerCase() === owner.toLowerCase() ||
      /\[bot\]$/i.test(actor.login)
    )
      continue;
    if (name.split('/')[0].toLowerCase() !== owner.toLowerCase()) continue;
    if (name.toLowerCase() === profileRepo.toLowerCase() && e.payload?.issue?.number === issue)
      continue;
    records.set(String(e.id), {
      id: String(e.id),
      kind,
      actor: actor.id,
      repository: name.toLowerCase(),
      at: e.created_at,
    });
  }
  return [...records.values()].sort((a, b) => a.id.localeCompare(b.id));
}
export async function reconcileAudience(state, repo, token, fetchPages = pages) {
  const owner = repo.split('/')[0],
    base = 'https://api.github.com/';
  const sources = {
    followers: 'users/' + owner + '/followers',
    stars: 'repos/' + repo + '/stargazers',
    watchers: 'repos/' + repo + '/subscribers',
    forks: 'repos/' + repo + '/forks',
    events: 'users/' + owner + '/received_events/public',
  };
  const audience = { ...state.audience };
  const result = await Promise.allSettled(
    Object.entries(sources).map(async ([kind, url]) => {
      const rows = await fetchPages(base + url + '?per_page=100', token);
      if (kind === 'events') return [kind, normalizeAudienceEvents(rows, owner, repo, state.issue)];
      return [
        kind,
        [
          ...new Set(
            rows
              .filter((r) => {
                const u = kind === 'forks' ? r.owner : r;
                return u?.type !== 'Bot' && u?.login?.toLowerCase() !== owner.toLowerCase();
              })
              .map((r) => (kind === 'forks' ? r.owner?.id : r.id))
              .filter(Number.isSafeInteger),
          ),
        ].sort((a, b) => a - b),
      ];
    }),
  );
  for (const r of result)
    if (r.status === 'fulfilled') audience[r.value[0]] = r.value[1];
    else console.warn('::warning::Public audience source deferred: ' + r.reason.message);
  return { ...state, audience };
}
export function summarizeAudience(audience = {}) {
  const people = new Set(),
    eventCounts = {},
    repositories = {};
  for (const key of ['followers', 'stars', 'watchers', 'forks'])
    for (const id of audience[key] ?? []) people.add(id);
  const participants = new Set();
  for (const e of audience.events ?? []) {
    eventCounts[e.kind] = (eventCounts[e.kind] ?? 0) + 1;
    participants.add(e.actor);
    if (e.kind !== 'star' && e.kind !== 'fork')
      repositories[e.repository] = (repositories[e.repository] ?? 0) + 1;
  }
  return {
    followers: audience.followers?.length ?? null,
    stars: audience.stars?.length ?? null,
    watchers: audience.watchers?.length ?? null,
    forks: audience.forks?.length ?? null,
    people: people.size,
    participants: participants.size,
    events: eventCounts,
    repositories,
  };
}
