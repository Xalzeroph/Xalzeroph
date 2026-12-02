import fs from 'node:fs';
import path from 'node:path';
const root=new URL('../',import.meta.url);
const data=JSON.parse(fs.readFileSync(new URL('profile-data.json',root),'utf8'));
const exists=rel=>fs.existsSync(new URL(rel,root));
for(const [file,names] of [['README.md',['Identity','Knowledge','Systems','Relations','Evolution','Impact']],['README.zh-CN.md',['身份','知识','系统','关系','演化','影响']]]){
 const s=fs.readFileSync(new URL(file,root),'utf8');
 const actual=[...s.matchAll(/^<h2 align="center">\d{2} · (.+)<\/h2>$/gm)].map(m=>m[1]);
 if(JSON.stringify(actual)!==JSON.stringify(names))throw Error(file+': incorrect section ownership');
 for(const m of s.matchAll(/(?:src|srcset)="\.\/(assets\/[^"]+)"/g))if(!exists(m[1]))throw Error(file+': missing '+m[1]);
 for(const r of data.repositories.source)if(!s.includes(r.url))throw Error(file+': missing repository '+r.name);
 for(const social of data.identity.social||[])if(!s.includes(social.url))throw Error(file+': missing identity link '+social.label);
}
console.log(JSON.stringify({ok:true,chapters:6,locales:2,sourceHash:data.snapshotHash}));
