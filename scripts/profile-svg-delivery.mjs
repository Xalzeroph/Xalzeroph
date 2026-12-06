import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash} from './profile-platform-utils.mjs';

const sourcePattern=/(?:src|srcset)="\.\/assets\/atelier\/([^"]+\.svg)"/g;
const dimensions=/^<svg[^>]*width="([\d.]+)" height="([\d.]+)" viewBox="0 0 ([\d.]+) ([\d.]+)"/;
const motionStyle='<style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>';

// Compile only co-visible, same-size, self-contained SVGs. Every view uses
// the same intrinsic dimensions as its original independent image.
function visibility(pages){
 const visible=new Map(),selections=new Map(),mark=(name,bit)=>visible.set(name,(visible.get(name)||0)|bit);
 for(const [index,[,markup]] of pages.entries()){
  const folded=[];let hidden=0;
  for(const picture of markup.matchAll(/<\/?details\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g)){
   const s=picture[0];
   if(s.startsWith('</details')){if(folded.pop())hidden--;continue;}
   if(s.startsWith('<details')){const closed=!/\bopen(?:\s|=|>)/.test(s);folded.push(closed);if(closed)hidden++;continue;}
   const fallback=s.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
   if(!fallback)continue;
   const sources=[...s.matchAll(/<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g)];
   for(const [i,[mobile,dark]] of [[false,false],[false,true],[true,false],[true,true]].entries()){
    const selected=sources.find(([,media])=>(!media.includes('max-width')||mobile)&&(!media.includes('dark')||dark));
    const name=selected?.[2]||fallback,bit=1<<(index*4+i);
    mark(name,bit);
    if(!selections.has(bit))selections.set(bit,[]);
    selections.get(bit).push({name,expanded:hidden===0});
   }
  }
 }
 return {visible,selections};
}


// An SVG image cannot fetch external subresources. The renderer caches
// independent vector programs, then this boundary embeds their shared
// raster bytes into a self-contained public image document. Local IDs,
// URL references and SMIL syncbases are scoped to their own scene.
const textureTag=/<image id="(naiwa-atlas-[^"]+)" width="([\d.]+)" height="([\d.]+)" href="(naiwa-texture-[a-f0-9]+\.webp)"\/>/g;
function qualifyScene(svg,prefix,textureIds){
 const names=new Map(textureIds);
 for(const [,id] of svg.matchAll(/\bid="([^"]+)"/g))if(!names.has(id))names.set(id,prefix+id);
 const lookup=id=>names.get(id)??id;
 return svg.replace(/(\bid=")([^"]+)"/g,(_,a,id)=>a+lookup(id)+'"')
  .replace(/((?:\bxlink:)?\bhref="#)([^"]+)"/g,(_,a,id)=>a+lookup(id)+'"')
  .replace(/url\(#([^)]+)\)/g,(_,id)=>'url(#'+lookup(id)+')')
  .replace(/(\b(?:begin|end)=")([^"]*)"/g,(_,a,value)=>a+value.replace(/(^|;)(\s*)([A-Za-z_][\w.-]*)\.(begin|end|repeat)(?=[(+;\s-]|$)/g,(_,sep,space,id,event)=>sep+space+lookup(id)+'.'+event)+'"')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g,style=>style.replace(/#([\w-]+)/g,(all,id)=>names.has(id)?'#'+lookup(id):all));
}
async function composeAnimated(rows,intrinsic,assets){
 const shared=new Map(),scenes=[],payloads=new Map(),inlineImages=new Map();
 let y=0,independentBytes=0;
 for(const [i,row] of rows.entries()){
  const {name,svg,w,h}=row,textureIds=new Map();
  const own=new Set();
  let source=svg.replace(textureTag,(_,id,width,height,file)=>{
   assets.generated.add(file);
   const key=[file,width,height].join('|'),sharedId='texture-'+hash(key).slice(0,32);
   textureIds.set(id,sharedId);own.add(key);
   if(!shared.has(key))shared.set(key,{id:sharedId,file,width,height});
   return '';
  });
  if(/<image\b[^>]*\bhref="naiwa-texture-/.test(source))throw Error('Unresolved texture in '+name);
  // Share embedded raster bytes across independently clickable tiles.
  // Preserve each original x/y, clip, viewBox and physical image size.
  source=source.replace(/<image x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" xlink:href="(data:image\/webp;base64,[^"]+)"\/>/g,(_,x,y,width,height,uri)=>{
   const key=hash(uri+'|'+width+'|'+height),id='inline-'+key.slice(0,32);
   if(!inlineImages.has(key))inlineImages.set(key,{id,width,height,uri});
   independentBytes+=uri.length;
   return '<use href="#'+id+'" xlink:href="#'+id+'" x="'+x+'" y="'+y+'"/>';
  });
  let scene=qualifyScene(source,'scene-'+i+'-',textureIds);
  const id=name.slice(0,-4);
  // Physical viewBox coordinates remain the original local geometry.
  // Without :has/:target support, offscreen scenes still cannot overlap.
  scene=scene.trim().replace(/^<svg /,'<svg class="delivery-scene" x="0" y="'+y+'" ');
  scenes.push('<view id="'+id+'" viewBox="0 '+y+' '+w+' '+h+'"/>'+scene);
  y+=h;
  for(const key of own){
   const ref=shared.get(key);
   if(!payloads.has(ref.file))payloads.set(ref.file,assets.dataUri('assets/atelier/'+ref.file,'image/webp'));
   independentBytes+=(await payloads.get(ref.file)).length;
  }
  independentBytes+=Buffer.byteLength(source);
 }
 const definitions=await Promise.all([...shared.values()].map(async ref=>'<image id="'+ref.id+'" width="'+ref.width+'" height="'+ref.height+'" href="'+await payloads.get(ref.file)+'"/>'));
 for(const image of inlineImages.values())definitions.push('<image id="'+image.id+'" width="'+image.width+'" height="'+image.height+'" href="'+image.uri+'"/>');
 const {w,h}=rows[0],size=intrinsic?' width="'+w+'" height="'+h+'"':'';
 // A fragment overrides the intrinsic aspect ratio for width=100%.
 // Fixed-size native images instead retain an explicit root size.
 const style='<style>:root:has(view:target) .delivery-scene{display:none}:root:has(view:target) view:target + .delivery-scene{display:inline}</style>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'+size+' viewBox="0 0 '+w+' '+h+'" text-rendering="geometricPrecision">'+style+'<defs>'+definitions.join('')+'</defs>'+scenes.join('')+'</svg>\n';
 return {svg,independentBytes,uniqueTextures:shared.size};
}

export async function compileSvgDelivery(root,pages,assets,deliveryGroups=new Map()){
 const {visible,selections}=visibility(pages),groups=new Map(),replacements=new Map();
 // Group animated surfaces by actual semantic ownership and co-visibility.
 // The hero remains its own group, and native intrinsic sizes never mix.
 const animatedGroups=new Map(),deliverySizes=new Map(),traceGroups=new Map();
 let independentAnimatedBytes=0,animatedBytes=0,animatedDocuments=0,animatedSurfaces=0;
 for(const [name,mask] of visible){
  if(!name.endsWith('-naiwa.svg'))continue;
  const svg=await assets.readText('assets/atelier/'+name),d=svg.match(dimensions);
  if(!d)throw Error('Invalid animated surface '+name);
  const w=Number(d[1]),h=Number(d[2]),spec=deliveryGroups.get(name)??{group:name,intrinsic:true};
  const key=JSON.stringify([spec.group,mask,spec.intrinsic? w+'x'+h:'responsive']);
  if(!animatedGroups.has(key))animatedGroups.set(key,{intrinsic:spec.intrinsic,rows:[]});
  animatedGroups.get(key).rows.push({name,svg,w,h});
 }
 // Keep only one assembled document live per group to bound peak memory.
 for(const [key,{intrinsic,rows}] of animatedGroups){
  const result=await composeAnimated(rows,intrinsic,assets);
  const name='delivery-naiwa-'+hash(key).slice(0,12)+'-'+hash(result.svg).slice(0,20)+'.svg';
  assets.generated.add(name);
  await assets.write(path.join(root,'assets','atelier',name),result.svg);
  for(const row of rows)replacements.set(row.name,name+'#'+row.name.slice(0,-4));
  const bytes=Buffer.byteLength(result.svg);deliverySizes.set(name,bytes);
  independentAnimatedBytes+=result.independentBytes;animatedBytes+=bytes;
  animatedSurfaces+=rows.length;animatedDocuments++;
 }
 // All local-link tiles for one selected view use one self-contained
 // document. Native HTML anchors remain unchanged.
 let traceBytes=0,traceIndependentBytes=0,traceDocuments=0;
 for(const [name,mask] of visible){
  if(!name.startsWith('living-traces-card-'))continue;
  const svg=await assets.readText('assets/atelier/'+name),d=svg.match(dimensions);
  if(!d)continue;
  if(!traceGroups.has(mask))traceGroups.set(mask,[]);
  traceGroups.get(mask).push({name,svg,w:Number(d[1]),h:Number(d[2])});
 }
 for(const [mask,rows] of traceGroups){
  const result=await composeAnimated(rows,false,assets);
  const name='delivery-traces-'+mask.toString(16)+'-'+hash(result.svg).slice(0,20)+'.svg';
  assets.generated.add(name);
  await assets.write(path.join(root,'assets','atelier',name),result.svg);
  for(const row of rows)replacements.set(row.name,name+'#'+row.name.slice(0,-4));
  const bytes=Buffer.byteLength(result.svg);deliverySizes.set(name,bytes);
  traceBytes+=bytes;traceIndependentBytes+=result.independentBytes;traceDocuments++;
 }
 const names=[...visible.keys()].filter(n=>!n.endsWith('-naiwa.svg')&&!replacements.has(n)).sort();
 const rows=await Promise.all(names.map(async name=>({name,svg:await assets.readText('assets/atelier/'+name)})));
 for(const {name,svg} of rows){
  const d=svg.match(dimensions);
  deliverySizes.set(name,Buffer.byteLength(svg));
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
  deliverySizes.set(name,Buffer.byteLength(svg));
  merged+=rows.length;sheets++;
 }));
 const rewritten=pages.map(([file,markup])=>[file,markup.replace(sourcePattern,(all,name)=>replacements.has(name)?all.replace(name,replacements.get(name)):all)]);
 // Report exact uncompressed unique resources per selectable view.
 // No claim about network time: HTTP compression/cache are independent.
 const metrics=[];
 for(const [index,[file]] of pages.entries())for(const [i,[mobile,dark]] of [[false,false],[false,true],[true,false],[true,true]].entries()){
  const selected=selections.get(1<<(index*4+i))??[],document=name=>(replacements.get(name)??name).split('#')[0];
  const names=new Set(selected.map(v=>document(v.name))),expanded=new Set(selected.filter(v=>v.expanded).map(v=>document(v.name)));
  const size=name=>deliverySizes.get(name)??0,sum=set=>[...set].reduce((n,name)=>n+size(name),0);
  const heroBytes=selected.length?size(document(selected[0].name)):0;
  // Instance document bytes are diagnostic, not a measured decode cost.
  const expandedBytes=sum(expanded),instanceDocumentBytes=selected.reduce((n,v)=>n+size(document(v.name)),0);
  metrics.push({file,viewport:mobile?'mobile':'desktop',theme:dark?'dark':'light',uniqueImages:names.size,imageOccurrences:selected.length,heroBytes,expandedBytes,instanceDocumentBytes,bytes:sum(names),animatedBytes:[...names].filter(n=>n.startsWith('delivery-naiwa-')).reduce((n,name)=>n+deliverySizes.get(name),0)});
 }
 return {pages:rewritten,merged,sheets,metrics,animated:{surfaces:animatedSurfaces,documents:animatedDocuments,independentBytes:independentAnimatedBytes,bytes:animatedBytes},traces:{documents:traceDocuments,independentBytes:traceIndependentBytes,bytes:traceBytes}};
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
 return pages.map(([file,markup])=>{
  let first=true;
  const content=markup.replace(/((?:src|srcset)=")\.\/(assets\/atelier\/[^"]+)"/g,(_,attr,asset)=>attr+base+asset+'"')
   .replace(/<img\b[^>]*>/g,tag=>{
    if(!tag.includes('/assets/atelier/'))return tag;
    const attributes=first?' loading="eager" fetchpriority="high"':' loading="lazy" decoding="async"';
    first=false;return tag.replace(/^<img\b/,'<img'+attributes);
   });
  return [file,content];
 });
}

// The same reference reader serves both integrity checks and visual inventory,
// irrespective of the transport used by a preview or a public profile.
export function* profileAssetReferences(markup){
 for(const [,value] of markup.matchAll(/(?:src|srcset)="([^"]+)"/g)){
  const ref=value.match(/^(?:\.\/|https:\/\/raw\.githubusercontent\.com\/[^"]+?\/)(assets\/[^"#]+)(?:#([^"]+))?$/);
  if(ref)yield {file:ref[1],fragment:ref[2]};
 }
}
