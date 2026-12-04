import {fetchSupplementalRepositories} from './profile-source-client.mjs';

export async function collectRepositoryInventory(client,username){
 const {fetchRepositoryIndex,fetchJson}=client;
const repos = await fetchRepositoryIndex();
const exclude = new Set([username, `${username}.github.io`]);

const supplementalTask = fetchSupplementalRepositories(repos,username,fetchJson);

const snapshotRows = repos
  .filter(repo => !repo.private && !exclude.has(repo.name))
  .map(repo => ({
    name: repo.name,
    full_name: repo.full_name,
    fork: Boolean(repo.fork),
    archived: Boolean(repo.archived),
    visibility: repo.visibility || (repo.private ? 'private' : 'public'),
    description: repo.description || '',
    topics: [...(repo.topics || [])].sort(),
    language: repo.language || '',
    stars: Number(repo.stargazers_count || 0),
    forks: Number(repo.forks_count || 0),
    created_at: repo.created_at || '',
    pushed_at: repo.pushed_at || '',
    updated_at: repo.updated_at || ''
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const sourceSnapshotRows = snapshotRows
  .filter(repo => !repo.fork && !repo.archived)
  .sort((a, b) =>
    new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) ||
    a.name.localeCompare(b.name)
  );

const releaseTask = Promise.all(
  sourceSnapshotRows.map(repo =>
    fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/releases?per_page=3`
    ).then(items => items
      .filter(release => !release.draft)
      .map(release => ({
        repo: repo.name,
        tag: release.tag_name || '',
        name: release.name || release.tag_name || 'Release',
        url: release.html_url || '',
        published_at: release.published_at || release.created_at || '',
        prerelease: Boolean(release.prerelease)
      }))
    )
  )
);

const [supplementalRepositories,releaseLists] = await Promise.all([supplementalTask,releaseTask]);

const releaseSnapshot = releaseLists
  .flat()
  .sort((a, b) =>
    new Date(b.published_at || 0) - new Date(a.published_at || 0) ||
    a.repo.localeCompare(b.repo) ||
    a.tag.localeCompare(b.tag)
  );

const allReleases = releaseSnapshot;
return {repos,exclude,snapshotRows,supplementalRepositories,releaseSnapshot,allReleases};
}
export async function collectRepositoryDetails(client,username,{repos,exclude}){
 const {fetchJson}=client;
const sourceBase = repos
  .filter(repo => !repo.private && !repo.fork && !repo.archived && !exclude.has(repo.name));

const sourceRepos = (await Promise.all(
  sourceBase.map(repo =>
    fetchJson(`https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}`)
      .catch(() => repo)
  )
))
  .filter(repo => !repo.private && !repo.fork && !repo.archived && !exclude.has(repo.name))
  .sort((a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0));

const languageMaps = await Promise.all(
  sourceRepos.map(repo =>
    fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/languages`
    ).catch(() => ({}))
  )
);

return {sourceRepos,languageMaps};
}
