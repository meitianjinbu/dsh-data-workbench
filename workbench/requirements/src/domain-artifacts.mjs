import {validateV11Instance} from './standard-validation.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
const kinds=new Set(['BusinessIntent','SemanticSpecification','CapabilityAssessment','SolutionProposal'])
const text=x=>typeof x==='string'&&x.trim().length>0
const require=(ok,code)=>{if(!ok)throw Error(code)}
export function validateDomainArtifact(kind,document,scope){
 require(kinds.has(kind),'INVALID_ARTIFACT_KIND')
 require(validateV11Instance(kind,document).valid,'INVALID_ARTIFACT_SCHEMA')
 require(document.tenantId===scope.tenantId&&document.demandId===scope.demandId,'ARTIFACT_SCOPE_MISMATCH')
 require(text(document.id)&&Number.isSafeInteger(document.revision)&&document.revision>0,'INVALID_ARTIFACT_IDENTITY')
 if(kind==='SolutionProposal')require(document.status==='CANDIDATE','INVALID_ARTIFACT_STATUS')
 return structuredClone(document)
}
const equal=(a,b)=>nativeDocumentHash(a)===nativeDocumentHash(b)
export function resolveAgreementReferences(agreement,read){
 const expected={intentRef:'BusinessIntent',semanticRef:'SemanticSpecification',assessmentRef:'CapabilityAssessment',proposalRef:'SolutionProposal'}
 const resolved=[]
 for(const [field,kind] of Object.entries(expected)){
  const ref=agreement[field]
  require(ref?.kind===kind&&validateV11Instance('VersionedRef',ref).valid,'INVALID_ARTIFACT_REFERENCE')
  const row=read(ref)
  require(row&&row.kind===kind&&text(row.contentHash),'ARTIFACT_REFERENCE_MISSING')
  const doc=validateDomainArtifact(kind,row.document,agreement)
  require(doc.id===ref.id&&doc.revision===ref.revision&&row.latestRevision===ref.revision,'STALE_ARTIFACT_REFERENCE')
  resolved.push({ref:structuredClone(ref),contentHash:row.contentHash,document:doc})
 }
 const [intent,semantic,assessment,proposal]=resolved.map(row=>row.document)
 for(const field of ['intentRef','semanticRef','assessmentRef'])require(equal(proposal[field],agreement[field]),'PROPOSAL_REFERENCE_MISMATCH')
 require(equal(proposal.components,agreement.components),'PROPOSAL_COMPONENT_MISMATCH')
 require(equal(intent.consumptionRequirements,agreement.consumptionRequirements),'INTENT_CONSUMPTION_MISMATCH')
 return resolved
}
