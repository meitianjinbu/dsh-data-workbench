import test from 'node:test'
import assert from 'node:assert/strict'
import {verifyCandidate} from '../src/evidence-verification.mjs'
const candidate={sourceId:'s',revision:1,locator:'catalog:s',assurance:'RETRIEVED_NOT_VERIFIED'}
const args={candidate,principal:{tenantId:'t',actorId:'bp'},demandId:'d'}
const result={access:'ALLOW',sourceId:'s',revision:1,independent:true,method:'sample comparison',locator:'sample:1',outcome:'FAIL'}
test('independent negative finding is retained, not converted to pass',async()=>{const v=await verifyCandidate({...args,verifier:async()=>result});assert.equal(v.outcome,'FAIL');assert.equal(v.assurance,'INDEPENDENT_CHECK')})
test('denied, stale and non-independent results fail closed',async()=>{for(const change of [{access:'DENY'},{revision:2},{independent:false}])await assert.rejects(verifyCandidate({...args,verifier:async()=>({...result,...change})}),/UNVERIFIED_SOURCE/)})
