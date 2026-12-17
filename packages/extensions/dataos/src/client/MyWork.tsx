import {useMemo} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {PropsRuntime} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {Context} from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import {AssignedWorkPanel,type FollowAssignedWork} from './AssignedWorkPanel.tsx'
import type {FollowSessionWork} from './WorkScope.tsx'
import {BusinessQuestionPanel,useBusinessQuestions,type SubmitBusinessAnswer} from './BusinessQuestionPanel.tsx'
import type {BusinessQuestionFollower} from './authorized-work-stream.ts'
import {attentionPresentation,executionAttention} from './execution-attention.ts'
import css from './Workbench.module.css'

export function MyWork({useSessions,useWorkspaces,useSessionStatus,openSession,followAssignedWork,followAnalysis,followBusinessQuestions,submitBusinessAnswer,view='home'}:PropsRuntime<'main'>&{
 openSession:Context['uiWorkspace']['openSession'];followAssignedWork:FollowAssignedWork;followAnalysis:FollowSessionWork;followBusinessQuestions:BusinessQuestionFollower;submitBusinessAnswer:SubmitBusinessAnswer;view?:'home'|'projects'
}){
 const inbox=useBusinessQuestions(followBusinessQuestions)
 const sessions=useSessions(s=>s)
 const workspaces=useWorkspaces(s=>s)
 const statuses=useSessionStatus(s=>s)
 const rows=useMemo(()=>executionAttention(sessions.ids.flatMap(id=>{const row=sessions.byId[id];return row?[row]:[]}),statuses,new Set(workspaces.archivedSessionIds)),[sessions,statuses,workspaces.archivedSessionIds])
 const ready=sessions.phase==='ready'&&workspaces.phase==='ready'
 const business=inbox.seen||inbox.state.status==='available'
 const heading=business||view==='home'?'我的工作':'项目交付'
 return <main aria-label="DataOS 我的工作" className={css.main} data-dataos-shell="workspace">
  <header className={css.top}><span>{business||view==='home'?'个人空间':'项目空间'} / {heading}</span></header>
  <div className={css.body}>
   <div className={css.workHeader}><h1 className={css.heading}>{heading}</h1></div>
   {!inbox.seen&&inbox.state.status==='loading'?<div className={css.panel}><p role="status">正在确认工作权限…</p><Button variant="outline" onClick={inbox.refresh}>重新读取</Button></div>:
    business?<div className={css.panel}><BusinessQuestionPanel inbox={inbox} submit={submitBusinessAnswer}/></div>:
    <AssignedWorkPanel key={view} view={view} follow={followAssignedWork} followAnalysis={followAnalysis} attentionOrder={ready?rows.map(row=>row.id):[]} sessionAvailable={id=>ready&&rows.some(row=>row.id===id)} attention={id=>{const row=rows.find(row=>row.id===id);return ready&&row?attentionPresentation(row.id,row.attention,statuses.get(row.id)):undefined}} openSession={id=>{const row=rows.find(row=>row.id===id);if(row)openSession(row.id)}}/>}
  </div>
 </main>
}
