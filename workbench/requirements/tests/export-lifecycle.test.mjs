import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'

test('one-time export: host gateway lifecycle survives restart, rejects wrong population, then fulfills',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'export-lifecycle-'))
 const path=join(dir,'requirements.db')
 const business={tenantId:'export-tenant',actorId:'requester',roles:['BUSINESS'],projectIds:['export-project']}
 const bp={tenantId:'export-tenant',actorId:'bp',roles:['DATA_BP'],projectIds:['export-project']}
 const expected=[{customer:'C01',region:'APAC'},{customer:'C02',region:'APAC'}]
 let actual=[{customer:'C01',region:'APAC'},{customer:'C03',region:'EMEA'}]
 const proof=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,authorizationId:'fixture-'+subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,dependenciesReady:true,ownerRole:'DATA_EXPORT_OWNER',implementationRef:'export:v2'})
 const config={path,authenticate:async context=>context,authorizeBaseline:proof,authorizeHandoff:proof,authorizeRepair:proof,authorizeFulfillment:proof,
 verifyConsumption:({subjectHash})=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture-export-sample',expected,actual,keys:['customer'],componentResults:[{componentId:'export',status:'PASS'}]}),
 assessImpact:x=>({...proof(x),evidenceRef:'fixture-population-check',impacts:[{componentId:'export',reason:'Incorrect customer population'}]})}
 let gateway=createSqliteReviewGateway(config)
 const cmd=(id,expectedRevision,extra={})=>({demandId:'export-1',commandId:id,idempotencyKey:id,expectedRevision,...extra})
 try{
  await gateway.submitDemand(business,cmd('submit',0,{title:'One-time customer export',projectId:'export-project',intake:{message:'Export the two eligible APAC customers once for a review.',sourceRefs:[],attachments:[]}}))
  await gateway.advanceDemand(bp,cmd('claim',1,{next:'ANALYZING'}))
  const intent=await gateway.saveIntentDraft(bp,cmd('intent',2,{intent:{goal:'One-time APAC customer export',consumptionRequirements:[{scenario:'Review eligible customer population'}]}}))
  const draft=await gateway.saveAgreementDraft(bp,cmd('draft',3,{intentRevision:intent.revision,intentHash:intent.contentHash,components:[{id:'export',type:'DATA_EXPORT',action:'CREATE',workScope:'ONE_TIME',specification:{format:'CSV',region:'APAC',frequency:'ONCE'}}]}))
  assert.equal(draft.packages.length,1)
  assert.equal(draft.packages[0].kind,'NON_DEVELOPMENT_WORK')
  await gateway.advanceDemand(bp,cmd('review',4,{next:'READY_FOR_REVIEW'}))
  const subject=await gateway.prepareAgreementBaseline(bp,{demandId:'export-1',draftRevision:1})
  const baseline=await gateway.baselineAgreement(bp,cmd('baseline',5,{draftRevision:1,subjectHash:subject.subjectHash}))
  const ref={agreementHash:baseline.contentHash}
  const before=await gateway.getDeliveryWork(bp,{demandId:'export-1'})
  assert.equal(before.expectedRevision,6)
  assert.equal(before.agreementHash,ref.agreementHash)
  assert.equal(before.components[0].action,'HANDOFF')
  assert.equal(before.components[0].authorized,false)
  assert.equal(before.nextAction,'HANDOFF')
  await assert.rejects(()=>gateway.getDeliveryWork(business,{demandId:'export-1'}),e=>e.code==='FORBIDDEN')
  const handoffPreview=await gateway.prepareHandoffComponent(bp,cmd('preview',6,{...ref,componentId:'export'}))
  assert.equal(handoffPreview.authorized,false)
  assert.equal(handoffPreview.subject.component.id,'export')
  assert.equal(handoffPreview.subject.aggregateRevision,6)
  await assert.rejects(()=>gateway.prepareHandoffComponent(business,cmd('preview',6,{...ref,componentId:'export'})),e=>e.code==='FORBIDDEN')
  const handed=await gateway.handoffComponent(bp,cmd('handoff',6,{...ref,componentId:'export'}))
  assert.equal(handed.subjectHash,handoffPreview.subjectHash)
  assert.equal((await gateway.getDeliveryWork(bp,{demandId:'export-1'})).nextAction,'VERIFY_CONSUMPTION')
  const first=await gateway.recordConsumptionVerification(bp,cmd('verify1',7,ref))
  assert.equal(first.componentStatus,'PASS')
  assert.equal(first.consumptionStatus,'FAIL')
  await assert.rejects(gateway.fulfillDemand(bp,cmd('early',8,{...ref,verificationRevision:1})),e=>e.code==='VERIFICATION_FAILED')
  assert.equal((await gateway.getDeliveryWork(bp,{demandId:'export-1'})).nextAction,'ASSESS_IMPACT')
  await gateway.invalidateComponents(bp,cmd('invalidate',8,{...ref,verificationRevision:1}))
  assert.equal((await gateway.getDeliveryWork(bp,{demandId:'export-1'})).nextAction,'REPAIR')
  gateway.close()
  gateway=createSqliteReviewGateway(config)
  assert.equal((await gateway.getComponentState(bp,{demandId:'export-1'}))[0].status,'INVALIDATED')
  const repairPreview=await gateway.prepareRehandoffComponent(bp,cmd('preview',9,{...ref,componentId:'export',verificationRevision:1}))
  assert.equal(repairPreview.authorized,false)
  const repaired=await gateway.rehandoffComponent(bp,cmd('repair',9,{...ref,componentId:'export',verificationRevision:1}))
  assert.equal(repaired.subjectHash,repairPreview.subjectHash)
  await assert.rejects(()=>gateway.prepareRehandoffComponent(bp,cmd('preview',9,{...ref,componentId:'export',verificationRevision:1})),e=>e.code==='REVISION_CONFLICT')
  actual=structuredClone(expected)
  const second=await gateway.recordConsumptionVerification(bp,cmd('verify2',10,ref))
  assert.equal(second.consumptionStatus,'PASS')
  assert.equal((await gateway.getDeliveryWork(bp,{demandId:'export-1'})).nextAction,'CONFIRM_FULFILLMENT')
  const fulfillmentPreview=await gateway.prepareFulfillment(bp,cmd('preview',11,{...ref,verificationRevision:2}))
  assert.equal(fulfillmentPreview.authorized,false)
  const fulfilled=await gateway.fulfillDemand(bp,cmd('fulfill',11,{...ref,verificationRevision:2}))
  assert.equal(fulfilled.subjectHash,fulfillmentPreview.subjectHash)
  assert.equal(fulfilled.status,'FULFILLED')
  assert.equal((await gateway.getDeliveryWork(bp,{demandId:'export-1'})).nextAction,'NONE')
  gateway.close()
  gateway=createSqliteReviewGateway(config)
  assert.deepEqual(await gateway.getFulfillment(business,{demandId:'export-1'}),fulfilled)
  await assert.rejects(gateway.getFulfillment({...business,projectIds:[]},{demandId:'export-1'}),e=>e.code==='FORBIDDEN')
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
})
