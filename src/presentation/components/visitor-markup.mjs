import { msg, esc } from '../svg/primitives.mjs';
import { picture } from '../readme/markup.mjs';
import { interactionCatalog, reactionLabels, subtitle } from '../../domain/visitor/state.mjs';

const byKind = new Map(interactionCatalog.map((c) => [c[0], c]));
const label = (l, k) => {
  const c = byKind.get(k);
  return c ? msg(l, c[2]) : k;
};
const reactions = (values) =>
  Object.entries(reactionLabels)
    .filter(([k]) => (values[k] ?? 0) > 0)
    .map(([k, v]) => v[0] + ' ' + values[k])
    .join(' · ');
const invitations = [
  ['food', "text.feed"],
  ['toy', "text.play"],
  ['keepsake', "text.gift"],
  ['affection', "text.pet"],
  ['book', "text.share"],
];
export function traceFeedback(world) {
  const w = world.worlds[0],
    out = {};
  const update = (source, kind, status) => {
    if (!source) return;
    const byKind = (out[source] ??= {});
    const ranks = { placed: 0, visited: 1, worn: 2, consumed: 2 };
    if (!byKind[kind] || ranks[status] > ranks[byKind[kind]]) byKind[kind] = status;
  };
  for (const r of w.resources ?? []) update(r.source, r.kind, 'placed');
  for (const rows of Object.values(w.resourceHistory?.next ?? {}))
    for (const r of Object.values(rows)) update(r.source, r.kind, 'visited');
  for (const [key, r] of Object.entries(w.resourceStock?.next ?? {}))
    update(Number(key.split(':')[1]), 'food', 'consumed');
  for (const r of w.giftedWardrobe ?? []) update(r.source, r.kind, 'worn');
  return out;
}
export function traceEntries(l, s) {
  const L = (key, params) => msg(l, key, params),
    count = L("trace.comments", { count: s.comments });
  const out = [
    {
      key: 'intro',
      title: L("text.living-traces"),
      description: msg(l, subtitle),
      count,
      reactions: reactions(s.issueReactions),
      action: L("text.leave-a-comment"),
      invitations: invitations.map(([kind, key]) => ({ kind, label: L(key) })),
      inviteLabel: L("text.interact-through-comments"),
      empty: s.recent.length ? '' : L("text.leave-the-first-trace"),
    },
  ];
  for (const c of s.recent) {
    const kinds = c.kinds.filter((k) => k !== 'conversation'),
      gifts = kinds.filter((k) => byKind.get(k)?.[3] === 'gift').map((k) => label(l, k)),
      topics = kinds.filter((k) => byKind.get(k)?.[3] !== 'gift').map((k) => label(l, k));
    const feedback = Object.entries(s.feedback?.[c.id] ?? {}).map(([kind, status]) => ({
      kind,
      label:
        label(l, kind) +
        ' · ' +
        {
          placed: L("text.placed"),
          visited: L("text.discovered"),
          worn: L("text.worn"),
          consumed: L("text.consumed"),
        }[status],
    }));
    const pendingGifts = kinds
      .filter((k) => byKind.get(k)?.[3] === 'gift' && !feedback.some((f) => f.kind === k))
      .map((k) => label(l, k));
    const parts = [gifts.length ? L("text.gift.97b4f9ad") + gifts.join(' / ') : '', ...topics].filter(
      Boolean,
    );
    const summary = parts.length ? parts.join(' · ') : L("text.joined-the-conversation");
    const related = [
      c.attachments ? L("trace.attachments", { count: c.attachments }) : '',
      c.tasks?.total
        ? L("trace.tasks", c.tasks)
        : '',
      c.replies?.length ? L("text.reply-to") + c.replies.map((id) => '#' + id).join(', ') : '',
    ].filter(Boolean);
    out.push({
      key: 'comment-' + c.id,
      id: c.id,
      actor: c.actor,
      login: c.login ?? L("text.visitor"),
      profile: c.login ? 'https://github.com/' + encodeURIComponent(c.login) : '',
      owner: c.owner ? L("text.author") : '',
      date: c.at.slice(0, 10) + (c.updated !== c.at ? L("text.edited") : ''),
      summary: c.preview || [summary, ...related].join(' · '),
      context: c.preview
        ? [
            pendingGifts.length ? L("text.gift.97b4f9ad") + pendingGifts.join(' / ') : '',
            ...topics,
            ...related,
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
      feedback,
      feedbackLabel: L("text.simulated"),
      reactions: reactions(c.reactions),
      action: L("text.reply"),
    });
  }
  if (s.comments > s.recent.length)
    out.push({ key: 'more', action: L("text.view-all-comments") });
  return out;
}
// Shared semantic tile partition. HTML percentages and SVG coordinates
// are generated from the same rows; only explicit controls have links.
export function traceBands(e) {
  const key = e.key;
  const band = (name, tiles) => ({
    name,
    tiles: tiles.map(([suffix, width, action]) => ({
      key: key + '-' + name + (suffix ? '-' + suffix : ''),
      width,
      action,
    })),
  });
  const full = (name) => band(name, [['', 100, null]]);
  const right = (name, action, width) =>
    band(name, [
      ['context', 96 - width, null],
      ['action', width, action],
      ['edge', 4, null],
    ]);
  if (key === 'intro')
    return [full('heading'), right('toolbar', 'compose', 36), full('invitations')];
  if (key === 'more') return [right('footer', 'all', 36)];
  return [
    band('author', [
      ['rail', 13, null],
      ['identity', 63, e.profile ? 'profile' : null],
      ['date', 24, null],
    ]),
    full('message'),
    right('response', 'reply', 20),
  ];
}
export function livingTracesSection(l, I, s) {
  const url = I.profileUrl + '/' + I.login + '/issues/' + s.issue;
  const entries = traceEntries(l, s),
    slices = [];
  for (const e of entries)
    for (const band of traceBands(e))
      for (const tile of band.tiles) {
        let alt = '',
          href = '';
        if (tile.action === 'compose') {
          alt = e.action;
          href = url + '#issue-comment-box';
        } else if (tile.action === 'all') {
          alt = e.action;
          href = url;
        } else if (tile.action === 'profile') {
          alt = '@' + e.login;
          href = e.profile;
        } else if (tile.action === 'reply') {
          alt = e.action;
          href = url + '#issuecomment-' + e.id;
        } else if (band.name === 'heading') alt = [e.title, e.description].join(' · ');
        else if (band.name === 'invitations')
          alt = [e.inviteLabel, ...e.invitations.map((v) => v.label), e.empty]
            .filter(Boolean)
            .join(' · ');
        else if (band.name === 'toolbar' && tile.key.endsWith('-context'))
          alt = [e.count, e.reactions].filter(Boolean).join(' · ');
        else if (band.name === 'author' && tile.key.endsWith('-date')) alt = e.date;
        else if (band.name === 'author' && tile.key.endsWith('-identity')) alt = e.login;
        else if (band.name === 'message') alt = e.summary;
        else if (band.name === 'response' && tile.key.endsWith('-context'))
          alt = [
            e.context,
            e.reactions,
            e.feedback.length
              ? e.feedbackLabel + ': ' + e.feedback.map((v) => v.label).join(' · ')
              : '',
          ]
            .filter(Boolean)
            .join(' · ');
        slices.push(
          picture('living-traces-card-' + tile.key + '-' + l, alt, href, {
            inline: true,
            width: tile.width + '%',
          }),
        );
      }
  return '<p id="living-traces" align="center">' + slices.join('') + '</p>';
}

export function colonyLife(world, summary) {
  const w = world.worlds[0],
    feedback = traceFeedback(world),
    statusOrder = ['placed', 'visited', 'worn', 'consumed'];
  const giftRows = [];
  for (const [kind] of interactionCatalog) {
    const entry = summary.inventory?.[kind];
    if (!entry?.count) continue;
    const counts = Object.fromEntries(statusOrder.map((k) => [k, 0]));
    let recorded = 0;
    for (const byKind of Object.values(feedback)) {
      const status = byKind[kind];
      if (status && Object.hasOwn(counts, status)) {
        counts[status]++;
        recorded++;
      }
    }
    // Only existing recognized gift records are counted; the unrecorded
    // remainder is an intention rather than a claimed completed action.
    giftRows.push({
      kind,
      count: entry.count,
      status: counts,
      pending: Math.max(0, entry.count - recorded),
    });
  }
  const memory = w.memory?.next?.individual ?? {};
  const relationships = Array.isArray(w.relationships)
    ? w.relationships.length
    : Object.keys(w.relationships ?? {}).length;
  const verbs = {};
  for (const e of w.resourceActions ?? []) verbs[e.verb] = (verbs[e.verb] ?? 0) + 1;
  return {
    date: world.model.activity.asOf,
    population: w.population,
    places: w.visitedSurfaces,
    encounters: w.encounters?.length ?? 0,
    relationships,
    learned: Object.values(memory).filter((v) => Object.keys(v).length).length,
    gifts: giftRows,
    verbs,
    visitors: summary.visitors,
    comments: summary.comments,
    reactions: summary.reactionCount + summary.commentReactions,
  };
}
