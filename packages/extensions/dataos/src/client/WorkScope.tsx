import {useEffect,useState} from 'react'
import {Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {PropsRuntime} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {AssignedWork,WorkListFrame} from '../types.ts'
import {matchesWorkDemand,verifySessionWork} from './assigned-work.ts'
export type FollowSessionWork=(sessionId:string,signal:AbortSignal)=>AsyncIterable<WorkListFrame>
type ScopeState={sessionId:string;work:AssignedWork|undefined}
export function useSessionWork(sessionId:string|undefined,follow:FollowSessionWork):AssignedWork|undefined{
 const [state,setState]=useState<ScopeState>()
 useEffect(()=>{
  setState(undefined)
  if(!sessionId)return
  const controller=new AbortController()
  void(async()=>{
   try{
    for await(const value of follow(sessionId,controller.signal)){
     if(controller.signal.aborted)return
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
export function WorkHeader({sessionId,followSessionWork}:PropsRuntime<'conversation.session.header.actions'>&{followSessionWork:FollowSessionWork}){
 const work=useSessionWork(sessionId,followSessionWork)
 if(!work)return null
 return <span title={'项目 '+work.projectId+' / '+work.title+' / 需求 '+work.demandId} aria-label={'当前项目 '+work.projectId+'，工作 '+work.title} style={{display:'inline-flex',minWidth:0,maxWidth:180,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}><Tag tone="info">项目 {work.projectId}</Tag></span>
}
export function WorkScopeLine({work,sessionId,demandId}:{work:AssignedWork|undefined;sessionId:string;demandId:string}){
 const exact=matchesWorkDemand(work,sessionId,demandId)
 return <div aria-label="工作情境" style={{display:'grid',gap:4,marginBottom:10,overflowWrap:'anywhere'}}>
  {exact&&work?<><div><Tag tone="info">项目 {work.projectId}</Tag></div><strong>{work.title}</strong><small>需求 {work.demandId} · r{work.revision}</small></>:<><div><Tag tone="warning">{work?'工作情境不一致':'未确认工作归属'}</Tag></div><small>当前对象需求 {demandId}。仅展示已授权对象，向 AI 会话引用需先确认同一工作归属。</small></>}
 </div>
}
