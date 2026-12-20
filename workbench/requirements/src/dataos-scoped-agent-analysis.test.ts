import {describe,it,expect,vi} from 'vitest'
import {createDataOSAuthority} from './dataos-authority.ts'
import {createScopedAgentAnalysis} from './dataos-scoped-agent-analysis.ts'
import {createSqliteReviewGateway} from './sqlite-gateway.mjs'
import type {AnalysisConnector} from './analysis-tool.ts'

describe('trusted Agent investigation scope',()=>{
 it('uses actual assigned demand and SQLite writes; rejects foreign instance, cross-demand, forged scope and revocation',async()=>{
  const business={tenantId:'t',actorId:'business',roles:['BUSINESS'],projectIds:['p']}
  const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
  const businessContext={},bpContext={}
  const authority=createDataOSAuthority(auth=>createSqliteReviewGateway({path:':memory:',authenticate:context=>context===businessContext?business:context===bpContext?bp:auth(context)}))
  const gateway=authority.gateway,peer={signal:new AbortController().signal}
  const agent={session:{id:'s1'}},other={session:{id:'s2'}}
  const active=new Set<object>([agent,other])
  const search=vi.fn<AnalysisConnector['search']>(async()=>[])
  try{
   for(const [d,s] of [['d1','s1'],['d2','s2']] as const){
    await gateway.submitDemand(businessContext,{demandId:d,projectId:'p',title:d,commandId:'submit-'+d,idempotencyKey:'submit-'+d,intake:{message:'Monthly review',sourceRefs:[],attachments:[]}})
    await gateway.advanceDemand(bpContext,{demandId:d,next:'ANALYZING',expectedRevision:1,commandId:'claim-'+d,idempotencyKey:'claim-'+d})
    await gateway.bindDemandSession(bpContext,{demandId:d,sessionId:s})
   }
   const scoped=createScopedAgentAnalysis(authority,{search},a=>active.has(a))
   const signal=new AbortController().signal
   expect(await scoped.dependencies.resolveExecution!({agent,signal,demandId:'d1'})).toBeNull()
   expect(()=>scoped.bindAgent(agent,peer)).toThrow('FORBIDDEN')
   const revoke=authority.bind(peer,bp,Date.now()+60000)
   const release=scoped.bindAgent(agent,peer)
   expect(await scoped.dependencies.resolveExecution!({agent:{session:{id:'s1'}},signal,demandId:'d1'})).toBeNull()
   await expect(scoped.dependencies.resolveExecution!({agent,signal,demandId:'d2'})).rejects.toThrow('FORBIDDEN')
   const call=await scoped.dependencies.resolveExecution!({agent,signal,demandId:'d1'})
   if(!call)throw Error('missing scope')
   expect(call.principal.projectIds).toEqual(['p'])
   const ref={kind:'DataOSGovernanceReference',demandId:'d1',projectId:'p',sessionId:'s1',aggregateRevision:2,agreementRevision:1,agreementHash:'a'.repeat(64),verificationRevision:1,authorized:false}
   await expect(scoped.dependencies.readGovernanceReference!(call.principal,'d1',ref,call.signal)).rejects.toThrow('REFERENCE_UNAVAILABLE')
   await expect(scoped.dependencies.readGovernanceReference!(call.principal,'d1',{...ref,sessionId:'s2'},call.signal)).rejects.toThrow('FORBIDDEN')
   await expect(scoped.dependencies.readGovernanceReference!(call.principal,'d2',{...ref,demandId:'d2'},call.signal)).rejects.toThrow('FORBIDDEN')
   expect(await scoped.dependencies.loadDemandState!(call.principal,'d1',call.signal)).toMatchObject({demand:{demandId:'d1'}})
   await expect(scoped.dependencies.loadDemandState!(call.principal,'d2',call.signal)).rejects.toThrow('FORBIDDEN')
   await expect(scoped.dependencies.loadDemandState!(call.principal,'d1',signal)).rejects.toThrow('FORBIDDEN')
   await scoped.dependencies.saveIntentDraft!(call.principal,{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Dashboard'}]}},call.signal)
   expect((await gateway.getDemand(bpContext,{demandId:'d1'})).revision).toBe(3)
   expect((await gateway.getDemand(bpContext,{demandId:'d2'})).revision).toBe(2)
   await scoped.dependencies.connector.search({kind:'ASSET',tenantId:'t',principal:call.principal,demandId:'d1',query:'renewal',sourceRefs:[],limit:10,signal:call.signal})
   expect(search).toHaveBeenCalledTimes(1)
   await expect(scoped.dependencies.connector.search({kind:'ASSET',tenantId:'t',principal:call.principal,demandId:'d2',query:'renewal',sourceRefs:[],limit:10,signal:call.signal})).rejects.toThrow('FORBIDDEN')
   authority.invalidate()
   expect(call.signal.aborted).toBe(true)
   await expect(scoped.dependencies.resolveExecution!({agent,signal,demandId:'d1'})).rejects.toThrow('FORBIDDEN')
   release()
   const next=scoped.bindAgent(agent,peer)
   const fresh=await scoped.dependencies.resolveExecution!({agent,signal,demandId:'d1'})
   if(!fresh)throw Error('missing renewed scope')
   revoke();expect(fresh.signal.aborted).toBe(true)
   await expect(scoped.dependencies.loadDemandState!(fresh.principal,'d1',fresh.signal)).rejects.toThrow()
   next()
  }finally{authority.close();gateway.close()}
 })
})
