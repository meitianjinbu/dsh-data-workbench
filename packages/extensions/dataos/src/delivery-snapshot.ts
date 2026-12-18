import type { DemandVerificationHistory, DemandVerificationSummary, DemandDeliverySnapshot, DeliveryComponentSummary } from './types.ts'
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
/** Decode only safe, bounded historical summaries; never infer a current port PASS. */
export function decodeVerificationHistory(value:unknown,demandId:string):DemandVerificationHistory|undefined{
 if(!record(value)||value.demandId!==demandId||value.scope!=='DEMAND_HISTORY'||value.authorized!==false||typeof value.hasMore!=='boolean'||!Array.isArray(value.records)||value.records.length>20)return undefined
 const records:DemandVerificationSummary[]=[]
 let previous=Infinity
 for(const row of value.records){
  if(!record(row)||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<1||row.revision>=previous||
   typeof row.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(row.agreementHash)||
   !(row.componentStatus==='PASS'||row.componentStatus==='NOT_PASSED')||!(row.consumptionStatus==='PASS'||row.consumptionStatus==='FAIL'))return undefined
  previous=row.revision
  records.push({revision:row.revision,agreementHash:row.agreementHash,componentStatus:row.componentStatus,consumptionStatus:row.consumptionStatus})
 }
 return {demandId,scope:'DEMAND_HISTORY',records,hasMore:value.hasMore,authorized:false}
}
export function decodeDeliverySnapshot(value:unknown,demandId:string):DemandDeliverySnapshot|undefined{
 if(!record(value)||value.demandId!==demandId||value.scope!=='DEMAND_DELIVERY_SNAPSHOT'||value.authorized!==false||
 typeof value.aggregateRevision!=='number'||!Number.isSafeInteger(value.aggregateRevision)||value.aggregateRevision<1||
 typeof value.agreementRevision!=='number'||!Number.isSafeInteger(value.agreementRevision)||value.agreementRevision<1||
 typeof value.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(value.agreementHash)||typeof value.hasMore!=='boolean'||!Array.isArray(value.components)||value.components.length>50)return undefined
 const components:DeliveryComponentSummary[]=[],ids=new Set<string>()
 for(const row of value.components){
  if(!record(row)||typeof row.id!=='string'||!row.id.trim()||row.id.length>256||ids.has(row.id)||
     !(row.state==='NOT_HANDED_OFF'||row.state==='HANDED_OFF'||row.state==='INVALIDATED'||row.state==='REHANDED_OFF'))return undefined
  if(row.componentType!==undefined&&(typeof row.componentType!=='string'||!row.componentType.trim()||row.componentType.length>128))return undefined
  if(row.ownerRole!==undefined&&(typeof row.ownerRole!=='string'||!row.ownerRole.trim()||row.ownerRole.length>128||row.state==='NOT_HANDED_OFF'))return undefined
  ids.add(row.id);components.push({id:row.id,state:row.state,...(typeof row.componentType==='string'?{componentType:row.componentType}:{}),...(typeof row.ownerRole==='string'?{ownerRole:row.ownerRole}:{})})
 }
 return {demandId,aggregateRevision:value.aggregateRevision,agreementHash:value.agreementHash,agreementRevision:value.agreementRevision,scope:'DEMAND_DELIVERY_SNAPSHOT',components,hasMore:value.hasMore,authorized:false}
}
