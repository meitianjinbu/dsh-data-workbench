import {nativeDocumentHash} from './native-contracts.mjs';
import {validateStandardInstance} from './standard-validation.mjs';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const require=(ok,code)=>{if(!ok)throw Error(code)};
export function prepareContractChangeArtifact(scope,request,published){
 require(['tenantId','projectId','demandId','actorId'].every(k=>text(scope?.[k])),'INVALID_SCOPE');
 const port=request?.port;
 require(port?.demandId===scope.demandId&&text(port.portId)&&text(port.releaseHash)&&record(port.productRef),'INVALID_SCOPE');
 require(published?.authorized===false&&published.dataAccessGranted===false&&published.portId===port.portId&&published.releaseHash===port.releaseHash&&nativeDocumentHash(published.productRef)===nativeDocumentHash(port.productRef),'UNAVAILABLE_BASELINE');
 const base=published.contract;
 const ref=published.contractRef;
 require(record(base)&&ref?.kind==='DataContract'&&base.kind===ref.kind&&base.id===ref.id&&base.version===ref.version&&request.baseHash===ref.contentHash&&nativeDocumentHash(base)===ref.contentHash,'STALE_BASELINE');
 require(typeof request.documentJson==='string'&&request.documentJson.length<=2000000,'INVALID_CANDIDATE');
 const document=JSON.parse(request.documentJson);
 require(record(document)&&['kind','id','version','apiVersion','tenant','domain'].every(k=>base[k]===document[k]),'IDENTITY_CHANGE');
 require(document.tenant===undefined||document.tenant===scope.tenantId,'INVALID_SCOPE');
 require(validateStandardInstance('ODCS',document).valid,'INVALID_NATIVE_DOCUMENT');
 return {kind:'ContractChangeCandidate',tenantId:scope.tenantId,projectId:scope.projectId,demandId:scope.demandId,actorId:scope.actorId,
  base:{productRef:structuredClone(port.productRef),releaseHash:port.releaseHash,portId:port.portId,contractRef:structuredClone(ref)},
  document,candidateHash:nativeDocumentHash(document),status:'CANDIDATE',authorized:false};
}
