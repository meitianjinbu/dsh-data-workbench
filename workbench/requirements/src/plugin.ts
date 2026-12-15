/** Native Cordis diagnostics; explicitly opted-in headless fixture composition. */
import type { Context } from '@deepseek-ai/cordis'
import { isAbsolute } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { inspectPlan } from './domain.mjs'

export const name = 'data-workbench-requirement-diagnostics'
export const inject = ['tools']

interface LocalConfig {
  mode?: 'LOCAL_FIXTURE'
  databasePath?: string
  role?: 'BUSINESS' | 'DATA_BP' | 'DATA_OWNER'
  localInvestigationPath?: string
  localDeliveryEvidence?: {controls:string;outputs:string}
  localAuthorizationEvidence?: {path:string;artifactRoot:string}
  /** Opt-in local Poppler/Tesseract executors; no auto-install. */
  localOriginalExtraction?: {ocrLanguage?:string;imageExecutable?:'magick'|'convert';renderedPdfVerification?:boolean}
  /** Opt-in SQLite outbox discovery for a long-lived local BP host. */
  resumeWatchIntervalMs?: number
  /** Explicit host-owned local session registry; enable only for dedicated BP runtime. */
  localSessionOwnershipPath?: string
  /** Local loopback browser only. Omit to keep headless behavior unchanged. */
  browserPort?: number
  syntheticContext?: boolean
  syntheticProducts?: boolean
  syntheticProposal?: boolean
}
interface LocalFixtureService {
  readonly browserUrl?: string
  readonly mode: 'LOCAL_FIXTURE'
  readonly entry: {home(request?:unknown):Promise<unknown>;perform(method:string,request:unknown):Promise<unknown>;delivery(request:unknown):Promise<unknown>}
  readonly operations: Readonly<Partial<Record<string,(request:unknown)=>Promise<unknown>>>>
  submit(request: unknown): Promise<unknown>
  getAgreementDraft(request: unknown): Promise<unknown>
  claim(request: unknown): Promise<unknown>
  bindDemandSession(request: unknown): Promise<unknown>
  recoverLiveSessions(): Promise<unknown>
  getDemandSession(request: unknown): Promise<unknown>
  getCollaboration(request: unknown): Promise<unknown>
  answerCollaboration(request: unknown): Promise<unknown>
  pendingResumeEvents(request: unknown): Promise<unknown>
  discoverPendingResumeDemands(request: unknown): Promise<unknown>
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    workbenchLocal: LocalFixtureService
    workbenchDeliveryProviders: Readonly<Record<string,(input:any)=>any>>
  }
}

/** Mount only diagnostics by default. Local fixture is a trusted single-user
 * headless composition, never a production identity provider or public API. */
export async function apply(ctx: Context, config: LocalConfig = {}): Promise<void> {
  if (config.mode !== undefined) {
    const profile = ctx.get('profileContext') as {name?: string} | undefined
    if (config.mode !== 'LOCAL_FIXTURE' || profile?.name !== 'headless'
      || (config.role !== undefined && !['BUSINESS','DATA_BP','DATA_OWNER'].includes(config.role))
      || typeof config.databasePath !== 'string' || !isAbsolute(config.databasePath)) {
      throw new Error('INVALID_LOCAL_FIXTURE_COMPOSITION')
    }
    const { createSqliteReviewGateway } = await import('./sqlite-gateway.mjs')
    const { createRequirementAnalysisPlugin } = await import('./analysis-tool.ts')
    const { createNativeGatewayAdapter } = await import('./native-gateway-adapter.ts')
    const role = config.role ?? 'BUSINESS'
    const principal = Object.freeze({
      tenantId: 'local-fixture', actorId: role === 'DATA_BP' ? 'local-bp' : role === 'DATA_OWNER' ? 'local-owner' : 'local-business', roles: Object.freeze([role]), projectIds: Object.freeze(['local-project']),
      ...(role==='DATA_OWNER'?{domainIds:Object.freeze(['sales'])}:{}),
    })
    // The gateway accepts only this private in-process host capability.
    // No model argument or service request can supply a principal.
    const hostCapability = Object.freeze({})
    const {createHostConfirmation}=await import('./host-confirmation.mjs')
    const confirmation=createHostConfirmation(principal)
    const {createDeliveryAuthorization}=await import('./delivery-authorization.mjs')
    const localDelivery=config.localDeliveryEvidence===undefined?undefined:(await import('./local-delivery-evidence.mjs')).createLocalDeliveryEvidence(config.localDeliveryEvidence)
    const localAuthorization=config.localAuthorizationEvidence===undefined?undefined:(await import('./local-authorization-evidence.mjs')).createLocalAuthorizationEvidence(config.localAuthorizationEvidence)
    const deliveryAuthorization=createDeliveryAuthorization({principal,providers:{...localDelivery,...localAuthorization,...(ctx.get('workbenchDeliveryProviders')??{})}})
    // Explicit test composition only, never seed enterprise or default local stores.
    if(config.syntheticProducts===true&&config.syntheticContext!==true)throw Error('INVALID_SYNTHETIC_PRODUCT_COMPOSITION')
    const products=role==='DATA_BP'&&config.syntheticProducts===true?await import('./fixture-native-products.mjs'):undefined
    if(products)await products.seedFixtureNativeProducts(config.databasePath)
    if(config.syntheticProposal===true&&(config.syntheticContext!==true||config.syntheticProducts===true))throw Error('INVALID_SYNTHETIC_PROPOSAL_COMPOSITION')
    const proposalPolicy=role==='DATA_BP'&&config.syntheticProposal===true?await import('./fixture-proposal-policy.mjs'):undefined
    if(config.localInvestigationPath!==undefined&&config.syntheticContext===true)throw Error('CONFLICTING_INVESTIGATION_PROVIDERS')
    const localInvestigation=config.localInvestigationPath===undefined?undefined:await (await import('./local-investigation.mjs')).loadLocalInvestigation(config.localInvestigationPath)
    const originalProviders=ctx.get('workbenchDeliveryProviders')??{}
    const enterpriseContext=typeof originalProviders.searchProfessionalContext==='function'?(await import('./enterprise-context-adapter.mjs')).createEnterpriseContextAdapter({search:originalProviders.searchProfessionalContext,resolve:originalProviders.resolveProfessionalSource,profile:originalProviders.profileProfessionalSource,trial:originalProviders.trialProfessionalSource,verify:originalProviders.verifyProfessionalSource}):undefined
    if(enterpriseContext&&(localInvestigation||config.syntheticContext===true))throw Error('CONFLICTING_INVESTIGATION_PROVIDERS')
    const imageAdapters=config.localOriginalExtraction===undefined?undefined:await import('./local-image-provider.mjs')
    const localImages=imageAdapters?.createLocalImageProvider({executable:config.localOriginalExtraction?.imageExecutable})
    const localOriginal=config.localOriginalExtraction===undefined?undefined:(await import('./local-original-extraction.mjs')).createLocalOriginalExtraction({
      ocrLanguage:config.localOriginalExtraction.ocrLanguage,
      cropImage:originalProviders.cropOriginalImage??localImages?.cropImage,
      imageDimensions:originalProviders.originalImageDimensions??localImages?.imageDimensions,
      verifyPage:originalProviders.verifyOriginalPage??(config.localOriginalExtraction.renderedPdfVerification===true?async(input:unknown)=>{
        const officeKit=(ctx as Context & {officeKit?:unknown}).get('officeKit' as never)
        if(!officeKit)throw Error('CAPABILITY_UNAVAILABLE')
        return imageAdapters!.createRenderedPageVerifier({officeKit,ocrLanguage:config.localOriginalExtraction?.ocrLanguage})(input)
      }:undefined),
      extractScannedPage:originalProviders.extractScannedPage,
      verifyScannedPage:originalProviders.verifyScannedPage,
      verifyRegion:originalProviders.verifyOriginalRegion,
    })
    const gateway = createSqliteReviewGateway({
      attachments:ctx.get('attachments'),extractOriginal:originalProviders.extractOriginal??localOriginal?.extractOriginal,verifyOriginal:originalProviders.verifyOriginal??localOriginal?.verifyOriginal,
      path: config.databasePath,
      authenticate: (context: unknown) => context === hostCapability ? principal : null,
      ...deliveryAuthorization.gatewayOptions,
      ...(localInvestigation&&role==='DATA_BP'?{verifier:localInvestigation.verifier}:{}),
      ...(enterpriseContext?.verifier&&role==='DATA_BP'?{verifier:enterpriseContext.verifier}:{}),
      authorizeNativeProposalReview:confirmation.authorizeNativeProposalReview,
      authorizeNativeProposalApproval:confirmation.authorizeNativeProposalApproval,
      ...(proposalPolicy?{authorizeProductMetadata:proposalPolicy.authorizeMetadata,authorizeProductChange:proposalPolicy.authorizeChange}:{}),
      ...(products?{authorizeProductMetadata:products.authorizeFixtureProductMetadata,authorizeCandidateMetadata:products.authorizeFixtureCandidateMetadata,authorizeProductChange:products.authorizeFixtureProductChange}:{}),
      ...(role==='DATA_BP'&&config.syntheticContext===true?{verifier:(await import('./fixture-verifier.mjs')).verifyFixtureSource,loadSourceMaterial:(await import('./fixture-source-material.mjs')).loadFixtureSourceMaterial}:{}),
    })
    ctx.effect(() => () => gateway.close(), 'workbench.localFixture.close')
    if(role==='DATA_BP') {
      const {professionalSkill}=await import('./professional-skill.ts')
      ctx.inject(['skills'], native => {
        const registry=native.get('skills') as {register(skill:typeof professionalSkill):()=>void}
        native.effect(()=>registry.register(professionalSkill),'workbench.professionalSkill')
      })
    }
    if(role!=='DATA_OWNER') {
    const connector=enterpriseContext?.connector??localInvestigation?.connector??(config.syntheticContext===true
      ? (await import('./fixture-context.mjs')).createFixtureContext()
      : {async search({signal}:{signal?:AbortSignal}){signal?.throwIfAborted();return []}})
    await ctx.plugin(createRequirementAnalysisPlugin({
      connector,
      ...(enterpriseContext&&role==='DATA_BP'?{profileData:enterpriseContext.profileData,trialData:enterpriseContext.trialData}:{}),
      ...(localInvestigation&&role==='DATA_BP'?{profileData:localInvestigation.profileData,trialData:localInvestigation.trialData}:{}),
      ...(role==='DATA_BP'&&config.syntheticContext===true
        ? {profileData:(await import('./fixture-data-profile.mjs')).profileFixtureSource,trialData:(await import('./fixture-data-profile.mjs')).trialFixtureContracts}
        : {}),
      resolvePrincipal: () => principal,
      ...(() => {
        const adapter = createNativeGatewayAdapter(gateway, actor =>
          actor.tenantId === principal.tenantId && actor.actorId === principal.actorId
          && actor.roles.length === 1 && actor.roles[0] === role ? hostCapability : null)
        const {loadDemandState,loadInitialIntake,verifyIssue,discoverDemandProducts,resolveDemandProductPort,discoverDemandProductCandidates,readDemandSourceFragment,...professional}=adapter
        // Only the explicit synthetic composition has a fixture oracle.
        return role === 'DATA_BP' ? {loadDemandState,loadInitialIntake,...professional,...(products?{discoverDemandProducts,resolveDemandProductPort,discoverDemandProductCandidates}:proposalPolicy?{discoverDemandProducts}:{}),verifyIssue,readDemandSourceFragment} : {loadDemandState,loadInitialIntake}
      })(),
    }))
    }
    const {createResumeRecovery,createResumeWakeController,createBoundResumeDelivery} = await import('./resume-dispatch.mjs')
    const {createNativeResumeReceiver} = await import('./native-resume-receiver.mjs')
    const {createResumeWatch}=await import('./resume-watch.mjs')
    if(config.resumeWatchIntervalMs!==undefined&&(role!=='DATA_BP'||!Number.isSafeInteger(config.resumeWatchIntervalMs)||config.resumeWatchIntervalMs<1000||config.resumeWatchIntervalMs>60000))throw Error('INVALID_RESUME_WATCH')
    // Persisted recovery requires an explicit trusted host ownership policy.
    const ownedSessions = new Set<string>()
    const localOwnership=config.localSessionOwnershipPath===undefined?undefined:(await import('./local-session-ownership.mjs')).createLocalSessionOwnership({path:config.localSessionOwnershipPath,principal})
    const resumeProvider=ctx.get('workbenchDeliveryProviders')??{}
    let recovery: (()=>Promise<unknown>) | undefined
    let isLive: ((sessionId:string)=>boolean) | undefined
    if(role==='DATA_BP')ctx.inject(['agents','sessions'], native => {
      const retained=new Set<{dispose():Promise<void>}>()
      const receiver = createNativeResumeReceiver({
        agents:native.agents,sessions:native.sessions,
        resumeOptions:async(_context:unknown,event:unknown)=>{
          if(typeof resumeProvider.resumeOptions==='function')return resumeProvider.resumeOptions({principal,event})
          if(!localOwnership||!native.get('sessionPersistence' as never))throw Error('LIVE_SESSION_REQUIRED')
          return {}
        },
        retainHandle:(handle:{dispose():Promise<void>})=>{retained.add(handle)},
      })
      const deliver=createBoundResumeDelivery({gateway,receive:receiver,authorizePersisted:async({binding,event,signal}:any)=>{
        if(ownedSessions.has(event.sessionId)&&native.agents.list().some(agent=>agent.session.id===event.sessionId))return true
        if(localOwnership?.authorize({binding,event,signal}))return true
        if(typeof resumeProvider.authorizePersistedSession!=='function')return false
        return await resumeProvider.authorizePersistedSession({principal,binding,event,signal})===true
      }})
      const recover=createResumeRecovery({gateway,deliver})
      isLive=sessionId=>native.agents.list().some(agent=>agent.session.id===sessionId)
      const controller=createResumeWakeController({recover,context:hostCapability})
      recovery=controller.wake
      const watch=config.resumeWatchIntervalMs===undefined?undefined:createResumeWatch({wake:controller.wake,intervalMs:config.resumeWatchIntervalMs,onError:(error:unknown)=>ctx.logger('workbench').warn('Resume discovery failed: %s',String(error))})
      native.effect(()=>{
        if(watch)void watch.start()
        return async()=>{
        recovery=undefined
        isLive=undefined
        ownedSessions.clear()
        const closing=watch?.close()
        await controller.close()
        await closing
        for(const handle of retained)await handle.dispose()
        retained.clear()
        }
      },'workbench.nativeRecovery.clear')
    })
    const {createHostOperations}=await import('./host-operations.mjs')
    const baseOperations=createHostOperations({gateway,context:hostCapability,role,projectId:'local-project'})
    const answerAndSignal=async(request:unknown)=>{
      const answer=await baseOperations.answerCollaboration(request)
      try{
        if(recovery)await recovery()
        else if(typeof resumeProvider.signalCollaborationCommitted==='function')await resumeProvider.signalCollaborationCommitted({principal,answer})
      }catch(error){ctx.logger('workbench').warn('Collaboration committed; resume remains pending: %s',String(error))}
      return answer
    }
    const operations=Object.freeze({
      ...baseOperations,
      ...(role!=='DATA_OWNER'?{answerCollaboration:answerAndSignal}:{}),
      ...(role==='DATA_BP'?{reviewNativeProposal:(request:unknown)=>confirmation.run('reviewNativeProposal',request,baseOperations.reviewNativeProposal),...Object.fromEntries(['baselineAgreement','resolveReviewedIssue','handoffComponent','rehandoffComponent','fulfillDemand'].map(method=>[method,(request:unknown)=>deliveryAuthorization.run(method,request,baseOperations[method])]))}:{}),
      ...(role==='DATA_OWNER'?{approveNativeProposal:(request:unknown)=>confirmation.run('approveNativeProposal',request,baseOperations.approveNativeProposal)}:{}),
    })
    const {createWorkbenchEntry}=await import('./workbench-entry.mjs')
    const entry=createWorkbenchEntry({role,operations})
    const browser=config.browserPort===undefined?undefined:await (await import('./browser-workbench.mjs')).startBrowserWorkbench({entry,port:config.browserPort})
    if(browser)ctx.effect(()=>()=>browser.close(),'workbench.browser.close')
    ctx.provide('workbenchLocal', Object.freeze({
      ...(browser?{browserUrl:browser.url}:{}),
      entry,
      operations,
      mode: 'LOCAL_FIXTURE' as const,
      submit: (request: unknown) => gateway.submitDemand(hostCapability, request),
      bindDemandSession: async (request: unknown) => {
        if(role!=='DATA_BP')throw Error('FORBIDDEN')
        const {demandId,sessionId}=(request ?? {}) as {demandId?:string;sessionId?:string}
        if(!sessionId||!isLive?.(sessionId))throw Error('LIVE_SESSION_REQUIRED')
        const result=await gateway.bindDemandSession(hostCapability,{demandId,sessionId})
        localOwnership?.register(result)
        ownedSessions.add(sessionId)
        return result
      },
      recoverLiveSessions: async () => {
        if(role!=='DATA_BP')throw Error('FORBIDDEN')
        if(!recovery)throw Error('NATIVE_RECOVERY_UNAVAILABLE')
        return recovery()
      },
      getAgreementDraft: (request: unknown) => gateway.getAgreementDraft(hostCapability, request),
      getDemandSession: (request: unknown) => gateway.getDemandSession(hostCapability, request),
      getCollaboration: (request: unknown) => gateway.getCollaboration(hostCapability, request),
      answerCollaboration: answerAndSignal,
      pendingResumeEvents: (request: unknown) => gateway.pendingResumeEvents(hostCapability, request),
      discoverPendingResumeDemands: (request: unknown) => gateway.discoverPendingResumeDemands(hostCapability, request),
      claim: (request: unknown) => {
        if (!request || typeof request !== 'object') throw Error('INVALID_INPUT')
        const {demandId,expectedRevision,commandId,idempotencyKey} = request as Record<string,unknown>
        return gateway.advanceDemand(hostCapability, {demandId,expectedRevision,commandId,idempotencyKey,next:'ANALYZING'})
      },
    }))
  }

  ctx.tools.register(defineTool({
    name: 'requirement_plan_diagnostics',
    description: 'Inspect a multi-form requirement delivery proposal. Local diagnostics only; NOT an authorization, Agreement baseline or acceptance decision.',
    parameters: {
      planJson: {
        type: 'string',
        required: true,
        description: 'JSON with components, consumptionIds, gapIds and obligationIds; do not include secrets or raw enterprise data.'
      }
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }]
    },
    isConcurrencySafe: () => true,
    async execute({ planJson }) {
      if (Buffer.byteLength(planJson, 'utf8') > 131072) {
        return JSON.stringify({
          kind: 'NON_AUTHORITATIVE_DIAGNOSTIC',
          errors: ['INPUT_TOO_LARGE'],
          workPackages: [],
          planConsistent: false,
          canCommit: false
        })
      }
      try {
        return JSON.stringify(inspectPlan(JSON.parse(planJson)))
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        return JSON.stringify({
          kind: 'NON_AUTHORITATIVE_DIAGNOSTIC',
          errors: ['INVALID_JSON'],
          workPackages: [],
          planConsistent: false,
          canCommit: false
        })
      }
    }
  }))
}
