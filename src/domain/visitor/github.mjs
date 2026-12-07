import { createProfileSourceClient } from '../../sources/client.mjs';

let client;
let credential;

export function endpoint(repo, issue) {
  return 'https://api.github.com/repos/' + repo + '/issues/' + issue;
}
export async function readApi(url, token) {
  if (!client || credential !== token) {
    client = createProfileSourceClient({
      username: process.env.GITHUB_REPOSITORY_OWNER || new URL(url).pathname.split('/')[2],
      token,
    });
    credential = token;
  }
  const r = await client.request(
    url,
    {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    },
    { timeoutMs: 20000, label: 'Living Traces GitHub API' },
  );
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
