/** Validates a local candidate against an authorized exact published baseline.
 * Structural validity is not semantic sufficiency, change authority, or publication.
 */
import type { CandidateRequest, CandidateResult } from '../../../packages/extensions/dataos/src/types.ts'
import type { SqliteReviewGateway } from './sqlite-gateway.mjs'
import { readPortFrame } from './dataos-port-reader.ts'
import { validateStandardInstance } from './standard-validation.mjs'
import { nativeDocumentHash } from './native-contracts.mjs'
const unavailable: CandidateResult = { status: 'unavailable', authorized: false }
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const invalid = (code: string): CandidateResult => ({ status: 'invalid', code, issues: [], authorized: false })

export async function validatePortCandidate(gateway: Pick<SqliteReviewGateway, 'resolveDemandProductPort'>, context: unknown, request: CandidateRequest, signal: AbortSignal): Promise<CandidateResult> {
  signal.throwIfAborted()
  try {
    const frame = await readPortFrame(gateway, context, request.port, signal)
    if (frame.status !== 'available') return unavailable
    const baseline: unknown = JSON.parse(frame.viewJson)
    if (!record(baseline) || !record(baseline.contractRef) || !record(baseline.contract) || baseline.contractRef.contentHash !== request.baseHash) return unavailable
    if (typeof request.documentJson !== 'string' || request.documentJson.length > 2_000_000) return invalid('CANDIDATE_TOO_LARGE')
    let candidate: unknown
    try { candidate = JSON.parse(request.documentJson) } catch { return invalid('INVALID_JSON') }
    const original = baseline.contract
    if (!record(candidate) || ['kind', 'id', 'version', 'apiVersion', 'tenant', 'domain'].some(key => candidate[key] !== original[key])) return invalid('IDENTITY_CHANGE')
    const validation = validateStandardInstance('ODCS', candidate)
    signal.throwIfAborted()
    if (!validation.valid) return { status: 'invalid', code: validation.code, issues: validation.errors.slice(0, 200).map(issue => ({ path: issue.instancePath, keyword: issue.keyword })), authorized: false }
    return { status: 'valid', baseHash: request.baseHash, candidateHash: nativeDocumentHash(candidate), authorized: false }
  } catch {
    signal.throwIfAborted()
    return unavailable
  }
}
