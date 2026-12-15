import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
import {reviewDescriptionDraft} from './draft-service.mjs';
const base={apiVersion:'v3.2.0',kind:'DataContract',id:'risk',version:'1.0.0',schema:[{name:'customer',properties:[{name:'id',logicalType:'string'},{name:'score',logicalType:'number'}]}]};
const args={base,expectedHash:nativeDocumentHash(base),objectIndex:0,fieldIndex:1,description:'Customer risk score',scope:{tenant:'tenant-a',domain:'sales'}};
test('candidate is validated without changing immutable baseline or granting authority',()=>{
 const before=structuredClone(base);const r=reviewDescriptionDraft(args);
 assert.equal(r.validation.valid,true);assert.equal(r.authorized,false);assert.equal(r.candidate.authorized,false);
 assert.notEqual(r.candidate.ref.contentHash,args.expectedHash);
 assert.equal(r.candidate.document.schema[0].properties[1].description,args.description);
 assert.deepEqual(r.candidate.document.schema[0].properties[0],base.schema[0].properties[0]);assert.deepEqual(base,before);
});
test('stale baseline and malformed edits fail closed',()=>{
 for(const patch of [{expectedHash:'0'.repeat(64)},{fieldIndex:8},{objectIndex:-1},{description:3}])assert.throws(()=>reviewDescriptionDraft({...args,...patch}));
});
