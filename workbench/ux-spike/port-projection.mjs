import {deriveNativeDelivery} from '../requirements/src/native-contracts.mjs';
import {assetAddress} from './asset-address.mjs';

// Host-side projection only. Caller must resolve trusted scope and baseline.
export function projectOutputPorts(envelope,components,scope){
 const {tenant,domain}=scope;
 const result=new Map();
 for(const c of components){
  const delivery=deriveNativeDelivery(envelope,components,c.id,tenant);
  if(!delivery)continue;
  for(const ref of delivery.outputContractRefs){
   const address=assetAddress({tenant,domain,kind:'contract',id:ref.id,version:ref.version,contentHash:ref.contentHash});
   const port=envelope.product.outputPorts.find(p=>p.id===ref.portId);
   const entry={id:port.id,name:port.name,address,contractId:ref.id,contractVersion:ref.version};
   const previous=result.get(port.id);
   if(previous&&previous.address!==address)throw Error('AMBIGUOUS_PORT_BINDING');
   result.set(port.id,entry);
  }
 }
 return envelope.product.outputPorts.map(p=>result.get(p.id)??{id:p.id,name:p.name,address:null,reason:p.deprecated?'DEPRECATED':'UNBOUND'});
}
