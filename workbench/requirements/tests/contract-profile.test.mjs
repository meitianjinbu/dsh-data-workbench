import test from 'node:test';
import assert from 'node:assert/strict';
import {assessDatasetProfile} from '../src/contract-profile.mjs';
import {validateStandardInstance} from '../src/standard-validation.mjs';
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal',version:'1.0.0',description:{purpose:'Monthly account review',usage:'Sales analysis',limitations:'Not finance revenue'},schema:[{name:'renewal',dataGranularityDescription:'One CRM account per month',properties:[{name:'account_id',logicalType:'string',primaryKey:true,primaryKeyPosition:1,required:true},{name:'month',logicalType:'date',primaryKey:true,primaryKeyPosition:2,required:true}],quality:[{id:'unique-account-month',type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}]};
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly renewal review'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal',version:'1.0.0'}]};
const scope={product,contract,portId:'monthly',lifecycle:'CONTINUOUS'};
test('N06 schema-valid minimal contract is candidate only and reports missing grain',()=>{
 const minimal={...contract};delete minimal.schema;
 assert.equal(validateStandardInstance('ODCS',minimal).valid,true);
 const candidate=assessDatasetProfile({...scope,contract:minimal,stage:'CANDIDATE'});
 assert.equal(candidate.eligible,true);assert.equal(candidate.complete,false);
 const ready=assessDatasetProfile({...scope,contract:minimal,stage:'HANDOFF'});
 assert.equal(ready.eligible,false);assert.ok(ready.findings.some(x=>x.code==='SCHEMA_MISSING'));
});
test('N06 exact grain, typed schema, executable quality and measurable freshness are required for continuous dataset',()=>{
 assert.equal(validateStandardInstance('ODCS',contract).valid,true);
 assert.equal(validateStandardInstance('ODPS',product).valid,true);
 const ready=assessDatasetProfile({...scope,stage:'HANDOFF'});
 assert.equal(ready.eligible,true);assert.equal(ready.authorized,false);
 const bad=structuredClone(contract);delete bad.schema[0].dataGranularityDescription;
 bad.schema[0].quality=[{type:'text',description:'Check uniqueness'}];
 bad.slaProperties=[{property:'freshness',value:'fast'}];
 const result=assessDatasetProfile({...scope,contract:bad,stage:'HANDOFF'});
 for(const code of ['GRAIN_MISSING','EXECUTABLE_QUALITY_MISSING','MEASURABLE_FRESHNESS_MISSING'])assert.ok(result.findings.some(x=>x.code===code));
 assert.equal(result.eligible,false);
});
test('N06 publication needs explicit physical locator and never grants authority',()=>{
 const result=assessDatasetProfile({...scope,stage:'PUBLISH'});
 assert.equal(result.eligible,false);assert.ok(result.findings.some(x=>x.code==='SERVER_MISSING'));
 assert.equal(result.authorized,false);
});
