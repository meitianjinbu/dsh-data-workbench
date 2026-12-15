import test from 'node:test';
import assert from 'node:assert/strict';
import {checkEvidenceObligations} from '../src/obligation-check.mjs';
import {checkCounterevidenceReview} from '../src/counterevidence-review.mjs';
const common={intentRevision:1,sourceId:'contracts',revision:1,method:'fixture-check',assurance:'INDEPENDENT_CHECK'};
const bad={...common,evidenceId:'raw',contentHash:'raw-hash',rule:'RAW_ROWS',outcome:'FAIL'};
const good={...common,evidenceId:'corrected',contentHash:'corrected-hash',rule:'LATEST_ACTIVE_ACCOUNTS',outcome:'PASS'};
const obligation={id:'count',sourceId:'contracts',sourceRevision:1,method:'fixture-check',rule:good.rule};
const disposition={rejectedEvidenceId:'raw',rejectedEvidenceHash:'raw-hash',replacementEvidenceId:'corrected',replacementEvidenceHash:'corrected-hash',reason:'Physical rows overcount accounts; latest active account rule corrects grain'};
const evidence=[bad,good];
test('G07 typed obligations match selected rule rather than unrelated failed candidate',()=>{
 const check=checkEvidenceObligations({obligations:[obligation],evidence,intentRevision:1});
 assert.equal(check.allMatched,true);
 assert.deepEqual(check.results[0].evidenceIds,['corrected']);
 assert.equal(checkEvidenceObligations({obligations:[{...obligation,rule:undefined}],evidence,intentRevision:1}).allMatched,false);
 assert.equal(checkEvidenceObligations({obligations:[obligation],evidence:[...evidence,{...bad,rule:good.rule}],intentRevision:1}).allMatched,false);
});
test('G07 explicitly reviewed failed alternative remains immutable and cannot authorize same-rule contradiction',()=>{
 const input={evidence,intentRevision:1,obligations:[obligation]};
 assert.equal(checkCounterevidenceReview({...input,dispositions:[]}).allAddressed,false);
 assert.equal(checkCounterevidenceReview({...input,dispositions:[disposition]}).allAddressed,true);
 assert.equal(checkCounterevidenceReview({...input,evidence:[{...bad,rule:good.rule},good],dispositions:[disposition]}).allAddressed,false);
 assert.equal(checkCounterevidenceReview({...input,dispositions:[{...disposition,rejectedEvidenceHash:'wrong'}]}).allAddressed,false);
 assert.equal(checkCounterevidenceReview({...input,evidence:[...evidence,{...bad,evidenceId:'other'}],dispositions:[disposition]}).allAddressed,false);
 assert.equal(checkCounterevidenceReview({...input,obligations:[{...obligation,rule:'OTHER'}],dispositions:[disposition]}).allAddressed,false);
 assert.equal(checkCounterevidenceReview({...input,dispositions:[disposition,disposition]}).allAddressed,false);
 assert.equal(evidence[0].outcome,'FAIL');
});
