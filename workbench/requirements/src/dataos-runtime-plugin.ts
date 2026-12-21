/** Programmatic DSH Host plugin. Deployment policy supplies verified identity
 * and ACL-enforcing connectors; nothing here authorizes a browser or model. */
import type {Context} from '@deepseek-ai/cordis'
import type {Agent} from '@deepseek-ai/dsh-agent'
import type {SessionId} from '@deepseek-ai/dsh-session'
import {brandString} from '@deepseek-ai/dsh-brand'
import {installDataOSAuthority,type HostOptions} from './dataos-host-plugin.ts'
import DataOSRemote from './dataos-remote.ts'
import {installDataOSScopedExecution} from './dataos-scoped-execution.ts'
import {createManagedAgentGrants,type ManagedAgentPolicy} from './dataos-managed-grants.ts'
import {createDataOSDemandRestoration,type DemandRestorePolicy} from './dataos-demand-restoration.ts'
import type {ExecutionReader} from './dataos-analysis-reader.ts'
import type {AnalysisConnector} from './analysis-tool.ts'
import type {SqliteReviewGateway} from './sqlite-gateway.mjs'
import {createScopedProfessionalAgent,registerNativeProfessionalTools,dispatchNativeProfessionalReview} from './dataos-professional-agent.ts'

export interface DataOSRuntimeOptions {
 readonly host:HostOptions
 readonly connector:AnalysisConnector
 /** Verify exact tenant, BP assignment, project, demand, expiry and revocation. */
 readonly authorizeAgent:ManagedAgentPolicy<Agent>
 /** Optional verified preflight for explicit cold demand restoration. */
 readonly authorizeRestore?:DemandRestorePolicy
 /** Opt in to explicit, read-only professional Agent binding by trusted dispatch. */
 readonly enableProfessionalAgents?:true
 /** Separately opt in to browser-triggered advisory turns on a dedicated, previously authorized Agent. */
 readonly enableProfessionalDelegation?:true
}

/** Mount the native Remote, tool registry and scoped execution under one plugin
 * lifetime. Native Agent creation/resume obtains a fresh deployment decision,
 * not an identity recovered from the previously persisted Session. */
export async function installDataOSRuntime(ctx:Context,options:DataOSRuntimeOptions){
 if(typeof options?.authorizeAgent!=='function'||typeof options?.connector?.search!=='function')throw Error('DATAOS_RUNTIME_POLICY_REQUIRED')
 if(options.enableProfessionalDelegation&&!options.enableProfessionalAgents)throw Error('PROFESSIONAL_AGENT_POLICY_REQUIRED')
 let executionReader:ExecutionReader|undefined
 // A professional Agent is dedicated for its lifetime; it cannot acquire
 // a BP grant via refresh or reuse of its native session.
 const professionalMode=new WeakSet<Agent>(),bpMode=new WeakSet<Agent>(),professionalBinding=new WeakMap<Agent,object>()
 let professional:ReturnType<typeof createScopedProfessionalAgent<SqliteReviewGateway>>|undefined
 const authority=installDataOSAuthority(ctx,options.host,{inspect:async(context,work,signal)=>executionReader?executionReader.inspect(context,work,signal):'unavailable'},options.enableProfessionalAgents===true?(principal,item)=>professional?.lookup(principal,item):undefined,options.enableProfessionalDelegation===true?{
  read:(principal,item)=>professional?.reviewState(principal,item),
  observe:async(context,principal,item,signal)=>professional?professional.observe(context,principal,item,signal):{},
  delegate:async(context,request,signal)=>professional?professional.delegate(context,request,signal):{status:'unavailable',authorized:false},
  stop:async(context,request,signal)=>professional?professional.stop(context,request,signal):{status:'unavailable',authorized:false}
 }:undefined)
 const execution=await installDataOSScopedExecution(ctx,authority,options.connector)
 executionReader=execution
 if(options.enableProfessionalAgents===true){
  const service=createScopedProfessionalAgent(authority,agent=>'id' in agent&&typeof agent.id==='string'&&ctx.agents.get(brandString<SessionId>(agent.id))===agent,registerNativeProfessionalTools,options.enableProfessionalDelegation===true?dispatchNativeProfessionalReview:undefined)
  professional=service
  ctx.effect(()=>()=>service.close(),'dataos: professional Agent grants')
  ctx.on('agent/disposed',({agent})=>{professionalBinding.delete(agent);service.releaseAgent(agent)})
 }
 const restoration=createDataOSDemandRestoration(authority,options.authorizeRestore,options.authorizeAgent,{
  get:sessionId=>ctx.agents.get(brandString<SessionId>(sessionId)),
  resume:(sessionId,signal,setup)=>ctx.agents.resume({
   resumeSessionId:brandString<SessionId>(sessionId),signal,setup:(_agentCtx,agent)=>setup(agent),
  }),
 })
 const managed=createManagedAgentGrants<Agent>(authority,restoration.authorizeAgent,agent=>ctx.agents.get(agent.id)===agent&&!professionalMode.has(agent),async(agent,peer,demandId)=>{bpMode.add(agent);return execution.bindAgent(agent,peer,demandId)})
 ctx.effect(()=>()=>{restoration.close();return managed.close()},'dataos: managed Agent grants and restoration')
 ctx.on('agent/created',async({agent,source,signal})=>{
  // Only binding is awaited; awaiting recovery here would deadlock native creation.
  const result=await managed.refresh(agent,source,signal)
  restoration.completeCreated(agent,source,result)
 })
 ctx.on('agent/disposed',({agent})=>{void managed.release(agent).catch(error=>ctx.logger.warn('DataOS Agent grant cleanup failed: '+String(error)))})
 await ctx.plugin(DataOSRemote)
 return {
  authority,
  /** Trusted dispatch only; this is not a Remote or model API. */
  bindProfessionalAgent:professional?async(agent:Agent,peer:Parameters<NonNullable<typeof professional>['bindAgent']>[1],scope:Parameters<NonNullable<typeof professional>['bindAgent']>[2])=>{
   if(ctx.agents.get(agent.id)!==agent||bpMode.has(agent))throw Error('FORBIDDEN')
   const service=professional!
   professionalMode.add(agent)
   const token={};professionalBinding.set(agent,token)
   service.releaseAgent(agent)
   await managed.release(agent)
   if(professionalBinding.get(agent)!==token||ctx.agents.get(agent.id)!==agent)throw Error('FORBIDDEN')
   return service.bindAgent(agent,peer,scope)
  }:undefined,
  /** Trusted assignment/re-authorization path for an already live Agent. */
  refreshAgent:(agent:Agent,signal?:AbortSignal)=>managed.refresh(agent,'refresh',signal),
  releaseAgent:(agent:Agent)=>{professionalBinding.delete(agent);professional?.releaseAgent(agent);return managed.release(agent)},
  retry:execution.retry,
  /** Trusted deployment startup/dispatch path, never a Remote or model tool. */
  restoreDemand:restoration.restore,
 }
}

declare module '@deepseek-ai/cordis' {
 interface Context {dataosRuntime:Awaited<ReturnType<typeof installDataOSRuntime>>}
}

/** Construct a Loader/Cordis plugin with programmatic deployment dependencies.
 * Do not supply policy callbacks from untrusted wire or model inputs. */
export function createDataOSRuntimePlugin(options:DataOSRuntimeOptions){
 return {name:'dataos-runtime',inject:['typert','agents','sessions','tools',...(options.authorizeRestore?['sessionPersistence']:[])],async apply(ctx:Context){
  ctx.provide('dataosRuntime',await installDataOSRuntime(ctx,options))
 }}
}
