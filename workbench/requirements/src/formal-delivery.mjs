import {validateV11Instance} from './standard-validation.mjs'
import {deriveDraftPackages} from './delivery-derivation.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const assert=(condition,code)=>{if(!condition)throw Error(code)}
const valid=(kind,value)=>validateV11Instance(kind,value).valid
const unique=items=>new Set(items).size===items.length
function references(agreement){
 const consumption=agreement.consumptionRequirements.map(c=>c.id)
 const obligations=agreement.obligations.map(o=>o.id)
 assert(unique(consumption)&&unique(obligations),'DUPLICATE_REFERENCE')
 assert(agreement.components.length>0&&consumption.length>0,'INCOMPLETE_AGREEMENT')
 deriveDraftPackages(agreement.components)
 for(const c of agreement.components){
  assert(c.consumptionRefs.length>0&&c.consumptionRefs.every(id=>consumption.includes(id)),'MISSING_CONSUMPTION_REFERENCE')
  assert(c.obligationIds.every(id=>obligations.includes(id)),'MISSING_OBLIGATION_REFERENCE')
 }
 assert(agreement.endToEndObligationIds.every(id=>obligations.includes(id)),'MISSING_OBLIGATION_REFERENCE')
 assert(consumption.every(id=>agreement.components.some(c=>c.consumptionRefs.includes(id))),'UNCOVERED_CONSUMPTION')
 const expected={intentRef:'BusinessIntent',semanticRef:'SemanticSpecification',assessmentRef:'CapabilityAssessment',proposalRef:'SolutionProposal'}
 for(const [field,kind] of Object.entries(expected))assert(agreement[field].kind===kind,'INVALID_REFERENCE_KIND')
 assert(agreement.decisionRefs.every(ref=>ref.kind==='Decision'),'INVALID_REFERENCE_KIND')
}
// Pure domain validation. The host still has to resolve and verify every reference and authorize the subject.
export function validateFormalAgreement(agreement,scope){
 assert(valid('Agreement',agreement),'INVALID_AGREEMENT_SCHEMA')
 assert(agreement.status==='CANDIDATE','INVALID_AGREEMENT_STATUS')
 assert(agreement.tenantId===scope.tenantId&&agreement.demandId===scope.demandId&&agreement.revision===scope.revision,'AGREEMENT_SCOPE_MISMATCH')
 assert(nativeDocumentHash(agreement.components)===nativeDocumentHash(scope.components),'AGREEMENT_COMPONENT_MISMATCH')
 references(agreement)
 return structuredClone(agreement)
}
export function deriveDevelopmentInput(agreement,componentId,context){
 assert(valid('Agreement',agreement)&&agreement.status==='BASELINED','INVALID_AGREEMENT')
 references(agreement)
 const c=agreement.components.find(item=>item.id===componentId)
 assert(c,'COMPONENT_NOT_FOUND')
 if(c.workScope==='NONE')return null
 assert(context&&text(context.handoffId)&&Array.isArray(context.bindings)&&Array.isArray(context.deferredIssueIds)&&Array.isArray(context.evidenceRefs),'MISSING_DEVELOPMENT_CONTEXT')
 assert(context.evidenceRefs.every(ref=>ref?.kind==='Evidence'&&valid('VersionedRef',ref)),'INVALID_EVIDENCE_REFERENCE')
 const obligations=agreement.obligations.filter(o=>c.obligationIds.includes(o.id))
 const result={id:'development:'+context.handoffId,tenantId:agreement.tenantId,revision:1,demandId:agreement.demandId,agreementRef:{kind:'Agreement',id:agreement.id,revision:agreement.revision},handoffId:context.handoffId,intentRef:agreement.intentRef,semanticRef:agreement.semanticRef,proposalRef:agreement.proposalRef,bindings:context.bindings,obligations,deferredIssueIds:context.deferredIssueIds,evidenceRefs:context.evidenceRefs,decisionRefs:agreement.decisionRefs,componentId:c.id,componentRevision:c.revision,target:c.workScope,specification:c.specification,dependencyIds:c.dependsOn}
 assert(valid('DevelopmentInputPackage',result),'INVALID_DEVELOPMENT_INPUT')
 return structuredClone(result)
}
