import { finite } from './profile-platform-utils.mjs';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
const run=promisify(execFile);
const referenceAnalyzer=fileURLToPath(new URL('./profile-source-references.py',import.meta.url));
import { posix } from 'node:path';

const manifestNames=new Set(['package.json','pyproject.toml','requirements.txt','cargo.toml','go.mod','pom.xml','build.gradle','build.gradle.kts','cmakelists.txt','dockerfile','docker-compose.yml','docker-compose.yaml','compose.yml','compose.yaml']);
const manifestKind=path=>{const name=posix.basename(path).toLowerCase();return /^requirements(?:[-_.][\w.-]+)?\.txt$/.test(name)?'requirements.txt':manifestNames.has(name)?name:null;};
const pythonName=s=>String(s).match(/^\s*([a-zA-Z0-9][a-zA-Z0-9_.-]*)(?=\s*(?:\[|[<>=!~;@]|$))/)?.[1]?.toLowerCase().replace(/[-_.]+/g,'-');
const tomlProgram=[
 'import json,sys,tomllib',
 'from collections.abc import Mapping',
 'd=tomllib.loads(sys.stdin.read());kind=sys.argv[1]',
 'out=[];package=""',
 'if kind=="pyproject.toml":',
 ' p=d.get("project",{});package=p.get("name","");out.extend(p.get("dependencies",[]))',
 ' for group in p.get("optional-dependencies",{}).values(): out.extend(group)',
 ' for group in d.get("dependency-groups",{}).values(): out.extend(x for x in group if isinstance(x,str))',
 ' q=d.get("tool",{}).get("poetry",{});package=package or q.get("name","")',
 ' for table in [q.get("dependencies",{}),q.get("dev-dependencies",{}),*[g.get("dependencies",{}) for g in q.get("group",{}).values()]]: out.extend(k for k in table if k.lower()!="python")',
 'else:',
 ' package=d.get("package",{}).get("name","")',
 ' sections=[d,d.get("workspace",{}),*d.get("target",{}).values()]',
 ' for section in sections:',
 '  for key in ("dependencies","dev-dependencies","build-dependencies"):',
 '   for name,value in section.get(key,{}).items(): out.append(value.get("package",name) if isinstance(value,Mapping) else name)',
 'print(json.dumps({"package":package,"dependencies":out}))'
].join('\n');
const extractManifest=(path,text)=>{
 const technologies=new Set(),dependencies=new Set();const kind=manifestKind(path);let pkg='',ecosystem='';
 const add=v=>{if(typeof v==='string'&&v.trim())dependencies.add(v.trim());};
 try{
  if(kind==='package.json'){
   const j=JSON.parse(text);pkg=j.name||'';ecosystem='npm';technologies.add('Node.js');
   for(const s of ['dependencies','devDependencies','peerDependencies','optionalDependencies'])for(const name of Object.keys(j[s]||{}))add(name);
   for(const [dep,label] of [['react','React'],['next','Next.js'],['vue','Vue'],['svelte','Svelte'],['typescript','TypeScript'],['vite','Vite'],['express','Express']])if(dependencies.has(dep))technologies.add(label);
  }else if(kind==='pyproject.toml'||kind==='cargo.toml'){
   const python=kind==='pyproject.toml';ecosystem=python?'pypi':'cargo';technologies.add(python?'Python':'Rust');
   const parsed=JSON.parse(execFileSync(process.env.PROFILE_PYTHON||'python',['-c',tomlProgram,kind],{input:text,encoding:'utf8'}));
   pkg=python?(pythonName(parsed.package)||''):parsed.package;
   for(const v of parsed.dependencies)add(python?pythonName(v):v);
  }else if(kind==='requirements.txt'){
   technologies.add('Python');ecosystem='pypi';
   for(const line of text.replace(/\\\r?\n/g,' ').split(/\r?\n/)){
    const value=line.replace(/(?:^|\s)#.*$/,'').trim();
    if(!value||/^[-./]/.test(value))continue;add(pythonName(value));
   }
  }else if(kind==='go.mod'){
   technologies.add('Go');ecosystem='go';pkg=text.match(/^module\s+(\S+)/m)?.[1]||'';
   for(const m of text.matchAll(/^\s*(?:require\s+)?([\w./-]+)\s+v\d/gm))add(m[1]);
  }else if(kind==='pom.xml'){
   technologies.add('Java');technologies.add('Maven');ecosystem='maven';
   for(const m of text.matchAll(/<dependency(?:\s[^>]*)?>([\s\S]*?)<\/dependency>/g)){const g=m[1].match(/<groupId>([^<]+)<\/groupId>/)?.[1],a=m[1].match(/<artifactId>([^<]+)<\/artifactId>/)?.[1];if(g&&a)add(g+':'+a);}
  }else if(kind==='build.gradle'||kind==='build.gradle.kts'){
   technologies.add('Gradle');technologies.add('JVM');ecosystem='maven';
   for(const m of text.matchAll(/(?:implementation|api|compileOnly|runtimeOnly|testImplementation|testRuntimeOnly|classpath)\s*\(?\s*["']([\w.-]+):([\w.-]+):[^"']+["']/g))add(m[1]+':'+m[2]);
  }else if(kind==='cmakelists.txt'){
   technologies.add('CMake');ecosystem='cmake';for(const m of text.matchAll(/find_package\s*\(\s*([A-Za-z0-9_+-]+)/gi))add(m[1]);
  }else if(kind==='dockerfile'){
   technologies.add('Docker');ecosystem='oci';for(const m of text.matchAll(/^FROM\s+(?:--platform=\S+\s+)?(\S+)/gmi))if(!m[1].startsWith('$'))add(m[1]);
  }else if(kind){
   technologies.add('Docker Compose');ecosystem='oci';for(const m of text.matchAll(/^\s*image:\s*([^\s#]+)/gmi))add(m[1].replace(/^["']|["']$/g,''));
  }
  if(ecosystem==='pypi')for(const [dep,label] of [['torch','PyTorch'],['tensorflow','TensorFlow'],['jax','JAX'],['fastapi','FastAPI'],['django','Django'],['flask','Flask'],['numpy','NumPy']])if(dependencies.has(dep))technologies.add(label);
 }catch(e){console.warn('Manifest parse unavailable:',path,e.message.split('\n')[0]);return {technologies:[...technologies].sort(),dependencies:[],package:'',ecosystem,parsed:false};}
 return {technologies:[...technologies].sort(),dependencies:[...dependencies].sort(),package:pkg,ecosystem,parsed:true};
};

export const fetchRepositoryManifests = async ({username,repositories,cache,token=''}) => {
  const previousCache=cache?.version===3?cache:{};
  const next={version:3,repositories:{...(previousCache.repositories||{})},requests:{...(previousCache.requests||{})}};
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
    let response; try { response=await fetch(url,{headers:h}); } catch { return null; }
    if (response.status===304 && previous?.payload) return previous.payload;
    if (response.status===404) { next.requests[url]={status:404}; return null; }
    if (!response.ok) return null;
    const payload=await response.json(); next.requests[url]={etag:response.headers.get('etag')||'',payload}; return payload;
  };

  await Promise.all((repositories||[]).map(async repo=>{
    const fingerprint=String(repo.pushedAt||repo.updatedAt||'')+'|'+repo.defaultBranch;
    const previous=next.repositories[repo.name];
    const base='https://api.github.com/repos/'+encodeURIComponent(username)+'/'+encodeURIComponent(repo.name);
    const workflowHealth=await fetchWorkflowHealth(repo.name);
    if(previous?.fingerprint===fingerprint&&previous.result?.sourceTree&&previous.result?.references){
      const result={...previous.result,workflowHealth};results[repo.name]=result;next.repositories[repo.name]={fingerprint,result};return;
    }
    const tree=await githubFile(base+'/git/trees/'+encodeURIComponent(repo.defaultBranch)+'?recursive=1');
    const complete=Array.isArray(tree?.tree)&&!tree.truncated;
    const blobs=complete?tree.tree.filter(v=>v.type==='blob'):[];
    const groups=new Map();
    for(const v of blobs){const key=v.path.includes('/')?v.path.split('/')[0]:'.';const g=groups.get(key)||{path:key,files:0,bytes:0};g.files++;g.bytes+=finite(v.size);groups.set(key,g);}
    const sourceTree=complete?{sha:tree.sha,files:blobs.length,bytes:[...groups.values()].reduce((s,g)=>s+g.bytes,0),groups:[...groups.values()].sort((a,b)=>b.files-a.files||a.path.localeCompare(b.path))}:null;
    const referenceTask=sourceTree?run(process.env.PROFILE_PYTHON||'python',[referenceAnalyzer,repo.url+'.git',repo.defaultBranch,sourceTree.sha],{encoding:'utf8',maxBuffer:64*1024*1024}).then(r=>JSON.parse(r.stdout)).catch(e=>{console.warn('Static reference scan unavailable:',repo.name,e.message.split('\n')[0]);return null;}):Promise.resolve(null);
    const technologies=new Set(repo.language?[repo.language]:[]),dependencies=new Set(),manifests=[],declarations=[];
    const bySha=new Map();
    await Promise.all(blobs.filter(v=>manifestKind(v.path)).map(async v=>{
      if(!bySha.has(v.sha))bySha.set(v.sha,githubFile(base+'/git/blobs/'+v.sha));
      const payload=await bySha.get(v.sha);
      const content=payload?.encoding==='base64'?Buffer.from(payload.content.replace(/\s/g,''),'base64').toString('utf8'):'';
      if(!content)return;
      const parsed=extractManifest(v.path,content);
      parsed.technologies.forEach(x=>technologies.add(x));parsed.dependencies.forEach(x=>dependencies.add(x));
      manifests.push({path:v.path,sha:v.sha,size:finite(v.size),ecosystem:parsed.ecosystem,package:parsed.package,parsed:parsed.parsed});
      for(const name of parsed.dependencies)declarations.push({ecosystem:parsed.ecosystem,name,path:v.path});
    }));
    manifests.sort((a,b)=>a.path.localeCompare(b.path));
    declarations.sort((a,b)=>a.path.localeCompare(b.path)||a.name.localeCompare(b.name));
    const references=await referenceTask;
    if(references)console.log('Static references:',repo.name,references.edges.length,JSON.stringify(references.languages));
    const result={technologies:[...technologies].sort(),dependencies:[...dependencies].sort(),manifests,declarations,sourceTree,references,workflowHealth};
    results[repo.name]=result;next.repositories[repo.name]={fingerprint,result};
  }));
  for(const name of Object.keys(next.repositories))if(!(repositories||[]).some(r=>r.name===name))delete next.repositories[name];
  return {results,cache:next};
};

export async function fetchHubPortfolio(profile,spaceName){
 const social=(profile.identity?.social||[]).find(x=>{try{return new URL(x.url).hostname==='huggingface.co'}catch{return false}});
 const author=social?new URL(social.url).pathname.split('/').filter(Boolean)[0]:'';
 if(!author)return {author:'',status:'not-configured',items:[],unavailable:[]};
 const categories=[['models','model'],['datasets','dataset'],['spaces','space']];
 const results=await Promise.all(categories.map(async ([endpoint,kind])=>{
  const rows=[];let next=new URL('https://huggingface.co/api/'+endpoint);
  next.searchParams.set('author',author);next.searchParams.set('full','true');
  try{
   while(next){
    const res=await fetch(next,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
    if(!res.ok)throw Error('HTTP '+res.status);
    for(const item of await res.json()){
     const id=item.id||item.modelId;
     if(!id||item.private||(kind==='space'&&id.toLowerCase()===(author+'/'+spaceName).toLowerCase()))continue;
     rows.push({kind,id,url:'https://huggingface.co/'+(kind==='model'?'':endpoint+'/')+id.split('/').map(encodeURIComponent).join('/'),createdAt:item.createdAt||'',lastModified:item.lastModified||'',tags:item.tags||[],models:item.models||[],datasets:item.datasets||[],description:item.description||item.cardData?.description||'',task:item.pipeline_tag||(item.tags||[]).find(t=>t.startsWith('task_categories:'))?.slice('task_categories:'.length)||'',library:item.library_name||'',sdk:item.sdk||'',downloads:item.downloads??null,likes:item.likes??null,license:item.cardData?.license||(item.tags||[]).find(t=>t.startsWith('license:'))?.slice(8)||''});
    }
    const link=res.headers.get('link')||'',m=link.match(/<([^>]+)>\s*;\s*rel="?next"?/i);
    next=m?new URL(m[1],next):null;
   }
   return {kind,rows};
  }catch(e){console.warn('Hub portfolio unavailable:',kind,e.message);return {kind,rows:[],unavailable:true};}
 }));
 return {author,status:results.some(r=>r.unavailable)?'partial':'available',items:results.flatMap(r=>r.rows),unavailable:results.filter(r=>r.unavailable).map(r=>r.kind)};
}
