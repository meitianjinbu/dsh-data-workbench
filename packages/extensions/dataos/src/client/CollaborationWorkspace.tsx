import {useEffect,useRef,useState,type ReactNode} from 'react'
import type {QuoteSummary} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork} from '../types.ts'
import type {PropsRuntime} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import {DemandAnalysisPanel} from './DemandAnalysisPanel.tsx'
import {CollaborationHeaderSession,useSessionWork,type FollowSessionWork} from './WorkScope.tsx'
import css from './Workbench.module.css'
import type {GovernanceReference} from '../governance-reference.ts'
import {GovernanceEvidenceContext,matchesGovernanceWork,type GovernanceFocus} from './GovernanceEvidenceContext.ts'

type Mode='domain'|'split'|'execution'
type CarrierProps={
 sessionId:string|undefined
 work:AssignedWork|undefined
 followAnalysis:FollowSessionWork
 insertQuote:(text:string,summary:QuoteSummary)=>boolean
 returnToWork:(work:AssignedWork)=>void
 pending?:unknown
 children:ReactNode
}
function actionable(pending:unknown,sessionId:string|undefined):boolean{
 return !!sessionId&&!!pending&&typeof pending==='object'&&'sessionId' in pending&&pending.sessionId===sessionId&&'key' in pending&&typeof pending.key==='string'&&!!pending.key&&(!('answerable' in pending)||pending.answerable!==false)
}

/** Domain-first carrier around ONE resident native execution subtree.
 * No second composer, no shadow Agent state, no session selection or permission in UI state.
 * The exact Session work lease controls whether any domain content may be mounted.
 */
export function CollaborationWorkspace({sessionId,work,followAnalysis,insertQuote,returnToWork,pending,children}:CarrierProps){
 const exact=work&&sessionId&&work.sessionId===sessionId?work:undefined
 const binding=exact?JSON.stringify([exact.projectId,exact.demandId,sessionId]):undefined
 const [choice,setChoice]=useState<{binding:string;mode:Mode}>()
 const [governance,setGovernance]=useState<GovernanceFocus&{binding:string}>()
 const evidenceFocus=governance?.binding===binding?governance:undefined
 useEffect(()=>{setGovernance(previous=>previous?.binding===binding?previous:undefined)},[binding])
 const live=useRef<string|undefined>(undefined)
 live.current=binding
 const pendingDecision=!!exact&&actionable(pending,sessionId)
 const preferred=choice&&choice.binding===binding?choice.mode:'domain'
 const mode:Mode=preferred==='domain'&&pendingDecision?'split':preferred
 function select(mode:Mode){if(binding&&live.current===binding)setChoice({binding,mode})}
 const locate=(reference:GovernanceReference)=>{
  if(!exact||!binding||live.current!==binding||!matchesGovernanceWork(exact,reference))return
  setGovernance(previous=>({binding,reference,sequence:(previous?.sequence??0)+1}))
  select('split')
 }
 const quote=(text:string,summary:QuoteSummary):boolean=>{
  if(!binding||live.current!==binding)return false
  try{
   if(!insertQuote(text,summary))return false
   select('split')
   return true
  }catch{return false}
 }
 return <section className={exact?css.collaborationWorkspace:css.collaborationPassthrough}
   aria-label={exact?'AI 协作工作台':undefined} data-dataos-collaboration-mode={exact?mode:undefined}>
  {exact&&<header className={css.collaborationToolbar}>
   <div className={css.collaborationIdentity}><span title={exact.demandId}>项目 {exact.projectId} / AI 协作</span><strong>{exact.title}</strong></div>
   <div className={css.collaborationModes} role="group" aria-label="协作视图">
    <button type="button" aria-pressed={mode==='domain'} disabled={pendingDecision} onClick={()=>select('domain')}>调查工作台</button>
    <button type="button" aria-pressed={mode==='split'} onClick={()=>select('split')}>协同执行</button>
    <button type="button" aria-pressed={mode==='execution'} onClick={()=>select('execution')}>专注 AI 执行</button>
   </div>
   {mode==='execution'&&<button type="button" className={css.collaborationReturn} onClick={()=>{if(live.current===binding)returnToWork(exact)}}>返回需求工作区</button>}
   {pendingDecision&&<span className={css.collaborationDecision} role="status">有待处理的原生请求</span>}
  </header>}
  <div className={exact?css.collaborationBody:css.collaborationPassthrough}>
   {exact&&<div className={css.collaborationDomain} hidden={mode==='execution'} data-dataos-domain-pane="">
    <DemandAnalysisPanel primary contextHeader key={binding} work={exact} follow={followAnalysis} insertQuote={quote} {...(evidenceFocus?{evidenceFocus}:{})}
     onClose={()=>{if(live.current===binding)returnToWork(exact)}} closeLabel="返回需求工作区"/>
   </div>}
   {/* Keep a stable key and parent so the native editor, history, tool cards,
       queued submissions and decision overlays remain owned by DSH. */}
   <div key="native" className={exact?css.collaborationExecution:css.collaborationPassthrough} data-dataos-execution-pane="" hidden={!!exact&&mode==='domain'}>
    <CollaborationHeaderSession.Provider value={exact?.sessionId??undefined}><GovernanceEvidenceContext.Provider value={exact?{work:exact,locate}:undefined}>{children}</GovernanceEvidenceContext.Provider></CollaborationHeaderSession.Provider>
   </div>
  </div>
 </section>
}

/** Main shell composition only; embedded subagent occurrences and unbound
 * work keep their original native tree. Session attribution comes from Remote. */
export function DataOSCollaborationFrame({sessionId,useSessionStatus,inputActions,children,followSessionWork,followAnalysis,returnToWork}:PropsRuntime<'conversation.workspace.frame'>&{
 followSessionWork:FollowSessionWork;followAnalysis:FollowSessionWork;returnToWork:(work:AssignedWork)=>void;children:ReactNode
}){
 const work=useSessionWork(sessionId,followSessionWork)
 const pending=useSessionStatus(s=>sessionId===undefined?undefined:s.get(sessionId)?.pendingInteraction)
 return <CollaborationWorkspace sessionId={sessionId} work={work} followAnalysis={followAnalysis} pending={pending}
  insertQuote={(text,summary)=>inputActions?.insertQuote(text,summary)??false} returnToWork={returnToWork}>{children}</CollaborationWorkspace>
}
