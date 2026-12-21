import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createSqliteDemandStore } from '../src/sqlite-commands.mjs'

const business = { tenantId: 'a', actorId: 'requester', roles: ['BUSINESS'], projectIds: ['p-1'] }
const bp = { tenantId: 'a', actorId: 'bp', roles: ['DATA_BP'], projectIds: ['p-1'] }
const alien = { tenantId: 'b', actorId: 'bp', roles: ['DATA_BP'], projectIds: ['p-1'] }
const input = { commandId: 'c1', idempotencyKey: 'k1', demandId: 'd1', payload: { title: 'Renewal analysis', projectId: 'p-1' } }
const advance = { commandId: 'c2', idempotencyKey: 'k2', demandId: 'd1', expectedRevision: 1, payload: { next: 'ANALYZING' } }
const rejects = (code, fn) => assert.throws(fn, e => e.code === code)

test('DB01/05/09 file SQLite persists demand, receipt and outbox across reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-'))
  const path = join(dir, 'requirements.db')
  let store
  try {
    store = createSqliteDemandStore(path)
    const first = store.submit(business, input)
    assert.equal(first.demand.status, 'DRAFT')
    store.close()
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.submit(business, input), first)
    assert.deepEqual(store.get(business, 'd1'), first.demand)
    assert.equal(store.events(business, 'd1').length, 1)
    rejects('IDEMPOTENCY_CONFLICT', () => store.submit(business, { ...input, payload: { title: 'changed', projectId: 'p-1' } }))
  } finally { store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB06/07 stale revisions and cross tenant access fail without mutation', () => {
  const store = createSqliteDemandStore(':memory:')
  try {
    store.submit(business, input)
    rejects('NOT_FOUND', () => store.get(alien, 'd1'))
    rejects('NOT_FOUND', () => store.advance(alien, advance))
    assert.equal(store.advance(bp, advance).demand.revision, 2)
    rejects('REVISION_CONFLICT', () => store.advance(bp, { ...advance, commandId: 'c3', idempotencyKey: 'k3', payload: { next: 'READY_FOR_REVIEW' } }))
    assert.equal(store.events(business, 'd1').length, 2)
    rejects('FORBIDDEN', () => store.get({ ...business, actorId: 'other' }, 'd1'))
    rejects('FORMAL_GATE_UNAVAILABLE', () => store.advance(bp, { ...advance, commandId: 'c4', idempotencyKey: 'k4', expectedRevision: 2, payload: { next: 'BASELINED' } }))
  } finally { store.close() }
})

test('DB04/13 actual database write failure rolls back demand and receipt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    inspector = new DatabaseSync(path)
    inspector.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox_event BEGIN SELECT RAISE(ABORT, 'injected failure'); END;")
    assert.throws(() => store.submit(business, input), /injected failure/)
    rejects('NOT_FOUND', () => store.get(business, 'd1'))
    assert.equal(inspector.prepare('SELECT count(*) AS n FROM command_receipt').get().n, 0)
    inspector.exec('DROP TRIGGER fail_outbox')
    assert.equal(store.submit(business, input).demand.revision, 1)
    assert.equal(store.events(business, 'd1').length, 1)
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

const intake = { message: '续约率按有效合同统计，部分续约另行确认', sourceRefs: [{ id: 'chat-1', locator: 'message:3' }], attachments: [{ id: 'file-1', locator: 'page:2' }] }
const rich = { ...input, payload: { ...input.payload, intake } }

test('DB03 intake is persisted separately, unchanged after restart, and protected by identity', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-intake-'))
  const path = join(dir, 'requirements.db')
  let store
  try {
    store = createSqliteDemandStore(path)
    const first = store.submit(business, rich)
    store.close()
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.getInitialIntake(business, 'd1'), intake)
    assert.deepEqual(store.submit(business, rich), first)
    rejects('FORBIDDEN', () => store.getInitialIntake({ ...business, actorId: 'other' }, 'd1'))
    rejects('NOT_FOUND', () => store.getInitialIntake(alien, 'd1'))
    rejects('IDEMPOTENCY_CONFLICT', () => store.submit(business, { ...rich, payload: { ...rich.payload, intake: { ...intake, message: 'changed' } } }))
    store.advance(bp, advance)
    assert.deepEqual(store.getInitialIntake(bp, 'd1'), intake)
  } finally { store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB03/04/08 immutable intake has tenant FK and rolls back with the demand', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-intake-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    inspector = new DatabaseSync(path)
    inspector.exec('PRAGMA foreign_keys=ON')
    inspector.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox_event BEGIN SELECT RAISE(ABORT, 'injected failure'); END;")
    assert.throws(() => store.submit(business, rich), /injected failure/)
    assert.equal(inspector.prepare('SELECT count(*) AS n FROM initial_intake').get().n, 0)
    inspector.exec('DROP TRIGGER fail_outbox')
    store.submit(business, rich)
    assert.throws(() => inspector.exec("UPDATE initial_intake SET content='{}'"), /immutable/i)
    assert.throws(() => inspector.exec("DELETE FROM initial_intake"), /immutable/i)
    assert.throws(() => inspector.prepare('INSERT INTO initial_intake(tenant_id,demand_id,content) VALUES(?,?,?)').run('b','d1',JSON.stringify(intake)), /FOREIGN KEY/)
    assert.deepEqual(store.getInitialIntake(business,'d1'), intake)
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB11 upgrade v1 database preserves original demand, receipt and event', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-upgrade-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    const first = store.submit(business, input)
    store.close()
    // Reconstruct the previous schema from the unchanged v1 tables.
    inspector = new DatabaseSync(path)
    inspector.exec('DROP TABLE professional_review_journal; DROP TABLE contract_change_candidate; DROP TABLE native_change_completion; DROP TABLE native_change_reservation; DROP TABLE native_release; DROP TABLE native_revision; DROP TABLE domain_artifact_revision; DROP TABLE demand_fulfillment; DROP TABLE component_rehandoff; DROP TABLE component_invalidation; DROP TABLE consumption_verification; DROP TABLE component_handoff; DROP TABLE agreement_baseline; DROP TABLE agreement_draft_revision; DROP TABLE issue_obligation_set; DROP TABLE issue_review_decision; DROP TABLE resume_receipt; DROP TABLE demand_session; DROP TABLE issue_evidence; DROP TABLE issue_draft; DROP TABLE intent_revision; DROP TABLE review_request; DROP TABLE review_snapshot; DROP TABLE initial_intake; PRAGMA user_version=1;')
    inspector.close(); inspector = undefined
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.submit(business,input),first)
    assert.equal(store.events(business,'d1').length,1)
    assert.equal(store.getInitialIntake(business,'d1'),null)
    store.close()
    inspector = new DatabaseSync(path)
    assert.equal(inspector.prepare('PRAGMA user_version').get().user_version, 25)
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB03 malformed intake is rejected without partial creation', () => {
  const store = createSqliteDemandStore(':memory:')
  try {
    rejects('INVALID_INTAKE', () => store.submit(business,{ ...rich,payload:{...rich.payload,intake:{message:' ',sourceRefs:[],attachments:[]}} }))
    assert.equal(store.eventCount(),0)
    rejects('NOT_FOUND',()=>store.get(business,'d1'))
  } finally {store.close()}
})

test('DB11 upgrade v2 preserves intake and adds review tables',()=>{
 const dir=mkdtempSync(join(tmpdir(),'requirement-v2-'))
 const path=join(dir,'requirements.db')
 let store,inspector
 try{
 store=createSqliteDemandStore(path)
 const first=store.submit(business,rich)
 store.close()
 inspector=new DatabaseSync(path)
 inspector.exec('DROP TABLE professional_review_journal; DROP TABLE contract_change_candidate; DROP TABLE native_change_completion; DROP TABLE native_change_reservation; DROP TABLE native_release; DROP TABLE native_revision; DROP TABLE domain_artifact_revision; DROP TABLE demand_fulfillment; DROP TABLE component_rehandoff; DROP TABLE component_invalidation; DROP TABLE consumption_verification; DROP TABLE component_handoff; DROP TABLE agreement_baseline; DROP TABLE agreement_draft_revision; DROP TABLE issue_obligation_set; DROP TABLE issue_review_decision; DROP TABLE resume_receipt; DROP TABLE demand_session; DROP TABLE issue_evidence; DROP TABLE issue_draft; DROP TABLE intent_revision; DROP TABLE review_request; DROP TABLE review_snapshot; PRAGMA user_version=2;')
 inspector.close();inspector=undefined
 store=createSqliteDemandStore(path)
 assert.deepEqual(store.submit(business,rich),first)
 assert.deepEqual(store.getInitialIntake(business,'d1'),intake)
 assert.equal(store.events(business,'d1').length,1)
 store.close()
 inspector=new DatabaseSync(path)
 assert.equal(inspector.prepare('PRAGMA user_version').get().user_version, 25)
 assert.equal(inspector.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('review_request','review_snapshot')").get().n,2)
 }finally{inspector?.close();store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('intent drafts are immutable versioned candidates linked to original intake',()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const r={demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}],authorized:true}}
 rejects('FORBIDDEN',()=>store.saveIntentDraft(business,r))
 const first=store.saveIntentDraft(bp,r)
 assert.equal(first.authorized,false)
 assert.deepEqual(store.saveIntentDraft(bp,r),first)
 rejects('REVISION_CONFLICT',()=>store.saveIntentDraft(bp,{...r,commandId:'i2',idempotencyKey:'i2'}))
 const second=store.saveIntentDraft(bp,{...r,expectedRevision:3,commandId:'i2',idempotencyKey:'i2',intent:{...r.intent,goal:'Revised renewal'}})
 assert.equal(second.revision,2)


 assert.deepEqual(store.getIntentDraft(business,'d1',1),first)
 assert.deepEqual(store.getInitialIntake(bp,'d1'),intake)
 rejects('FORBIDDEN',()=>store.getIntentDraft({...bp,projectIds:[]},'d1',1))
 }finally{store.close()}
})

test('issue drafts bind current intent and preserve stale history across restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-issue-'))
 const path=join(dir,'requirements.db')
 let store
 try{
 store=createSqliteDemandStore(path);store.submit(business,rich);store.advance(bp,advance)
 const r={demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}}
 const intent=store.saveIntentDraft(bp,r)
 const q={demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Which customer scope?',intentRevision:1,intentHash:intent.contentHash}
 rejects('STALE_INTENT',()=>store.reportIssueDraft(bp,{...q,intentHash:'wrong'}))
 const issue=store.reportIssueDraft(bp,q)
 assert.equal(issue.status,'OPEN')
 assert.deepEqual(store.reportIssueDraft(bp,q),issue)
 store.close();store=createSqliteDemandStore(path)
 assert.equal(store.listIssueDrafts(business,'d1')[0].stale,false)
 store.saveIntentDraft(bp,{...r,expectedRevision:4,commandId:'i2',idempotencyKey:'i2',intent:{...r.intent,goal:'New scope'}})
 assert.equal(store.listIssueDrafts(bp,'d1')[0].stale,true)
 rejects('STALE_INTENT',()=>store.reportIssueDraft(bp,{...q,expectedRevision:5,commandId:'q2',idempotencyKey:'q2',issueId:'other'}))
 rejects('FORBIDDEN',()=>store.listIssueDrafts({...bp,projectIds:[]},'d1'))
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('trusted verification persists negative evidence without resolving issue; stale result rejected',async()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const r={demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly dashboard'}]}}
 const intent=store.saveIntentDraft(bp,r)
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Correct source?',intentRevision:1,intentHash:intent.contentHash})
 const req={demandId:'d1',issueId:'scope',evidenceId:'e1',expectedRevision:4,commandId:'e1',idempotencyKey:'e1',candidate:{sourceId:'contracts',revision:1,locator:'catalog:contracts',assurance:'RETRIEVED_NOT_VERIFIED'}}
 const verifier=async()=>({access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'sample',locator:'fixture:sample',outcome:'FAIL'})
 await assert.rejects(store.verifyIssueEvidence(bp,req,async()=>({...await verifier(),access:'DENY'})),/UNVERIFIED_SOURCE/)
 assert.equal(store.listIssueEvidence(bp,'d1','scope').length,0)
 const e=await store.verifyIssueEvidence(bp,req,verifier)
 assert.equal(e.outcome,'FAIL')
 assert.deepEqual(await store.verifyIssueEvidence(bp,req,()=>{throw Error('must not repeat')}),e)
 assert.equal(store.listIssueDrafts(bp,'d1')[0].status,'OPEN')
 await assert.rejects(store.verifyIssueEvidence(bp,{...req,evidenceId:'e2',commandId:'e2',idempotencyKey:'e2',expectedRevision:5},async()=>{
 store.saveIntentDraft(bp,{...r,expectedRevision:5,commandId:'i2',idempotencyKey:'i2'})
 return verifier()
 }),e=>e.code==='REVISION_CONFLICT')
 assert.equal(store.listIssueEvidence(bp,'d1','scope').length,1)
 }finally{store.close()}
})

test('issue collaboration rejects missing and duplicate issues and stale answers',()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const r={demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}}
 const intent=store.saveIntentDraft(bp,r)
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Which scope?',intentRevision:1,intentHash:intent.contentHash})
 const req={demandId:'d1',expectedRevision:4,commandId:'c1-review',idempotencyKey:'c1-review',issueId:'scope',requestId:'review1',targetRole:'BUSINESS',reason:'Business ownership choice'}
 rejects('NOT_FOUND',()=>store.requestIssueCollaboration(bp,{...req,issueId:'missing'}))
 const q=store.requestIssueCollaboration(bp,req)
 assert.deepEqual(store.requestIssueCollaboration(bp,req),q)
 rejects('COLLABORATION_ALREADY_OPEN',()=>store.requestIssueCollaboration(bp,{...req,expectedRevision:5,commandId:'c2-review',idempotencyKey:'c2-review',requestId:'review2'}))
 store.saveIntentDraft(bp,{...r,expectedRevision:5,commandId:'i2',idempotencyKey:'i2'})
 rejects('STALE_CONFIRMATION',()=>store.answerCollaboration(business,{requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'a1',idempotencyKey:'a1'}))
 }finally{store.close()}
})

test('state projection binds current intent and hides professional investigation from business',()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Internal source?',intentRevision:1,intentHash:intent.contentHash})
 const state=store.loadDemandState(bp,'d1')
 assert.equal(state.demand.revision,4)
 assert.equal(state.intent.contentHash,intent.contentHash)
 assert.equal(state.issues[0].id,'scope')
 assert.deepEqual(state.issues[0].evidence,[])
 assert.deepEqual(store.loadDemandState(business,'d1').issues,[])
 rejects('FORBIDDEN',()=>store.loadDemandState({...bp,projectIds:[]},'d1'))
 }finally{store.close()}
})

test('issue transition uses revision and whitelist and fails closed on formal resolution',()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Correct source?',intentRevision:1,intentHash:intent.contentHash})
 const r={demandId:'d1',issueId:'scope',expectedRevision:4,expectedIssueRevision:1,commandId:'s1',idempotencyKey:'s1',next:'INVESTIGATING',reason:'Inspect source'}
 rejects('FORBIDDEN',()=>store.advanceIssue(business,r))
 rejects('INVALID_TRANSITION',()=>store.advanceIssue(bp,{...r,next:'RESOLVED'}))
 const first=store.advanceIssue(bp,r)
 assert.equal(first.status,'INVESTIGATING')
 assert.deepEqual(store.advanceIssue(bp,r),first)
 const second={...r,expectedRevision:5,expectedIssueRevision:2,commandId:'s2',idempotencyKey:'s2',next:'VERIFYING'}
 assert.equal(store.advanceIssue(bp,second).status,'VERIFYING')
 rejects('ISSUE_GATE_REQUIRED',()=>store.advanceIssue(bp,{...second,expectedRevision:6,expectedIssueRevision:3,commandId:'s3',idempotencyKey:'s3',next:'RESOLVED'}))
 assert.equal(store.loadDemandState(bp,'d1').issues[0].status,'VERIFYING')
 }finally{store.close()}
})

test('issue collaboration waits durably and valid answer resumes investigation without resolving',()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-wait-'))
 let store
 try{
 const path=join(dir,'requirements.db')
 store=createSqliteDemandStore(path);store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Which scope?',intentRevision:1,intentHash:intent.contentHash})
 const q=store.requestIssueCollaboration(bp,{demandId:'d1',expectedRevision:4,commandId:'r1',idempotencyKey:'r1',issueId:'scope',requestId:'review1',targetRole:'BUSINESS',reason:'Business choice'})
 assert.equal(store.loadDemandState(bp,'d1').issues[0].status,'WAITING_DECISION')
 store.close();store=createSqliteDemandStore(path)
 assert.equal(store.loadDemandState(bp,'d1').issues[0].status,'WAITING_DECISION')
 const r={requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'a1',idempotencyKey:'a1'}
 const answer=store.answerCollaboration(business,r)
 assert.equal(answer.authorized,false)
 assert.equal(store.loadDemandState(bp,'d1').issues[0].status,'INVESTIGATING')
 assert.deepEqual(store.answerCollaboration(business,r),answer)
 assert.equal(store.loadDemandState(bp,'d1').demand.revision,6)
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('host session binding survives restart and rejects replacement and revoked scope',()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-session-'))
 let store
 try{
 const path=join(dir,'requirements.db')
 store=createSqliteDemandStore(path);store.submit(business,rich);store.advance(bp,advance)
 rejects('FORBIDDEN',()=>store.bindDemandSession(business,'d1','native-1'))
 const binding=store.bindDemandSession(bp,'d1','native-1')
 assert.deepEqual(store.bindDemandSession(bp,'d1','native-1'),binding)
 rejects('SESSION_BINDING_CONFLICT',()=>store.bindDemandSession(bp,'d1','native-2'))
 store.close();store=createSqliteDemandStore(path)
 assert.deepEqual(store.getDemandSession(bp,'d1'),binding)
 rejects('FORBIDDEN',()=>store.getDemandSession({...bp,projectIds:[]},'d1'))
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('resume events remain pending across restart until host acknowledgement',()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-resume-'))
 let store
 try{
 const path=join(dir,'requirements.db')
 store=createSqliteDemandStore(path);store.submit(business,rich);store.advance(bp,advance)
 store.bindDemandSession(bp,'d1','native-1')
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Which scope?',intentRevision:1,intentHash:intent.contentHash})
 const q=store.requestIssueCollaboration(bp,{demandId:'d1',expectedRevision:4,commandId:'r1',idempotencyKey:'r1',issueId:'scope',requestId:'review1',targetRole:'BUSINESS',reason:'Business choice'})
 assert.deepEqual(store.pendingResumeEvents(bp,'d1'),[])
 assert.deepEqual(store.discoverPendingResumeDemands(bp),[])
 store.answerCollaboration(business,{requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'a1',idempotencyKey:'a1'})
 const pending=store.pendingResumeEvents(bp,'d1')
 assert.equal(pending.length,1)
 assert.equal(pending[0].sessionId,'native-1')
 store.close();store=createSqliteDemandStore(path)
 assert.deepEqual(store.pendingResumeEvents(bp,'d1'),pending)
 assert.deepEqual(store.discoverPendingResumeDemands(bp),['d1'])
 assert.deepEqual(store.discoverPendingResumeDemands({...bp,projectIds:[]}),[])
 assert.deepEqual(store.discoverPendingResumeDemands({...bp,actorId:'other'}),[])
 assert.deepEqual(store.discoverPendingResumeDemands({...bp,tenantId:'other'}),[])
 rejects('FORBIDDEN',()=>store.discoverPendingResumeDemands(business))
 rejects('INVALID_INPUT',()=>store.discoverPendingResumeDemands(bp,101))
 rejects('FORBIDDEN',()=>store.pendingResumeEvents({...bp,projectIds:[]},'d1'))
 rejects('SESSION_BINDING_CONFLICT',()=>store.acknowledgeResume(bp,'d1',pending[0].eventId,'wrong'))
 const ack=store.acknowledgeResume(bp,'d1',pending[0].eventId,'native-1')
 assert.deepEqual(store.acknowledgeResume(bp,'d1',pending[0].eventId,'native-1'),ack)
 assert.deepEqual(store.pendingResumeEvents(bp,'d1'),[])
 assert.deepEqual(store.discoverPendingResumeDemands(bp),[])
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('resolution preflight is scoped, read-only and never promotes generic PASS to authorization',async()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Correct source?',intentRevision:1,intentHash:intent.contentHash})
 const r={demandId:'d1',issueId:'scope',expectedRevision:4,expectedIssueRevision:1,commandId:'s1',idempotencyKey:'s1',next:'INVESTIGATING',reason:'Inspect'}
 store.advanceIssue(bp,r)
 store.advanceIssue(bp,{...r,expectedRevision:5,expectedIssueRevision:2,commandId:'s2',idempotencyKey:'s2',next:'VERIFYING'})
 const subjectBefore=store.prepareIssueDecision(bp,'d1','scope')
 assert.equal(subjectBefore.authorized,false)
 assert.deepEqual(store.prepareIssueDecision(bp,'d1','scope'),subjectBefore)
 rejects('FORBIDDEN',()=>store.prepareIssueDecision(business,'d1','scope'))
 const before=store.inspectIssueResolution(bp,'d1','scope')
 assert.deepEqual(before.blockers,['PASS_EVIDENCE_MISSING','TYPED_OBLIGATION_DECISION_REQUIRED'])
 rejects('FORBIDDEN',()=>store.inspectIssueResolution(business,'d1','scope'))
 const req={demandId:'d1',issueId:'scope',evidenceId:'e1',expectedRevision:6,commandId:'e1',idempotencyKey:'e1',candidate:{sourceId:'contracts',revision:1,locator:'catalog:contracts',assurance:'RETRIEVED_NOT_VERIFIED'}}
 await store.verifyIssueEvidence(bp,req,async()=>({access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'sample',locator:'fixture:sample',outcome:'PASS'}))
 const subjectAfter=store.prepareIssueDecision(bp,'d1','scope')
 assert.notEqual(subjectAfter.subjectHash,subjectBefore.subjectHash)
 assert.equal(subjectAfter.subject.evidence.length,1)
 assert.equal(subjectAfter.subject.aggregateRevision,7)
 const after=store.inspectIssueResolution(bp,'d1','scope')
 assert.deepEqual(after.blockers,['TYPED_OBLIGATION_DECISION_REQUIRED'])
 assert.equal(after.canResolve,false)
 assert.equal(after.authorized,false)
 assert.equal(store.loadDemandState(bp,'d1').demand.revision,7)
 const review={demandId:'d1',issueId:'scope',decisionId:'decision1',commandId:'decision1',idempotencyKey:'decision1',expectedRevision:7,subjectHash:subjectBefore.subjectHash,choice:'ACCEPT',reason:'Reviewed',authorized:true}
 rejects('STALE_CONFIRMATION',()=>store.recordIssueReview(bp,review))
 const current={...review,subjectHash:subjectAfter.subjectHash}
 rejects('FORBIDDEN',()=>store.recordIssueReview(business,current))
 const recorded=store.recordIssueReview(bp,current)
 assert.equal(recorded.authorized,false)
 assert.equal(recorded.actorId,bp.actorId)
 assert.deepEqual(store.recordIssueReview(bp,current),recorded)
 assert.deepEqual(store.getIssueReview(bp,'d1','decision1'),recorded)
 const input={demandId:'d1',issueId:'scope',expectedRevision:8,commandId:'o1',idempotencyKey:'o1',obligations:[{id:'o1',sourceId:'contracts',sourceRevision:1,method:'sample'}]}
 rejects('FORBIDDEN',()=>store.saveIssueObligations(business,input))
 const saved=store.saveIssueObligations(bp,input)
 assert.equal(saved.revision,1)
 assert.deepEqual(store.saveIssueObligations(bp,input),saved)
 const updated=store.prepareIssueDecision(bp,'d1','scope')
 assert.equal(updated.subject.obligationCheck.allMatched,true)
 assert.equal(updated.subject.obligationSet.authorized,false)
 assert.notEqual(updated.subjectHash,subjectAfter.subjectHash)
 const changed=store.saveIssueObligations(bp,{...input,expectedRevision:9,commandId:'o2',idempotencyKey:'o2',obligations:[{...input.obligations[0],method:'profile'}]})
 assert.equal(changed.revision,2)
 assert.equal(store.prepareIssueDecision(bp,'d1','scope').subject.obligationCheck.allMatched,false)
 assert.equal(store.getIssueReview(bp,'d1','decision1').subject.obligationSet,null)
 assert.ok(store.inspectReviewedResolution(bp,'d1','scope','decision1').blockers.includes('STALE_CONFIRMATION'))
 const finalSet=store.saveIssueObligations(bp,{...input,expectedRevision:10,commandId:'o3',idempotencyKey:'o3'})
 assert.equal(finalSet.revision,3)
 const subject=store.prepareIssueDecision(bp,'d1','scope')
 store.recordIssueReview(bp,{...review,decisionId:'decision2',commandId:'decision2',idempotencyKey:'decision2',expectedRevision:11,subjectHash:subject.subjectHash})
 assert.deepEqual(store.inspectReviewedResolution(bp,'d1','scope','decision2'),{decisionId:'decision2',issueId:'scope',blockers:[],reviewEligible:true,authorized:false,canResolve:false})
 rejects('FORBIDDEN',()=>store.inspectReviewedResolution(business,'d1','scope','decision2'))
 store.saveIssueObligations(bp,{...input,expectedRevision:12,commandId:'o4',idempotencyKey:'o4'})
 assert.ok(store.inspectReviewedResolution(bp,'d1','scope','decision2').blockers.includes('STALE_CONFIRMATION'))
 const fresh=store.prepareIssueDecision(bp,'d1','scope')
 store.recordIssueReview(bp,{...review,decisionId:'decision3',commandId:'decision3',idempotencyKey:'decision3',expectedRevision:13,subjectHash:fresh.subjectHash})
 const resolution={demandId:'d1',issueId:'scope',decisionId:'decision3',expectedRevision:14,commandId:'resolve',idempotencyKey:'resolve',authorized:true}
 rejects('CAPABILITY_UNAVAILABLE',()=>store.resolveReviewedIssue(bp,resolution))
 rejects('FORBIDDEN',()=>store.resolveReviewedIssue(bp,resolution,()=>({humanConfirmed:true,sourcesCurrent:true})))
 const authorize=({principal,subjectHash,decisionId})=>({actorId:principal.actorId,subjectHash,decisionId,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-approval'})
 rejects('FORBIDDEN',()=>store.resolveReviewedIssue(business,resolution,authorize))
 const resolved=store.resolveReviewedIssue(bp,resolution,authorize)
 assert.equal(resolved.status,'RESOLVED')
 assert.equal(resolved.resolution.decisionId,'decision3')
 assert.deepEqual(store.resolveReviewedIssue(bp,resolution,authorize),resolved)


 assert.equal(store.inspectIssueResolution(bp,'d1','scope').canResolve,false)
 }finally{store.close()}
})

test('agreement draft binds current intent and derives only actual work',()=>{
 const store=createSqliteDemandStore(':memory:')
 try{
 store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 const r={demandId:'d1',expectedRevision:3,commandId:'a1',idempotencyKey:'a1',intentRevision:1,intentHash:intent.contentHash,components:[{id:'metric',type:'METRIC',action:'REUSE',workScope:'NONE',specification:{name:'Renewal'}},{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{name:'Monthly renewal'}}],authorized:true}
 rejects('FORBIDDEN',()=>store.saveAgreementDraft(business,r))
 rejects('STALE_INTENT',()=>store.saveAgreementDraft(bp,{...r,intentHash:'wrong'}))
 const draft=store.saveAgreementDraft(bp,r)
 assert.equal(draft.authorized,false)
 assert.equal(draft.packages.length,1)
 assert.equal(draft.packages[0].kind,'NON_DEVELOPMENT_WORK')
 assert.equal(draft.packages[0].componentId,'bi')
 assert.deepEqual(store.saveAgreementDraft(bp,r),draft)
 assert.deepEqual(store.getAgreementDraft(bp,'d1',1),draft)
 const preflight=store.prepareAgreementBaseline(bp,'d1',1)
 assert.equal(preflight.authorized,false)
 assert.ok(preflight.blockers.includes('INVALID_TRANSITION'))
 assert.ok(preflight.blockers.includes('FORMAL_SPECIFICATION_VALIDATION_REQUIRED'))
 assert.deepEqual(store.prepareAgreementBaseline(bp,'d1',1),preflight)
 rejects('FORBIDDEN',()=>store.prepareAgreementBaseline(business,'d1',1))
 const next=store.saveAgreementDraft(bp,{...r,expectedRevision:4,commandId:'a2',idempotencyKey:'a2'})
 assert.equal(next.revision,2)
 rejects('STALE_CONFIRMATION',()=>store.prepareAgreementBaseline(bp,'d1',1))
 assert.notEqual(store.prepareAgreementBaseline(bp,'d1',2).subjectHash,preflight.subjectHash)
 store.advance(bp,{...advance,expectedRevision:5,commandId:'review',idempotencyKey:'review',payload:{next:'READY_FOR_REVIEW'}})
 const ready=store.prepareAgreementBaseline(bp,'d1',2)
 const command={demandId:'d1',draftRevision:2,expectedRevision:6,subjectHash:ready.subjectHash,commandId:'baseline',idempotencyKey:'baseline'}
 rejects('CAPABILITY_UNAVAILABLE',()=>store.baselineAgreement(bp,command))
 rejects('FORBIDDEN',()=>store.baselineAgreement(bp,command,()=>({humanConfirmed:true})))
 const authorize=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'fixture-baseline'})
 const baseline=store.baselineAgreement(bp,command,authorize)
 assert.equal(baseline.status,'BASELINED')
 assert.equal(baseline.packages[0].authorized,false)
 assert.deepEqual(store.baselineAgreement(bp,command,authorize),baseline)
 assert.deepEqual(store.getAgreementBaseline(bp,'d1'),baseline)
 const handoff={demandId:'d1',componentId:'bi',agreementHash:baseline.contentHash,expectedRevision:7,commandId:'handoff-bi',idempotencyKey:'handoff-bi'}
 rejects('CAPABILITY_UNAVAILABLE',()=>store.handoffComponent(bp,handoff))
 const recipient={tenantId:'a',actorId:'bi-owner',roles:['BI_OWNER'],projectIds:['p-1']}
 const permit=({principal,subjectHash,subject})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-handoff',ownerRole:'BI_OWNER',...(subject.component.id==='bi'?{recipient:{tenantId:'a',projectId:'p-1',actorId:'bi-owner',role:'BI_OWNER'}}:{})})
 rejects('FORBIDDEN',()=>store.handoffComponent(bp,handoff,x=>({...permit(x),dependenciesReady:false})))
 const bi=store.handoffComponent(bp,handoff,permit)
 assert.equal(bi.packages[0].authorized,true)
 assert.equal(store.get(bp,'d1').status,'BASELINED')
 assert.deepEqual(store.handoffComponent(bp,handoff,permit),bi)
 const metric=store.handoffComponent(bp,{...handoff,componentId:'metric',expectedRevision:8,commandId:'handoff-metric',idempotencyKey:'handoff-metric'},permit)
 assert.equal(metric.packages.length,0)
 assert.equal(store.listComponentHandoffs(bp,'d1').length,2)
 const check={demandId:'d1',agreementHash:baseline.contentHash,expectedRevision:9,commandId:'verify-consumption',idempotencyKey:'verify-consumption',consumptionStatus:'PASS'}
 rejects('CAPABILITY_UNAVAILABLE',()=>store.recordConsumptionVerification(bp,check))
 const independent=({subjectHash})=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture-independent',keys:['month'],expected:[{month:'2026-01',rate:0.8}],actual:[{month:'2026-02',rate:0.8}],componentResults:[{componentId:'metric',status:'PASS'},{componentId:'bi',status:'PASS'}]})
 rejects('FORBIDDEN',()=>store.recordConsumptionVerification(bp,check,x=>({...independent(x),independent:false})))
 const result=store.recordConsumptionVerification(bp,check,independent)
 assert.equal(result.componentStatus,'PASS')
 assert.equal(result.consumptionStatus,'FAIL')
 assert.equal(result.counterexamples.length,2)
 assert.equal(result.authorized,false)
 assert.deepEqual(store.recordConsumptionVerification(bp,check,independent),result)
 assert.deepEqual(store.listConsumptionVerifications(bp,'d1'),[result])
 const recipientBefore=store.listProfessionalWork(recipient)
 assert.equal(recipientBefore.status,'available')
 assert.equal(recipientBefore.items.length,1)
 assert.equal(recipientBefore.items[0].componentId,'bi')
 assert.equal(recipientBefore.items[0].state,'HANDED_OFF')
 assert.equal(recipientBefore.items[0].authorized,false)
 const invalidation={demandId:'d1',agreementHash:baseline.contentHash,verificationRevision:1,expectedRevision:10,commandId:'invalidate-bi',idempotencyKey:'invalidate-bi'}
 const assess=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,evidenceRef:'fixture-impact',impacts:[{componentId:'bi',reason:'Wrong month filter'}]})
 rejects('CAPABILITY_UNAVAILABLE',()=>store.invalidateComponents(bp,invalidation))
 rejects('INVALID_IMPACT',()=>store.invalidateComponents(bp,invalidation,x=>({...assess(x),impacts:[{componentId:'unknown',reason:'invalid'}]})))
 const invalidated=store.invalidateComponents(bp,invalidation,assess)
 assert.deepEqual(invalidated.map(x=>x.componentId),['bi'])
 assert.deepEqual(store.invalidateComponents(bp,invalidation,assess),invalidated)
 assert.deepEqual(store.listComponentInvalidations(bp,'d1'),invalidated)
 assert.deepEqual(store.getComponentState(bp,'d1').map(x=>[x.componentId,x.status]),[['bi','INVALIDATED'],['metric','HANDED_OFF']])
 const recipientInvalidated=store.listProfessionalWork(recipient)
 assert.equal(recipientInvalidated.items[0].state,'INVALIDATED')
 assert.equal(recipientInvalidated.items[0].subjectHash,recipientBefore.items[0].subjectHash)
 assert.ok(recipientInvalidated.items[0].aggregateRevision>recipientBefore.items[0].aggregateRevision)
 for(const denied of [{...recipient,actorId:'another'},{...recipient,projectIds:['other']},{...recipient,tenantId:'b'},{...recipient,roles:['DATA_DEVELOPER']}])assert.deepEqual(store.listProfessionalWork(denied),{status:'unavailable'})
 const retry={...check,expectedRevision:11,commandId:'retry',idempotencyKey:'retry'}
 rejects('COMPONENT_REPAIR_REQUIRED',()=>store.recordConsumptionVerification(bp,retry,independent))
 const repair={demandId:'d1',componentId:'bi',agreementHash:baseline.contentHash,verificationRevision:1,expectedRevision:11,commandId:'repair',idempotencyKey:'repair'}
 const repaired=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-repair',implementationRef:'dashboard:v2'})
 rejects('INVALID_TRANSITION',()=>store.rehandoffComponent(bp,{...repair,componentId:'metric'},repaired))
 rejects('CAPABILITY_UNAVAILABLE',()=>store.rehandoffComponent(bp,repair))
 const repairedRecord=store.rehandoffComponent(bp,repair,repaired)
 assert.deepEqual(store.rehandoffComponent(bp,repair,repaired),repairedRecord)
 assert.ok(store.getComponentState(bp,'d1').every(x=>x.status==='HANDED_OFF'))
 const recipientRepaired=store.listProfessionalWork(recipient)
 assert.equal(recipientRepaired.items[0].state,'REHANDED_OFF')
 assert.equal(recipientRepaired.items[0].subjectHash,recipientBefore.items[0].subjectHash)
 assert.equal(recipientRepaired.items[0].authorized,false)
 assert.ok(!('implementationRef' in recipientRepaired.items[0]))
 const second=store.recordConsumptionVerification(bp,{...retry,expectedRevision:12},x=>{
   assert.equal(x.subject.currentComponents.find(c=>c.componentId==='bi').repair.implementationRef,'dashboard:v2')
   const proof=independent(x);return {...proof,actual:proof.expected}
 })
 assert.equal(second.consumptionStatus,'PASS')
 assert.equal(second.revision,2)
 const fulfill={demandId:'d1',agreementHash:baseline.contentHash,verificationRevision:2,expectedRevision:13,commandId:'fulfill',idempotencyKey:'fulfill'}
 const confirm=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-fulfill'})
 rejects('STALE_CONFIRMATION',()=>store.fulfillDemand(bp,{...fulfill,verificationRevision:1},confirm))
 rejects('FORBIDDEN',()=>store.fulfillDemand(business,fulfill,confirm))
 rejects('CAPABILITY_UNAVAILABLE',()=>store.fulfillDemand(bp,fulfill))
 rejects('FORBIDDEN',()=>store.fulfillDemand(bp,fulfill,x=>({...confirm(x),sourcesCurrent:false})))
 const fulfilled=store.fulfillDemand(bp,fulfill,confirm)
 assert.equal(fulfilled.status,'FULFILLED')
 assert.deepEqual(store.fulfillDemand(bp,fulfill,confirm),fulfilled)
 assert.deepEqual(store.getFulfillment(business,'d1'),fulfilled)

 assert.deepEqual(store.getAgreementBaseline(bp,'d1'),baseline)
 assert.equal(store.listComponentHandoffs(bp,'d1').length,2)

 assert.equal(store.get(bp,'d1').status,'FULFILLED')

 assert.deepEqual(store.getAgreementBaseline(bp,'d1'),baseline)



 assert.equal(store.get(bp,'d1').status,'FULFILLED')
 }finally{store.close()}
})


test('DB11 unsupported future schema fails closed without changing stored data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-future-schema-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    const original = store.submit(business, rich)
    store.close(); store = undefined
    inspector = new DatabaseSync(path)
    inspector.exec('PRAGMA user_version=999;')
    const before = inspector.prepare('SELECT document FROM demand').get().document
    assert.throws(() => createSqliteDemandStore(path), /Unsupported requirement database schema: 999/)
    assert.equal(inspector.prepare('PRAGMA user_version').get().user_version, 999)
    assert.equal(inspector.prepare('SELECT document FROM demand').get().document, before)
    assert.equal(inspector.prepare('SELECT count(*) AS n FROM command_receipt').get().n, 1)
    assert.equal(inspector.prepare('SELECT count(*) AS n FROM outbox_event').get().n, 1)
    inspector.exec('PRAGMA user_version=25;')
    inspector.close(); inspector = undefined
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.submit(business, rich), original)
    assert.deepEqual(store.getInitialIntake(business, 'd1'), intake)
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})


test('DB04/11/13 failed multi-step migration rolls back schema and preserves original intake', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-migration-rollback-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    const original = store.submit(business, rich)
    store.close(); store = undefined
    inspector = new DatabaseSync(path)
    inspector.exec('DROP TABLE professional_review_journal; DROP TABLE contract_change_candidate; DROP TABLE native_change_completion; DROP TABLE native_change_reservation; DROP TABLE native_release; DROP TABLE native_revision; DROP TABLE domain_artifact_revision; DROP TABLE demand_fulfillment; DROP TABLE component_rehandoff; DROP TABLE component_invalidation; DROP TABLE consumption_verification; DROP TABLE component_handoff; DROP TABLE agreement_baseline; DROP TABLE agreement_draft_revision; DROP TABLE issue_obligation_set; DROP TABLE issue_review_decision; DROP TABLE resume_receipt; DROP TABLE demand_session; DROP TABLE issue_evidence; DROP TABLE issue_draft; DROP TABLE intent_revision; DROP TABLE review_request; DROP TABLE review_snapshot; PRAGMA user_version=2;')
    // A conflicting v4 object forces failure after v3 DDL has executed.
    inspector.exec('CREATE TABLE intent_revision (sentinel TEXT); INSERT INTO intent_revision VALUES (\'preserve\');')
    const schemaBefore = inspector.prepare("SELECT name,sql FROM sqlite_schema ORDER BY name").all()
    assert.throws(() => createSqliteDemandStore(path), /intent_revision.*already exists/)
    assert.equal(inspector.prepare('PRAGMA user_version').get().user_version, 2)
    assert.deepEqual(inspector.prepare("SELECT name,sql FROM sqlite_schema ORDER BY name").all(), schemaBefore)
    assert.equal(inspector.prepare('SELECT sentinel FROM intent_revision').get().sentinel, 'preserve')
    assert.deepEqual(JSON.parse(inspector.prepare('SELECT content FROM initial_intake').get().content), intake)
    inspector.exec('DROP TABLE intent_revision')
    inspector.close(); inspector = undefined
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.submit(business, rich), original)
    assert.deepEqual(store.getInitialIntake(business, 'd1'), intake)
    assert.equal(store.events(business, 'd1').length, 1)
    store.close(); store = undefined
    inspector = new DatabaseSync(path)
    assert.equal(inspector.prepare('PRAGMA user_version').get().user_version, 25)
    assert.deepEqual(inspector.prepare('PRAGMA foreign_key_check').all(), [])
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB11 v23 to v24 candidate migration preserves existing work and matches fresh schema',()=>{
 const dir=mkdtempSync(join(tmpdir(),'requirement-v23-candidate-'))
 const path=join(dir,'requirements.db')
 let store,inspector
 try{
  store=createSqliteDemandStore(path)
  const original=store.submit(business,rich)
  const events=store.events(business,'d1')
  store.close();store=undefined
  inspector=new DatabaseSync(path)
  const candidateSchema=()=>inspector.prepare("SELECT type,name,sql FROM sqlite_schema WHERE tbl_name='contract_change_candidate' ORDER BY type,name").all()
  const current=candidateSchema()
  assert.equal(current.filter(row=>row.type==='table').length,1)
  assert.equal(current.filter(row=>row.type==='trigger').length,3)
  // Reconstruct v23 by removing exactly the objects introduced by migration24.
  inspector.exec('DROP TABLE professional_review_journal; DROP TABLE contract_change_candidate; PRAGMA user_version=23;')
  assert.deepEqual(candidateSchema(),[])
  inspector.close();inspector=undefined
  store=createSqliteDemandStore(path)
  assert.deepEqual(store.submit(business,rich),original)
  assert.deepEqual(store.getInitialIntake(business,'d1'),intake)
  assert.deepEqual(store.events(business,'d1'),events)
  store.close();store=undefined
  inspector=new DatabaseSync(path)
  assert.equal(inspector.prepare('PRAGMA user_version').get().user_version,25)
  assert.deepEqual(candidateSchema(),current)
  assert.deepEqual(inspector.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{inspector?.close();store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('DB11 v24 migration refuses a conflicting candidate table rather than silently accepting it',()=>{
 const dir=mkdtempSync(join(tmpdir(),'requirement-v24-conflict-'))
 const path=join(dir,'requirements.db')
 let store,inspector
 try{
  store=createSqliteDemandStore(path)
  const original=store.submit(business,rich)
  store.close();store=undefined
  inspector=new DatabaseSync(path)
  inspector.exec("DROP TABLE professional_review_journal; DROP TABLE contract_change_candidate; PRAGMA user_version=23; CREATE TABLE contract_change_candidate (sentinel TEXT); INSERT INTO contract_change_candidate VALUES ('keep');")
  const before=inspector.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all()
  assert.throws(()=>createSqliteDemandStore(path),/contract_change_candidate.*already exists/)
  assert.equal(inspector.prepare('PRAGMA user_version').get().user_version,23)
  assert.deepEqual(inspector.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all(),before)
  assert.equal(inspector.prepare('SELECT sentinel FROM contract_change_candidate').get().sentinel,'keep')
  assert.deepEqual(JSON.parse(inspector.prepare('SELECT document FROM demand').get().document),original.demand)
  assert.deepEqual(JSON.parse(inspector.prepare('SELECT content FROM initial_intake').get().content),intake)
  inspector.exec('DROP TABLE contract_change_candidate')
  inspector.close();inspector=undefined
  store=createSqliteDemandStore(path)
  assert.deepEqual(store.submit(business,rich),original)
  assert.deepEqual(store.getInitialIntake(business,'d1'),intake)
 }finally{inspector?.close();store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('T07 rule evidence survives reopen without overwriting negative evidence or resolving issue',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'req-rule-evidence-'))
 const path=join(dir,'requirements.db')
 let store
 try{
 store=createSqliteDemandStore(path);store.submit(business,rich);store.advance(bp,advance)
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 store.reportIssueDraft(bp,{demandId:'d1',expectedRevision:3,commandId:'q1',idempotencyKey:'q1',issueId:'scope',question:'Correct grain?',intentRevision:1,intentHash:intent.contentHash})
 const req={demandId:'d1',issueId:'scope',evidenceId:'e1',expectedRevision:4,commandId:'e1',idempotencyKey:'e1',candidate:{sourceId:'contracts',revision:1,locator:'catalog:contracts',assurance:'RETRIEVED_NOT_VERIFIED',rule:'RAW_ROWS'}}
 const verifier=async({candidate})=>({access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'fixture-rule',locator:'fixture:sample',rule:candidate.rule,outcome:candidate.rule==='RAW_ROWS'?'FAIL':'PASS'})
 const first=await store.verifyIssueEvidence(bp,req,verifier)
 const corrected={...req,evidenceId:'e2',commandId:'e2',idempotencyKey:'e2',expectedRevision:5,candidate:{...req.candidate,rule:'LATEST_ACTIVE_CONTRACTS'}}
 await assert.rejects(store.verifyIssueEvidence(bp,corrected,async x=>({...await verifier(x),rule:'RAW_ROWS'})),/UNVERIFIED_SOURCE/)
 const second=await store.verifyIssueEvidence(bp,corrected,verifier)
 store.close();store=createSqliteDemandStore(path)
 assert.deepEqual(store.listIssueEvidence(bp,'d1','scope'),[first,second])
 const issue=store.loadDemandState(bp,'d1').issues[0]
 assert.equal(issue.status,'OPEN')
 assert.deepEqual(issue.evidence.map(e=>[e.rule,e.outcome]),[['RAW_ROWS','FAIL'],['LATEST_ACTIVE_CONTRACTS','PASS']])
 assert.notEqual(first.contentHash,second.contentHash)
 assert.deepEqual(await store.verifyIssueEvidence(bp,corrected,()=>{throw Error('must not repeat')}),second)
 assert.deepEqual(store.loadDemandState(business,'d1').issues,[])
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('DB11 v24 to v25 professional review journal migration preserves original demand and schema',()=>{
 const dir=mkdtempSync(join(tmpdir(),'requirement-v25-professional-review-'))
 const path=join(dir,'requirements.db')
 let store,inspector
 try{
  store=createSqliteDemandStore(path)
  const original=store.submit(business,rich)
  const events=store.events(business,'d1')
  store.close();store=undefined
  inspector=new DatabaseSync(path)
  const journalSchema=()=>inspector.prepare("SELECT type,name,sql FROM sqlite_schema WHERE tbl_name='professional_review_journal' ORDER BY type,name").all()
  const current=journalSchema()
  assert.equal(current.filter(row=>row.type==='table').length,1)
  assert.equal(current.filter(row=>row.type==='trigger').length,3)
  inspector.exec('DROP TABLE professional_review_journal; PRAGMA user_version=24;')
  assert.deepEqual(journalSchema(),[])
  inspector.close();inspector=undefined
  store=createSqliteDemandStore(path)
  assert.deepEqual(store.submit(business,rich),original)
  assert.deepEqual(store.events(business,'d1'),events)
  store.close();store=undefined
  inspector=new DatabaseSync(path)
  assert.equal(inspector.prepare('PRAGMA user_version').get().user_version,25)
  assert.deepEqual(journalSchema(),current)
  assert.deepEqual(inspector.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{inspector?.close();store?.close();rmSync(dir,{recursive:true,force:true})}
})

test('DB11 rejects an incompatible branch claiming schema v25 without modifying its database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'requirement-foreign-schema-'))
 const path=join(dir,'requirements.db')
 let inspector
 try{
  inspector=new DatabaseSync(path)
  inspector.exec("CREATE TABLE native_proposal (id TEXT PRIMARY KEY); INSERT INTO native_proposal VALUES ('foreign-branch'); PRAGMA user_version=25;")
  const schema=inspector.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all()
  inspector.close();inspector=undefined
  assert.throws(()=>createSqliteDemandStore(path),/Incompatible requirement database schema/)
  inspector=new DatabaseSync(path)
  assert.equal(inspector.prepare('PRAGMA user_version').get().user_version,25)
  assert.deepEqual(inspector.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all(),schema)
  assert.equal(inspector.prepare('SELECT id FROM native_proposal').get().id,'foreign-branch')
 }finally{inspector?.close();rmSync(dir,{recursive:true,force:true})}
})
