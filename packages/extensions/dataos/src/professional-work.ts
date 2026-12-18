import type {ProfessionalWorkItem,ProfessionalWorkFrame} from './types.ts'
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
function decodeItem(v:unknown):ProfessionalWorkItem|undefined{
 if(!object(v)||Object.keys(v).length!==16||!text(v.projectId)||!text(v.demandId)||!text(v.title,4096)||
  !Number.isSafeInteger(v.aggregateRevision)||(v.aggregateRevision as number)<1||!hash(v.agreementHash)||!hash(v.subjectHash)||
  !text(v.componentId)||!text(v.componentType)||!text(v.workScope)||!text(v.action)||!text(v.ownerRole)||
  (v.state!=='HANDED_OFF'&&v.state!=='INVALIDATED'&&v.state!=='REHANDED_OFF')||
  !jsonObject(v.specificationJson,32768)||(v.developmentInputJson!==null&&!jsonObject(v.developmentInputJson,65536))||
  !Array.isArray(v.dependencyIds)||v.dependencyIds.length>256||!v.dependencyIds.every(id=>text(id))||v.authorized!==false)return
 return {projectId:v.projectId,demandId:v.demandId,title:v.title,aggregateRevision:v.aggregateRevision as number,agreementHash:v.agreementHash,subjectHash:v.subjectHash,componentId:v.componentId,componentType:v.componentType,workScope:v.workScope,action:v.action,ownerRole:v.ownerRole,state:v.state,specificationJson:v.specificationJson,developmentInputJson:v.developmentInputJson,dependencyIds:v.dependencyIds,authorized:false}
}
/** Reject unexpected fields instead of forwarding trusted-policy recipient data. */
export function decodeProfessionalWork(v:unknown):ProfessionalWorkFrame|undefined{
 if(!object(v))return
 if(v.status==='unavailable'&&Object.keys(v).length===1)return {status:'unavailable'}
 if(v.status!=='available'||Object.keys(v).length!==3||!Array.isArray(v.items)||!v.items.length||v.items.length>50||typeof v.hasMore!=='boolean')return
 const items:ProfessionalWorkItem[]=[]
 const keys=new Set<string>()
 for(const raw of v.items){const item=decodeItem(raw);if(!item)return;const key=professionalWorkKey(item);if(keys.has(key))return;keys.add(key);items.push(item)}
 return {status:'available',items,hasMore:v.hasMore}
}
