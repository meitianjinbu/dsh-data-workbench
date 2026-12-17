import test from 'node:test'
import assert from 'node:assert/strict'
import {createDataOSAuthority} from '../src/dataos-authority.ts'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {createScopedResumeRegistry} from '../src/dataos-scoped-resume.ts'

test('exact-scope wake coalesces and leaves delivery pending if BP grant is revoked before acknowledgment',async()=>{
 const authority=createDataOSAuthority(auth=>createSqliteReviewGateway({path:':memory:',authenticate:auth}))
 const gateway=authority.gateway
 const bPeer={signal:new AbortController().signal},pPeer={signal:new AbortController().signal}
 authority.bind(bPeer,{tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']},Date.now()+60000)
 authority.bind(pPeer,{tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']},Date.now()+60000)
 const b=authority.lease(bPeer),p=authority.lease(pPeer)
 const agent={session:{id:'s1'},status:'idle'},scope={tenantId:'t',projectId:'p',demandId:'d1'}
 let grant=new AbortController(),deliveries=0,entered,unblock
 let started=new Promise(r=>entered=r),hold=new Promise(r=>unblock=r)
 const registry=createScopedResumeRegistry(authority,async({agent:candidate,signal,demandId})=>{
  if(candidate!==agent||grant.signal.aborted||demandId!=='d1')return null
  return {principal:{tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']},signal:AbortSignal.any([signal,grant.signal])}
 },async(event,{expectedAgent})=>{
  assert.equal(expectedAgent,agent)
  deliveries++
  entered()
  await hold
  return {eventId:event.eventId,sessionId:event.sessionId,durable:true}
 })
 try{
  await gateway.submitDemand(b.context,{demandId:'d1',projectId:'p',title:'Renewal',commandId:'submit',idempotencyKey:'submit',intake:{message:'Monthly review',sourceRefs:[],attachments:[]}})
  await gateway.advanceDemand(p.context,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
  await gateway.bindDemandSession(p.context,{demandId:'d1',sessionId:'s1'})
  const intent=await gateway.saveIntentDraft(p.context,{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Dashboard'}]}})
  await gateway.reportIssueDraft(p.context,{demandId:'d1',expectedRevision:3,commandId:'issue',idempotencyKey:'issue',issueId:'i',question:'Scope?',intentRevision:intent.revision,intentHash:intent.contentHash})
  const q=await gateway.requestIssueCollaboration(p.context,{demandId:'d1',expectedRevision:4,commandId:'ask',idempotencyKey:'ask',issueId:'i',requestId:'q',targetRole:'BUSINESS',reason:'Clarify scope'})
  const work=(await gateway.listAssignedWork(p.context,'s1')).items[0]
  const inspect=()=>registry.inspect(p.context,work,p.signal)
  assert.equal(await inspect(),'not-authorized')
  assert.equal(await registry.inspect(b.context,work,b.signal),'unavailable')
  const binding=await registry.register(agent,pPeer,'d1')
  assert.deepEqual(await binding.initial,{status:'settled',acknowledged:0})
  assert.equal(await inspect(),'idle')
  agent.status='running'
  assert.equal(await inspect(),'running')
  assert.equal(await registry.inspect(p.context,{...work,sessionId:'s2'},p.signal),'not-authorized')
  await gateway.commitBusinessQuestionAnswer(b.context,{requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'answer',idempotencyKey:'answer'})
  assert.deepEqual(await registry.notify({...scope,projectId:'foreign'}),{status:'pending',reason:'no-grant'})
  const first=registry.notify(scope)
  await started
  const second=registry.notify(scope)
  grant.abort()
  assert.equal(await inspect(),'not-authorized')
  unblock()
  assert.equal((await first).status,'pending')
  assert.equal((await second).status,'pending')
  await binding.close()
  const pending=()=>gateway.pendingResumeEvents(p.context,{demandId:'d1'})
  assert.equal((await pending()).length,1)
  assert.equal(deliveries,1)
  grant=new AbortController()
  const renewed=await registry.register(agent,pPeer,'d1')
  assert.deepEqual(await renewed.initial,{status:'settled',acknowledged:1})
  assert.equal((await pending()).length,0)
  assert.equal(deliveries,2)
  await renewed.close()
 }finally{unblock();await registry.close();authority.close();gateway.close()}
})
