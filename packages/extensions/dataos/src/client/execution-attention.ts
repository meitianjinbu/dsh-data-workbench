/** Operational attention is a projection of native Session facts, not domain work state. */
export type Attention = 'decision'|'failed'|'running'|'unread'|'recent'
export interface ExecutionRow<Id extends string=string>{
 id:Id;displayTitle:string;running:boolean;blank:boolean;updatedAt:number
}
export interface ExecutionStatus{
 running:boolean|undefined;pendingInteraction?:unknown;completionUnread:boolean;completionFailed:boolean
}
export type AttentionRow<Id extends string> = ExecutionRow<Id>&{attention:Attention}
const priority:Record<Attention,number>={decision:0,failed:1,running:2,unread:3,recent:4}
export function executionAttention<Id extends string>(
 rows:readonly ExecutionRow<Id>[],status:ReadonlyMap<Id,ExecutionStatus>,archived:ReadonlySet<Id>
):AttentionRow<Id>[]{
 return rows.flatMap(row=>{
   if(archived.has(row.id))return []
   const state=status.get(row.id)
   const running=state?.running??row.running
   const attention:Attention=state?.pendingInteraction?'decision':state?.completionUnread&&state.completionFailed?'failed':running?'running':state?.completionUnread?'unread':'recent'
   if(row.blank&&attention==='recent')return []
   return [{...row,attention}]
 }).sort((a,b)=>priority[a.attention]-priority[b.attention]||b.updatedAt-a.updatedAt||a.id.localeCompare(b.id))
}
