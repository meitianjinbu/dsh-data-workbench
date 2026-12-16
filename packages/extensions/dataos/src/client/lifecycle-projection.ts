import { inspectContract, type PortView } from './contract-view.ts'
import type { CandidateResult } from '../types.ts'
import type {CandidateWorkspaceState} from './candidate-work-state.ts'

/** The current remote supplies one authorized published port, not a lifecycle roster.
 * Never infer activity, service health, version history or consumers from that frame. */
export function lifecycleProjection(view:PortView,work:CandidateWorkspaceState,validation:CandidateResult|undefined) {
  const counts=inspectContract(view.contract)
  const standard=validation?.status==='valid' && validation.baseHash===view.contractRef.contentHash?'passed':
    validation?.status==='invalid'?'failed':validation?.status==='unavailable'?'unavailable':'unknown'
  return {
    publishedRef:view.contractRef,
    declaredStatus:typeof view.contract.status==='string'?view.contract.status:undefined,
    port:view.port,
    fieldCount:counts.fields.length,qualityCount:counts.quality.length,slaCount:counts.sla.length,
    candidate:work.kind==='baseline'?'none':work.kind,
    candidateId:work.kind==='saved'?work.candidate.id:undefined,
    standard,
    compatibility:'unknown',semantic:'unknown',consumption:'unknown',runtime:'unknown',
    verificationHistory:view.verificationHistory,
    deliverySnapshot:view.deliverySnapshot,
    history:'unavailable',consumers:'unavailable',migration:'unavailable',
  } as const
}
