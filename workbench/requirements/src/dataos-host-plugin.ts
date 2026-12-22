/** Host composition entry. The deployment owns enterprise identity and policy inputs. */
import type { Context } from '@deepseek-ai/cordis'
import { createSqliteReviewGateway, type GatewayOptions, type SqliteReviewGateway } from './sqlite-gateway.mjs'
import type { HostReviewGateway, BusinessAnswerScope } from './domain-gateway.ts'
import type { AnalysisPrincipal } from './analysis.mjs'
import { createDataOSAuthority, type DataOSAuthority } from './dataos-authority.ts'
import { validatePortCandidate } from './dataos-candidate.ts'
import { nativeDocumentHash } from './native-contracts.mjs'
import { readAnalysisFrame, type ExecutionReader } from './dataos-analysis-reader.ts'
import {readOwnedAssetFrame} from './dataos-owned-assets.ts'
import { readPortFrame, readPortBaselineFrame } from './dataos-port-reader.ts'
import DataOSRemote from './dataos-remote.ts'
import {decodeProfessionalWork,decodeProfessionalPlatformTargets,canUseProfessionalPlatformRole,decodeProfessionalFocus,decodeProfessionalReviewState,decodeProfessionalReviewRequest,decodeProfessionalReviewStopRequest,decodeProfessionalReviewResult} from '../../../packages/extensions/dataos/src/professional-work.ts'
import {decodeBusinessQuestions,decodeBusinessAnswerRequest,decodeBusinessAnswer} from '../../../packages/extensions/dataos/src/business-questions.ts'
import type {CandidateListResult,ProfessionalWorkFrame,ProfessionalWorkItem,WorkListFrame,BusinessQuestionFrame,BusinessAnswerResult,ProfessionalReviewRequest,ProfessionalReviewStopRequest,ProfessionalReviewResult} from '../../../packages/extensions/dataos/src/types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context { dataosHostAuthority: DataOSAuthority }
  interface Events {
    /** @mode emit */
    'dataos/business-answer-committed'(scope:BusinessAnswerScope):void
  }
}

export const name = 'dataos-host'
export const inject = ['typert']

/** Platform policy is supplied by trusted deployment code, never by a wire caller.
 * Input is an authenticated principal and already-authorized immutable handoff.
 * An entry URL is not a platform credential, execution right or proof of SSO. */
export interface ProfessionalReviewBridge {
 read(principal:AnalysisPrincipal,item:ProfessionalWorkItem):unknown
 observe?(context:object,principal:AnalysisPrincipal,item:ProfessionalWorkItem,signal:AbortSignal):Promise<{review?:unknown;focus?:unknown}>
 delegate(context:object,request:ProfessionalReviewRequest,signal:AbortSignal):Promise<ProfessionalReviewResult>
 stop(context:object,request:ProfessionalReviewStopRequest,signal:AbortSignal):Promise<ProfessionalReviewResult>
}
export type ProfessionalFocusReader=(principal:AnalysisPrincipal,item:ProfessionalWorkItem)=>unknown
export type ProfessionalPlatformPolicy=(input:{principal:AnalysisPrincipal;component:Pick<ProfessionalWorkItem,'projectId'|'demandId'|'componentId'|'subjectHash'|'agreementHash'|'ownerRole'|'state'>})=>unknown

/** Programmatic configuration only; policy callbacks are trusted Host code. */
export type HostOptions = Omit<GatewayOptions, 'authenticate'> & {
  readonly authorizeProductMetadata: NonNullable<GatewayOptions['authorizeProductMetadata']>
  /** Explicit deployment opt-in to a dedicated, organization-controlled editor asset origin. */
  readonly editorUrl?: string
  readonly resolveProfessionalPlatforms?:ProfessionalPlatformPolicy
}
export function installDataOSAuthority(ctx:Context,options:HostOptions,executionReader?:ExecutionReader,readProfessionalFocus?:ProfessionalFocusReader,professionalReview?:ProfessionalReviewBridge):DataOSAuthority<SqliteReviewGateway> {
  if (!options || typeof options.authorizeProductMetadata !== 'function' || !options.path) {
    throw Error('DATAOS_HOST_POLICY_REQUIRED')
  }
  const {editorUrl,resolveProfessionalPlatforms,...gatewayOptions}=options
  return installDataOSAuthorityWithGateway(ctx,{
    ...(editorUrl===undefined?{}:{editorUrl}),
    ...(resolveProfessionalPlatforms===undefined?{}:{resolveProfessionalPlatforms}),
    ...(executionReader?{executionReader}:{}),
    ...(readProfessionalFocus?{readProfessionalFocus}:{}),
    ...(professionalReview?{professionalReview}:{}),
    createGateway(authenticate){return createSqliteReviewGateway({...gatewayOptions,authenticate})},
  })
}

/** Trusted in-process composition only, never JSON configuration or model input.
 * Factory must authenticate every operation through the supplied opaque-context
 * resolver and enforce the same domain behavior; no runtime fallback on failure. */
export interface HostGatewayComposition<G extends HostReviewGateway=HostReviewGateway> {
 readonly editorUrl?: string
 readonly executionReader?:ExecutionReader
 readonly readProfessionalFocus?:ProfessionalFocusReader
 readonly professionalReview?:ProfessionalReviewBridge
 readonly resolveProfessionalPlatforms?:ProfessionalPlatformPolicy
 createGateway(authenticate:(context:unknown)=>AnalysisPrincipal|null):G
}
export function installDataOSAuthorityWithGateway<G extends HostReviewGateway>(ctx:Context,composition:HostGatewayComposition<G>):DataOSAuthority<G>{
  if(!composition||typeof composition.createGateway!=='function')throw Error('DATAOS_HOST_GATEWAY_REQUIRED')
  const {editorUrl}=composition
  if(editorUrl!==undefined){
    const url=new URL(editorUrl)
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('DATAOS_EDITOR_URL_INVALID')
  }
  const authority=createDataOSAuthority(authenticate=>composition.createGateway(authenticate))
  const gateway=authority.gateway
  ctx.effect(() => () => { authority.close(); return gateway.close() }, 'dataos: host authority lifetime')
  ctx.provide('dataosHostAuthority', authority)
  ctx.provide('dataosAuthority', {
    lease: peer => authority.lease(peer),
    readOwnedAssets:(context,request,signal)=>readOwnedAssetFrame(authority,context,request,signal),
    readAnalysis:(context,signal,selector)=>readAnalysisFrame(gateway,context,selector,signal,composition.executionReader),
    listBusinessQuestions:async(context,signal):Promise<BusinessQuestionFrame>=>{
      const unavailable:BusinessQuestionFrame={status:'unavailable'}
      try{
        signal.throwIfAborted()
        if(!authority.principalForContext(context)?.roles.includes('BUSINESS')||!gateway.listBusinessQuestions||!gateway.answerBusinessQuestion)return unavailable
        const value=await gateway.listBusinessQuestions(context)
        signal.throwIfAborted()
        const principal=authority.principalForContext(context)
        const frame=decodeBusinessQuestions(value)
        if(!principal?.roles.includes('BUSINESS')||!frame||!frame.items.every(item=>principal.projectIds?.includes(item.projectId)))return unavailable
        return frame
      }catch{return unavailable}
    },
    answerBusinessQuestion:async(context,request,signal):Promise<BusinessAnswerResult>=>{
      const unavailable:BusinessAnswerResult={status:'unavailable',authorized:false}
      try{
        signal.throwIfAborted()
        const command=decodeBusinessAnswerRequest(request)
        const principal=authority.principalForContext(context)
        if(!principal?.roles.includes('BUSINESS')||!gateway.answerBusinessQuestion||!command)return unavailable
        const committed=gateway.commitBusinessQuestionAnswer?await gateway.commitBusinessQuestionAnswer(context,command):undefined
        const receipt=decodeBusinessAnswer(committed?committed.answer:await gateway.answerBusinessQuestion(context,command),command)
        if(!receipt)return unavailable
        // The irreversible answer remains independent of delivery and caller cancellation.
        // Only the committed scope, not the business identity or answer, may wake work.
        if(committed){
          const scope=committed.scope
          if(scope?.tenantId!==principal.tenantId||!principal.projectIds?.includes(scope.projectId)||typeof scope.demandId!=='string'||!scope.demandId.trim())return unavailable
          try{ctx.emit('dataos/business-answer-committed',{tenantId:scope.tenantId,projectId:scope.projectId,demandId:scope.demandId})}catch{/* durable outbox can be recovered later */}
        }
        signal.throwIfAborted()
        if(!authority.principalForContext(context)?.roles.includes('BUSINESS'))return unavailable
        return receipt
      }catch{return unavailable}
    },
    listProfessionalWork:async(context,signal):Promise<ProfessionalWorkFrame>=>{
      try{
        signal.throwIfAborted()
        if(!gateway.listProfessionalWork||!authority.principalForContext(context))return {status:'unavailable'}
        const frame=decodeProfessionalWork(await gateway.listProfessionalWork(context,true),false)
        signal.throwIfAborted()
        const principal=authority.principalForContext(context)
        if(!principal||frame?.status!=='available'||!frame.items.every(item=>principal.projectIds?.includes(item.projectId)&&principal.roles.includes(item.ownerRole)))return {status:'unavailable'}
        if(frame.eligibleRoles){
          if(!principal.projectIds?.length||principal.roles.includes('BUSINESS')||principal.roles.includes('DATA_BP')||!frame.eligibleRoles.every(role=>principal.roles.includes(role)))return {status:'unavailable'}
          return frame
        }
        const policy=composition.resolveProfessionalPlatforms,focusReader=composition.readProfessionalFocus
        if(!policy&&!focusReader&&!composition.professionalReview)return frame
        // Independently fail closed for each Host decoration. The handoff itself
        // must remain available if an optional policy or advisory is denied.
        const items=await Promise.all(frame.items.map(async item=>{
          let decorated=item
          const {projectId,demandId,componentId,subjectHash,agreementHash,ownerRole,state}=item
          if(policy&&canUseProfessionalPlatformRole(ownerRole)){
            try{
              const targets=decodeProfessionalPlatformTargets(policy({principal,component:{projectId,demandId,componentId,subjectHash,agreementHash,ownerRole,state}}))
              if(targets?.length)decorated={...decorated,platformTargets:targets}
            }catch{/* independently denied */}
          }
          if(focusReader&&!composition.professionalReview?.observe){
            try{
              const focus=decodeProfessionalFocus(focusReader(principal,item),item)
              if(focus)decorated={...decorated,focusSuggestion:focus}
            }catch{/* independently denied */}
          }
          if(composition.professionalReview){
            try{
              const observed=composition.professionalReview.observe?await composition.professionalReview.observe(context,principal,item,signal):undefined
              const review=decodeProfessionalReviewState(composition.professionalReview.observe?observed?.review:composition.professionalReview.read(principal,item),item)
              if(review)decorated={...decorated,review}
              const focus=decodeProfessionalFocus(observed?.focus,item)
              if(focus&&(review?.status==='ADVISED'||review?.status==='READY'))decorated={...decorated,focusSuggestion:focus}
            }catch{/* independently denied */}
          }
          return decorated
        }))
        signal.throwIfAborted()
        if(!authority.principalForContext(context))return {status:'unavailable'}
        return {...frame,items}
      }catch{return {status:'unavailable'}}
    },
    delegateProfessionalReview:async(context,input,signal):Promise<ProfessionalReviewResult>=>{
      const unavailable:ProfessionalReviewResult={status:'unavailable',authorized:false}
      try{
        signal.throwIfAborted()
        const request=decodeProfessionalReviewRequest(input)
        const principal=authority.principalForContext(context)
        if(!request||!composition.professionalReview||!principal?.roles.includes(request.reference.ownerRole)||!principal.projectIds?.includes(request.reference.projectId))return unavailable
        const value=await composition.professionalReview.delegate(context,request,signal)
        signal.throwIfAborted()
        if(!authority.principalForContext(context))return unavailable
        return decodeProfessionalReviewResult(value,request.requestId)??unavailable
      }catch{return unavailable}
    },
    stopProfessionalReview:async(context,input,signal):Promise<ProfessionalReviewResult>=>{
      const unavailable:ProfessionalReviewResult={status:'unavailable',authorized:false}
      try{
        signal.throwIfAborted()
        const request=decodeProfessionalReviewStopRequest(input)
        const principal=authority.principalForContext(context)
        if(!request||!composition.professionalReview||!principal?.roles.includes(request.reference.ownerRole)||!principal.projectIds?.includes(request.reference.projectId))return unavailable
        const value=await composition.professionalReview.stop(context,request,signal)
        signal.throwIfAborted()
        if(!authority.principalForContext(context))return unavailable
        return decodeProfessionalReviewResult(value,request.requestId)??unavailable
      }catch(error){return unavailable}
    },
    listAssignedWork:async(context,signal,selector):Promise<WorkListFrame>=>{
      try{
        signal.throwIfAborted()
        const value=await gateway.listAssignedWork(context,selector)
        signal.throwIfAborted()
        return value
      }catch{return {status:'unavailable'}}
    },
    listCandidates: async (context,request,signal):Promise<CandidateListResult>=>{
      const unavailable:CandidateListResult={status:'unavailable',authorized:false}
      try{
        signal.throwIfAborted()
        const result=await gateway.listContractChangeCandidates(context,request)
        signal.throwIfAborted()
        if(result.status!=='available'||result.authorized!==false||result.demandId!==request.port.demandId||result.baseHash!==request.baseHash)return unavailable
        return {status:'available',projectId:result.projectId,demandId:result.demandId,baseHash:result.baseHash,candidates:result.candidates,hasMore:result.hasMore,authorized:false}
      }catch{return unavailable}
    },
    recoverCandidate: async (context, request, signal) => {
      try {
        const frame = await readPortBaselineFrame(gateway, context, request.port, signal)
        if (frame.status !== 'available') return { status: 'unavailable' }
        const result = await gateway.getContractChangeCandidate(context, { demandId: request.port.demandId, id: request.id })
        signal.throwIfAborted()
        if (!result || typeof result !== 'object' || !('document' in result) ||
            !('contentHash' in result) || typeof result.contentHash !== 'string' ||
            nativeDocumentHash(result.document) !== result.contentHash) return { status: 'unavailable' }
        const document = result.document
        if (!document || typeof document !== 'object' || !('base' in document) ||
            !('id' in document) || document.id !== request.id || !('authorized' in document) ||
            document.authorized !== false) return { status: 'unavailable' }
        const base = document.base
        if (!base || typeof base !== 'object' || !('productRef' in base) ||
            !('releaseHash' in base) || base.releaseHash !== request.port.releaseHash ||
            !('portId' in base) || base.portId !== request.port.portId ||
            nativeDocumentHash(base.productRef) !== nativeDocumentHash(request.port.productRef) ||
            !('contractRef' in base) || !base.contractRef || typeof base.contractRef !== 'object' ||
            !('contentHash' in base.contractRef) || base.contractRef.contentHash !== request.baseHash) return { status: 'unavailable' }
        return { status: 'available', documentJson: JSON.stringify(document), contentHash: result.contentHash }
      } catch { return { status: 'unavailable' } }
    },
    candidateRevision: async (context, request, signal) => {
      try {
        const frame = await readPortBaselineFrame(gateway, context, request, signal)
        if (frame.status !== 'available') return { status: 'unavailable' }
        const demand = await gateway.getDemand(context, { demandId: request.demandId })
        return signal.aborted ? { status: 'unavailable' } : { status: 'available', revision: demand.revision }
      } catch { return { status: 'unavailable' } }
    },
    saveCandidate: async (context, request, signal) => {
      try {
        signal.throwIfAborted()
        const value = await gateway.saveContractChangeCandidate(context, request)
        signal.throwIfAborted()
        if (!value || typeof value !== 'object' || !('id' in value) || !('contentHash' in value) ||
            !('candidateHash' in value) || !('aggregateRevision' in value) || !('status' in value) ||
            !('authorized' in value) || value.status !== 'CANDIDATE' || value.authorized !== false ||
            typeof value.id !== 'string' || typeof value.contentHash !== 'string' ||
            value.candidateHash !== request.candidateHash || typeof value.aggregateRevision !== 'number') return { status: 'unavailable', authorized: false }
        return { status: 'CANDIDATE', id: value.id, contentHash: value.contentHash, candidateHash: request.candidateHash, aggregateRevision: value.aggregateRevision, authorized: false }
      } catch { return { status: 'unavailable', authorized: false } }
    },
    validateCandidate: (context, request, signal) => validatePortCandidate(authority.gateway, context, request, signal),
    readPort: (context, request, signal) => readPortFrame(authority.gateway, context, request, signal,editorUrl),
  })
  return authority
}

export function apply(ctx:Context,options:HostOptions):void{
  installDataOSAuthority(ctx,options)
  ctx.plugin(DataOSRemote)
}
