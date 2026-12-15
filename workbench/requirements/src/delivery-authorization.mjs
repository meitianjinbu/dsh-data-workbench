import {AsyncLocalStorage} from 'node:async_hooks'
import {randomUUID} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'

const text=x=>typeof x==='string'&&x.trim().length>0
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const fail=code=>{throw new DemandCommandError(code)}
const specs=Object.freeze({
 baselineAgreement:{provider:'authorizeBaseline',fields:['draftRevision'],match:(s,r)=>s.draft?.revision===r.draftRevision},
 resolveReviewedIssue:{provider:'authorizeResolution',fields:['issueId','decisionId','reviewHash'],match:(s,r,x)=>s.issue?.id===r.issueId&&x.decisionId===r.decisionId&&x.reviewHash===r.reviewHash},
 handoffComponent:{provider:'authorizeHandoff',fields:['componentId','agreementHash'],match:(s,r)=>s.component?.id===r.componentId&&s.agreementHash===r.agreementHash},
 rehandoffComponent:{provider:'authorizeRepair',fields:['componentId','agreementHash','verificationRevision'],match:(s,r)=>s.state?.componentId===r.componentId&&s.agreementHash===r.agreementHash&&s.state?.invalidation?.verificationRevision===r.verificationRevision},
 fulfillDemand:{provider:'authorizeFulfillment',fields:['agreementHash','verificationRevision'],match:(s,r)=>s.agreementHash===r.agreementHash&&s.verification?.revision===r.verificationRevision}
})
const common=['demandId','expectedRevision','commandId','idempotencyKey','subjectHash','humanConfirmed']
/** A trusted host supplies independent, synchronous evidence providers.
 * Never derive evidence from user request fields or grant production authority.
 */
export function createDeliveryAuthorization({principal,providers={}}){
 const bound=structuredClone(principal),scope=new AsyncLocalStorage(),gatewayOptions={}
 for(const [method,spec] of Object.entries(specs)){
  gatewayOptions[spec.provider]=input=>{
   const active=scope.getStore(),s=input?.subject,p=input?.principal
   if(!active?.live||active.used||active.method!==method||typeof providers[spec.provider]!=='function')return null
   const r=active.request
   if(p?.actorId!==bound.actorId||p?.tenantId!==bound.tenantId||!p.roles?.includes('DATA_BP')||s?.tenantId!==bound.tenantId||!bound.projectIds?.includes(s.projectId)||s.demandId!==r.demandId||s.aggregateRevision!==r.expectedRevision||input.subjectHash!==r.subjectHash||!spec.match(s,r,input))return null
   const independent=providers[spec.provider](structuredClone(input))
   if(independent?.subjectHash!==input.subjectHash||!text(independent.evidenceRef))return null
   active.used=true
   return {...structuredClone(independent),...(method==='resolveReviewedIssue'?{decisionId:input.decisionId,reviewHash:input.reviewHash}:{}),subjectHash:input.subjectHash,actorId:bound.actorId,humanConfirmed:true,authorizationId:active.authorizationId}
  }
 }
 for(const key of ['verifyConsumption','assessImpact','resolveQualitySource','executeQualityRule','authorizeNativeRelease','authorizeReservedNativeRelease','authorizeNativeChangeCancellation','resolveResponsibility','authorizeResponsibilityReview']){
  if(typeof providers[key]==='function')gatewayOptions[key]=providers[key]
 }
 return Object.freeze({gatewayOptions:Object.freeze(gatewayOptions),async run(method,request,execute){
  const spec=Object.hasOwn(specs,method)?specs[method]:null
  if(!spec||!bound.roles?.includes('DATA_BP'))fail('FORBIDDEN')
  if(typeof providers[spec.provider]!=='function')fail('CAPABILITY_UNAVAILABLE')
  if(request?.humanConfirmed!==true)fail('HUMAN_CONFIRMATION_REQUIRED')
  if(Object.keys(request).some(k=>![...common,...spec.fields].includes(k))||!text(request.demandId)||!digest(request.subjectHash)||!text(request.commandId)||!text(request.idempotencyKey)||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1||!spec.fields.every(k=>k.endsWith('Revision')?Number.isSafeInteger(request[k])&&request[k]>0:text(request[k])))fail('INVALID_INPUT')
  const active={method,request:structuredClone(request),authorizationId:randomUUID(),live:true,used:false}
  const {humanConfirmed,subjectHash,reviewHash,...rest}=active.request
  const forwarded=method==='baselineAgreement'?{...rest,subjectHash}:rest
  try{return await scope.run(active,()=>execute(structuredClone(forwarded)))}finally{active.live=false}
 }})
}
