import test from 'node:test'
import assert from 'node:assert/strict'
import {checkEvidenceObligations} from '../src/obligation-check.mjs'
const obligation={id:'o1',sourceId:'contracts',sourceRevision:2,method:'sample'}
const evidence={evidenceId:'e1',sourceId:'contracts',revision:2,method:'sample',intentRevision:3,assurance:'INDEPENDENT_CHECK',outcome:'PASS',contentHash:'fixture-hash'}
const check=(items,obligations=[obligation])=>checkEvidenceObligations({obligations,evidence:items,intentRevision:3})
test('only exact source, revision, method and intent match a draft obligation',()=>{
 for(const change of [{sourceId:'other'},{revision:1},{method:'profile'},{intentRevision:2},{assurance:'RETRIEVED_NOT_VERIFIED'}]){
  assert.equal(check([{...evidence,...change}]).results[0].status,'MISSING')
 }
 assert.deepEqual(check([evidence]),{results:[{obligationId:'o1',status:'MATCHED',evidenceIds:['e1']}],allMatched:true,authorized:false})
})
test('negative evidence blocks matching and missing second obligation prevents completion',()=>{
 assert.equal(check([evidence,{...evidence,evidenceId:'e2',outcome:'FAIL'}]).results[0].status,'CONFLICT')
 assert.equal(check([evidence],[obligation,{...obligation,id:'o2',method:'profile'}]).allMatched,false)
 assert.throws(()=>check([evidence],[]),/INVALID_OBLIGATIONS/)
 assert.throws(()=>check([evidence],[obligation,obligation]),/INVALID_OBLIGATION/)
})
