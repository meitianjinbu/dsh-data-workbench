import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'

export interface PortRequest {
  demandId: string
  portId: string
  releaseHash: string
  productRef: { kind: 'DataProduct'; domainId: string; id: string; version: string; contentHash: string }
}
export type PortFrame = { status: 'available'; viewJson: string } | { status: 'unavailable' }

/** Candidate validation binds an exact published baseline, never write authority. */
export interface CandidateRequest {
  port: PortRequest
  baseHash: string
  documentJson: string
}
export type CandidateResult =
  | { status: 'valid'; baseHash: string; candidateHash: string; authorized: false }
  | { status: 'invalid'; code: string; issues: { path: string; keyword: string }[]; authorized: false }
  | { status: 'unavailable'; authorized: false }

/** Host composition only; credentials never cross the wire. */
export interface DataOSRemoteAuthority {
  lease(peer: PeerScope): { context: object; signal: AbortSignal } | undefined
  validateCandidate(context: object, request: CandidateRequest, signal: AbortSignal): Promise<CandidateResult>
  readPort(context: object, request: PortRequest, signal: AbortSignal): Promise<PortFrame>
}
