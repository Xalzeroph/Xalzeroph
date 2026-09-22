import { finite } from './profile-platform-utils.mjs';

const extractManifest = (path, text) => {
  const technologies=new Set(), dependencies=new Set();
  const lower=path.toLowerCase();
  try {
    if (lower.endsWith('package.json')) {
      const json=JSON.parse(text); technologies.add('Node.js');
      for (const section of ['dependencies','devDependencies','peerDependencies','optionalDependencies']) for (const name of Object.keys(json?.[section]||{})) dependencies.add(name);
      for (const [dep,label] of [['react','React'],['next','Next.js'],['vue','Vue'],['svelte','Svelte'],['typescript','TypeScript'],['vite','Vite'],['express','Express']]) if (dependencies.has(dep)) technologies.add(label);
    } else if (lower.endsWith('pyproject.toml') || lower.endsWith('requirements.txt')) {
      technologies.add('Python');
      for (const match of text.matchAll(/(?:^|[\s"'])(([A-Za-z0-9_.-]{2,})(?:\[[^\]]+\])?)(?:\s*(?:[<>=!~]=?|@)|\s*$)/gm)) dependencies.add(match[2].toLowerCase());
      for (const [dep,label] of [['torch','PyTorch'],['tensorflow','TensorFlow'],['jax','JAX'],['fastapi','FastAPI'],['django','Django'],['flask','Flask'],['numpy','NumPy']]) if (dependencies.has(dep)) technologies.add(label);
    } else if (lower.endsWith('cargo.toml')) {
      technologies.add('Rust'); let inDeps=false;
      for (const line of text.split(/\r?\n/)) {
        const section=line.match(/^\s*\[([^\]]+)\]/)?.[1]||''; if (section) inDeps=/dependencies/i.test(section);
        if (inDeps) { const m=line.match(/^\s*([A-Za-z0-9_-]+)\s*=/); if (m) dependencies.add(m[1]); }
      }
    } else if (lower.endsWith('go.mod')) {
      technologies.add('Go'); for (const m of text.matchAll(/^\s*([\w./-]+)\s+v\d/gm)) dependencies.add(m[1]);
    } else if (lower.endsWith('pom.xml')) {
      technologies.add('Java'); technologies.add('Maven'); for (const m of text.matchAll(/<artifactId>([^<]+)<\/artifactId>/g)) dependencies.add(m[1]);
    } else if (lower.endsWith('build.gradle') || lower.endsWith('build.gradle.kts')) {
      technologies.add('Gradle'); technologies.add('JVM'); for (const m of text.matchAll(/["']([\w.-]+):([\w.-]+):[^"']+["']/g)) dependencies.add(m[1]+':'+m[2]);
    } else if (lower.endsWith('cmakelists.txt')) {
      technologies.add('CMake'); for (const m of text.matchAll(/find_package\s*\(\s*([A-Za-z0-9_+-]+)/gi)) dependencies.add(m[1]);
    } else if (lower.endsWith('dockerfile')) {
      technologies.add('Docker'); for (const m of text.matchAll(/^FROM\s+([^\s:@]+(?:\/[^\s:@]+)?)/gmi)) dependencies.add('image:'+m[1]);
    } else if (/docker-compose\.(ya?ml)$|compose\.(ya?ml)$/.test(lower)) {
      technologies.add('Docker Compose'); for (const m of text.matchAll(/^\s*image:\s*([^\s#]+)/gmi)) dependencies.add('image:'+m[1]);
    }
  } catch {}
  return { technologies:[...technologies].sort(), dependencies:[...dependencies].sort() };
};

const decodeGithubContent = payload => {
  if (!payload || payload.type !== 'file' || !payload.content) return '';
  if (payload.encoding === 'base64') return Buffer.from(String(payload.content).replace(/\s/g,''),'base64').toString('utf8');
  return String(payload.content||'');
};

export const fetchRepositoryManifests = async ({username,repositories,cache,token=''}) => {
  const manifestPaths=['package.json','pyproject.toml','requirements.txt','Cargo.toml','go.mod','pom.xml','build.gradle','build.gradle.kts','CMakeLists.txt','Dockerfile','docker-compose.yml','docker-compose.yaml','compose.yml','compose.yaml'];
  const next={version:1,repositories:{...(cache?.repositories||{})},requests:{...(cache?.requests||{})}};
  const headers={Accept:'application/vnd.github+json','User-Agent':username+'-profile-platform'};
  if (token) headers.Authorization='Bearer '+token;
  const results={};

  const fetchWorkflowHealth = async repoName => {
    const url=`https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repoName)}/actions/runs?per_page=10`;
    let response; try { response=await fetch(url,{headers}); } catch { return null; }
    if (!response.ok) return null;
    const payload=await response.json(), runs=Array.isArray(payload?.workflow_runs)?payload.workflow_runs:[];
    const completed=runs.filter(run=>run.status==='completed');
    const successes=completed.filter(run=>run.conclusion==='success').length;
    const failures=completed.filter(run=>['failure','timed_out','action_required','startup_failure'].includes(run.conclusion)).length;
    const latest=runs[0]||null;
    return {
      sample:runs.length,
      completed:completed.length,
      successes,
      failures,
      successRate:completed.length?Number((successes/completed.length).toFixed(6)):null,
      latestStatus:latest?.status||'',
      latestConclusion:latest?.conclusion||'',
      latestAt:latest?.updated_at||latest?.run_started_at||latest?.created_at||'',
      latestUrl:latest?.html_url||''
    };
  };

  const githubFile = async url => {
    const previous=next.requests[url]; const h={...headers};
    if (previous?.etag) h['If-None-Match']=previous.etag;
    let response; try { response=await fetch(url,{headers:h}); } catch { return previous?.payload||null; }
    if (response.status===304 && previous?.payload) return previous.payload;
    if (response.status===404) { next.requests[url]={status:404}; return null; }
    if (!response.ok) return previous?.payload||null;
    const payload=await response.json(); next.requests[url]={etag:response.headers.get('etag')||'',payload}; return payload;
  };

  for (const repo of repositories||[]) {
    const fingerprint=String(repo.pushedAt||repo.updatedAt||'');
    const previous=next.repositories[repo.name];
    if (previous?.fingerprint===fingerprint && previous?.result) { results[repo.name]=previous.result; continue; }
    const technologies=new Set(repo.language?[repo.language]:[]), dependencies=new Set(), manifests=[];
    for (const path of manifestPaths) {
      const url=`https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
      const payload=await githubFile(url); if (!payload) continue;
      const text=decodeGithubContent(payload); if (!text) continue;
      const parsed=extractManifest(path,text); parsed.technologies.forEach(x=>technologies.add(x)); parsed.dependencies.forEach(x=>dependencies.add(x));
      manifests.push({path,sha:payload.sha||'',size:finite(payload.size)});
    }
    const workflowHealth=await fetchWorkflowHealth(repo.name);
    const result={technologies:[...technologies].sort(),dependencies:[...dependencies].sort(),manifests,workflowHealth};
    results[repo.name]=result; next.repositories[repo.name]={fingerprint,result};
  }
  for (const name of Object.keys(next.repositories)) if (!(repositories||[]).some(r=>r.name===name)) delete next.repositories[name];
  return {results,cache:next};
};
