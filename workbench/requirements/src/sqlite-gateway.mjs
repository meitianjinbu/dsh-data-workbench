/** Trusted host entry, not a model tool or an identity provider. */
import { createSqliteDemandStore } from './sqlite-commands.mjs'
import { ReviewGatewayError } from './review-gateway.mjs'
import {executeContractQuality} from './contract-execution.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
import {admitOriginals,readOriginal} from './original-attachment.mjs'
import {readIntakeFragment} from './source-provenance.mjs'
import {prepareLocalIntake,projectLocalIntake,loadLocalIntakeMaterial} from './local-source-material.mjs'

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim().length > 0
const fail = code => { throw new ReviewGatewayError(code) }

export function createSqliteReviewGateway({ path, authenticate, verifier, authorizeResolution, authorizeBaseline, authorizeHandoff, verifyConsumption, assessImpact, authorizeRepair, authorizeFulfillment, authorizeProductMetadata, authorizeCandidateMetadata, authorizeProductChange, authorizeNativeRelease, authorizeReservedNativeRelease, authorizeNativeChangeCancellation, resolveQualitySource, executeQualityRule, loadSourceMaterial, authorizeNativeProposalReview, authorizeNativeProposalApproval, resolveResponsibility, authorizeResponsibilityReview, attachments, extractOriginal, verifyOriginal } = {}) {
  if (typeof authenticate !== 'function') fail('ADAPTER_REQUIRED')
  const store = createSqliteDemandStore(path)
  async function identity(context, role) {
    const p = await authenticate(context)
    if (!object(p) || !text(p.tenantId) || !text(p.actorId) ||
        !Array.isArray(p.roles) || !p.roles.length || !p.roles.every(text)) fail('UNAUTHENTICATED')
    if (role && !p.roles.includes(role)) fail('FORBIDDEN')
    return { tenantId: p.tenantId, actorId: p.actorId, roles: [...p.roles], ...(p.projectIds === undefined ? {} : {projectIds: structuredClone(p.projectIds)}), ...(p.domainIds === undefined ? {} : {domainIds: structuredClone(p.domainIds)}) }
  }
  function requestFields(request, fields) {
    if (!object(request) || !fields.every(field => text(request[field]))) fail('INVALID_INPUT')
  }
  function envelope(request, payload) {
    return { commandId: request.commandId, idempotencyKey: request.idempotencyKey,
      demandId: request.demandId, payload }
  }
  async function readFragment(p,r,signal){
    signal?.throwIfAborted()
    const d=store.get(p,r.demandId)
    if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
    const intake=store.getInitialIntake(p,r.demandId)
    const result=await readIntakeFragment({principal:p,demandId:r.demandId,intake,request:r,load:args=>loadLocalIntakeMaterial(args,intake,loadSourceMaterial),signal})
    if(store.get(p,r.demandId).bpId!==p.actorId)fail('FORBIDDEN')
    return result
  }
  async function original(p,r,signal){
    const d=store.get(p,r.demandId)
    if(!p.roles.includes('DATA_BP')||d.bpId!==p.actorId)fail('FORBIDDEN')
    return readOriginal({intake:store.getInitialIntake(p,r.demandId),request:r,attachments,signal})
  }
  return {
    async readDemandOriginal(context,request,signal){
      requestFields(request,['demandId','sourceId','version','locator'])
      const p=await identity(context,'DATA_BP'),r=structuredClone(request)
      const material=await original(p,r,signal)
      if(typeof extractOriginal!=='function')fail('CAPABILITY_UNAVAILABLE')
      const result=await extractOriginal({...material,principal:p,demandId:r.demandId,signal})
      signal?.throwIfAborted()
      if(store.get(p,r.demandId).bpId!==p.actorId)fail('FORBIDDEN')
      if(result?.locator!==material.locator||result.contentHash!==material.ref.contentHash||!text(result.method)||typeof result.text!=='string'||result.text.length>8192)fail('INVALID_SOURCE_EXTRACTION')
      return {sourceId:r.sourceId,version:r.version,locator:material.locator,contentHash:material.ref.contentHash,text:result.text,method:result.method,assurance:'RETRIEVED_NOT_VERIFIED',authorized:false}
    },
    async saveNativeProposal(context,request,signal){
      requestFields(request,['demandId','proposalId','domainId','commandId','idempotencyKey','intentHash'])
      const r=structuredClone(request)
      const p=await identity(context,'DATA_BP')
      signal?.throwIfAborted()
      return store.saveNativeProposal(p,r)
    },
    async getNativeProposal(context,request,signal){
      requestFields(request,['demandId','proposalId'])
      const r=structuredClone(request)
      const p=await identity(context)
      signal?.throwIfAborted()
      return store.getNativeProposal(p,r)
    },
    // Human review and registration are host-only capabilities.
    async reviewNativeProposal(context,request){
      requestFields(request,['demandId','proposalId','subjectHash','commandId','idempotencyKey'])
      const r=structuredClone(request)
      return store.reviewNativeProposal(await identity(context,'DATA_BP'),r,authorizeNativeProposalReview)
    },
    async approveNativeProposal(context,request){
      requestFields(request,['demandId','proposalId','subjectHash','reviewHash','commandId','idempotencyKey'])
      const r=structuredClone(request)
      return store.approveNativeProposal(await identity(context,'DATA_OWNER'),r,authorizeNativeProposalApproval)
    },
    async readDemandSourceFragment(context,request,signal){
      requestFields(request,['demandId','sourceId','version'])
      const r=structuredClone(request)
      return readFragment(await identity(context,'DATA_BP'),r,signal)
    },
    // Domain-owner host API only. Never add these to the native Agent adapter.
    async registerNativeRevision(context,request){
      requestFields(request,['domainId'])
      if(!object(request.document))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.registerNativeRevision(await identity(context,'DATA_OWNER'),{domainId:r.domainId,document:r.document})
    },
    async getNativeRevision(context,request){
      if(!object(request?.ref))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.getNativeRevision(await identity(context,'DATA_OWNER'),r.ref)
    },
    // All SQL execution stays outside the SQLite write transaction. The source
    // resolver is a trusted synchronous snapshot lookup, never model input.
    async executeNativeReleaseQuality(context,request,signal){
      if(!object(request?.productRef))fail('INVALID_INPUT')
      const raw=structuredClone(request)
      const r={productRef:raw.productRef,...(raw.demandId===undefined?{}:{demandId:raw.demandId}),...(raw.agreementHash===undefined?{}:{agreementHash:raw.agreementHash})}
      const p=await identity(context,'DATA_OWNER')
      if(typeof executeQualityRule!=='function'||typeof resolveQualitySource!=='function')fail('CAPABILITY_UNAVAILABLE')
      signal?.throwIfAborted()
      const prepared=store.prepareNativeQuality(p,r,resolveQualitySource)
      const results=[]
      for(const {portId,plan} of prepared.plans){
        const evidence=await executeContractQuality(plan,(execution,abortSignal)=>executeQualityRule({...execution,principal:structuredClone(p),productRef:structuredClone(prepared.productRef),portId,subjectHash:prepared.subjectHash},abortSignal),{signal})
        results.push({portId,evidence})
      }
      signal?.throwIfAborted()
      const status=results.some(x=>x.evidence.status==='ERROR')?'ERROR':results.some(x=>x.evidence.status==='FAIL')?'FAIL':'PASS'
      const batch={version:1,tenantId:p.tenantId,productRef:prepared.productRef,subjectHash:prepared.subjectHash,executionHash:prepared.executionHash,results,status,authorized:false}
      return store.recordNativeQuality(p,r,{...batch,batchHash:nativeDocumentHash(batch)},resolveQualitySource)
    },
    async getNativeQualityEvidence(context,request){
      requestFields(request,['batchHash'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.getNativeQualityEvidence(await identity(context,'DATA_OWNER'),{productRef:r.productRef,batchHash:r.batchHash})
    },
    async prepareNativeRelease(context,request){
      if(!object(request?.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.prepareNativeRelease(await identity(context,'DATA_OWNER'),{productRef:r.productRef})
    },
    async publishNativeRelease(context,request){
      requestFields(request,['subjectHash'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.publishNativeRelease(await identity(context,'DATA_OWNER'),{productRef:r.productRef,subjectHash:r.subjectHash},authorizeNativeRelease,{required:true,resolveSource:resolveQualitySource})
    },
    async prepareNativeChangeCancellation(context,request){
      requestFields(request,['demandId','agreementHash','reason'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.prepareNativeChangeCancellation(await identity(context,'DATA_OWNER'),{productRef:r.productRef,demandId:r.demandId,agreementHash:r.agreementHash,reason:r.reason})
    },
    async cancelNativeChange(context,request){
      requestFields(request,['demandId','agreementHash','reason','subjectHash'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.cancelNativeChange(await identity(context,'DATA_OWNER'),{productRef:r.productRef,demandId:r.demandId,agreementHash:r.agreementHash,reason:r.reason,subjectHash:r.subjectHash},authorizeNativeChangeCancellation)
    },
    async prepareReservedNativeRelease(context,request){
      requestFields(request,['demandId','agreementHash'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.prepareReservedNativeRelease(await identity(context,'DATA_OWNER'),{productRef:r.productRef,demandId:r.demandId,agreementHash:r.agreementHash})
    },
    async publishReservedNativeRelease(context,request){
      requestFields(request,['demandId','agreementHash','subjectHash'])
      if(!object(request.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.publishReservedNativeRelease(await identity(context,'DATA_OWNER'),{productRef:r.productRef,demandId:r.demandId,agreementHash:r.agreementHash,subjectHash:r.subjectHash},authorizeReservedNativeRelease,{required:true,resolveSource:resolveQualitySource})
    },
    async getNativeRelease(context,request){
      if(!object(request?.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.getNativeRelease(await identity(context,'DATA_OWNER'),r.productRef)
    },
    async getNativeActiveHead(context,request){
      if(!object(request?.productRef))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.getNativeActiveHead(await identity(context,'DATA_OWNER'),r.productRef)
    },
    // Project-scoped metadata only. Host policy is injected, never supplied by AI.
    async discoverDemandProductCandidates(context,request){
      requestFields(request,['demandId'])
      const r=structuredClone(request),p=await identity(context,'DATA_BP')
      const d=store.get(p,r.demandId)
      if(d.bpId!==p.actorId)fail('FORBIDDEN')
      return store.discoverNativeProductCandidates(p,{projectId:d.projectId,demandId:d.demandId,query:r.query,limit:r.limit},authorizeCandidateMetadata,authorizeProductMetadata)
    },
    async discoverDemandProducts(context,request){
      requestFields(request,['demandId'])
      const r=structuredClone(request),p=await identity(context,'DATA_BP')
      const d=store.get(p,r.demandId)
      if(d.bpId!==p.actorId)fail('FORBIDDEN')
      return store.discoverNativeProducts(p,{projectId:d.projectId,query:r.query,limit:r.limit},authorizeProductMetadata)
    },
    async resolveDemandProductPort(context,request){
      requestFields(request,['demandId','portId','releaseHash'])
      const r=structuredClone(request),p=await identity(context,'DATA_BP')
      const d=store.get(p,r.demandId)
      if(d.bpId!==p.actorId)fail('FORBIDDEN')
      return store.resolvePublishedPort(p,{projectId:d.projectId,productRef:r.productRef,portId:r.portId,releaseHash:r.releaseHash},authorizeProductMetadata)
    },
    async discoverNativeProducts(context,request){
      requestFields(request,['projectId'])
      const r=structuredClone(request)
      return store.discoverNativeProducts(await identity(context,'DATA_BP'),{projectId:r.projectId,query:r.query,limit:r.limit},authorizeProductMetadata)
    },
    async resolvePublishedPort(context,request){
      requestFields(request,['projectId','portId','releaseHash'])
      const r=structuredClone(request)
      return store.resolvePublishedPort(await identity(context,'DATA_BP'),{projectId:r.projectId,productRef:r.productRef,portId:r.portId,releaseHash:r.releaseHash},authorizeProductMetadata)
    },
    async submitDemand(context, request) {
      requestFields(request, ['demandId','title','commandId','idempotencyKey'])
      if (!object(request.intake) || !text(request.intake.message) ||
          !Array.isArray(request.intake.sourceRefs) || !Array.isArray(request.intake.attachments)) fail('INVALID_INTAKE')
      const p=await identity(context,'BUSINESS')
      if(request.originals!==undefined&&!p.projectIds?.includes(request.projectId))fail('FORBIDDEN')
      const intake=await admitOriginals(prepareLocalIntake(request.intake,request.materials),request.originals,attachments)
      const command=envelope(request,{title:request.title,projectId:request.projectId??null,intake})
      return store.submit(p,command)
    },
    async advanceDemand(context, request) {
      requestFields(request, ['demandId','next','commandId','idempotencyKey'])
      if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 1) fail('INVALID_INPUT')
      const command = { ...envelope(request,{ next: request.next }), expectedRevision: request.expectedRevision }
      return store.advance(await identity(context,'DATA_BP'), command)
    },
    async listNativeProposalTasks(context,request={}) {
      return store.listNativeProposalTasks(await identity(context),structuredClone(request))
    },
    async listCollaborationTasks(context,request={}) {
      return store.listCollaborationTasks(await identity(context),structuredClone(request))
    },
    async listDemandTasks(context,request={}) {
      return store.listDemandTasks(await identity(context),structuredClone(request))
    },
    async getDemand(context, request) {
      requestFields(request,['demandId'])
      const id = request.demandId
      return store.get(await identity(context),id)
    },
    async bindDemandSession(context,request) {
      requestFields(request,['demandId','sessionId'])
      return store.bindDemandSession(await identity(context,'DATA_BP'),request.demandId,request.sessionId)
    },
    async getDemandSession(context,request) {
      requestFields(request,['demandId'])
      return store.getDemandSession(await identity(context,'DATA_BP'),request.demandId)
    },
    async discoverPendingResumeDemands(context,request={}){
      return store.discoverPendingResumeDemands(await identity(context,'DATA_BP'),request.limit)
    },
    async pendingResumeEvents(context,request) {
      requestFields(request,['demandId'])
      return store.pendingResumeEvents(await identity(context,'DATA_BP'),request.demandId,request.limit)
    },
    async acknowledgeResume(context,request) {
      requestFields(request,['demandId','eventId','sessionId'])
      return store.acknowledgeResume(await identity(context,'DATA_BP'),request.demandId,request.eventId,request.sessionId)
    },
    // Full baseline contains professional evidence snapshots; restrict to assigned BP.
    async getAgreementBaseline(context,request) {
      requestFields(request,['demandId'])
      return store.getAgreementBaseline(await identity(context,'DATA_BP'),request.demandId)
    },
    async getAgreementDraft(context,request) {
      requestFields(request,['demandId'])
      if(!Number.isInteger(request.revision)||request.revision<1)fail('INVALID_INPUT')
      return store.getAgreementDraft(await identity(context,'DATA_BP'),request.demandId,request.revision)
    },
    async loadDemandState(context,request) {
      requestFields(request,['demandId'])
      return store.loadDemandState(await identity(context),request.demandId)
    },
    async getInitialIntake(context, request) {
      requestFields(request,['demandId'])
      const id = request.demandId
      return projectLocalIntake(store.getInitialIntake(await identity(context),id))
    },
    async fulfillDemand(context,request){
      requestFields(request,['demandId','agreementHash','commandId','idempotencyKey'])
      const {demandId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision}=request
      if(![expectedRevision,verificationRevision].every(n=>Number.isSafeInteger(n)&&n>0))fail('INVALID_INPUT')
      return store.fulfillDemand(await identity(context,'DATA_BP'),{demandId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision},authorizeFulfillment)
    },
    async getFulfillment(context,request){
      requestFields(request,['demandId'])
      const {demandId}=request
      return store.getFulfillment(await identity(context),demandId)
    },
    async prepareHandoffComponent(context,request){
      requestFields(request,["demandId","componentId","agreementHash"])
      const r=structuredClone(request)
      if(!["expectedRevision"].every(k=>Number.isSafeInteger(r[k])&&r[k]>0))fail('INVALID_INPUT')
      return store.prepareHandoffComponent(await identity(context,'DATA_BP'),r)
    },
    async prepareRehandoffComponent(context,request){
      requestFields(request,["demandId","componentId","agreementHash"])
      const r=structuredClone(request)
      if(!["expectedRevision","verificationRevision"].every(k=>Number.isSafeInteger(r[k])&&r[k]>0))fail('INVALID_INPUT')
      return store.prepareRehandoffComponent(await identity(context,'DATA_BP'),r)
    },
    async prepareFulfillment(context,request){
      requestFields(request,["demandId","agreementHash"])
      const r=structuredClone(request)
      if(!["expectedRevision","verificationRevision"].every(k=>Number.isSafeInteger(r[k])&&r[k]>0))fail('INVALID_INPUT')
      return store.prepareFulfillment(await identity(context,'DATA_BP'),r)
    },
    async prepareReviewedResolution(context,request){
      requestFields(request,["demandId","issueId","decisionId"])
      const r=structuredClone(request)
      if(!["expectedRevision"].every(k=>Number.isSafeInteger(r[k])&&r[k]>0))fail('INVALID_INPUT')
      return store.prepareReviewedResolution(await identity(context,'DATA_BP'),r)
    },
    async prepareResponsibilityReview(context,request){
      requestFields(request,['demandId','componentId','agreementHash','eventRef','decision','reason'])
      if(!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)fail('INVALID_INPUT')
      return store.prepareResponsibilityReview(await identity(context,'DATA_OWNER'),structuredClone(request),resolveResponsibility)
    },
    async recordResponsibilityReview(context,request){
      requestFields(request,['demandId','componentId','agreementHash','eventRef','decision','reason','subjectHash','commandId','idempotencyKey'])
      if(!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)fail('INVALID_INPUT')
      return store.recordResponsibilityReview(await identity(context,'DATA_OWNER'),structuredClone(request),resolveResponsibility,authorizeResponsibilityReview)
    },
    async getDeliveryWork(context,request){
      requestFields(request,['demandId'])
      return store.getDeliveryWork(await identity(context,'DATA_BP'),request.demandId)
    },
    async getComponentState(context,request){
      requestFields(request,['demandId'])
      const {demandId}=request
      return store.getComponentState(await identity(context,'DATA_BP'),demandId)
    },
    async rehandoffComponent(context,request){
      requestFields(request,['demandId','componentId','agreementHash','commandId','idempotencyKey'])
      const {demandId,componentId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision}=request
      if(![expectedRevision,verificationRevision].every(n=>Number.isSafeInteger(n)&&n>0))fail('INVALID_INPUT')
      return store.rehandoffComponent(await identity(context,'DATA_BP'),{demandId,componentId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision},authorizeRepair)
    },
    async invalidateComponents(context,request){
      requestFields(request,['demandId','agreementHash','commandId','idempotencyKey'])
      const {demandId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision}=request
      if(![expectedRevision,verificationRevision].every(n=>Number.isSafeInteger(n)&&n>0))fail('INVALID_INPUT')
      return store.invalidateComponents(await identity(context,'DATA_BP'),{demandId,agreementHash,commandId,idempotencyKey,expectedRevision,verificationRevision},assessImpact)
    },
    async listComponentInvalidations(context,request){
      requestFields(request,['demandId'])
      const {demandId}=request
      return store.listComponentInvalidations(await identity(context,'DATA_BP'),demandId)
    },
    async recordConsumptionVerification(context,request){
      requestFields(request,['demandId','agreementHash','commandId','idempotencyKey'])
      const {demandId,agreementHash,commandId,idempotencyKey,expectedRevision}=request
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('INVALID_INPUT')
      return store.recordConsumptionVerification(await identity(context,'DATA_BP'),{demandId,agreementHash,commandId,idempotencyKey,expectedRevision},verifyConsumption)
    },
    async listConsumptionVerifications(context,request){
      requestFields(request,['demandId'])
      const {demandId}=request
      return store.listConsumptionVerifications(await identity(context,'DATA_BP'),demandId)
    },
    async handoffComponent(context,request){
      requestFields(request,['demandId','componentId','agreementHash','commandId','idempotencyKey'])
      const {demandId,componentId,agreementHash,commandId,idempotencyKey,expectedRevision}=request
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('INVALID_INPUT')
      return store.handoffComponent(await identity(context,'DATA_BP'),{demandId,componentId,agreementHash,commandId,idempotencyKey,expectedRevision},authorizeHandoff)
    },
    async listComponentHandoffs(context,request){
      requestFields(request,['demandId'])
      const {demandId}=request
      return store.listComponentHandoffs(await identity(context,'DATA_BP'),demandId)
    },
    async saveDomainArtifact(context,request){
      requestFields(request,['demandId','commandId','idempotencyKey','kind'])
      return store.saveDomainArtifact(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async getDomainArtifact(context,request){
      requestFields(request,['demandId','kind','id'])
      if(!Number.isSafeInteger(request.revision)||request.revision<1)fail('INVALID_INPUT')
      return store.getDomainArtifact(await identity(context,'DATA_BP'),{demandId:request.demandId,kind:request.kind,id:request.id,revision:request.revision})
    },
    async saveAgreementDraft(context,request){
      requestFields(request,['demandId','commandId','idempotencyKey','intentHash'])
      const command=structuredClone(request)
      return store.saveAgreementDraft(await identity(context,'DATA_BP'),command,authorizeProductMetadata,authorizeProductChange)
    },
    async prepareAgreementBaseline(context,request){
      requestFields(request,['demandId'])
      const {demandId,draftRevision}=request
      return store.prepareAgreementBaseline(await identity(context,'DATA_BP'),demandId,draftRevision,authorizeProductMetadata,authorizeProductChange)
    },
    async baselineAgreement(context,request){
      requestFields(request,['demandId','commandId','idempotencyKey','subjectHash'])
      const {demandId,commandId,idempotencyKey,subjectHash,draftRevision,expectedRevision}=request
      if(![draftRevision,expectedRevision].every(n=>Number.isSafeInteger(n)&&n>0))fail('INVALID_INPUT')
      return store.baselineAgreement(await identity(context,'DATA_BP'),{demandId,commandId,idempotencyKey,subjectHash,draftRevision,expectedRevision},authorizeBaseline,authorizeProductMetadata,authorizeProductChange)
    },
    async saveIntentDraft(context,request) {
      requestFields(request,['demandId','commandId','idempotencyKey'])
      return store.saveIntentDraft(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async getIntentDraft(context,request) {
      requestFields(request,['demandId'])
      if(!Number.isSafeInteger(request.revision)||request.revision<1)fail('INVALID_INPUT')
      return store.getIntentDraft(await identity(context),request.demandId,request.revision)
    },
    async reportIssueDraft(context,request) {
      requestFields(request,['demandId','issueId','commandId','idempotencyKey'])
      return store.reportIssueDraft(await identity(context,'DATA_BP'),structuredClone(request))
    },
    // Host-only review API; never register as a model tool.
    async recordIssueReview(context,request){
      requestFields(request,['demandId','issueId','decisionId','commandId','idempotencyKey','subjectHash','reason','choice'])
      return store.recordIssueReview(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async getIssueReview(context,request){
      requestFields(request,['demandId','decisionId'])
      return store.getIssueReview(await identity(context,'DATA_BP'),request.demandId,request.decisionId)
    },
    async saveIssueObligations(context,request){
      requestFields(request,['demandId','issueId','commandId','idempotencyKey'])
      return store.saveIssueObligations(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async prepareIssueDecision(context,request){
      requestFields(request,['demandId','issueId'])
      return store.prepareIssueDecision(await identity(context,'DATA_BP'),request.demandId,request.issueId)
    },
    async inspectIssueResolution(context,request){
      requestFields(request,['demandId','issueId'])
      return store.inspectIssueResolution(await identity(context,'DATA_BP'),request.demandId,request.issueId)
    },
    async inspectReviewedResolution(context,request){
      requestFields(request,['demandId','issueId','decisionId'])
      const {demandId,issueId,decisionId}=request
      return store.inspectReviewedResolution(await identity(context,'DATA_BP'),demandId,issueId,decisionId)
    },
    // Authorization provider is injected by the trusted host, never by the request.
    async resolveReviewedIssue(context,request){
      requestFields(request,['demandId','issueId','decisionId','commandId','idempotencyKey'])
      if(!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)fail('INVALID_INPUT')
      const {demandId,issueId,decisionId,commandId,idempotencyKey,expectedRevision}=request
      const p=await identity(context,'DATA_BP')
      if(typeof authorizeResolution!=='function')fail('CAPABILITY_UNAVAILABLE')
      return store.resolveReviewedIssue(p,{demandId,issueId,decisionId,commandId,idempotencyKey,expectedRevision},authorizeResolution)
    },
    async advanceIssue(context,request) {
      requestFields(request,['demandId','issueId','commandId','idempotencyKey','next','reason'])
      return store.advanceIssue(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async listIssueDrafts(context,request) {
      requestFields(request,['demandId'])
      return store.listIssueDrafts(await identity(context),request.demandId)
    },
    async verifyIssueEvidence(context,request,signal) {
      const p=await identity(context,'DATA_BP')
      requestFields(request,['demandId','issueId','evidenceId','commandId','idempotencyKey'])
      const r=structuredClone(request)
      let rule
      try{rule=JSON.parse(r.candidate?.rule??'null')}catch{}
      const exact=rule?.type==='INTAKE_EXACT_QUOTE'
      const originalQuote=rule?.type==='INTAKE_ORIGINAL_QUOTE'
      if(!exact&&!originalQuote&&typeof verifier!=='function')fail('CAPABILITY_UNAVAILABLE')
      const selected=exact?async({candidate,principal,demandId,signal})=>{
        if(typeof candidate.rule!=='string'||candidate.rule.length>32768||!text(rule.version)||rule.version!==String(candidate.revision)||!text(rule.quote)||rule.quote.length>8192||!/^[a-f0-9]{64}$/.test(rule.contentHash??''))fail('INVALID_CANDIDATE')
        const match=/^utf16:(\d+):(\d+)$/.exec(candidate.locator)
        if(!match)fail('INVALID_SOURCE_RANGE')
        const fragment=await readFragment(principal,{demandId,sourceId:candidate.sourceId,version:rule.version,start:Number(match[1]),end:Number(match[2])},signal)
        if(fragment.contentHash!==rule.contentHash)fail('SOURCE_HASH_MISMATCH')
        return {access:'ALLOW',sourceId:candidate.sourceId,revision:candidate.revision,independent:true,method:'INTAKE_EXACT_QUOTE',locator:fragment.locator,rule:candidate.rule,outcome:fragment.text===rule.quote?'PASS':'FAIL'}
      }:originalQuote?async({candidate,principal,demandId,signal})=>{
        if(typeof verifyOriginal!=='function')fail('CAPABILITY_UNAVAILABLE')
        if(rule.version!==String(candidate.revision)||!text(rule.quote)||rule.quote.length>8192||!/^[a-f0-9]{64}$/.test(rule.contentHash??''))fail('INVALID_CANDIDATE')
        const material=await original(principal,{demandId,sourceId:candidate.sourceId,version:rule.version,locator:candidate.locator},signal)
        if(material.ref.contentHash!==rule.contentHash)fail('SOURCE_HASH_MISMATCH')
        const result=await verifyOriginal({...material,principal,demandId,quote:rule.quote,signal})
        signal?.throwIfAborted()
        if(store.get(principal,demandId).bpId!==principal.actorId)fail('FORBIDDEN')
        if(result?.independent!==true||result.contentHash!==rule.contentHash||result.locator!==candidate.locator||!text(result.method)||!['PASS','FAIL'].includes(result.outcome))fail('UNVERIFIED_SOURCE')
        return {access:'ALLOW',sourceId:candidate.sourceId,revision:candidate.revision,independent:true,method:result.method,locator:result.locator,rule:candidate.rule,outcome:result.outcome}
      }:verifier
      return store.verifyIssueEvidence(p,r,selected,signal)
    },
    async listIssueEvidence(context,request) {
      requestFields(request,['demandId','issueId'])
      return store.listIssueEvidence(await identity(context),request.demandId,request.issueId)
    },
    async requestIssueCollaboration(context,request) {
      requestFields(request,['demandId','issueId','requestId','commandId','idempotencyKey','reason'])
      return store.requestIssueCollaboration(await identity(context,'DATA_BP'),structuredClone(request))
    },
    async openAnalysisReview(context,request) {
      const p=await identity(context,'DATA_BP')
      requestFields(request,['demandId','analysisId','commandId','idempotencyKey'])
      return store.openAnalysisReview(p,structuredClone(request))
    },
    async getCollaboration(context,request) {
      requestFields(request,['requestId'])
      return store.getCollaboration(await identity(context),request.requestId)
    },
    async answerCollaboration(context,request) {
      const p=await identity(context)
      requestFields(request,['requestId','commandId','idempotencyKey','subjectHash','answer'])
      return store.answerCollaboration(p,structuredClone(request))
    },
    close() { store.close() },
  }
}
