import {nativeDocumentHash,prepareNativeRevision} from '../requirements/src/native-contracts.mjs';
import {validateStandardInstance} from '../requirements/src/standard-validation.mjs';

// Test-only host service, not a production authorization endpoint.
export function reviewDescriptionDraft({base,expectedHash,objectIndex,fieldIndex,description,scope}){
 if(nativeDocumentHash(base)!==expectedHash)throw Error('STALE_BASE');
 if(!Number.isSafeInteger(objectIndex)||objectIndex<0||!Number.isSafeInteger(fieldIndex)||fieldIndex<0||typeof description!=='string')throw Error('INVALID_EDIT');
 if(base.kind!=='DataContract'||!base.schema?.[objectIndex]?.properties?.[fieldIndex])throw Error('INVALID_FIELD');
 const draft=structuredClone(base);
 draft.schema[objectIndex].properties[fieldIndex].description=description;
 const validation=validateStandardInstance('ODCS',draft);
 if(!validation.valid)return {validation,authorized:false};
 // Same-version local review only; no persistence or publication.
 const candidate=prepareNativeRevision(draft,scope.tenant,scope.domain);
 return {validation,candidate,authorized:false};
}
