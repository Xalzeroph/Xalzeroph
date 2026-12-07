import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { moduleClosure } from '../compiler/dependency-graph.ts';
import { hash } from '../core/hash.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const receiptFile = path.join(root, 'data/profile/build-inputs.json');
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const relative = (url) => path.relative(root, fileURLToPath(url)).split(path.sep).join('/');
const runtime = [
  'package.json',
  'pnpm-lock.yaml',
  'pyproject.toml',
  'uv.lock',
  '.python-version',
  'tsconfig.json',
  'biome.json',
];

async function plan() {
  const modules = new Map();
  const closure = async (entry) =>
    [...(await moduleClosure(new URL(entry, import.meta.url), new Set(), modules))]
      .map(([url, digest]) => [relative(url), digest])
      .sort(([a], [b]) => a.localeCompare(b));
  const [collectSources, platformSources, previous] = await Promise.all([
    closure('./update.mjs'),
    closure('./enrich.mjs'),
    fs.readFile(receiptFile, 'utf8').then(JSON.parse, (error) => {
      if (error.code === 'ENOENT') return {};
      throw error;
    }),
  ]);
  // A committed tree is immutable. Git object identities avoid reading binary assets.
  const tree = (...paths) => git('ls-tree', '-r', '-z', 'HEAD', '--', ...paths);
  const environment = tree(...runtime);
  const inputs = {
    collect: hash([collectSources, environment]),
    platform: hash([platformSources, environment, tree('python/profile_atelier/source')]),
    render: hash(
      tree(
        'src',
        'python',
        'tools',
        'assets/naiwa',
        'assets/icons',
        'assets/profile-header-dark.svg',
        'huggingface',
        '.github/workflows',
        ...runtime,
      ),
    ),
  };
  const event = process.env.GITHUB_EVENT_NAME;
  const collectChanged = inputs.collect !== previous.collect;
  const platformChanged = inputs.platform !== previous.platform;
  const renderChanged = inputs.render !== previous.render;
  const collect = collectChanged || !['push', 'issue_comment'].includes(event);
  const enrich = collect || platformChanged;
  const build = enrich || renderChanged;
  return {
    collect,
    enrich,
    build,
    renderChanged,
    forceCollect: collectChanged || event === 'pull_request',
    forceEnrich: platformChanged || event === 'pull_request',
    inputs,
  };
}

const result = await plan();
if (process.env.GITHUB_OUTPUT)
  await fs.appendFile(
    process.env.GITHUB_OUTPUT,
    'collect=' + result.collect + '\n' +
    'enrich=' + result.enrich + '\n' +
    'build=' + result.build + '\n' +
    'renderChanged=' + result.renderChanged + '\n' +
    'forceCollect=' + result.forceCollect + '\n' +
    'forceEnrich=' + result.forceEnrich + '\n' +
    'inputs=' + JSON.stringify(result.inputs) + '\n',
  );
console.log(JSON.stringify(result));
