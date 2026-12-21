import {createContext,useContext,useEffect,useState} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {PropsRuntime} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {AssignedWork,WorkListFrame} from '../types.ts'
import {matchesWorkDemand,verifySessionWork} from './assigned-work.ts'
import {attentionPresentation} from './execution-attention.ts'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
export type FollowSessionWork=((sessionId:string,signal:AbortSignal,onCarrierLost:()=>void)=>AsyncIterable<WorkListFrame>)&{readonly isCurrent?:(sessionId:string,frame:unknown)=>boolean}
type ScopeState={sessionId:string;work:AssignedWork|undefined}
export function useSessionWork(sessionId:string|undefined,follow:FollowSessionWork):AssignedWork|undefined{
 const [state,setState]=useState<ScopeState>()
 useEffect(()=>{
  setState(undefined)
  if(!sessionId)return
  const controller=new AbortController()
  void(async()=>{
   try{
    for await(const value of follow(sessionId,controller.signal,()=>{
     if(!controller.signal.aborted)setState(undefined)
    })){
     if(controller.signal.aborted)return
     if(follow.isCurrent&&!follow.isCurrent(sessionId,value))continue
     const work=verifySessionWork(value,sessionId)
     setState({sessionId,work})
     if(!work)return
    }
   }catch{/* unavailable */}
   if(!controller.signal.aborted)setState(undefined)
  })()
  return()=>controller.abort()
 },[sessionId,follow])
 return state?.sessionId===sessionId?state?.work:undefined
}
/** Exact Session whose outer collaboration carrier already owns work navigation. */
export const CollaborationHeaderSession=createContext<string|undefined>(undefined)
export function WorkHeader({sessionId,followSessionWork,openAnalysis,returnToWork}:PropsRuntime<'conversation.session.header.actions'>&{followSessionWork:FollowSessionWork;openAnalysis?:(sessionId:PropsRuntime<'conversation.session.header.actions'>['sessionId'])=>void;returnToWork?:(work:AssignedWork)=>void}){
 const carrierSession=useContext(CollaborationHeaderSession)
 const work=useSessionWork(carrierSession===sessionId?undefined:sessionId,followSessionWork)
 if(!work)return null
 return <span style={{display:'inline-flex',alignItems:'center',gap:6}}><span title={'项目 '+work.projectId+' / '+work.title+' / 需求 '+work.demandId} aria-label={'当前项目 '+work.projectId+'，工作 '+work.title} style={{display:'inline-flex',minWidth:0,maxWidth:180,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}><Tag tone="info">项目 {work.projectId}</Tag></span>{returnToWork&&<Button size="sm" variant="ghost" aria-label="返回需求工作区" onClick={()=>returnToWork(work)}>返回需求</Button>}{openAnalysis&&<Button size="sm" variant="ghost" onClick={()=>openAnalysis(sessionId)}>需求调查</Button>}</span>
}
export function WorkScopeLine({work,sessionId,demandId}:{work:AssignedWork|undefined;sessionId:string;demandId:string}){
 const exact=matchesWorkDemand(work,sessionId,demandId)
 return <div aria-label="工作情境" style={{display:'grid',gap:4,marginBottom:10,overflowWrap:'anywhere'}}>
  {exact&&work?<><div><Tag tone="info">项目 {work.projectId}</Tag></div><strong>{work.title}</strong><small>需求 {work.demandId} · r{work.revision}</small></>:<><div><Tag tone="warning">{work?'工作情境不一致':'未确认工作归属'}</Tag></div><small>当前对象需求 {demandId}。仅展示已授权对象，向 AI 会话引用需先确认同一工作归属。</small></>}
 </div>
}

/** Ambient decision context is read-only; never renders a second answer channel. */
export function DecisionScopeLine({work,sessionId,pending}:{work:AssignedWork|undefined;sessionId:string;pending:unknown}){
 if(!work||work.sessionId!==sessionId||!pending||typeof pending!=='object'||
  !('sessionId' in pending)||pending.sessionId!==sessionId||
  !('key' in pending)||typeof pending.key!=='string'||!pending.key||
  ('answerable' in pending&&pending.answerable===false))return null
 const presentation=attentionPresentation(sessionId,'decision',{running:undefined,pendingInteraction:pending,completionUnread:false,completionFailed:false})
 return <section aria-label="决策工作情境" style={{display:'grid',gap:4,marginBlockEnd:6,padding:'8px 12px',border:'1px solid var(--dsw-alias-border-l2,currentColor)',borderRadius:8,overflowWrap:'anywhere'}}>
  <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><Tag tone="warning">{presentation.label}</Tag><strong>{work.title}</strong></div>
  <small>项目 {work.projectId} / 需求 {work.demandId} · r{work.revision}</small>
  <small>仅处理当前原生请求，不代表业务验收或发布。</small>
 </section>
}
export function DecisionWorkContext({sessionId,useSessionStatus,followSessionWork}:PropsRuntime<'conversation.decision.context'>&{followSessionWork:FollowSessionWork}){
 const pending=useSessionStatus(snapshot=>snapshot.get(sessionId)?.pendingInteraction)
 const work=useSessionWork(pending?sessionId:undefined,followSessionWork)
 return <DecisionScopeLine work={work} sessionId={sessionId} pending={pending}/>
}
