import fs from 'node:fs/promises';
import { PROFILE_RENDER_CONTRACT } from '../presentation/visual-policy.mjs';
import { PROFILE_DATA_SCHEMA_VERSION } from '../presentation/composition-policy.mjs';
import { createProfileSourceClient } from '../sources/client.mjs';
import { readJson } from '../core/storage.ts';
import { collectGithubIdentity, collectGithubAchievements } from '../sources/github/identity.mjs';
import { collectGithubActivity } from '../sources/github/activity.mjs';
import {
  collectRepositoryInventory,
  collectRepositoryDetails,
} from '../sources/github/repositories.mjs';
import { collectPublications } from '../sources/publications.mjs';
import { collectWriting } from '../sources/feeds.mjs';
import { deriveSnapshotState, deriveProfileData } from '../domain/profile/snapshot.mjs';
// Collection composition root. A changed snapshot is the only trigger for
// expensive repository enrichment and derivation.
const STATE = new URL('../../.profile-state.json', import.meta.url);
const DATA = new URL('../../profile-data.json', import.meta.url);
const STATE_SCHEMA_VERSION = PROFILE_RENDER_CONTRACT;
const username = process.env.PROFILE_USERNAME || process.env.GITHUB_REPOSITORY_OWNER || '';
const token = process.env.GITHUB_TOKEN || '';
const forceRefresh = /^(1|true|yes)$/i.test(process.env.FORCE_PROFILE_REFRESH || '');
const client = createProfileSourceClient({ username, token });
const [previousProfileData, previousState] = await Promise.all([
  readJson(fs, DATA, {}),
  readJson(fs, STATE, {}),
]);
const identityTask = collectGithubIdentity(
  client,
  username,
  previousProfileData,
  process.env.PROFILE_ORCID,
);
const [identity, activity, repositories, publications, writing, githubAchievements] =
  await Promise.all([
    identityTask,
    collectGithubActivity(client, username, identityTask),
    collectRepositoryInventory(client, username),
    identityTask.then(({ orcidId }) => collectPublications(client, orcidId, previousProfileData)),
    identityTask.then(({ canonicalProfileWebsite }) =>
      collectWriting(client, canonicalProfileWebsite, previousProfileData),
    ),
    collectGithubAchievements(client, username, previousProfileData),
  ]);
const profileAuthority = {
  ...identity.profileAuthority,
  pinnedRepositories: activity.pinnedRepositories,
};
const input = {
  username,
  identity,
  activity,
  repositories,
  publications,
  writing,
  githubAchievements,
  profileAuthority,
};
const snapshot = deriveSnapshotState(input, previousState);
const { snapshotHash, previousHash } = snapshot,
  { snapshotRows } = repositories;
if (
  !forceRefresh &&
  Number(previousState.version || 0) === STATE_SCHEMA_VERSION &&
  Number(previousProfileData.schemaVersion || 0) === PROFILE_DATA_SCHEMA_VERSION &&
  previousHash &&
  previousHash === snapshotHash
) {
  console.log(
    JSON.stringify(
      { changed: false, snapshotHash, repositoriesChecked: snapshotRows.length },
      null,
      2,
    ),
  );
} else {
  console.log(
    JSON.stringify(
      {
        changed: true,
        forced: forceRefresh,
        previousHash: previousHash || null,
        snapshotHash,
        repositoriesChecked: snapshotRows.length,
      },
      null,
      2,
    ),
  );
  const details = await collectRepositoryDetails(client, username, repositories);
  const { profileData, stateFields, summary } = deriveProfileData(input, details, snapshot);
  await Promise.all([
    fs.writeFile(DATA, JSON.stringify(profileData, null, 2) + '\n'),
    fs.writeFile(
      STATE,
      JSON.stringify({ version: STATE_SCHEMA_VERSION, ...stateFields }, null, 2) + '\n',
    ),
  ]);
  console.log(JSON.stringify(summary, null, 2));
}
