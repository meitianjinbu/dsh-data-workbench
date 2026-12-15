import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
const fixture=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8'))
const business={tenantId:'t',actorId:'requester',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
const owner={...business,actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']}
test('requester departure triggers durable organization responsibility review without retiring indirectly used assets',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'responsibility-')),path=join(dir,'db')
 const component={...fixture.cases[0].component,reviewPolicy:'quarterly'}
 const proof=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,authorizationId:'fixture-signature',humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,dependenciesReady:true,ownerRole:'DATA_OWNER'})
 const resolveResponsibility=({principal,subject})=>principal.actorId==='owner'&&subject.component.ownerRef===component.ownerRef&&subject.eventRef==='directory:departure-1'?{decision:'ALLOW',tenantId:'t',projectId:'p',actorId:'owner',ownerRef:component.ownerRef,eventRef:subject.eventRef,eventType:'REQUESTER_DEPARTED',departedActorId:'requester',evidenceRef:'directory:verified-departure-1',usage:'INDIRECT',usageEvidenceRef:'lineage:downstream-1',eligibleOwnerRefs:['team:sales-data']}:{decision:'DENY'}
 const authorizeResponsibilityReview=({principal,subjectHash})=>({...proof({principal,subjectHash}),evidenceRef:'owner:reviewed-1'})
 const cfg={path,authenticate:x=>x,authorizeBaseline:proof,authorizeHandoff:proof,resolveResponsibility,authorizeResponsibilityReview}
 let g=createSqliteReviewGateway(cfg)
 const cmd=(id,expectedRevision,extra={})=>({demandId:'d',commandId:id,idempotencyKey:id,expectedRevision,...extra})
 try{
  await g.submitDemand(business,{...cmd('submit',0),projectId:'p',title:'Data product',intake:{message:'Retain shared data',sourceRefs:[],attachments:[]}})
  await g.advanceDemand(bp,cmd('claim',1,{next:'ANALYZING'}))
  const i=await g.saveIntentDraft(bp,cmd('intent',2,{intent:{goal:'Shared data',consumptionRequirements:[{scenario:'Indirect use'}]}}))
  await g.saveAgreementDraft(bp,cmd('draft',3,{intentRevision:i.revision,intentHash:i.contentHash,components:[component]}))
  await g.advanceDemand(bp,cmd('ready',4,{next:'READY_FOR_REVIEW'}))
  const pre=await g.prepareAgreementBaseline(bp,{demandId:'d',draftRevision:1})
  const base=await g.baselineAgreement(bp,cmd('baseline',5,{draftRevision:1,subjectHash:pre.subjectHash}))
  await g.handoffComponent(bp,cmd('handoff',6,{componentId:component.id,agreementHash:base.contentHash}))
  const review={demandId:'d',componentId:component.id,eventRef:'directory:departure-1',agreementHash:base.contentHash,expectedRevision:7,decision:'TRANSFER',newOwnerRef:'team:sales-data',reason:'Shared downstream use continues'}
  const prepared=await g.prepareResponsibilityReview(owner,review)
  assert.equal(prepared.authorized,false)
  assert.equal(prepared.subject.organization.usage,'INDIRECT')
  await assert.rejects(()=>g.prepareResponsibilityReview({...owner,actorId:'other'},review),e=>e.code==='FORBIDDEN')
  await assert.rejects(()=>g.prepareResponsibilityReview(owner,{...review,newOwnerRef:'team:unknown'}),e=>e.code==='FORBIDDEN')
  await assert.rejects(()=>g.recordResponsibilityReview(owner,{...review,subjectHash:'wrong',commandId:'review',idempotencyKey:'review'}),e=>e.code==='STALE_CONFIRMATION')
  const record=await g.recordResponsibilityReview(owner,{...review,subjectHash:prepared.subjectHash,commandId:'review',idempotencyKey:'review'})
  assert.equal(record.ownerRef,'team:sales-data')
  assert.equal(record.valueAssessment,'NOT_ASSESSED')
  assert.equal(record.retirementAuthorized,false)
  assert.deepEqual(await g.recordResponsibilityReview(owner,{...review,subjectHash:prepared.subjectHash,commandId:'review',idempotencyKey:'review'}),record)
  g.close();g=createSqliteReviewGateway(cfg)
  const work=await g.getDeliveryWork(bp,{demandId:'d'})
  assert.equal(work.responsibility.items[0].ownerRef,'team:sales-data')
  assert.equal(work.responsibility.items[0].lastReview.subjectHash,record.subjectHash)
  assert.equal((await g.getAgreementBaseline(bp,{demandId:'d'})).components[0].ownerRef,component.ownerRef)
  assert.equal((await g.getDemand(bp,{demandId:'d'})).requesterId,'requester')
 }finally{g.close();rmSync(dir,{recursive:true,force:true})}
})
