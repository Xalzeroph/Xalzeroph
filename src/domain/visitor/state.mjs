import { PROFILE_SECTIONS } from '../profile/sections.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from '../../core/hash.ts';
// GitHub is the durable source of truth. No copied comment bodies, shell
// interpolation, visitor execution, per-visitor render, or second writer.
export const MARKER = '<!-- living-traces -->';
export const title = 'Living Traces';
export const subtitle = {
  en: 'Explore a living colony of Milky Frogs, shaped by the traces of my work and explorations, and evolving with every trace you leave.',
  zh: '探索由我的实践与探索印记塑造的奶蛙群落，让你留下的每一份印记也成为它演化的一部分。',
};
const root = fileURLToPath(new URL('../../../', import.meta.url));
const stateFile = 'data/profile/living-traces.json';
const conversationPreviewRows = 5;
const catalog = [
  ['conversation', '💬', 'Conversation / 交流', 'social', null],
  [
    'greet',
    '👋',
    'Hello / 你好',
    'social',
    /\b(hi|hello|hey|welcome|bye|thanks|goodbye)\b|你好|哈喽|再见|谢谢|👋/iu,
  ],
  [
    'affection',
    '❤️',
    'Love / 喜爱',
    'social',
    /\b(love|hug|pet|pat|cuddle|comfort)\b|喜欢|爱心|摸摸|抱抱|安慰|[❤💛💚💙💜🤗]/iu,
  ],
  [
    'play',
    '⚽',
    'Play / 玩耍',
    'activity',
    /\b(play|chase|game|ball|tickle)\b|玩耍|一起玩|追逐|挠痒|[⚽🎾🎮🧸]/iu,
  ],
  [
    'celebrate',
    '🎉',
    'Celebrate / 庆祝',
    'activity',
    /\b(congratulations|congrats|celebrate|cheers)\b|恭喜|祝贺|庆祝|[🎉🥳🎊]/iu,
  ],
  [
    'explore',
    '🚀',
    'Explore / 探索',
    'explore',
    /\b(explore|discover|visit|adventure|wander)\b|探索|发现|冒险|[🚀🔭]/iu,
  ],
  [
    'observe',
    '👀',
    'Observe / 观察',
    'explore',
    /\b(observe|watch|look|curious|think)\b|观察|好奇|看看|👀/iu,
  ],
  [
    'rest',
    '🌙',
    'Rest / 休息',
    'rest',
    /\b(rest|sleep|relax|clean|wash)\b|休息|睡觉|放松|清洁|[🌙💤]/iu,
  ],
  [
    'food',
    '🍓',
    'Food / 食物',
    'gift',
    /\b(feed|food|strawberr(?:y|ies)|berries|berry|fruit|apple|banana|water|drink|cake)\b|投喂|喂食|草莓|水果|喝水|蛋糕|[🍓🍎🍌🍒🍉🍇🥕🍰💧]/iu,
  ],
  [
    'plant',
    '🌻',
    'Plants / 花草',
    'gift',
    /\b(flower|sunflower|rose|plant|seed|garden|tree)\b|花朵|向日葵|玫瑰|种子|植物|花园|[🌻🌷🌹🌱🌸🪴🌿]/iu,
  ],
  ['toy', '🧸', 'Toys / 玩具', 'gift', /\b(toy|teddy|ball|puzzle)\b|玩具|玩偶|球|[🧸⚽🎾🧩]/iu],
  [
    'book',
    '📚',
    'Books / 书籍',
    'gift',
    /\b(book|paper|research|article|library|read)\b|论文|书籍|阅读|研究|[📚📖📄]/iu,
  ],
  [
    'clothing',
    '🎩',
    'Clothing / 服饰',
    'gift',
    /\b(hat|scarf|shirt|clothes|costume|outfit)\b|帽子|围巾|衣服|服饰|[🎩🧢🧣👕]/iu,
  ],
  [
    'facility',
    '🏡',
    'Habitat / 建设',
    'gift',
    /\b(bench|bridge|house|shelter|build|pond)\b|长椅|桥|房子|建造|池塘|[🏡🪑🌉]/iu,
  ],
  [
    'keepsake',
    '⭐',
    'Keepsake / 纪念',
    'gift',
    /\b(gift|keepsake|star|trophy|souvenir|present)\b|礼物|纪念|星星|奖杯|[⭐🎁🏆]/iu,
  ],
  [
    'knowledge',
    '💡',
    'Ideas / 分享',
    'explore',
    /\b(idea|suggest|recommend|project|repository|paper|research|github)\b|想法|建议|推荐|项目|论文|https?:\/\//iu,
  ],
];
const reactionKinds = {
  '+1': 'greet',
  heart: 'affection',
  laugh: 'play',
  hooray: 'celebrate',
  rocket: 'explore',
  eyes: 'observe',
  confused: 'conversation',
  '-1': 'conversation',
};
export const reactionLabels = {
  '+1': ['👍', 'Thumbs up', '赞同'],
  '-1': ['👎', 'Thumbs down', '不赞同'],
  laugh: ['😄', 'Laugh', '笑容'],
  hooray: ['🎉', 'Hooray', '庆祝'],
  confused: ['😕', 'Confused', '疑惑'],
  heart: ['❤️', 'Heart', '喜爱'],
  rocket: ['🚀', 'Rocket', '探索'],
  eyes: ['👀', 'Eyes', '关注'],
};
const byKind = new Map(catalog.map((c) => [c[0], c]));
export const interactionCatalog = catalog;
export const giftKinds = catalog.filter((c) => c[3] === 'gift');
const clean = (body) =>
  String(body ?? '')
    .normalize('NFKC')
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|^\s*>.*$/gm, ' ')
    .replace(/`[^`]*`/g, ' ');
const giftIntent =
  /\b(give|gift|send|bring|offer|feed|for you|here(?:'s| is)|take this|present)\b|送给|送你|送奶蛙|赠送|投喂|喂食|给你|给奶蛙|请收下/iu;
const negation =
  /\b(?:no|not|never|don't|do not|cannot|can't|won't|without)\b|不要|别|不送|不想|禁止|没送/iu;
const emojiOnly = /^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u;
function resources(body) {
  const found = new Map();
  for (const m of body.matchAll(/https?:\/\/[^\s<>"')\]]+/giu)) {
    let u;
    try {
      u = new URL(m[0]);
    } catch {
      continue;
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, ''),
      p = u.pathname.split('/').filter(Boolean);
    let key, url;
    if (
      host === 'github.com' &&
      p[0] !== 'user-attachments' &&
      p.length >= 2 &&
      p.slice(0, 2).every((v) => /^[\w.-]+$/.test(v))
    ) {
      key = p.slice(0, 2).join('/');
      url = 'https://github.com/' + key;
    } else if (host === 'huggingface.co' && p.length >= 2) {
      const parts = p.slice(0, ['datasets', 'spaces'].includes(p[0]) ? 3 : 2);
      if (parts.length < 2 || !parts.every((v) => /^[\w.-]+$/.test(v))) continue;
      key = parts.join('/');
      url = 'https://huggingface.co/' + key;
    } else if (host === 'arxiv.org' && ['abs', 'pdf'].includes(p[0]) && p.length >= 2) {
      key = p
        .slice(1)
        .join('/')
        .replace(/\.pdf$/, '');
      if (!/^[\w./-]+$/.test(key)) continue;
      url = 'https://arxiv.org/abs/' + key;
    } else if (host === 'doi.org' && /^10\.\d{4,9}\/.+/.test(p.join('/'))) {
      key = p.join('/');
      url = 'https://doi.org/' + key;
    } else continue;
    found.set(url, { type: host, label: key, url });
  }
  return [...found.values()];
}
const residentNames = [{ id: 'cosmos', en: 'Cosmos', zh: '主图' }, ...PROFILE_SECTIONS];
function targetRoles(body) {
  const plain = body.toLowerCase();
  return residentNames
    .filter(({ id, en, zh }) =>
      [id, en, zh].some((name) => {
        name = name.toLowerCase();
        return (
          plain.includes(name + ' frog') ||
          plain.includes(name + ' milky frog') ||
          plain.includes(name + '奶蛙') ||
          plain.includes(name + ' 奶蛙') ||
          plain.split(/\s+/).includes('frog:' + name)
        );
      }),
    )
    .map((v) => v.id);
}
function markdownFeatures(body) {
  const lines = String(body ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  let fence = null,
    code = 0,
    math = 0,
    tables = 0,
    quotes = 0,
    headings = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      f = line.match(/^\s*(\x60{3,}|~{3,})/);
    if (f) {
      if (!fence) {
        fence = f[1][0];
        code++;
      } else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    if (/^\s*>/.test(line)) {
      quotes++;
      continue;
    }
    if (/^\s*#{1,6}\s/.test(line)) headings++;
    if (/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|[\s:|-]*$/.test(line) && i && lines[i - 1].includes('|'))
      tables++;
    math += (line.match(/(?<!\\)\$\$|(?<!\\)\\\[|(?<!\\)\\\(/g) ?? []).length;
  }
  return { code, math, tables, quotes, headings };
}
export function classifyTrace(body) {
  const words = clean(body),
    kinds = new Set(),
    links = resources(words);
  const tasks = { total: 0, done: 0 };
  for (const m of words.matchAll(/^\s*[-*+]\s+\[([ xX])\]\s+/gm)) {
    tasks.total++;
    tasks.done += Number(m[1].toLowerCase() === 'x');
  }
  const visible = words.replace(/!\[[^\]]*\]\([^)]+\)|https?:\/\/\S+/g, ' ');
  for (const clause of visible.split(/[.!?;。！？；\n]+/u)) {
    if (!clause.trim() || negation.test(clause)) continue;
    for (const c of catalog) {
      if (!c[4]?.test(clause)) continue;
      if (c[3] !== 'gift' || giftIntent.test(clause) || emojiOnly.test(clause.trim()))
        kinds.add(c[0]);
    }
  }
  if (links.length) kinds.add('knowledge');
  if (tasks.done) kinds.add('celebrate');
  if (!kinds.size) kinds.add('conversation');
  const mentions = [
    ...new Set(
      [...words.matchAll(/(?:^|[^\w@])@([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)/g)].map((m) =>
        m[1].toLowerCase(),
      ),
    ),
  ];
  const replies = [
    ...new Set([...String(body ?? '').matchAll(/#issuecomment-(\d+)/g)].map((m) => Number(m[1]))),
  ];
  const attachments = [
    ...words.matchAll(
      /!\[[^\]]*\]\([^)]+\)|https:\/\/(?:github\.com\/user-attachments\/assets\/|user-images\.githubusercontent\.com\/|private-user-images\.githubusercontent\.com\/)[^\s)]+/gi,
    ),
  ].length;
  return {
    kinds: [...kinds],
    repositories: links.filter((r) => r.type === 'github.com').map((r) => r.label.toLowerCase()),
    links,
    mentions,
    replies,
    attachments,
    tasks,
    targets: targetRoles(
      visible
        .split(/[.!?;。！？；\n]+/u)
        .filter((c) => !negation.test(c))
        .join(' '),
    ),
    structure: markdownFeatures(body),
  };
}
function commentExcerpt(body) {
  const plain = String(body ?? '')
    .replace(/(?:\x60{3,}|~{3,})[\s\S]*?(?:\x60{3,}|~{3,})/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\s*(?:>|#{1,6}\s|[-*]\s)/gm, '')
    .replace(/[\x60*_~]/g, '')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const glyphs = Array.from(plain),
    limit = 240;
  return glyphs.length > limit
    ? glyphs
        .slice(0, limit - 1)
        .join('')
        .trimEnd() + '…'
    : plain;
}
function recentComments(comments) {
  const recent = [];
  for (const r of Object.values(comments)) {
    if (r.bot) continue;
    const i = recent.findIndex((v) => r.at > v.at || (r.at === v.at && r.id > v.id));
    if (i >= 0) recent.splice(i, 0, r);
    else if (recent.length < conversationPreviewRows) recent.push(r);
    if (recent.length > conversationPreviewRows) recent.pop();
  }
  return recent;
}
const normalize = (comment, owner) =>
  comment.user.type === 'Bot'
    ? { id: comment.id, bot: true, updated: comment.updated_at }
    : {
        id: comment.id,
        actor: comment.user.id,
        login: comment.user.login,
        owner: comment.user.login === owner,
        at: comment.created_at,
        updated: comment.updated_at,
        ...classifyTrace(comment.body),
        preview: commentExcerpt(comment.body),
        reactions: Object.fromEntries(
          Object.keys(reactionKinds).map((k) => [k, comment.reactions?.[k] ?? 0]),
        ),
      };
export const emptyState = (issue) => ({
  issue,
  comments: {},
  reactions: {},
  reactionDetails: {},
  cursor: null,
  reactionPage: 0,
  reactionDetailCursor: null,
  audience: {},
});
export async function readTraces(ROOT = root) {
  try {
    return JSON.parse(await fs.readFile(path.join(ROOT, stateFile), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return emptyState(null);
    throw e;
  }
}
export function mergeTraces(previous, comments, issue, { complete = false, deleted = null } = {}) {
  const next = {
    issue: previous.issue,
    comments: complete ? {} : { ...previous.comments },
    reactions: Object.fromEntries(
      Object.keys(reactionKinds).map((k) => [k, issue.reactions?.[k] ?? 0]),
    ),
    reactionDetails: { ...(previous.reactionDetails ?? {}) },
    cursor: previous.cursor,
    reactionPage: previous.reactionPage,
    reactionDetailCursor: previous.reactionDetailCursor ?? null,
    audience: previous.audience ?? {},
  };
  if (deleted !== null) delete next.comments[deleted];
  for (const c of comments) {
    if (!c.user) continue;
    if (next.comments[c.id]?.updated > c.updated_at) continue;
    next.comments[c.id] = normalize(c, issue.user.login);
    if (!next.cursor || c.updated_at > next.cursor) next.cursor = c.updated_at;
  }
  const visible = new Set(recentComments(next.comments).map((c) => c.id));
  for (const r of Object.values(next.comments))
    if (!visible.has(r.id) && Object.hasOwn(r, 'preview')) {
      const { preview, ...record } = r;
      next.comments[r.id] = record;
    }
  for (const key of Object.keys(next.reactionDetails))
    if (key !== 'issue' && !next.comments[key]) delete next.reactionDetails[key];
  return next;
}
const reactionTotal = (counts) =>
  Object.keys(reactionKinds).reduce((n, k) => n + (counts?.[k] ?? 0), 0);
const matchReactionDetails = (details, counts) => {
  if (!Array.isArray(details) || details.length !== reactionTotal(counts)) return false;
  const actual = {};
  for (const r of details) actual[r.kind] = (actual[r.kind] ?? 0) + 1;
  return Object.keys(reactionKinds).every((k) => (actual[k] ?? 0) === (counts?.[k] ?? 0));
};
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
function endpoint(repo, issue) {
  return 'https://api.github.com/repos/' + repo + '/issues/' + issue;
}
async function readApi(url, token) {
  const r = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error('Living Traces GitHub API ' + r.status + ' ' + r.statusText);
  return { body: await r.json(), link: r.headers.get('link') };
}
async function pages(url, token) {
  const result = [];
  while (url) {
    const r = await readApi(url, token);
    result.push(...r.body);
    url = r.link?.match(/<([^>]+)>; rel="next"/)?.[1];
  }
  return result;
}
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
  const recent = [];
  for (const c of comments) {
    const index = recent.findIndex((v) => c.at > v.at || (c.at === v.at && c.id > v.id));
    if (index >= 0) recent.splice(index, 0, c);
    else if (recent.length < conversationPreviewRows) recent.push(c);
    if (recent.length > conversationPreviewRows) recent.pop();
  }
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
export async function syncTraces(ROOT = root) {
  const state = await readTraces(ROOT),
    repo = process.env.GITHUB_REPOSITORY,
    token = process.env.GITHUB_TOKEN;
  if (!state.issue || !repo || !token) return false;
  const event = process.env.GITHUB_EVENT_PATH
    ? JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
    : {};
  const issueUrl = endpoint(repo, state.issue);
  const { body: issue } = await readApi(issueUrl, token);
  if (!issue.body?.startsWith(MARKER) || issue.pull_request) return false;
  const base = issueUrl + '/comments?per_page=100';
  // Inclusive cursor is deliberately revisited; merging by comment ID is idempotent.
  const since = state.cursor
    ? '&since=' + encodeURIComponent(new Date(Date.parse(state.cursor) - 1000).toISOString())
    : '';
  const scheduled = process.env.GITHUB_EVENT_NAME === 'schedule';
  let complete = !issue.comments || !state.cursor || (scheduled && state.reactionPage === 0);
  const changed = issue.comments ? await pages(complete ? base : base + since, token) : [];
  const deleted =
    event.action === 'deleted' && event.issue?.number === state.issue ? event.comment.id : null;
  let next = mergeTraces(state, changed, issue, { complete, deleted });
  // The authoritative count also detects missed deletions. Bots have
  // only an ID and timestamp in the snapshot, never an ecological effect.
  const knownCount = Object.keys(next.comments).length;
  if (knownCount !== issue.comments && !complete) {
    const all = await pages(base, token);
    next = mergeTraces(state, all, issue, { complete: true });
    complete = true;
  }
  // GitHub reaction changes need not change a comment's updated_at.
  // Poll the newest page and rotate over historical pages at the existing
  // schedule; comment-triggered updates remain proportional to the delta.
  if (process.env.GITHUB_EVENT_NAME === 'schedule' && issue.comments) {
    const pageCount = Math.ceil(issue.comments / 100),
      page = 1 + ((state.reactionPage ?? 0) % pageCount);
    if (!complete) {
      const observations = await Promise.all(
        [...new Set([pageCount, page])].map((p) => readApi(base + '&page=' + p, token)),
      );
      next = mergeTraces(
        next,
        observations.flatMap((v) => v.body),
        issue,
      );
    }
    next.reactionPage = page % pageCount;
  }
  // A deletion or an old-state refresh can expose a previously hidden row.
  const missing = recentComments(next.comments).filter((c) => !Object.hasOwn(c, 'preview'));
  if (missing.length) {
    const fresh = await Promise.allSettled(
      missing.map((c) => readApi(issueUrl.replace(/\/\d+$/, '') + '/comments/' + c.id, token)),
    );
    next = mergeTraces(
      next,
      fresh.filter((r) => r.status === 'fulfilled').map((r) => r.value.body),
      issue,
    );
  }
  // Failure to resolve identities does not discard the authoritative count
  // and comment update. Stale details are ignored by the matching predicate.
  try {
    next = await reconcileReactionDetails(next, issueUrl, token, process.env.GITHUB_EVENT_NAME);
  } catch (e) {
    console.warn('::warning::Reaction identity reconciliation deferred: ' + e.message);
  }
  if (process.env.GITHUB_EVENT_NAME !== 'issue_comment')
    next = await reconcileAudience(next, repo, token);
  const before = JSON.stringify(state),
    after = JSON.stringify(next);
  if (before === after) return false;
  await fs.writeFile(path.join(ROOT, stateFile), after + '\n');
  return true;
}

// The issue is one bilingual community, not two comment streams.
// Examples are ordinary comments understood by the existing classifier.
const issueInteractions = [
  ['food', 'Feed', '投喂', 'I give you a strawberry!', '送给奶蛙一颗草莓！'],
  ['plant', 'Grow', '种植', 'I bring you a sunflower.', '送给奶蛙一株向日葵。'],
  ['toy', 'Play', '玩耍', 'I give you a toy.', '送给奶蛙一个玩具。'],
  ['affection', 'Pet', '亲密互动', 'A hug for the little frogs!', '抱抱小奶蛙！'],
  ['clothing', 'Dress', '服饰', 'I give you a hat.', '送给奶蛙一顶帽子。'],
  ['facility', 'Build', '建设', 'I bring you a bench.', '送给奶蛙一张长椅。'],
  ['keepsake', 'Remember', '纪念', 'I give you a trophy.', '送给奶蛙一个奖杯。'],
  ['book', 'Share', '分享', 'I give you a book.', '送给奶蛙一本书籍。'],
];
export function issueBody(repo, issue = 1) {
  const base = 'https://raw.githubusercontent.com/' + repo + '/refs/heads/main/assets/atelier/';
  const root = 'https://github.com/' + repo,
    profile = 'https://github.com/' + repo.split('/')[0],
    compose = root + '/issues/' + issue + '#issue-comment-box';
  const sections = ['en', 'zh'].map((l) => {
    const L = (en, zh) => (l === 'en' ? en : zh);
    const rows = issueInteractions
      .map(([kind, en, zh, enExample, zhExample]) => {
        const label = byKind.get(kind);
        return '| ' + label[1] + ' **' + L(en, zh) + '** | ' + L(enExample, zhExample) + ' |';
      })
      .join('\n');
    const picture =
      '<picture><source media="(prefers-color-scheme: dark)" srcset="' +
      base +
      'living-traces-life-' +
      l +
      '-dark.svg"><img src="' +
      base +
      'living-traces-life-' +
      l +
      '-light.svg" width="100%" alt="' +
      L('Colony life — published simulation', '群落生活——已发布的模拟状态') +
      '"></picture>';
    return [
      '## ' + L('English', '中文'),
      subtitle[l],
      L(
        'This is a little meeting place for visitors, ideas and gifts. A greeting, a discovery or a conversation can become part of the colony.',
        '这里是访客、想法与礼物相遇的小天地。一句问候、一次发现或一段交流，都可以成为群落的一部分。',
      ),
      '**[' +
        L('Leave a comment', '留下留言') +
        '](' +
        compose +
        ')** · [' +
        L('Visit the colony', '回到奶蛙群落') +
        '](' +
        profile +
        ')',
      '### ' + L('Make yourself at home', '和奶蛙一起生活'),
      L(
        'Write naturally in the comments or leave a GitHub reaction. You can share your work, exchange ideas, or try any of these interactions:',
        '直接在评论区用自然语言交流，或留下 GitHub 表情回应即可。你可以分享自己的作品、交流想法，也可以尝试这些互动：',
      ),
      '| ' +
        L('Interaction', '互动方式') +
        ' | ' +
        L('Example comment', '留言示例') +
        ' |\n| :--- | :--- |\n' +
        rows,
      L(
        'A paper, repository, model or dataset link is welcome too. No commands or special syntax are needed.',
        '也欢迎分享论文、仓库、模型或数据集链接。无需命令或特殊语法。',
      ),
      '<details>\n<summary><strong>' +
        L('Colony life', '群落生活') +
        '</strong></summary>\n\n' +
        picture +
        '\n\n' +
        L(
          'The card reflects the latest published simulation. Gifts appear after they are recognized; discoveries, consumption and other effects are shown only when recorded.',
          '卡片反映最近一次已发布的模拟结果。系统识别到赠礼后才会展示物品，发现、消耗等反馈仅在有相应记录时出现。',
        ) +
        '\n\n</details>',
      L(
        'Comments and reactions are public GitHub interactions; the frogs and their activities are simulated. Changes reach the profile after its next successful update.',
        '留言和表情是真实公开的 GitHub 互动，奶蛙及其活动为模拟。变化将在主页下一次成功更新后呈现。',
      ),
    ].join('\n\n');
  });
  return MARKER + '\n\n[English](#english) · [中文](#中文)\n\n' + sections.join('\n\n---\n\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--sync') {
    let changed = false;
    try {
      changed = await syncTraces();
    } catch (e) {
      console.warn('::warning::Living Traces sync deferred: ' + e.message);
    }
    if (process.env.GITHUB_OUTPUT)
      await fs.appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
    console.log(JSON.stringify({ changed }));
  } else if (process.argv[2] === '--issue-body') console.log(issueBody(process.argv[3]));
  else if (process.argv[2] === '--issue-file')
    await fs.writeFile(process.argv[4], issueBody(process.argv[3]));
  else if (process.argv[2] === '--initialize') {
    const issue = Number(process.argv[3]);
    await fs.writeFile(path.join(root, stateFile), JSON.stringify(emptyState(issue)) + '\n');
  }
}
