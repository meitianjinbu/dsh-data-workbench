/** Prepare exact production source in a disposable checkout. No repository write-back. */
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
const root='packages/extensions/dataos'
const stage='workbench/ux-spike/graph-integration'
const path=root+'/package.json'
const manifest=JSON.parse(readFileSync(path,'utf8'))
manifest.devDependencies['@xyflow/react']='12.11.2'
manifest.devDependencies.elkjs='0.10.0'
writeFileSync(path,JSON.stringify(manifest,null,2)+'\n')
for(const name of ['RelationCanvas.tsx','DeclaredRelations.tsx'])copyFileSync(stage+'/'+name,root+'/src/client/'+name)
