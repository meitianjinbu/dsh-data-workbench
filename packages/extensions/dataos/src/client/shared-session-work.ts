import type {WorkListFrame} from '../types.ts'
import {verifyAssignedWork,verifySessionWork} from './assigned-work.ts'
import type {FollowSessionWork} from './WorkScope.tsx'
import type {AuthorizedFollower} from './authorized-work-stream.ts'

type Frame={status:'available'|'unavailable'}
type Listener<F>={wake:()=>void;withdraw:()=>void;receive?:(frame:F)=>void}
type Observation<F>={
 generation:AbortController|undefined
 listeners:Set<Listener<F>>
 latest:F|undefined
 version:number
 ended:boolean
}

/** Only passive, exact-scope projections are coalesced. A generation owns its
 * authorized carrier and current frame. The final holder discards both.
 * Denied roster observers remain dormant until explicit refresh; Session
 * observers instead terminate. Neither path automatically retries denial. */
function observations<K,F extends Frame>(
 open:(key:K,signal:AbortSignal,lost:()=>void)=>AsyncIterable<F>,
 decode:(value:unknown,key:K)=>F|undefined,
 unavailable:F,
 remainDormant:boolean,
){
 const entries=new Map<K,Observation<F>>()
 const notify=(entry:Observation<F>)=>{for(const listener of entry.listeners)listener.wake()}
 const publish=(entry:Observation<F>,frame:F)=>{
  entry.latest=frame;entry.version++
  for(const listener of entry.listeners){
   // A synchronous receiver may explicitly withdraw or refresh the carrier.
   if(entry.latest!==frame)break
   listener.receive?.(frame)
  }
  notify(entry)
 }
 const withdraw=(entry:Observation<F>)=>{
  entry.latest=undefined;entry.version++
  for(const listener of entry.listeners)listener.withdraw()
  notify(entry)
 }
 function start(key:K,entry:Observation<F>){
  const generation=new AbortController()
  entry.generation=generation;entry.ended=false
  const current=()=>entry.generation===generation&&!generation.signal.aborted
  const end=()=>{
   if(!current())return
   entry.generation=undefined
   withdraw(entry)
   if(entries.get(key)===entry&&!entry.generation){entry.ended=true;publish(entry,unavailable)}
   generation.abort()
  }
  void(async()=>{
   try{
    for await(const raw of open(key,generation.signal,()=>{if(current())withdraw(entry)})){
     if(!current())return
     const value=decode(raw,key)
     if(value?.status!=='available'){end();return}
     publish(entry,value)
    }
   }catch{/* failed authorized carrier */}
   finally{end()}
  })()
 }
 function refresh(key:K){
  const entry=entries.get(key)
  if(!entry?.listeners.size)return
  const old=entry.generation
  entry.generation=undefined;old?.abort()
  withdraw(entry)
  if(entries.get(key)===entry&&entry.listeners.size&&!entry.generation)start(key,entry)
 }
 function hold(key:K,signal:AbortSignal,listener:Listener<F>){
  if(signal.aborted)return
  let entry=entries.get(key)
  const first=entry===undefined
  if(!entry){
   entry={generation:undefined,listeners:new Set(),latest:undefined,version:0,ended:false}
   entries.set(key,entry)
  }
  const current=entry
  let active=true
  const release=()=>{
   if(!active)return
   active=false;signal.removeEventListener('abort',release);current.listeners.delete(listener);listener.wake()
   if(!current.listeners.size){
    current.latest=undefined
    if(entries.get(key)===current)entries.delete(key)
    const old=current.generation;current.generation=undefined;old?.abort()
   }
  }
  current.listeners.add(listener)
  signal.addEventListener('abort',release,{once:true})
  if(first)start(key,current)
  else if(current.latest)listener.receive?.(current.latest)
  return {current,release}
 }
 function observe(key:K,signal:AbortSignal,lost:()=>void,receive:(frame:F)=>void){
  // Each committed frame is reconciled synchronously by action-owning views;
  // a removed subject cannot be skipped by coalescing before a later arrival.
  hold(key,signal,{wake:()=>{},withdraw:()=>{if(!signal.aborted)lost()},receive:frame=>{if(!signal.aborted)receive(frame)}})
 }
 async function* follow(key:K,signal:AbortSignal,onCarrierLost:()=>void):AsyncIterable<F>{
  let wake=()=>{},seen=-1
  const held=hold(key,signal,{wake:()=>wake(),withdraw:()=>{if(!signal.aborted)onCarrierLost()}})
  if(!held)return
  const {current,release}=held
  try{
   while(!signal.aborted){
    if(seen!==current.version){
     seen=current.version
     if(current.latest)yield current.latest
     if(!remainDormant&&current.ended&&seen===current.version)return
     continue
    }
    if(!remainDormant&&current.ended)return
    await new Promise<void>(resolve=>{wake=resolve})
   }
  }finally{release()}
 }
 return {follow,observe,refresh,isCurrent:(key:K,frame:unknown)=>frame!==undefined&&entries.get(key)?.latest===frame}
}

/** Share one role-specific passive roster within one mounted Remote client.
 * Explicit refresh withdraws all holders and replaces the carrier, even after
 * denial. Action-owning views use synchronous observe delivery; passive
 * iterator consumers must check isCurrent before applying queued frames.
 * @param open - independent native authorized follower for one roster.
 * @param decode - validator and projection for this exact roster.
 * @param unavailable - terminal non-authoritative frame.
 * @returns shared display follower with synchronous withdrawal and refresh. */
export function shareAuthorizedRoster<F extends Frame>(
 open:AuthorizedFollower<F>,decode:(value:unknown)=>F|undefined,unavailable:F,
):AuthorizedFollower<F>&{refresh:()=>void;isCurrent:(frame:unknown)=>boolean}{
 // The internal null roster key is not a decoder option. For example,
 // decodeProfessionalWork uses its second argument to control platform descriptors.
 const shared=observations((_key:null,signal,lost)=>open(signal,lost),value=>decode(value),unavailable,true)
 return Object.assign((signal:AbortSignal,lost:()=>void)=>shared.follow(null,signal,lost),{
  observe:(signal:AbortSignal,lost:()=>void,receive:(frame:F)=>void)=>shared.observe(null,signal,lost,receive),
  refresh:()=>shared.refresh(null),isCurrent:(frame:unknown)=>shared.isCurrent(null,frame),
 })
}

/** Share passive metadata by exact Session ID; never share analysis or execution
 * verification reads.
 * @param open - independent native Session follower.
 * @returns exact-Session observer with no retained snapshot on last release. */
export function shareSessionWork(open:FollowSessionWork):FollowSessionWork{
 const shared=observations(open,(value,sessionId)=>{
  const verified=verifyAssignedWork(value)
  return verified&&verified.analysis===undefined&&verifySessionWork(verified,sessionId)?verified:undefined
 },{status:'unavailable'} satisfies WorkListFrame,false)
 return Object.assign(shared.follow,{isCurrent:(sessionId:string,frame:unknown)=>shared.isCurrent(sessionId,frame)})
}
