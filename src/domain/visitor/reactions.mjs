import { reactionKinds } from './semantics.mjs';
import { recentComments } from './comments.mjs';
import { reactionTotal, matchReactionDetails } from './reaction-counts.mjs';
import { pages } from './github.mjs';

export async function reconcileReactionDetails(
  state,
  issueUrl,
  token,
  eventName,
  now = Date.now(),
  fetchPages = pages,
) {
  const details = { ...state.reactionDetails },
    comments = Object.values(state.comments).filter(
      (c) => !c.bot && reactionTotal(c.reactions) > 0,
    );
  const targets = new Map([
    ['issue', state.reactions],
    ...comments.map((c) => [String(c.id), c.reactions]),
  ]);
  for (const key of Object.keys(details))
    if (
      !targets.has(key) ||
      !reactionTotal(targets.get(key)) ||
      !matchReactionDetails(details[key], targets.get(key))
    )
      delete details[key];
  const selected = new Set();
  if (reactionTotal(state.reactions)) selected.add('issue');
  const recent = recentComments(comments);
  for (const c of recent) selected.add(String(c.id));
  let cursor = state.reactionDetailCursor ?? null;
  if (eventName === 'schedule') {
    let next = null,
      first = null;
    for (const c of comments) {
      if (selected.has(String(c.id))) continue;
      if (first === null || c.id < first) first = c.id;
      if (c.id > (cursor ?? 0) && (next === null || c.id < next)) next = c.id;
    }
    const target = next ?? first;
    if (target !== null) {
      selected.add(String(target));
      cursor = target;
    } else cursor = null;
  }
  const requests = await Promise.allSettled(
    [...selected]
      .filter(
        (key) =>
          eventName !== 'issue_comment' || !matchReactionDetails(details[key], targets.get(key)),
      )
      .map(async (key) => {
        const url =
          key === 'issue'
            ? issueUrl + '/reactions'
            : issueUrl.replace(/\/\d+$/, '') + '/comments/' + key + '/reactions';
        const observed = await fetchPages(url + '?per_page=100', token);
        const records = observed
          .filter((r) => r.user && reactionKinds[r.content])
          .map((r) => ({
            id: r.id,
            actor: r.user.id,
            bot: r.user.type === 'Bot',
            kind: r.content,
            at: r.created_at,
          }))
          .sort((a, b) => a.id - b.id);
        if (matchReactionDetails(records, targets.get(key))) details[key] = records;
        else delete details[key];
      }),
  );
  for (const r of requests)
    if (r.status === 'rejected')
      console.warn('::warning::Reaction target deferred: ' + r.reason.message);
  return { ...state, reactionDetails: details, reactionDetailCursor: cursor };
}
