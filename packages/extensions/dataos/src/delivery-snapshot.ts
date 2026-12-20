import type { DemandVerificationHistory, DemandVerificationSummary, DemandDeliverySnapshot, DeliveryComponentSummary, VerificationDiagnostics } from './types.ts'
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
/** Source and wire validation share the same bounded diagnostic shape. */
export function decodeVerificationDiagnostics(value:unknown,componentStatus:DemandVerificationSummary['componentStatus'],consumptionStatus:DemandVerificationSummary['consumptionStatus']):VerificationDiagnostics|undefined{
 if(!record(value)||!count(value.missingRows)||!count(value.unexpectedRows)||!count(value.valueMismatches)||
   typeof value.hasMoreComponents!=='boolean'||!Array.isArray(value.componentResults)||value.componentResults.length>50)return undefined
 const hasDifferences=value.missingRows>0||value.unexpectedRows>0||value.valueMismatches>0
 if(hasDifferences!==(consumptionStatus==='FAIL'))return undefined
 const componentResults:VerificationDiagnostics['componentResults']=[],ids=new Set<string>()
 for(const row of value.componentResults){
  if(!record(row)||typeof row.componentId!=='string'||!row.componentId.trim()||row.componentId.length>256||ids.has(row.componentId)||!(row.status==='PASS'||row.status==='FAIL'))return undefined
  ids.add(row.componentId);componentResults.push({componentId:row.componentId,status:row.status})
 }
 const failure=componentResults.some(row=>row.status==='FAIL')
 if(value.hasMoreComponents&&componentResults.length!==50)return undefined
 if(componentStatus==='PASS'&&(failure||!componentResults.length))return undefined
 if(componentStatus==='NOT_PASSED'&&componentResults.length&&!failure&&!value.hasMoreComponents)return undefined
 return {missingRows:value.missingRows,unexpectedRows:value.unexpectedRows,valueMismatches:value.valueMismatches,componentResults,hasMoreComponents:value.hasMoreComponents}
}
/** Decode only safe, bounded historical summaries; never infer a current port PASS. */
export function decodeVerificationHistory(value:unknown,demandId:string):DemandVerificationHistory|undefined{
 if(!record(value)||value.demandId!==demandId||value.scope!=='DEMAND_HISTORY'||value.authorized!==false||typeof value.hasMore!=='boolean'||!Array.isArray(value.records)||value.records.length>20)return undefined
 const records:DemandVerificationSummary[]=[]
 let previous=Infinity
 for(const row of value.records){
  if(!record(row)||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<1||row.revision>=previous||
   typeof row.agreementHash!=='string'||!/^[a-f0-9]{64}$/.test(row.agreementHash)||
   !(row.componentStatus==='PASS'||row.componentStatus==='NOT_PASSED')||!(row.consumptionStatus==='PASS'||row.consumptionStatus==='FAIL'))return undefined
  const diagnostics=decodeVerificationDiagnostics(row.diagnostics,row.componentStatus,row.consumptionStatus)
  if(row.diagnostics!==undefined&&!diagnostics)return undefined
  previous=row.revision
  records.push({revision:row.revision,agreementHash:row.agreementHash,componentStatus:row.componentStatus,consumptionStatus:row.consumptionStatus,...(diagnostics?{diagnostics}:{})})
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
  let repairContext:DeliveryComponentSummary['repairContext']
  if(row.repairContext!==undefined){
   const c=row.repairContext
   if(!(row.state==='INVALIDATED'||row.state==='REHANDED_OFF')||!record(c)||!count(c.verificationRevision)||c.verificationRevision<1||typeof c.reason!=='string'||!c.reason.trim()||c.reason.length>512)return undefined
   repairContext={verificationRevision:c.verificationRevision,reason:c.reason}
  }
  ids.add(row.id);components.push({id:row.id,state:row.state,...(typeof row.componentType==='string'?{componentType:row.componentType}:{}),...(typeof row.ownerRole==='string'?{ownerRole:row.ownerRole}:{}),...(repairContext?{repairContext}:{})})
 }
 return {demandId,aggregateRevision:value.aggregateRevision,agreementHash:value.agreementHash,agreementRevision:value.agreementRevision,scope:'DEMAND_DELIVERY_SNAPSHOT',components,hasMore:value.hasMore,authorized:false}
}
