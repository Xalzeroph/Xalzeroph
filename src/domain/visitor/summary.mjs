import { byKind, reactionKinds } from './semantics.mjs';
import { recentComments, conversationPreviewRows } from './comments.mjs';
import { matchReactionDetails } from './reaction-counts.mjs';
import { summarizeAudience } from './audience.mjs';

// Bounded response per actor, category, and day. A busy visitor cannot
// increase rendering work in proportion to the number of comments.
export function summarizeTraces(state, date) {
  const actors = new Map(),
    visitors = new Set(),
    inventory = new Map(),
    repositories = new Map(),
    counts = new Map(),
    recent = recentComments(state.comments),
    knowledge = new Map(),
    knownActors = new Map(),
    relations = new Set(),
    reactors = new Set(),
    reactionRelations = new Set();
  const rows = Object.values(state.comments).filter((r) => !r.bot),
    targetActors = new Map(),
    giftSources = {},
    structure = { code: 0, math: 0, tables: 0, quotes: 0, headings: 0 };
  for (const r of rows) if (r.login) knownActors.set(r.login.toLowerCase(), r.actor);
  let latest = null,
    commentReactions = 0,
    ownerReplies = 0,
    replyCount = 0,
    mentionCount = 0,
    attachmentCount = 0,
    identifiedReactions = 0;
  const tasks = { total: 0, done: 0 };
  const feedback = { activity: 0, social: 0, explore: 0, rest: 0, gift: 0 },
    reactionBreakdown = Object.fromEntries(Object.keys(reactionKinds).map((k) => [k, 0]));
  const asOf = Date.parse(date),
    newer = (a, b) => !b || a.updated > b.updated || (a.updated === b.updated && a.id > b.id);
  // Resolve each reaction to the actual actor when available. The same
  // per-actor saturation used for comments also governs detailed reactions.
  const applyDetails = (key, counts, target) => {
    const details = state.reactionDetails?.[key];
    if (!matchReactionDetails(details, counts)) return false;
    identifiedReactions += details.length;
    for (const r of details) {
      if (r.bot) continue;
      reactors.add(r.actor);
      if (target && target.actor !== r.actor) {
        const edge = r.actor + '|' + target.actor;
        relations.add(edge);
        reactionRelations.add(edge);
      }
      if (r.kind === '-1' || r.kind === 'confused') continue;
      const kind = reactionKinds[r.kind];
      if (!kind) continue;
      let actor = actors.get(r.actor);
      if (!actor) actors.set(r.actor, (actor = new Map()));
      const freshness = 1 / (1 + Math.max(0, Math.floor((asOf - Date.parse(r.at)) / 86400000)));
      actor.set(kind, (actor.get(kind) || 0) + freshness);
    }
    return true;
  };
  for (const row of rows) {
    ownerReplies += Number(row.owner);
    if (!row.owner) visitors.add(row.actor);
    const freshness =
      1 / (1 + Math.max(0, Math.floor((asOf - Date.parse(row.updated)) / 86400000)));
    let actor = actors.get(row.actor);
    if (!actor) actors.set(row.actor, (actor = new Map()));
    for (const key of Object.keys(structure)) structure[key] += row.structure?.[key] ?? 0;
    for (const role of row.targets ?? []) {
      let actors = targetActors.get(role);
      if (!actors) targetActors.set(role, (actors = new Map()));
      let channels = actors.get(row.actor);
      if (!channels) actors.set(row.actor, (channels = new Map()));
      for (const kind of row.kinds) {
        const channel = byKind.get(kind)?.[3];
        if (channel) channels.set(channel, (channels.get(channel) || 0) + freshness);
      }
    }
    for (const kind of row.kinds) {
      counts.set(kind, (counts.get(kind) || 0) + 1);
      actor.set(kind, (actor.get(kind) || 0) + freshness);
      if (byKind.get(kind)?.[3] === 'gift') {
        let g = inventory.get(kind);
        if (!g)
          inventory.set(
            kind,
            (g = {
              count: 0,
              actors: new Set(),
              recent: 0,
              first: row.at,
              last: row.updated,
              source: row.id,
              sourceActor: row.actor,
            }),
          );
        g.count++;
        g.actors.add(row.actor);
        g.recent += freshness;
        giftSources[kind + ':' + row.id] = row.actor;
        if (row.at < g.first) g.first = row.at;
        if (row.updated > g.last || (row.updated === g.last && row.id > g.source)) {
          g.last = row.updated;
          g.source = row.id;
          g.sourceActor = row.actor;
        }
      }
    }
    for (const r of row.repositories) repositories.set(r, (repositories.get(r) || 0) + freshness);
    for (const r of row.links ?? []) {
      const before = knowledge.get(r.url);
      if (newer(row, before?.row)) knowledge.set(r.url, { ...r, row });
    }
    for (const id of row.replies ?? []) {
      const target = state.comments[id];
      if (target && !target.bot && target.actor !== row.actor) {
        replyCount++;
        relations.add(row.actor + '|' + target.actor);
      }
    }
    for (const name of row.mentions ?? []) {
      mentionCount++;
      const target = knownActors.get(name);
      if (target && target !== row.actor) relations.add(row.actor + '|' + target);
    }
    attachmentCount += row.attachments ?? 0;
    tasks.total += row.tasks?.total ?? 0;
    tasks.done += row.tasks?.done ?? 0;
    const detailed = applyDetails(String(row.id), row.reactions, row);
    for (const [r, n] of Object.entries(row.reactions))
      if (n && reactionKinds[r]) {
        reactionBreakdown[r] += n;
        commentReactions += n;
        if (!detailed && r !== '-1' && r !== 'confused')
          feedback[byKind.get(reactionKinds[r])[3]] += Math.sqrt(n) * freshness;
      }
    if (newer(row, latest)) latest = row;
    // The conversation is ordered by creation time. Editing a comment must
    // not move it ahead of later messages, and repeated topics stay visible.
  }
  const issueDetailed = applyDetails('issue', state.reactions, null);
  const channels = { ...feedback };
  for (const a of actors.values())
    for (const [k, n] of a) {
      const channel = byKind.get(k)?.[3];
      if (channel) channels[channel] += n / (1 + n);
    }
  let reactionCount = 0;
  for (const [k, n] of Object.entries(state.reactions)) {
    reactionCount += n;
    if (reactionKinds[k]) reactionBreakdown[k] += n;
    if (!issueDetailed && reactionKinds[k] && k !== '-1' && k !== 'confused')
      channels[byKind.get(reactionKinds[k])[3]] += n;
  }
  const scale = 1 + Math.sqrt(actors.size + reactionCount + commentReactions);
  const signals = Object.fromEntries(
    Object.entries(channels).map(([k, n]) => [k, n / (n + scale)]),
  );
  const targets = {};
  for (const [role, people] of targetActors) {
    const values = {};
    for (const channels of people.values())
      for (const [key, n] of channels) values[key] = (values[key] ?? 0) + n / (1 + n);
    targets[role] = Object.fromEntries(
      Object.entries(values).map(([k, n]) => [k, n / (n + 1 + Math.sqrt(people.size))]),
    );
  }
  const record = (row) => ({
    preview: row.preview ?? '',
    id: row.id,
    actor: row.actor,
    login: row.login,
    at: row.at,
    updated: row.updated,
    kinds: row.kinds,
    owner: row.owner,
    reactions: row.reactions,
    attachments: row.attachments ?? 0,
    replies: (row.replies ?? []).filter((id) => state.comments[id] && !state.comments[id].bot),
    tasks: row.tasks,
    targets: row.targets ?? [],
  });
  const resources = [];
  for (const item of knowledge.values()) {
    const i = resources.findIndex((v) => newer(item.row, v.row));
    if (i >= 0) resources.splice(i, 0, item);
    else if (resources.length < conversationPreviewRows) resources.push(item);
    if (resources.length > conversationPreviewRows) resources.pop();
  }
  return {
    issue: state.issue,
    asOf: date,
    visitors: visitors.size,
    comments: rows.length,
    reactionCount,
    commentReactions,
    ownerReplies,
    signals,
    reactionBreakdown,
    replyCount,
    mentionCount,
    attachmentCount,
    tasks,
    structure,
    targets,
    audience: summarizeAudience(state.audience),
    giftSources,
    knowledgeCount: knowledge.size,
    relationshipCount: relations.size,
    reactors: reactors.size,
    reactionRelationships: reactionRelations.size,
    issueReactions: state.reactions,
    reactionIdentityCoverage:
      reactionCount + commentReactions
        ? ((100 * identifiedReactions) / (reactionCount + commentReactions)).toFixed(1) + '%'
        : '—',
    counts: Object.fromEntries(counts),
    repositories: Object.fromEntries(repositories),
    inventory: Object.fromEntries(
      [...inventory].map(([k, g]) => [
        k,
        {
          count: g.count,
          visitors: g.actors.size,
          weight: g.recent,
          first: g.first,
          last: g.last,
          source: g.source,
          sourceActor: g.sourceActor,
        },
      ]),
    ),
    recent: recent.map(record),
    knowledge: resources.map(({ row, ...r }) => ({ ...r, comment: row.id })),
    latest: latest ? record(latest) : null,
  };
}
