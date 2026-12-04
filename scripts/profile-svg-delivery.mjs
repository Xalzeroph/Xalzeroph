import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash} from './profile-platform-utils.mjs';

const sourcePattern=/(?:src|srcset)="\.\/assets\/atelier\/([^"]+\.svg)"/g;
const dimensions=/^<svg[^>]*width="([\d.]+)" height="([\d.]+)" viewBox="0 0 ([\d.]+) ([\d.]+)"/;
const motionStyle='<style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>';

// Compile only co-visible, same-size, self-contained SVGs. Every view uses
// the same intrinsic dimensions as its original independent image.
function visibility(pages){
 const visible=new Map(),mark=(name,bit)=>visible.set(name,(visible.get(name)||0)|bit);
 for(const [index,[,markup]] of pages.entries()){
  for(const picture of markup.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>/g)){
   const s=picture[0],fallback=s.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
   if(!fallback)continue;
   const sources=[...s.matchAll(/<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g)];
   for(const [i,[mobile,dark]] of [[false,false],[false,true],[true,false],[true,true]].entries()){
    const selected=sources.find(([,media])=>(!media.includes('max-width')||mobile)&&(!media.includes('dark')||dark));
    mark(selected?.[2]||fallback,1<<(index*4+i));
   }
  }
 }
 return visible;
}

// Animated image sheets share exactly the same native texture set.  Each
// fragment keeps its original intrinsic dimensions and independent SVG
// image time. Unselected tiles are display:none; no additional texture
// is loaded merely to render an unrelated tile.
const atlasPattern=/<image id="(naiwa-atlas-[^"]+)"[^>]*\bhref="data:image\/webp;base64,[^"]+"\s*\/>/g;
function animatedTile(name,svg,mask){
 const d=svg.match(dimensions);
 if(!d||d[1]!==d[3]||d[2]!==d[4])return null;
 const w=Number(d[1]),h=Number(d[2]);
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0)return null;
 const atlases=new Map([...svg.matchAll(atlasPattern)].map(m=>[m[1],m[0]]));
 if(!atlases.size)return null;
 let tile=svg.replace(atlasPattern,'').trim();
 // Complex raster or identifier-based artwork stays independent.
 // Simple native carriers and frames have only self-contained Naiwa IDs.
 if(/<image\b/.test(tile)||[...tile.matchAll(/\bid="([^"]+)"/g)].some(m=>!m[1].startsWith('naiwa-frame-')))return null;
 if(/<style\b[^>]*>[\s\S]*?#(?:naiwa-frame-|[a-zA-Z][\w-]*\s*\{)/.test(tile))return null;
 const id=name.slice(0,-4);
 // Prefix all finite-cycle syncbase names and their definitions in one
 // pass. Texture references are intentionally not renamed.
 tile=tile.replace(/\bnaiwa-frame-[\w-]+/g,m=>id+'-'+m);
 const key=JSON.stringify([w,h,mask,[...atlases].sort(([a],[b])=>a.localeCompare(b)).map(([id,xml])=>[id,hash(xml)])]);
 return {name,id,w,h,key,tile,atlases,bytes:Buffer.byteLength(svg)};
}
async function compileAnimatedDelivery(root,visible,assets,replacements){
 const groups=new Map();
 const names=[...visible.keys()].filter(n=>n.endsWith('-naiwa.svg')).sort();
 await Promise.all(names.map(async name=>{
  const tile=animatedTile(name,await assets.readText('assets/atelier/'+name),visible.get(name));
  if(!tile)return;
  if(!groups.has(tile.key))groups.set(tile.key,[]);
  groups.get(tile.key).push(tile);
 }));
 let merged=0,sheets=0;
 await Promise.all([...groups.values()].filter(g=>g.length>1).map(async group=>{
  const rows=group.sort((a,b)=>a.name.localeCompare(b.name)),{w,h,atlases}=rows[0];
  // All fragments occupy the same coordinates. Flatten the outer viewport:
  // nesting it would introduce an independent SMIL time container.
  const body=rows.map(({id,tile})=>'<view id="'+id+'" viewBox="0 0 '+w+' '+h+'"/><g class="naiwa-delivery-tile">'+tile.slice(tile.indexOf('>')+1,tile.lastIndexOf('</svg>'))+'</g>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" text-rendering="geometricPrecision"><defs>'+[...atlases.values()].join('')+'</defs><style>.naiwa-delivery-tile{display:none}view:target+.naiwa-delivery-tile{display:inline}</style>'+body+'</svg>\n';
  // Avoid an extra XML document when the exact delivery representation
  // is not smaller than the original co-visible images.
  if(Buffer.byteLength(svg)>=rows.reduce((sum,r)=>sum+r.bytes,0))return;
  const name='delivery-naiwa-'+hash(svg).slice(0,24)+'.svg';
  for(const row of rows)replacements.set(row.name,name+'#'+row.id);
  assets.generated.add(name);
  await assets.write(path.join(root,'assets','atelier',name),svg);
  merged+=rows.length;sheets++;
 }));
 return {merged,sheets};
}

export async function compileSvgDelivery(root,pages,assets){
 const visible=visibility(pages),groups=new Map(),replacements=new Map();
 // Full animated surfaces remain independent, including their original clock.
 const names=[...visible.keys()].filter(n=>!n.endsWith('-naiwa.svg')).sort();
 const rows=await Promise.all(names.map(async name=>({name,svg:await assets.readText('assets/atelier/'+name)})));
 for(const {name,svg} of rows){
  const d=svg.match(dimensions);
  if(!d||d[1]!==d[3]||d[2]!==d[4])continue;
  const w=Number(d[1]),h=Number(d[2]),body=svg.slice(svg.indexOf('>')+1).replace(motionStyle,'');
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0||/<(?:animate\w*|image|defs|filter|svg|style|script|use|foreignObject)\b|\bid\s*=/.test(body))continue;
  const mask=visible.get(name),key=w+'x'+h+'-'+mask.toString(16);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({name,svg,w,h});
 }
 let merged=0,sheets=0;
 await Promise.all([...groups].filter(([,v])=>v.length>1).map(async ([key,rows])=>{
  const {w,h}=rows[0],cols=Math.ceil(Math.sqrt(rows.length*h/w));
  const body=rows.map(({name:original,svg},i)=>{
   const x=i%cols*w,y=Math.floor(i/cols)*h,id=original.slice(0,-4);
   return '<view id="'+id+'" viewBox="'+x+' '+y+' '+w+' '+h+'"/>'+svg.trim().replace(motionStyle,'').replace('<svg ','<svg x="'+x+'" y="'+y+'" ');
  }).join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" text-rendering="geometricPrecision">'+body+'</svg>\n';
  const name='delivery-'+key+'-'+hash(svg).slice(0,16)+'.svg';
  for(const {name:original} of rows)replacements.set(original,name+'#'+original.slice(0,-4));
  assets.generated.add(name);
  await assets.write(path.join(root,'assets','atelier',name),svg);
  merged+=rows.length;sheets++;
 }));
 const animated=await compileAnimatedDelivery(root,visible,assets,replacements);
 const rewritten=pages.map(([file,markup])=>[file,markup.replace(sourcePattern,(all,name)=>replacements.has(name)?all.replace(name,replacements.get(name)):all)]);
 return {pages:rewritten,merged:merged+animated.merged,sheets:sheets+animated.sheets,animated};
}

// Preserve relative references while composing previews, and address the
// repository's raw origin directly only at the final public delivery boundary.
export function publishDeliveryUrls(root,pages,identity){
 if(process.env.GITHUB_EVENT_NAME==='pull_request')return pages;
 const gitRef=ref=>execFileSync('git',['symbolic-ref','--quiet','--short',ref],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 let branch;
 try{branch=gitRef('HEAD');}catch{branch=gitRef('refs/remotes/origin/HEAD').replace(/^origin\//,'');}
 const repository=process.env.GITHUB_REPOSITORY||identity.login+'/'+identity.login;
 const encode=value=>value.split('/').map(encodeURIComponent).join('/');
 const base='https://raw.githubusercontent.com/'+encode(repository)+'/refs/heads/'+encode(branch)+'/';
 return pages.map(([file,markup])=>[file,markup.replace(/((?:src|srcset)=")\.\/(assets\/atelier\/[^"]+)"/g,(_,attr,asset)=>attr+base+asset+'"')]);
}

// The same reference reader serves both integrity checks and visual inventory,
// irrespective of the transport used by a preview or a public profile.
export function* profileAssetReferences(markup){
 for(const [,value] of markup.matchAll(/(?:src|srcset)="([^"]+)"/g)){
  const ref=value.match(/^(?:\.\/|https:\/\/raw\.githubusercontent\.com\/[^"]+?\/)(assets\/[^"#]+)(?:#([^"]+))?$/);
  if(ref)yield {file:ref[1],fragment:ref[2]};
 }
}
