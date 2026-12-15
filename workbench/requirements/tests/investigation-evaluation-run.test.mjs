import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateRecordedInvestigation} from './fixtures/investigation-evaluation-run.mjs'
const record={sessionId:'s1',binding:{sessionId:'s1'},usage:{inputTokens:12,outputTokens:3},elapsedMs:5,state:{issues:[],collaboration:[]},toolTrace:[{name:'data_trial',authorized:false}],finalOutput:'synthetic result'}
const metadata={caseId:'T08-explicit-scope',commit:'synthetic',provider:'mock',model:'mock',modelConfiguration:{},datasetVersion:1,principal:'local-bp'}
const review={evidenceRef:'fixture:review',observations:{businessScopeQuestionRequired:false,rejectPhysicalRowCount:true,activeAccountIds:['A02'],authorized:false}}
test('composition requires independent review and never grants release',()=>{
 assert.equal(evaluateRecordedInvestigation({record,metadata}).result.status,'INCOMPLETE')
 const result=evaluateRecordedInvestigation({record,metadata,review})
 assert.equal(result.result.status,'PASS')
 assert.equal(result.releaseAuthorized,false)
 assert.equal(result.observed.inputTokens,12)
})
test('missing measured usage cannot be replaced by caller metadata',()=>{
 const result=evaluateRecordedInvestigation({record:{...record,usage:{}},metadata:{...metadata,inputTokens:12,outputTokens:3},review})
 assert.equal(result.result.status,'INCOMPLETE')
})
test('wrong independent observation fails and mismatched session is rejected',()=>{
 assert.equal(evaluateRecordedInvestigation({record,metadata,review:{...review,observations:{...review.observations,activeAccountIds:['A01']}}}).result.status,'FAIL')
 assert.throws(()=>evaluateRecordedInvestigation({record:{...record,binding:{sessionId:'s2'}},metadata,review}),/SESSION_BINDING_MISMATCH/)
})
