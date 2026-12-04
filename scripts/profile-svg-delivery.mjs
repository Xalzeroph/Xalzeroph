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

export async function compileSvgDelivery(root,pages,assets){
 const visible=visibility(pages),groups=new Map(),replacements=new Map();
 // Animated surfaces stay independent: fragment-shared animated documents\n // invalidate all selected views on every update, increasing paint cost.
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
 const rewritten=pages.map(([file,markup])=>[file,markup.replace(sourcePattern,(all,name)=>replacements.has(name)?all.replace(name,replacements.get(name)):all)]);
 return {pages:rewritten,merged,sheets};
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
