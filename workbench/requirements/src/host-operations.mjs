/** Host-only surface. Never register these methods as Agent tools.
 * Authentication, scope and authorization decisions remain owned by the gateway.
 */
import {randomUUID} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'

const text=value=>typeof value==='string'&&value.trim().length>0
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const fail=()=>{throw new DemandCommandError('INVALID_INPUT')}
const common=['listCollaborationTasks','listDemandTasks','getDemand','loadDemandState','getInitialIntake','getCollaboration','getFulfillment']
const operations=Object.freeze({
 BUSINESS:[...common,'answerCollaboration'],
 DATA_BP:[...common,'answerCollaboration','advanceDemand','getAgreementDraft','getAgreementBaseline','listNativeProposalTasks','getNativeProposal','reviewNativeProposal','prepareIssueDecision','recordIssueReview','getIssueReview','inspectIssueResolution','inspectReviewedResolution','prepareReviewedResolution','resolveReviewedIssue','saveIssueObligations','listIssueDrafts','listIssueEvidence','readDemandSourceFragment','readDemandOriginal','getDomainArtifact','prepareAgreementBaseline','baselineAgreement','getDeliveryWork','getComponentState','prepareHandoffComponent','prepareRehandoffComponent','prepareFulfillment','handoffComponent','listComponentHandoffs','recordConsumptionVerification','listConsumptionVerifications','invalidateComponents','listComponentInvalidations','rehandoffComponent','fulfillDemand'],
 DATA_OWNER:['prepareResponsibilityReview','recordResponsibilityReview','listNativeProposalTasks','getNativeProposal','approveNativeProposal','getNativeRevision','getNativeRelease','getNativeActiveHead','prepareNativeRelease','prepareReservedNativeRelease','executeNativeReleaseQuality','publishNativeRelease','publishReservedNativeRelease','prepareNativeChangeCancellation','cancelNativeChange','getNativeQualityEvidence']
})
export function createHostOperations({gateway,context,role,projectId}={}){
 if(!object(gateway)||context==null||!Object.hasOwn(operations,role)||!text(projectId))fail()
 const host=Object.create(null)
 for(const method of operations[role]){
  if(typeof gateway[method]!=='function')continue
  host[method]=async request=>{
   if(!object(request)||['principal','actorId','tenantId','roles','context','projectId'].some(key=>Object.hasOwn(request,key)))fail()
   return gateway[method](context,structuredClone(request))
  }
 }
 if(role==='BUSINESS'&&typeof gateway.submitDemand==='function'){
  host.submit=async request=>{
   if(!object(request)||Object.keys(request).some(k=>!['message','title','requestId','sourceRefs','attachments','materials','originals'].includes(k))||!text(request.message))fail()
   if(request.requestId!==undefined&&!text(request.requestId))fail()
   if(request.title!==undefined&&!text(request.title))fail()
   const id=request.requestId??randomUUID()
   const title=request.title??Array.from(request.message.trim()).slice(0,120).join('')
   const sourceRefs=request.sourceRefs??[],attachments=request.attachments??[]
   if(!Array.isArray(sourceRefs)||!Array.isArray(attachments))fail()
   return gateway.submitDemand(context,{demandId:id,title,projectId,commandId:id,idempotencyKey:id,intake:structuredClone({message:request.message,sourceRefs,attachments}),...(request.materials===undefined?{}:{materials:structuredClone(request.materials)}),...(request.originals===undefined?{}:{originals:structuredClone(request.originals)})})
  }
 }
 return Object.freeze(host)
}
