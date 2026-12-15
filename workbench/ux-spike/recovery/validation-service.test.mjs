import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRecoveryCandidate} from './validation-service.mjs';
function candidate(){
 return {caseId:'A01',revision:2,product:{apiVersion:'v1.1.0',kind:'DataProduct',id:'product-A01',version:'1.0.0',outputPorts:[{id:'customer-risk',name:'customer-risk',contractId:'contract-A01',version:'1.0.0'}]},contract:{apiVersion:'v3.2.0',kind:'DataContract',id:'contract-A01',version:'1.0.0',schema:[{name:'customer-risk',properties:[{name:'customer_id',logicalType:'string'},{name:'risk_score',logicalType:'number',description:'客户粒度风险评分，范围 0–1'}]}]}};
}
test('native validation returns scoped hashes without authority or mutation',()=>{
 const input=candidate(),before=structuredClone(input),r=validateRecoveryCandidate(input);
 assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.authorized,false);assert.equal(r.fixture,true);assert.equal(r.hashes.contract.length,64);assert.deepEqual(input,before);
});
test('valid schemas cannot substitute for business rule or exact reference',()=>{
 const input=candidate();input.contract.schema[0].properties[1].description='合同粒度';
 let r=validateRecoveryCandidate(input);assert.equal(r.odcs.valid,true);assert.equal(r.odps.valid,true);assert.equal(r.semantic,false);assert.equal(r.ok,false);
 input.product.outputPorts[0].version='2.0.0';r=validateRecoveryCandidate(input);assert.equal(r.references,false);assert.equal(r.ok,false);
});
test('malformed schema and unknown case fail closed',()=>{
 const input=candidate();delete input.contract.id;
 assert.equal(validateRecoveryCandidate(input).odcs.valid,false);
 assert.throws(()=>validateRecoveryCandidate({...input,caseId:'unknown'}));
});
