import test from 'node:test'
import assert from 'node:assert/strict'
import { createAnalysisSession, AnalysisError } from '../src/analysis.mjs'

const business = { tenantId: 't1', actorId: 'business', roles: ['BUSINESS'] }
const bp = { tenantId: 't1', actorId: 'bp', roles: ['DATA_BP'] }
const other = { tenantId: 't2', actorId: 'x', roles: ['DATA_BP'] }
const message = '销售需要按月看续约率，包含客户明细和指标趋势；合同存在撤销和重签，希望财务与销售口径明确；每日9点更新，供 BI 看板和 AI 分析使用。'
const candidates = [
  { id: 'history-1', kind: 'HISTORY', revision: 2, summary: '此前续约率需求采用合同生效版本，已取消合同不计入', locator: 'req/456#rule', score: .91, access: 'ALLOW', status: 'ACTIVE' },
  { id: 'asset-wrong', kind: 'ASSET', revision: 1, summary: '销售合同废弃快照表', locator: 'catalog/old', score: .99, access: 'ALLOW', status: 'DEPRECATED' },
  { id: 'asset-good', kind: 'ASSET', revision: 7, summary: '合同明细表，合同状态与生效时间', locator: 'catalog/contracts#columns', score: .82, access: 'ALLOW', status: 'ACTIVE' },
  { id: 'semantic-1', kind: 'SEMANTIC', revision: 3, summary: '续约率：销售按照经营主体统计，财务按照结算主体统计，需业务选择', locator: 'semantic/renewal#definition', score: .87, access: 'ALLOW', status: 'ACTIVE' },
  { id: 'lineage-1', kind: 'LINEAGE', revision: 5, summary: '合同明细通过 CDC 到 Flink 聚合到 BI；重签可能造成重复计数', locator: 'lineage/renewal#edge', score: .76, access: 'ALLOW', status: 'ACTIVE' },
  { id: 'experience-1', kind: 'EXPERIENCE', revision: 4, summary: '经验：合同重签需要校验粒度和去重，否则续约率虚高', locator: 'practice/dedup#rule', score: .7, access: 'ALLOW', status: 'VERIFIED' },
  { id: 'secret-1', kind: 'HISTORY', revision: 3, summary: '不能给需求人看的客户名单', locator: 'private', score: 1, access: 'DENY', status: 'ACTIVE' }
]
const connector = (rows=candidates) => ({
  async search({kind}) { return rows.filter(x=>x.kind===kind) }
})
const session = (opts={})=>createAnalysisSession({connector:connector(opts.rows),maxCandidates:30})
async function analyse(s=session(),source=message) {
 return s.analyze({principal: business,demandId:'d1',intake:{
  message:source, sourceRefs:[{id:'input-1',version:'1',locator:'chat/msg#0'}],
  attachments:[{id:'screenshot-1',kind:'IMAGE',version:'2',locator:'screenshot#2'}]
 }})
}
test('T01 full first-message intake is preserved, no mandatory technical fields',async()=>{
 const r=await analyse()
 assert.equal(r.intake.message,message)
 assert.deepEqual(r.intake.attachments.map(x=>x.id),['screenshot-1'])
 assert.equal(r.intake.sourceRefs[0].locator,'chat/msg#0')
 assert.equal(r.stage,'AWAITING_BP_REVIEW')
})
test('T02 professional inputs use original locators and versioned evidence',async()=>{
 const r=await analyse()
 assert.deepEqual(new Set(r.evidence.map(x=>x.kind)),new Set(['HISTORY','ASSET','SEMANTIC','LINEAGE','EXPERIENCE']))
 assert.ok(r.evidence.every(x=>x.sourceId && x.revision>0 && x.locator))
 assert.ok(!JSON.stringify(r).includes('secret-1'))
})
test('T03 high-score deprecated asset is rejected rather than believed',async()=>{
 const r=await analyse()
 assert.ok(r.rejections.some(x=>x.sourceId==='asset-wrong'&&x.reason==='STALE_SOURCE'))
 assert.ok(!r.evidence.some(x=>x.sourceId==='asset-wrong'))
})
test('T08 technical grain risks stay with BP; business gets only irreplaceable ambiguity',async()=>{
 const r=await analyse()
 assert.ok(r.issues.some(i=>i.ownerRole==='DATA_BP'&&i.type==='TECHNICAL'))
 assert.ok(r.issues.some(i=>i.ownerRole==='BUSINESS'&&i.type==='SEMANTIC'))
 assert.equal(r.requests.filter(x=>x.targetRole==='BUSINESS').length,1)
 assert.equal(r.requests.filter(x=>x.targetRole==='DATA_BP').length,1)
 assert.ok(r.requests.every(x=>x.subjectRefs.length>0&&x.issueIds.length>0))
})
test('unknown/out-of-date evidence is not promoted to a verified fact',async()=>{
 const r=await analyse(session({rows:[{...candidates[2],status:'UNKNOWN'}]}))
 assert.deepEqual(r.evidence,[])
 assert.equal(r.readiness,'BLOCKED_MISSING_CONTEXT')
})
test('untrusted missing source locator is rejected, with no fabricated evidence',async()=>{
 const bad={...candidates[2],locator:''}
 const r=await analyse(session({rows:[bad]}))
 assert.equal(r.evidence.length,0)
 assert.ok(r.rejections.some(x=>x.reason==='INCOMPLETE_PROVENANCE'))
})
test('missing capability adapters fail closed and are reported',async()=>{
 const s=createAnalysisSession({connector:{async search({kind}) {if(kind==='LINEAGE')throw new Error('downstream unavailable');return []}}})
 const r=await analyse(s)
 assert.ok(r.retrievalFailures.some(x=>x.kind==='LINEAGE'))
 assert.equal(r.readiness,'BLOCKED_MISSING_CONTEXT')
})
test('tenant authorization must be enforced by connector, not score',async()=>{
 const s=createAnalysisSession({connector:connector()})
 await assert.rejects(()=>s.analyze({principal:other,demandId:'d1',intake:{message,sourceRefs:[],attachments:[]},tenantId:'t1'}),e=>e.code==='TENANT_MISMATCH')
})
test('BP review requires bound version/hash and cannot be silently auto-confirmed',async()=>{
 const s=session()
 const r=await analyse(s)
 assert.equal(r.authorized,false)
 await assert.rejects(()=>s.respond({principal:bp,requestId:r.requests.find(x=>x.targetRole==='DATA_BP').id,subjectRevision:999,subjectHash:r.subjectHash,answer:'检查粒度'}),e=>e.code==='STALE_CONFIRMATION')
 assert.equal(s.snapshot(r.id).authorized,false)
})
test('responses require assigned role and never directly commit Agreement',async()=>{
 const s=session()
 const r=await analyse(s)
 const request=r.requests.find(x=>x.targetRole==='BUSINESS')
 await assert.rejects(()=>s.respond({principal:bp,requestId:request.id,subjectRevision:r.revision,subjectHash:r.subjectHash,answer:'按销售经营主体'}),e=>e.code==='FORBIDDEN')
 const replied=await s.respond({principal:business,requestId:request.id,subjectRevision:r.revision,subjectHash:r.subjectHash,answer:'续约按销售经营主体'})
 assert.equal(replied.status,'ANSWERED')
 assert.equal(s.snapshot(r.id).authorized,false)
 assert.equal(s.snapshot(r.id).stage,'AWAITING_BP_REVIEW')
})
test('BP can close review but formal contract remains blocked until separate authorized command',async()=>{
 const s=session()
 const r=await analyse(s)
 const bpRequest=r.requests.find(x=>x.targetRole==='DATA_BP')
 const response=await s.respond({principal:bp,requestId:bpRequest.id,subjectRevision:r.revision,subjectHash:r.subjectHash,answer:'先校验合同粒度，业务语义待确认'})
 assert.equal(response.status,'ANSWERED')
 assert.equal(s.snapshot(r.id).authorized,false)
})
test('analysis cannot invent catalog answers from first-message text alone',async()=>{
 const r=await analyse(session({rows:[]}))
 assert.equal(r.evidence.length,0)
 assert.equal(r.readiness,'BLOCKED_MISSING_CONTEXT')
 assert.ok(r.issues.some(x=>x.type==='DATA'))
})


test('collaboration requests create audit events and never auto-authorize',async()=>{
 const s=session()
 const r=await analyse(s)
 const initial=s.events(r.id)
 assert.equal(initial.filter(e=>e.type==='collaboration.requested').length,r.requests.length)
 for(const req of r.requests){
  const principal=req.targetRole==='BUSINESS'?business:bp
  await s.respond({principal,requestId:req.id,subjectRevision:r.revision,subjectHash:r.subjectHash,
    answer:req.targetRole==='BUSINESS'?'销售经营口径':'待独立粒度和来源验证'})
 }
 const final=s.snapshot(r.id)
 assert.equal(final.stage,'READY_FOR_AUTHORIZED_DECISION')
 assert.equal(final.authorized,false)
 assert.equal(s.events(r.id).filter(e=>e.type==='collaboration.responded').length,r.requests.length)
})
test('a repeated business answer cannot overwrite its original response',async()=>{
 const s=session(),r=await analyse(s)
 const req=r.requests.find(x=>x.targetRole==='BUSINESS')
 await s.respond({principal:business,requestId:req.id,subjectRevision:r.revision,subjectHash:r.subjectHash,answer:'销售经营口径'})
 await assert.rejects(()=>s.respond({principal:business,requestId:req.id,subjectRevision:r.revision,subjectHash:r.subjectHash,answer:'另一种口径'}),e=>e.code==='REQUEST_NOT_OPEN')
})


test('semantic definition candidates are versioned and treated as conflicts, not automatic authority',async()=>{
 const r=await analyse()
 const term=r.evidence.find(e=>e.kind==='SEMANTIC')
 assert.equal(term.revision,3)
 assert.equal(term.locator,'semantic/renewal#definition')
 assert.ok(r.issues.some(i=>i.type==='SEMANTIC'&&i.ownerRole==='BUSINESS'))
 assert.equal(r.authorized,false)
})

test('pre-aborted analysis does not call connectors',async()=>{
 const controller=new AbortController()
 controller.abort()
 let calls=0
 const s=createAnalysisSession({connector:{async search(){calls++;return []}}})
 await assert.rejects(()=>s.analyze({principal:business,demandId:'d1',intake:{message,sourceRefs:[],attachments:[]},signal:controller.signal}),e=>e.code==='ABORTED')
 assert.equal(calls,0)
})

test('cancelled connector rejection is not converted into a recoverable retrieval failure',async()=>{
 const controller=new AbortController()
 const calls=[]
 const signals=[]
 const s=createAnalysisSession({connector:{async search({kind,signal}){
  calls.push(kind);signals.push(signal)
  controller.abort()
  throw new Error('transport cancelled')
 }}})
 await assert.rejects(()=>s.analyze({principal:business,demandId:'d1',intake:{message,sourceRefs:[],attachments:[]},signal:controller.signal}),e=>e.code==='ABORTED')
 assert.deepEqual(calls,['HISTORY'])
 assert.equal(signals[0],controller.signal)
})

test('cancellation after a successful connector return also stops analysis',async()=>{
 const controller=new AbortController()
 const calls=[]
 const s=createAnalysisSession({connector:{async search({kind,signal}){
  calls.push(kind)
  controller.abort()
  return candidates.filter(x=>x.kind===kind)
 }}})
 await assert.rejects(()=>s.analyze({principal:business,demandId:'d1',intake:{message,sourceRefs:[],attachments:[]},signal:controller.signal}),e=>e.code==='ABORTED')
 assert.deepEqual(calls,['HISTORY'])
})
