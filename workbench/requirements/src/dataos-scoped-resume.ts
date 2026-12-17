/** Trusted exact-demand routing. Durable queue remains the domain outbox;
 * this registry contains only revocable live Agent capabilities, never answers. */
import type {DataOSAuthority} from './dataos-authority.ts'
import type {BusinessAnswerScope,DomainReviewGateway} from './domain-gateway.ts'
import type {AnalysisPluginDependencies,TrustedPrincipal} from './analysis-tool.ts'
import {createResumeDispatcher,createResumeWakeController,type ResumeEvent,type ResumeReceipt} from './resume-dispatch.mjs'

type Peer=Parameters<DataOSAuthority['lease']>[0]
type Gateway=Pick<DomainReviewGateway,'resolveDemandProductPort'|'getDemandSession'|'pendingResumeEvents'|'acknowledgeResume'>
type Resolve=NonNullable<AnalysisPluginDependencies['resolveExecution']>
type Deliver=(event:Readonly<ResumeEvent>,options:{context:unknown;signal:AbortSignal;expectedAgent:object})=>Promise<ResumeReceipt>
export type ScopedWakeResult={status:'settled';acknowledged:number}|{status:'pending';reason:'no-grant'|'delivery-failed'|'revoked'}
type Entry={agent:object;signal:AbortSignal;wake:()=>Promise<ScopedWakeResult>;close:()=>Promise<void>}
const route=(scope:BusinessAnswerScope)=>JSON.stringify([scope.tenantId,scope.projectId,scope.demandId])
const pending=(reason:'no-grant'|'delivery-failed'|'revoked'):ScopedWakeResult=>({status:'pending',reason})
const deny=():never=>{throw Error('FORBIDDEN')}

export function createScopedResumeRegistry<G extends Gateway>(authority:DataOSAuthority<G>,resolveExecution:Resolve,deliver:Deliver){
 const entries=new Map<string,Entry>(),retiring=new Map<string,Promise<void>>()
 let closed=false
 const gateway=authority.gateway
 async function stop(key:string,entry:Entry){
  if(entries.get(key)!==entry)return retiring.get(key)
  entries.delete(key)
  // Serialize a subsequent grant against the previous delivery cleanup.
  const stopping=Promise.resolve().then(()=>entry.close()).finally(()=>{if(retiring.get(key)===stopping)retiring.delete(key)})
  retiring.set(key,stopping)
  await stopping
 }
 async function register(agent:object,peer:Peer,demandId:string){
  if(closed||typeof demandId!=='string'||!demandId.trim())return deny()
  const pinned=authority.lease(peer)
  if(!pinned)return deny()
  const principal=authority.principalForContext(pinned.context)
  if(!principal?.roles.includes('DATA_BP'))return deny()
  const execution=await resolveExecution({agent,signal:pinned.signal,demandId})
  const scopedProject=(p:TrustedPrincipal|undefined):string|undefined=>{
   const projectId=p?.projectIds?.[0]
   if(!p||p.tenantId!==principal.tenantId||p.actorId!==principal.actorId||p.roles.length!==1||p.roles[0]!=='DATA_BP'||p.projectIds?.length!==1||!projectId||!principal.projectIds?.includes(projectId))return undefined
   return projectId
  }
  const projectId=scopedProject(execution?.principal)
  if(!execution||!projectId)return deny()
  const scope={tenantId:principal.tenantId,projectId,demandId}
  const lease=authority.lease(peer,execution.signal)
  if(!lease)return deny()
  const binding=await gateway.getDemandSession(lease.context,{demandId})
  lease.signal.throwIfAborted()
  if(!binding||binding.demandId!==demandId||binding.projectId!==projectId||!('session' in agent)||!agent.session||typeof agent.session!=='object'||!('id' in agent.session)||agent.session.id!==binding.sessionId)return deny()
  const sessionId=binding.sessionId,key=route(scope)
  await retiring.get(key)
  if(closed||entries.has(key)||lease.signal.aborted)return deny()
  const dispatch=createResumeDispatcher<unknown>({gateway,deliver:async(event,options)=>{
   if(event.demandId!==demandId||event.sessionId!==sessionId||!options.signal)return deny()
   const current=await resolveExecution({agent,signal:options.signal,demandId})
   if(!current||scopedProject(current.principal)!==projectId)return deny()
   current.signal.throwIfAborted()
   return deliver(event,{context:options.context,signal:current.signal,expectedAgent:agent})
  }})
  const controller=createResumeWakeController({context:lease.context,recover:async(context,{signal})=>dispatch(context,demandId,AbortSignal.any([signal,lease.signal]))})
  let entry:Entry
  const revoke=()=>{void stop(key,entry).catch(()=>{/* pending outbox retains recovery */})}
  entry={agent,signal:lease.signal,wake:async()=>{
   if(lease.signal.aborted)return pending('revoked')
   try{
    const result=await controller.wake()
    return result?{status:'settled',acknowledged:result.acknowledged}:pending('revoked')
   }catch{return pending(lease.signal.aborted?'revoked':'delivery-failed')}
  },close:async()=>{
   lease.signal.removeEventListener('abort',revoke)
   // Controller close can reject on a delivery failure; the outbox is never lost.
   await controller.close().catch(()=>{})
  }}
  entries.set(key,entry)
  lease.signal.addEventListener('abort',revoke,{once:true})
  if(lease.signal.aborted){await stop(key,entry);return deny()}
  const initial=entry.wake()
  return {initial,close:()=>stop(key,entry)}
 }
 return {
  register,
  async notify(scope:BusinessAnswerScope):Promise<ScopedWakeResult>{
   return entries.get(route(scope))?.wake()??pending('no-grant')
  },
  async releaseAgent(agent:object){await Promise.all([...entries].filter(([,entry])=>entry.agent===agent).map(([key,entry])=>stop(key,entry)))},
  async close(){closed=true;await Promise.all([...entries].map(([key,entry])=>stop(key,entry)));await Promise.all([...retiring.values()])},
 }
}
