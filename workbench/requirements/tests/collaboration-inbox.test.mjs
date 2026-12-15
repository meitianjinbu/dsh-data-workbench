import test from 'node:test'
import assert from 'node:assert/strict'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {createHostOperations} from '../src/host-operations.mjs'
const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
test('collaboration inbox discovers only current unanswered questions assigned to caller',async()=>{
 const g=createSqliteReviewGateway({path:':memory:',authenticate:x=>x})
 try{
  const host=createHostOperations({gateway:g,context:business,role:'BUSINESS',projectId:'p'})
  await host.submit({message:'Monthly review',requestId:'d'})
  await g.advanceDemand(bp,{demandId:'d',next:'ANALYZING',expectedRevision:1,commandId:'c',idempotencyKey:'c'})
  const i=await g.saveIntentDraft(bp,{demandId:'d',expectedRevision:2,commandId:'i',idempotencyKey:'i',intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Sales'}]}})
  await g.reportIssueDraft(bp,{demandId:'d',expectedRevision:3,commandId:'q',idempotencyKey:'q',issueId:'issue',question:'Which business scope?',intentRevision:1,intentHash:i.contentHash})
  const q=await g.requestIssueCollaboration(bp,{demandId:'d',expectedRevision:4,commandId:'ask',idempotencyKey:'ask',issueId:'issue',requestId:'ask',targetRole:'BUSINESS',reason:'Business scope unresolved'})
  const page=await host.listCollaborationTasks({})
  assert.equal(page.items.length,1)
  assert.deepEqual(page.items[0],{requestId:q.id,demandId:'d',projectId:'p',question:q.question,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,action:'ANSWER'})
  assert.deepEqual((await g.listCollaborationTasks({...business,actorId:'other'},{})).items,[])
  assert.deepEqual((await g.listCollaborationTasks({...business,projectIds:['other']},{})).items,[])
  assert.deepEqual((await g.listCollaborationTasks({...business,tenantId:'other'},{})).items,[])
  assert.deepEqual((await g.listCollaborationTasks(bp,{})).items,[])
  await host.answerCollaboration({requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'CRM accounts',commandId:'answer',idempotencyKey:'answer'})
  assert.deepEqual((await host.listCollaborationTasks({})).items,[])
  assert.equal((await g.loadDemandState(bp,{demandId:'d'})).issues[0].status,'INVESTIGATING')
 }finally{g.close()}
})
