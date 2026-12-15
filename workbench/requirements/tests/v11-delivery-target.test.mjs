import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deriveDraftPackages} from '../src/delivery-derivation.mjs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8'));
const all=fixture.cases.map(x=>x.component);
// Target tests intentionally exercise the existing API. Do not weaken assertions to match legacy enums.
for(const {component,expectedKind} of fixture.cases){
 test('V1.1 target '+component.type,()=>{
  const input=structuredClone(component);
  const packages=deriveDraftPackages([input]);
  assert.deepEqual(input,component);
  if(expectedKind===null){assert.deepEqual(packages,[]);return;}
  assert.equal(packages.length,1);
  assert.equal(packages[0].componentId,component.id);
  assert.equal(packages[0].workScope,component.workScope);
  assert.equal(packages[0].kind,expectedKind);
  assert.deepEqual(packages[0].specification,component.specification);
  assert.equal(packages[0].authorized,false);
 });
}
test('V1.1 target independent consumption, work scope and lifecycle',()=>{
 const result=deriveDraftPackages(structuredClone(all));
 assert.deepEqual(result.map(x=>x.componentId),fixture.cases.filter(x=>x.expectedKind!==null).map(x=>x.component.id));
 assert.deepEqual(result.map(x=>x.kind),fixture.cases.filter(x=>x.expectedKind!==null).map(x=>x.expectedKind));
});
test('V1.1 target refuses missing specification, inconsistent types and missing ownership',()=>{
 const c=structuredClone(all[0]);
 for(const field of ['grain','freshness','quality']){
  const bad=structuredClone(c);delete bad.specification[field];
  assert.throws(()=>deriveDraftPackages([bad]),field);
 }
 for(const field of ['revision','ownerRef','obligationIds','lifecycle','exitCondition','consumptionRefs']){
  const bad=structuredClone(c);delete bad[field];
  assert.throws(()=>deriveDraftPackages([bad]),field);
 }
 assert.throws(()=>deriveDraftPackages([{...c,specification:{...c.specification,type:'API'}}]));
});
test('V1.1 target refuses dangling and cyclic component dependencies',()=>{
 const a=structuredClone(all[0]),b=structuredClone(all[4]);
 assert.throws(()=>deriveDraftPackages([{...a,dependsOn:['absent']}]));
 assert.throws(()=>deriveDraftPackages([{...a,dependsOn:[b.id]},{...b,dependsOn:[a.id]}]));
 const result=deriveDraftPackages([a,{...b,dependsOn:[a.id]}]);
 assert.deepEqual(result.map(x=>x.componentId),[a.id,b.id]);
});
