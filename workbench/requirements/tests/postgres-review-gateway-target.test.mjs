import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewGateway} from '../src/review-gateway.mjs';
const common={demandId:'d1',issueId:'grain',commandId:'r1',idempotencyKey:'r1',expectedRevision:8};
const obligation={id:'o',sourceId:'contracts',sourceRevision:1,method:'sample',rule:'ACTIVE'};
const evidence={evidenceId:'e',sourceId:'contracts',revision:1,method:'sample',rule:'ACTIVE',intentRevision:1,assurance:'INDEPENDENT_CHECK',outcome:'PASS',contentHash:'hash'};
const subject={tenantId:'a',projectId:'p1',demandId:'d1',aggregateRevision:8,issue:{id:'grain',status:'VERIFYING',revision:3,intentRevision:1},evidence:[evidence],requests:[],obligationSet:{revision:1,intentRevision:1,obligations:[obligation],authorized:false}};
function fixture({snapshot=subject,review,authorizeResolution}={}){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']}),authorizeResolution,runTransaction:async run=>run({query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes('issue_review_snapshot'))return {rows:[{payload:{subject:snapshot,review:review??null}}]};
  if(sql.includes('write_issue_review'))return {rows:[{payload:{authorized:false,revision:2}}]};
  return {rows:[{payload:{}}]};
 }})});
 return {gateway,calls};
}
test('PG review snapshot computes shared typed obligations and rejects unsatisfied authorization',async()=>{
 const f=fixture();
 const p=await f.gateway.prepareIssueDecision({},common);
 assert.equal(p.subject.obligationCheck.allMatched,true);
 assert.equal(p.authorized,false);
 await f.gateway.saveIssueObligations({}, {...common,obligations:[obligation],authorized:true});
 const write=f.calls.find(x=>x.sql.includes('write_issue_review'));
 assert.deepEqual(write.params.slice(0,5),['d1',8,'r1','r1','OBLIGATIONS']);
 assert.deepEqual(write.params[5].obligations,[obligation]);
 await assert.rejects(()=>f.gateway.recordIssueReview({}, {...common,decisionId:'d',choice:'ACCEPT',reason:'Reviewed',subjectHash:'wrong'}),e=>e.code==='STALE_CONFIRMATION');
 const reviewed={decisionId:'d',subject:p.subject,subjectHash:p.subjectHash,choice:'ACCEPT',reason:'Reviewed',actorId:'bp',authorized:false};
 const next=fixture({snapshot:{...subject,aggregateRevision:9},review:reviewed});
 const eligibility=await next.gateway.inspectReviewedResolution({}, {...common,decisionId:'d'});
 assert.equal(eligibility.reviewEligible,true);
 assert.equal(eligibility.canResolve,false);
 await assert.rejects(()=>next.gateway.resolveReviewedIssue({}, {...common,expectedRevision:9,decisionId:'d',humanConfirmed:true}),e=>e.code==='CAPABILITY_UNAVAILABLE');
});
