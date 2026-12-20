import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork,AnalysisSnapshot,ContractCatalog} from '../types.ts'
import type {FollowSessionWork} from './WorkScope.tsx'
import {analysisQuote} from './work-navigation.ts'
import type {FollowDemandAnalysis} from './authorized-work-stream.ts'
import {sameWorkBinding,sameDomainSnapshot,verifyAssignedWork} from './assigned-work.ts'
import css from './Workbench.module.css'
import {DeliveryJourney} from './DeliveryJourney.tsx'

export type RenderProjectContracts=(catalog:ContractCatalog,onClose:()=>void)=>ReactNode
const issueStatus:Readonly<Record<string,string>>={OPEN:'待调查',INVESTIGATING:'调查中',WAITING_DECISION:'待人工判断',VERIFYING:'验证中',RESOLVED:'已解决',DEFERRED:'已延期',NOT_APPLICABLE:'不适用'}
const agentStatus:Readonly<Record<NonNullable<AnalysisSnapshot['execution']>['agent'],string>>={running:'AI 执行中',idle:'Agent 已授权 · 空闲','not-authorized':'当前无有效 Agent 授权',unavailable:'Agent 状态不可用'}
const resumeStatus:Readonly<Record<NonNullable<AnalysisSnapshot['execution']>['resume'],string>>={pending:'存在待恢复事件',empty:'无待恢复事件',unavailable:'待恢复状态不可用'}
const collaborationStatus:Readonly<Record<string,string>>={OPEN:'待答复',ANSWERED:'已答复',CANCELLED:'已取消'}
/** No approval surface. An exact authorized snapshot is discarded on carrier loss. */
export function DemandAnalysisPanel({work,follow,followDemand,onClose,onResume,insertQuote,resumeBusy=false,primary=false,renderContracts,closeLabel,contextHeader=false}:{work:AssignedWork;follow:FollowSessionWork;followDemand?:FollowDemandAnalysis;onClose:()=>void;onResume?:()=>void;insertQuote?:(text:string)=>boolean;resumeBusy?:boolean;primary?:boolean;renderContracts?:RenderProjectContracts;closeLabel?:string;contextHeader?:boolean}){
 const [state,setState]=useState<{binding:string;value:AnalysisSnapshot|null}>()
 const [refresh,setRefresh]=useState(0)
 const [studio,setStudio]=useState(false)
 const [quoting,setQuoting]=useState(false)
 const [quoteStatus,setQuoteStatus]=useState('')
 const quoteController=useRef<AbortController|undefined>(undefined)
 const latest=useRef<AnalysisSnapshot|undefined>(undefined)
 const binding=JSON.stringify([work.projectId,work.demandId,work.sessionId,work.revision,refresh])
 useEffect(()=>{
  setState(undefined);latest.current=undefined;setQuoteStatus('')
  if(!work.sessionId&&!followDemand){setState({binding,value:null});return}
  const controller=new AbortController()
  void(async()=>{
   try{
    const lost=()=>{if(!controller.signal.aborted){latest.current=undefined;quoteController.current?.abort();setState(undefined)}}
    const stream=followDemand?followDemand({projectId:work.projectId,demandId:work.demandId},controller.signal,lost):follow(work.sessionId!,controller.signal,lost)
    for await(const value of stream){
     if(controller.signal.aborted)return
     const frame=verifyAssignedWork(value),row=frame?.items[0]
     if(!frame?.analysis||!row||!sameDomainSnapshot(row,work)||row.revision<work.revision){latest.current=undefined;quoteController.current?.abort();setState({binding,value:null});return}
     latest.current=frame.analysis;setState({binding,value:frame.analysis})
    }
   }catch{/* unavailable */}
   if(!controller.signal.aborted){latest.current=undefined;quoteController.current?.abort();setState({binding,value:null})}
  })()
  return()=>{controller.abort();quoteController.current?.abort();latest.current=undefined}
 },[binding,follow,followDemand,work])
 const current=state?.binding===binding?state.value:undefined
 useEffect(()=>{if(!current)setStudio(false)},[current===undefined||current===null])
 const pendingIssues=current?.issues.filter(i=>!i.stale&&!['RESOLVED','DEFERRED','NOT_APPLICABLE'].includes(i.status)).length??0
 const pendingRequests=current?.collaboration.filter(q=>!q.stale&&q.status==='OPEN').length??0
 async function quote(issueId?:string){
  if(!insertQuote||!work.sessionId||!current||latest.current!==current||quoteController.current)return
  if(!analysisQuote(work,current,work.sessionId,issueId))return
  const controller=new AbortController();quoteController.current=controller;setQuoting(true);setQuoteStatus('')
  try{
   for await(const raw of follow(work.sessionId,controller.signal,()=>controller.abort())){
    if(controller.signal.aborted||latest.current!==current)return
    const frame=verifyAssignedWork(raw),row=frame?.items[0],fresh=frame?.analysis
    if(!row||!fresh||!sameWorkBinding(row,work)||fresh.revision!==current.revision||JSON.stringify({...fresh,execution:undefined})!==JSON.stringify({...current,execution:undefined})){
     latest.current=undefined;setState({binding,value:null});setQuoteStatus('调查已变化或授权不可用，未引用。请刷新后重试。');return
    }
    const text=analysisQuote(work,fresh,work.sessionId,issueId)
    setQuoteStatus(text&&insertQuote(text)?'已将调查引用加入当前 AI 会话草稿；尚未发送。':'当前会话无法接收引用，未发送。');return
   }
   if(!controller.signal.aborted)setQuoteStatus('未取得当前授权调查，未引用。')
  }catch{if(!controller.signal.aborted)setQuoteStatus('调查授权核对失败，未引用。')}
  finally{controller.abort();if(quoteController.current===controller){quoteController.current=undefined;setQuoting(false)}}
 }
 if(primary&&studio&&current?.contractCatalog&&renderContracts)return renderContracts(current.contractCatalog,()=>setStudio(false))
 return <section aria-label="需求分析工作区" className={primary?css.investigation:undefined} style={{display:'grid',gap:14,border:primary?'1px solid #e1e7ef':'1px solid var(--dsw-alias-border-l2)',padding:primary?24:16,borderRadius:10,overflowWrap:'anywhere'}}>
  <header style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h2 style={{margin:0,fontSize:18}}>{contextHeader?'需求调查':'需求分析 · '+work.title}</h2>{!contextHeader&&<small>项目 {work.projectId} / {work.demandId}</small>}</div><div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>{onResume&&work.sessionId&&current&&<Button size="sm" variant="primary" disabled={resumeBusy||quoting} onClick={()=>{if(latest.current===current)onResume()}}>{primary?'进入 AI 协作':'返回原生协作会话'}</Button>}{primary&&renderContracts&&current?.contractCatalog?.status==='available'&&<Button size="sm" variant="outline" onClick={()=>{if(latest.current===current)setStudio(true)}}>查看可复用契约</Button>}<Button size="sm" variant="outline" disabled={quoting||resumeBusy} onClick={()=>{latest.current=undefined;setState(undefined);setRefresh(v=>v+1)}}>刷新调查</Button><Button size="sm" variant="ghost" onClick={onClose}>{closeLabel??(primary?'返回工作清单':'关闭调查')}</Button></div></header>
  {current===undefined?<p role="status">正在读取授权调查…</p>:current===null?<p role="status">当前需求调查不可用，请重新确认工作授权。</p>:<>
   <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><Tag tone={pendingIssues?'warning':'neutral'}>待处理问题 {pendingIssues}{current.hasMore?'（摘要）':''}</Tag><Tag tone={pendingRequests?'warning':'neutral'}>待答复 {pendingRequests}{current.hasMore?'（摘要）':''}</Tag><small>r{current.revision} · 调查快照</small></div>
   {primary&&<DeliveryJourney key={current.demandId+':'+current.revision} analysis={current}/>}
   {current.sessionId===null&&<Tag>尚未启动 AI 执行会话</Tag>}
   {current.execution&&<div aria-label="执行状态快照" style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><Tag tone={current.execution.agent==='not-authorized'?'warning':'neutral'}>{agentStatus[current.execution.agent]}</Tag><Tag tone={current.execution.resume==='pending'?'warning':'neutral'}>{resumeStatus[current.execution.resume]}</Tag></div>}
   <div className={primary?css.investigationGrid:undefined}><div style={{display:'grid',gap:18,minWidth:0}}><section className={primary?css.investigationBlock:undefined} aria-label="业务目标" style={{display:'grid',gap:6}}><strong>业务目标与消费场景</strong>{work.sessionId&&insertQuote&&<Button size="sm" variant="outline" disabled={quoting} onClick={()=>void quote()}>引用需求到 AI 会话</Button>}{current.intent?<><p style={{margin:0}}>{current.intent.goal}</p>{current.intent.scenarios.map((s,i)=><small key={i}>{s}</small>)}</>:<p>尚无意图草稿。</p>}</section>
   <section className={primary?css.investigationBlock:undefined} aria-label="待解决问题与证据" style={{display:'grid',gap:8}}><strong>待解决问题与调查依据</strong>{!current.issues.length?<small>当前无已记录问题。</small>:current.issues.map(i=><article key={i.id} style={{display:'grid',gap:6,padding:'10px 0',borderBottom:'1px solid var(--dsw-alias-border-l2)'}}><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><strong>{i.question}</strong><Tag tone={i.stale?'warning':'neutral'}>{i.stale?'意图已变化':issueStatus[i.status]??i.status}</Tag></div>{i.evidence.length?<details><summary>查看调查依据（{i.evidence.length}）</summary>{i.evidence.map(e=><p key={e.evidenceId} style={{margin:'6px 0'}}>{e.sourceId} · r{e.revision} · {e.outcome==='PASS'?'支持证据':'反例证据'}{i.stale?' · 已失效':''}</p>)}{i.hasMoreEvidence&&<small>证据仅展示前20项，反例优先。</small>}</details>:<small>尚无已验证证据。</small>}{work.sessionId&&insertQuote&&!i.stale&&<div><Button size="sm" variant="outline" disabled={quoting} onClick={()=>void quote(i.id)}>引用此问题到 AI 会话</Button></div>}</article>)}</section>
   </div><section className={primary?css.investigationBlock:undefined} aria-label="协作请求" style={{display:'grid',gap:6}}><strong>需要协作的事项</strong>{!current.collaboration.length?<small>当前无已记录协作请求。</small>:current.collaboration.map(q=><article key={q.id}><p style={{margin:'4px 0'}}>{q.question} · {q.stale?'已失效':collaborationStatus[q.status]??q.status}</p><small>关联问题：{q.issueIds.join('、')||'未关联'}</small></article>)}</section>
   </div>{current.hasMore&&<small>当前为有界摘要，部分记录未展示。</small>}
   <small>当前为授权读取快照，调查通过不代表批准交付。{current.sessionId!==null?(contextHeader?'':' 可进入当前 AI 协作。'):' 需求独立于执行会话。'}</small>
  </>}
  {quoteStatus&&<small role="status">{quoteStatus}</small>}
 </section>
}
