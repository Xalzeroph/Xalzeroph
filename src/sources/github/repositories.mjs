import { fetchSupplementalRepositories } from '../client.mjs';
export async function collectRepositoryInventory(client, username) {
  const { fetchRepositoryIndex, fetchJson } = client;
  const repos = await fetchRepositoryIndex();
  // Profile presentation and account-level automation are infrastructure,
  // not original research projects. Share this partition with every collector.
  const exclude = new Set([username.toLowerCase(), `${username.toLowerCase()}.github.io`, '.github']);

  const supplementalTask = fetchSupplementalRepositories(repos, exclude, fetchJson);

  const snapshotRows = repos
    .filter((repo) => !repo.private && !exclude.has(repo.name.toLowerCase()))
    .map((repo) => ({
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
      updated_at: repo.updated_at || '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const sourceSnapshotRows = snapshotRows
    .filter((repo) => !repo.fork && !repo.archived)
    .sort(
      (a, b) =>
        new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) || a.name.localeCompare(b.name),
    );

  const releaseTask = Promise.all(
    sourceSnapshotRows.map((repo) =>
      fetchJson(
        `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/releases?per_page=3`,
      ).then((items) =>
        items
          .filter((release) => !release.draft)
          .map((release) => ({
            repo: repo.name,
            tag: release.tag_name || '',
            name: release.name || release.tag_name || 'Release',
            url: release.html_url || '',
            published_at: release.published_at || release.created_at || '',
            prerelease: Boolean(release.prerelease),
          })),
      ),
    ),
  );

  const [supplementalRepositories, releaseLists] = await Promise.all([
    supplementalTask,
    releaseTask,
  ]);

  const releaseSnapshot = releaseLists
    .flat()
    .sort(
      (a, b) =>
        new Date(b.published_at || 0) - new Date(a.published_at || 0) ||
        a.repo.localeCompare(b.repo) ||
        a.tag.localeCompare(b.tag),
    );

  const allReleases = releaseSnapshot;
  return { repos, exclude, snapshotRows, supplementalRepositories, releaseSnapshot, allReleases };
}
export async function collectRepositoryDetails(client, username, { repos, exclude }) {
  const { fetchJson } = client;
  const sourceBase = repos.filter(
    (repo) => !repo.private && !repo.fork && !repo.archived && !exclude.has(repo.name.toLowerCase()),
  );

  // Pipeline each repository independently; a slow detail no longer delays
  // language acquisition for every other repository.
  const entries = (
    await Promise.all(
      sourceBase.map(async (repo) => {
        const base = `https://api.github.com/repos/${encodeURIComponent(username)}/`;
        const detail = await fetchJson(base + encodeURIComponent(repo.name)).catch(() => repo);
        if (detail.private || detail.fork || detail.archived || exclude.has(detail.name.toLowerCase()))
          return null;
        const languages = await fetchJson(
          base + encodeURIComponent(detail.name) + '/languages',
        ).catch(() => ({}));
        return { detail, languages };
      }),
    )
  )
    .filter(Boolean)
    .sort((a, b) => new Date(b.detail.pushed_at || 0) - new Date(a.detail.pushed_at || 0));
  return {
    sourceRepos: entries.map((v) => v.detail),
    languageMaps: entries.map((v) => v.languages),
  };
}
