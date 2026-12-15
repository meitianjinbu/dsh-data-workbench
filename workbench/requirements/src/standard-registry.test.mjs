import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStandardRegistry} from './standard-registry.mjs';
test('multiple versions coexist and unsupported versions fail closed',()=>{
 const registry=createStandardRegistry([
  {family:'ODCS',version:'v1',dialect:'2019',schema:()=>({type:'object',required:['old']})},
  {family:'ODCS',version:'v2',dialect:'2020',schema:()=>({type:'object',required:['new']})}
 ],entry=>instance=>({valid:Object.hasOwn(instance,entry.schema().required[0]),errors:[]}));
 assert.equal(registry.validate('ODCS',{apiVersion:'v1',old:1}).valid,true);
 assert.equal(registry.validate('ODCS',{apiVersion:'v2',old:1}).valid,false);
 assert.equal(registry.validate('ODCS',{apiVersion:'v3'}).code,'UNSUPPORTED_SCHEMA_VERSION');
 assert.equal(registry.validate('ONTOLOGY',{apiVersion:'v1'}).code,'UNKNOWN_SCHEMA');
});
test('no duplicate version or untrusted implicit upgrade',()=>{
 const entry={family:'ODPS',version:'v1',dialect:'2019',schema:()=>({})};
 assert.throws(()=>createStandardRegistry([entry,entry],()=>()=>({valid:true,errors:[]})),/DUPLICATE_STANDARD_VERSION/);
 const registry=createStandardRegistry([entry],()=>()=>({valid:true,errors:[]}));
 assert.equal(registry.validate('ODPS',{}).valid,false);
 assert.equal(registry.validate('ODPS',{apiVersion:'v2'}).valid,false);
});
