import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'

export interface PortRequest {
  demandId: string
  portId: string
  releaseHash: string
  productRef: { kind: 'DataProduct'; domainId: string; id: string; version: string; contentHash: string }
}
export type PortFrame = { status: 'available'; viewJson: string } | { status: 'unavailable' }

/** Host composition only; credentials never cross the wire. */
export interface DataOSRemoteAuthority {
  lease(peer: PeerScope): { context: object; signal: AbortSignal } | undefined
  readPort(context: object, request: PortRequest, signal: AbortSignal): Promise<PortFrame>
}
