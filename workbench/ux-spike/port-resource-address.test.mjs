import test from 'node:test';
import assert from 'node:assert/strict';
import {portResourceAddress,parsePortResourceAddress} from './port-resource-address.mjs';
const query={demandId:'d1',productRef:{kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)},portId:'out',releaseHash:'b'.repeat(64)};
test('exact published port identity round trips',()=>{
 const address=portResourceAddress(query);
 assert.deepEqual(parsePortResourceAddress(address),query);
 assert.notEqual(portResourceAddress({...query,demandId:'d2'}),address);
 assert.notEqual(portResourceAddress({...query,portId:'other'}),address);
 assert.notEqual(portResourceAddress({...query,releaseHash:'c'.repeat(64)}),address);
});
test('rejects invalid addresses and identity fields',()=>{
 for(const id of ['..','a/b','a%2fb',''])assert.throws(()=>portResourceAddress({...query,demandId:id}),/INVALID_PORT_REF/);
 const address=portResourceAddress(query);
 for(const bad of [address+'?token=x',address+'/',address.replace('d1','%64%31'),address.replace('dataos-port','dataos')])assert.equal(parsePortResourceAddress(bad),undefined);
});
