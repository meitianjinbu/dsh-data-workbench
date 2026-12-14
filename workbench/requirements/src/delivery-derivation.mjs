// Draft work-package derivation only; no formal authorization or agreement baseline.
// Legacy drafts remain readable; full V1.1 components use independent dimensions.
import {validateV11Instance} from './standard-validation.mjs'
const types=new Set(['DATASET','METRIC','API','PUSH_SERVICE','BI_DASHBOARD','APPLICATION_FEATURE','DATA_EXPORT','AGENT_CAPABILITY'])
const text=x=>typeof x==='string'&&x.trim().length>0
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const refs=['consumptionRefs','gapRefs','dependsOn','obligationIds']
const legacyKeys=new Set(['id','type','action','workScope','specification'])
export const isV11Component=c=>record(c)&&(Object.keys(c).some(k=>!legacyKeys.has(k))||Object.hasOwn(c.specification??{},'type')||['EXTEND','CONFIGURE'].includes(c.action)||['DATA','SERVICE','BI','APPLICATION','FULFILLMENT'].includes(c.workScope))
const development=new Set(['DATA','SERVICE','BI','APPLICATION'])
function validateV11(c){
 if(!validateV11Instance('DeliveryComponent',c).valid)throw Error('INVALID_COMPONENT')
 if(!text(c.ownerRef)||!text(c.exitCondition)||c.specification.type!==c.type||Object.values(c.specification).some(x=>!text(x)))throw Error('INVALID_COMPONENT')
 for(const k of refs)if(!c[k].every(text)||new Set(c[k]).size!==c[k].length)throw Error('INVALID_COMPONENT')
 if(Object.hasOwn(c,'reviewPolicy')&&!text(c.reviewPolicy))throw Error('INVALID_COMPONENT')
 if(c.action==='REUSE'&&development.has(c.workScope))throw Error('REUSE_DEVELOPMENT_CONFLICT')
}
export function deriveDraftPackages(components){
 if(!Array.isArray(components)||!components.length)throw Error('INVALID_COMPONENTS')
 const ids=new Set(),packages=[],graph=new Map()
 const v11=components.some(isV11Component)
 for(const c of components){
  if(!text(c?.id)||ids.has(c.id)||!types.has(c.type)||!record(c.specification))throw Error('INVALID_COMPONENT')
  ids.add(c.id)
  if(v11){validateV11(c);graph.set(c.id,c.dependsOn)}
  else {
   if(!['REUSE','CREATE','MODIFY'].includes(c.action)||!['NONE','DEVELOPMENT','CONFIGURATION','ONE_TIME'].includes(c.workScope))throw Error('INVALID_COMPONENT')
   if(c.action==='REUSE'&&c.workScope==='DEVELOPMENT')throw Error('REUSE_DEVELOPMENT_CONFLICT')
  }
  if(c.workScope==='NONE'){if(c.action!=='REUSE')throw Error('MISSING_WORK_SCOPE');continue}
  packages.push({componentId:c.id,type:c.type,workScope:c.workScope,kind:c.workScope==='DEVELOPMENT'||development.has(c.workScope)?'DEVELOPMENT_INPUT':'NON_DEVELOPMENT_WORK',specification:structuredClone(c.specification),authorized:false})
 }
 if(v11){
  const visiting=new Set(),visited=new Set()
  function visit(id){
   if(visiting.has(id))throw Error('CYCLIC_DEPENDENCY')
   if(visited.has(id))return
   if(!graph.has(id))throw Error('DANGLING_DEPENDENCY')
   visiting.add(id)
   for(const dep of graph.get(id))visit(dep)
   visiting.delete(id);visited.add(id)
  }
  for(const id of graph.keys())visit(id)
 }
 return packages
}
