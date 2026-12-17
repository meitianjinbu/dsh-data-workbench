import type {AssignedWork,WorkListFrame} from '../types.ts'
export type WorkbenchAudience='checking'|'business'|'bp'|'unavailable'

/** The two existing Remote capabilities establish the surface; a missing question
 * snapshot is never sufficient evidence of a professional role. A withdrawn
 * business surface must not fall through to execution or another role. */
export function workbenchAudience(business:'loading'|'available'|'unavailable',businessSeen:boolean,roster:WorkListFrame|undefined):WorkbenchAudience {
 if(businessSeen||business==='available')return 'business'
 if(business==='loading'||!roster)return 'checking'
 return roster.status==='available'?'bp':'unavailable'
}
export function projectDirectory(frame:WorkListFrame|undefined):{projectId:string;workCount:number}[]{
 const groups=new Map<string,number>()
 if(frame?.status==='available')for(const item of frame.items)groups.set(item.projectId,(groups.get(item.projectId)??0)+1)
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([projectId,workCount])=>({projectId,workCount}))
}
export function workInProject(frame:WorkListFrame|undefined,projectId:string):AssignedWork[]{
 return frame?.status==='available'&&projectId?frame.items.filter(item=>item.projectId===projectId):[]
}
