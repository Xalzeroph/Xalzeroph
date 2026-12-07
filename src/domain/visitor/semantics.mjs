import { PROFILE_SECTIONS } from '../profile/sections.ts';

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
export const reactionKinds = {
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
export const byKind = new Map(catalog.map((c) => [c[0], c]));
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
  const tokens = new Set(plain.split(/\s+/));
  return residentNames
    .filter(({ id, en, zh }) =>
      [id, en, zh].some((name) => {
        name = name.toLowerCase();
        return (
          plain.includes(name + ' frog') ||
          plain.includes(name + ' milky frog') ||
          plain.includes(name + '奶蛙') ||
          plain.includes(name + ' 奶蛙') ||
          tokens.has('frog:' + name)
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
export function commentExcerpt(body) {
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
