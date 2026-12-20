import {decodeAnalysisSnapshot} from '../analysis-snapshot.ts'
import {record} from './contract-view.ts'
import type {AssignedWork,WorkListFrame} from '../types.ts'
const text=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=512
export function verifyAssignedWork(value:unknown):Extract<WorkListFrame,{status:'available'}>|undefined{
 if(!record(value)||value.status!=='available'||typeof value.hasMore!=='boolean'||!Array.isArray(value.items)||value.items.length>50)return undefined
 const items:AssignedWork[]=[],demands=new Set<string>(),sessions=new Set<string>()
 for(const row of value.items){
  if(!record(row)||!text(row.demandId)||!text(row.projectId)||!text(row.title)||!text(row.status)||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<1||!(row.sessionId===null||text(row.sessionId))||demands.has(row.demandId)||(row.sessionId!==null&&sessions.has(row.sessionId)))return undefined
  if(row.resumePending!==undefined&&(row.resumePending!==true||row.sessionId===null))return undefined
  demands.add(row.demandId);if(row.sessionId!==null)sessions.add(row.sessionId)
  items.push({demandId:row.demandId,projectId:row.projectId,title:row.title,status:row.status,revision:row.revision,sessionId:row.sessionId,...(row.resumePending===true?{resumePending:true as const}:{})})
 }
 if(value.analysis!==undefined){
  const work=items[0]
  if(value.hasMore||items.length!==1||!work)return undefined
  const analysis=decodeAnalysisSnapshot(value.analysis,work)
  if(!analysis)return undefined
  return {status:'available',items,hasMore:false,analysis}
 }
 return {status:'available',items,hasMore:value.hasMore}
}
export function sameWorkBinding(a:AssignedWork,b:AssignedWork):boolean{
 return a.projectId===b.projectId&&a.demandId===b.demandId&&a.sessionId!==null&&a.sessionId===b.sessionId
}

/** Domain read can match an explicitly unbound work; executing still requires a real session. */
export function sameDomainSnapshot(a:AssignedWork,b:AssignedWork):boolean{
 return a.projectId===b.projectId&&a.demandId===b.demandId&&a.sessionId===b.sessionId
}

/** Exact session lookup is deliberately independent of the bounded My Work roster. */
export function verifySessionWork(value:unknown,sessionId:string):AssignedWork|undefined{
 const frame=verifyAssignedWork(value)
 if(!frame||frame.hasMore||frame.items.length!==1)return undefined
 const row=frame.items[0]
 return row?.sessionId===sessionId?row:undefined
}
export function matchesWorkDemand(work:AssignedWork|undefined,sessionId:string,demandId:string):boolean{
 return work!==undefined&&work.sessionId===sessionId&&work.demandId===demandId
}

/** Prioritize native execution attention within an already authorized work roster.
 * An absent session is not evidence of urgency or a reason to hide domain work.
 */
export function orderAssignedWork(items:readonly AssignedWork[],orderedSessionIds:readonly string[]):AssignedWork[]{
 const ranks=new Map(orderedSessionIds.map((id,index)=>[id,index]))
 const rank=(item:AssignedWork)=>item.sessionId===null?Number.MAX_SAFE_INTEGER:ranks.get(item.sessionId)??Number.MAX_SAFE_INTEGER
 return [...items].sort((a,b)=>rank(a)-rank(b))
}
