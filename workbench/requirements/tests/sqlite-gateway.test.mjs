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

test('issue evidence investigation reauthenticates after external work and never commits revoked or cancelled evidence',async()=>{
 let current=business,entered,release,mode='pause',calls=0
 let started=new Promise(r=>{entered=r}),gate=new Promise(r=>{release=r})
 const verifier=async()=>{
  calls++;if(mode==='pause'){entered();await gate}
  return {access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'sample',locator:'fixture:sample',outcome:'FAIL'}
 }
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:()=>current,verifier})
 try{
  await gateway.submitDemand({},request);current=bp
  await gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
  const intent=await gateway.saveIntentDraft({},{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  await gateway.reportIssueDraft({},{demandId:'d1',expectedRevision:3,commandId:'issue',idempotencyKey:'issue',issueId:'scope',question:'Correct source?',intentRevision:1,intentHash:intent.contentHash})
  const req={demandId:'d1',issueId:'scope',evidenceId:'e1',expectedRevision:4,commandId:'e1',idempotencyKey:'e1',candidate:{sourceId:'contracts',revision:1,locator:'catalog:contracts',assurance:'RETRIEVED_NOT_VERIFIED'}}
  const attempt=gateway.verifyIssueEvidence({},req)
  const rejected=rejects('UNAUTHENTICATED',()=>attempt)
  await started;current=null;release();await rejected
  current=bp
  assert.equal((await gateway.listIssueEvidence({},{demandId:'d1',issueId:'scope'})).length,0)
  assert.equal((await gateway.getDemand({},{demandId:'d1'})).revision,4)
  started=new Promise(r=>{entered=r});gate=new Promise(r=>{release=r})
  const controller=new AbortController(),cancelled=gateway.verifyIssueEvidence({},req,controller.signal)
  const cancelledCheck=assert.rejects(cancelled,e=>e.name==='AbortError')
  await started;controller.abort();release();await cancelledCheck
  assert.equal((await gateway.listIssueEvidence({},{demandId:'d1',issueId:'scope'})).length,0)
  mode='run'
  const result=await gateway.verifyIssueEvidence({},req)
  assert.equal(result.outcome,'FAIL');assert.equal(calls,3)
  assert.deepEqual(await gateway.verifyIssueEvidence({},req),result);assert.equal(calls,3)
 }finally{release?.();gateway.close()}
})

test('consumption verification runs outside the write transaction, rechecks identity and exact subject, and replays without external work',async()=>{
 let current=business,entered,release,mode='pause',calls=0
 let started=new Promise(r=>{entered=r}),gate=new Promise(r=>{release=r})
 const verifier=async({subjectHash})=>{
  calls++;if(mode==='pause'){entered();await gate}
  return {subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture:independent',keys:['month'],expected:[{month:'2026-01',rate:0.8}],actual:[{month:'2026-02',rate:0.8}],componentResults:[{componentId:'metric',status:'PASS'}]}
 }
 const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'fixture-baseline'})
 const handoff=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-handoff',ownerRole:'DATA_OWNER'})
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:()=>current,authorizeBaseline:permit,authorizeHandoff:handoff,verifyConsumption:verifier})
 try{
  await gateway.submitDemand({},request);current=bp
  const command=(id,expectedRevision)=>({demandId:'d1',commandId:id,idempotencyKey:id,expectedRevision})
  await gateway.advanceDemand({},{...command('claim',1),next:'ANALYZING'})
  const intent=await gateway.saveIntentDraft({},{...command('intent',2),intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  await gateway.saveAgreementDraft({},{...command('draft',3),intentRevision:1,intentHash:intent.contentHash,components:[{id:'metric',type:'METRIC',action:'REUSE',workScope:'NONE',specification:{name:'Renewal'}}]})
  await gateway.advanceDemand({},{...command('review',4),next:'READY_FOR_REVIEW'})
  const prepared=await gateway.prepareAgreementBaseline({},{demandId:'d1',draftRevision:1})
  const baseline=await gateway.baselineAgreement({},{...command('baseline',5),draftRevision:1,subjectHash:prepared.subjectHash})
  await gateway.handoffComponent({},{...command('handoff',6),componentId:'metric',agreementHash:baseline.contentHash})
  const req={...command('verify',7),agreementHash:baseline.contentHash}
  const attempt=gateway.recordConsumptionVerification({},req)
  const rejected=rejects('UNAUTHENTICATED',()=>attempt)
  await started;current=null;release();await rejected;current=bp
  assert.equal((await gateway.listConsumptionVerifications({},{demandId:'d1'})).length,0)
  assert.equal((await gateway.getDemand({},{demandId:'d1'})).revision,7)
  started=new Promise(r=>{entered=r});gate=new Promise(r=>{release=r})
  const controller=new AbortController(),cancelled=gateway.recordConsumptionVerification({},req,controller.signal)
  const cancelledCheck=assert.rejects(cancelled,e=>e.name==='AbortError')
  await started;controller.abort();release();await cancelledCheck
  assert.equal((await gateway.listConsumptionVerifications({},{demandId:'d1'})).length,0)
  started=new Promise(r=>{entered=r});gate=new Promise(r=>{release=r})
  const stale=gateway.recordConsumptionVerification({},req)
  const staleCheck=rejects('REVISION_CONFLICT',()=>stale)
  await started
  // A separate command can commit while the first external verifier is paused.
  mode='run'
  const other={...req,commandId:'verify-other',idempotencyKey:'verify-other'}
  const result=await gateway.recordConsumptionVerification({},other)
  assert.equal(result.consumptionStatus,'FAIL')
  release();await staleCheck
  assert.deepEqual(await gateway.listConsumptionVerifications({},{demandId:'d1'}),[result])
  assert.deepEqual(await gateway.recordConsumptionVerification({},other),result)
  assert.equal(calls,4)
 }finally{release?.();gateway.close()}
})

test('business inbox lists only current assigned questions, with no professional state or answer content',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-business-inbox-'))
 const path=join(dir,'requirements.db')
 let current=business,gateway
 const empty={status:'available',items:[],hasMore:false}
 try{
  gateway=createSqliteReviewGateway({path,authenticate:()=>current})
  await gateway.submitDemand({},request)
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  current=bp
  await gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim-inbox',idempotencyKey:'claim-inbox'})
  const intent=await gateway.saveIntentDraft({},{demandId:'d1',expectedRevision:2,commandId:'intent-inbox',idempotencyKey:'intent-inbox',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  async function ask(id,targetRole,expectedRevision){
   await gateway.reportIssueDraft({},{demandId:'d1',expectedRevision,commandId:'issue-'+id,idempotencyKey:'issue-'+id,issueId:id,question:'Which population '+id+'?',intentRevision:intent.revision,intentHash:intent.contentHash})
   return gateway.requestIssueCollaboration({},{demandId:'d1',expectedRevision:expectedRevision+1,commandId:'request-'+id,idempotencyKey:'request-'+id,issueId:id,requestId:'q-'+id,targetRole,reason:'internal technical reason'})
  }
  const first=await ask('business','BUSINESS',3)
  await ask('professional','DATA_BP',5)
  await rejects('FORBIDDEN',()=>gateway.listBusinessQuestions({}))
  current={...business,actorId:'other-business'}
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  current=other
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  current={...business,projectIds:[]}
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  current={...business,projectIds:['other']}
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  current=business
  gateway.close()
  gateway=createSqliteReviewGateway({path,authenticate:()=>current})
  const card={requestId:first.id,demandId:'d1',projectId:'p-1',title:'续约率',question:'Which population business?',subjectRevision:first.subjectRevision,subjectHash:first.subjectHash}
  assert.deepEqual(await gateway.listBusinessQuestions({}),{status:'available',items:[card],hasMore:false})
  const input={requestId:first.id,subjectRevision:first.subjectRevision,subjectHash:first.subjectHash,answer:'Sales only',commandId:'answer-inbox',idempotencyKey:'answer-inbox'}
  await assert.rejects(()=>gateway.answerCollaboration({},{...input,subjectHash:'stale'}),/STALE_CONFIRMATION/)
  assert.deepEqual(await gateway.listBusinessQuestions({}),{status:'available',items:[card],hasMore:false})
  assert.equal((await gateway.answerCollaboration({},input)).authorized,false)
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  assert.equal((await gateway.answerCollaboration({},input)).status,'ANSWERED')
  current=bp
  const stale=await ask('stale','BUSINESS',8)
  current=business
  assert.equal((await gateway.listBusinessQuestions({})).items[0].requestId,stale.id)
  current=bp
  await gateway.saveIntentDraft({},{demandId:'d1',expectedRevision:10,commandId:'intent-new',idempotencyKey:'intent-new',intent:{goal:'New scope',consumptionRequirements:[{scenario:'Updated dashboard'}]}})
  current=business
  assert.deepEqual(await gateway.listBusinessQuestions({}),empty)
  await rejects('STALE_CONFIRMATION',()=>gateway.answerCollaboration({},{...input,requestId:stale.id,subjectHash:stale.subjectHash,subjectRevision:stale.subjectRevision,commandId:'stale-answer',idempotencyKey:'stale-answer'}))
 }finally{gateway?.close();rmSync(dir,{recursive:true,force:true})}
})

test('business inbox bounds current items and reports overflow without exposing other role questions',async()=>{
 let current=business
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:()=>current})
 try{
  await gateway.submitDemand({},request);current=bp
  await gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
  const intent=await gateway.saveIntentDraft({},{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  for(let n=0;n<52;n++){
   const id=String(n).padStart(2,'0'),expectedRevision=3+2*n
   await gateway.reportIssueDraft({},{demandId:'d1',expectedRevision,commandId:'issue-'+id,idempotencyKey:'issue-'+id,issueId:id,question:'Scope '+id+'?',intentRevision:intent.revision,intentHash:intent.contentHash})
   await gateway.requestIssueCollaboration({},{demandId:'d1',expectedRevision:expectedRevision+1,commandId:'request-'+id,idempotencyKey:'request-'+id,issueId:id,requestId:id,targetRole:n===0?'DATA_BP':'BUSINESS',reason:'business scope clarification'})
  }
  current=business
  const result=await gateway.listBusinessQuestions({})
  assert.equal(result.items.length,50)
  assert.equal(result.hasMore,true)
  assert.equal(result.items[0].requestId,'01')
  assert.equal(result.items.at(-1).requestId,'50')
  const {requestId,subjectRevision,subjectHash}=result.items[0]
  await gateway.answerCollaboration({},{requestId,subjectRevision,subjectHash,answer:'Sales',commandId:'answer',idempotencyKey:'answer'})
  const remaining=await gateway.listBusinessQuestions({})
  assert.equal(remaining.items.length,50)
  assert.equal(remaining.hasMore,false)
  assert.equal(remaining.items[0].requestId,'02')
  assert.equal(remaining.items.at(-1).requestId,'51')
 }finally{gateway.close()}
})

test('business answer receipt cannot be used to answer professional or legacy review questions',async()=>{
 let current=business
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:()=>current})
 try{
  await gateway.submitDemand({},request)
  current=bp
  await gateway.advanceDemand({},{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
  const intent=await gateway.saveIntentDraft({},{demandId:'d1',expectedRevision:2,commandId:'intent',idempotencyKey:'intent',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  async function ask(id,targetRole,expectedRevision){
   await gateway.reportIssueDraft({},{demandId:'d1',expectedRevision,commandId:'issue-'+id,idempotencyKey:'issue-'+id,issueId:id,question:'Scope '+id+'?',intentRevision:intent.revision,intentHash:intent.contentHash})
   return gateway.requestIssueCollaboration({},{demandId:'d1',expectedRevision:expectedRevision+1,commandId:'request-'+id,idempotencyKey:'request-'+id,issueId:id,requestId:id,targetRole,reason:'scope clarification'})
  }
  const question=await ask('biz','BUSINESS',3), professional=await ask('bp','DATA_BP',5)
  const input=q=>({requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'answer-'+q.id,idempotencyKey:'answer-'+q.id})
  await rejects('FORBIDDEN',()=>gateway.answerBusinessQuestion({},input(professional)))
  current={...bp,roles:['BUSINESS','DATA_BP']}
  await rejects('FORBIDDEN',()=>gateway.answerBusinessQuestion({},input(professional)))
  current={...business,actorId:'other-business'}
  await rejects('FORBIDDEN',()=>gateway.answerBusinessQuestion({},input(question)))
  current={...business,projectIds:[]}
  await rejects('FORBIDDEN',()=>gateway.answerBusinessQuestion({},input(question)))
  current=business
  await assert.rejects(()=>gateway.answerBusinessQuestion({},{...input(question),subjectHash:'stale'}),/STALE_CONFIRMATION/)
  const ack={requestId:question.id,status:'ANSWERED',authorized:false}
  const committed={answer:ack,scope:{tenantId:'t1',projectId:'p-1',demandId:'d1'}}
  assert.deepEqual(await gateway.commitBusinessQuestionAnswer({},input(question)),committed)
  assert.deepEqual(await gateway.commitBusinessQuestionAnswer({},input(question)),committed)
  assert.deepEqual(await gateway.answerBusinessQuestion({},input(question)),ack)
  await rejects('IDEMPOTENCY_CONFLICT',()=>gateway.answerBusinessQuestion({},{...input(question),answer:'Finance'}))
  current=bp
  const legacy=await gateway.openAnalysisReview({},{demandId:'d1',analysisId:'legacy',expectedRevision:8,analysis:{candidate:'old review'},questions:[{id:'legacy-question',targetRole:'BUSINESS',question:'Legacy?',issueIds:['legacy']}],commandId:'legacy',idempotencyKey:'legacy'})
  current=business
  assert.deepEqual(await gateway.listBusinessQuestions({}),{status:'available',items:[],hasMore:false})
  await rejects('FORBIDDEN',()=>gateway.answerBusinessQuestion({},input({id:'legacy-question',subjectRevision:8,subjectHash:legacy.subjectHash})))
 }finally{gateway.close()}
})

test('business live inbox preserves an unchanged subject across a new question and withdraws stale drafts after intent change',async()=>{
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:identity=>identity})
 try{
  const empty={status:'available',items:[],hasMore:false}
  await gateway.submitDemand(business,request)
  assert.deepEqual(await gateway.listBusinessQuestions(business),empty)
  await gateway.advanceDemand(bp,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'live-claim',idempotencyKey:'live-claim'})
  let intent=await gateway.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'live-intent',idempotencyKey:'live-intent',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  async function ask(id,question){
   const {revision}=await gateway.getDemand(bp,{demandId:'d1'})
   await gateway.reportIssueDraft(bp,{demandId:'d1',expectedRevision:revision,commandId:'live-issue-'+id,idempotencyKey:'live-issue-'+id,issueId:id,question,intentRevision:intent.revision,intentHash:intent.contentHash})
   return gateway.requestIssueCollaboration(bp,{demandId:'d1',expectedRevision:revision+1,commandId:'live-ask-'+id,idempotencyKey:'live-ask-'+id,issueId:id,requestId:id,targetRole:'BUSINESS',reason:'Business decision needed'})
  }
  await gateway.bindDemandSession(bp,{demandId:'d1',sessionId:'live-session'})
  const first=await ask('first','Which scope?')
  const row={requestId:'first',demandId:'d1',projectId:'p-1',title:request.title,question:'Which scope?',subjectRevision:first.subjectRevision,subjectHash:first.subjectHash}
  assert.deepEqual(await gateway.listBusinessQuestions(business),{status:'available',items:[row],hasMore:false})
  await ask('second','Which month?')
  const updated=await gateway.listBusinessQuestions(business)
  assert.equal(updated.items.length,2)
  assert.deepEqual(updated.items.find(item=>item.requestId==='first'),row)
  assert.equal(updated.items.find(item=>item.requestId==='second').question,'Which month?')
  for(const foreign of [{...business,actorId:'other'},{...business,tenantId:'other'},{...business,projectIds:['other']}])assert.deepEqual(await gateway.listBusinessQuestions(foreign),empty)
  const prior=await gateway.getDemand(bp,{demandId:'d1'})
  intent=await gateway.saveIntentDraft(bp,{demandId:'d1',expectedRevision:prior.revision,commandId:'live-intent-new',idempotencyKey:'live-intent-new',intent:{goal:'Updated scope',consumptionRequirements:[{scenario:'Monthly dashboard'}]}})
  assert.deepEqual(await gateway.listBusinessQuestions(business),empty)
  await rejects('STALE_CONFIRMATION',()=>gateway.answerBusinessQuestion(business,{requestId:'first',subjectRevision:first.subjectRevision,subjectHash:first.subjectHash,answer:'Sales',commandId:'live-stale-answer',idempotencyKey:'live-stale-answer'}))
  assert.equal((await gateway.getCollaboration(business,{requestId:'first'})).status,'OPEN')
  assert.equal((await gateway.pendingResumeEvents(bp,{demandId:'d1'})).length,0)
  const replacement=await ask('replacement','Which new scope?')
  const next=await gateway.listBusinessQuestions(business)
  assert.equal(next.items.length,1)
  assert.deepEqual([next.items[0].requestId,next.items[0].subjectRevision,next.items[0].subjectHash],['replacement',replacement.subjectRevision,replacement.subjectHash])
 }finally{gateway.close()}
})
