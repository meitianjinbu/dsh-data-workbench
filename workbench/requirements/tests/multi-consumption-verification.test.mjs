import test from 'node:test'
import assert from 'node:assert/strict'
import {compareAgreementConsumption,validateConsumptionImpact} from '../src/consumption-verification.mjs'
const baseline={formalAgreement:{consumptionRequirements:[{id:'inventory'},{id:'dashboard'}]},components:[{id:'data',consumptionRefs:['inventory','dashboard']},{id:'bi',consumptionRefs:['dashboard']}]}
const results=[{componentId:'data',status:'PASS'},{componentId:'bi',status:'PASS'}]
const scenarios=[{consumptionId:'inventory',expected:[{sku:'A',qty:10}],actual:[{sku:'A',qty:10}],keys:['sku'],evidenceRef:'control:stock'},{consumptionId:'dashboard',expected:[{sku:'A',qty:10}],actual:[{sku:'A',qty:14}],keys:['sku'],evidenceRef:'control:dashboard'}]
test('all components passing does not hide a failed consumption scenario',()=>{
 const result=compareAgreementConsumption(baseline,{scenarios,componentResults:results})
 assert.equal(result.componentStatus,'PASS')
 assert.equal(result.consumptionStatus,'FAIL')
 assert.equal(result.scenarioResults[0].status,'PASS')
 assert.equal(result.scenarioResults[1].status,'FAIL')
 assert.deepEqual(result.scenarioResults[1].candidateComponentIds,['data','bi'])
 assert.equal(result.counterexamples[0].consumptionId,'dashboard')
 assert.doesNotThrow(()=>validateConsumptionImpact(result,['bi']))
 assert.throws(()=>validateConsumptionImpact(result,['unrelated']),/INVALID_IMPACT/)
})
test('missing or duplicate scenario and vacuous empty results cannot pass formal acceptance',()=>{
 for(const s of [[scenarios[0]],[scenarios[0],scenarios[0]],[scenarios[0],{...scenarios[1],expected:[],actual:[]}]]){
  assert.throws(()=>compareAgreementConsumption(baseline,{scenarios:s,componentResults:results}),/INVALID_VERIFICATION_INPUT/)
 }
 assert.throws(()=>compareAgreementConsumption(baseline,{expected:[],actual:[],keys:['sku'],componentResults:results}),/INVALID_VERIFICATION_INPUT/)
 const repaired=scenarios.map(s=>({...s,actual:s.expected}))
 assert.equal(compareAgreementConsumption(baseline,{scenarios:repaired,componentResults:results}).consumptionStatus,'PASS')
})
test('empty expected result requires an explicit independent empty-result control',()=>{
 const s=[scenarios[0],{...scenarios[1],expected:[],actual:[],emptyExpectationEvidenceRef:'control:zero-stock'}]
 assert.equal(compareAgreementConsumption(baseline,{scenarios:s,componentResults:results}).consumptionStatus,'PASS')
})
