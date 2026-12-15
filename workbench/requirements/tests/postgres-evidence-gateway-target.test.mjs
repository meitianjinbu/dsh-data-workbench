import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewGateway} from '../src/review-gateway.mjs';
const request={demandId:'d1',issueId:'grain',evidenceId:'e1',commandId:'v1',idempotencyKey:'v1',expectedRevision:4,candidate:{sourceId:'contracts',revision:1,locator:'fixture:contracts',assurance:'RETRIEVED_NOT_VERIFIED',rule:'ACTIVE'}};
function fixture({role='DATA_BP',rejectWrite=false,replay=null}={}){
 const calls=[];let inside=false;let verifies=0;
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:[role],projectIds:['p1']}),verifier:async({candidate})=>{
  assert.equal(inside,false);verifies++;return {access:'ALLOW',sourceId:candidate.sourceId,revision:1,independent:true,method:'sample',locator:candidate.locator,rule:candidate.rule,outcome:'PASS'};
 },runTransaction:async run=>{
  inside=true;calls.push('BEGIN');
  try{return await run({query:async(sql,params)=>{
   calls.push({sql,params});
   if(sql.includes('prepare_issue_evidence'))return {rows:[{payload:replay?{replayed:true,evidence:replay}:{replayed:false,intentRevision:1}}]};
   if(sql.includes('record_issue_evidence')){
    if(rejectWrite)throw Error('REVISION_CONFLICT');
    return {rows:[{payload:{...params[5],evidenceId:'e1',issueId:'grain',intentRevision:1,authorized:false}}]};
   }
   return {rows:[{payload:{}}]};
  }})}finally{inside=false;calls.push('END')}
 }});
 return {gateway,calls,verifies:()=>verifies};
}
test('external verifier runs outside transaction; persistence receives trusted evidence not model claims',async()=>{
 const f=fixture();
 const result=await f.gateway.verifyIssueEvidence({}, {...request,outcome:'FAIL',tenantId:'b',authorized:true});
 assert.equal(f.verifies(),1);assert.equal(result.outcome,'PASS');assert.equal(result.tenantId,'a');assert.equal(result.authorized,false);
 assert.equal(f.calls.filter(x=>x==='BEGIN').length,2);
 const write=f.calls.find(x=>x.sql?.includes('record_issue_evidence'));
 assert.equal(write.params[5].assurance,'INDEPENDENT_CHECK');
 assert.equal(write.params[5].rule,'ACTIVE');
 const replay=fixture({replay:result});
 assert.deepEqual(await replay.gateway.verifyIssueEvidence({},request),result);
 assert.equal(replay.verifies(),0);
 assert.equal(replay.calls.filter(x=>x==='BEGIN').length,1);
});
test('concurrent change, forbidden identity and cancellation cannot write verified evidence',async()=>{
 const f=fixture({rejectWrite:true});
 await assert.rejects(()=>f.gateway.verifyIssueEvidence({},request),/REVISION_CONFLICT/);
 const denied=fixture({role:'BUSINESS'});
 await assert.rejects(()=>denied.gateway.verifyIssueEvidence({},request),e=>e.code==='FORBIDDEN');
 assert.equal(denied.verifies(),0);assert.equal(denied.calls.length,0);
 const cancelled=fixture();const controller=new AbortController();controller.abort();
 await assert.rejects(()=>cancelled.gateway.verifyIssueEvidence({},request,controller.signal));
 assert.equal(cancelled.verifies(),0);assert.equal(cancelled.calls.length,0);
});
