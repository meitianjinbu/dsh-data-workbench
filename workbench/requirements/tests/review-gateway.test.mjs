import test from 'node:test'
import assert from 'node:assert/strict'
import { createReviewGateway, ReviewGatewayError } from '../src/review-gateway.mjs'

function fixture(roles=['BUSINESS']) {
 const calls=[]
 const identity={tenantId:'real-tenant',actorId:'verified-user',roles}
 const gateway=createReviewGateway({
  authenticate:async()=>structuredClone(identity),
  runTransaction:async fn=>{
   calls.push({kind:'BEGIN'})
   const client={query:async(sql,params)=>{
    calls.push({kind:'QUERY',sql,params})
    return {rows:[{payload:{status:'ANSWERED',authorized:false}}]}
   }}
   try{const result=await fn(client);calls.push({kind:'COMMIT'});return result}
   catch(e){calls.push({kind:'ROLLBACK'});throw e}
  }
 })
 return {gateway,calls}
}
const submit={demandId:'d1',title:'续约率看板',commandId:'create-1',idempotencyKey:'key-1',
 intake:{message:'按月续约率，财务与销售口径不同，需要 BI 和 Agent 消费',sourceRefs:[],attachments:[]},
 tenantId:'spoof-tenant',actorId:'spoof-user',roles:['ADMIN']}
const review={demandId:'d1',analysisId:'analysis-1',expectedRevision:2,analysis:{summary:'待验证'},
 questions:[{id:'req1',targetRole:'BUSINESS',issueIds:['issue1'],question:'口径？'}],commandId:'open-1',idempotencyKey:'open-key'}
function rejects(code,fn){return assert.rejects(fn,e=>e instanceof ReviewGatewayError&&e.code===code)}

test('business rich intake is parameterized and tenant/actor are host-derived, not model-provided',async()=>{
 const {gateway,calls}=fixture()
 await gateway.submitDemand({accessToken:'server-validated'},submit)
 assert.equal(calls[0].kind,'BEGIN')
 const sqlCalls=calls.filter(x=>x.kind==='QUERY')
 assert.deepEqual(sqlCalls.slice(0,3).map(x=>x.params[0]),['real-tenant','verified-user','BUSINESS'])
 assert.ok(sqlCalls.every(x=>!x.sql.includes('spoof-tenant')&&!x.sql.includes('spoof-user')))
 assert.ok(sqlCalls.every(x=>x.sql.includes('$1')))
 assert.ok(sqlCalls.at(-1).sql.includes('workbench.submit_demand'))
 assert.equal(sqlCalls.at(-1).params[5].message,submit.intake.message)
 assert.equal(calls.at(-1).kind,'COMMIT')
})
test('BP can submit review with subject snapshot but cannot authenticate through tool arguments',async()=>{
 const {gateway,calls}=fixture(['DATA_BP'])
 await gateway.openAnalysisReview({}, {...review,tenantId:'fake',roles:['BUSINESS']})
 assert.equal(calls.filter(x=>x.kind==='QUERY').at(-1).sql.includes('workbench.open_analysis_review'),true)
 assert.equal(calls.filter(x=>x.kind==='QUERY')[2].params[0],'DATA_BP')
})
test('a business actor cannot create BP review or move demand state',async()=>{
 const {gateway,calls}=fixture()
 await rejects('FORBIDDEN',()=>gateway.openAnalysisReview({},review))
 await rejects('FORBIDDEN',()=>gateway.advanceDemand({},{
  demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'advance',idempotencyKey:'a'
 }))
 assert.equal(calls.length,0)
})
test('a model cannot call human answer through AI tools; only app gateway permits verified actor',async()=>{
 const {gateway,calls}=fixture()
 const result=await gateway.answerCollaboration({},{
  requestId:'req1',subjectRevision:2,subjectHash:'hash-1',answer:'销售主体',commandId:'answer',idempotencyKey:'a'
 })
 assert.equal(result.authorized,false)
 assert.ok(calls.some(x=>x.sql?.includes('workbench.answer_collaboration')))
 assert.ok(!calls.some(x=>x.sql?.includes('agreement.baseline')))
})
test('a missing or ambiguous identity fails closed before transaction',async()=>{
 const {gateway,calls}=fixture(['BUSINESS','DATA_BP'])
 await rejects('AMBIGUOUS_ROLE',()=>gateway.answerCollaboration({},{
  requestId:'req1',subjectRevision:2,subjectHash:'hash',answer:'yes',commandId:'a',idempotencyKey:'b'
 }))
 assert.equal(calls.length,0)
 const blocked=createReviewGateway({authenticate:async()=>null,runTransaction:async()=>{throw new Error('should never run')}})
 await rejects('UNAUTHENTICATED',()=>blocked.submitDemand({},submit))
})
test('backend SQL failure must roll back, and error is never treated as approval',async()=>{
 const calls=[]
 const gateway=createReviewGateway({
  authenticate:async()=>({tenantId:'t',actorId:'a',roles:['BUSINESS']}),
  runTransaction:async fn=>{
   const client={query:async(sql)=>{calls.push(sql);if(sql.includes('answer_collaboration'))throw Error('CONNECTION_CLOSED');return {rows:[]}}}
   try{return await fn(client)}catch(e){calls.push('ROLLBACK');throw e}
  }
 })
 await assert.rejects(()=>gateway.answerCollaboration({},{
  requestId:'r',subjectRevision:2,subjectHash:'hash',answer:'yes',commandId:'x',idempotencyKey:'y'
 }),/CONNECTION_CLOSED/)
 assert.equal(calls.at(-1),'ROLLBACK')
})
