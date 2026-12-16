import { nativeDocumentHash } from './native-contracts.mjs'
import type { SqliteReviewGateway } from './sqlite-gateway.mjs'

import type { PortFrame, PortRequest, DemandVerificationHistory, DemandVerificationSummary } from '../../../packages/extensions/dataos/src/types.ts'
export type { PortFrame, PortRequest } from '../../../packages/extensions/dataos/src/types.ts'
type Gateway = Pick<SqliteReviewGateway, 'resolveDemandProductPort'> & Partial<Pick<SqliteReviewGateway,'listConsumptionVerifications'>>
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function verificationHistory(gateway:Gateway,context:unknown,request:PortRequest,signal:AbortSignal):Promise<DemandVerificationHistory|undefined>{
 if(!gateway.listConsumptionVerifications)return undefined
 try{
  const rows:unknown=await gateway.listConsumptionVerifications(context,{demandId:request.demandId})
  signal.throwIfAborted()
  if(!Array.isArray(rows))return undefined
  const records:DemandVerificationSummary[]=[]
  let previous=0
  for(const row of rows){
   if(!record(row)||row.authorized!==false||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<=previous||
      typeof row.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(row.agreementHash)||
      !(row.componentStatus==='PASS'||row.componentStatus==='NOT_PASSED')||!(row.consumptionStatus==='PASS'||row.consumptionStatus==='FAIL'))return undefined
   previous=row.revision
   records.push({revision:row.revision,agreementHash:row.agreementHash,componentStatus:row.componentStatus,consumptionStatus:row.consumptionStatus})
  }
  return {demandId:request.demandId,scope:'DEMAND_HISTORY',records:records.slice(-20).reverse(),hasMore:records.length>20,authorized:false}
 }catch{signal.throwIfAborted();return undefined}
}
export async function readPortFrame(gateway: Gateway, context: unknown, request: PortRequest, signal: AbortSignal, editorUrl?: string): Promise<PortFrame> {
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
    const history=await verificationHistory(gateway,context,request,signal)
    signal.throwIfAborted()
    return { status: 'available', viewJson: JSON.stringify({
      kind: 'AUTHORIZED_PORT_VIEW', productRef: request.productRef, releaseHash: request.releaseHash,
      port: { id: request.portId, description: product.portDescription }, productName: product.name,
      contractRef: { kind: ref.kind, domainId: ref.domainId, id: ref.id, version: ref.version, contentHash: ref.contentHash },
      contract, authorized: false, dataAccessGranted: false,
      ...(history===undefined?{}:{verificationHistory:history}),
      ...(editorUrl===undefined?{}:{editorUrl}),
    }) }
  } catch {
    signal.throwIfAborted()
    return { status: 'unavailable' }
  }
}
