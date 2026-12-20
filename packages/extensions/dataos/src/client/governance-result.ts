import {decodeGovernanceReference,type GovernanceReference} from '../governance-reference.ts'
import {decodeDeliverySnapshot,decodeVerificationHistory} from '../delivery-snapshot.ts'
import type {DemandVerificationSummary,DeliveryComponentSummary,VerificationDiagnostics} from '../types.ts'
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
export interface GovernanceResult {reference:GovernanceReference;verification:DemandVerificationSummary&{diagnostics:VerificationDiagnostics};component?:DeliveryComponentSummary}
/** Native tool receipt only; never parse model prose into evidence. Keep the same
 * bounded verification/component decoders as the authoritative domain reader. */
export function governanceResult(argsRaw:string,resultRaw:string):GovernanceResult|undefined {
 if(argsRaw.length>16000||resultRaw.length>32768)return undefined
 try{
  const args:unknown=JSON.parse(argsRaw),raw:unknown=JSON.parse(resultRaw)
  if(!record(args)||typeof args.referenceJson!=='string'||!record(raw)||raw.authorized!==false||Object.keys(raw).some(k=>!['reference','verification','component','authorized'].includes(k)))return undefined
  const expected=decodeGovernanceReference(JSON.parse(args.referenceJson)),reference=decodeGovernanceReference(raw.reference)
  if(!expected||!reference||args.demandId!==reference.demandId||JSON.stringify(expected)!==JSON.stringify(reference))return undefined
  const history=decodeVerificationHistory({demandId:reference.demandId,scope:'DEMAND_HISTORY',records:[raw.verification],hasMore:false,authorized:false},reference.demandId)
  const verification=history?.records[0]
  if(!verification?.diagnostics||verification.agreementHash!==reference.agreementHash||verification.revision!==reference.verificationRevision||verification.componentStatus==='PASS'&&verification.consumptionStatus==='PASS')return undefined
  const checked={...verification,diagnostics:verification.diagnostics}
  if(reference.componentId===undefined)return raw.component===undefined?{reference,verification:checked}:undefined
  const delivery=decodeDeliverySnapshot({demandId:reference.demandId,scope:'DEMAND_DELIVERY_SNAPSHOT',aggregateRevision:reference.aggregateRevision,agreementRevision:reference.agreementRevision,agreementHash:reference.agreementHash,components:[raw.component],hasMore:false,authorized:false},reference.demandId)
  const component=delivery?.components[0]
  if(!component||component.id!==reference.componentId||component.state!=='INVALIDATED'||component.repairContext?.verificationRevision!==reference.verificationRevision)return undefined
  return {reference,verification:checked,component}
 }catch{return undefined}
}
