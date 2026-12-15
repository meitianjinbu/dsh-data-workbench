import test from 'node:test'
import assert from 'node:assert/strict'
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs'
const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
const owner={...business,actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']}
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'accounts',version:'1.0.0',domain:'sales',description:{purpose:'Monthly account review'},schema:[{name:'accounts',dataGranularityDescription:'One account per month',properties:[{name:'account_id',logicalType:'string'}],quality:[{id:'unique',type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]}
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-accounts',version:'1.0.0',domain:'sales',description:{purpose:'Monthly account review'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'accounts',version:'1.0.0'}]}
test('proposal is not registry authority; exact BP review and owner approval register atomically',()=>{
 const s=createSqliteDemandStore(':memory:')
 try{
  s.submit(business,{demandId:'d',commandId:'s',idempotencyKey:'s',payload:{title:'Monthly review',projectId:'p',intake:{message:'Monthly account review',sourceRefs:[],attachments:[]}}})
  s.advance(bp,{demandId:'d',commandId:'a',idempotencyKey:'a',expectedRevision:1,payload:{next:'ANALYZING'}})
  const intent=s.saveIntentDraft(bp,{demandId:'d',commandId:'i',idempotencyKey:'i',expectedRevision:2,intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Sales'}]}})
  const r={demandId:'d',proposalId:'new-product',commandId:'p',idempotencyKey:'p',expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,domainId:'sales',product,contracts:[contract]}
  assert.throws(()=>s.saveNativeProposal(bp,{...r,contracts:[]}),e=>e.code==='INVALID_NATIVE_PROPOSAL')
  const proposal=s.saveNativeProposal(bp,r)
  assert.equal(proposal.authorized,false)
  assert.equal(proposal.status,'PROPOSED')
  assert.throws(()=>s.getNativeRevision(owner,proposal.subject.product.ref),e=>e.code==='NOT_FOUND')
  assert.throws(()=>s.reviewNativeProposal(bp,{demandId:'d',proposalId:r.proposalId,subjectHash:proposal.subjectHash,expectedRevision:4,commandId:'review',idempotencyKey:'review'}),e=>e.code==='CAPABILITY_UNAVAILABLE')
  const reviewRequest={demandId:'d',proposalId:r.proposalId,subjectHash:proposal.subjectHash,expectedRevision:4,commandId:'review',idempotencyKey:'review'}
  const review=s.reviewNativeProposal(bp,reviewRequest,({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,authorizationId:'bp-review'}))
  const approval={demandId:'d',proposalId:r.proposalId,subjectHash:proposal.subjectHash,reviewHash:review.reviewHash,expectedRevision:5,commandId:'approve',idempotencyKey:'approve'}
  const authorize=({principal,subjectHash,reviewHash})=>({actorId:principal.actorId,subjectHash,reviewHash,humanConfirmed:true,authorizationId:'owner-approval'})
  assert.throws(()=>s.approveNativeProposal({...owner,domainIds:['finance']},approval,authorize),e=>e.code==='FORBIDDEN')
  assert.throws(()=>s.approveNativeProposal(owner,{...approval,reviewHash:'wrong'},authorize),e=>e.code==='STALE_CONFIRMATION')
  assert.throws(()=>s.approveNativeProposal(owner,approval),e=>e.code==='CAPABILITY_UNAVAILABLE')
  const registered=s.approveNativeProposal(owner,approval,authorize)
  assert.equal(registered.status,'REGISTERED')
  assert.equal(registered.authorized,false)
  assert.deepEqual(s.getNativeRevision(owner,proposal.subject.product.ref).document,product)
  assert.deepEqual(s.getNativeRevision(owner,proposal.subject.contracts[0].ref).document,contract)
  assert.deepEqual(s.approveNativeProposal(owner,approval,()=>{throw Error('must not reauthorize')}),registered)
  assert.throws(()=>s.getNativeRelease(owner,proposal.subject.product.ref),e=>e.code==='NOT_FOUND')
 }finally{s.close()}
})

test('proposal inbox is scoped by assignment, project and domain and follows review lifecycle',()=>{
 const s=createSqliteDemandStore(':memory:')
 try{
  s.submit(business,{demandId:'d',commandId:'s',idempotencyKey:'s',payload:{title:'Monthly review',projectId:'p',intake:{message:'Monthly account review',sourceRefs:[],attachments:[]}}})
  s.advance(bp,{demandId:'d',commandId:'a',idempotencyKey:'a',expectedRevision:1,payload:{next:'ANALYZING'}})
  const intent=s.saveIntentDraft(bp,{demandId:'d',commandId:'i',idempotencyKey:'i',expectedRevision:2,intent:{goal:'Monthly review',consumptionRequirements:[{scenario:'Sales'}]}})
  const r={demandId:'d',proposalId:'new-product',commandId:'p',idempotencyKey:'p',expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,domainId:'sales',product,contracts:[contract]}
  const proposal=s.saveNativeProposal(bp,r)
  assert.deepEqual(s.listNativeProposalTasks(bp,{}).items.map(x=>[x.proposalId,x.action,x.expectedRevision]),[['new-product','REVIEW',4]])
  assert.deepEqual(s.listNativeProposalTasks(owner,{}).items,[])
  assert.deepEqual(s.listNativeProposalTasks({...bp,actorId:'other'},{}).items,[])
  assert.throws(()=>s.listNativeProposalTasks(business,{}),e=>e.code==='FORBIDDEN')
  const review=s.reviewNativeProposal(bp,{demandId:'d',proposalId:r.proposalId,subjectHash:proposal.subjectHash,expectedRevision:4,commandId:'review',idempotencyKey:'review'},({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,authorizationId:'bp-review'}))
  const items=s.listNativeProposalTasks(owner,{}).items
  assert.equal(items.length,1)
  assert.deepEqual(items[0],{demandId:'d',proposalId:'new-product',projectId:'p',domainId:'sales',productRef:proposal.subject.product.ref,subjectHash:proposal.subjectHash,reviewHash:review.reviewHash,expectedRevision:5,action:'APPROVE'})
  assert.deepEqual(s.listNativeProposalTasks({...owner,domainIds:['finance']},{}).items,[])
  assert.deepEqual(s.listNativeProposalTasks({...owner,projectIds:['other']},{}).items,[])
  assert.deepEqual(s.listNativeProposalTasks({...owner,tenantId:'other'},{}).items,[])
  assert.deepEqual(s.listNativeProposalTasks(bp,{}).items,[])
  s.approveNativeProposal(owner,{demandId:'d',proposalId:r.proposalId,subjectHash:proposal.subjectHash,reviewHash:review.reviewHash,expectedRevision:5,commandId:'approve',idempotencyKey:'approve'},({principal,subjectHash,reviewHash})=>({actorId:principal.actorId,subjectHash,reviewHash,humanConfirmed:true,authorizationId:'owner-approval'}))
  assert.deepEqual(s.listNativeProposalTasks(owner,{}).items,[])
 }finally{s.close()}
})
