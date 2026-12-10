import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createSqliteReviewGateway } from '../src/sqlite-gateway.mjs'

const business={tenantId:'t1',actorId:'b1',roles:['BUSINESS'], projectIds: ['p-1']}
const bp={tenantId:'t1',actorId:'bp1',roles:['DATA_BP'], projectIds: ['p-1']}
const other={tenantId:'t2',actorId:'b1',roles:['BUSINESS'], projectIds: ['p-1']}
const authenticate=ctx=>({business,bp,other})[ctx.token]??null
const request={projectId:'p-1',demandId:'d1',title:'续约率',commandId:'c1',idempotencyKey:'k1',intake:{message:'按月统计续约率',sourceRefs:[],attachments:[]},tenantId:'spoof',actorId:'spoof',roles:['ADMIN']}
const rejects=(code,fn)=>assert.rejects(fn,e=>e.code===code)

test('host entry derives identity, saves input and supports restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-gateway-'))
 const path=join(dir,'requirements.db')
 let gateway
 try {
  gateway=createSqliteReviewGateway({path,authenticate})
  const first=await gateway.submitDemand({token:'business'},request)
  assert.equal(first.demand.tenantId,'t1')
  assert.equal(first.demand.requesterId,'b1')
  gateway.close()
  gateway=createSqliteReviewGateway({path,authenticate})
  assert.deepEqual(await gateway.submitDemand({token:'business'},request),first)
  assert.deepEqual(await gateway.getInitialIntake({token:'business'},{demandId:'d1'}),request.intake)
  await rejects('NOT_FOUND',()=>gateway.getDemand({token:'other'},{demandId:'d1'}))
  const command={demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c2',idempotencyKey:'k2'}
  await rejects('FORBIDDEN',()=>gateway.advanceDemand({token:'business'},command))
  assert.equal((await gateway.advanceDemand({token:'bp'},command)).demand.status,'ANALYZING')
  assert.deepEqual(await gateway.getInitialIntake({token:'bp'},{demandId:'d1'}),request.intake)
 } finally {gateway?.close();rmSync(dir,{recursive:true,force:true})}
})

test('host entry fails closed for missing identity, input and unsupported formal operations',async()=>{
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate})
 try {
  await rejects('UNAUTHENTICATED',()=>gateway.submitDemand({},request))
  await rejects('INVALID_INTAKE',()=>gateway.submitDemand({token:'business'},{...request,intake:null}))
  await rejects('NOT_FOUND',()=>gateway.getDemand({token:'business'},{demandId:'d1'}))
  await rejects('INVALID_INPUT',()=>gateway.openAnalysisReview({token:'bp'},{}))
  await rejects('INVALID_INPUT',()=>gateway.answerCollaboration({token:'business'},{}))
  assert.throws(()=>createSqliteReviewGateway({path:':memory:'}),/ADAPTER_REQUIRED/)
 } finally {gateway.close()}
})

test('project authorization survives reopen and revoked grants block replay',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-project-'))
 const path=join(dir,'requirements.db')
 let current=business
 let gateway
 try {
  gateway=createSqliteReviewGateway({path,authenticate:()=>current})
  const first=await gateway.submitDemand({},request)
  gateway.close()
  gateway=createSqliteReviewGateway({path,authenticate:()=>current})
  current={...business,projectIds:[]}
  await rejects('FORBIDDEN',()=>gateway.submitDemand({},request))
  await rejects('FORBIDDEN',()=>gateway.getInitialIntake({},{demandId:'d1'}))
  current={...bp,projectIds:['other']}
  await rejects('FORBIDDEN',()=>gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c2',idempotencyKey:'k2'}))
  current=business
  assert.deepEqual(await gateway.getDemand({},{demandId:'d1'}),first.demand)
  assert.deepEqual(await gateway.submitDemand({},request),first)
 } finally {gateway?.close();rmSync(dir,{recursive:true,force:true})}
})

test('review survives restart; revoked actor cannot replay answer',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-review-'))
 const path=join(dir,'requirements.db')
 let current=business,gateway
 try{
 gateway=createSqliteReviewGateway({path,authenticate:()=>current})
 await gateway.submitDemand({},request)
 current=bp
 await gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
 const review=await gateway.openAnalysisReview({},{demandId:'d1',analysisId:'a1',expectedRevision:2,analysis:{candidate:'renewal'},questions:[{id:'q1',targetRole:'BUSINESS',question:'Which scope?',issueIds:['scope']}],commandId:'review',idempotencyKey:'review'})
 gateway.close()
 gateway=createSqliteReviewGateway({path,authenticate:()=>current})
 current=business
 assert.equal((await gateway.getCollaboration({},{requestId:'q1'})).status,'OPEN')
 const input={requestId:'q1',subjectRevision:2,subjectHash:review.subjectHash,answer:'Sales',commandId:'answer',idempotencyKey:'answer'}
 const answer=await gateway.answerCollaboration({},input)
 assert.equal(answer.authorized,false)
 assert.deepEqual(await gateway.answerCollaboration({},input),answer)
 current={...business,projectIds:[]}
 await rejects('FORBIDDEN',()=>gateway.answerCollaboration({},input))
 current=business
 assert.equal((await gateway.getCollaboration({},{requestId:'q1'})).status,'ANSWERED')
 }finally{gateway?.close();rmSync(dir,{recursive:true,force:true})}
})
