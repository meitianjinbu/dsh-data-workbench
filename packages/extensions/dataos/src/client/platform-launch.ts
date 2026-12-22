import type {ProfessionalPlatformTarget,ProfessionalWorkItem} from '../types.ts'
import {canUseProfessionalPlatformRole,decodeProfessionalPlatformTargets,decodeProfessionalWork,matchesProfessionalReference,professionalReference} from '../professional-work.ts'
import type {ProfessionalWorkFollower} from './authorized-work-stream.ts'

export type VerifyPlatformLaunch=(item:ProfessionalWorkItem,target:ProfessionalPlatformTarget,signal:AbortSignal)=>Promise<boolean>

/** An independent Host observation, never the passive roster cache. It confirms
 * only the exact entry and handoff version at the time of a human launch/reload. */
export async function verifyPlatformLaunch(follow:ProfessionalWorkFollower,item:ProfessionalWorkItem,target:ProfessionalPlatformTarget,signal:AbortSignal):Promise<boolean>{
 const reference=professionalReference(item)
 const descriptor=decodeProfessionalPlatformTargets([target])?.[0]
 if(!reference||!descriptor||!canUseProfessionalPlatformRole(reference.ownerRole)||signal.aborted)return false
 const controller=new AbortController()
 const generation=AbortSignal.any([signal,controller.signal,AbortSignal.timeout(10_000)])
 let allowed=false
 try{
  for await(const value of follow(generation,()=>controller.abort())){
   if(generation.aborted)return false
   const frame=decodeProfessionalWork(value)
   if(frame?.status!=='available')return false
   const matches=frame.items.filter(row=>matchesProfessionalReference(row,reference))
   const current=matches.length===1?matches[0]:undefined
   if(!current)return false
   const targets=current.platformTargets?.filter(row=>row.id===descriptor.id&&row.platform===descriptor.platform&&row.label===descriptor.label&&row.url===descriptor.url)
   allowed=targets?.length===1
   break
  }
  return allowed&&!generation.aborted
 }catch(error){/* an unavailable carrier cannot grant launch */}
 finally{controller.abort()}
 return false
}
