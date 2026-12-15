import {writeFileSync} from 'node:fs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
import {projectOutputPorts} from './port-projection.mjs';
const scope={tenant:'tenant-a',domain:'sales'};
function fixture(){
 const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'risk',version:'1.0.0',schema:[{name:'customer',properties:[{name:'id',logicalType:'string'}]}]};
 const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'renewal',version:'2.0.0',outputPorts:[{id:'out',name:'Risk list',contractId:'risk',version:'1.0.0'},{id:'other',name:'Unbound'},{id:'old',name:'Old',deprecated:true}]};
 const component={id:'c1',revision:1,type:'DATASET',action:'CREATE',workScope:'DATA',consumptionRefs:[],gapRefs:[],specification:{type:'DATASET',grain:'customer',schemaRef:'risk',sourceBindings:'source',calculation:'risk',quality:'unique',access:'authorized',freshness:'daily'},dependsOn:[],ownerRef:'team',obligationIds:[],lifecycle:'CONTINUOUS',exitCondition:'verified'};
 const binding={componentId:'c1',componentRevision:1,portId:'out',productId:product.id,productVersion:product.version,productHash:nativeDocumentHash(product),contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract)};
 return {envelope:{version:1,product,contracts:[contract],bindings:[binding]},components:[component]};
}

const {envelope,components}=fixture();
const ports=projectOutputPorts(envelope,components,scope);
writeFileSync(process.argv[2],JSON.stringify({product:envelope.product,ports,contracts:Object.fromEntries(ports.filter(p=>p.address).map(p=>[p.address,envelope.contracts.find(c=>c.id===p.contractId&&c.version===p.contractVersion)]))}));
