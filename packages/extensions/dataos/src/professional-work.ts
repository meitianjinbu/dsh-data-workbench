import type {ProfessionalWorkItem,ProfessionalWorkFrame,ProfessionalPlatformTarget,ProfessionalInboxRole} from './types.ts'
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const text=(v:unknown,max=512):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
function jsonObject(v:unknown,max:number):v is string{
 if(typeof v!=='string'||v.length>max)return false
 try{return object(JSON.parse(v))}catch{return false}
}
export function professionalWorkKey(item:Pick<ProfessionalWorkItem,'projectId'|'demandId'|'componentId'|'subjectHash'>):string{
 return JSON.stringify([item.projectId,item.demandId,item.componentId,item.subjectHash])
}
/** Only the four DK03 developer/operations surfaces may receive entries.
 * This is a presentation boundary; the Host still must independently grant each target. */
export function canUseProfessionalPlatformRole(role:string):boolean{
 return role==='DATA_DEVELOPER'||role==='DATA_OPS'
}
export function isProfessionalInboxRole(role:unknown):role is ProfessionalInboxRole{
 return role==='BI_OWNER'||role==='DATA_DEVELOPER'||role==='DATA_OPS'||role==='DATA_OWNER'
}
export function professionalInputTitle(role:string):string{
 return role==='DATA_OPS'?'运维输入':role==='DATA_DEVELOPER'?'研发输入':'交付输入'
}
/** A launch descriptor carries no credential and only one absolute HTTPS entry.
 * External platform navigation remains outside the workbench's authorization. */
export function decodeProfessionalPlatformTargets(v:unknown):ProfessionalPlatformTarget[]|undefined{
 if(!Array.isArray(v)||v.length>4)return
 const ids=new Set<string>(),targets:ProfessionalPlatformTarget[]=[]
 for(const raw of v){
  if(!object(raw)||Object.keys(raw).length!==4||!text(raw.id,128)||!/^[a-zA-Z0-9_.-]+$/.test(raw.id)||ids.has(raw.id)||
    (raw.platform!=='DATAWORKS'&&raw.platform!=='FLINK')||!text(raw.label,96)||!text(raw.url,2048))return
  let url:URL
  try{url=new URL(raw.url)}catch{return}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return
  ids.add(raw.id);targets.push({id:raw.id,platform:raw.platform,label:raw.label,url:url.href})
 }
 return targets
}
function decodeItem(v:unknown,allowPlatformTargets:boolean):ProfessionalWorkItem|undefined{
 if(!object(v)||Object.keys(v).length!==(Object.hasOwn(v,'platformTargets')?17:16)||!text(v.projectId)||!text(v.demandId)||!text(v.title,4096)||
  !Number.isSafeInteger(v.aggregateRevision)||(v.aggregateRevision as number)<1||!hash(v.agreementHash)||!hash(v.subjectHash)||
  !text(v.componentId)||!text(v.componentType)||!text(v.workScope)||!text(v.action)||!text(v.ownerRole)||
  (v.state!=='HANDED_OFF'&&v.state!=='INVALIDATED'&&v.state!=='REHANDED_OFF')||
  !jsonObject(v.specificationJson,32768)||(v.developmentInputJson!==null&&!jsonObject(v.developmentInputJson,65536))||
  !Array.isArray(v.dependencyIds)||v.dependencyIds.length>256||!v.dependencyIds.every(id=>text(id))||v.authorized!==false)return
 const platforms=Object.hasOwn(v,'platformTargets')?decodeProfessionalPlatformTargets(v.platformTargets):undefined
 if(Object.hasOwn(v,'platformTargets')&&(!allowPlatformTargets||!platforms||!canUseProfessionalPlatformRole(v.ownerRole)))return
 return {projectId:v.projectId,demandId:v.demandId,title:v.title,aggregateRevision:v.aggregateRevision as number,agreementHash:v.agreementHash,subjectHash:v.subjectHash,componentId:v.componentId,componentType:v.componentType,workScope:v.workScope,action:v.action,ownerRole:v.ownerRole,state:v.state,specificationJson:v.specificationJson,developmentInputJson:v.developmentInputJson,dependencyIds:v.dependencyIds,authorized:false,...(platforms===undefined?{}:{platformTargets:platforms})}
}
/** Reject unexpected fields instead of forwarding trusted-policy recipient data. */
export function decodeProfessionalWork(v:unknown,allowPlatformTargets=true):ProfessionalWorkFrame|undefined{
 if(!object(v))return
 if(v.status==='unavailable'&&Object.keys(v).length===1)return {status:'unavailable'}
 if(v.status==='available'&&Object.keys(v).length===4&&Array.isArray(v.items)&&!v.items.length&&v.hasMore===false&&Array.isArray(v.eligibleRoles)&&v.eligibleRoles.length>0&&v.eligibleRoles.length<=4&&new Set(v.eligibleRoles).size===v.eligibleRoles.length&&v.eligibleRoles.every(isProfessionalInboxRole))
  return {status:'available',items:[],hasMore:false,eligibleRoles:v.eligibleRoles}
 if(v.status!=='available'||Object.keys(v).length!==3||!Array.isArray(v.items)||!v.items.length||v.items.length>50||typeof v.hasMore!=='boolean')return
 const items:ProfessionalWorkItem[]=[]
 const keys=new Set<string>()
 for(const raw of v.items){const item=decodeItem(raw,allowPlatformTargets);if(!item)return;const key=professionalWorkKey(item);if(keys.has(key))return;keys.add(key);items.push(item)}
 return {status:'available',items,hasMore:v.hasMore}
}
