import {validateV11Instance} from './standard-validation.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
const require=(condition,code)=>{if(!condition)throw Error(code)}
function collect(value,refs){
 if(!value||typeof value!=='object')return
 if(Array.isArray(value)){for(const item of value)collect(item,refs);return}
 if(['Evidence','Decision'].includes(value.kind)&&Object.hasOwn(value,'id')&&Object.hasOwn(value,'revision')){
  require(validateV11Instance('VersionedRef',value).valid,'INVALID_SUPPORTING_REFERENCE')
  refs.set(JSON.stringify([value.kind,value.id,value.revision]),value)
 }
 for(const item of Object.values(value))collect(item,refs)
}
// Evidence.revision in the legacy record denotes source revision, NOT evidence record revision.
// Existing evidence and review rows are append-only, one record per ID, hence reference revision 1.
// Resolution proves the actual review/observation exists, not that it authorizes a formal decision.
export function resolveSupportingReferences({agreement,artifacts,intentRevision,read}){
 const refs=new Map()
 collect(agreement,refs)
 for(const item of artifacts)collect(item.document,refs)
 const result=[]
 for(const ref of refs.values()){
  require(ref.revision===1,'UNSUPPORTED_SUPPORTING_REVISION')
  const document=read(ref)
  require(document,'SUPPORTING_REFERENCE_MISSING')
  if(ref.kind==='Evidence'){
   require(document.evidenceId===ref.id&&document.tenantId===agreement.tenantId&&document.demandId===agreement.demandId,'SUPPORTING_SCOPE_MISMATCH')
   require(document.intentRevision===intentRevision&&document.assurance==='INDEPENDENT_CHECK'&&['PASS','FAIL'].includes(document.outcome),'UNVERIFIED_SUPPORTING_EVIDENCE')
  }else{
   require(document.decisionId===ref.id&&document.subject?.tenantId===agreement.tenantId&&document.subject?.demandId===agreement.demandId,'SUPPORTING_SCOPE_MISMATCH')
   require(document.subject.issue?.intentRevision===intentRevision&&document.choice==='ACCEPT'&&typeof document.subjectHash==='string'&&document.subjectHash.length>0,'INVALID_SUPPORTING_DECISION')
  }
  result.push({ref:structuredClone(ref),document:structuredClone(document),contentHash:nativeDocumentHash(document)})
 }
 return result
}
