import type {AnalysisSnapshot,AssignedWork} from './types.ts'

export type GovernanceTarget={kind:'verification';verificationRevision:number}|{kind:'repair';verificationRevision:number;componentId:string}
export interface GovernanceReference {
 kind:'DataOSGovernanceReference'
 demandId:string
 projectId:string
 sessionId:string
 aggregateRevision:number
 agreementRevision:number
 agreementHash:string
 verificationRevision:number
 componentId?:string
 authorized:false
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const id=(v:unknown,max=512):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0

/** Only the observed current baseline and an exact failing record are referable.
 * The repair target additionally requires a still-invalidated component. */
export function governanceEvidence(snapshot:AnalysisSnapshot,target:GovernanceTarget){
 const d=snapshot.deliverySnapshot,h=snapshot.verificationHistory
 if(!d||!h||snapshot.authorized!==false||d.authorized!==false||h.authorized!==false||d.demandId!==snapshot.demandId||h.demandId!==snapshot.demandId||d.aggregateRevision!==snapshot.revision)return undefined
 const verification=h.records.find(r=>r.revision===target.verificationRevision&&r.agreementHash===d.agreementHash)
 if(!verification?.diagnostics||verification.componentStatus==='PASS'&&verification.consumptionStatus==='PASS')return undefined
 if(target.kind==='verification')return {delivery:d,verification,component:undefined}
 const component=d.components.find(c=>c.id===target.componentId&&c.state==='INVALIDATED'&&c.repairContext?.verificationRevision===verification.revision)
 return component?{delivery:d,verification,component}:undefined
}

/** Build a reference, not authority or a mutation request. */
export function governanceReference(work:AssignedWork,snapshot:AnalysisSnapshot,sessionId:string,target:GovernanceTarget):GovernanceReference|undefined{
 if(!work.sessionId||work.sessionId!==sessionId||snapshot.sessionId!==sessionId||work.demandId!==snapshot.demandId||work.projectId!==snapshot.projectId||snapshot.revision<work.revision)return undefined
 const evidence=governanceEvidence(snapshot,target)
 if(!evidence)return undefined
 return {kind:'DataOSGovernanceReference',demandId:work.demandId,projectId:work.projectId,sessionId,aggregateRevision:snapshot.revision,agreementRevision:evidence.delivery.agreementRevision,agreementHash:evidence.delivery.agreementHash,verificationRevision:evidence.verification.revision,...(evidence.component?{componentId:evidence.component.id}:{}),authorized:false}
}

/** Model tool arguments are untrusted. Accept only the exact reference envelope. */
export function decodeGovernanceReference(v:unknown):GovernanceReference|undefined{
 if(!record(v)||v.kind!=='DataOSGovernanceReference'||v.authorized!==false||!id(v.demandId)||!id(v.projectId)||!id(v.sessionId)||!revision(v.aggregateRevision)||!revision(v.agreementRevision)||!revision(v.verificationRevision)||typeof v.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(v.agreementHash)||v.componentId!==undefined&&!id(v.componentId,256))return undefined
 const keys=['kind','demandId','projectId','sessionId','aggregateRevision','agreementRevision','agreementHash','verificationRevision','componentId','authorized']
 if(Object.keys(v).some(k=>!keys.includes(k)))return undefined
 return {kind:v.kind,demandId:v.demandId,projectId:v.projectId,sessionId:v.sessionId,aggregateRevision:v.aggregateRevision,agreementRevision:v.agreementRevision,agreementHash:v.agreementHash,verificationRevision:v.verificationRevision,...(typeof v.componentId==='string'?{componentId:v.componentId}:{}),authorized:false}
}

/** Resolve only against a freshly authorized snapshot; no raw consumption rows. */
export function resolveGovernanceReference(work:AssignedWork,snapshot:AnalysisSnapshot,reference:GovernanceReference){
 const target:GovernanceTarget=reference.componentId===undefined?{kind:'verification',verificationRevision:reference.verificationRevision}:{kind:'repair',verificationRevision:reference.verificationRevision,componentId:reference.componentId}
 const current=governanceReference(work,snapshot,reference.sessionId,target)
 if(!current||Object.keys(current).some(k=>current[k as keyof GovernanceReference]!==reference[k as keyof GovernanceReference]))return undefined
 const evidence=governanceEvidence(snapshot,target)
 if(!evidence)return undefined
 return {reference:current,verification:evidence.verification,...(evidence.component?{component:evidence.component}:{}),authorized:false as const}
}
