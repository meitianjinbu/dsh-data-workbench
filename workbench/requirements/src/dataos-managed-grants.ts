/** Deployment-owned execution leases, independent of browser connection lifetime. */
import type {DataOSAuthority} from './dataos-authority.ts'
import type {AnalysisPrincipal} from './analysis.mjs'
import type {ScopedWakeResult} from './dataos-scoped-resume.ts'

type Peer=Parameters<DataOSAuthority['lease']>[0]
export type ManagedAgentSource='startup'|'resume'|'clear'|'compact'|'refresh'
export interface ManagedAgentGrant {
 readonly demandId:string
 /** Exactly one BP project. The policy, not a session header, verifies delegation. */
 readonly principal:AnalysisPrincipal
 readonly expiresAt:number
 /** Deployment policy revocation, independent of the human's transport. */
 readonly signal:AbortSignal
}
export type ManagedAgentPolicy<A extends object>=(input:{agent:A;source:ManagedAgentSource;signal:AbortSignal})=>ManagedAgentGrant|null|Promise<ManagedAgentGrant|null>
interface Binding {initial:Promise<ScopedWakeResult>;close():Promise<void>}
interface Attempt {cancel:AbortController;ready:Promise<Binding|null>;stopping?:Promise<void>}
export type ManagedAgentResult={status:'denied'}|{status:'granted';initial:Promise<ScopedWakeResult>}

/** Own one revocable grant per exact Agent instance. Policy denial is not
 * permission to infer a principal from the domain's persisted session binding. */
export function createManagedAgentGrants<A extends object>(authority:DataOSAuthority,policy:ManagedAgentPolicy<A>,isLive:(agent:A)=>boolean,bindAgent:(agent:A,peer:Peer,demandId:string)=>Promise<Binding>){
 const attempts=new Map<A,Attempt>()
 let closed=false
 const deny=():ManagedAgentResult=>({status:'denied'})
 function stop(attempt:Attempt):Promise<void>{
  attempt.cancel.abort()
  return attempt.stopping??=attempt.ready.then(binding=>binding?.close(),()=>undefined)
 }
 async function release(agent:A){
  const attempt=attempts.get(agent)
  if(!attempt)return
  try{await stop(attempt)}finally{if(attempts.get(agent)===attempt)attempts.delete(agent)}
 }
 async function refresh(agent:A,source:ManagedAgentSource,initialization?:AbortSignal):Promise<ManagedAgentResult>{
  if(closed||!isLive(agent)||initialization?.aborted)return deny()
  const previous=attempts.get(agent)
  const cancel=new AbortController()
  const signal=AbortSignal.any([cancel.signal,...(initialization?[initialization]:[])])
  const active=()=>!closed&&!signal.aborted&&attempts.get(agent)===attempt&&isLive(agent)
  const attempt:Attempt={cancel,ready:Promise.resolve().then(async()=>{
   if(previous)await stop(previous)
   if(!active())return null
   const grant=await policy({agent,source,signal})
   if(!grant||!active()||grant.signal.aborted)return null
   const {principal,demandId}=grant
   if(principal.roles.length!==1||principal.roles[0]!=='DATA_BP'||principal.projectIds?.length!==1||!principal.projectIds[0]||!demandId.trim())throw Error('DATAOS_MANAGED_SCOPE_REQUIRED')
   const peer={signal:AbortSignal.any([signal,grant.signal])}
   const unbind=authority.bind(peer,principal,grant.expiresAt)
   const lease=authority.lease(peer)
   if(!lease){unbind();return null}
   const revoked=()=>{if(!cancel.signal.aborted&&attempts.get(agent)===attempt)void release(agent).catch(()=>{/* revoked execution remains unavailable */})}
   lease.signal.addEventListener('abort',revoked,{once:true})
   const detach=()=>{lease.signal.removeEventListener('abort',revoked);unbind()}
   try{
    const binding=await bindAgent(agent,peer,demandId)
    const cleanup=async()=>{detach();await binding.close()}
    if(!active()||lease.signal.aborted){await cleanup();return null}
    return {initial:binding.initial,close:cleanup}
   }catch(error){
    detach()
    if(!active()||peer.signal.aborted)return null
    throw error
   }
  })}
  attempts.set(agent,attempt)
  // Revoke synchronously when a new refresh takes ownership, before async cleanup.
  if(previous)void stop(previous).catch(()=>{/* replacement observes disposal failure */})
  try{
   const binding=await attempt.ready
   if(binding&&active())return {status:'granted',initial:binding.initial}
   await stop(attempt)
   if(attempts.get(agent)===attempt)attempts.delete(agent)
   return deny()
  }catch(error){
   cancel.abort()
   if(attempts.get(agent)===attempt)attempts.delete(agent)
   throw error
  }
 }
 let closing:Promise<void>|undefined
 return {refresh,release,close(){
  closed=true
  return closing??=Promise.all([...attempts.keys()].map(release)).then(()=>undefined)
 }}
}
