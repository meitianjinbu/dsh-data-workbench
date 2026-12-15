import {unreadyDependencies} from './component-impact.mjs'

/** Read-only projection. Action names describe next operations, not authorization. */
export function projectDeliveryWork({demand,baseline,agreementHash,states,verification,verificationCurrent,releaseBlocked=false,cancelled=false}){
 const byId=new Map(states.map(s=>[s.componentId,s]))
 const active=['BASELINED','HANDED_OFF'].includes(demand.status)&&!cancelled
 const components=baseline.components.map(c=>{
  const state=byId.get(c.id),blockedBy=unreadyDependencies(baseline.components,c.id,states)
  let action='NONE'
  if(active&&state?.status!=='HANDED_OFF')action=blockedBy.length?'WAIT_DEPENDENCIES':state?.status==='INVALIDATED'?'REPAIR':'HANDOFF'
  return {componentId:c.id,type:c.type,status:state?.status??'PENDING',action,blockedBy,packages:baseline.packages.filter(p=>p.componentId===c.id),authorized:false}
 })
 let nextAction='NONE'
 if(active){
  if(components.some(c=>c.action==='REPAIR'))nextAction='REPAIR'
  else if(components.some(c=>c.action==='HANDOFF'))nextAction='HANDOFF'
  else if(components.some(c=>c.action==='WAIT_DEPENDENCIES'))nextAction='WAIT_DEPENDENCIES'
  else if(demand.status==='HANDED_OFF'){
   if(releaseBlocked)nextAction='WAIT_PRODUCT_RELEASE'
   else if(!verificationCurrent)nextAction='VERIFY_CONSUMPTION'
   else if(verification.componentStatus!=='PASS'||verification.consumptionStatus!=='PASS')nextAction='ASSESS_IMPACT'
   else nextAction='CONFIRM_FULFILLMENT'
  }
 }
 return {demandId:demand.demandId,expectedRevision:demand.revision,agreementHash,components,nextAction,verificationRevision:verification?.revision??null,authorized:false}
}

/** No product ownership mutation, cancellation or value verdict is implied.
 * Legacy missing metadata is an explicit review gap, never invented.
 */
export function projectResponsibilityReview(baseline){
 const items=baseline.components.filter(c=>c.lifecycle!=='ONE_OFF'&&c.workScope!=='ONE_TIME').map(c=>({
  componentId:c.id,ownerRef:c.ownerRef??null,lifecycle:c.lifecycle??null,reviewPolicy:c.reviewPolicy??null,
  action:c.ownerRef&&c.lifecycle&&c.reviewPolicy?'REVIEW_RESPONSIBILITY':'RESOLVE_OWNERSHIP_METADATA',
  valueAssessment:'NOT_ASSESSED',authorized:false
 }))
 return {items,authorized:false}
}
