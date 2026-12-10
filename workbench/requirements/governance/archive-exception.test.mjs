import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate} from './check.mjs';
const load=()=>{const s=JSON.parse(readFileSync(new URL('../DELIVERY-STATE.json',import.meta.url),'utf8'));s.state='FROZEN';s.active='R0';for(const p of s.packages){p.status=p.id==='R0'?'IN_PROGRESS':'TODO';p.acceptance={test:null,product:null,conformance:null};}for(const r of s.requirements){r.status=r.id==='G01'?'WAIVED':'UNACCEPTED';r.evidence=[];}return s;};
test('owner archive exception remains unaccepted and frozen',()=>{const s=load();assert.equal(s.requirements.find(r=>r.id==='G01').status,'WAIVED');assert.deepEqual(validate(s),[]);});
test('reject unauthorized waiver',()=>{const s=load();s.baseline.exception.authorization='fake';assert.ok(validate(s).includes('INVALID_ARCHIVE_EXCEPTION'));});
test('reject waiver of other requirement',()=>{const s=load();s.requirements.find(r=>r.id==='G02').status='WAIVED';assert.ok(validate(s).includes('INVALID_STATUS:G02'));});
test('waiver alone cannot unfreeze',()=>{const s=load();s.state='ACTIVE';s.active='R1';assert.ok(validate(s).includes('UNFREEZE_WITHOUT_BASELINE'));});
