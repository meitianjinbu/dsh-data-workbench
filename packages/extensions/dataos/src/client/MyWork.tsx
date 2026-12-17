import { useMemo,useState } from 'react'
import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { AssignedWorkPanel,type FollowAssignedWork } from './AssignedWorkPanel.tsx'
import type {FollowSessionWork} from './WorkScope.tsx'
import {BusinessQuestionPanel,useBusinessQuestions,type SubmitBusinessAnswer} from './BusinessQuestionPanel.tsx'
import type {BusinessQuestionFollower} from './authorized-work-stream.ts'
import { attentionPresentation,executionAttention } from './execution-attention.ts'
type Filter='attention'|'running'|'recent'
export function MyWork({useSessions,useWorkspaces,useSessionStatus,openSession,returnToConversation,followAssignedWork,followAnalysis,followBusinessQuestions,submitBusinessAnswer}:PropsRuntime<'main'> &{
 openSession:Context['uiWorkspace']['openSession'];returnToConversation:()=>void;followAssignedWork:FollowAssignedWork;followAnalysis:FollowSessionWork;followBusinessQuestions:BusinessQuestionFollower;submitBusinessAnswer:SubmitBusinessAnswer
}){
 const inbox=useBusinessQuestions(followBusinessQuestions)
 const sessions=useSessions(s=>s)
 const workspaces=useWorkspaces(s=>s)
 const statuses=useSessionStatus(s=>s)
 const [mode,setMode]=useState<'project'|'execution'>('project')
 const [filter,setFilter]=useState<Filter>('attention')
 const [query,setQuery]=useState('')
 const rows=useMemo(()=>executionAttention(sessions.ids.flatMap(id=>{const row=sessions.byId[id];return row?[row]:[]}),statuses,new Set(workspaces.archivedSessionIds)),[sessions,statuses,workspaces.archivedSessionIds])
 const needs=rows.filter(r=>r.attention==='decision'||r.attention==='failed'||r.attention==='unread')
 const running=rows.filter(r=>r.attention==='running')
 const current=filter==='attention'?needs:filter==='running'?running:rows
 const visible=current.filter(r=>r.displayTitle.toLowerCase().includes(query.trim().toLowerCase()))
 const ready=sessions.phase==='ready'&&workspaces.phase==='ready'
 if(!inbox.seen&&inbox.state.status==='loading')return <main aria-label="DataOS 我的工作" style={{height:'100%',padding:24,boxSizing:'border-box'}}><p role="status">正在确认工作权限…</p><Button variant="outline" onClick={inbox.refresh}>重新读取</Button></main>
 if(inbox.seen)return <main aria-label="DataOS 我的工作" style={{height:'100%',overflow:'auto',padding:'max(24px,var(--dsh-frame-leading-clearance,0px)) 24px 24px',boxSizing:'border-box'}}>
  <div style={{maxWidth:900,margin:'0 auto',display:'grid',gap:20}}>
   <header style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}><h1 style={{margin:0}}>我的工作</h1><Button variant="outline" onClick={returnToConversation}>返回当前会话</Button></header>
   <BusinessQuestionPanel inbox={inbox} submit={submitBusinessAnswer}/>
  </div>
 </main>
 return <main aria-label="DataOS 我的工作" style={{height:'100%',overflow:'auto',padding:'max(24px,var(--dsh-frame-leading-clearance,0px)) 24px 24px',boxSizing:'border-box'}}>
  <div style={{maxWidth:1080,margin:'0 auto',display:'grid',gap:20}}>
   <header style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center'}}><div><small>DataOS / 个人工作入口</small><h1 style={{margin:'6px 0'}}>我的工作</h1><p style={{margin:0}}>按注意力需求恢复 AI 协同现场</p></div><Button variant="outline" onClick={returnToConversation}>返回当前会话</Button></header>
   <nav aria-label="工作入口" style={{display:'flex',gap:8,flexWrap:'wrap'}}><Button variant={mode==='project'?'outline':'ghost'} aria-pressed={mode==='project'} onClick={()=>setMode('project')}>项目工作</Button><Button variant={mode==='execution'?'outline':'ghost'} aria-pressed={mode==='execution'} onClick={()=>setMode('execution')}>执行会话</Button></nav>
   {mode==='project'?<AssignedWorkPanel follow={followAssignedWork} followAnalysis={followAnalysis} attentionOrder={ready?rows.map(row=>row.id):[]} sessionAvailable={id=>ready&&rows.some(row=>row.id===id)} attention={id=>{const row=rows.find(row=>row.id===id);return ready&&row?attentionPresentation(row.id,row.attention,statuses.get(row.id)):undefined}} openSession={id=>{const row=rows.find(row=>row.id===id);if(row)openSession(row.id)}}/>:<><div role="note"><small>执行会话视角，不代表领域项目归属。</small></div>
   <nav aria-label="工作注意力筛选" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}>
    {([{id:'attention',label:'需要我关注',count:needs.length},{id:'running',label:'AI 正在执行',count:running.length},{id:'recent',label:'可继续的会话',count:rows.length}] as const).map(item=><Button key={item.id} variant={filter===item.id?'outline':'ghost'} aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}><span style={{display:'grid',gap:5,textAlign:'start',padding:5}}><small>{item.label}</small><strong style={{fontSize:22}}>{ready?item.count:'—'}</strong></span></Button>)}
   </nav>
   <section aria-label="执行会话清单" style={{display:'grid',gap:12}}>
    <Input aria-label="搜索执行会话" placeholder="搜索会话名称" value={query} onChange={e=>setQuery(e.currentTarget.value)}/>
    {!ready?<p role="status">原生会话或工作空间清单尚未就绪。</p>:visible.length===0?<p role="status">{query?'无匹配会话':filter==='attention'?'当前没有已知的待关注执行会话。':filter==='running'?'当前没有已知的执行中会话。':'当前没有可继续的会话。'}</p>:visible.map(row=>{
     const workspace=workspaces.items.find(w=>w.sessionIds.includes(row.id))
     const presentation=attentionPresentation(row.id,row.attention,statuses.get(row.id))
     return <article key={row.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12,borderBottom:'1px solid var(--dsw-alias-border-default,currentColor)',padding:'12px 0'}}>
      <div style={{display:'grid',gap:6,minWidth:0,overflowWrap:'anywhere'}}><strong>{row.displayTitle}</strong><small>执行工作空间：{workspace?.title??'未关联'}</small><div><Tag tone={presentation.urgent?'warning':'neutral'}>{presentation.label}</Tag></div></div>
      <Button size="sm" variant={row.attention==='decision'?'primary':'outline'} onClick={()=>openSession(row.id)}>{presentation.action}</Button>
     </article>
    })}
   </section></>}
  </div>
 </main>
}
export function MyWorkIcon({size}:PropsRuntime<'sidebar.panellist'>){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M9 5V3h6v2M8 11l2 2 4-4M8 17h8"/></svg>
}
