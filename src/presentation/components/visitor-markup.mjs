import { T, esc } from '../svg/primitives.mjs';
import { picture, nativeArt, semanticLink, semanticItem, inlineFields } from '../readme/markup.mjs';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';
import { interactionCatalog, reactionLabels, subtitle } from '../../domain/visitor/state.mjs';
const t = (l, en, zh) => T(l, en, zh);
const byKind = new Map(interactionCatalog.map((c) => [c[0], c]));
const label = (l, k) => {
  const c = byKind.get(k);
  return c ? c[2].split(' / ')[l === 'en' ? 0 : 1] : k;
};
const reactions = (values) =>
  Object.entries(reactionLabels)
    .filter(([k]) => (values[k] ?? 0) > 0)
    .map(([k, v]) => v[0] + ' ' + values[k])
    .join(' · ');
const invitations = [
  ['food', 'Feed', '投喂'],
  ['toy', 'Play', '玩耍'],
  ['keepsake', 'Gift', '赠礼'],
  ['affection', 'Pet', '摸摸'],
  ['book', 'Share', '分享'],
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
  const L = (a, b) => t(l, a, b),
    count = L(
      s.comments + ' ' + (s.comments === 1 ? 'comment' : 'comments'),
      s.comments + ' 条留言',
    );
  const out = [
    {
      key: 'intro',
      title: L('Living Traces', '生命印记'),
      description: subtitle[l],
      count,
      reactions: reactions(s.issueReactions),
      action: L('Leave a comment', '留下留言'),
      invitations: invitations.map(([kind, en, zh]) => ({ kind, label: L(en, zh) })),
      inviteLabel: L('Comment to interact', '留言即可互动'),
      empty: s.recent.length ? '' : L('Be the first to leave a trace.', '欢迎留下第一份印记。'),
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
          placed: L('placed', '已放置'),
          visited: L('discovered', '已发现'),
          worn: L('worn', '已穿戴'),
          consumed: L('consumed', '已消耗'),
        }[status],
    }));
    const pendingGifts = kinds
      .filter((k) => byKind.get(k)?.[3] === 'gift' && !feedback.some((f) => f.kind === k))
      .map((k) => label(l, k));
    const parts = [gifts.length ? L('Gift: ', '赠礼：') + gifts.join(' / ') : '', ...topics].filter(
      Boolean,
    );
    const summary = parts.length ? parts.join(' · ') : L('Joined the conversation', '参与交流');
    const related = [
      c.attachments ? L(c.attachments + ' attachment(s)', c.attachments + ' 个附件') : '',
      c.tasks?.total
        ? L(
            c.tasks.done + '/' + c.tasks.total + ' tasks',
            c.tasks.done + '/' + c.tasks.total + ' 项完成',
          )
        : '',
      c.replies?.length ? L('Reply to ', '回复 ') + c.replies.map((id) => '#' + id).join(', ') : '',
    ].filter(Boolean);
    out.push({
      key: 'comment-' + c.id,
      id: c.id,
      actor: c.actor,
      login: c.login ?? L('Visitor', '访客'),
      profile: c.login ? 'https://github.com/' + encodeURIComponent(c.login) : '',
      owner: c.owner ? L('Author', '作者') : '',
      date: c.at.slice(0, 10) + (c.updated !== c.at ? L(' · edited', ' · 已编辑') : ''),
      summary: c.preview || [summary, ...related].join(' · '),
      context: c.preview
        ? [
            pendingGifts.length ? L('Gift: ', '赠礼：') + pendingGifts.join(' / ') : '',
            ...topics,
            ...related,
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
      feedback,
      feedbackLabel: L('Simulated', '模拟'),
      reactions: reactions(c.reactions),
      action: L('Reply ↗', '回复 ↗'),
    });
  }
  if (s.comments > s.recent.length)
    out.push({ key: 'more', action: L('View all comments ↗', '查看全部留言 ↗') });
  return out;
}
// A single image owns the scene; native links retain independent destinations.
export function traceControls(l, I, s) {
  const url = I.profileUrl + '/' + I.login + '/issues/' + s.issue;
  const entries = traceEntries(l, s);
  const controls = [
    inlineFields([
      semanticLink(
        nativeArt('living-traces-comment-' + l, entries[0].action, null, PROFILE_NATIVE_LAYOUT.brandRail.height),
        url + '#issue-comment-box',
      ),
      semanticItem('link-external', t(l, 'View discussion', '查看讨论'), url),
    ]),
  ];
  for (const e of entries) {
    if (e.id == null) continue;
    const identity = e.profile
      ? semanticItem('person', '@' + e.login, e.profile)
      : esc(e.login);
    const response = semanticItem('comment', e.action, url + '#issuecomment-' + e.id);
    const feedback = e.feedback.length
      ? esc(e.feedbackLabel + ': ' + e.feedback.map((v) => v.label).join(' · '))
      : '';
    controls.push(inlineFields([identity, response, feedback]));
  }
  return '<p id="living-traces-controls" align="right">' + controls.join('<br>') + '</p>';
}

export function livingTracesSection(l, I, s) {
  const entries = traceEntries(l, s);
  const intro = entries[0];
  const alt = [
    intro.title, intro.description, intro.count, intro.reactions, intro.inviteLabel,
    ...intro.invitations.map((v) => v.label), intro.empty,
    ...entries.filter((e) => e.id != null).flatMap((e) => [
      e.login, e.date, e.summary, e.context, e.reactions,
    ]),
  ].filter(Boolean).join(' · ');
  return '<table id="living-traces" align="center" width="100%"><tbody><tr><td width="100%">\n' +
    '<p align="center">' + picture('living-traces-card-' + l, alt, '', { inline: true }) +
    '</p>\n' + traceControls(l, I, s) + '\n</td></tr></tbody></table>';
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
