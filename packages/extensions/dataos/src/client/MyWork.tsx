import {useLayoutEffect,useMemo,useState,useSyncExternalStore} from 'react'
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
import type {BusinessQuestionFollower,FollowDemandAnalysis,ProfessionalWorkFollower} from './authorized-work-stream.ts'
import {attentionPresentation,executionAttention,resumableExecutionRows} from './execution-attention.ts'
import type {AssignedWork} from '../types.ts'
import type {WorkbenchNavigation} from './workbench-navigation.ts'
import type {RenderProjectContracts} from './DemandAnalysisPanel.tsx'
import type {SubmitProfessionalReview,StopProfessionalReview} from './ProfessionalDelegation.tsx'
import {ProfessionalWork,useProfessionalWork} from './ProfessionalWork.tsx'
import type {OpenPlatformPage} from './PlatformPage.tsx'
import type {VerifyPlatformLaunch} from './platform-launch.ts'
import css from './Workbench.module.css'

export function MyWork({useSessions,useWorkspaces,useSessionStatus,openSession,followAssignedWork,observeAssignedWork=followAssignedWork,followAnalysis,followDemandAnalysis,followBusinessQuestions,followProfessionalWork,submitBusinessAnswer,submitProfessionalReview,stopProfessionalReview,view='home',navigation,closeFocus,openInvestigation,renderContracts,openPlatform,verifyPlatform,enterImmersive}:PropsRuntime<'main'>&{
 openSession:Context['uiWorkspace']['openSession'];followAssignedWork:FollowAssignedWork;observeAssignedWork?:FollowAssignedWork;followAnalysis:FollowSessionWork;followDemandAnalysis?:FollowDemandAnalysis;followBusinessQuestions:BusinessQuestionFollower;followProfessionalWork:ProfessionalWorkFollower;submitBusinessAnswer:SubmitBusinessAnswer;submitProfessionalReview?:SubmitProfessionalReview;stopProfessionalReview?:StopProfessionalReview;view?:'home'|'projects'|'focus';navigation:WorkbenchNavigation;closeFocus?:()=>void;openInvestigation?:(work:AssignedWork)=>void;renderContracts?:RenderProjectContracts;openPlatform?:OpenPlatformPage;verifyPlatform?:VerifyPlatformLaunch;enterImmersive?:()=>void|(()=>void)
}){
 const intent=useSyncExternalStore(navigation.subscribe,navigation.getSnapshot,navigation.getSnapshot)
 const focusTarget=view==='focus'?intent.focus?.target:undefined
 const selectedFollow=view==='focus'?intent.focus?.follow??followAssignedWork:followAssignedWork
 const initialProject=view==='projects'?intent.returnProject:undefined
 const inbox=useBusinessQuestions(followBusinessQuestions)
 const sessions=useSessions(s=>s)
 const workspaces=useWorkspaces(s=>s)
 const statuses=useSessionStatus(s=>s)
 const catalog=useMemo(()=>sessions.ids.flatMap(id=>{const row=sessions.byId[id];return row?[row]:[]}),[sessions])
 const archived=useMemo(()=>new Set(workspaces.archivedSessionIds),[workspaces.archivedSessionIds])
 const resumable=useMemo(()=>resumableExecutionRows(catalog,archived),[catalog,archived])
 const rows=useMemo(()=>executionAttention(catalog,statuses,archived),[catalog,statuses,archived])
 const ready=sessions.phase==='ready'&&workspaces.phase==='ready'
 const business=inbox.seen||inbox.state.status==='available'
 const professional=useProfessionalWork(followProfessionalWork,view==='home'&&!inbox.seen&&inbox.state.status==='unavailable')
 const professionalVisible=view==='home'&&!business&&(professional.seen||professional.frame?.status==='available')
 const [professionalFocus,setProfessionalFocus]=useState(false)
 const immersive=professionalFocus&&professionalVisible&&professional.frame?.status==='available'
 useLayoutEffect(()=>{if(immersive)return enterImmersive?.()},[immersive,enterImmersive])
 const heading=business||view==='home'?'我的工作':view==='focus'?'需求调查':'项目交付'
 return <main aria-label={'DataOS '+heading} className={css.main} data-dataos-shell="workspace" data-professional-mode={professionalVisible||undefined} data-professional-immersive={immersive||undefined}>
  {!immersive&&<header className={css.top}>{professionalVisible?<div className={css.professionalShellHeader}><small>个人空间</small><h1>{heading}</h1></div>:<span>{business||view==='home'?'个人空间':'项目空间'} / {heading}</span>}</header>}
  <div className={css.body}>
   {!immersive&&!professionalVisible&&<div className={css.workHeader}><h1 className={css.heading}>{heading}</h1></div>}
   {!inbox.seen&&inbox.state.status==='loading'?<div className={css.panel}><p role="status">正在确认工作权限…</p><Button variant="outline" onClick={inbox.refresh}>重新读取</Button></div>:
    business?<div className={css.panel}><BusinessQuestionPanel inbox={inbox} submit={submitBusinessAnswer}/></div>:
    professionalVisible?<ProfessionalWork work={professional} onImmersiveChange={setProfessionalFocus} {...(submitProfessionalReview?{submitReview:submitProfessionalReview}:{})} {...(stopProfessionalReview?{stopReview:stopProfessionalReview}:{})} {...(openPlatform?{openPlatform}:{})} {...(verifyPlatform?{verifyPlatform}:{})}/>:
    view==='focus'&&!focusTarget?<div className={css.panel}><p role="status">未选择授权需求。</p><Button onClick={closeFocus}>返回工作清单</Button></div>:
    <AssignedWorkPanel {...(renderContracts?{renderContracts}:{})} key={view+':'+intent.revision} view={view==='projects'?'projects':'home'} {...(focusTarget===undefined?{}:{focusTarget})} {...(closeFocus===undefined?{}:{onCloseFocus:closeFocus})} {...(openInvestigation===undefined?{}:{onOpenInvestigation:openInvestigation})} {...(initialProject===undefined?{}:{initialProject})} follow={selectedFollow} observe={view==='focus'?selectedFollow:observeAssignedWork} followAnalysis={followAnalysis} {...(followDemandAnalysis?{followDemandAnalysis}:{})} attentionOrder={ready?rows.map(row=>row.id):[]} sessionAvailable={id=>ready&&resumable.some(row=>row.id===id)} attention={id=>{const row=rows.find(row=>row.id===id);return ready&&row?attentionPresentation(row.id,row.attention,statuses.get(row.id)):undefined}} openSession={id=>{const row=resumable.find(row=>row.id===id);if(ready&&row)openSession(row.id)}}/>}
  </div>
 </main>
}
