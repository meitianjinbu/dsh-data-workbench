/**
 * Host-owned, parameterized application adapter for V1.1 demand/review commands.
 *
 * IMPORTANT: this adapter is NOT a model-facing DSH tool. The host must verify
 * user identity via a real gateway and implement runTransaction with BEGIN,
 * COMMIT/ROLLBACK and a restricted Postgres connection. No arbitrary SQL
 * execution is exposed. Identity claims in request payloads are ignored.
 */
import {deriveDraftPackages,isV11Component} from './delivery-derivation.mjs'
import {validateNativeContracts,nativeDocumentHash,prepareNativeRevision} from './native-contracts.mjs'
import {resolveProductPorts} from './native-port-resolution.mjs'
import {assessDatasetProfile} from './contract-profile.mjs'
import {validateDomainArtifact,resolveAgreementReferences} from './domain-artifacts.mjs'
import {validateFormalAgreement} from './formal-delivery.mjs'
import {resolveSupportingReferences} from './supporting-references.mjs'
import {verifyCandidate} from './evidence-verification.mjs'
import {checkEvidenceObligations} from './obligation-check.mjs'
import {checkCounterevidenceReview} from './counterevidence-review.mjs'
const validText = x => typeof x === 'string' && x.trim().length > 0
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const natural = x => Number.isSafeInteger(x) && x > 0
export class ReviewGatewayError extends Error {
 constructor(code) { super(code); this.code=code; this.name='ReviewGatewayError' }
}
const fail = code => {throw new ReviewGatewayError(code)}
function validCommand(request, fields) {
 if(!object(request) || !fields.every(field=>validText(request[field])))fail('INVALID_INPUT')
}
function roleFor(principal,role) {
 if(!principal.roles.includes(role))fail('FORBIDDEN')
 return role
}
function verifyPrincipal(principal) {
 if(!object(principal)||!validText(principal.tenantId)||!validText(principal.actorId)
   ||!Array.isArray(principal.roles)||!principal.roles.length
   ||!principal.roles.every(validText))fail('UNAUTHENTICATED')
 return principal
}
function validateArtifactResponse(payload,principal,demandId,kind,id,revision,expectedHash){
 let document
 try{document=validateDomainArtifact(kind,payload.document,{tenantId:principal.tenantId,demandId})}catch{fail('INVALID_DOMAIN_ARTIFACT')}
 if(payload.kind!==kind||document.id!==id||document.revision!==revision||payload.authorized!==false)fail('INVALID_DB_RESPONSE')
 const contentHash=nativeDocumentHash(document)
 if(payload.contentHash!==contentHash||(expectedHash!==undefined&&expectedHash!==contentHash))fail('ARTIFACT_HASH_MISMATCH')
}
function exactAnswerRole(principal) {
 const allowed=principal.roles.filter(role=>role==='BUSINESS'||role==='DATA_BP')
 if(allowed.length!==1)fail(allowed.length===0?'FORBIDDEN':'AMBIGUOUS_ROLE')
 return allowed[0]
}
/**
 * Required transaction dependency:
 * - open a dedicated restricted Postgres connection, BEGIN before callback;
 * - run callback on that same client; COMMIT on success / ROLLBACK on failure;
 * - release/clean the connection, never reuse prior tenant GUC state;
 * - do not allow raw user/model SQL through query().
 * This adapter is not deployable without that real, tested infrastructure.
 */
export function createReviewGateway({authenticate,runTransaction,verifier,authorizeResolution}={}) {
 if(typeof authenticate!=='function'||typeof runTransaction!=='function')fail('ADAPTER_REQUIRED')
 async function invoke(hostContext, requiredRole, statement, parameters, validateResponse, pinnedPrincipal) {
  // Identity is always taken from a trusted host callback. Never from params.
  const principal=structuredClone(verifyPrincipal(await authenticate(hostContext)))
  if(pinnedPrincipal&&nativeDocumentHash(principal)!==nativeDocumentHash(pinnedPrincipal))fail('FORBIDDEN')
  const role=requiredRole==='ANSWER'?exactAnswerRole(principal):roleFor(principal,requiredRole)
  const boundParameters=typeof parameters==='function'?parameters(principal):parameters
  return runTransaction(async db=>{
   if(!db || typeof db.query!=='function')fail('INVALID_DB_CLIENT')
   await db.query("SELECT set_config('workbench.tenant_id',$1,true) AS value",[principal.tenantId])
   await db.query("SELECT set_config('workbench.actor_id',$1,true) AS value",[principal.actorId])
   await db.query("SELECT set_config('workbench.actor_role',$1,true) AS value",[role])
   await db.query("SELECT set_config('workbench.project_ids',$1,true) AS value",[JSON.stringify(Array.isArray(principal.projectIds)&&principal.projectIds.every(validText)?principal.projectIds:[])])
   if(role==='DATA_OWNER')await db.query("SELECT set_config('workbench.domain_ids',$1,true) AS value",[JSON.stringify(Array.isArray(principal.domainIds)&&principal.domainIds.every(validText)?principal.domainIds:[])])
   const result=await db.query(statement,boundParameters)
   if(!Array.isArray(result?.rows)||!result.rows.length||!object(result.rows[0].payload))fail('INVALID_DB_RESPONSE')
   const payload=structuredClone(result.rows[0].payload)
   if(validateResponse)validateResponse(payload,principal,boundParameters)
   return payload
  })
 }
 function ownerDomain(principal,domainId){
  roleFor(principal,'DATA_OWNER')
  if(!validText(domainId)||!Array.isArray(principal.domainIds)||!principal.domainIds.every(validText)||!principal.domainIds.includes(domainId))fail('FORBIDDEN')
 }
 function checkNativeResponse(payload,principal,ref){
  let expected
  try{expected=prepareNativeRevision(payload.document,principal.tenantId,ref.domainId)}catch{fail('INVALID_NATIVE_DOCUMENT')}
  if(nativeDocumentHash(expected.ref)!==nativeDocumentHash(ref)||!object(payload.ref)||nativeDocumentHash(payload.ref)!==nativeDocumentHash(ref))fail('NATIVE_HASH_MISMATCH')
  if(nativeDocumentHash(payload)!==nativeDocumentHash(expected))fail('INVALID_DB_RESPONSE')
 }
 function nativeReleasePreparation(raw,principal,ref){
  ownerDomain(principal,ref.domainId)
  if(!object(raw.product)||!Array.isArray(raw.contracts)||!Array.isArray(raw.releases))fail('INVALID_DB_RESPONSE')
  checkNativeResponse(raw.product,principal,ref)
  const contracts=new Map()
  for(const contract of raw.contracts){
   if(contract?.ref?.kind!=='DataContract')fail('INVALID_DB_RESPONSE')
   ownerDomain(principal,contract.ref.domainId)
   checkNativeResponse(contract,principal,contract.ref)
   const key=JSON.stringify([contract.ref.id,contract.ref.version])
   if(contracts.has(key))fail('INVALID_DB_RESPONSE')
   contracts.set(key,contract)
  }
  let ports
  try{ports=resolveProductPorts(raw.product,principal.tenantId,(id,version)=>contracts.get(JSON.stringify([id,version])))}catch{fail('NATIVE_PORT_REFERENCE_UNRESOLVED')}
  const product=raw.product.document,profiles=[],blockers=[],upstreamReleases=[]
  for(const output of ports.outputPorts){
   if(product.outputPorts.find(x=>x.id===output.portId).deprecated===true)continue
   if(output.contractRef.domainId!==ref.domainId)blockers.push('OUTPUT_DOMAIN_MISMATCH')
   const contract=contracts.get(JSON.stringify([output.contractRef.id,output.contractRef.version]))
   const profile=assessDatasetProfile({product,contract:contract.document,portId:output.portId,lifecycle:'CONTINUOUS',stage:'PUBLISH'})
   profiles.push({portId:output.portId,...profile})
   if(!profile.eligible)blockers.push('PROFILE_INCOMPLETE')
  }
  for(const release of raw.releases){
   if(release?.tenantId!==principal.tenantId||release.status!=='PUBLISHED'||release.authorized!==true||!Array.isArray(release.ports?.outputPorts)||!Array.isArray(release.profiles))fail('INVALID_NATIVE_RELEASE')
   const {tenantId,productRef,ports,profiles,upstreamReleases}=release
   if(nativeDocumentHash({tenantId,productRef,ports,profiles,upstreamReleases})!==release.subjectHash)fail('NATIVE_HASH_MISMATCH')
  }
  for(const input of ports.inputPorts){
   if(product.inputPorts.find(x=>x.id===input.portId).deprecated===true)continue
   const upstream=raw.releases.filter(x=>x.ports.outputPorts.some(o=>nativeDocumentHash(o.contractRef)===nativeDocumentHash(input.contractRef)&&x.profiles.some(q=>q.eligible&&q.portId===o.portId)))
   if(upstream.length!==1)blockers.push('UPSTREAM_RELEASE_UNRESOLVED')
   else upstreamReleases.push({portId:input.portId,productRef:upstream[0].productRef,subjectHash:upstream[0].subjectHash})
  }
  const subject={tenantId:principal.tenantId,productRef:ref,ports,profiles,upstreamReleases}
  return {subject,subjectHash:nativeDocumentHash(subject),eligible:blockers.length===0,blockers,authorized:false}
 }
 const decisionSnapshot=async(context,demandId,issueId,decisionId=null,pinnedPrincipal)=>{
  const raw=await invoke(context,'DATA_BP','SELECT workbench.issue_review_snapshot($1,$2,$3) AS payload',[demandId,issueId,decisionId],(p,principal)=>{
   if(!object(p.subject)||p.subject.tenantId!==principal.tenantId||p.subject.demandId!==demandId||p.subject.issue?.id!==issueId||!natural(p.subject.aggregateRevision)||!Array.isArray(p.subject.evidence)||!Array.isArray(p.subject.requests))fail('INVALID_DB_RESPONSE')
  },pinnedPrincipal)
  const {subject,review}=raw
  const current={...subject,obligationCheck:subject.obligationSet?checkEvidenceObligations({obligations:subject.obligationSet.obligations,evidence:subject.evidence,intentRevision:subject.issue.intentRevision}):null}
  return {raw:subject,subject:current,subjectHash:nativeDocumentHash(current),review}
 }
 const reviewEligibility=({subject,review},decisionId,issueId)=>{
  if(!review||review.decisionId!==decisionId)fail('NOT_FOUND')
  const blockers=[]
  if(review.choice!=='ACCEPT')blockers.push('REVIEW_REJECTED')
  const {aggregateRevision:before,...old}=review.subject
  const {aggregateRevision:after,...current}=subject
  if(after!==before+1||nativeDocumentHash(old)!==nativeDocumentHash(current)||nativeDocumentHash(review.subject)!==review.subjectHash)blockers.push('STALE_CONFIRMATION')
  if(!subject.obligationCheck?.allMatched)blockers.push('OBLIGATIONS_UNSATISFIED')
  if(subject.requests.some(x=>x.status==='OPEN'))blockers.push('COLLABORATION_PENDING')
  if(subject.evidence.some(e=>e.intentRevision===subject.issue.intentRevision&&e.outcome==='FAIL')&&!checkCounterevidenceReview({evidence:subject.evidence,intentRevision:subject.issue.intentRevision,obligations:subject.obligationSet?.obligations??[],dispositions:review.counterevidenceDispositions??[]}).allAddressed)blockers.push('NEGATIVE_EVIDENCE_REVIEW_REQUIRED')
  return {decisionId,issueId,blockers,reviewEligible:blockers.length===0,authorized:false,canResolve:false}
 }
 const reviewParams=(r,operation,body)=>[r.demandId,r.expectedRevision,r.commandId,r.idempotencyKey,operation,body]
 const reviewWrite=(context,r,operation,body,computed={},pinnedPrincipal)=>invoke(context,'DATA_BP','SELECT workbench.write_issue_review($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) AS payload',[...reviewParams(r,operation,body),computed],undefined,pinnedPrincipal)
 const reviewReceipt=(context,r,operation,body,pinnedPrincipal)=>invoke(context,'DATA_BP','SELECT workbench.issue_review_receipt($1,$2,$3,$4,$5,$6::jsonb) AS payload',reviewParams(r,operation,body),p=>{
  if(p.replayed!==true&&p.replayed!==false)fail('INVALID_DB_RESPONSE')
  if(p.replayed&&!object(p.response))fail('INVALID_DB_RESPONSE')
 },pinnedPrincipal)
 return {
  async prepareNativeRelease(context,request){
   if(!object(request?.productRef))fail('INVALID_INPUT')
   const {productRef:ref}=structuredClone(request)
   if(ref.kind!=='DataProduct'||![ref.domainId,ref.id,ref.version,ref.contentHash].every(validText)||!/^[a-f0-9]{64}$/.test(ref.contentHash))fail('INVALID_INPUT')
   const principal=structuredClone(verifyPrincipal(await authenticate(context)))
   ownerDomain(principal,ref.domainId)
   const raw=await invoke(context,'DATA_OWNER','SELECT workbench.native_release_snapshot($1::jsonb) AS payload',[ref],undefined,principal)
   return nativeReleasePreparation(raw,principal,ref)
  },
  async registerNativeRevision(context,request){
   validCommand(request,['domainId'])
   const r=structuredClone(request)
   return invoke(context,'DATA_OWNER','SELECT workbench.register_native_revision($1,$2::jsonb,$3) AS payload',principal=>{
    ownerDomain(principal,r.domainId)
    let prepared
    try{prepared=prepareNativeRevision(r.document,principal.tenantId,r.domainId)}catch{fail('INVALID_NATIVE_DOCUMENT')}
    return [r.domainId,prepared.document,prepared.ref.contentHash]
   },(payload,principal,params)=>{
    checkNativeResponse(payload,principal,prepareNativeRevision(params[1],principal.tenantId,params[0]).ref)
   })
  },
  async getNativeRevision(context,request){
   if(!object(request?.ref))fail('INVALID_INPUT')
   const {ref}=structuredClone(request)
   if(!['DataProduct','DataContract'].includes(ref.kind)||![ref.domainId,ref.id,ref.version,ref.contentHash].every(validText)||!/^[a-f0-9]{64}$/.test(ref.contentHash))fail('INVALID_INPUT')
   return invoke(context,'DATA_OWNER','SELECT workbench.get_native_revision($1::jsonb) AS payload',principal=>{
    ownerDomain(principal,ref.domainId)
    return [{kind:ref.kind,domainId:ref.domainId,id:ref.id,version:ref.version,contentHash:ref.contentHash}]
   },(payload,principal,params)=>checkNativeResponse(payload,principal,params[0]))
  },
  async prepareIssueDecision(context,r){
   validCommand(r,['demandId','issueId'])
   const {subject,subjectHash}=await decisionSnapshot(context,r.demandId,r.issueId)
   return {subject,subjectHash,authorized:false}
  },
  async saveIssueObligations(context,r){
   validCommand(r,['demandId','issueId','commandId','idempotencyKey'])
   if(!natural(r.expectedRevision))fail('INVALID_INPUT')
   try{checkEvidenceObligations({obligations:r.obligations,evidence:[],intentRevision:1})}catch{fail('INVALID_INPUT')}
   const obligations=r.obligations.map(({id,sourceId,sourceRevision,method,rule})=>({id,sourceId,sourceRevision,method,...(rule===undefined?{}:{rule})}))
   return reviewWrite(context,r,'OBLIGATIONS',{issueId:r.issueId,obligations})
  },
  async recordIssueReview(context,r){
   validCommand(r,['demandId','issueId','commandId','idempotencyKey','decisionId','subjectHash','reason'])
   if(!natural(r.expectedRevision)||!['ACCEPT','REJECT'].includes(r.choice))fail('INVALID_INPUT')
   const body={issueId:r.issueId,decisionId:r.decisionId,subjectHash:r.subjectHash,choice:r.choice,reason:r.reason}
   if(Object.hasOwn(r,'counterevidenceDispositions')){
    if(!Array.isArray(r.counterevidenceDispositions))fail('INVALID_COUNTEREVIDENCE_REVIEW')
    body.counterevidenceDispositions=structuredClone(r.counterevidenceDispositions)
   }
   const principal=structuredClone(verifyPrincipal(await authenticate(context)))
   roleFor(principal,'DATA_BP')
   const receipt=await reviewReceipt(context,r,'REVIEW',body,principal)
   if(receipt.replayed)return receipt.response
   const current=await decisionSnapshot(context,r.demandId,r.issueId,null,principal)
   if(current.subjectHash!==r.subjectHash||current.subject.aggregateRevision!==r.expectedRevision)fail('STALE_CONFIRMATION')
   const {subject}=current
   if(body.counterevidenceDispositions&&(r.choice!=='ACCEPT'||!checkCounterevidenceReview({evidence:subject.evidence,intentRevision:subject.issue.intentRevision,obligations:subject.obligationSet?.obligations??[],dispositions:body.counterevidenceDispositions}).allAddressed))fail('INVALID_COUNTEREVIDENCE_REVIEW')
   return reviewWrite(context,r,'REVIEW',body,{raw:current.raw,subject},principal)
  },
  async inspectReviewedResolution(context,r){
   validCommand(r,['demandId','issueId','decisionId'])
   return reviewEligibility(await decisionSnapshot(context,r.demandId,r.issueId,r.decisionId),r.decisionId,r.issueId)
  },
  async resolveReviewedIssue(context,r){
   validCommand(r,['demandId','issueId','decisionId','commandId','idempotencyKey'])
   if(!natural(r.expectedRevision))fail('INVALID_INPUT')
   const principal=structuredClone(verifyPrincipal(await authenticate(context)))
   roleFor(principal,'DATA_BP')
   const body={issueId:r.issueId,decisionId:r.decisionId}
   const receipt=await reviewReceipt(context,r,'RESOLVE',body,principal)
   if(receipt.replayed)return receipt.response
   const current=await decisionSnapshot(context,r.demandId,r.issueId,r.decisionId,principal)
   if(current.subject.aggregateRevision!==r.expectedRevision)fail('REVISION_CONFLICT')
   if(!reviewEligibility(current,r.decisionId,r.issueId).reviewEligible)fail('ISSUE_GATE_REQUIRED')
   if(typeof authorizeResolution!=='function')fail('CAPABILITY_UNAVAILABLE')
   if(principal.tenantId!==current.subject.tenantId||principal.actorId!==current.review.actorId)fail('FORBIDDEN')
   const reviewHash=nativeDocumentHash(current.review)
   const proof=await authorizeResolution(structuredClone({principal,decisionId:r.decisionId,subject:current.subject,subjectHash:current.subjectHash,review:current.review,reviewHash}))
   if(!proof||proof.actorId!==principal.actorId||proof.decisionId!==r.decisionId||proof.subjectHash!==current.subjectHash||proof.reviewHash!==reviewHash||proof.humanConfirmed!==true||proof.sourcesCurrent!==true||!validText(proof.authorizationId))fail('FORBIDDEN')
   return reviewWrite(context,r,'RESOLVE',body,{raw:current.raw,review:current.review,subjectHash:current.subjectHash,reviewHash,authorizationId:proof.authorizationId},principal)
  },
  async getIssueReview(context,r){
   validCommand(r,['demandId','decisionId'])
   return invoke(context,'DATA_BP','SELECT workbench.get_issue_review($1,$2) AS payload',[r.demandId,r.decisionId])
  },
  async submitDemand(hostContext,request) {
   validCommand(request,['demandId','title','commandId','idempotencyKey'])
   if(!object(request.intake)||!validText(request.intake.message)
     ||!Array.isArray(request.intake.attachments)||!Array.isArray(request.intake.sourceRefs))fail('INVALID_INTAKE')
   return invoke(hostContext,'BUSINESS',
    'SELECT workbench.submit_demand($1,$2,$3,$4,$5,$6::jsonb) AS payload',
    [request.demandId,request.title,request.projectId??null,request.commandId,request.idempotencyKey,request.intake])
  },
  async advanceDemand(hostContext,request) {
   validCommand(request,['demandId','next','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP',
    'SELECT workbench.advance_demand($1,$2,$3,$4,$5) AS payload',
    [request.demandId,request.next,request.expectedRevision,request.commandId,request.idempotencyKey])
  },
  async openAnalysisReview(hostContext,request) {
   validCommand(request,['demandId','analysisId','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision)||!object(request.analysis)
     ||!Array.isArray(request.questions)||request.questions.length===0)fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP',
    'SELECT workbench.open_analysis_review($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7) AS payload',
    [request.demandId,request.analysisId,request.expectedRevision,request.analysis,
     request.questions,request.commandId,request.idempotencyKey])
  },
  async verifyIssueEvidence(hostContext,request,signal){
   signal?.throwIfAborted()
   validCommand(request,['demandId','issueId','evidenceId','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision)||!object(request.candidate))fail('INVALID_INPUT')
   const r=structuredClone(request)
   const principal=structuredClone(verifyPrincipal(await authenticate(hostContext)))
   roleFor(principal,'DATA_BP')
   const body={issueId:r.issueId,evidenceId:r.evidenceId,candidate:r.candidate}
   const params=[r.demandId,r.expectedRevision,r.commandId,r.idempotencyKey,body]
   const checkEvidence=(payload,expected)=> {
    if(payload.tenantId!==principal.tenantId||payload.demandId!==r.demandId||payload.issueId!==r.issueId||payload.evidenceId!==r.evidenceId||payload.authorized!==false||!natural(payload.intentRevision)||payload.assurance!=='INDEPENDENT_CHECK'||!['PASS','FAIL'].includes(payload.outcome)||payload.sourceId!==r.candidate.sourceId||payload.revision!==r.candidate.revision||payload.rule!==r.candidate.rule)fail('INVALID_DB_RESPONSE')
    if(expected&&nativeDocumentHash(payload)!==nativeDocumentHash(expected))fail('INVALID_DB_RESPONSE')
   }
   const prepared=await invoke(hostContext,'DATA_BP','SELECT workbench.prepare_issue_evidence($1,$2,$3,$4,$5::jsonb) AS payload',params,p=>{
    if(p.replayed===true)checkEvidence(p.evidence??{})
    else if(p.replayed!==false||!natural(p.intentRevision))fail('INVALID_DB_RESPONSE')
   },principal)
   signal?.throwIfAborted()
   if(prepared.replayed)return prepared.evidence
   if(typeof verifier!=='function')fail('CAPABILITY_UNAVAILABLE')
   const evidence=await verifyCandidate({candidate:r.candidate,principal:structuredClone(principal),demandId:r.demandId,verifier,signal})
   signal?.throwIfAborted()
   const expected={...evidence,evidenceId:r.evidenceId,issueId:r.issueId,intentRevision:prepared.intentRevision,authorized:false}
   return invoke(hostContext,'DATA_BP','SELECT workbench.record_issue_evidence($1,$2,$3,$4,$5::jsonb,$6::jsonb) AS payload',[...params,evidence],p=>checkEvidence(p,expected),principal)
  },
  async listIssueEvidence(hostContext,request){
   validCommand(request,['demandId','issueId'])
   const payload=await invoke(hostContext,'DATA_BP','SELECT workbench.list_issue_evidence($1,$2) AS payload',[request.demandId,request.issueId],p=>{if(!Array.isArray(p.evidence))fail('INVALID_DB_RESPONSE')})
   return payload.evidence
  },
  async reportIssueDraft(hostContext,request){
   validCommand(request,['demandId','issueId','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision)||!natural(request.intentRevision)||!validText(request.intentHash)||!validText(request.question))fail('INVALID_ISSUE_DRAFT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.write_issue_draft($1,$2,$3,$4,$5,$6::jsonb) AS payload',
    [request.demandId,request.expectedRevision,request.commandId,request.idempotencyKey,'REPORT',{issueId:request.issueId,question:request.question,intentRevision:request.intentRevision,intentHash:request.intentHash}])
  },
  async advanceIssue(hostContext,request){
   validCommand(request,['demandId','issueId','commandId','idempotencyKey','next','reason'])
   if(!natural(request.expectedRevision)||!natural(request.expectedIssueRevision))fail('INVALID_INPUT')
   if(['RESOLVED','DEFERRED','NOT_APPLICABLE','WAITING_DECISION'].includes(request.next))fail('ISSUE_GATE_REQUIRED')
   if(!['INVESTIGATING','VERIFYING'].includes(request.next))fail('INVALID_TRANSITION')
   return invoke(hostContext,'DATA_BP','SELECT workbench.write_issue_draft($1,$2,$3,$4,$5,$6::jsonb) AS payload',
    [request.demandId,request.expectedRevision,request.commandId,request.idempotencyKey,'ADVANCE',{issueId:request.issueId,next:request.next,expectedIssueRevision:request.expectedIssueRevision,reason:request.reason}])
  },
  async listIssueDrafts(hostContext,request){
   validCommand(request,['demandId'])
   const payload=await invoke(hostContext,'DATA_BP','SELECT workbench.list_issue_drafts($1) AS payload',[request.demandId],x=>{if(!Array.isArray(x.issues))fail('INVALID_DB_RESPONSE')})
   return payload.issues
  },
  async saveDomainArtifact(hostContext,request){
   validCommand(request,['demandId','commandId','idempotencyKey','kind'])
   if(!natural(request.expectedRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.save_domain_artifact($1,$2,$3,$4,$5,$6::jsonb,$7) AS payload',principal=>{
    let document
    try{document=validateDomainArtifact(request.kind,request.document,{tenantId:principal.tenantId,demandId:request.demandId})}catch{fail('INVALID_DOMAIN_ARTIFACT')}
    return [request.demandId,request.expectedRevision,request.commandId,request.idempotencyKey,request.kind,document,nativeDocumentHash(document)]
   },(payload,principal,params)=>validateArtifactResponse(payload,principal,params[0],params[4],params[5].id,params[5].revision,params[6]))
  },
  async getDomainArtifact(hostContext,request){
   validCommand(request,['demandId','kind','id'])
   if(!natural(request.revision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.get_domain_artifact($1,$2,$3,$4) AS payload',[request.demandId,request.kind,request.id,request.revision],
    (payload,principal,params)=>validateArtifactResponse(payload,principal,...params))
  },
  async saveIntentDraft(hostContext,request){
   validCommand(request,['demandId','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision)||!object(request.intent)||!validText(request.intent.goal)||!Array.isArray(request.intent.consumptionRequirements)||!request.intent.consumptionRequirements.length||!request.intent.consumptionRequirements.every(x=>object(x)&&validText(x.scenario)))fail('INVALID_INTENT_DRAFT')
   const intent={goal:request.intent.goal,consumptionRequirements:request.intent.consumptionRequirements.map(x=>({scenario:x.scenario}))}
   return invoke(hostContext,'DATA_BP','SELECT workbench.save_intent_draft($1,$2,$3,$4,$5::jsonb) AS payload',
    [request.demandId,request.expectedRevision,request.commandId,request.idempotencyKey,intent])
  },
  async saveAgreementDraft(hostContext,request){
   validCommand(request,['demandId','commandId','idempotencyKey','intentHash'])
   if(!natural(request.expectedRevision)||!natural(request.intentRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.save_agreement_draft($1,$2,$3,$4,$5::jsonb) AS payload',principal=>{
    let packages
    try{packages=deriveDraftPackages(request.components)}catch{fail('INVALID_COMPONENTS')}
    const components=request.components.some(isV11Component)?structuredClone(request.components):request.components.map(({id,type,action,workScope,specification})=>({id,type,action,workScope,specification:structuredClone(specification)}))
    let nativeContracts
    if(Object.hasOwn(request,'nativeContracts')){
     try{nativeContracts=validateNativeContracts(request.nativeContracts,components,principal.tenantId)}catch{fail('INVALID_NATIVE_CONTRACTS')}
    }
    let formalAgreement
    if(Object.hasOwn(request,'formalAgreement')){
     try{formalAgreement=validateFormalAgreement(request.formalAgreement,{tenantId:principal.tenantId,demandId:request.demandId,revision:request.formalAgreement?.revision,components})}catch{fail('INVALID_FORMAL_AGREEMENT')}
     if(formalAgreement.intentRef.revision!==request.intentRevision)fail('STALE_INTENT')
    }
    return [request.demandId,request.expectedRevision,request.commandId,request.idempotencyKey,{intentRevision:request.intentRevision,intentHash:request.intentHash,components,packages,...(nativeContracts?{nativeContracts}:{}),...(formalAgreement?{formalAgreement}:{})}]
   })
  },
  async getAgreementDraft(hostContext,request){
   validCommand(request,['demandId'])
   if(!natural(request.revision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.get_requirement_draft($1,$2,$3) AS payload',[request.demandId,'AgreementDraft',request.revision])
  },
  async getIntentDraft(hostContext,request){
   validCommand(request,['demandId'])
   if(!natural(request.revision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP','SELECT workbench.get_requirement_draft($1,$2,$3) AS payload',[request.demandId,'IntentDraft',request.revision])
  },
  async answerCollaboration(hostContext,request) {
   validCommand(request,['requestId','subjectHash','answer','commandId','idempotencyKey'])
   if(!natural(request.subjectRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'ANSWER',
    'SELECT workbench.answer_collaboration($1,$2,$3,$4,$5,$6) AS payload',
    [request.requestId,request.subjectRevision,request.subjectHash,request.answer,
     request.commandId,request.idempotencyKey])
  },
 }
}
