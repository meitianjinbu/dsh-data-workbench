import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectContract} from './contract-inspection.mjs';
test('nested fields and object quality retain exact native paths without mutating document',()=>{
 const doc={kind:'DataContract',id:'c',version:'1',schema:[{name:'orders',quality:[{description:'fresh'}],properties:[{name:'customer',properties:[{name:'id',logicalType:'string',quality:[{description:'unique'}]}]},{name:'amount',logicalType:'number'}]}],slaProperties:[{property:'latency',value:5,unit:'m'}],context:{instructions:'use confirmed orders'}};
 const before=JSON.stringify(doc);
 const result=inspectContract(doc);
 assert.deepEqual(result.fields.map(x=>[x.name,x.pointer,x.depth]),[['customer','/schema/0/properties/0',0],['id','/schema/0/properties/0/properties/0',1],['amount','/schema/0/properties/1',0]]);
 assert.deepEqual(result.quality.map(x=>x.pointer),['/schema/0/quality/0','/schema/0/properties/0/properties/0/quality/0']);
 assert.equal(result.sla[0].pointer,'/slaProperties/0');
 assert.equal(JSON.stringify(doc),before);
});
test('absent optional sections do not invent rules or fields',()=>{
 const result=inspectContract({kind:'DataContract',id:'c',version:'1'});
 assert.deepEqual(result.fields,[]);assert.deepEqual(result.quality,[]);assert.deepEqual(result.sla,[]);
});
