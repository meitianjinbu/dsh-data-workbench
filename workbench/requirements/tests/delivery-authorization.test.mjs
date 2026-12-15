import test from 'node:test'
import assert from 'node:assert/strict'
import {createDeliveryAuthorization} from '../src/delivery-authorization.mjs'
const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const subjectHash='a'.repeat(64)
const input={principal,subject:{tenantId:'t',projectId:'p',demandId:'d',aggregateRevision:7,draft:{revision:2}},subjectHash}
const request={demandId:'d',expectedRevision:7,draftRevision:2,subjectHash,commandId:'x',idempotencyKey:'x',humanConfirmed:true}
test('human confirmation cannot manufacture independent validation or authorize another subject',async()=>{
 const absent=createDeliveryAuthorization({principal})
 await assert.rejects(()=>absent.run('baselineAgreement',request,async()=>{}),e=>e.code==='CAPABILITY_UNAVAILABLE')
 let called=0
 const a=createDeliveryAuthorization({principal,providers:{authorizeBaseline:x=>{called++;return {subjectHash:x.subjectHash,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,evidenceRef:'independent:1'}}}})
 assert.equal(a.gatewayOptions.authorizeBaseline(input),null)
 await assert.rejects(()=>a.run('baselineAgreement',{...request,humanConfirmed:false},async()=>{}),e=>e.code==='HUMAN_CONFIRMATION_REQUIRED')
 await a.run('baselineAgreement',request,async forwarded=>{
  assert.equal(forwarded.humanConfirmed,undefined)
  assert.equal(a.gatewayOptions.authorizeBaseline({...input,subjectHash:'b'.repeat(64)}),null)
  assert.equal(a.gatewayOptions.authorizeBaseline({...input,subject:{...input.subject,aggregateRevision:8}}),null)
  assert.equal(called,0)
  const proof=a.gatewayOptions.authorizeBaseline(input)
  assert.equal(proof.humanConfirmed,true)
  assert.equal(proof.specificationValidated,true)
  assert.equal(proof.actorId,'bp')
  assert.equal(a.gatewayOptions.authorizeBaseline(input),null)
 })
 assert.equal(a.gatewayOptions.authorizeBaseline(input),null)
})
test('rejects request-supplied proof, wrong principal and missing independent evidence',async()=>{
 const a=createDeliveryAuthorization({principal,providers:{authorizeBaseline:()=>({subjectHash,specificationValidated:true,sourcesCurrent:true})}})
 await assert.rejects(()=>a.run('baselineAgreement',{...request,proof:{sourcesCurrent:true}},async()=>{}),e=>e.code==='INVALID_INPUT')
 await a.run('baselineAgreement',request,async()=>{
  assert.equal(a.gatewayOptions.authorizeBaseline({...input,principal:{...principal,actorId:'other'}}),null)
  assert.equal(a.gatewayOptions.authorizeBaseline(input),null)
 })
})
test('handoff binds component and agreement; consumption verifier is not human authorization',async()=>{
 const a=createDeliveryAuthorization({principal,providers:{authorizeHandoff:x=>({subjectHash:x.subjectHash,dependenciesReady:true,sourcesCurrent:true,ownerRole:'BI',evidenceRef:'independent:2'}),verifyConsumption:x=>({subjectHash:x.subjectHash,independent:true})}})
 const req={demandId:'d',expectedRevision:7,componentId:'bi',agreementHash:'h',commandId:'h',idempotencyKey:'h',humanConfirmed:true,subjectHash}
 const actual={...input,subject:{...input.subject,component:{id:'bi'},agreementHash:'h'}}
 await a.run('handoffComponent',req,async forwarded=>{
  assert.equal(forwarded.subjectHash,undefined)
  assert.equal(a.gatewayOptions.authorizeHandoff({...actual,subject:{...actual.subject,component:{id:'other'}}}),null)
  assert.equal(a.gatewayOptions.authorizeHandoff(actual).ownerRole,'BI')
 })
 assert.equal(a.gatewayOptions.verifyConsumption(input).independent,true)
})
