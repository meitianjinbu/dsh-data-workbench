/** Trusted local host only. Confirmation is scoped to one asynchronous command,
 * never an Agent tool, global approval flag or production identity provider.
 */
import {AsyncLocalStorage} from 'node:async_hooks'
import {randomUUID} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'

const roles={reviewNativeProposal:'DATA_BP',approveNativeProposal:'DATA_OWNER'}
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const text=value=>typeof value==='string'&&value.trim().length>0
const fail=code=>{throw new DemandCommandError(code)}

export function createHostConfirmation(principal){
 const scope=new AsyncLocalStorage()
 const bound=structuredClone(principal)
 const proof=(method,input)=>{
  const active=scope.getStore()
  if(!active||!active.live||active.method!==method||active.used)return null
  const {principal:p,subject,subjectHash,reviewHash}=input??{}
  if(p?.actorId!==bound.actorId||p?.tenantId!==bound.tenantId||!p?.roles?.includes(roles[method])||
   subject?.tenantId!==bound.tenantId||!bound.projectIds?.includes(subject?.projectId)||
   subject?.demandId!==active.request.demandId||subject?.proposalId!==active.request.proposalId||
   subjectHash!==active.request.subjectHash)return null
  if(method==='approveNativeProposal'&&(!bound.domainIds?.includes(subject.domainId)||reviewHash!==active.request.reviewHash))return null
  active.used=true
  return {actorId:bound.actorId,subjectHash,...(method==='approveNativeProposal'?{reviewHash}:{}),humanConfirmed:true,authorizationId:active.authorizationId}
 }
 return Object.freeze({
  authorizeNativeProposalReview:input=>proof('reviewNativeProposal',input),
  authorizeNativeProposalApproval:input=>proof('approveNativeProposal',input),
  async run(method,request,execute){
   if(!Object.hasOwn(roles,method)||!bound.roles?.includes(roles[method]))fail('FORBIDDEN')
   if(request?.humanConfirmed!==true)fail('HUMAN_CONFIRMATION_REQUIRED')
   if(!text(request.demandId)||!text(request.proposalId)||!hash(request.subjectHash)||
    !text(request.commandId)||!text(request.idempotencyKey)||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1||
    (method==='approveNativeProposal'&&!hash(request.reviewHash)))fail('INVALID_INPUT')
   const {humanConfirmed,...forwarded}=structuredClone(request)
   const active={method,request:forwarded,authorizationId:randomUUID(),live:true,used:false}
   try{return await scope.run(active,()=>execute(structuredClone(forwarded)))}
   finally{active.live=false}
  }
 })
}
