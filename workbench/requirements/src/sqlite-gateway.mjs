/** Trusted host entry, not a model tool or an identity provider. */
import { createSqliteDemandStore } from './sqlite-commands.mjs'
import { ReviewGatewayError } from './review-gateway.mjs'

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim().length > 0
const fail = code => { throw new ReviewGatewayError(code) }

export function createSqliteReviewGateway({ path, authenticate, verifier, authorizeResolution, authorizeBaseline, authorizeHandoff, verifyConsumption, assessImpact, authorizeRepair, authorizeFulfillment, authorizeProductMetadata, authorizeProductChange } = {}) {
  if (typeof authenticate !== 'function') fail('ADAPTER_REQUIRED')
  const store = createSqliteDemandStore(path)
  async function identity(context, role) {
    const p = await authenticate(context)
    if (!object(p) || !text(p.tenantId) || !text(p.actorId) ||
        !Array.isArray(p.roles) || !p.roles.length || !p.roles.every(text)) fail('UNAUTHENTICATED')
    if (role && !p.roles.includes(role)) fail('FORBIDDEN')
    const principal={ tenantId: p.tenantId, actorId: p.actorId, roles: [...p.roles], ...(p.projectIds === undefined ? {} : {projectIds: structuredClone(p.projectIds)}) }
    if(role==='DATA_OWNER'){
      if(!Array.isArray(p.domainIds)||!p.domainIds.length||!p.domainIds.every(text))fail('FORBIDDEN')
      return {...principal,domainIds:[...p.domainIds]}
    }
    return principal
  }
  function requestFields(request, fields) {
    if (!object(request) || !fields.every(field => text(request[field]))) fail('INVALID_INPUT')
  }
  function envelope(request, payload) {
    return { commandId: request.commandId, idempotencyKey: request.idempotencyKey,
      demandId: request.demandId, payload }
  }
  async function commitBusinessQuestionAnswer(context,request) {
      requestFields(request,['requestId','commandId','idempotencyKey','subjectHash','answer'])
      if(!Number.isSafeInteger(request.subjectRevision)||request.subjectRevision<1)fail('INVALID_INPUT')
      const principal=await identity(context,'BUSINESS')
      const p={...principal,roles:['BUSINESS']}
      const q=store.getCollaboration(p,request.requestId)
      if(!Number.isSafeInteger(q.issueRevision)||!Number.isSafeInteger(q.intentRevision))fail('FORBIDDEN')
      const {requestId,subjectRevision,subjectHash,answer,commandId,idempotencyKey}=request
      const committed=store.answerCollaboration(p,{requestId,subjectRevision,subjectHash,answer,commandId,idempotencyKey})
      return {answer:{requestId:committed.id,status:'ANSWERED',authorized:false},scope:{tenantId:committed.tenantId,projectId:committed.projectId,demandId:committed.demandId}}
  }
  return {
    // Separate domain-owner metadata capability. The authenticated domain
    // grant is not inferred from project membership, a model or a request.
    async listOwnedNativeRevisions(context,request){
      requestFields(request,['domainId'])
      if(Object.keys(request).some(key=>key!=='domainId'&&key!=='limit')||request.domainId.length>512||request.limit!==undefined&&(!Number.isSafeInteger(request.limit)||request.limit<1||request.limit>100))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.listOwnedNativeRevisions(await identity(context,'DATA_OWNER'),r)
    },
    async readOwnedNativeRevision(context,request){
      const fields=['kind','domainId','id','version','contentHash']
      requestFields(request,fields)
      if(Object.keys(request).length!==fields.length||fields.some(field=>request[field].length>512)||!['DataProduct','DataContract'].includes(request.kind)||!/^[a-f0-9]{64}$/.test(request.contentHash))fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.readOwnedNativeRevision(await identity(context,'DATA_OWNER'),r)
    },
    // Project-scoped metadata only. Host policy is injected, never supplied by AI.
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
    async saveContractChangeCandidate(context,request){
      requestFields(request,['commandId','idempotencyKey','candidateHash','baseHash','documentJson'])
      requestFields(request.port,['demandId','portId','releaseHash'])
      if(!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)fail('INVALID_INPUT')
      const r=structuredClone(request)
      return store.saveContractChangeCandidate(await identity(context,'DATA_BP'),r,authorizeProductMetadata)
    },
    async listContractChangeCandidates(context,request){
      requestFields(request,['baseHash'])
      requestFields(request.port,['demandId','portId','releaseHash'])
      if(!/^[a-f0-9]{64}$/.test(request.baseHash))fail('INVALID_INPUT')
      return store.listContractChangeCandidates(await identity(context,'DATA_BP'),structuredClone(request),authorizeProductMetadata)
    },
    async getContractChangeCandidate(context,request){
      requestFields(request,['demandId','id'])
      return store.getContractChangeCandidate(await identity(context,'DATA_BP'),structuredClone(request),authorizeProductMetadata)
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
      const command = envelope(request, { title: request.title, projectId: request.projectId ?? null,
        intake: structuredClone(request.intake) })
      return store.submit(await identity(context,'BUSINESS'), command)
    },
    async advanceDemand(context, request) {
      requestFields(request, ['demandId','next','commandId','idempotencyKey'])
      if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 1) fail('INVALID_INPUT')
      const command = { ...envelope(request,{ next: request.next }), expectedRevision: request.expectedRevision }
      return store.advance(await identity(context,'DATA_BP'), command)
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
    async listProfessionalWork(context,observeEmpty=false){
      return store.listProfessionalWork(await identity(context),observeEmpty)
    },
    async readProfessionalWork(context,request){
      const fields=['projectId','demandId','componentId','agreementHash','subjectHash','ownerRole']
      requestFields(request,fields)
      if(Object.keys(request).length!==fields.length||fields.some(field=>request[field].length>512)||
        !/^[a-f0-9]{64}$/.test(request.agreementHash)||!/^[a-f0-9]{64}$/.test(request.subjectHash)||
        !['DATA_DEVELOPER','DATA_OPS','BI_OWNER','DATA_OWNER'].includes(request.ownerRole))fail('INVALID_INPUT')
      const scope=structuredClone(request)
      return store.listProfessionalWork(await identity(context),false,scope)
    },
    async reserveProfessionalReview(context,request){
      if(!object(request))fail('INVALID_INPUT')
      const value=structuredClone(request)
      return store.reserveProfessionalReview(await identity(context),value)
    },
    async settleProfessionalReview(context,request){
      if(!object(request))fail('INVALID_INPUT')
      const value=structuredClone(request)
      return store.settleProfessionalReview(await identity(context),value)
    },
    async readProfessionalReview(context,reference){
      if(!object(reference))fail('INVALID_INPUT')
      const value=structuredClone(reference)
      return store.readProfessionalReview(await identity(context),value)
    },
    async listAssignedWork(context,selector){
      return store.listAssignedWork(await identity(context,'DATA_BP'),selector)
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
      return store.getInitialIntake(await identity(context),id)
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
    async recordConsumptionVerification(context,request,signal){
      requestFields(request,['demandId','agreementHash','commandId','idempotencyKey'])
      const {demandId,agreementHash,commandId,idempotencyKey,expectedRevision}=request
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('INVALID_INPUT')
      const command={demandId,agreementHash,commandId,idempotencyKey,expectedRevision}
      signal?.throwIfAborted()
      const principal=await identity(context,'DATA_BP')
      signal?.throwIfAborted()
      const prepared=store.prepareConsumptionVerification(principal,command)
      if(prepared.replay)return prepared.result
      if(typeof verifyConsumption!=='function')fail('CAPABILITY_UNAVAILABLE')
      // External work never runs inside the SQLite transaction. Only a trusted
      // host verifier receives this subject; reauthorize and recheck before commit.
      const proof=structuredClone(await verifyConsumption({...structuredClone({principal,subject:prepared.subject,subjectHash:prepared.subjectHash}),signal}))
      signal?.throwIfAborted()
      const fresh=await identity(context,'DATA_BP')
      signal?.throwIfAborted()
      if(fresh.tenantId!==principal.tenantId||fresh.actorId!==principal.actorId)fail('FORBIDDEN')
      return store.commitConsumptionVerification(fresh,command,proof)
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
      if(typeof verifier!=='function')fail('CAPABILITY_UNAVAILABLE')
      return store.verifyIssueEvidence(p,structuredClone(request),verifier,signal,()=>identity(context,'DATA_BP'))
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
    async listBusinessQuestions(context) {
      return store.listBusinessQuestions(await identity(context,'BUSINESS'))
    },
    commitBusinessQuestionAnswer,
    async answerBusinessQuestion(context,request) {
      return (await commitBusinessQuestionAnswer(context,request)).answer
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
