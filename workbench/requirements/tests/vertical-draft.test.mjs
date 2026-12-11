import test from 'node:test'
import assert from 'node:assert/strict'
import {createDemandStore} from '../src/commands.mjs'
import {verifyCandidate} from '../src/evidence-verification.mjs'
import {bindQuestion,answerQuestion} from '../src/collaboration-policy.mjs'
import {deriveDraftPackages} from '../src/delivery-derivation.mjs'
import {compareConsumption} from '../src/consumption-verification.mjs'
test('renewal draft vertical slice preserves authority and independent consumption failure',async()=>{
 const store=createDemandStore()
 const business={tenantId:'t',actorId:'business',roles:['BUSINESS'],projectIds:['p']}
 const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
 const demandId='renewal'
 store.submit(business,{demandId,commandId:'create',idempotencyKey:'create',payload:{title:'续约率看板',projectId:'p',intake:{message:'销售和财务续约率不一致',sourceRefs:[],attachments:[]}}})
 const {demand}=store.advance(bp,{demandId,commandId:'claim',idempotencyKey:'claim',expectedRevision:1,payload:{next:'ANALYZING'}})
 const evidence=await verifyCandidate({candidate:{sourceId:'contracts',revision:1,locator:'catalog:contracts',assurance:'RETRIEVED_NOT_VERIFIED'},principal:bp,demandId,verifier:async()=>({access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'fixture sample',locator:'fixture:contracts',outcome:'PASS'})})
 const q=bindQuestion(demand,{id:'q',question:'按哪个经营主体？',targetRole:'BUSINESS',issueIds:['scope']},{revision:demand.revision,contentHash:evidence.contentHash})
 assert.throws(()=>answerQuestion(q,{...business,projectIds:[]},{subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'销售'}),/FORBIDDEN/)
 const answer=answerQuestion(q,business,{subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'销售'})
 assert.equal(answer.authorized,false)
 const packages=deriveDraftPackages([{id:'metric',type:'METRIC',action:'REUSE',workScope:'NONE',specification:{metricId:'renewal'}},{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{dashboard:'renewal'}}])
 assert.equal(packages.length,1)
 assert.equal(packages[0].authorized,false)
 const verification=compareConsumption({expected:[{month:'2026-01',renewals:3}],actual:[{month:'2026-02',renewals:3}],keys:['month'],componentResults:[{status:'PASS'}]})
 assert.equal(verification.consumptionStatus,'FAIL')
 assert.equal(verification.authorized,false)
 assert.equal(store.get(bp,demandId).status,'ANALYZING')
})
