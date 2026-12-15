import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
import {projectOutputPorts} from './port-projection.mjs';
import {parseAssetAddress} from './asset-address.mjs';
const scope={tenant:'tenant-a',domain:'sales'};
function fixture(){
 const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'risk',version:'1.0.0',schema:[{name:'customer',properties:[{name:'id',logicalType:'string'}]}]};
 const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'renewal',version:'2.0.0',outputPorts:[{id:'out',name:'Risk list',contractId:'risk',version:'1.0.0'},{id:'other',name:'Unbound'},{id:'old',name:'Old',deprecated:true}]};
 const component={id:'c1',revision:1,type:'DATASET',action:'CREATE',workScope:'DATA',consumptionRefs:[],gapRefs:[],specification:{type:'DATASET',grain:'customer',schemaRef:'risk',sourceBindings:'source',calculation:'risk',quality:'unique',access:'authorized',freshness:'daily'},dependsOn:[],ownerRef:'team',obligationIds:[],lifecycle:'CONTINUOUS',exitCondition:'verified'};
 const binding={componentId:'c1',componentRevision:1,portId:'out',productId:product.id,productVersion:product.version,productHash:nativeDocumentHash(product),contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract)};
 return {envelope:{version:1,product,contracts:[contract],bindings:[binding]},components:[component]};
}
test('exact binding opens immutable contract; others remain unavailable',()=>{
 const {envelope,components}=fixture();const before=structuredClone(envelope);
 const ports=projectOutputPorts(envelope,components,scope);
 assert.deepEqual(parseAssetAddress(ports[0].address),{...scope,kind:'contract',id:'risk',version:'1.0.0',contentHash:nativeDocumentHash(envelope.contracts[0])});
 assert.equal(ports[1].address,null);assert.equal(ports[1].reason,'UNBOUND');
 assert.equal(ports[2].address,null);assert.equal(ports[2].reason,'DEPRECATED');
 assert.deepEqual(envelope,before);
});
test('tampered contract hash and stale component revision fail closed',()=>{
 for(const key of ['contractHash','componentRevision']){
 const {envelope,components}=fixture();envelope.bindings[0][key]=key==='contractHash'?'0'.repeat(64):2;
 assert.throws(()=>projectOutputPorts(envelope,components,scope));
 }
});
