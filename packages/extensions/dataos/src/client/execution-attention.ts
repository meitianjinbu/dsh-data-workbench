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
/** Native catalog membership and archive state determine resumability. A blank
 * idle Session has no attention item, but may be bound to an authorized Demand.
 * This function establishes availability only, never domain authorization. */
export function resumableExecutionRows<Id extends string>(rows:readonly ExecutionRow<Id>[],archived:ReadonlySet<Id>):ExecutionRow<Id>[]{
 return rows.filter(row=>!archived.has(row.id))
}
export function executionAttention<Id extends string>(
 rows:readonly ExecutionRow<Id>[],status:ReadonlyMap<Id,ExecutionStatus>,archived:ReadonlySet<Id>
):AttentionRow<Id>[]{
 return resumableExecutionRows(rows,archived).flatMap(row=>{
   const state=status.get(row.id)
   const running=state?.running??row.running
   const attention:Attention=state?.pendingInteraction?'decision':state?.completionUnread&&state.completionFailed?'failed':running?'running':state?.completionUnread?'unread':'recent'
   if(row.blank&&attention==='recent')return []
   return [{...row,attention}]
 }).sort((a,b)=>priority[a.attention]-priority[b.attention]||b.updatedAt-a.updatedAt||a.id.localeCompare(b.id))
}

export interface AttentionPresentation {label:string;action:string;urgent:boolean}
const generic:Record<Attention,AttentionPresentation>={
 decision:{label:'待人工处理',action:'进入会话处理',urgent:true},
 failed:{label:'执行异常未读',action:'查看执行异常',urgent:true},
 running:{label:'AI 执行中',action:'查看执行进展',urgent:false},
 unread:{label:'有未读完成',action:'查看执行结果',urgent:false},
 recent:{label:'最近会话',action:'继续工作',urgent:false},
}
/** Navigation only: the native composer still owns the request and its decision. */
export function attentionPresentation(sessionId:string,attention:Attention,status:ExecutionStatus|undefined):AttentionPresentation{
 const pending=status?.pendingInteraction
 if(attention!=='decision'||!pending||typeof pending!=='object'||
  !('sessionId' in pending)||pending.sessionId!==sessionId||
  !('key' in pending)||typeof pending.key!=='string'||!pending.key||
  !('kind' in pending)||('answerable' in pending&&pending.answerable===false))return generic[attention]
 switch(pending.kind){
  case 'question':return {label:'待补充信息',action:'回答问题',urgent:true}
  case 'plan-review':return {label:'待审阅方案',action:'审阅方案',urgent:true}
  case 'approval':return {label:'待操作审批',action:'查看审批',urgent:true}
  default:return generic.decision
 }
}

/** Human attention outranks a simultaneous durable handoff. An unacknowledged
 * event means work can be picked up, not that an Agent is running or has completed it. */
export function workAttentionGroup(work:{resumePending?:true},native:AttentionPresentation|undefined):'human'|'handoff'|'other'{
 return native?.urgent?'human':work.resumePending===true?'handoff':'other'
}
