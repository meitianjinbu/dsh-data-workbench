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

test('identity profile exposes missing and ambiguous matches without silently selecting one',async()=>{
 const {profileFixtureSource}=await import('../src/fixture-data-profile.mjs')
 const request={principal,sourceId:'contract-lineage',sourceRevision:1}
 assert.deepEqual(profileFixtureSource(request),{sourceId:'contract-lineage',sourceRevision:1,accountCount:3,uniqueMatchCount:1,unmappedAccounts:['A03'],ambiguousAccounts:[{account:'A02',entities:['B02','B03']}],duplicateMappingRows:1,assurance:'SYNTHETIC_PROFILE_NOT_INDEPENDENT_VERIFICATION',authorized:false})
 assert.throws(()=>profileFixtureSource({...request,sourceRevision:2}),/STALE/)
 assert.throws(()=>profileFixtureSource({...request,principal:{...principal,actorId:'other'}}),/FORBIDDEN/)
})

test('trial distinguishes raw rows, latest active contracts and unique active accounts',async()=>{
 const {trialFixtureContracts}=await import('../src/fixture-data-profile.mjs')
 for(const [rule,keys] of [['RAW_ROWS',['C01:1','C01:2','C02:1','C03:1']],['LATEST_ACTIVE_CONTRACTS',['C02','C03']],['LATEST_ACTIVE_ACCOUNTS',['A02']]]){
  assert.deepEqual(trialFixtureContracts({...input,rule}),{sourceId:'contract-history',sourceRevision:1,rule,count:keys.length,keys,assurance:'SYNTHETIC_TRIAL_NOT_INDEPENDENT_VERIFICATION',authorized:false})
 }
 assert.throws(()=>trialFixtureContracts({...input,rule:'SELECT *'}),/UNSUPPORTED_TRIAL_RULE/)
 assert.throws(()=>trialFixtureContracts({...input,rule:'RAW_ROWS',sourceRevision:2}),/STALE/)
 assert.throws(()=>trialFixtureContracts({...input,rule:'RAW_ROWS',principal:{...principal,roles:['BUSINESS']}}),/FORBIDDEN/)
 const c=new AbortController();c.abort()
 assert.throws(()=>trialFixtureContracts({...input,rule:'RAW_ROWS',signal:c.signal}),{name:'AbortError'})
})

test('T06 signed adjustment trials preserve linked reversal and expose unresolved negative',async()=>{
 const {profileFixtureSource,trialFixtureContracts}=await import('../src/fixture-data-profile.mjs')
 const request={principal,sourceId:'finance-adjustments',sourceRevision:1}
 assert.deepEqual(profileFixtureSource(request),{sourceId:'finance-adjustments',sourceRevision:1,linkedReversalIds:['R01'],unclassifiedNegativeIds:['N01'],assurance:'SYNTHETIC_PROFILE_NOT_INDEPENDENT_VERIFICATION',authorized:false})
 for(const [rule,totalMinor,includedIds] of [['ALL_SIGNED_AMOUNTS',5000,['P01','R01','N01']],['POSITIVE_ONLY',10000,['P01']],['POSTINGS_AND_LINKED_REVERSALS',7000,['P01','R01']]]){
  assert.deepEqual(trialFixtureContracts({...request,rule}),{sourceId:'finance-adjustments',sourceRevision:1,rule,totalMinor,includedIds,unclassifiedNegativeIds:['N01'],assurance:'SYNTHETIC_TRIAL_NOT_INDEPENDENT_VERIFICATION',authorized:false})
 }
 assert.throws(()=>trialFixtureContracts({...request,rule:'RAW_ROWS'}),/UNSUPPORTED_TRIAL_RULE/)
 assert.throws(()=>trialFixtureContracts({...request,rule:'POSITIVE_ONLY',sourceRevision:2}),/STALE/)
 assert.throws(()=>trialFixtureContracts({...request,rule:'POSITIVE_ONLY',principal:{...principal,tenantId:'other'}}),/FORBIDDEN/)
 const c=new AbortController();c.abort()
 assert.throws(()=>trialFixtureContracts({...request,rule:'POSITIVE_ONLY',signal:c.signal}),{name:'AbortError'})
})
