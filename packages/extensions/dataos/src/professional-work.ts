import type {ProfessionalWorkItem,ProfessionalWorkFrame,ProfessionalPlatformTarget,ProfessionalInboxRole,ProfessionalHandoffScope,ProfessionalContextReference,ProfessionalFocusSuggestion,ProfessionalReviewRequest,ProfessionalReviewStopRequest,ProfessionalReviewResult,ProfessionalReviewState} from './types.ts'
import {decodeBoundDevelopmentInput} from './professional-input.ts'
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
 if(role==='DATA_OPS')return '运维输入'
 if(role==='DATA_DEVELOPER')return '研发输入'
 if(role==='DATA_OWNER')return '责任核查输入'
 return '交付输入'
}
export function decodeProfessionalScope(value:unknown):ProfessionalHandoffScope|undefined{
 if(!object(value)||Object.keys(value).length!==6||!text(value.projectId)||!text(value.demandId)||!text(value.componentId)||!hash(value.agreementHash)||!hash(value.subjectHash)||!isProfessionalInboxRole(value.ownerRole))return
 return {projectId:value.projectId,demandId:value.demandId,componentId:value.componentId,agreementHash:value.agreementHash,subjectHash:value.subjectHash,ownerRole:value.ownerRole}
}
export function professionalScope(item:ProfessionalWorkItem):ProfessionalHandoffScope|undefined{
 const {projectId,demandId,componentId,agreementHash,subjectHash,ownerRole}=item
 return decodeProfessionalScope({projectId,demandId,componentId,agreementHash,subjectHash,ownerRole})
}
export function matchesProfessionalScope(item:ProfessionalWorkItem,scope:ProfessionalHandoffScope):boolean{
 return item.projectId===scope.projectId&&item.demandId===scope.demandId&&item.componentId===scope.componentId&&item.agreementHash===scope.agreementHash&&item.subjectHash===scope.subjectHash&&item.ownerRole===scope.ownerRole
}
export function professionalReference(item:ProfessionalWorkItem):ProfessionalContextReference|undefined{
 const scope=professionalScope(item)
 if(scope)return {...scope,kind:'DataOSProfessionalReference',aggregateRevision:item.aggregateRevision,state:item.state,authorized:false}
}
export function decodeProfessionalReference(value:unknown):ProfessionalContextReference|undefined{
 if(!object(value)||Object.keys(value).length!==10||value.kind!=='DataOSProfessionalReference'||value.authorized!==false||!Number.isSafeInteger(value.aggregateRevision)||(value.aggregateRevision as number)<1||
   (value.state!=='HANDED_OFF'&&value.state!=='INVALIDATED'&&value.state!=='REHANDED_OFF'))return
 const {projectId,demandId,componentId,agreementHash,subjectHash,ownerRole}=value
 const scope=decodeProfessionalScope({projectId,demandId,componentId,agreementHash,subjectHash,ownerRole})
 if(scope)return {...scope,kind:'DataOSProfessionalReference',aggregateRevision:value.aggregateRevision as number,state:value.state,authorized:false}
}
export function matchesProfessionalReference(item:ProfessionalWorkItem,reference:ProfessionalContextReference):boolean{
 return matchesProfessionalScope(item,reference)&&item.aggregateRevision===reference.aggregateRevision&&item.state===reference.state
}
const reviewId=(v:unknown):v is string=>text(v,128)&&/^[a-zA-Z0-9_-]+$/.test(v)
export function decodeProfessionalReviewRequest(v:unknown):ProfessionalReviewRequest|undefined{
 if(!object(v)||Object.keys(v).length!==3||!reviewId(v.requestId)||!text(v.question,1000))return
 const reference=decodeProfessionalReference(v.reference)
 if(reference)return {reference,requestId:v.requestId,question:v.question.trim()}
}
export function decodeProfessionalReviewStopRequest(v:unknown):ProfessionalReviewStopRequest|undefined{
 if(!object(v)||Object.keys(v).length!==2||!reviewId(v.requestId))return
 const reference=decodeProfessionalReference(v.reference)
 if(reference)return {reference,requestId:v.requestId}
}
export function decodeProfessionalReviewResult(v:unknown,requestId:string):ProfessionalReviewResult|undefined{
 if(!object(v)||v.authorized!==false)return
 if(v.status==='accepted'&&Object.keys(v).length===3&&v.requestId===requestId&&reviewId(v.requestId))return {status:'accepted',requestId:v.requestId,authorized:false}
 if((v.status==='busy'||v.status==='unavailable')&&Object.keys(v).length===2)return {status:v.status,authorized:false}
}
export function decodeProfessionalReviewState(v:unknown,item:ProfessionalWorkItem):ProfessionalReviewState|undefined{
 if(!object(v)||v.authorized!==false)return
 const reference=decodeProfessionalReference(v.reference)
 if(!reference||!matchesProfessionalReference(item,reference))return
 if(v.status==='READY'&&Object.keys(v).length===3)return {reference,status:'READY',authorized:false}
 if((v.status==='RUNNING'||v.status==='STOPPING'||v.status==='STOPPED'||v.status==='ADVISED'||v.status==='NO_ADVICE'||v.status==='UNKNOWN')&&Object.keys(v).length===4&&reviewId(v.requestId))return {reference,status:v.status,requestId:v.requestId,authorized:false}
}
/** An advisory can point only at an existing internal review tool and the exact
 * currently observed version. No platform target, script or mutation is accepted. */
export function professionalFocus(item:ProfessionalWorkItem,reference:unknown,target:unknown,obligationId?:unknown):ProfessionalFocusSuggestion|undefined{
 const ref=decodeProfessionalReference(reference)
 if(!ref||!matchesProfessionalScope(item,ref)||item.aggregateRevision!==ref.aggregateRevision||item.state!==ref.state||
   (target!=='spec'&&target!=='input'&&target!=='evidence'&&target!=='relations'&&target!=='operate')||target==='operate'&&item.ownerRole!=='DATA_OPS')return
 if(obligationId!==undefined&&(target!=='input'||!text(obligationId)))return
 if(target==='input'){
  const input=decodeBoundDevelopmentInput(item)
  if(!input||obligationId!==undefined&&input.obligations.filter(o=>o.id===obligationId).length!==1)return
 }
 return {kind:'DataOSProfessionalFocus',reference:ref,target,...(typeof obligationId==='string'?{obligationId}:{}),authorized:false}
}
export function decodeProfessionalFocus(value:unknown,item:ProfessionalWorkItem):ProfessionalFocusSuggestion|undefined{
 if(!object(value)||Object.keys(value).length!==(Object.hasOwn(value,'obligationId')?5:4)||value.kind!=='DataOSProfessionalFocus'||value.authorized!==false||
   Object.hasOwn(value,'obligationId')&&!text(value.obligationId))return
 return professionalFocus(item,value.reference,value.target,value.obligationId)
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
 if(!object(v)||Object.keys(v).length!==16+Number(Object.hasOwn(v,'platformTargets'))+Number(Object.hasOwn(v,'focusSuggestion'))+Number(Object.hasOwn(v,'review'))||!text(v.projectId)||!text(v.demandId)||!text(v.title,4096)||
  !Number.isSafeInteger(v.aggregateRevision)||(v.aggregateRevision as number)<1||!hash(v.agreementHash)||!hash(v.subjectHash)||
  !text(v.componentId)||!text(v.componentType)||!text(v.workScope)||!text(v.action)||!text(v.ownerRole)||
  (v.state!=='HANDED_OFF'&&v.state!=='INVALIDATED'&&v.state!=='REHANDED_OFF')||
  !jsonObject(v.specificationJson,32768)||(v.developmentInputJson!==null&&!jsonObject(v.developmentInputJson,65536))||
  !Array.isArray(v.dependencyIds)||v.dependencyIds.length>256||!v.dependencyIds.every(id=>text(id))||v.authorized!==false)return
 const platforms=Object.hasOwn(v,'platformTargets')?decodeProfessionalPlatformTargets(v.platformTargets):undefined
 if(Object.hasOwn(v,'platformTargets')&&(!allowPlatformTargets||!platforms||!canUseProfessionalPlatformRole(v.ownerRole)))return
 const item:ProfessionalWorkItem={projectId:v.projectId,demandId:v.demandId,title:v.title,aggregateRevision:v.aggregateRevision as number,agreementHash:v.agreementHash,subjectHash:v.subjectHash,componentId:v.componentId,componentType:v.componentType,workScope:v.workScope,action:v.action,ownerRole:v.ownerRole,state:v.state,specificationJson:v.specificationJson,developmentInputJson:v.developmentInputJson,dependencyIds:v.dependencyIds,authorized:false,...(platforms===undefined?{}:{platformTargets:platforms})}
 // Store projections must never invent Host decorations.
 if(Object.hasOwn(v,'focusSuggestion')){
  const focus=allowPlatformTargets?decodeProfessionalFocus(v.focusSuggestion,item):undefined
  if(!focus)return
  item.focusSuggestion=focus
 }
 if(Object.hasOwn(v,'review')){
  const review=allowPlatformTargets?decodeProfessionalReviewState(v.review,item):undefined
  if(!review)return
  item.review=review
 }
 return item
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
