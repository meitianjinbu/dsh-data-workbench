import { inspectContract, type PortView } from './contract-view.ts'
import type { CandidateResult, SaveCandidateResult } from '../types.ts'

/** The current remote supplies one authorized published port, not a lifecycle roster.
 * Never infer activity, service health, version history or consumers from that frame. */
export function lifecycleProjection(view:PortView,dirty:boolean,validation:CandidateResult|undefined,receipt:SaveCandidateResult|undefined) {
  const counts=inspectContract(view.contract)
  const standard=validation?.status==='valid' && validation.baseHash===view.contractRef.contentHash?'passed':
    validation?.status==='invalid'?'failed':validation?.status==='unavailable'?'unavailable':'unknown'
  return {
    publishedRef:view.contractRef,
    declaredStatus:typeof view.contract.status==='string'?view.contract.status:undefined,
    port:view.port,
    fieldCount:counts.fields.length,qualityCount:counts.quality.length,slaCount:counts.sla.length,
    candidate:receipt?.status==='CANDIDATE'?'saved':dirty?'editing':'none',
    candidateId:receipt?.status==='CANDIDATE'?receipt.id:undefined,
    standard,
    compatibility:'unknown',semantic:'unknown',consumption:'unknown',runtime:'unknown',
    history:'unavailable',consumers:'unavailable',migration:'unavailable',
  } as const
}
