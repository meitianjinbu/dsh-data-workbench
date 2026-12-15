import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewGateway} from '../src/review-gateway.mjs';
import {nativeDocumentHash} from '../src/native-contracts.mjs';
const common={demandId:'d1',issueId:'grain',commandId:'r1',idempotencyKey:'r1',expectedRevision:8};
const obligation={id:'o',sourceId:'contracts',sourceRevision:1,method:'sample',rule:'ACTIVE'};
const evidence={evidenceId:'e',sourceId:'contracts',revision:1,method:'sample',rule:'ACTIVE',intentRevision:1,assurance:'INDEPENDENT_CHECK',outcome:'PASS',contentHash:'hash'};
const subject={tenantId:'a',projectId:'p1',demandId:'d1',aggregateRevision:8,issue:{id:'grain',status:'VERIFYING',revision:3,intentRevision:1},evidence:[evidence],requests:[],obligationSet:{revision:1,intentRevision:1,obligations:[obligation],authorized:false}};
function fixture({snapshot=subject,review,authorizeResolution,replay}={}){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']}),authorizeResolution,runTransaction:async run=>run({query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes('issue_review_receipt'))return {rows:[{payload:replay?{replayed:true,response:replay}:{replayed:false}}]};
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

test('PG formal resolution binds exact review and subject hashes; replay never reauthorizes',async()=>{
 const p=await fixture().gateway.prepareIssueDecision({},common);
 const reviewed={decisionId:'d',subject:p.subject,subjectHash:p.subjectHash,choice:'ACCEPT',reason:'Reviewed',actorId:'bp',authorized:false};
 const input={...common,expectedRevision:9,decisionId:'d'};
 const permit=({principal,decisionId,subjectHash,reviewHash})=>({actorId:principal.actorId,decisionId,subjectHash,reviewHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'approval'});
 const denied=fixture({snapshot:{...subject,aggregateRevision:9},review:reviewed,authorizeResolution:x=>({...permit(x),reviewHash:'wrong'})});
 await assert.rejects(()=>denied.gateway.resolveReviewedIssue({},input),e=>e.code==='FORBIDDEN');
 assert.ok(!denied.calls.some(x=>x.sql.includes('write_issue_review')));
 const accepted=fixture({snapshot:{...subject,aggregateRevision:9},review:reviewed,authorizeResolution:permit});
 await accepted.gateway.resolveReviewedIssue({},input);
 const write=accepted.calls.find(x=>x.sql.includes('write_issue_review'));
 assert.equal(write.params[4],'RESOLVE');
 assert.equal(write.params[6].reviewHash,nativeDocumentHash(reviewed));
 assert.equal(write.params[6].authorizationId,'approval');
 const previous={id:'grain',status:'RESOLVED',authorized:true};
 const replayed=fixture({replay:previous,authorizeResolution:()=>{throw Error('must not authorize twice')}});
 assert.deepEqual(await replayed.gateway.resolveReviewedIssue({},input),previous);
 assert.ok(!replayed.calls.some(x=>x.sql.includes('issue_review_snapshot')||x.sql.includes('write_issue_review')));
});
