// Draft work-package derivation only; no formal authorization or agreement baseline.
const types=new Set(['DATASET','METRIC','API','PUSH_SERVICE','BI_DASHBOARD','APPLICATION_FEATURE','DATA_EXPORT','AGENT_CAPABILITY'])
const text=x=>typeof x==='string'&&x.trim().length>0
export function deriveDraftPackages(components){
 if(!Array.isArray(components)||!components.length)throw Error('INVALID_COMPONENTS')
 const ids=new Set(),packages=[]
 for(const c of components){
  if(!text(c?.id)||ids.has(c.id)||!types.has(c.type)||!['REUSE','CREATE','MODIFY'].includes(c.action)||!['NONE','DEVELOPMENT','CONFIGURATION','ONE_TIME'].includes(c.workScope)||!c.specification||typeof c.specification!=='object'||Array.isArray(c.specification))throw Error('INVALID_COMPONENT')
  ids.add(c.id)
  if(c.action==='REUSE'&&c.workScope==='DEVELOPMENT')throw Error('REUSE_DEVELOPMENT_CONFLICT')
  if(c.workScope==='NONE'){if(c.action!=='REUSE')throw Error('MISSING_WORK_SCOPE');continue}
  packages.push({componentId:c.id,type:c.type,workScope:c.workScope,kind:c.workScope==='DEVELOPMENT'?'DEVELOPMENT_INPUT':'NON_DEVELOPMENT_WORK',specification:structuredClone(c.specification),authorized:false})
 }
 return packages
}
