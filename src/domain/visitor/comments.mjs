import { classifyTrace, commentExcerpt, reactionKinds } from './semantics.mjs';

export const conversationPreviewRows = 5;

export function recentComments(comments) {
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
export const normalize = (comment, owner) =>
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
