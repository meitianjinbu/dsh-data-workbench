import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Button,Tag,type QuoteSummary} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork,AnalysisSnapshot,ContractCatalog} from '../types.ts'
import type {FollowSessionWork} from './WorkScope.tsx'
import {resolveGovernanceReference,type GovernanceTarget} from '../governance-reference.ts'
import type {GovernanceFocus} from './GovernanceEvidenceContext.ts'
import {analysisQuoteReference,governanceQuoteReference} from './work-navigation.ts'
import type {FollowDemandAnalysis} from './authorized-work-stream.ts'
import {sameWorkBinding,verifyAssignedWork} from './assigned-work.ts'
import css from './Workbench.module.css'
import {DeliveryJourney} from './DeliveryJourney.tsx'
import {InvestigationIssues} from './InvestigationIssues.tsx'

export type RenderProjectContracts=(catalog:ContractCatalog,onClose:()=>void)=>ReactNode
const agentStatus:Readonly<Record<NonNullable<AnalysisSnapshot['execution']>['agent'],string>>={running:'AI 执行中',idle:'Agent 已授权 · 空闲','not-authorized':'当前无有效 Agent 授权',unavailable:'Agent 状态不可用'}
const resumeStatus:Readonly<Record<NonNullable<AnalysisSnapshot['execution']>['resume'],string>>={pending:'存在待恢复事件',empty:'无待恢复事件',unavailable:'待恢复状态不可用'}
/** No approval surface. An exact authorized snapshot is discarded on carrier loss. */
export function DemandAnalysisPanel({work,follow,followDemand,onClose,onResume,insertQuote,resumeBusy=false,primary=false,renderContracts,closeLabel,contextHeader=false,evidenceFocus}:{work:AssignedWork;follow:FollowSessionWork;followDemand?:FollowDemandAnalysis;onClose:()=>void;onResume?:()=>void;insertQuote?:(text:string,summary:QuoteSummary)=>boolean;resumeBusy?:boolean;primary?:boolean;renderContracts?:RenderProjectContracts;closeLabel?:string;contextHeader?:boolean;evidenceFocus?:GovernanceFocus}){
 const [state,setState]=useState<{binding:string;value:AnalysisSnapshot|null}>()
 const [refresh,setRefresh]=useState(0)
 const [studio,setStudio]=useState<{resumePending:boolean}>()
 const [quoting,setQuoting]=useState(false)
 const [quoteStatus,setQuoteStatus]=useState('')
 const quoteController=useRef<AbortController|undefined>(undefined)
 const latest=useRef<AnalysisSnapshot|undefined>(undefined)
 const {projectId,demandId,sessionId,revision,status,resumePending}=work
 // A receipt alone does not change the domain/catalog revision. Keep the
 // authorized editor resident; re-observe execution when returning to investigation.
 const observedResume=studio?.resumePending??(resumePending===true)
 const binding=JSON.stringify([projectId,demandId,sessionId,revision,status,observedResume,refresh,evidenceFocus?.sequence])
 useEffect(()=>{
  setState(undefined);latest.current=undefined;setQuoteStatus('')
  if(!sessionId&&!followDemand){setState({binding,value:null});return}
  const controller=new AbortController()
  void(async()=>{
   try{
    const lost=()=>{if(!controller.signal.aborted){latest.current=undefined;quoteController.current?.abort();setState(undefined)}}
    const stream=followDemand?followDemand({projectId,demandId},controller.signal,lost):follow(sessionId!,controller.signal,lost)
    for await(const value of stream){
     if(controller.signal.aborted)return
     const frame=verifyAssignedWork(value),row=frame?.items[0]
     if(!frame?.analysis||!row||row.projectId!==projectId||row.demandId!==demandId||row.sessionId!==sessionId||row.revision<revision){latest.current=undefined;quoteController.current?.abort();setState({binding,value:null});return}
     latest.current=frame.analysis;setState({binding,value:frame.analysis})
    }
   }catch{/* unavailable */}
   if(!controller.signal.aborted){latest.current=undefined;quoteController.current?.abort();setState({binding,value:null})}
  })()
  return()=>{controller.abort();quoteController.current?.abort();latest.current=undefined}
 },[binding,follow,followDemand,projectId,demandId,sessionId,revision])
 const current=state?.binding===binding?state.value:undefined
 const resolvedFocus=current&&evidenceFocus?resolveGovernanceReference(work,current,evidenceFocus.reference):undefined
 const selectedEvidence=resolvedFocus&&evidenceFocus?{kind:resolvedFocus.component?'handoff' as const:'verification' as const,id:resolvedFocus.component?.id??String(resolvedFocus.verification.revision),sequence:evidenceFocus.sequence}:undefined

 useEffect(()=>{if(!current)setStudio(undefined)},[current===undefined||current===null])
 const pendingIssues=current?.issues.filter(i=>!i.stale&&!['RESOLVED','DEFERRED','NOT_APPLICABLE'].includes(i.status)).length??0
 const pendingRequests=current?.collaboration.filter(q=>!q.stale&&q.status==='OPEN').length??0
 async function quote(target?:string|GovernanceTarget){
  if(!insertQuote||!work.sessionId||!current||latest.current!==current||quoteController.current)return
  const governance=typeof target==='object'
  const referenceFor=(row:AssignedWork,snapshot:AnalysisSnapshot,sessionId:string)=>governance?governanceQuoteReference(row,snapshot,sessionId,target):analysisQuoteReference(row,snapshot,sessionId,target)
  if(!referenceFor(work,current,work.sessionId))return
  const controller=new AbortController();quoteController.current=controller;setQuoting(true);setQuoteStatus('')
  try{
   for await(const raw of follow(work.sessionId,controller.signal,()=>controller.abort())){
    if(controller.signal.aborted||latest.current!==current)return
    const frame=verifyAssignedWork(raw),row=frame?.items[0],fresh=frame?.analysis
    if(!row||!fresh||!sameWorkBinding(row,work)||fresh.revision!==current.revision||JSON.stringify({...fresh,execution:undefined})!==JSON.stringify({...current,execution:undefined})){
     latest.current=undefined;setState({binding,value:null});setQuoteStatus('调查已变化或授权不可用，未引用。请刷新后重试。');return
    }
    const reference=referenceFor(row,fresh,work.sessionId)
    const success=governance?'已将治理证据加入当前 AI 会话草稿；尚未发送。':'已将调查引用加入当前 AI 会话草稿；尚未发送。'
    setQuoteStatus(reference&&insertQuote(reference.text,reference.summary)?success:'当前会话无法接收引用，未发送。');return
   }
   if(!controller.signal.aborted)setQuoteStatus('未取得当前授权调查，未引用。')
  }catch{if(!controller.signal.aborted)setQuoteStatus('调查授权核对失败，未引用。')}
  finally{controller.abort();if(quoteController.current===controller){quoteController.current=undefined;setQuoting(false)}}
 }
 if(primary&&studio&&current?.contractCatalog&&renderContracts)return renderContracts(current.contractCatalog,()=>setStudio(undefined))
 return <section aria-label="需求分析工作区" className={primary?css.investigation:undefined} style={{display:'grid',gap:14,border:primary?'1px solid #e1e7ef':'1px solid var(--dsw-alias-border-l2)',padding:primary?24:16,borderRadius:10,overflowWrap:'anywhere'}}>
  <header style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h2 style={{margin:0,fontSize:18}}>{contextHeader?'需求调查':'需求分析 · '+work.title}</h2>{!contextHeader&&<small>项目 {work.projectId} / {work.demandId}</small>}</div><div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>{onResume&&work.sessionId&&current&&<Button size="sm" variant="primary" disabled={resumeBusy||quoting} onClick={()=>{if(latest.current===current)onResume()}}>{primary?'进入 AI 协作':'返回原生协作会话'}</Button>}{primary&&renderContracts&&current?.contractCatalog?.status==='available'&&<Button size="sm" variant="outline" onClick={()=>{if(latest.current===current)setStudio({resumePending:resumePending===true})}}>查看可复用契约</Button>}<Button size="sm" variant="outline" disabled={quoting||resumeBusy} onClick={()=>{latest.current=undefined;setState(undefined);setRefresh(v=>v+1)}}>刷新调查</Button><Button size="sm" variant="ghost" onClick={onClose}>{closeLabel??(primary?'返回工作清单':'关闭调查')}</Button></div></header>
  {current===undefined?<p role="status">正在读取授权调查…</p>:current===null?<p role="status">当前需求调查不可用，请重新确认工作授权。</p>:<>
   <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><Tag tone={pendingIssues?'warning':'neutral'}>待处理问题 {pendingIssues}{current.hasMore?'（摘要）':''}</Tag><Tag tone={pendingRequests?'warning':'neutral'}>待答复 {pendingRequests}{current.hasMore?'（摘要）':''}</Tag><small>r{current.revision} · 调查快照</small></div>
   {evidenceFocus&&<small role="status">{resolvedFocus?'已定位当前治理证据':'治理证据已变化或不可用，请重新调查。'}</small>}
   {current.execution?.resume==='pending'&&<div className={css.handoffNotice} role="status"><div><strong>协作答复待 AI 接续</strong><small>{current.execution.agent==='running'?'AI 正在执行，但尚有接续事件未确认。':current.execution.agent==='idle'?'答复已记录，等待授权 Agent 接收。':'答复已记录，Agent 接收状态尚未确认。'}</small></div><Tag tone="info">尚未确认接收</Tag></div>}
   {primary&&<DeliveryJourney key={current.demandId+':'+current.revision+':'+(evidenceFocus?.sequence??0)+':'+(selectedEvidence?'located':'normal')} {...(selectedEvidence?{initialFocus:selectedEvidence}:{})} analysis={current} quoting={quoting} {...(work.sessionId&&insertQuote?{onQuote:(target:GovernanceTarget)=>void quote(target)}:{})}/>}
   {current.sessionId===null&&<Tag>尚未启动 AI 执行会话</Tag>}
   {current.execution&&<div aria-label="执行状态快照" style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><Tag tone={current.execution.agent==='not-authorized'?'warning':'neutral'}>{agentStatus[current.execution.agent]}</Tag><Tag tone={current.execution.resume==='pending'?'warning':'neutral'}>{resumeStatus[current.execution.resume]}</Tag></div>}
   <section className={primary?css.investigationBlock:undefined} aria-label="业务目标" style={{display:'grid',gap:6}}>
    <div className={css.investigationRow}><strong>业务目标与消费场景</strong>{work.sessionId&&insertQuote&&<Button size="sm" variant="outline" disabled={quoting} onClick={()=>void quote()}>引用需求到 AI 会话</Button>}</div>
    {current.intent?<><p style={{margin:0}}>{current.intent.goal}</p>{current.intent.scenarios.map((s,i)=><small key={i}>{s}</small>)}</>:<p>尚无意图草稿。</p>}
   </section>
   <InvestigationIssues key={binding} analysis={current} primary={primary} quoting={quoting} {...(work.sessionId&&insertQuote?{onQuote:(id:string)=>void quote(id)}:{})}/>
   {current.hasMore&&<small>当前为有界摘要，部分记录未展示。</small>}
   <small>当前为授权读取快照，调查通过不代表批准交付。{current.sessionId!==null?(contextHeader?'':' 可进入当前 AI 协作。'):' 需求独立于执行会话。'}</small>
  </>}
  {quoteStatus&&<small role="status">{quoteStatus}</small>}
 </section>
}
