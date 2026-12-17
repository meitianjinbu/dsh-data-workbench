/** Native DSH composition for deployment-owned, explicit Agent grants. */
import type {} from './dataos-host-plugin.ts'
import type {Context} from '@deepseek-ai/cordis'
import type {Agent} from '@deepseek-ai/dsh-agent'
import type {DataOSAuthority} from './dataos-authority.ts'
import type {DomainReviewGateway} from './domain-gateway.ts'
import type {AnalysisConnector} from './analysis-tool.ts'
import {createScopedAgentAnalysis} from './dataos-scoped-agent-analysis.ts'
import {createNativeResumeReceiver} from './native-resume-receiver.mjs'
import {createScopedResumeRegistry} from './dataos-scoped-resume.ts'

type Peer=Parameters<DataOSAuthority['lease']>[0]
/** The deployment must bind a verified BP peer to the exact live Agent/demand.
 * No persisted session row, business reply, or model input creates such grants. */
export async function installDataOSScopedExecution<G extends DomainReviewGateway>(ctx:Context,authority:DataOSAuthority<G>,connector:AnalysisConnector){
 const scoped=createScopedAgentAnalysis(authority,connector,agent=>ctx.agents.list().some(a=>a===agent))
 await ctx.plugin(scoped.plugin)
 const receive=createNativeResumeReceiver({agents:ctx.agents,sessions:ctx.sessions,
  resumeOptions:async()=>{throw Error('EXPLICIT_LIVE_AGENT_GRANT_REQUIRED')},
  retainHandle:()=>{throw Error('UNEXPECTED_AGENT_RESTORE')},
 })
 const registry=createScopedResumeRegistry(authority,scoped.dependencies.resolveExecution!,receive)
 ctx.on('dataos/business-answer-committed',scope=>{void registry.notify(scope).catch(()=>{})})
 ctx.on('agent/disposed',({agent})=>{void registry.releaseAgent(agent).catch(()=>{})})
 ctx.effect(()=>()=>registry.close(),'dataos: scoped resume lifetime')
 return {
  async bindAgent(agent:Agent,peer:Peer,demandId:string){
   const revoke=scoped.bindAgent(agent,peer)
   try{
    const binding=await registry.register(agent,peer,demandId)
    return {initial:binding.initial,close:async()=>{revoke();await binding.close()}}
   }catch(error){revoke();throw error}
  },
  retry:registry.notify,
  inspect:registry.inspect,
 }
}
