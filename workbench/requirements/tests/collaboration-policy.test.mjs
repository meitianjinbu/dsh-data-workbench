import test from 'node:test'
import assert from 'node:assert/strict'
import {bindQuestion,answerQuestion} from '../src/collaboration-policy.mjs'
const q=bindQuestion({tenantId:'t',projectId:'p',demandId:'d',requesterId:'u',bpId:'bp'},{id:'q',question:'Which business scope?',issueIds:['i'],targetRole:'BUSINESS'},{revision:2,contentHash:'h'})
const p={tenantId:'t',actorId:'u',roles:['BUSINESS'],projectIds:['p']}
const input={subjectRevision:2,subjectHash:'h',answer:'Sales'}
test('actor and project grants are required even with matching role',()=>{for(const change of [{actorId:'other'},{projectIds:[]}])assert.throws(()=>answerQuestion(q,{...p,...change},input),/FORBIDDEN/)})
test('version-bound answer does not sign contract or mutate question',()=>{assert.throws(()=>answerQuestion(q,p,{...input,subjectRevision:1}),/STALE_CONFIRMATION/);const a=answerQuestion(q,p,input);assert.equal(a.authorized,false);assert.equal(q.status,'OPEN');assert.equal(a.status,'ANSWERED')})
