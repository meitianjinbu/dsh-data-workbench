// Draft work-package derivation only; no formal authorization or agreement baseline.
// Legacy drafts remain readable; full V1.1 components use independent dimensions.
const fields=Object.freeze({
 DATASET:['grain','schemaRef','sourceBindings','calculation','quality','access','freshness'],
 METRIC:['semanticRef','grain','calculation','exceptions'],
 API:['protocol','request','response','auth','errors','performance','compatibility'],
 PUSH_SERVICE:['trigger','recipient','message','deduplication','retry','compensation'],
 BI_DASHBOARD:['semanticRefs','layout','filters','drilldown','refresh','access','failureDisplay'],
 APPLICATION_FEATURE:['behavior','interaction','states','dataDependencies','failureHandling','access'],
 DATA_EXPORT:['scope','snapshot','format','access','retention'],
 AGENT_CAPABILITY:['semanticRefs','invocation','applicability','evaluation','access']
})
const text=x=>typeof x==='string'&&x.trim().length>0
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const refs=['consumptionRefs','gapRefs','dependsOn','obligationIds']
const required=['id','revision','type','action','workScope',...refs,'specification','ownerRef','lifecycle','exitCondition']
const allowed=new Set([...required,'capabilityRef','reviewPolicy'])
const legacyKeys=new Set(['id','type','action','workScope','specification'])
export const isV11Component=c=>record(c)&&(Object.keys(c).some(k=>!legacyKeys.has(k))||Object.hasOwn(c.specification??{},'type')||['EXTEND','CONFIGURE'].includes(c.action)||['DATA','SERVICE','BI','APPLICATION','FULFILLMENT'].includes(c.workScope))
const development=new Set(['DATA','SERVICE','BI','APPLICATION'])
function validateV11(c){
 if(required.some(k=>!Object.hasOwn(c,k))||Object.keys(c).some(k=>!allowed.has(k)))throw Error('INVALID_COMPONENT')
 if(!Number.isInteger(c.revision)||c.revision<1||!text(c.ownerRef)||!text(c.exitCondition)||!['ONE_OFF','TIME_BOUND','CONTINUOUS'].includes(c.lifecycle)||!['REUSE','CONFIGURE','EXTEND','CREATE'].includes(c.action)||!['NONE',...development,'CONFIGURATION','FULFILLMENT'].includes(c.workScope))throw Error('INVALID_COMPONENT')
 for(const k of refs)if(!Array.isArray(c[k])||!c[k].every(text)||new Set(c[k]).size!==c[k].length)throw Error('INVALID_COMPONENT')
 if(Object.hasOwn(c,'reviewPolicy')&&!text(c.reviewPolicy))throw Error('INVALID_COMPONENT')
 if(Object.hasOwn(c,'capabilityRef')&&!record(c.capabilityRef))throw Error('INVALID_COMPONENT')
 const specKeys=['type',...fields[c.type]]
 if(c.specification.type!==c.type||specKeys.some(k=>!text(c.specification[k]))||Object.keys(c.specification).some(k=>!specKeys.includes(k)))throw Error('INVALID_COMPONENT')
 if(c.action==='REUSE'&&development.has(c.workScope))throw Error('REUSE_DEVELOPMENT_CONFLICT')
}
export function deriveDraftPackages(components){
 if(!Array.isArray(components)||!components.length)throw Error('INVALID_COMPONENTS')
 const ids=new Set(),packages=[],graph=new Map()
 const v11=components.some(isV11Component)
 for(const c of components){
  if(!text(c?.id)||ids.has(c.id)||!Object.hasOwn(fields,c.type)||!record(c.specification))throw Error('INVALID_COMPONENT')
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
