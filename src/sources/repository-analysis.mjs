import { finite } from '../core/statistics.ts';
import { hash, hashFile } from '../core/hash.ts';
import { createProfileSourceClient } from './client.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';
const run = promisify(execFile);
const referenceAnalyzer = fileURLToPath(
  new URL('../../python/profile_atelier/source/references.py', import.meta.url),
);

const manifestNames = new Set([
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'cargo.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'cmakelists.txt',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml',
]);
const manifestKind = (path) => {
  const name = posix.basename(path).toLowerCase();
  return /^requirements(?:[-_.][\w.-]+)?\.txt$/.test(name)
    ? 'requirements.txt'
    : manifestNames.has(name)
      ? name
      : null;
};
const pythonName = (s) =>
  String(s)
    .match(/^\s*([a-zA-Z0-9][a-zA-Z0-9_.-]*)(?=\s*(?:\[|[<>=!~;@]|$))/)?.[1]
    ?.toLowerCase()
    .replace(/[-_.]+/g, '-');
const tomlProgram = [
  'import json,sys,tomllib',
  'from collections.abc import Mapping',
  'def parse(kind,text):',
  ' d=tomllib.loads(text);out=[];package=""',
  ' if kind=="pyproject.toml":',
  '  p=d.get("project",{});package=p.get("name","");out.extend(p.get("dependencies",[]))',
  '  for group in p.get("optional-dependencies",{}).values(): out.extend(group)',
  '  for group in d.get("dependency-groups",{}).values(): out.extend(x for x in group if isinstance(x,str))',
  '  q=d.get("tool",{}).get("poetry",{});package=package or q.get("name","")',
  '  for table in [q.get("dependencies",{}),q.get("dev-dependencies",{}),*[g.get("dependencies",{}) for g in q.get("group",{}).values()]]: out.extend(k for k in table if k.lower()!="python")',
  ' else:',
  '  package=d.get("package",{}).get("name","")',
  '  sections=[d,d.get("workspace",{}),*d.get("target",{}).values()]',
  '  for section in sections:',
  '   for key in ("dependencies","dev-dependencies","build-dependencies"):',
  '    for name,value in section.get(key,{}).items(): out.append(value.get("package",name) if isinstance(value,Mapping) else name)',
  ' return {"package":package,"dependencies":out}',
  'results={}',
  'for key,kind,text in json.load(sys.stdin):',
  ' try: results[key]={"value":parse(kind,text)}',
  ' except Exception as exc: results[key]={"error":str(exc)}',
  'json.dump(results,sys.stdout)',
].join('\n');
const isToml = (kind) => kind === 'pyproject.toml' || kind === 'cargo.toml';
const parseTomlBatch = (entries) =>
  entries.length
    ? new Promise((resolve) => {
        const child = execFile(
          'python',
          ['-c', tomlProgram],
          { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
          (error, stdout) => {
            if (error) {
              resolve({});
              return;
            }
            try {
              resolve(JSON.parse(stdout));
            } catch {
              resolve({});
            }
          },
        );
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify(entries));
      })
    : Promise.resolve({});
const extractManifest = (path, text, toml) => {
  const technologies = new Set(),
    dependencies = new Set();
  const kind = manifestKind(path);
  let pkg = '',
    ecosystem = '';
  const add = (v) => {
    if (typeof v === 'string' && v.trim()) dependencies.add(v.trim());
  };
  try {
    if (kind === 'package.json') {
      const j = JSON.parse(text);
      pkg = j.name || '';
      ecosystem = 'npm';
      technologies.add('Node.js');
      for (const s of [
        'dependencies',
        'devDependencies',
        'peerDependencies',
        'optionalDependencies',
      ])
        for (const name of Object.keys(j[s] || {})) add(name);
      for (const [dep, label] of [
        ['react', 'React'],
        ['next', 'Next.js'],
        ['vue', 'Vue'],
        ['svelte', 'Svelte'],
        ['typescript', 'TypeScript'],
        ['vite', 'Vite'],
        ['express', 'Express'],
      ])
        if (dependencies.has(dep)) technologies.add(label);
    } else if (kind === 'pyproject.toml' || kind === 'cargo.toml') {
      const python = kind === 'pyproject.toml';
      ecosystem = python ? 'pypi' : 'cargo';
      technologies.add(python ? 'Python' : 'Rust');
      if (!toml?.value) throw Error(toml?.error || 'TOML parser unavailable');
      const parsed = toml.value;
      pkg = python ? pythonName(parsed.package) || '' : parsed.package;
      for (const v of parsed.dependencies) add(python ? pythonName(v) : v);
    } else if (kind === 'requirements.txt') {
      technologies.add('Python');
      ecosystem = 'pypi';
      for (const line of text.replace(/\\\r?\n/g, ' ').split(/\r?\n/)) {
        const value = line.replace(/(?:^|\s)#.*$/, '').trim();
        if (!value || /^[-./]/.test(value)) continue;
        add(pythonName(value));
      }
    } else if (kind === 'go.mod') {
      technologies.add('Go');
      ecosystem = 'go';
      pkg = text.match(/^module\s+(\S+)/m)?.[1] || '';
      for (const m of text.matchAll(/^\s*(?:require\s+)?([\w./-]+)\s+v\d/gm)) add(m[1]);
    } else if (kind === 'pom.xml') {
      technologies.add('Java');
      technologies.add('Maven');
      ecosystem = 'maven';
      for (const m of text.matchAll(/<dependency(?:\s[^>]*)?>([\s\S]*?)<\/dependency>/g)) {
        const g = m[1].match(/<groupId>([^<]+)<\/groupId>/)?.[1],
          a = m[1].match(/<artifactId>([^<]+)<\/artifactId>/)?.[1];
        if (g && a) add(g + ':' + a);
      }
    } else if (kind === 'build.gradle' || kind === 'build.gradle.kts') {
      technologies.add('Gradle');
      technologies.add('JVM');
      ecosystem = 'maven';
      for (const m of text.matchAll(
        /(?:implementation|api|compileOnly|runtimeOnly|testImplementation|testRuntimeOnly|classpath)\s*\(?\s*["']([\w.-]+):([\w.-]+):[^"']+["']/g,
      ))
        add(m[1] + ':' + m[2]);
    } else if (kind === 'cmakelists.txt') {
      technologies.add('CMake');
      ecosystem = 'cmake';
      for (const m of text.matchAll(/find_package\s*\(\s*([A-Za-z0-9_+-]+)/gi)) add(m[1]);
    } else if (kind === 'dockerfile') {
      technologies.add('Docker');
      ecosystem = 'oci';
      for (const m of text.matchAll(/^FROM\s+(?:--platform=\S+\s+)?(\S+)/gim))
        if (!m[1].startsWith('$')) add(m[1]);
    } else if (kind) {
      technologies.add('Docker Compose');
      ecosystem = 'oci';
      for (const m of text.matchAll(/^\s*image:\s*([^\s#]+)/gim))
        add(m[1].replace(/^["']|["']$/g, ''));
    }
    if (ecosystem === 'pypi')
      for (const [dep, label] of [
        ['torch', 'PyTorch'],
        ['tensorflow', 'TensorFlow'],
        ['jax', 'JAX'],
        ['fastapi', 'FastAPI'],
        ['django', 'Django'],
        ['flask', 'Flask'],
        ['numpy', 'NumPy'],
      ])
        if (dependencies.has(dep)) technologies.add(label);
  } catch (e) {
    console.warn('Manifest parse unavailable:', path, e.message.split('\n')[0]);
    return {
      technologies: [...technologies].sort(),
      dependencies: [],
      package: '',
      ecosystem,
      parsed: false,
    };
  }
  return {
    technologies: [...technologies].sort(),
    dependencies: [...dependencies].sort(),
    package: pkg,
    ecosystem,
    parsed: true,
  };
};

export const fetchRepositoryManifests = async ({ username, repositories, cache, token = '' }) => {
  const referenceSignature = hash(await Promise.all([
    hashFile(referenceAnalyzer),
    hashFile(new URL('../../uv.lock', import.meta.url)),
  ]));
  const previousCache = cache?.version === 3 ? cache : {};
  const next = {
    version: 3,
    repositories: { ...(previousCache.repositories || {}) },
    requests: { ...(previousCache.requests || {}) },
  };
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': username + '-profile-platform',
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  const { request } = createProfileSourceClient({ username, token });
  const results = {};
  const repoNames = new Set((repositories || []).map((repo) => repo.name));
  // Git blob SHA is the immutable content identity, independent of repository.
  const blobEntries = new Map(),
    blobTasks = new Map();
  for (const [url, entry] of Object.entries(next.requests)) {
    const sha = url.match(/\/git\/blobs\/([a-f0-9]+)$/)?.[1];
    if (sha && entry.payload?.encoding === 'base64' && !blobEntries.has(sha))
      blobEntries.set(sha, { url, entry });
  }

  const fetchWorkflowHealth = async (repoName) => {
    const url = `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repoName)}/actions/runs?per_page=10`;
    let response;
    try {
      response = await request(url, { headers });
    } catch {
      return null;
    }
    if (!response.ok) return null;
    const payload = await response.json(),
      runs = Array.isArray(payload?.workflow_runs) ? payload.workflow_runs : [];
    let completed = 0,
      successes = 0,
      failures = 0;
    for (const run of runs) {
      if (run.status !== 'completed') continue;
      completed++;
      if (run.conclusion === 'success') successes++;
      else if (['failure', 'timed_out', 'action_required', 'startup_failure'].includes(run.conclusion))
        failures++;
    }
    const latest = runs[0] || null;
    return {
      sample: runs.length,
      completed,
      successes,
      failures,
      successRate: completed ? Number((successes / completed).toFixed(6)) : null,
      latestStatus: latest?.status || '',
      latestConclusion: latest?.conclusion || '',
      latestAt: latest?.updated_at || latest?.run_started_at || latest?.created_at || '',
      latestUrl: latest?.html_url || '',
    };
  };

  const githubFile = async (url) => {
    const previous = next.requests[url];
    const h = { ...headers };
    if (previous?.etag) h['If-None-Match'] = previous.etag;
    let response;
    try {
      response = await request(url, { headers: h }, { acceptStatus: [304, 404] });
    } catch {
      return null;
    }
    if (response.status === 304 && previous?.payload) return previous.payload;
    if (response.status === 404) {
      next.requests[url] = { status: 404 };
      return null;
    }
    if (!response.ok) return null;
    const payload = await response.json();
    next.requests[url] = { etag: response.headers.get('etag') || '', payload };
    return payload;
  };

  const githubBlob = async (base, sha) => {
    const known = blobEntries.get(sha);
    if (known) return known.entry.payload;
    const existing = blobTasks.get(sha);
    if (existing) {
      const payload = await existing;
      if (payload) return payload;
    }
    const url = base + '/git/blobs/' + sha;
    const task = githubFile(url);
    blobTasks.set(sha, task);
    try {
      const payload = await task;
      if (payload?.encoding === 'base64') blobEntries.set(sha, { url, entry: next.requests[url] });
      return payload;
    } finally {
      if (blobTasks.get(sha) === task) blobTasks.delete(sha);
    }
  };

  await Promise.all(
    (repositories || []).map(async (repo) => {
      const fingerprint = String(repo.pushedAt || repo.updatedAt || '') + '|' + repo.defaultBranch;
      const previous = next.repositories[repo.name];
      const base =
        'https://api.github.com/repos/' +
        encodeURIComponent(username) +
        '/' +
        encodeURIComponent(repo.name);
      const workflowTask = fetchWorkflowHealth(repo.name);
      const reuse = async () => {
        const result = { ...previous.result, workflowHealth: await workflowTask };
        results[repo.name] = result;
        next.repositories[repo.name] = { fingerprint, referenceSignature, result };
      };
      const reusable = previous?.referenceSignature === referenceSignature &&
        previous.result?.sourceTree && previous.result?.references;
      if (reusable && previous.fingerprint === fingerprint) {
        await reuse();
        return;
      }
      // Resolve the mutable branch once. Commit and tree are distinct Git
      // objects, and both the manifest listing and scan must use this snapshot.
      const head = await githubFile(
        base + '/commits/' + encodeURIComponent(repo.defaultBranch) + '?per_page=1',
      );
      const treeId = head?.commit?.tree?.sha;
      // A push with identical source content does not require a tree request.
      if (reusable && treeId && treeId === previous.result.sourceTree.sha) {
        await reuse();
        return;
      }
      const tree = treeId
        ? await githubFile(base + '/git/trees/' + treeId + '?recursive=1')
        : null;
      const complete = Array.isArray(tree?.tree) && !tree.truncated;
      const blobs = complete ? tree.tree.filter((v) => v.type === 'blob') : [];
      const groups = new Map();
      for (const v of blobs) {
        const key = v.path.includes('/') ? v.path.split('/')[0] : '.';
        const g = groups.get(key) || { path: key, files: 0, bytes: 0 };
        g.files++;
        g.bytes += finite(v.size);
        groups.set(key, g);
      }
      const sourceTree = complete
        ? {
            sha: treeId,
            files: blobs.length,
            bytes: [...groups.values()].reduce((s, g) => s + g.bytes, 0),
            groups: [...groups.values()].sort(
              (a, b) => b.files - a.files || a.path.localeCompare(b.path),
            ),
          }
        : null;
      const referenceTask = sourceTree
        ? run(
            'python',
            [referenceAnalyzer, repo.url + '.git', head.sha, sourceTree.sha],
            { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
          )
            .then((r) => JSON.parse(r.stdout))
            .catch((e) => {
              console.warn(
                'Static reference scan unavailable:',
                repo.name,
                String(e.stderr || e.message).trim().split('\n').at(-1),
              );
              return previous?.referenceSignature === referenceSignature &&
                previous.result?.sourceTree?.sha === sourceTree.sha
                ? previous.result.references ?? null
                : null;
            })
        : Promise.resolve(null);
      const technologies = new Set(repo.language ? [repo.language] : []),
        dependencies = new Set(),
        manifests = [],
        declarations = [];
      const candidates = blobs.filter((v) => manifestKind(v.path));
      const contents = new Map();
      await Promise.all(
        [...new Set(candidates.map((v) => v.sha))].map(async (sha) => {
          const payload = await githubBlob(base, sha);
          if (payload?.encoding === 'base64')
            contents.set(
              sha,
              Buffer.from(payload.content.replace(/\s/g, ''), 'base64').toString('utf8'),
            );
        }),
      );
      const tomlEntries = new Map();
      for (const v of candidates) {
        const kind = manifestKind(v.path),
          content = contents.get(v.sha),
          key = kind + ':' + v.sha;
        if (content && isToml(kind) && !tomlEntries.has(key))
          tomlEntries.set(key, [key, kind, content]);
      }
      const toml = await parseTomlBatch([...tomlEntries.values()]),
        parsedByKey = new Map();
      for (const v of candidates) {
        const content = contents.get(v.sha),
          key = manifestKind(v.path) + ':' + v.sha;
        if (!content) continue;
        if (!parsedByKey.has(key))
          parsedByKey.set(key, extractManifest(v.path, content, toml[key]));
        const parsed = parsedByKey.get(key);
        parsed.technologies.forEach((x) => technologies.add(x));
        parsed.dependencies.forEach((x) => dependencies.add(x));
        manifests.push({
          path: v.path,
          sha: v.sha,
          size: finite(v.size),
          ecosystem: parsed.ecosystem,
          package: parsed.package,
          parsed: parsed.parsed,
        });
        for (const name of parsed.dependencies)
          declarations.push({ ecosystem: parsed.ecosystem, name, path: v.path });
      }
      manifests.sort((a, b) => a.path.localeCompare(b.path));
      declarations.sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));
      const [references, workflowHealth] = await Promise.all([referenceTask, workflowTask]);
      if (references)
        console.log(
          'Static references:',
          repo.name,
          references.edges.length,
          JSON.stringify(references.languages),
        );
      const result = {
        technologies: [...technologies].sort(),
        dependencies: [...dependencies].sort(),
        manifests,
        declarations,
        sourceTree,
        references,
        workflowHealth,
      };
      results[repo.name] = result;
      next.repositories[repo.name] = { fingerprint, referenceSignature, result };
    }),
  );
  for (const name of Object.keys(next.repositories))
    if (!repoNames.has(name)) delete next.repositories[name];
  // Retain only the active branch-tree entries and the unique immutable blobs
  // still used by the portfolio. The cache cannot grow with obsolete commits.
  const treeUrls = new Set(),
    neededBlobs = new Set();
  for (const repo of repositories || []) {
    const base =
      'https://api.github.com/repos/' +
      encodeURIComponent(username) +
      '/' +
      encodeURIComponent(repo.name);
    treeUrls.add(base + '/commits/' + encodeURIComponent(repo.defaultBranch) + '?per_page=1');
    const result = results[repo.name];
    if (result?.sourceTree)
      treeUrls.add(base + '/git/trees/' + result.sourceTree.sha + '?recursive=1');
    const manifests = result?.sourceTree
      ? result.manifests
      : previousCache.repositories?.[repo.name]?.result?.manifests;
    for (const manifest of manifests || []) neededBlobs.add(manifest.sha);
  }
  const keep = new Set(treeUrls);
  for (const sha of neededBlobs) {
    const blob = blobEntries.get(sha);
    if (blob) keep.add(blob.url);
  }
  next.requests = Object.fromEntries(
    Object.entries(next.requests)
      .filter(([url]) => keep.has(url))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    results: Object.fromEntries(
      (repositories || []).map((repo) => [repo.name, results[repo.name]]),
    ),
    cache: next,
  };
};

export async function fetchHubPortfolio(profile, spaceName) {
  const social = (profile.identity?.social || []).find((x) => {
    try {
      return new URL(x.url).hostname === 'huggingface.co';
    } catch {
      return false;
    }
  });
  const author = social ? new URL(social.url).pathname.split('/').filter(Boolean)[0] : '';
  if (!author) return { author: '', status: 'not-configured', items: [], unavailable: [] };
  const categories = [
    ['models', 'model'],
    ['datasets', 'dataset'],
    ['spaces', 'space'],
  ];
  const results = await Promise.all(
    categories.map(async ([endpoint, kind]) => {
      const rows = [];
      let next = new URL('https://huggingface.co/api/' + endpoint);
      next.searchParams.set('author', author);
      next.searchParams.set('full', 'true');
      try {
        while (next) {
          const res = await fetch(next, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(20000),
          });
          if (!res.ok) throw Error('HTTP ' + res.status);
          for (const item of await res.json()) {
            const id = item.id || item.modelId;
            if (
              !id ||
              item.private ||
              (kind === 'space' && id.toLowerCase() === (author + '/' + spaceName).toLowerCase())
            )
              continue;
            rows.push({
              kind,
              id,
              url:
                'https://huggingface.co/' +
                (kind === 'model' ? '' : endpoint + '/') +
                id.split('/').map(encodeURIComponent).join('/'),
              createdAt: item.createdAt || '',
              lastModified: item.lastModified || '',
              tags: item.tags || [],
              models: item.models || [],
              datasets: item.datasets || [],
              description: item.description || item.cardData?.description || '',
              task:
                item.pipeline_tag ||
                (item.tags || [])
                  .find((t) => t.startsWith('task_categories:'))
                  ?.slice('task_categories:'.length) ||
                '',
              library: item.library_name || '',
              sdk: item.sdk || '',
              downloads: item.downloads ?? null,
              likes: item.likes ?? null,
              license:
                item.cardData?.license ||
                (item.tags || []).find((t) => t.startsWith('license:'))?.slice(8) ||
                '',
            });
          }
          const link = res.headers.get('link') || '',
            m = link.match(/<([^>]+)>\s*;\s*rel="?next"?/i);
          next = m ? new URL(m[1], next) : null;
        }
        return { kind, rows };
      } catch (e) {
        console.warn('Hub portfolio unavailable:', kind, e.message);
        return { kind, rows: [], unavailable: true };
      }
    }),
  );
  return {
    author,
    status: results.some((r) => r.unavailable) ? 'partial' : 'available',
    items: results.flatMap((r) => r.rows),
    unavailable: results.filter((r) => r.unavailable).map((r) => r.kind),
  };
}
