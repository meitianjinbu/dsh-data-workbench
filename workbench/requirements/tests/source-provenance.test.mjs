import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readIntakeFragment} from '../src/source-provenance.mjs'
const bytes=Buffer.from('销售按CRM客户统计。\n财务金额包含关联冲销。')
const ref={id:'chat-1',version:'1',locator:'fixture:chat',kind:'CHAT',contentHash:createHash('sha256').update(bytes).digest('hex')}
const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const intake={message:'续约分析',sourceRefs:[],attachments:[ref]}
const request={sourceId:ref.id,version:'1',start:0,end:11}
const load=async({principal,demandId,ref})=>({access:'ALLOW',tenantId:principal.tenantId,demandId,sourceId:ref.id,version:ref.version,locator:ref.locator,mediaType:'text/plain',bytes})
const read=(patch={})=>readIntakeFragment({principal,demandId:'d',intake,request,load,...patch})
test('reads exact UTF-16 range from immutable authorized chat, not model-supplied quote',async()=>{
 const result=await read()
 assert.equal(result.text,bytes.toString('utf8').slice(0,11))
 assert.equal(result.contentHash,ref.contentHash)
 assert.equal(result.locator,'utf16:0:11')
 assert.equal(result.assurance,'RETRIEVED_NOT_VERIFIED')
 assert.equal(result.authorized,false)
})
test('rejects unknown references, unpinned bytes, ACL denial, tampering, wrong scope and invalid offsets',async()=>{
 for(const patch of [
  {request:{...request,sourceId:'foreign'}},
  {intake:{...intake,attachments:[{...ref,contentHash:undefined}]}},
  {load:async x=>({...await load(x),access:'DENY'})},
  {load:async x=>({...await load(x),bytes:Buffer.from('forged')})},
  {load:async x=>({...await load(x),demandId:'other'})},
  {request:{...request,end:999}},
 ])await assert.rejects(()=>read(patch))
 const ctrl=new AbortController();ctrl.abort()
 await assert.rejects(()=>read({signal:ctrl.signal,load:async()=>{throw Error('must not run')}}),e=>e.name==='AbortError')
})

test('SQLite gateway reads only assigned demand pinned fragments and independently checks exact quotes',async()=>{
 const {createSqliteReviewGateway}=await import('../src/sqlite-gateway.mjs')
 const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
 let reads=0
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:x=>x,loadSourceMaterial:async x=>{reads++;return load(x)}})
 try{
  await gateway.submitDemand(business,{demandId:'d',projectId:'p',title:'Renewal',commandId:'s',idempotencyKey:'s',intake})
  await assert.rejects(()=>gateway.readDemandSourceFragment(principal,{demandId:'d',...request}),e=>e.code==='FORBIDDEN')
  await gateway.advanceDemand(principal,{demandId:'d',next:'ANALYZING',expectedRevision:1,commandId:'c',idempotencyKey:'c'})
  const fragment=await gateway.readDemandSourceFragment(principal,{demandId:'d',...request,quote:'forged',tenantId:'evil'})
  assert.equal(fragment.text,bytes.toString('utf8').slice(0,11))
  await assert.rejects(()=>gateway.readDemandSourceFragment({...principal,actorId:'other'},{demandId:'d',...request}),e=>e.code==='FORBIDDEN')
  await assert.rejects(()=>gateway.readDemandSourceFragment(business,{demandId:'d',...request}),e=>e.code==='FORBIDDEN')
  assert.equal(reads,1)
  const intent=await gateway.saveIntentDraft(principal,{demandId:'d',expectedRevision:2,commandId:'i',idempotencyKey:'i',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Review'}]}})
  await gateway.reportIssueDraft(principal,{demandId:'d',expectedRevision:3,commandId:'q',idempotencyKey:'q',issueId:'q',question:'What does the source actually say?',intentRevision:1,intentHash:intent.contentHash})
  const candidate={sourceId:ref.id,revision:1,locator:fragment.locator,assurance:'RETRIEVED_NOT_VERIFIED',rule:JSON.stringify({type:'INTAKE_EXACT_QUOTE',version:'1',contentHash:ref.contentHash,quote:'forged'})}
  const command={demandId:'d',issueId:'q',expectedRevision:4,commandId:'e',idempotencyKey:'e',evidenceId:'e',candidate}
  const failed=await gateway.verifyIssueEvidence(principal,command)
  assert.equal(failed.outcome,'FAIL')
  assert.equal(failed.authorized,false)
  const passed=await gateway.verifyIssueEvidence(principal,{...command,expectedRevision:5,commandId:'e2',idempotencyKey:'e2',evidenceId:'e2',candidate:{...candidate,rule:JSON.stringify({type:'INTAKE_EXACT_QUOTE',version:'1',contentHash:ref.contentHash,quote:fragment.text})}})
  assert.equal(passed.outcome,'PASS')
  assert.equal(passed.assurance,'INDEPENDENT_CHECK')
  assert.equal((await gateway.listIssueEvidence(principal,{demandId:'d',issueId:'q'})).length,2)
 }finally{gateway.close()}
})
