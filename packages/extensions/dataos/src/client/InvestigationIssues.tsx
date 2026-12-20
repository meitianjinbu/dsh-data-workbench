import {useRef} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AnalysisSnapshot} from '../types.ts'
import css from './Workbench.module.css'

type Issue=AnalysisSnapshot['issues'][number]
const issueStatus:Readonly<Record<string,string>>={OPEN:'待调查',INVESTIGATING:'调查中',WAITING_DECISION:'待人工判断',VERIFYING:'验证中',RESOLVED:'已解决',DEFERRED:'已延期',NOT_APPLICABLE:'不适用'}
const collaborationStatus:Readonly<Record<string,string>>={OPEN:'待答复',ANSWERED:'已答复',CANCELLED:'已取消'}
const historical=(issue:Issue)=>issue.stale||['RESOLVED','DEFERRED','NOT_APPLICABLE'].includes(issue.status)
function rank(issue:Issue):number{
 if(historical(issue))return 3
 if(issue.evidence.some(e=>e.outcome==='FAIL'))return 0
 if(issue.status==='WAITING_DECISION')return 1
 return 2
}

/** Investigation evidence and collaboration are one read-only domain projection.
 * A linked request locates an already visible issue; it never answers or approves it.
 * @param props - Current authorized analysis, draft action and presentation flags.
 * @returns Issue/evidence list and linked collaboration queue.
 */
export function InvestigationIssues({analysis,primary,quoting,onQuote}:{analysis:AnalysisSnapshot;primary:boolean;quoting:boolean;onQuote?:(id:string)=>void}){
 const issueElements=useRef(new Map<string,HTMLElement>())
 const issues=[...analysis.issues].sort((a,b)=>rank(a)-rank(b))
 const requestRank=(request:AnalysisSnapshot['collaboration'][number])=>request.stale?2:Number(request.status!=='OPEN')
 const requests=[...analysis.collaboration].sort((a,b)=>requestRank(a)-requestRank(b))
 function locate(id:string){
  const element=issueElements.current.get(id)
  element?.focus({preventScroll:true})
  element?.scrollIntoView?.({block:'nearest',inline:'nearest'})
 }
 return <div className={primary?css.investigationGrid:css.investigationStack}>
  <section className={primary?css.investigationBlock:css.investigationStack} aria-label="待解决问题与证据" style={{display:'grid',gap:8}}>
   <strong>待解决问题与调查依据</strong>
   {!issues.length?<small>当前无已记录问题。</small>:issues.map(issue=>{
    const failures=issue.evidence.filter(e=>e.outcome==='FAIL')
    const support=issue.evidence.filter(e=>e.outcome==='PASS')
    return <article key={issue.id} aria-label={issue.question} tabIndex={-1} className={css.issueCard}
     ref={element=>{if(element)issueElements.current.set(issue.id,element);else issueElements.current.delete(issue.id)}}>
     <div className={css.investigationRow}><strong>{issue.question}</strong>
      <Tag tone={issue.stale?'warning':'neutral'}>{issue.stale?'意图已变化':issueStatus[issue.status]??issue.status}</Tag>
     </div>
     {issue.stale&&<small>随原意图保留，证据已失效</small>}
     {issue.evidence.length>0?<details open={failures.length>0&&!issue.stale} className={css.issueEvidence}>
      <summary><span>调查依据{issue.hasMoreEvidence?'（已展示）':''}</span><span className={css.issueCounts}>
       {failures.length>0&&<Tag tone="warning">反例 {failures.length}</Tag>}
       {support.length>0&&<Tag tone="neutral">支持 {support.length}</Tag>}
      </span></summary>
      <ul aria-label="来源与证据版本" className={css.evidenceList}>
       {[...failures,...support].map(e=><li key={e.evidenceId}>
        <Tag tone={e.outcome==='FAIL'?'warning':'neutral'}>{e.outcome==='FAIL'?'反例':'支持'}</Tag>
        <span title={e.sourceId}>{e.sourceId}</span><small>r{e.revision}</small>
       </li>)}
      </ul>
      {issue.hasMoreEvidence&&<small>仅展示部分证据，反例优先。</small>}
     </details>:<small>尚无已验证证据。</small>}
     {onQuote&&!issue.stale&&<div className={css.issueActions}><Button size="sm" variant="outline" disabled={quoting} onClick={()=>onQuote(issue.id)}>引用此问题到 AI 会话</Button></div>}
    </article>
   })}
  </section>
  <section className={primary?css.investigationBlock:css.investigationStack} aria-label="协作请求" style={{display:'grid',gap:8}}>
   <strong>需要协作的事项</strong>
   {!analysis.collaboration.length?<small>当前无已记录协作请求。</small>:requests.map(request=><article key={request.id} className={css.issueCard}>
    <p style={{margin:0}}>{request.question} · {request.stale?'已失效':collaborationStatus[request.status]??request.status}</p>
    {request.issueIds.length===0?<small>未关联问题</small>:<div className={css.issueLinks}>
     {[...new Set(request.issueIds)].map(id=>{
      const issue=issues.find(i=>i.id===id)
      return issue?<button key={id} type="button" className={css.issueLink} aria-label={'定位问题：'+issue.question} onClick={()=>locate(id)}>定位关联问题{request.issueIds.length>1?' · '+issue.question:''}</button>:<small key={id}>关联问题未包含在当前快照</small>
     })}
    </div>}
   </article>)}
  </section>
 </div>
}
