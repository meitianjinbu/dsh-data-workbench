import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse,stringify} from 'yaml';
import {validateStandardInstance} from '../requirements/src/standard-validation.mjs';
import {nativeDocumentHash,prepareNativeRevision} from '../requirements/src/native-contracts.mjs';

const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'customer-risk',version:'1.0.0',name:'Customer risk',schema:[{name:'customer',properties:[{name:'customer_id',logicalType:'string',required:true},{name:'risk_score',logicalType:'number'}]}]};
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'renewal',version:'1.0.0',name:'Renewal risk',inputPorts:[{id:'in',name:'Source',contractId:'source',version:'1.0.0'}],outputPorts:[{id:'out',name:'Risk list',contractId:'customer-risk',version:'1.0.0',inputContracts:[{id:'source',version:'1.0.0'}]}]};
for(const [kind,doc] of [['ODCS',contract],['ODPS',product]]){
 const before=structuredClone(doc);
 const result=validateStandardInstance(kind,doc);
 assert.equal(result.valid,true,JSON.stringify(result));
 assert.deepEqual(doc,before,'validator must not mutate document');
 const roundtrip=parse(stringify(doc));
 assert.deepEqual(roundtrip,doc);
 assert.equal(nativeDocumentHash(roundtrip),nativeDocumentHash(doc));
 const bad=structuredClone(doc); delete bad.id;
 assert.equal(validateStandardInstance(kind,bad).valid,false);
 const wrong=structuredClone(doc); wrong.apiVersion='v0';
 assert.equal(validateStandardInstance(kind,wrong).valid,false);
 const candidate=prepareNativeRevision(doc,'tenant-a','sales');
 assert.equal(candidate.authorized,false);
 assert.equal(candidate.status,'CANDIDATE');
 console.log(kind+' native validation, YAML roundtrip, negative controls and candidate authority PASS');
}
const edited=structuredClone(contract);
edited.schema[0].properties[1].description='Risk score candidate';
assert.equal(validateStandardInstance('ODCS',edited).valid,true);
assert.notEqual(nativeDocumentHash(edited),nativeDocumentHash(contract));
assert.deepEqual(edited.schema[0].properties[0],contract.schema[0].properties[0]);
console.log('Scoped edit and hash change PASS');
