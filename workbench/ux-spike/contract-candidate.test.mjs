import test from 'node:test';
import assert from 'node:assert/strict';
import {createCandidate,acceptCandidate,undoCandidate,structuralDiff} from './contract-candidate.mjs';
const base={kind:'DataContract',id:'c',version:'1',schema:[{name:'orders',properties:[{name:'id',logicalType:'string'}]}]};
test('local candidate preserves immutable baseline and supports nested edits and undo',()=>{
 const next=structuredClone(base);next.schema[0].properties[0].description='identifier';
 const c=createCandidate(base,next,'scope-a');
 assert.deepEqual(c.changes.map(x=>x.path),['/schema/0/properties/0/description']);
 const accepted=acceptCandidate(c,base,'scope-a');
 assert.deepEqual(accepted.document,next);assert.deepEqual(undoCandidate(accepted),base);
 assert.equal(base.schema[0].properties[0].description,undefined);
 assert.equal(accepted.authorized,false);
});
test('stale baseline, wrong scope and identity change fail closed',()=>{
 const next={...base,name:'new'};
 const c=createCandidate(base,next,'scope-a');
 assert.throws(()=>acceptCandidate(c,{...base,name:'other'},'scope-a'),/STALE_CANDIDATE/);
 assert.throws(()=>acceptCandidate(c,base,'scope-b'),/STALE_CANDIDATE/);
 assert.throws(()=>createCandidate(base,{...base,id:'other'},'scope-a'),/IDENTITY_CHANGE/);
});
test('diff distinguishes additions removals and escaped keys',()=>{
 assert.deepEqual(structuralDiff({'a/b':1,old:true},{'a/b':2,new:false}).map(x=>[x.path,x.kind]),[['/a~1b','replace'],['/new','add'],['/old','remove']]);
});
