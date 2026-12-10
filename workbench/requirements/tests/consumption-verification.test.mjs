import test from 'node:test'
import assert from 'node:assert/strict'
import {compareConsumption} from '../src/consumption-verification.mjs'
test('wrong month filter fails despite successful component',()=>{const r=compareConsumption({expected:[{month:'2026-01',renewals:3}],actual:[{month:'2026-02',renewals:3}],keys:['month'],componentResults:[{status:'PASS'}]});assert.equal(r.componentStatus,'PASS');assert.equal(r.consumptionStatus,'FAIL');assert.equal(r.counterexamples.length,2);assert.equal(r.authorized,false)})
test('exact independently supplied rows pass; duplicate grain rejects',()=>{const row={month:'2026-01',renewals:3};const args={expected:[row],actual:[row],keys:['month'],componentResults:[]};assert.equal(compareConsumption(args).consumptionStatus,'PASS');assert.throws(()=>compareConsumption({...args,actual:[row,row]}),/DUPLICATE_ROW_KEY/)})
