import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAtomic } from '../../core/storage.ts';
import { byKind, reactionKinds } from './semantics.mjs';
import { recentComments, normalize } from './comments.mjs';
import { endpoint, readApi, pages } from './github.mjs';
import { reconcileReactionDetails } from './reactions.mjs';
import { reconcileAudience } from './audience.mjs';

export { classifyTrace, interactionCatalog, giftKinds, reactionLabels } from './semantics.mjs';
export { summarizeTraces } from './summary.mjs';
export { reconcileReactionDetails } from './reactions.mjs';
export { normalizeAudienceEvents, reconcileAudience, summarizeAudience } from './audience.mjs';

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
    const previousComment = next.comments[c.id];
    if (previousComment?.updated > c.updated_at) continue;
    if (
      previousComment?.updated === c.updated_at &&
      previousComment.bot === true &&
      c.user.type === 'Bot'
    ) continue;
    if (
      previousComment?.updated === c.updated_at &&
      Object.hasOwn(previousComment, 'preview') &&
      previousComment.login === c.user.login &&
      previousComment.actor === c.user.id &&
      previousComment.owner === (c.user.login === issue.user.login) &&
      Object.keys(reactionKinds).every((k) => previousComment.reactions?.[k] === (c.reactions?.[k] ?? 0))
    ) continue;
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
  await writeAtomic(path.join(ROOT, stateFile), after + '\n');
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
    await writeAtomic(path.join(root, stateFile), JSON.stringify(emptyState(issue)) + '\n');
  }
}
