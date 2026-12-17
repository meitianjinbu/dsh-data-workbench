import {describe,it,expect,vi} from 'vitest'
import {createDataOSAuthority} from './dataos-authority.ts'
import {createSqliteReviewGateway} from './sqlite-gateway.mjs'
import {createScopedResumeRegistry} from './dataos-scoped-resume.ts'
import {createScopedAgentAnalysis} from './dataos-scoped-agent-analysis.ts'

describe('trusted exact-demand resume routing',()=>{
 it('preserves pending work without grant, routes only the matching scope, and retries after revocation using a fresh grant',async()=>{
  const business={tenantId:'t',actorId:'business',roles:['BUSINESS'],projectIds:['p']}
  const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
  const authority=createDataOSAuthority(auth=>createSqliteReviewGateway({path:':memory:',authenticate:auth}))
  const gateway=authority.gateway,businessPeer={signal:new AbortController().signal},bpPeer={signal:new AbortController().signal}
  authority.bind(businessPeer,business,Date.now()+60000)
  authority.bind(bpPeer,bp,Date.now()+60000)
  const b=authority.lease(businessPeer)!,p=authority.lease(bpPeer)!
  const agent={id:'s1',session:{id:'s1'},status:'idle'}
  const scoped=createScopedAgentAnalysis(authority,{search:async()=>[]},a=>a===agent)
  let failDelivery=false
  const deliver=vi.fn(async(event:{eventId:string;sessionId:string;demandId:string},{signal}:{context:unknown;signal?:AbortSignal})=>{
   signal?.throwIfAborted()
   if(failDelivery)throw Error('offline')
   return {eventId:event.eventId,sessionId:event.sessionId,durable:true as const}
  })
  const registry=createScopedResumeRegistry(authority,scoped.dependencies.resolveExecution!,deliver)
  const scope={tenantId:'t',projectId:'p',demandId:'d1'}
  const pending=()=>gateway.pendingResumeEvents(p.context,{demandId:'d1',limit:20})
  try{
   await gateway.submitDemand(b.context,{demandId:'d1',projectId:'p',title:'Renewal',commandId:'submit',idempotencyKey:'submit',intake:{message:'Monthly review',sourceRefs:[],attachments:[]}})
   await gateway.advanceDemand(p.context,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
   await gateway.bindDemandSession(p.context,{demandId:'d1',sessionId:'s1'})
   const intent=await gateway.saveIntentDraft(p.context,{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Dashboard'}]}})
   await gateway.reportIssueDraft(p.context,{demandId:'d1',expectedRevision:3,commandId:'issue',idempotencyKey:'issue',issueId:'i',question:'Scope?',intentRevision:intent.revision,intentHash:intent.contentHash})
   const q=await gateway.requestIssueCollaboration(p.context,{demandId:'d1',expectedRevision:4,commandId:'ask',idempotencyKey:'ask',issueId:'i',requestId:'q',targetRole:'BUSINESS',reason:'Clarify scope'})
   const {scope:committed}=await gateway.commitBusinessQuestionAnswer(b.context,{requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'answer',idempotencyKey:'answer'})
   expect(committed).toEqual(scope)
   expect(await registry.notify(scope)).toEqual({status:'pending',reason:'no-grant'})
   expect(await pending()).toHaveLength(1)
   const work=(await gateway.listAssignedWork(p.context,'s1')).items[0]!
   const inspect=()=>registry.inspect(p.context,work,p.signal)
   expect(await inspect()).toBe('not-authorized')
   expect(await registry.inspect(b.context,work,b.signal)).toBe('unavailable')
   await expect(registry.register(agent,bpPeer,'d1')).rejects.toThrow()
   const release=scoped.bindAgent(agent,bpPeer)
   failDelivery=true
   const first=await registry.register(agent,bpPeer,'d1')
   expect(await first.initial).toEqual({status:'pending',reason:'delivery-failed'})
   expect(await inspect()).toBe('idle')
   agent.status='running'
   expect(await inspect()).toBe('running')
   expect(await registry.inspect(p.context,{...work,sessionId:'other'},p.signal)).toBe('not-authorized')
   expect(await registry.notify({...scope,tenantId:'foreign'})).toEqual({status:'pending',reason:'no-grant'})
   expect(deliver).toHaveBeenCalledTimes(1)
   release()
   expect(await inspect()).toBe('not-authorized')
   await first.close()
   expect(await pending()).toHaveLength(1)
   const renewed=scoped.bindAgent(agent,bpPeer)
   failDelivery=false
   const next=await registry.register(agent,bpPeer,'d1')
   expect(await next.initial).toEqual({status:'settled',acknowledged:1})
   expect(await pending()).toHaveLength(0)
   expect(await registry.notify(scope)).toEqual({status:'settled',acknowledged:0})
   expect(deliver).toHaveBeenCalledTimes(2)
   renewed()
   await next.close()
  }finally{await registry.close();authority.close();gateway.close()}
 })
})
