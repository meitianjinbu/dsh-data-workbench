import test from 'node:test'
import assert from 'node:assert/strict'
import {createHostConfirmation} from '../src/host-confirmation.mjs'

const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const owner={tenantId:'t',actorId:'owner',roles:['DATA_OWNER'],projectIds:['p'],domainIds:['sales']}
const subject={tenantId:'t',projectId:'p',demandId:'d',proposalId:'proposal',domainId:'sales'}
const hash='a'.repeat(64),reviewHash='b'.repeat(64)
const request={demandId:'d',proposalId:'proposal',subjectHash:hash,expectedRevision:4,commandId:'review',idempotencyKey:'review'}
test('review proof is available only during explicit matching host operation',async()=>{
 const c=createHostConfirmation(bp)
 const input={principal:bp,subject,subjectHash:hash}
 assert.equal(c.authorizeNativeProposalReview(input),null)
 await assert.rejects(()=>c.run('reviewNativeProposal',request,async()=>{}),e=>e.code==='HUMAN_CONFIRMATION_REQUIRED')
 await c.run('reviewNativeProposal',{...request,humanConfirmed:true},async forwarded=>{
  assert.deepEqual(forwarded,request)
  assert.equal(c.authorizeNativeProposalReview({...input,subjectHash:reviewHash}),null)
  assert.equal(c.authorizeNativeProposalReview({...input,subject:{...subject,demandId:'other'}}),null)
  assert.equal(c.authorizeNativeProposalReview({...input,principal:owner}),null)
  const proof=c.authorizeNativeProposalReview(input)
  assert.equal(proof.actorId,'bp')
  assert.equal(proof.subjectHash,hash)
  assert.equal(proof.humanConfirmed,true)
  assert.equal(c.authorizeNativeProposalApproval({...input,reviewHash}),null)
 })
 assert.equal(c.authorizeNativeProposalReview(input),null)
})
test('owner approval binds review hash and clears confirmation after failure',async()=>{
 const c=createHostConfirmation(owner)
 const input={principal:owner,subject,subjectHash:hash,reviewHash}
 await assert.rejects(()=>c.run('approveNativeProposal',{...request,reviewHash,humanConfirmed:true},async()=>{
  assert.equal(c.authorizeNativeProposalApproval({...input,reviewHash:hash}),null)
  assert.equal(c.authorizeNativeProposalApproval(input).reviewHash,reviewHash)
  throw Error('transaction failed')
 }),/transaction failed/)
 assert.equal(c.authorizeNativeProposalApproval(input),null)
 await assert.rejects(()=>c.run('reviewNativeProposal',{...request,humanConfirmed:true},async()=>{}),e=>e.code==='FORBIDDEN')
})
