export function endpoint(repo, issue) {
  return 'https://api.github.com/repos/' + repo + '/issues/' + issue;
}
export async function readApi(url, token) {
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
export async function pages(url, token) {
  const result = [];
  while (url) {
    const r = await readApi(url, token);
    result.push(...r.body);
    url = r.link?.match(/<([^>]+)>; rel="next"/)?.[1];
  }
  return result;
}
