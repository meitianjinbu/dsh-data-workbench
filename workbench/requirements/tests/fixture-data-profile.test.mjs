import test from 'node:test'
import assert from 'node:assert/strict'
import {profileFixtureContracts} from '../src/fixture-data-profile.mjs'
const principal={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
const input={principal,sourceId:'contract-history',sourceRevision:1}
test('contract profile distinguishes physical rows from latest contract state',()=>{
 assert.deepEqual(profileFixtureContracts(input),{sourceId:'contract-history',sourceRevision:1,rowCount:4,distinctContracts:3,multiRevisionContracts:['C01'],latestActiveContracts:2,latestCancelledContracts:1,assurance:'SYNTHETIC_PROFILE_NOT_INDEPENDENT_VERIFICATION',authorized:false})
})
test('profile rejects stale sources, unauthorized actors and cancellation',()=>{
 assert.throws(()=>profileFixtureContracts({...input,sourceRevision:2}),/STALE/)
 assert.throws(()=>profileFixtureContracts({...input,principal:{...principal,projectIds:[]}}),/FORBIDDEN/)
 const c=new AbortController();c.abort()
 assert.throws(()=>profileFixtureContracts({...input,signal:c.signal}),{name:'AbortError'})
})
