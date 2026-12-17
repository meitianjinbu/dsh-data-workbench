/** Trusted cold restoration of an explicitly delegated demand through DSH.
 * Persisted routing data identifies the session but never authorizes its load. */
import type {DataOSAuthority,AuthorityLease} from './dataos-authority.ts'
import type {DomainReviewGateway} from './domain-gateway.ts'
import type {ManagedAgentGrant,ManagedAgentPolicy,ManagedAgentSource,ManagedAgentResult} from './dataos-managed-grants.ts'
import type {ScopedWakeResult} from './dataos-scoped-resume.ts'

type Gateway=Pick<DomainReviewGateway,'resolveDemandProductPort'|'getDemandSession'>
type NativeAgent={readonly id:string;readonly session:{readonly id:string}}
interface NativeHandle<A> {agent:A;dispose():Promise<void>}
interface NativeRestorer<A> {
 get(sessionId:string):A|undefined
 resume(sessionId:string,signal:AbortSignal,setup:(agent:A)=>{commit():void}):Promise<NativeHandle<A>>
}
export type DemandRestorePolicy=(input:{demandId:string;signal:AbortSignal})=>ManagedAgentGrant|null|Promise<ManagedAgentGrant|null>
export type DemandRestoreResult<A>={status:'denied'|'already-live'|'busy'}|{status:'restored';agent:A;initial:Promise<ScopedWakeResult>;close():Promise<void>}
interface Ticket<A> {grant:ManagedAgentGrant;lease:AuthorityLease;agent?:A;initial?:Promise<ScopedWakeResult>}

const exact=(grant:ManagedAgentGrant,demandId:string)=>grant.demandId===demandId&&grant.principal.roles.length===1&&grant.principal.roles[0]==='DATA_BP'&&grant.principal.projectIds?.length===1&&!!grant.principal.projectIds[0]
const same=(expected:ManagedAgentGrant,actual:ManagedAgentGrant)=>exact(actual,expected.demandId)&&actual.principal.tenantId===expected.principal.tenantId&&actual.principal.actorId===expected.principal.actorId&&actual.principal.projectIds?.[0]===expected.principal.projectIds?.[0]

/** Authorize before accessing native session persistence, then independently
 * verify the actual resumed Agent in DSH's awaited publication event. */
export function createDataOSDemandRestoration<A extends NativeAgent,G extends Gateway>(authority:DataOSAuthority<G>,policy:DemandRestorePolicy|undefined,agentPolicy:ManagedAgentPolicy<A>,native:NativeRestorer<A>){
 const lifetime=new AbortController(),tickets=new WeakMap<A,Ticket<A>>(),opening=new Set<string>()
 const deny=():DemandRestoreResult<A>=>({status:'denied'})
 const authorizeAgent:ManagedAgentPolicy<A>=async input=>{
  const ticket=tickets.get(input.agent)
  const grant=await agentPolicy(input)
  if(!ticket)return grant
  if(ticket.lease.signal.aborted||input.source!=='resume'||!grant||!same(ticket.grant,grant)||grant.signal.aborted)return null
  // Preflight's temporary credential is disposed after publication; the two
  // independently verified policy revocations and minimum expiry govern execution.
  return {...grant,expiresAt:Math.min(ticket.grant.expiresAt,grant.expiresAt),signal:AbortSignal.any([ticket.grant.signal,grant.signal,lifetime.signal])}
 }
 function completeCreated(agent:A,source:ManagedAgentSource,result:ManagedAgentResult){
  const ticket=tickets.get(agent)
  if(!ticket)return
  if(ticket.lease.signal.aborted||source!=='resume'||result.status!=='granted')throw Error('DATAOS_RESTORE_GRANT_DENIED')
  ticket.initial=result.initial
 }
 async function restore(demandId:string,caller?:AbortSignal):Promise<DemandRestoreResult<A>>{
  if(!policy||lifetime.signal.aborted||caller?.aborted||!demandId.trim())return deny()
  const signal=AbortSignal.any([lifetime.signal,...(caller?[caller]:[])])
  const candidate=await policy({demandId,signal})
  if(!candidate||signal.aborted||candidate.signal.aborted||!exact(candidate,demandId))return deny()
  const expiresAt=candidate.expiresAt,policySignal=candidate.signal
  const peer={signal:AbortSignal.any([signal,policySignal])}
  const unbind=authority.bind(peer,candidate.principal,expiresAt)
  let ticket:Ticket<A>|undefined,sessionId:string|undefined,reserved=false
  try{
   const lease=authority.lease(peer)
   if(!lease)return deny()
   const principal=authority.principalForContext(lease.context)
   if(!principal)return deny()
   const grant={demandId,principal,expiresAt,signal:policySignal}
   const binding=await authority.gateway.getDemandSession(lease.context,{demandId})
   if(lease.signal.aborted||!binding||binding.demandId!==demandId||binding.projectId!==principal.projectIds?.[0]||!binding.sessionId)return deny()
   sessionId=binding.sessionId
   if(native.get(sessionId))return {status:'already-live'}
   if(opening.has(sessionId))return {status:'busy'}
   opening.add(sessionId);reserved=true
   const admission:Ticket<A>={grant,lease}
   ticket=admission
   const handle=await native.resume(sessionId,lease.signal,agent=>{
    if(agent.id!==binding.sessionId||agent.session.id!==binding.sessionId)throw Error('DATAOS_RESTORE_SESSION_MISMATCH')
    admission.agent=agent
    tickets.set(agent,admission)
    return {commit(){lease.signal.throwIfAborted()}}
   })
   if(handle.agent!==admission.agent||!admission.initial||lease.signal.aborted){
    await handle.dispose()
    throw Error('DATAOS_RESTORE_GRANT_DENIED')
   }
   return {status:'restored',agent:handle.agent,initial:admission.initial,close:()=>handle.dispose()}
  }finally{
   if(ticket?.agent)tickets.delete(ticket.agent)
   if(reserved&&sessionId)opening.delete(sessionId)
   unbind()
  }
 }
 return {restore,authorizeAgent,completeCreated,close:()=>lifetime.abort()}
}
