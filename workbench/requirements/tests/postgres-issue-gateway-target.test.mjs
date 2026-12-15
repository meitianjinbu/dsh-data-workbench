import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewGateway} from '../src/review-gateway.mjs';
const common={demandId:'d1',issueId:'grain',commandId:'q',idempotencyKey:'q',expectedRevision:3};
function fixture(role='DATA_BP'){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:[role],projectIds:['p1']}),runTransaction:async run=>run({query:async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:{authorized:false}}]}}})});
 return {gateway,calls};
}
test('PG issue draft uses explicit command fields, not model-supplied authority',async()=>{
 const {gateway,calls}=fixture();
 await gateway.reportIssueDraft({}, {...common,question:'Correct grain?',intentRevision:1,intentHash:'intent-hash',tenantId:'b',authorized:true});
 const write=calls.find(x=>x.sql.includes('workbench.write_issue_draft'));
 assert.deepEqual(write.params,['d1',3,'q','q','REPORT',{issueId:'grain',question:'Correct grain?',intentRevision:1,intentHash:'intent-hash'}]);
 await gateway.advanceIssue({}, {...common,next:'VERIFYING',expectedIssueRevision:2,reason:'Verify'});
 const advance=calls.filter(x=>x.sql.includes('workbench.write_issue_draft')).at(-1);
 assert.deepEqual(advance.params,['d1',3,'q','q','ADVANCE',{issueId:'grain',next:'VERIFYING',expectedIssueRevision:2,reason:'Verify'}]);
});
test('PG issue adapter denies formal transition, wrong role and malformed input before SQL',async()=>{
 const {gateway,calls}=fixture();
 await assert.rejects(()=>gateway.advanceIssue({}, {...common,next:'RESOLVED',expectedIssueRevision:2,reason:'model claims PASS'}),e=>e.code==='ISSUE_GATE_REQUIRED');
 await assert.rejects(()=>gateway.reportIssueDraft({}, {...common,question:'',intentRevision:1,intentHash:'hash'}),e=>e.code==='INVALID_ISSUE_DRAFT');
 assert.equal(calls.length,0);
 const denied=fixture('BUSINESS');
 await assert.rejects(()=>denied.gateway.reportIssueDraft({}, {...common,question:'Correct grain?',intentRevision:1,intentHash:'hash'}),e=>e.code==='FORBIDDEN');
 assert.equal(denied.calls.length,0);
});
