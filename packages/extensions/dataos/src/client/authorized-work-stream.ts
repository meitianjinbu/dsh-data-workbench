import type { RemoteStream, RemoteStreamItem, RemoteStreamOptions } from '@deepseek-ai/dsh-api-gateway/client'
import type { WorkListFrame, ProfessionalWorkFrame, BusinessQuestionFrame, DemandScope, PortFrame, OwnedAssetFrame, OwnedAssetQuery } from '../types.ts'
import { verifyAssignedWork } from './assigned-work.ts'
import {decodeProfessionalWork} from '../professional-work.ts'
import {decodeBusinessQuestions} from '../business-questions.ts'
import {decodeOwnedAssetFrame} from '../owned-assets.ts'

type WorkStream<F> = AsyncIterable<Pick<RemoteStreamItem<F>, 'value' | 'signal' | 'accept'>> & Pick<RemoteStream<F>, 'dispose'>
type CreateStream<F> = (options: RemoteStreamOptions<F>) => WorkStream<F>
/** Passive sharing is opt-in; ordinary followers always open an independent read. */
export type AuthorizedFollower<F> = ((signal: AbortSignal, onCarrierLost: () => void) => AsyncIterable<F>) & {
 readonly observe?:(signal:AbortSignal,onCarrierLost:()=>void,receive:(frame:F)=>void)=>void
 readonly refresh?:()=>void
 readonly isCurrent?:(frame:unknown)=>boolean
}
type Follower<F> = AuthorizedFollower<F>
export type ProfessionalWorkFollower=Follower<ProfessionalWorkFrame>
export type WorkFollower=Follower<WorkListFrame>
export type FollowDemandAnalysis=(scope:DemandScope,signal:AbortSignal,onCarrierLost:()=>void)=>AsyncIterable<WorkListFrame>
export type BusinessQuestionFollower=Follower<BusinessQuestionFrame>

/** Deliver each role snapshot within its carrier generation. Shared observers
 * reconcile synchronously so a disappearing question always cancels its lease;
 * independent followers retain normal terminal semantics.
 * @param follow - authorized display follower.
 * @param signal - view lifetime.
 * @param lost - synchronous withdrawal handler.
 * @param receive - frame handler; false terminates an independent reader.
 * @param ended - independent reader failure or completion handler.
 * @returns nothing; the signal owns the subscription. */
export function observeAuthorizedWork<F>(follow:AuthorizedFollower<F>,signal:AbortSignal,lost:()=>void,receive:(frame:F)=>boolean,ended:()=>void):void{
 if(signal.aborted)return
 const withdraw=()=>{if(!signal.aborted)lost()}
 if(follow.observe){follow.observe(signal,withdraw,frame=>{if(!signal.aborted)receive(frame)});return}
 void(async()=>{
  try{
   for await(const frame of follow(signal,withdraw)){
    if(signal.aborted)return
    if(follow.isCurrent&&!follow.isCurrent(frame))continue
    if(!receive(frame))return
   }
  }catch{/* authorized view is unavailable */}
  if(!signal.aborted)ended()
 })()
}

/** Follow authorized snapshots with native DSH carrier recovery. A carrier loss withdraws
 * the current projection immediately; explicit denial and malformed frames are terminal.
 * @param create - native Remote stream factory.
 * @param open - generated Remote for one exact assigned or session scope.
 * @returns a cancellable follower; the caller clears its projection on carrier loss.
 */
function createAuthorizedFollower<F>(create:CreateStream<F>,open:(signal:AbortSignal)=>AsyncIterable<F>,decode:(value:unknown)=>F|undefined,unavailable:F,name:string):Follower<F>{
  return async function* (signal, onCarrierLost) {
    if (signal.aborted) return
    const stream = create({
      name, open,
      ended: () => new Error('Authorized work stream ended'),
      carrierFailed: () => { if (!signal.aborted) onCarrierLost() },
    })
    const cancel = () => { void stream.dispose() }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      if (signal.aborted) return
      for await (const item of stream) {
        if (signal.aborted) return
        if (item.signal.aborted) continue
        const frame = decode(item.value)
        if (!frame) { yield unavailable; return }
        item.accept()
        yield frame
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      await stream.dispose()
    }
  }
}

export function createAuthorizedWorkFollower(create:CreateStream<WorkListFrame>,open:(signal:AbortSignal)=>AsyncIterable<WorkListFrame>):WorkFollower{
 return createAuthorizedFollower(create,open,verifyAssignedWork,{status:'unavailable'},'DataOS authorized work')
}
export function createBusinessQuestionFollower(create:CreateStream<BusinessQuestionFrame>,open:(signal:AbortSignal)=>AsyncIterable<BusinessQuestionFrame>):BusinessQuestionFollower{
 return createAuthorizedFollower(create,open,decodeBusinessQuestions,{status:'unavailable'},'DataOS business questions')
}

export function createAuthorizedPortFollower(create:CreateStream<PortFrame>,open:(signal:AbortSignal)=>AsyncIterable<PortFrame>):Follower<PortFrame>{
 return createAuthorizedFollower(create,open,v=>{
  if(!v||typeof v!=='object'||!('status' in v))return undefined
  if(v.status==='unavailable')return {status:'unavailable'}
  if(v.status==='available'&&'viewJson' in v&&typeof v.viewJson==='string')return {status:'available',viewJson:v.viewJson}
  return undefined
 },{status:'unavailable'},'DataOS authorized contract')
}

export function createProfessionalWorkFollower(create:CreateStream<ProfessionalWorkFrame>,open:(signal:AbortSignal)=>AsyncIterable<ProfessionalWorkFrame>):ProfessionalWorkFollower{
 return createAuthorizedFollower(create,open,decodeProfessionalWork,{status:'unavailable'},'DataOS recipient component work')
}

export function createOwnedAssetFollower(create:CreateStream<OwnedAssetFrame>,open:(signal:AbortSignal)=>AsyncIterable<OwnedAssetFrame>,query:OwnedAssetQuery):AuthorizedFollower<OwnedAssetFrame>{
 return createAuthorizedFollower(create,open,value=>decodeOwnedAssetFrame(value,query),{status:'unavailable'},'DataOS domain asset metadata')
}
