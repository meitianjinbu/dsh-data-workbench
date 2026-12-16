import {useEffect,useState} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork,AnalysisSnapshot} from '../types.ts'
import type {FollowSessionWork} from './WorkScope.tsx'
import {sameWorkBinding,verifyAssignedWork} from './assigned-work.ts'

/** No approval surface. An exact authorized snapshot is discarded on carrier loss. */
export function DemandAnalysisPanel({work,follow,onClose,onResume}:{work:AssignedWork;follow:FollowSessionWork;onClose:()=>void;onResume:()=>void}){
 const [state,setState]=useState<{binding:string;value:AnalysisSnapshot|null}>()
 const [refresh,setRefresh]=useState(0)
 const binding=JSON.stringify([work.projectId,work.demandId,work.sessionId,work.revision,refresh])
 useEffect(()=>{
  setState(undefined)
  if(!work.sessionId)return
  const controller=new AbortController()
  void(async()=>{
   try{
    for await(const value of follow(work.sessionId!,controller.signal,()=>{if(!controller.signal.aborted)setState(undefined)})){
     if(controller.signal.aborted)return
     const frame=verifyAssignedWork(value),row=frame?.items[0]
     if(!frame?.analysis||!row||!sameWorkBinding(row,work)||row.revision<work.revision){setState({binding,value:null});return}
     setState({binding,value:frame.analysis})
    }
   }catch{/* unavailable */}
   if(!controller.signal.aborted)setState({binding,value:null})
  })()
  return()=>controller.abort()
 },[binding,follow,work])
 const current=state?.binding===binding?state.value:undefined
 return <section aria-label="需求分析工作区" style={{display:'grid',gap:14,border:'1px solid var(--dsw-alias-border-l2)',padding:16,borderRadius:10,overflowWrap:'anywhere'}}>
  <header style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h2 style={{margin:0,fontSize:18}}>需求分析 · {work.title}</h2><small>项目 {work.projectId} / {work.demandId}</small></div><div style={{display:'flex',gap:6}}><Button size="sm" variant="outline" onClick={()=>{setState(undefined);setRefresh(v=>v+1)}}>刷新调查</Button><Button size="sm" variant="ghost" onClick={onClose}>关闭调查</Button></div></header>
  {current===undefined?<p role="status">正在读取授权调查…</p>:current===null?<p role="status">当前需求调查不可用，请重新确认工作授权。</p>:<>
   <small>需求 r{current.revision} · 授权读取快照，非实时订阅。调查通过不代表批准交付。</small>
   <section aria-label="业务目标" style={{display:'grid',gap:6}}><strong>业务目标与消费场景</strong>{current.intent?<><p style={{margin:0}}>{current.intent.goal}</p>{current.intent.scenarios.map((s,i)=><small key={i}>{s}</small>)}</>:<p>尚无意图草稿。</p>}</section>
   <section aria-label="待解决问题与证据" style={{display:'grid',gap:8}}><strong>待解决问题与调查依据</strong>{!current.issues.length?<small>当前无已记录问题。</small>:current.issues.map(i=><article key={i.id} style={{display:'grid',gap:6,padding:'10px 0',borderBottom:'1px solid var(--dsw-alias-border-l2)'}}><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><strong>{i.question}</strong><Tag tone={i.stale?'warning':'neutral'}>{i.stale?'意图已变化':i.status}</Tag></div>{i.evidence.length?<details><summary>查看调查依据（{i.evidence.length}）</summary>{i.evidence.map(e=><p key={e.evidenceId} style={{margin:'6px 0'}}>{e.sourceId} · r{e.revision} · {e.outcome==='PASS'?'支持证据':'反例证据'}{i.stale?' · 已失效':''}</p>)}{i.hasMoreEvidence&&<small>证据仅展示前20项，反例优先。</small>}</details>:<small>尚无已验证证据。</small>}</article>)}</section>
   <section aria-label="协作请求" style={{display:'grid',gap:6}}><strong>需要协作的事项</strong>{!current.collaboration.length?<small>当前无已记录协作请求。</small>:current.collaboration.map(q=><article key={q.id}><p style={{margin:'4px 0'}}>{q.question} · {q.stale?'已失效':q.status}</p><small>关联问题：{q.issueIds.join('、')||'未关联'}</small></article>)}</section>
   {current.hasMore&&<small>当前为有界摘要，部分记录未展示。</small>}
   <small>专业调查与人机协作仍在原生会话进行；此处只读，不回答请求、不授权、不确认承诺。</small>
   <div><Button variant="primary" onClick={onResume}>返回原生协作会话</Button></div>
  </>}
 </section>
}
