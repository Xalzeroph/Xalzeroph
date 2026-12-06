import fs from 'node:fs';
import { PROFILE_RENDER_CONTRACT } from '../presentation/visual-policy.mjs';
import { PROFILE_DATA_SCHEMA_VERSION } from '../presentation/composition-policy.mjs';
import { PROFILE_PLATFORM_CONTRACT } from '../domain/profile/limits.mjs';
const state = JSON.parse(fs.readFileSync('.profile-state.json', 'utf8'));
const platform = JSON.parse(fs.readFileSync('.profile-platform-state.json', 'utf8'));
const data = JSON.parse(fs.readFileSync('profile-data.json', 'utf8'));

if (
  !state.snapshotHash ||
  state.snapshotHash !== data.snapshotHash ||
  platform.sourceHash !== data.snapshotHash
) {
  throw new Error('Generated state/data/platform snapshot hashes diverged.');
}
if (
  state.version !== PROFILE_RENDER_CONTRACT ||
  data.schemaVersion !== PROFILE_DATA_SCHEMA_VERSION ||
  data.platform?.contract !== PROFILE_PLATFORM_CONTRACT
) {
  throw new Error('Generated profile schema/render/platform contract is stale.');
}

console.log(JSON.stringify({ ok: true, snapshotHash: state.snapshotHash }));
