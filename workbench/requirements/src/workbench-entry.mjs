import {randomUUID} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'
const fail=code=>{throw new DemandCommandError(code)}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const roleSections={BUSINESS:['questions','demands'],DATA_BP:['questions','proposals','demands'],DATA_OWNER:['proposals']}
const sectionMethods={questions:'listCollaborationTasks',proposals:'listNativeProposalTasks',demands:'listDemandTasks'}
const confirmed=new Set(['reviewNativeProposal','approveNativeProposal','baselineAgreement','resolveReviewedIssue','handoffComponent','rehandoffComponent','fulfillDemand','recordResponsibilityReview','publishNativeRelease','publishReservedNativeRelease','cancelNativeChange'])
/** Host UI contract. Actual execution remains in the authenticated operations
 * object, including fresh revision and independent authorization checks. */
export function createWorkbenchEntry({role,operations}){
 if(!Object.hasOwn(roleSections,role)||!obj(operations))fail('INVALID_INPUT')
 const perform=async(method,request)=>{
  if(!Object.hasOwn(operations,method)||typeof operations[method]!=='function')fail('FORBIDDEN')
  if(!obj(request)||['principal','actorId','tenantId','roles','context','projectId'].some(k=>Object.hasOwn(request,k)))fail('INVALID_INPUT')
  if(confirmed.has(method)&&request.humanConfirmed!==true)fail('HUMAN_CONFIRMATION_REQUIRED')
  return operations[method](structuredClone(request))
 }
 const section=async(id,cursor,limit)=>{
  const method=sectionMethods[id]
  const page=await perform(method,{limit,...(cursor===undefined||cursor===null?{}:{after:cursor})})
  return {id,nextCursor:page.nextCursor,items:page.items.map(item=>({...item,operation:id==='questions'?'answerCollaboration':id==='proposals'?(role==='DATA_OWNER'?'approveNativeProposal':'reviewNativeProposal'):item.action==='CLAIM'?'advanceDemand':'getDemand'}))}
 }
 return Object.freeze({
  async home({cursors={},limit=20}={}){
   if(!obj(cursors)||!Number.isSafeInteger(limit)||limit<1||limit>100||Object.keys(cursors).some(k=>!roleSections[role].includes(k)))fail('INVALID_INPUT')
   const ids=roleSections[role].filter(id=>typeof operations[sectionMethods[id]]==='function')
   return {role,sections:await Promise.all(ids.map(id=>section(id,cursors[id],limit))),canSubmit:typeof operations.submit==='function'}
  },
  perform,
  async delivery({demandId}){
   if(role!=='DATA_BP')fail('FORBIDDEN')
   const work=await perform('getDeliveryWork',{demandId}),actions=[]
   const add=(operation,prepare,extra={})=>{
    const id=randomUUID()
    actions.push({operation,prepare,request:{demandId,expectedRevision:work.expectedRevision,agreementHash:work.agreementHash,commandId:id,idempotencyKey:id,...extra},requiresHumanConfirmation:confirmed.has(operation)})
   }
   for(const c of work.components){
    if(c.action==='HANDOFF')add('handoffComponent','prepareHandoffComponent',{componentId:c.componentId})
    if(c.action==='REPAIR')add('rehandoffComponent','prepareRehandoffComponent',{componentId:c.componentId,verificationRevision:work.verificationRevision})
   }
   if(work.nextAction==='VERIFY_CONSUMPTION')add('recordConsumptionVerification',null)
   if(work.nextAction==='ASSESS_IMPACT')add('invalidateComponents',null,{verificationRevision:work.verificationRevision})
   if(work.nextAction==='CONFIRM_FULFILLMENT')add('fulfillDemand','prepareFulfillment',{verificationRevision:work.verificationRevision})
   return {work,actions}
  }
 })
}
