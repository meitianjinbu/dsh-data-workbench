import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,validateTrace} from './check.mjs';
const baseline=JSON.parse(readFileSync(new URL('../DELIVERY-STATE.json',import.meta.url),'utf8'));
baseline.state='FROZEN';baseline.active='R0';
for(const p of baseline.packages){p.status=p.id==='R0'?'IN_PROGRESS':'TODO';p.acceptance={test:null,product:null,conformance:null};}
for(const r of baseline.requirements){r.status=r.id==='G01'?'WAIVED':'UNACCEPTED';r.evidence=[];}
const edit=f=>{const s=structuredClone(baseline);f(s);return validate(s)};
test('frozen initial inventory structurally valid',()=>assert.deepEqual(validate(baseline),[]));
test('cannot omit original acceptance case',()=>assert.ok(edit(s=>s.requirements=s.requirements.filter(r=>r.id!=='T24')).includes('REQUIREMENT_INVENTORY_DRIFT')));
test('cannot replace pinned archive hash',()=>assert.ok(edit(s=>s.baseline.sha256='fake').includes('SPEC_BASELINE_CHANGED')));
test('cannot mark requirement accepted without all three evidence kinds',()=>assert.ok(edit(s=>s.requirements[0].status='ACCEPTED').includes('MISSING_REQUIREMENT_EVIDENCE:T01')));
test('cannot start dependent package before predecessor acceptance',()=>assert.ok(edit(s=>s.packages[1].status='IN_PROGRESS').includes('PREMATURE_PACKAGE:R1')));
test('cannot unfreeze without archive and R0 evidence',()=>assert.ok(edit(s=>s.state='ACTIVE').includes('UNFREEZE_WITHOUT_BASELINE')));
test('cannot accept R0 with no test/product/conformance evidence',()=>assert.ok(edit(s=>s.packages[0].status='ACCEPTED').includes('INCOMPLETE_ACCEPTANCE:R0')));
test('cannot claim completion while packages outstanding',()=>assert.ok(edit(s=>s.state='COMPLETE').includes('FALSE_COMPLETION')));

test('cannot weaken an obligation while preserving its ID',()=>assert.ok(edit(s=>s.requirements.find(r=>r.id==='T24').expected='dashboard exists').includes('REQUIREMENT_CONTRACT_DRIFT:T24')));
test('cannot silently reassign an obligation',()=>assert.ok(edit(s=>s.requirements.find(r=>r.id==='T24').owner='R1').includes('REQUIREMENT_CONTRACT_DRIFT:T24')));
test('cannot claim original archive available without verification',()=>assert.ok(edit(s=>s.baseline.availability='VERIFIED_IN_REPOSITORY').includes('FALSE_ARCHIVE_AVAILABILITY')));
const proof=(kind,sha,locator)=>({kind,sha,run:123,locator});
test('cannot use one undifferentiated artifact as all three proofs',()=>assert.ok(edit(s=>{const r=s.requirements[0];r.status='ACCEPTED';r.evidence=['test','product','conformance'].map(k=>proof(k,'a'.repeat(40),'same generic report'))}).includes('UNDISTINGUISHED_EVIDENCE:T01')));
test('cannot combine different revisions into one requirement acceptance',()=>assert.ok(edit(s=>{const r=s.requirements[0];r.status='ACCEPTED';r.evidence=['test','product','conformance'].map((k,i)=>proof(k,String(i+1).repeat(40),k))}).includes('MIXED_EVIDENCE_REVISIONS:T01')));

const trace=JSON.parse(readFileSync(new URL('../SPEC-TRACE.json',import.meta.url),'utf8'));
const traceEdit=f=>{const t=structuredClone(trace);f(t);return validateTrace(t,baseline)};
test('trace inventory structurally valid',()=>assert.deepEqual(validateTrace(trace,baseline),[]));
test('missing schema fails',()=>assert.ok(traceEdit(t=>t.definitions.pop()).includes('TRACE_INVENTORY_DRIFT')));
test('same count but changed transition fails',()=>assert.ok(traceEdit(t=>t.transitions[0].to='CLOSED').includes('TRACE_CONTRACT_DRIFT:Demand:DRAFT:ANALYZING')));
test('owner drift fails',()=>assert.ok(traceEdit(t=>t.definitions[0].owner='R5').includes('TRACE_CONTRACT_DRIFT:#/$defs/VersionedRef')));
test('unqualified trace acceptance fails',()=>assert.ok(traceEdit(t=>t.definitions[0].status='ACCEPTED').includes('TRACE_ACCEPTANCE_NOT_QUALIFIED:#/$defs/VersionedRef')));
test('trace cannot release before evidence verifier',()=>assert.ok(validateTrace(trace,{state:'ACTIVE'}).includes('TRACE_RELEASE_NOT_QUALIFIED')));

function acceptedR0(s){const sha='a'.repeat(40);const p=s.packages[0];p.status='ACCEPTED';p.acceptance=Object.fromEntries(['test','product','conformance'].map(k=>[k,proof(k,sha,'package-'+k)]));for(const r of s.requirements.filter(r=>r.owner==='R0')){r.status='ACCEPTED';r.evidence=['test','product','conformance'].map(k=>proof(k,sha,r.id+'-'+k));}return p;}
test('package evidence cannot mix revisions',()=>assert.ok(edit(s=>{const p=acceptedR0(s);p.acceptance.test.sha='b'.repeat(40)}).includes('MIXED_PACKAGE_REVISIONS:R0')));
test('package evidence must distinguish three gates',()=>assert.ok(edit(s=>{const p=acceptedR0(s);p.acceptance.product.locator=p.acceptance.test.locator}).includes('UNDISTINGUISHED_PACKAGE_EVIDENCE:R0')));
test('package and obligation must use same tested revision',()=>assert.ok(edit(s=>{acceptedR0(s);s.requirements.find(r=>r.id==='G01').evidence.forEach(e=>e.sha='b'.repeat(40))}).includes('PACKAGE_REQUIREMENT_REVISION_MISMATCH:G01')));

import {verifyRuns} from './verify-runs.mjs';
const runFixture={id:123,head_sha:'a'.repeat(40),status:'completed',conclusion:'success',path:'.github/workflows/workbench-requirements-p0.yml'};
const runState=()=>{const s=structuredClone(baseline);acceptedR0(s);return s;};
test('run lookup deduplicated and exact revision verified',async()=>{let calls=0;assert.deepEqual(await verifyRuns(runState(),async()=>{calls++;return runFixture}),[]);assert.equal(calls,1)});
for(const patch of [{head_sha:'b'.repeat(40)},{conclusion:'failure'},{status:'in_progress'},{path:'other.yml'},{id:124}])test('reject run mismatch '+JSON.stringify(patch),async()=>assert.deepEqual(await verifyRuns(runState(),async()=>({...runFixture,...patch})),['UNVERIFIED_RUN:123']));
test('run lookup failure fails closed',async()=>assert.deepEqual(await verifyRuns(runState(),async()=>{throw Error('404')}),['RUN_LOOKUP_FAILED:123']));

test('qualified R0 permits development trace without claiming trace acceptance',()=>{const s=structuredClone(baseline);acceptedR0(s);const g=s.requirements.find(r=>r.id==='G01');g.status='WAIVED';g.evidence=[];s.state='ACTIVE';s.active='R1';s.packages[1].status='IN_PROGRESS';assert.deepEqual(validateTrace(trace,s),[]);});
