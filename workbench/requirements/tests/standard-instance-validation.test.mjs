import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateStandardInstance,validateV11Instance} from '../src/standard-validation.mjs';
const {fixtures}=JSON.parse(readFileSync(new URL('./fixtures/contract-lifecycle-oracles.json',import.meta.url),'utf8'));
const {cases}=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8'));
for(const [kind,doc] of [['ODCS',fixtures.odcs],['ODPS',fixtures.odps]]){
 test('CT01 CT02 '+kind+' official schema accepts fixture and does not add defaults',()=>{
  const input=structuredClone(doc);
  assert.equal(validateStandardInstance(kind,input).valid,true);
  assert.deepEqual(input,doc);
 });
 test('CT13 '+kind+' rejects invalid version, required fields and extra fields',()=>{
  const noId=structuredClone(doc);delete noId.id;
  for(const bad of [noId,{...doc,apiVersion:'v999'},{...doc,id:42},{...doc,unknownField:true}])assert.equal(validateStandardInstance(kind,bad).valid,false);
 });
}
test('CT01 ODCS rejects invalid nested structures, not just envelope fields',()=>{
 assert.equal(validateStandardInstance('ODCS',{...fixtures.odcs,schema:[{physicalName:'invalid-no-name'}]}).valid,false);
});
test('CT02 ODPS rejects invalid nested port and input contract structures',()=>{
 assert.equal(validateStandardInstance('ODPS',{...fixtures.odps,outputPorts:[{id:'missing-name'}]}).valid,false);
 assert.equal(validateStandardInstance('ODPS',{...fixtures.odps,outputPorts:[{name:'a',inputContracts:[{id:'missing-version'}]}]}).valid,false);
});
test('G04 V1.1 uses original schema and rejects closed-object violations',()=>{
 for(const {component} of cases){
  assert.equal(validateV11Instance('DeliveryComponent',component).valid,true);
  assert.equal(validateV11Instance('DeliveryComponent',{...component,unrecognized:true}).valid,false);
  const missing=structuredClone(component);delete missing.ownerRef;
  assert.equal(validateV11Instance('DeliveryComponent',missing).valid,false);
 }
 assert.equal(validateV11Instance('Unknown',{}).valid,false);
});
