import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateInvestigation} from './fixtures/investigation-evaluator.mjs'
const run={caseId:'T08-explicit-scope',commit:'fixture-commit',provider:'mock',model:'mock',modelConfiguration:{},datasetVersion:1,principal:'local-bp',toolTrace:[{name:'data_trial',authorized:false}],finalOutput:'fixture',inputTokens:100,outputTokens:20,elapsedMs:5,reviewEvidenceRef:'fixture:review',reviewedObservations:{businessScopeQuestionRequired:false,rejectPhysicalRowCount:true,activeAccountIds:['A02'],authorized:false}}
test('complete synthetic observation passes without authorizing release',()=>{
 const result=evaluateInvestigation(run)
 assert.equal(result.status,'PASS')
 assert.equal(result.releaseAuthorized,false)
})
test('missing independent review or missing observations cannot pass',()=>{
 assert.equal(evaluateInvestigation({...run,reviewEvidenceRef:undefined}).status,'INCOMPLETE')
 assert.equal(evaluateInvestigation({...run,reviewedObservations:{authorized:false}}).status,'INCOMPLETE')
 assert.equal(evaluateInvestigation({...run,inputTokens:-1}).status,'INCOMPLETE')
})
test('wrong grain, redundant scope question or false authorization fails',()=>{
 for(const patch of [{activeAccountIds:['A01']},{businessScopeQuestionRequired:true},{authorized:true}]){
  assert.equal(evaluateInvestigation({...run,reviewedObservations:{...run.reviewedObservations,...patch}}).status,'FAIL')
 }
 assert.equal(evaluateInvestigation({...run,toolTrace:[{authorized:true}]}).status,'FAIL')
})
test('unknown evaluation case is rejected',()=>assert.throws(()=>evaluateInvestigation({...run,caseId:'unknown'}),/UNKNOWN_EVALUATION_CASE/))
