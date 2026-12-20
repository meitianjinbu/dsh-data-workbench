/** DataOS Host Remote. Explicit deployment authority is required; no local-owner fallback. */
import {setTimeout as delay} from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService, type TypertResource } from '@deepseek-ai/dsh-typert-protocol'
import type { PortFrame, PortRequest, DataOSRemoteAuthority, CandidateRequest, CandidateResult, SaveCandidateRequest, SaveCandidateResult, CandidateRevisionResult, CandidateRecoveryRequest, CandidateRecoveryResult, CandidateListRequest, CandidateListResult, WorkListRequest, WorkListFrame, BusinessQuestionListRequest, BusinessQuestionFrame, BusinessAnswerRequest, BusinessAnswerResult, ProfessionalWorkRequest, ProfessionalWorkFrame } from './types.ts'
export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    dataosAuthority: DataOSRemoteAuthority
    dataosRemote: DataOSRemote
  }
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertResourceMap {
    dataosDemand: TypertResource<string>
    dataosProduct: TypertResource<string>
    dataosBusinessQuestion: TypertResource<string>
  }
}

/** One native stream is bound to a single trusted authorization generation. */
export default class DataOSRemote extends TypertRemoteService {
  static inject = ['typert', 'dataosAuthority']
  private readonly lifetime = new AbortController()

  constructor(ctx: Context) {
    super(ctx, 'dataosRemote', { namespace: 'dataos' })
    ctx.effect(() => () => this.lifetime.abort(), 'dataos: remote lifetime')
    ctx.effect(() => ctx.typert.resources.register('dataosDemand', { field: 'demandId' }), 'dataos: demand resource')
    ctx.effect(() => ctx.typert.resources.register('dataosProduct', { resolve: () => undefined }), 'dataos: product resource')
    ctx.effect(() => ctx.typert.resources.register('dataosBusinessQuestion', { field: 'requestId' }), 'dataos: business question resource')
  }

  /** Validate against the pinned schema after reauthorizing the exact baseline. */
  @Remote({ resources: {
    dataosDemand: (request: CandidateRequest) => request.port.demandId,
    dataosProduct: (request: CandidateRequest) => JSON.stringify([request.port.productRef.domainId, request.port.productRef.id]),
  } })
  async validateCandidate(request: CandidateRequest, signal: AbortSignal): Promise<CandidateResult> {
    const unavailable: CandidateResult = { status: 'unavailable', authorized: false }
    const peer = this.ctx.invocation?.peer
    if (!peer) return unavailable
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) return unavailable
    const generation = AbortSignal.any([signal, peer.signal, lease.signal, this.lifetime.signal])
    if (generation.aborted) return unavailable
    try {
      const result = await authority.validateCandidate(lease.context, request, generation)
      return generation.aborted ? unavailable : result
    } catch {
      return unavailable
    }
  }

  @Remote({ resources: {
    dataosDemand: (request: PortRequest) => request.demandId,
    dataosProduct: (request: PortRequest) => JSON.stringify([request.productRef.domainId, request.productRef.id]),
  } })
  async candidateRevision(request: PortRequest, signal: AbortSignal): Promise<CandidateRevisionResult> {
    const peer = this.ctx.invocation?.peer
    if (!peer) return { status: 'unavailable' }
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) return { status: 'unavailable' }
    const generation = AbortSignal.any([signal, peer.signal, lease.signal, this.lifetime.signal])
    try {
      generation.throwIfAborted()
      const result = await authority.candidateRevision(lease.context, request, generation)
      return generation.aborted ? { status: 'unavailable' } : result
    } catch { return { status: 'unavailable' } }
  }

  /** Saves a project candidate only; this endpoint cannot publish an asset. */
  @Remote({ resources: {
    dataosDemand: (request: SaveCandidateRequest) => request.port.demandId,
    dataosProduct: (request: SaveCandidateRequest) => JSON.stringify([request.port.productRef.domainId, request.port.productRef.id]),
  } })
  async saveCandidate(request: SaveCandidateRequest, signal: AbortSignal): Promise<SaveCandidateResult> {
    const unavailable: SaveCandidateResult = { status: 'unavailable', authorized: false }
    const peer = this.ctx.invocation?.peer
    if (!peer) return unavailable
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) return unavailable
    const generation = AbortSignal.any([signal, peer.signal, lease.signal, this.lifetime.signal])
    try {
      generation.throwIfAborted()
      const result = await authority.saveCandidate(lease.context, request, generation)
      return generation.aborted ? unavailable : result
    } catch { return unavailable }
  }

  @Remote({ resources: {
    dataosDemand: (request: CandidateRecoveryRequest) => request.port.demandId,
    dataosProduct: (request: CandidateRecoveryRequest) => JSON.stringify([request.port.productRef.domainId, request.port.productRef.id]),
  } })
  async recoverCandidate(request: CandidateRecoveryRequest, signal: AbortSignal): Promise<CandidateRecoveryResult> {
    const peer = this.ctx.invocation?.peer
    if (!peer) return { status: 'unavailable' }
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) return { status: 'unavailable' }
    const generation = AbortSignal.any([signal, peer.signal, lease.signal, this.lifetime.signal])
    try {
      generation.throwIfAborted()
      const result = await authority.recoverCandidate(lease.context, request, generation)
      return generation.aborted ? { status: 'unavailable' } : result
    } catch { return { status: 'unavailable' } }
  }

  @Remote({ resources: {
    dataosDemand: (request: CandidateListRequest) => request.port.demandId,
    dataosProduct: (request: CandidateListRequest) => JSON.stringify([request.port.productRef.domainId, request.port.productRef.id]),
  } })
  async listCandidates(request:CandidateListRequest,signal:AbortSignal):Promise<CandidateListResult>{
    const unavailable:CandidateListResult={status:'unavailable',authorized:false}
    const peer=this.ctx.invocation?.peer
    if(!peer)return unavailable
    const authority=this.ctx.dataosAuthority
    const lease=authority.lease(peer)
    if(!lease||!authority.listCandidates)return unavailable
    const generation=AbortSignal.any([signal,peer.signal,lease.signal,this.lifetime.signal])
    try{
      generation.throwIfAborted()
      const result=await authority.listCandidates(lease.context,request,generation)
      return generation.aborted?unavailable:result
    }catch{return unavailable}
  }

  /** Assigned project roster stays live only for the current trusted authorization generation.
   * This is a snapshot plus invalidation, not a continuously updated demand event subscription. */
  @Remote({mode:'stream'})
  async *followAssignedWork(request:WorkListRequest,signal:AbortSignal):AsyncIterable<WorkListFrame>{
    const unavailable:WorkListFrame={status:'unavailable'}
    const peer=this.ctx.invocation?.peer
    const validId=(value:unknown,max:number)=>typeof value==='string'&&value.trim().length>0&&value.length<=max
    if(!peer||!request||!(request.scope==='assigned'||((request.scope==='session'||request.scope==='analysis')&&validId(request.sessionId,256))||(request.scope==='demand-analysis'&&validId(request.projectId,512)&&validId(request.demandId,512)))){yield unavailable;return}
    const authority=this.ctx.dataosAuthority
    const lease=authority.lease(peer)
    if(!lease||!authority.listAssignedWork||((request.scope==='analysis'||request.scope==='demand-analysis')&&!authority.readAnalysis)){yield unavailable;return}
    const lifetime=AbortSignal.any([signal,peer.signal,this.lifetime.signal])
    const generation=AbortSignal.any([lifetime,lease.signal])
    try{
      let previous:string|undefined
      // Roster only: bounded re-observation of the trusted DB projection lets a
      // committed answer or receipt from another actor/process reach My Work.
      // Exact-session and evidence snapshots keep their existing semantics.
      while(!generation.aborted){
        let wake:(()=>void)|undefined
        const invalidated=new Promise<WorkListFrame>(resolve=>{
          wake=()=>resolve(unavailable)
          if(generation.aborted)wake()
          else generation.addEventListener('abort',wake,{once:true})
        })
        try{
          const read=request.scope==='demand-analysis'?authority.readAnalysis!(lease.context,generation,{projectId:request.projectId,demandId:request.demandId}):request.scope==='analysis'?authority.readAnalysis!(lease.context,generation,request.sessionId):authority.listAssignedWork(lease.context,generation,request.scope==='session'?request.sessionId:undefined)
          const result=await Promise.race([invalidated,read])
          if(lifetime.aborted)return
          if(generation.aborted||result.status!=='available'){yield unavailable;return}
          const fingerprint=JSON.stringify(result)
          if(fingerprint!==previous){previous=fingerprint;yield result}
          if(request.scope!=='assigned'){await invalidated;break}
        }finally{if(wake)generation.removeEventListener('abort',wake)}
        // No overlapping reads and no unchanged payloads; an abort clears the timer.
        await delay(8_000,undefined,{signal:generation})
      }
      if(!lifetime.aborted)yield unavailable
    }catch{if(!lifetime.aborted)yield unavailable}
  }

  /** Independent read-only assignment from the deployment-authorized recipient. */
  @Remote({mode:'stream'})
  async *followProfessionalWork(request:ProfessionalWorkRequest,signal:AbortSignal):AsyncIterable<ProfessionalWorkFrame>{
    const unavailable:ProfessionalWorkFrame={status:'unavailable'}
    const peer=this.ctx.invocation?.peer
    if(!peer||!request||request.scope!=='professional'){yield unavailable;return}
    const authority=this.ctx.dataosAuthority
    const lease=authority.lease(peer)
    if(!lease||!authority.listProfessionalWork){yield unavailable;return}
    const lifetime=AbortSignal.any([signal,peer.signal,this.lifetime.signal])
    const generation=AbortSignal.any([lifetime,lease.signal])
    let wake:(()=>void)|undefined
    const invalidated=new Promise<ProfessionalWorkFrame>(resolve=>{
      wake=()=>resolve(unavailable)
      if(generation.aborted)wake()
      else generation.addEventListener('abort',wake,{once:true})
    })
    try{
      const frame=await Promise.race([invalidated,authority.listProfessionalWork(lease.context,generation)])
      if(lifetime.aborted)return
      if(generation.aborted||frame.status!=='available'){yield unavailable;return}
      yield frame
      await invalidated
      if(!lifetime.aborted)yield unavailable
    }catch{if(!lifetime.aborted)yield unavailable}
    finally{if(wake)generation.removeEventListener('abort',wake)}
  }

  /** Current business recipient snapshot; clear on authorization invalidation. */
  @Remote({mode:'stream'})
  async *followBusinessQuestions(request:BusinessQuestionListRequest,signal:AbortSignal):AsyncIterable<BusinessQuestionFrame>{
    const unavailable:BusinessQuestionFrame={status:'unavailable'}
    const peer=this.ctx.invocation?.peer
    if(!peer||!request||request.scope!=='business'){yield unavailable;return}
    const authority=this.ctx.dataosAuthority
    const lease=authority.lease(peer)
    if(!lease||!authority.listBusinessQuestions||!authority.answerBusinessQuestion){yield unavailable;return}
    const lifetime=AbortSignal.any([signal,peer.signal,this.lifetime.signal])
    const generation=AbortSignal.any([lifetime,lease.signal])
    let wake:(()=>void)|undefined
    const invalidated=new Promise<BusinessQuestionFrame>(resolve=>{
      wake=()=>resolve(unavailable)
      if(generation.aborted)wake()
      else generation.addEventListener('abort',wake,{once:true})
    })
    try{
      const frame=await Promise.race([invalidated,authority.listBusinessQuestions(lease.context,generation)])
      if(lifetime.aborted)return
      if(generation.aborted||frame.status!=='available'){yield unavailable;return}
      yield frame
      await invalidated
      if(!lifetime.aborted)yield unavailable
    }catch{if(!lifetime.aborted)yield unavailable}
    finally{if(wake)generation.removeEventListener('abort',wake)}
  }

  /** Confirm a business answer, not an Agreement approval or completed Agent turn. */
  @Remote({resources:{dataosBusinessQuestion:(request:BusinessAnswerRequest)=>request.requestId}})
  async answerBusinessQuestion(request:BusinessAnswerRequest,signal:AbortSignal):Promise<BusinessAnswerResult>{
    const unavailable:BusinessAnswerResult={status:'unavailable',authorized:false}
    const peer=this.ctx.invocation?.peer
    if(!peer)return unavailable
    const authority=this.ctx.dataosAuthority
    const lease=authority.lease(peer)
    if(!lease||!authority.answerBusinessQuestion)return unavailable
    const generation=AbortSignal.any([signal,peer.signal,lease.signal,this.lifetime.signal])
    try{
      generation.throwIfAborted()
      const result=await authority.answerBusinessQuestion(lease.context,request,generation)
      return generation.aborted?unavailable:result
    }catch{return unavailable}
  }

  /** Read published metadata and clear it on any trusted authorization invalidation. */
  @Remote({ mode: 'stream', resources: {
    dataosDemand: (request: PortRequest) => request.demandId,
    dataosProduct: (request: PortRequest) => JSON.stringify([request.productRef.domainId, request.productRef.id]),
  } })
  async *followPort(request: PortRequest, signal: AbortSignal): AsyncIterable<PortFrame> {
    const peer = this.ctx.invocation?.peer
    if (!peer) { yield { status: 'unavailable' }; return }
    const lifetime = AbortSignal.any([signal, peer.signal, this.lifetime.signal])
    const authority = this.ctx.dataosAuthority
    const lease = authority.lease(peer)
    if (!lease) { yield { status: 'unavailable' }; return }
    const generation = AbortSignal.any([lifetime, lease.signal])
    let wake: (() => void) | undefined
    const invalidated = new Promise<PortFrame>(resolve => {
      wake = () => resolve({ status: 'unavailable' })
      if (generation.aborted) wake()
      else generation.addEventListener('abort', wake, { once: true })
    })
    try {
      const frame = await Promise.race([
        invalidated,
        authority.readPort(lease.context, request, generation),
      ])
      if (lifetime.aborted) return
      if (generation.aborted || frame.status === 'unavailable') {
        yield { status: 'unavailable' }
        return
      }
      yield frame
      await invalidated
      if (!lifetime.aborted) yield { status: 'unavailable' }
    } catch {
      if (!lifetime.aborted) yield { status: 'unavailable' }
    } finally {
      if (wake) generation.removeEventListener('abort', wake)
    }
  }
}
