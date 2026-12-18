import { readDemandVerificationHistory, readDemandDeliverySnapshot } from './dataos-demand-evidence.ts'
import { nativeDocumentHash } from './native-contracts.mjs'
import type { PortGateway, PortEvidenceGateway } from './domain-gateway.ts'

import type { PortFrame, PortRequest } from '../../../packages/extensions/dataos/src/types.ts'
export type { PortFrame, PortRequest } from '../../../packages/extensions/dataos/src/types.ts'
type Gateway=PortEvidenceGateway
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function projectPortFrame(gateway: Gateway, context: unknown, request: PortRequest, signal: AbortSignal, includeEvidence:boolean, editorUrl?: string): Promise<PortFrame> {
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
    const history=includeEvidence?await readDemandVerificationHistory(gateway,context,request.demandId,signal):undefined
    const delivery=includeEvidence?await readDemandDeliverySnapshot(gateway,context,request.demandId,signal):undefined
    signal.throwIfAborted()
    return { status: 'available', viewJson: JSON.stringify({
      kind: 'AUTHORIZED_PORT_VIEW', productRef: request.productRef, releaseHash: request.releaseHash,
      port: { id: request.portId, description: product.portDescription }, productName: product.name,
      contractRef: { kind: ref.kind, domainId: ref.domainId, id: ref.id, version: ref.version, contentHash: ref.contentHash },
      contract, authorized: false, dataAccessGranted: false,
      ...(history===undefined?{}:{verificationHistory:history}),
      ...(delivery===undefined?{}:{deliverySnapshot:delivery}),
      ...(editorUrl===undefined?{}:{editorUrl}),
    }) }
  } catch {
    signal.throwIfAborted()
    return { status: 'unavailable' }
  }
}

/** User-facing authorized read snapshot. */
export function readPortFrame(gateway:Gateway,context:unknown,request:PortRequest,signal:AbortSignal,editorUrl?:string):Promise<PortFrame>{
 return projectPortFrame(gateway,context,request,signal,true,editorUrl)
}
/** Exact baseline reauthorization for candidate operations; no unrelated history reads. */
export function readPortBaselineFrame(gateway:PortGateway,context:unknown,request:PortRequest,signal:AbortSignal):Promise<PortFrame>{
 return projectPortFrame(gateway,context,request,signal,false)
}
