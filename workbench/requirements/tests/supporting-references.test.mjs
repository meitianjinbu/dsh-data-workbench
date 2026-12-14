import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSupportingReferences} from '../src/supporting-references.mjs';
const scope={tenantId:'a',demandId:'d1'};
const evidence={...scope,evidenceId:'e1',sourceId:'asset',revision:7,intentRevision:1,assurance:'INDEPENDENT_CHECK',outcome:'PASS'};
const decision={decisionId:'r1',subject:{...scope,issue:{intentRevision:1}},choice:'ACCEPT',subjectHash:'review-hash',authorized:false};
const ref=(kind,id,revision=1)=>({kind,id,revision});
const agreement={...scope,decisionRefs:[ref('Decision','r1')]};
const artifacts=[{document:{nested:{evidenceRefs:[ref('Evidence','e1'),ref('Evidence','e1')]}}}];
const read=r=>r.kind==='Evidence'?evidence:decision;
test('supporting references resolve exact immutable record identities, preserving source revision',()=>{
 const rows=resolveSupportingReferences({agreement,artifacts,intentRevision:1,read});
 assert.equal(rows.length,2);
 assert.equal(rows.find(x=>x.ref.kind==='Evidence').document.revision,7);
 assert.equal(rows.find(x=>x.ref.kind==='Decision').document.authorized,false);
});
test('missing, foreign, stale or ambiguous supporting records cannot become formal evidence',()=>{
 for(const reader of [()=>null,r=>r.kind==='Evidence'?{...evidence,tenantId:'b'}:decision,r=>r.kind==='Evidence'?{...evidence,intentRevision:2}:decision,r=>r.kind==='Decision'?{...decision,choice:'REJECT'}:evidence,r=>r.kind==='Evidence'?{...evidence,assurance:'RETRIEVED_NOT_VERIFIED'}:decision])assert.throws(()=>resolveSupportingReferences({agreement,artifacts,intentRevision:1,read:reader}));
 assert.throws(()=>resolveSupportingReferences({agreement,artifacts:[{document:{evidenceRefs:[ref('Evidence','e1',7)]}}],intentRevision:1,read}));
});
