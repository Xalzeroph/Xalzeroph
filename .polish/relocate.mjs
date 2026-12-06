import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const mapping={"dependency-graph.mjs":"dependency-graph.ts","artifact-store.mjs":"artifact-store.ts","raster-delivery.mjs":"raster-delivery.ts","random.mjs":"random.ts","demography.mjs":"demography.ts","measure.mjs":"measure.ts","format.mjs":"format.ts","sections.mjs":"sections.ts"};
function* walk(directory){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())yield* walk(file);
    else if(/\.(?:mjs|ts)$/.test(file))yield file;
  }
}
for(const file of walk('src')){
  let text=fs.readFileSync(file,'utf8');
  const tree=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
  const edits=[];
  for(const node of tree.statements){
    if(!ts.isImportDeclaration(node)&&!ts.isExportDeclaration(node))continue;
    const spec=node.moduleSpecifier;
    if(!spec||!ts.isStringLiteral(spec))continue;
    const old=path.posix.basename(spec.text);
    if(!mapping[old])continue;
    const value=spec.text.slice(0,-old.length)+mapping[old];
    if(old==='random.mjs'&&ts.isImportDeclaration(node)&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings)){
      const elements=node.importClause.namedBindings.elements;
      const median=elements.find(el=>(el.propertyName??el.name).text==='median');
      if(median){
        const kept=elements.filter(el=>el!==median).map(el=>el.getText(tree));
        let relative=path.relative(path.dirname(file),'src/core/statistics.ts').split(path.sep).join('/');
        if(!relative.startsWith('.'))relative='./'+relative;
        edits.push([node.getStart(tree),node.end,(kept.length?'import { '+kept.join(', ')+' } from '+JSON.stringify(value)+';\n':'')+'import { '+median.getText(tree)+' } from '+JSON.stringify(relative)+';']);
        continue;
      }
    }
    edits.push([spec.getStart(tree),spec.end,JSON.stringify(value)]);
  }
  for(const [a,b,value] of edits.sort((a,b)=>b[0]-a[0]))text=text.slice(0,a)+value+text.slice(b);
  if(file==='src/presentation/layout/scale.mjs'){
    const a=text.indexOf('export const normalizedEntropy ='),b=text.indexOf('export const topShare =',a);
    if(a<0||b<0)throw Error('Entropy boundary missing');
    text=text.slice(0,a)+"export { normalizedEntropy } from '../../core/statistics.ts';\n\n"+text.slice(b);
  }
  fs.writeFileSync(file,text);
}
