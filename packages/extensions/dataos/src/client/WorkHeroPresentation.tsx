import {useContext,type ReactNode} from 'react'
import {GovernanceEvidenceContext} from './GovernanceEvidenceContext.ts'
import css from './Workbench.module.css'

/** Visible task-first blank Session presentation only. Native composer and its
 * permission, model, attachment, approval and send controls stay unchanged. */
export function WorkHeroPresentation({sessionId,occurrence,workspaceReady,controls,children}:{sessionId?:string|undefined;occurrence:'main'|'embedded';workspaceReady:boolean;controls:ReactNode;children:ReactNode}){
 const context=useContext(GovernanceEvidenceContext)
 if(occurrence!=='main'||!context||!sessionId||context.work.sessionId!==sessionId)return <>{children}</>
 return <section aria-label="AI 委托准备" className={css.aiStart}>
  <div><strong>委托 AI</strong><p>选择当前工作中的证据，或说明希望 AI 完成的任务。</p></div>
  {workspaceReady?<details className={css.aiEnvironment}><summary>执行环境</summary>{controls}</details>:<><small role="status">请先选择执行环境。</small>{controls}</>}
 </section>
}
