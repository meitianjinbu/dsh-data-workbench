import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateNativeContracts,nativeDocumentHash} from '../src/native-contracts.mjs';
const {fixtures}=JSON.parse(readFileSync(new URL('./fixtures/contract-lifecycle-oracles.json',import.meta.url),'utf8'));
const component=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
function fixture(version){
 const product=structuredClone(fixtures.odps),contract=structuredClone(fixtures.odcs);
 if(version!==undefined)product.outputPorts[0].version=version;
 return {version:1,product,contracts:[contract],bindings:[{componentId:component.id,componentRevision:component.revision,portId:product.outputPorts[0].id,productId:product.id,productVersion:product.version,productHash:nativeDocumentHash(product),contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract)}]};
}
test('N04 explicit ODPS port version must equal the bound contract version, even with valid document hashes',()=>{
 const valid=fixture(fixtures.odcs.version);
 assert.deepEqual(validateNativeContracts(valid,[component],'a'),valid);
 const wrong=fixture('9.0.0');
 assert.throws(()=>validateNativeContracts(wrong,[component],'a'),/INVALID_NATIVE_CONTRACTS/);
});
test('N04 versionless historical snapshot is preserved, not silently rewritten',()=>{
 const old=fixture();
 delete old.product.outputPorts[0].version;
 old.bindings[0].productHash=nativeDocumentHash(old.product);
 assert.deepEqual(validateNativeContracts(old,[component],'a'),old);
 assert.equal(Object.hasOwn(old.product.outputPorts[0],'version'),false);
});
test('N04 one output port cannot bind conflicting versions of its contract',()=>{
 const envelope=fixture();
 delete envelope.product.outputPorts[0].version;
 envelope.bindings[0].productHash=nativeDocumentHash(envelope.product);
 const next={...envelope.contracts[0],version:'2.0.0'};
 envelope.contracts.push(next);
 envelope.bindings.push({...envelope.bindings[0],contractVersion:next.version,contractHash:nativeDocumentHash(next)});
 assert.throws(()=>validateNativeContracts(envelope,[component],'a'),/INVALID_NATIVE_CONTRACTS/);
});
