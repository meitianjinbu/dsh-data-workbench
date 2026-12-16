import type { PortRequest, CandidateRecoveryResult, CandidateSummary } from '../types.ts'
import { candidateDiff, record, canonical, hash } from './contract-view.ts'
export async function verifyRecoveredCandidate(result: CandidateRecoveryResult, port: PortRequest, id: string, baseHash: string, baseline?: Record<string, unknown>, selected?:CandidateSummary): Promise<string | undefined> {
  if (result.status !== 'available') return undefined
  try {
    const doc: unknown = JSON.parse(result.documentJson)
    if (!record(doc) || doc.kind !== 'ContractChangeCandidate' || doc.id !== id ||
        doc.demandId !== port.demandId || doc.authorized !== false || doc.status !== 'CANDIDATE' ||
        !record(doc.base) || doc.base.portId !== port.portId || doc.base.releaseHash !== port.releaseHash ||
        canonical(doc.base.productRef) !== canonical(port.productRef) || !record(doc.base.contractRef) ||
        doc.base.contractRef.contentHash !== baseHash || !record(doc.document) ||
        await hash(doc.document) !== doc.candidateHash || await hash(doc) !== result.contentHash) return undefined
    if (selected && (selected.id !== id || selected.contentHash !== result.contentHash || selected.candidateHash !== doc.candidateHash)) return undefined
    if (baseline) candidateDiff(baseline, doc.document)
    return JSON.stringify(doc.document, null, 2)
  } catch { return undefined }
}
