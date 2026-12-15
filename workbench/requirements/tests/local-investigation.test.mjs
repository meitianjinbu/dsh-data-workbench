import test from 'node:test'
import assert from 'node:assert/strict'
import {createLocalInvestigation,snapshotDigest} from '../src/local-investigation.mjs'
const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const rows=[{sku:'A',revision:1,state:'OPEN',quantity:4},{sku:'A',revision:2,state:'CLOSED',quantity:0},{sku:'B',revision:1,state:'OPEN',quantity:3},{sku:'C',revision:1,state:'OPEN',quantity:7}]
const rule={id:'open-stock',latest:{keys:['sku'],order:'revision'},where:{state:'OPEN'},measure:{op:'SUM',field:'quantity'}}
const source={id:'inventory',revision:1,kind:'ASSET',summary:'Inventory snapshot',tenantId:'t',projectId:'p',actorIds:['bp'],rows,keys:['sku'],rules:[rule],contentHash:snapshotDigest(rows)}
const ctx={principal,demandId:'d',sourceId:'inventory',sourceRevision:1}
test('non-renewal inventory data: profiling, bounded calculation, independent expectation and ACL',async()=>{
 const a=createLocalInvestigation({sources:[source],expectations:[{sourceId:'inventory',revision:1,contentHash:source.contentHash,ruleId:rule.id,ruleHash:snapshotDigest(rule),expected:10,evidenceRef:'independent:inventory-control'}]})
 const hits=await a.connector.search({...ctx,tenantId:'t',kind:'ASSET',query:'Inventory',limit:10})
 assert.equal(hits.length,1)
 assert.equal((await a.profileData(ctx)).duplicateKeyRows,1)
 assert.equal((await a.trialData({...ctx,rule:rule.id})).value,10)
 const candidate={sourceId:'inventory',revision:1,locator:hits[0].locator,rule:rule.id}
 assert.equal((await a.verifier({principal,demandId:'d',candidate})).outcome,'PASS')
 await assert.rejects(()=>a.trialData({...ctx,principal:{...principal,actorId:'other'},rule:rule.id}),e=>e.code==='FORBIDDEN')
 await assert.rejects(()=>a.trialData({...ctx,sourceRevision:2,rule:rule.id}),e=>e.code==='SOURCE_NOT_FOUND_OR_STALE')
 await assert.rejects(()=>a.trialData({...ctx,rule:'SELECT * FROM secret'}),e=>e.code==='UNSUPPORTED_TRIAL_RULE')
 const b=createLocalInvestigation({sources:[source],expectations:[]})
 await assert.rejects(()=>b.verifier({principal,demandId:'d',candidate}),e=>e.code==='CAPABILITY_UNAVAILABLE')
 const c=createLocalInvestigation({sources:[source],expectations:[{sourceId:'inventory',revision:1,contentHash:source.contentHash,ruleId:rule.id,ruleHash:snapshotDigest(rule),expected:99,evidenceRef:'independent:wrong-total'}]})
 assert.equal((await c.verifier({principal,demandId:'d',candidate})).outcome,'FAIL')
})
test('ambiguous latest rows and changed snapshot fail closed',async()=>{
 const changed=[...rows,{sku:'A',revision:2,state:'OPEN',quantity:100}]
 assert.throws(()=>createLocalInvestigation({sources:[{...source,rows:changed}],expectations:[]}),e=>e.code==='SOURCE_HASH_MISMATCH')
 const a=createLocalInvestigation({sources:[{...source,rows:changed,contentHash:snapshotDigest(changed)}],expectations:[]})
 await assert.rejects(()=>a.trialData({...ctx,rule:rule.id}),e=>e.code==='AMBIGUOUS_LATEST')
})
