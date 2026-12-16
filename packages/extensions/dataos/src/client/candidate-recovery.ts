import type { PortRequest, CandidateRecoveryResult } from '../types.ts'
import { candidateDiff, record } from './contract-view.ts'
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (record(value)) return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  throw Error('INVALID_JSON')
}
async function hash(value: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
}
export async function verifyRecoveredCandidate(result: CandidateRecoveryResult, port: PortRequest, id: string, baseHash: string, baseline?: Record<string, unknown>): Promise<string | undefined> {
  if (result.status !== 'available') return undefined
  try {
    const doc: unknown = JSON.parse(result.documentJson)
    if (!record(doc) || doc.kind !== 'ContractChangeCandidate' || doc.id !== id ||
        doc.demandId !== port.demandId || doc.authorized !== false || doc.status !== 'CANDIDATE' ||
        !record(doc.base) || doc.base.portId !== port.portId || doc.base.releaseHash !== port.releaseHash ||
        canonical(doc.base.productRef) !== canonical(port.productRef) || !record(doc.base.contractRef) ||
        doc.base.contractRef.contentHash !== baseHash || !record(doc.document) ||
        await hash(doc.document) !== doc.candidateHash || await hash(doc) !== result.contentHash) return undefined
    if (baseline) candidateDiff(baseline, doc.document)
    return JSON.stringify(doc.document, null, 2)
  } catch { return undefined }
}
