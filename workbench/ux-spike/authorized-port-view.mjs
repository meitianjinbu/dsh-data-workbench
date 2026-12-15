import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';

// Host-side read adapter. Context comes from the authenticated caller, never
// from the address or model. No product document is reconstructed or exposed.
export async function readAuthorizedPortView(gateway,context,request,signal){
 signal.throwIfAborted();
 if(context==null)throw Error('FORBIDDEN');
 const result=await gateway.resolveDemandProductPort(context,structuredClone(request));
 signal.throwIfAborted();
 const ref=result?.contractRef;
 if(!result||result.portId!==request.portId||result.releaseHash!==request.releaseHash||
    nativeDocumentHash(result.productRef)!==nativeDocumentHash(request.productRef)||
    result.authorized!==false||result.dataAccessGranted!==false||
    ref?.kind!=='DataContract'||result.contract?.kind!==ref.kind||
    result.contract.id!==ref.id||result.contract.version!==ref.version||
    nativeDocumentHash(result.contract)!==ref.contentHash)throw Error('RESOURCE_MISMATCH');
 return structuredClone({
  kind:'AUTHORIZED_PORT_VIEW',
  productRef:result.productRef,
  releaseHash:result.releaseHash,
  port:{id:result.portId,description:result.productContext.portDescription},
  productName:result.productContext.name,
  contractRef:ref,
  contract:result.contract,
  authorized:false,
  dataAccessGranted:false
 });
}
