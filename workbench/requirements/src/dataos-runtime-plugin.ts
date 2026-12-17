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

export interface DataOSRuntimeOptions {
 readonly host:HostOptions
 readonly connector:AnalysisConnector
 /** Verify exact tenant, BP assignment, project, demand, expiry and revocation. */
 readonly authorizeAgent:ManagedAgentPolicy<Agent>
 /** Optional verified preflight for explicit cold demand restoration. */
 readonly authorizeRestore?:DemandRestorePolicy
}

/** Mount the native Remote, tool registry and scoped execution under one plugin
 * lifetime. Native Agent creation/resume obtains a fresh deployment decision,
 * not an identity recovered from the previously persisted Session. */
export async function installDataOSRuntime(ctx:Context,options:DataOSRuntimeOptions){
 if(typeof options?.authorizeAgent!=='function'||typeof options?.connector?.search!=='function')throw Error('DATAOS_RUNTIME_POLICY_REQUIRED')
 let executionReader:ExecutionReader|undefined
 const authority=installDataOSAuthority(ctx,options.host,{inspect:async(context,work,signal)=>executionReader?executionReader.inspect(context,work,signal):'unavailable'})
 const execution=await installDataOSScopedExecution(ctx,authority,options.connector)
 executionReader=execution
 const restoration=createDataOSDemandRestoration(authority,options.authorizeRestore,options.authorizeAgent,{
  get:sessionId=>ctx.agents.get(brandString<SessionId>(sessionId)),
  resume:(sessionId,signal,setup)=>ctx.agents.resume({
   resumeSessionId:brandString<SessionId>(sessionId),signal,setup:(_agentCtx,agent)=>setup(agent),
  }),
 })
 const managed=createManagedAgentGrants<Agent>(authority,restoration.authorizeAgent,agent=>ctx.agents.get(agent.id)===agent,execution.bindAgent)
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
  /** Trusted assignment/re-authorization path for an already live Agent. */
  refreshAgent:(agent:Agent,signal?:AbortSignal)=>managed.refresh(agent,'refresh',signal),
  releaseAgent:managed.release,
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
