import { createHash } from 'node:crypto'
import { nativeDocumentHash } from './native-contracts.mjs'
import type { PortGateway, PortEvidenceGateway } from './domain-gateway.ts'

import type { PortFrame, PortRequest, DemandVerificationHistory, DemandVerificationSummary, DemandDeliverySnapshot, DeliveryComponentSummary } from '../../../packages/extensions/dataos/src/types.ts'
export type { PortFrame, PortRequest } from '../../../packages/extensions/dataos/src/types.ts'
type Gateway=PortEvidenceGateway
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
// Read only trusted assigned-demand records. Check the aggregate revision around
// the multi-read projection; never equate handoff with successful implementation.
async function deliverySnapshot(gateway:Gateway,context:unknown,request:PortRequest,signal:AbortSignal):Promise<DemandDeliverySnapshot|undefined>{
 if(!gateway.getDemand||!gateway.getAgreementBaseline||!gateway.getComponentState)return undefined
 try{
  const q={demandId:request.demandId}
  const before=await gateway.getDemand(context,q)
  signal.throwIfAborted()
  if(before.demandId!==q.demandId||!Number.isSafeInteger(before.revision)||before.revision<1||!before.projectId)return undefined
  const baseline:unknown=await gateway.getAgreementBaseline(context,q)
  signal.throwIfAborted()
  if(!record(baseline)||baseline.demandId!==q.demandId||baseline.status!=='BASELINED'||baseline.authorized!==true||
     typeof baseline.revision!=='number'||!Number.isSafeInteger(baseline.revision)||baseline.revision<1||
     typeof baseline.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(baseline.contentHash)||!Array.isArray(baseline.components))return undefined
  // The domain baseline uses SHA256(JSON.stringify(doc)), not the canonical
  // native asset hash. Verify the persisted commitment with its own convention.
  const {contentHash,...document}=baseline
  if(createHash('sha256').update(JSON.stringify(document)).digest('hex')!==contentHash)return undefined
  const ids=new Set<string>()
  for(const c of baseline.components){
   if(!record(c)||typeof c.id!=='string'||!c.id.trim()||c.id.length>256||ids.has(c.id))return undefined
   ids.add(c.id)
  }
  const states:unknown=await gateway.getComponentState(context,q)
  signal.throwIfAborted()
  if(!Array.isArray(states))return undefined
  const mapped=new Map<string,DeliveryComponentSummary['state']>()
  for(const s of states){
   if(!record(s)||typeof s.componentId!=='string'||!ids.has(s.componentId)||mapped.has(s.componentId)||
      !record(s.handoff)||s.handoff.demandId!==q.demandId||s.handoff.agreementHash!==contentHash||
      s.handoff.authorized!==true||!record(s.handoff.component)||s.handoff.component.id!==s.componentId)return undefined
   if(s.status==='INVALIDATED'&&record(s.invalidation)&&s.repair===null)mapped.set(s.componentId,'INVALIDATED')
   else if(s.status==='HANDED_OFF'&&s.invalidation===null&&s.repair===null)mapped.set(s.componentId,'HANDED_OFF')
   else if(s.status==='HANDED_OFF'&&record(s.invalidation)&&record(s.repair)&&s.repair.componentId===s.componentId&&s.repair.agreementHash===contentHash&&s.repair.verificationRevision===s.invalidation.verificationRevision)mapped.set(s.componentId,'REHANDED_OFF')
   else return undefined
  }
  const after=await gateway.getDemand(context,q)
  signal.throwIfAborted()
  if(after.demandId!==before.demandId||after.revision!==before.revision||after.projectId!==before.projectId||after.bpId!==before.bpId||after.tenantId!==before.tenantId)return undefined
  const all=[...ids].map(id=>({id,state:mapped.get(id)??'NOT_HANDED_OFF' as const}))
  // Prioritize invalidated components when a demand is large.
  all.sort((a,b)=>Number(b.state==='INVALIDATED')-Number(a.state==='INVALIDATED'))
  return {demandId:q.demandId,aggregateRevision:before.revision,agreementHash:contentHash,agreementRevision:baseline.revision,scope:'DEMAND_DELIVERY_SNAPSHOT',components:all.slice(0,50),hasMore:all.length>50,authorized:false}
 }catch{signal.throwIfAborted();return undefined}
}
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
    const history=includeEvidence?await verificationHistory(gateway,context,request,signal):undefined
    const delivery=includeEvidence?await deliverySnapshot(gateway,context,request,signal):undefined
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
