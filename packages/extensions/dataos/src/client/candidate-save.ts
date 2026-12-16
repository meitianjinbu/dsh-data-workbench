import type { CandidateResult, PortRequest, SaveCandidateRequest, SaveCandidateResult } from '../types.ts'

/** Freeze the complete command once. A retry must reuse its payload and key,
 * including the observed aggregate revision, not silently rebase.
 */
export function prepareCandidateSave(port: PortRequest, baseHash: string, documentJson: string, validation: CandidateResult, expectedRevision: number, id: string): SaveCandidateRequest {
  if (validation.status !== 'valid' || validation.baseHash !== baseHash ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || !id) throw Error('CANDIDATE_NOT_READY')
  return { port: structuredClone(port), baseHash, documentJson, candidateHash: validation.candidateHash,
    expectedRevision, commandId: id, idempotencyKey: id }
}
export function matchesReceipt(command: SaveCandidateRequest, result: SaveCandidateResult): boolean {
  return result.status === 'CANDIDATE' && result.authorized === false && result.candidateHash === command.candidateHash &&
    result.aggregateRevision === command.expectedRevision + 1 && Boolean(result.id) && /^[a-f0-9]{64}$/.test(result.contentHash)
}
