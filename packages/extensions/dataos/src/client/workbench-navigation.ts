import type {WorkTarget} from './workbench-projection.ts'
import type {WorkFollower} from './authorized-work-stream.ts'
type Origin='home'|'projects'
type Focus={target:WorkTarget;origin:Origin;follow:WorkFollower}
type NavigationSnapshot={revision:number;focus?:Focus;returnProject?:string}
const equal=(a:WorkTarget,b:WorkTarget)=>a.projectId===b.projectId&&a.demandId===b.demandId&&a.sessionId===b.sessionId
/** Scope-local route intent, not a domain cache or substitute for the native layout.
 * Stable snapshots can be subscribed to even if Cordis reuses a slot's injected props. */
export function createWorkbenchNavigation(){
 let snapshot:NavigationSnapshot={revision:0}
 const listeners=new Set<()=>void>()
 const publish=(next:Omit<NavigationSnapshot,'revision'>)=>{
  snapshot={...next,revision:snapshot.revision+1}
  for(const listener of listeners)listener()
 }
 return {
  getSnapshot:()=>snapshot,
  subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
  focus:(target:WorkTarget,follow:WorkFollower,origin?:Origin)=>{
   const previous=snapshot.focus
   publish({focus:{target,follow,origin:origin??(previous&&equal(previous.target,target)?previous.origin:'home')}})
  },
  closeFocus:():Origin=>{
   const focus=snapshot.focus
   const origin=focus?.origin??'home'
   publish(origin==='projects'&&focus?{returnProject:focus.target.projectId}:{})
   return origin
  },
  global:()=>publish({}),
 }
}
export type WorkbenchNavigation=ReturnType<typeof createWorkbenchNavigation>
