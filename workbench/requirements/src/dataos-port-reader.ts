import { nativeDocumentHash } from './native-contracts.mjs'
import type { SqliteReviewGateway } from './sqlite-gateway.mjs'

/** Wire request names a resource, never a caller or a grant. */
export interface PortRequest {
  demandId: string
  portId: string
  releaseHash: string
  productRef: { kind: 'DataProduct'; domainId: string; id: string; version: string; contentHash: string }
}

/** Native contract JSON preserves the full pinned ODCS vocabulary. */
export type PortFrame = { status: 'available'; viewJson: string } | { status: 'unavailable' }
type Gateway = Pick<SqliteReviewGateway, 'resolveDemandProductPort'>
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export async function readPortFrame(gateway: Gateway, context: unknown, request: PortRequest, signal: AbortSignal): Promise<PortFrame> {
  signal.throwIfAborted()
  if (context == null) return { status: 'unavailable' }
  try {
    const result = await gateway.resolveDemandProductPort(context, structuredClone(request))
    signal.throwIfAborted()
    if (!record(result) || result.portId !== request.portId || result.releaseHash !== request.releaseHash ||
        result.authorized !== false || result.dataAccessGranted !== false ||
        nativeDocumentHash(result.productRef) !== nativeDocumentHash(request.productRef)) return { status: 'unavailable' }
    const ref = result.contractRef
    const contract = result.contract
    const product = result.productContext
    if (!record(ref) || !record(contract) || !record(product) ||
        ref.kind !== 'DataContract' || contract.kind !== ref.kind ||
        typeof ref.domainId !== 'string' || typeof ref.id !== 'string' || typeof ref.version !== 'string' ||
        contract.id !== ref.id || contract.version !== ref.version ||
        nativeDocumentHash(contract) !== ref.contentHash ||
        typeof product.name !== 'string' || typeof product.portDescription !== 'string') return { status: 'unavailable' }
    return { status: 'available', viewJson: JSON.stringify({
      kind: 'AUTHORIZED_PORT_VIEW', productRef: request.productRef, releaseHash: request.releaseHash,
      port: { id: request.portId, description: product.portDescription }, productName: product.name,
      contractRef: { kind: ref.kind, domainId: ref.domainId, id: ref.id, version: ref.version, contentHash: ref.contentHash },
      contract, authorized: false, dataAccessGranted: false,
    }) }
  } catch {
    signal.throwIfAborted()
    return { status: 'unavailable' }
  }
}
