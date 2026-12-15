import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deriveNativeDelivery,resolveNativeDelivery,nativeDocumentHash} from '../src/native-contracts.mjs';
const {fixtures}=JSON.parse(readFileSync(new URL('./fixtures/contract-lifecycle-oracles.json',import.meta.url),'utf8'));
const component=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
function fixture(){
 const product=structuredClone(fixtures.odps),contract=structuredClone(fixtures.odcs);
 product.outputPorts[0].version=contract.version;
 return {tenantId:'a',components:[component],nativeContracts:{version:1,product,contracts:[contract],bindings:[{componentId:component.id,componentRevision:component.revision,portId:product.outputPorts[0].id,productId:product.id,productVersion:product.version,productHash:nativeDocumentHash(product),contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract)}]}};
}
test('N07 handoff native references resolve exact immutable documents without changing V1.1 package',()=>{
 const f=fixture(),e=f.nativeContracts;
 const refs=deriveNativeDelivery(e,f.components,component.id,'a');
 assert.deepEqual(refs,{version:1,componentId:component.id,componentRevision:component.revision,productRef:{id:e.product.id,version:e.product.version,contentHash:nativeDocumentHash(e.product)},outputContractRefs:[{portId:e.bindings[0].portId,id:e.contracts[0].id,version:e.contracts[0].version,contentHash:nativeDocumentHash(e.contracts[0])}]});
 assert.deepEqual(resolveNativeDelivery(e,f.components,refs,'a'),{product:e.product,contracts:e.contracts});
 const forged=structuredClone(refs);forged.outputContractRefs[0].version='9.0.0';
 assert.throws(()=>resolveNativeDelivery(e,f.components,forged,'a'),/INVALID_NATIVE_CONTRACTS/);
 const modified=structuredClone(e);modified.contracts[0].version='2.0.0';
 assert.throws(()=>resolveNativeDelivery(modified,f.components,refs,'a'),/INVALID_NATIVE_CONTRACTS/);
});
test('N07 native handoff rejects unknown component, does not manufacture absent binding',()=>{
 const f=fixture();
 assert.throws(()=>deriveNativeDelivery(f.nativeContracts,f.components,'absent','a'),/INVALID_NATIVE_CONTRACTS/);
 assert.equal(deriveNativeDelivery(undefined,f.components,component.id,'a'),null);
});
