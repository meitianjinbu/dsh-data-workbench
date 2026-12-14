import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url),'utf8'));
const state = load('../DELIVERY-STATE.json');
const original = load('./fixtures/consolidated-behavior-cases.json');
const standards = load('./fixtures/native-contract-behavior-cases.json');
const lifecycle = load('./fixtures/contract-lifecycle-oracles.json');
test('test design covers every original obligation exactly once, retaining ownership and wording',()=>{
  assert.equal(state.requirements.length,53);
  assert.equal(original.cases.length,53);
  assert.equal(new Set(original.cases.map(x=>x.id)).size,53);
  for(const requirement of state.requirements){
    const c=original.cases.find(x=>x.id===requirement.id);
    assert.ok(c,requirement.id);
    assert.equal(c.owner,requirement.owner);
    assert.equal(c.original,requirement.expected);
    for(const field of ['input','expected','negative','phase']) assert.ok(typeof c[field]==='string'&&c[field].trim(),requirement.id+':'+field);
  }
});
test('native standard test design retains CT01 through CT24 and traces to original obligations',()=>{
  assert.deepEqual(standards.cases.map(x=>x.id),Array.from({length:24},(_,i)=>'CT'+String(i+1).padStart(2,'0')));
  const known=new Set(state.requirements.map(x=>x.id));
  for(const c of standards.cases){
    assert.ok(c.obligations.length);
    assert.ok(c.obligations.every(id=>known.has(id)),c.id);
    for(const field of ['input','expected','negative']) assert.ok(c[field]?.trim(),c.id+':'+field);
  }
});
test('independent fixture arithmetic and graph expectations are internally consistent',()=>{
  const {finance,grain,dependencyGraph:g}=lifecycle.fixtures;
  assert.equal(finance.postings.filter(x=>x.id==='P01'||x.reverses==='P01').reduce((n,x)=>n+x.amount,0),7000);
  assert.equal(finance.expectedLinkedTotal,7000);
  assert.deepEqual(finance.unresolved,['N01']);
  assert.deepEqual(grain.activeContractIds,['C02','C03']);
  assert.deepEqual(grain.activeAccountIds,['A02']);
  const affected=new Set([g.changed]);
  let previous;
  do{previous=affected.size;for(const [a,b] of g.edges)if(affected.has(a))affected.add(b);}while(previous!==affected.size);
  assert.deepEqual([...affected].sort(),[...g.expectedInvalidated].sort());
  assert.ok(g.expectedUnaffected.every(x=>!affected.has(x)));
  assert.equal(lifecycle.cases.length,8);
});
