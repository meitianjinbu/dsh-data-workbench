import test from 'node:test'
import assert from 'node:assert/strict'
import {verifyFixtureSource} from '../src/fixture-verifier.mjs'
import {verifyCandidate} from '../src/evidence-verification.mjs'
const principal={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
const candidate={sourceId:'contract-history',revision:1,locator:'fixture:asset/contracts',assurance:'RETRIEVED_NOT_VERIFIED',summary:'Model claims unique grain',outcome:'PASS'}
const input={candidate,principal,demandId:'local-demand',verifier:verifyFixtureSource}
test('fixture oracle rejects optimistic model claim and produces negative evidence',async()=>{
 const evidence=await verifyCandidate(input)
 assert.equal(evidence.outcome,'FAIL')
 assert.equal(evidence.assurance,'INDEPENDENT_CHECK')
 assert.equal(evidence.method,'fixture-contract-grain-check')
 assert.match(evidence.contentHash,/^[a-f0-9]{64}$/)
})
test('fixture oracle fails closed on stale, unknown, forged locator and unauthorized source',async()=>{
 for(const change of [{revision:2},{sourceId:'unknown'},{sourceId:'__proto__'},{locator:'forged'}])await assert.rejects(verifyCandidate({...input,candidate:{...candidate,...change}}),/UNVERIFIED_SOURCE/)
 await assert.rejects(verifyCandidate({...input,principal:{...principal,roles:['BUSINESS']}}),/FORBIDDEN/)
 const c=new AbortController();c.abort()
 await assert.rejects(verifyCandidate({...input,signal:c.signal}),{name:'AbortError'})
})

test('finance adjustment oracle rejects premature classification despite model PASS',async()=>{
 const request={...input,candidate:{...candidate,sourceId:'finance-adjustments',locator:'fixture:asset/finance-adjustments',summary:'All negative postings are safe to discard',outcome:'PASS'}}
 const evidence=await verifyCandidate(request)
 assert.equal(evidence.outcome,'FAIL')
 assert.equal(evidence.assurance,'INDEPENDENT_CHECK')
 assert.equal(evidence.method,'fixture-signed-adjustment-classification-check')
 await assert.rejects(verifyCandidate({...request,candidate:{...request.candidate,revision:2}}),/UNVERIFIED_SOURCE/)
 await assert.rejects(verifyCandidate({...request,candidate:{...request.candidate,locator:'fixture:asset/contracts'}}),/UNVERIFIED_SOURCE/)
 await assert.rejects(verifyCandidate({...request,principal:{...principal,projectIds:[]}}),/FORBIDDEN/)
})

test('T07 corrected rule must be independently verified and bound to evidence',async()=>{
 const check=rule=>verifyCandidate({...input,candidate:{...candidate,rule}})
 const wrong=await check('RAW_ROWS')
 const corrected=await check('LATEST_ACTIVE_CONTRACTS')
 assert.equal(wrong.outcome,'FAIL')
 assert.equal(corrected.outcome,'PASS')
 assert.equal(corrected.rule,'LATEST_ACTIVE_CONTRACTS')
 assert.notEqual(wrong.contentHash,corrected.contentHash)
 await assert.rejects(check('UNSUPPORTED'),/UNVERIFIED_SOURCE/)
})
