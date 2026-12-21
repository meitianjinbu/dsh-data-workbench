import type {WorkListFrame} from '../types.ts'
import {verifySessionWork} from './assigned-work.ts'
import type {FollowSessionWork} from './WorkScope.tsx'

type Listener={wake:()=>void;withdraw:()=>void}
type Observation={
 controller:AbortController
 listeners:Set<Listener>
 latest:WorkListFrame|undefined
 version:number
 ended:boolean
}
const unavailable:WorkListFrame={status:'unavailable'}

/**
 * Coalesce passive metadata readers in one mounted Remote client. Not a
 * persistent cache or an authorization service: the existing DSH carrier
 * remains the only source, and analysis/mutations use independent reads.
 * Withdrawal is synchronous for every holder, unlike a retained resource
 * value on a failed frame. Last release discards both state and carrier.
 */
export function shareSessionWork(open:FollowSessionWork):FollowSessionWork{
 const observations=new Map<string,Observation>()
 const notify=(entry:Observation)=>{for(const listener of entry.listeners)listener.wake()}
 const withdraw=(entry:Observation)=>{
  if(entry.controller.signal.aborted)return
  entry.latest=undefined;entry.version++
  for(const listener of entry.listeners)listener.withdraw()
  notify(entry)
 }
 const start=async(sessionId:string,entry:Observation)=>{
  try{
   for await(const value of open(sessionId,entry.controller.signal,()=>withdraw(entry))){
    if(entry.controller.signal.aborted)return
    // Never publish a different Session or an analysis-bearing projection.
    if(!verifySessionWork(value,sessionId)||value.status!=='available'||value.analysis!==undefined)break
    entry.latest=value;entry.version++;notify(entry)
   }
  }catch{/* fail closed */}
  finally{
   if(!entry.controller.signal.aborted){
    withdraw(entry)
    entry.latest=unavailable;entry.version++;entry.ended=true;notify(entry)
   }
  }
 }
 return async function*(sessionId,signal,onCarrierLost){
  if(signal.aborted)return
  let entry=observations.get(sessionId)
  const first=entry===undefined
  if(!entry){
   entry={controller:new AbortController(),listeners:new Set(),latest:undefined,version:0,ended:false}
   observations.set(sessionId,entry)
  }
  const current=entry
  let wake=()=>{},seen=-1,active=true
  const listener:Listener={wake:()=>wake(),withdraw:()=>{if(active&&!signal.aborted)onCarrierLost()}}
  const release=()=>{
   if(!active)return
   active=false;current.listeners.delete(listener);wake()
   if(!current.listeners.size){
    current.latest=undefined
    if(observations.get(sessionId)===current)observations.delete(sessionId)
    current.controller.abort()
   }
  }
  current.listeners.add(listener)
  signal.addEventListener('abort',release,{once:true})
  try{
   if(first)void start(sessionId,current)
   while(active&&!signal.aborted){
    if(seen!==current.version){
     seen=current.version
     if(current.latest)yield current.latest
     if(current.ended&&seen===current.version)return
     continue
    }
    if(current.ended)return
    await new Promise<void>(resolve=>{wake=resolve})
   }
  }finally{
   signal.removeEventListener('abort',release)
   release()
  }
 }
}
