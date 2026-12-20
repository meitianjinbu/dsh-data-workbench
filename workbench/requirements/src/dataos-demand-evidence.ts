import { createHash } from 'node:crypto'
import { decodeVerificationDiagnostics } from '../../../packages/extensions/dataos/src/delivery-snapshot.ts'
import type { DemandEvidenceGateway as Gateway } from './domain-gateway.ts'
import type { DemandVerificationHistory, DemandVerificationSummary, DemandDeliverySnapshot, DeliveryComponentSummary, AssignedWork } from '../../../packages/extensions/dataos/src/types.ts'
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
/** Only an assigned-demand reader opts into diagnostic counts. Port history
 * remains the previous minimal projection, and raw row keys never escape. */
function projectDiagnostics(row:Record<string,unknown>,componentStatus:DemandVerificationSummary['componentStatus'],consumptionStatus:DemandVerificationSummary['consumptionStatus']){
 if(!Array.isArray(row.counterexamples)||!Array.isArray(row.componentResults))return undefined
 let missingRows=0,unexpectedRows=0,valueMismatches=0
 for(const c of row.counterexamples){
  if(!record(c))return undefined
  if(c.kind==='MISSING_ROW')missingRows++
  else if(c.kind==='UNEXPECTED_ROW')unexpectedRows++
  else if(c.kind==='VALUE_MISMATCH')valueMismatches++
  else return undefined
 }
 const ids=new Set<string>()
 const results:{componentId:string;status:'PASS'|'FAIL'}[]=[]
 for(const c of row.componentResults){
  if(!record(c)||typeof c.componentId!=='string'||!c.componentId.trim()||c.componentId.length>256||ids.has(c.componentId)||!(c.status==='PASS'||c.status==='FAIL'))return undefined
  ids.add(c.componentId);results.push({componentId:c.componentId,status:c.status})
 }
 results.sort((a,b)=>Number(b.status==='FAIL')-Number(a.status==='FAIL'))
 return decodeVerificationDiagnostics({missingRows,unexpectedRows,valueMismatches,componentResults:results.slice(0,50),hasMoreComponents:results.length>50},componentStatus,consumptionStatus)
}
export async function readDemandVerificationHistory(gateway:Gateway,context:unknown,demandId:string,signal:AbortSignal,includeDiagnostics=false):Promise<DemandVerificationHistory|undefined>{
 if(!gateway.listConsumptionVerifications)return undefined
 try{
  const rows:unknown=await gateway.listConsumptionVerifications(context,{demandId:demandId})
  signal.throwIfAborted()
  if(!Array.isArray(rows))return undefined
  const records:DemandVerificationSummary[]=[]
  let previous=0
  for(const row of rows){
   if(!record(row)||row.authorized!==false||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<=previous||
      typeof row.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(row.agreementHash)||
      !(row.componentStatus==='PASS'||row.componentStatus==='NOT_PASSED')||!(row.consumptionStatus==='PASS'||row.consumptionStatus==='FAIL'))return undefined
   previous=row.revision
   const diagnostics=includeDiagnostics&&records.length>=rows.length-20?projectDiagnostics(row,row.componentStatus,row.consumptionStatus):undefined
   records.push({revision:row.revision,agreementHash:row.agreementHash,componentStatus:row.componentStatus,consumptionStatus:row.consumptionStatus,...(diagnostics?{diagnostics}:{})})
  }
  return {demandId:demandId,scope:'DEMAND_HISTORY',records:records.slice(-20).reverse(),hasMore:records.length>20,authorized:false}
 }catch{signal.throwIfAborted();return undefined}
}
// Read only trusted assigned-demand records. Check the aggregate revision around
// the multi-read projection; never equate handoff with successful implementation.
export async function readDemandDeliverySnapshot(gateway:Gateway,context:unknown,demandId:string,signal:AbortSignal,scope?:Pick<AssignedWork,'projectId'|'revision'>,includeDiagnostics=false):Promise<DemandDeliverySnapshot|undefined>{
 if(!gateway.getDemand||!gateway.getAgreementBaseline||!gateway.getComponentState)return undefined
 try{
  const q={demandId:demandId}
  const before=await gateway.getDemand(context,q)
  signal.throwIfAborted()
  if(before.demandId!==q.demandId||!Number.isSafeInteger(before.revision)||before.revision<1||!before.projectId||scope&&(before.projectId!==scope.projectId||before.revision!==scope.revision))return undefined
  const baseline:unknown=await gateway.getAgreementBaseline(context,q)
  signal.throwIfAborted()
  if(!record(baseline)||baseline.demandId!==q.demandId||baseline.status!=='BASELINED'||baseline.authorized!==true||
     typeof baseline.revision!=='number'||!Number.isSafeInteger(baseline.revision)||baseline.revision<1||
     typeof baseline.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(baseline.contentHash)||!Array.isArray(baseline.components))return undefined
  // The domain baseline uses SHA256(JSON.stringify(doc)), not the canonical
  // native asset hash. Verify the persisted commitment with its own convention.
  const {contentHash,...document}=baseline
  if(createHash('sha256').update(JSON.stringify(document)).digest('hex')!==contentHash)return undefined
  const ids=new Set<string>(),types=new Map<string,string>(),roles=new Map<string,string>()
  for(const c of baseline.components){
   if(!record(c)||typeof c.id!=='string'||!c.id.trim()||c.id.length>256||ids.has(c.id))return undefined
   if(c.type!==undefined&&(typeof c.type!=='string'||!c.type.trim()||c.type.length>128))return undefined
   if(typeof c.type==='string')types.set(c.id,c.type)
   ids.add(c.id)
  }
  const states:unknown=await gateway.getComponentState(context,q)
  signal.throwIfAborted()
  if(!Array.isArray(states))return undefined
  const mapped=new Map<string,DeliveryComponentSummary['state']>()
  const repairContexts=new Map<string,NonNullable<DeliveryComponentSummary['repairContext']>>()
  for(const s of states){
   if(!record(s)||typeof s.componentId!=='string'||!ids.has(s.componentId)||mapped.has(s.componentId)||
      !record(s.handoff)||s.handoff.demandId!==q.demandId||s.handoff.agreementHash!==contentHash||
      s.handoff.authorized!==true||!record(s.handoff.component)||s.handoff.component.id!==s.componentId||
      (s.handoff.projectId!==undefined&&s.handoff.projectId!==before.projectId))return undefined
   if(s.handoff.ownerRole!==undefined&&(typeof s.handoff.ownerRole!=='string'||!s.handoff.ownerRole.trim()||s.handoff.ownerRole.length>128))return undefined
   if(typeof s.handoff.ownerRole==='string')roles.set(s.componentId,s.handoff.ownerRole)
   if(s.status==='INVALIDATED'&&record(s.invalidation)&&s.repair===null)mapped.set(s.componentId,'INVALIDATED')
   else if(s.status==='HANDED_OFF'&&s.invalidation===null&&s.repair===null)mapped.set(s.componentId,'HANDED_OFF')
   else if(s.status==='HANDED_OFF'&&record(s.invalidation)&&record(s.repair)&&s.repair.componentId===s.componentId&&s.repair.agreementHash===contentHash&&s.repair.verificationRevision===s.invalidation.verificationRevision)mapped.set(s.componentId,'REHANDED_OFF')
   else return undefined
   if(includeDiagnostics&&record(s.invalidation)){
    const i=s.invalidation
    if(i.componentId!==s.componentId||i.agreementHash!==contentHash||i.status!=='INVALIDATED'||typeof i.verificationRevision!=='number'||!Number.isSafeInteger(i.verificationRevision)||i.verificationRevision<1||typeof i.reason!=='string'||!i.reason.trim())return undefined
    repairContexts.set(s.componentId,{verificationRevision:i.verificationRevision,reason:i.reason.length>512?i.reason.slice(0,511)+'…':i.reason})
   }
  }
  const after=await gateway.getDemand(context,q)
  signal.throwIfAborted()
  if(after.demandId!==before.demandId||after.revision!==before.revision||after.projectId!==before.projectId||after.bpId!==before.bpId||after.tenantId!==before.tenantId)return undefined
  const all=[...ids].map(id=>{const componentType=types.get(id),ownerRole=roles.get(id),repairContext=repairContexts.get(id);return {id,state:mapped.get(id)??'NOT_HANDED_OFF' as const,...(componentType===undefined?{}:{componentType}),...(ownerRole===undefined?{}:{ownerRole}),...(repairContext?{repairContext}:{})}})
  // Prioritize invalidated components when a demand is large.
  all.sort((a,b)=>Number(b.state==='INVALIDATED')-Number(a.state==='INVALIDATED'))
  return {demandId:q.demandId,aggregateRevision:before.revision,agreementHash:contentHash,agreementRevision:baseline.revision,scope:'DEMAND_DELIVERY_SNAPSHOT',components:all.slice(0,50),hasMore:all.length>50,authorized:false}
 }catch{signal.throwIfAborted();return undefined}
}
