import fs from 'node:fs/promises';
import path from 'node:path';
import {fmt,svg,nativePalette,iconTone} from './profile-render-primitives.mjs';
import {PROFILE_NATIVE_LAYOUT} from './profile-visual-contracts.mjs';

// Per-build asset ownership: source reads share in-flight promises.
export function createAssetStore(ROOT){
 const A=path.join(ROOT,'assets','atelier'),generated=new Set(),sourceReads=new Map();
 const source=(file,encoding)=>{const key=JSON.stringify([file,encoding]);if(!sourceReads.has(key))sourceReads.set(key,fs.readFile(file,encoding));return sourceReads.get(key);};
 const readText=file=>source(path.join(ROOT,file),'utf8');
 const readJson=async file=>JSON.parse(await readText(file));
 const write=async(file,s)=>{let old;try{old=await fs.readFile(file,'utf8')}catch{}if(old!==s)await fs.writeFile(file,s)};
 const save=async(name,s)=>{generated.add(name);await write(path.join(A,name),s)};
 const pngCache=new Map();
 const png=(key,theme)=>{const id=key+'-'+theme;if(!pngCache.has(id))pngCache.set(id,source(path.join(A,id+'.png')).then(data=>'data:image/png;base64,'+data.toString('base64')));return pngCache.get(id);};
 const prune=async()=>{for(const file of await fs.readdir(A))if(file.endsWith('.svg')&&!generated.has(file))await fs.unlink(path.join(A,file));};
 return {readText,readJson,write,save,png,prune,generated};
}

export function createIconRenderer(octicons){
const octicon=(name,x,y,size,color)=>'<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/16)+')" fill="'+color+'">'+octicons[name]+'</g>';
const nativeIconName=(name,theme)=>'native-'+name+'-'+theme+'.svg';
const nativeIconArt=(name,theme)=>{const {iconSize,inlineGlyphInset,inlineGlyphLift}=PROFILE_NATIVE_LAYOUT;return svg(iconSize,iconSize,name,octicon(name,inlineGlyphInset,inlineGlyphInset-inlineGlyphLift,iconSize-2*inlineGlyphInset,nativePalette[theme][iconTone[name]||'muted']));};
return {octicon,nativeIconName,nativeIconArt};
}
