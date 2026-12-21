import {useEffect,useMemo,useRef,useState} from 'react'
import {Button,Input,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork,WorkListFrame} from '../types.ts'
import {orderAssignedWork,sameWorkBinding,sameDomainSnapshot,verifyAssignedWork} from './assigned-work.ts'
import {workAttentionGroup,type AttentionPresentation} from './execution-attention.ts'
import {DemandAnalysisPanel,type RenderProjectContracts} from './DemandAnalysisPanel.tsx'
import type {FollowSessionWork} from './WorkScope.tsx'
import {observeAuthorizedWork,type WorkFollower,type FollowDemandAnalysis} from './authorized-work-stream.ts'
import {projectDirectory,workInProject,exactFocusWork,type WorkTarget} from './workbench-projection.ts'
import css from './Workbench.module.css'
export type FollowAssignedWork=WorkFollower
const statusLabels:Record<string,string>={SUBMITTED:'已提交',ANALYZING:'需求分析',READY_FOR_REVIEW:'待审阅',FULFILLED:'已交付',BASELINED:'已冻结基线',HANDED_OFF:'交付阶段',CLOSED:'已关闭'}
export function AssignedWorkPanel({follow,observe=follow,sessionAvailable,openSession,attention,attentionOrder,followAnalysis,followDemandAnalysis,view='home',focusTarget,onCloseFocus,onOpenInvestigation,initialProject='',renderContracts}:{
 follow:FollowAssignedWork;observe?:FollowAssignedWork;sessionAvailable:(id:string)=>boolean;openSession:(id:string)=>void;attention:(id:string)=>AttentionPresentation|undefined;attentionOrder:readonly string[];followAnalysis?:FollowSessionWork;followDemandAnalysis?:FollowDemandAnalysis;view?:'home'|'projects';focusTarget?:WorkTarget;onCloseFocus?:()=>void;onOpenInvestigation?:(work:AssignedWork)=>void;initialProject?:string;renderContracts?:RenderProjectContracts
}){
 const [frame,setFrame]=useState<WorkListFrame>()
 const [refresh,setRefresh]=useState(0)
 const [project,setProject]=useState(initialProject)
 const [query,setQuery]=useState('')
 const [error,setError]=useState('')
 const [opening,setOpening]=useState<string>()
 const [selected,setSelected]=useState<AssignedWork>()
 const live=useRef<Extract<WorkListFrame,{status:'available'}>|undefined>(undefined)
 const openingController=useRef<AbortController|undefined>(undefined)
 const openingTarget=useRef<AssignedWork|undefined>(undefined)
 useEffect(()=>{
  const controller=new AbortController()
  live.current=undefined;setFrame(undefined);setError('')
  const withdraw=()=>{live.current=undefined;openingController.current?.abort();setFrame(undefined)}
  const unavailable=()=>{live.current=undefined;openingController.current?.abort();setFrame({status:'unavailable'})}
  observeAuthorizedWork(observe,controller.signal,withdraw,value=>{
   const verified=verifyAssignedWork(value)
   if(!verified){unavailable();return false}
   live.current=verified;setFrame(verified)
   const target=openingTarget.current
   if(target&&!verified.items.some(row=>sameWorkBinding(row,target)))openingController.current?.abort()
   return true
  },unavailable)
  return()=>{controller.abort();openingController.current?.abort();live.current=undefined}
 },[observe,refresh])
 function refreshRoster(){
  live.current=undefined;setFrame(undefined)
  if(observe.refresh)observe.refresh();else setRefresh(v=>v+1)
 }
 const directory=useMemo(()=>projectDirectory(frame),[frame])
 const projects=directory.map(entry=>entry.projectId)
 const projectMissing=project!==''&&!projects.includes(project)
 const scoped=project?workInProject(frame,project):view==='home'&&frame?.status==='available'?frame.items:[]
 const visible=orderAssignedWork(scoped.filter(item=>!query.trim()||[item.title,item.demandId,item.projectId].some(v=>v.toLowerCase().includes(query.trim().toLowerCase()))),attentionOrder)
 const selectedWork=focusTarget?exactFocusWork(frame,focusTarget):selected&&visible.find(row=>sameDomainSnapshot(row,selected))
 const presented=visible.map(item=>({item,presentation:item.sessionId&&sessionAvailable(item.sessionId)?attention(item.sessionId):undefined}))
 const groups=([
  {id:'human',name:'需要人工处理',rows:presented.filter(row=>workAttentionGroup(row.item,row.presentation)==='human')},
  {id:'handoff',name:'待 AI 接续',rows:presented.filter(row=>workAttentionGroup(row.item,row.presentation)==='handoff')},
  {id:'other',name:'其他项目工作',rows:presented.filter(row=>workAttentionGroup(row.item,row.presentation)==='other')},
 ] as const)
 async function resume(item:AssignedWork){
  if(openingController.current||!item.sessionId||!sessionAvailable(item.sessionId)||!live.current?.items.some(row=>sameWorkBinding(row,item)))return
  const controller=new AbortController()
  openingController.current=controller;openingTarget.current=item;setOpening(item.demandId);setError('')
  try{
   let authorized=false
   for await(const value of follow(controller.signal,()=>controller.abort())){
    const verified=verifyAssignedWork(value)
    authorized=!!verified?.items.some(row=>sameWorkBinding(row,item))
    break
   }
   if(controller.signal.aborted)return
   if(!authorized||!live.current?.items.some(row=>sameWorkBinding(row,item))||!sessionAvailable(item.sessionId)){
    setError('工作归属或会话已变化，请刷新后重试。');refreshRoster();return
   }
   openSession(item.sessionId)
  }catch{if(!controller.signal.aborted)setError('无法确认当前工作授权，请刷新后重试。')}
  finally{controller.abort();if(openingController.current===controller){openingController.current=undefined;openingTarget.current=undefined;setOpening(undefined)}}
 }
 return <section aria-label="项目工作空间" className={css.workList}>
  {selectedWork&&followAnalysis?<div data-dataos-carrier="investigation" className={css.workList}>
   <DemandAnalysisPanel primary {...(renderContracts?{renderContracts}:{})} key={JSON.stringify([selectedWork.projectId,selectedWork.demandId,selectedWork.sessionId])} work={selectedWork} follow={followAnalysis} {...(followDemandAnalysis?{followDemand:followDemandAnalysis}:{})} onClose={()=>{if(onCloseFocus)onCloseFocus();else setSelected(undefined)}} {...(selectedWork.sessionId&&sessionAvailable(selectedWork.sessionId)?{onResume:()=>void resume(selectedWork),resumeBusy:!!opening}:{})}/>
  </div>:focusTarget?<div className={css.panel}><p role="status">{frame===undefined?'正在重新核对需求工作权限…':'当前需求授权或执行会话绑定已变化，无法恢复工作区。'}</p><Button size="sm" variant="outline" onClick={onCloseFocus}>返回工作清单</Button></div>:<div className={css.panel} data-dataos-carrier="collection">
   <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginBottom:16}}><div><h2 style={{margin:0,fontSize:18}}>{view==='projects'?'项目目录':'项目工作'}</h2>{frame?.status==='available'&&<small>{view==='projects'?'选择项目后进入对应工作情境':'当前分配给你的需求 · 数据 BP'}</small>}</div><Button size="sm" variant="outline" disabled={!!opening} onClick={refreshRoster}>刷新工作</Button></header>
   {!frame?<p role="status">正在读取授权项目工作…</p>:frame.status==='unavailable'?<p role="status">项目工作清单不可用。不会从执行会话推断项目归属。</p>:<>
    {view==='projects'&&!project?<><div className={css.projectGrid}>{directory.map(entry=><button type="button" key={entry.projectId} aria-label={'进入项目 '+entry.projectId} className={css.projectCard} onClick={()=>{setProject(entry.projectId);setSelected(undefined);setQuery('')}}><strong>{entry.projectId}</strong><small>{entry.workCount} 项已分配需求</small></button>)}</div>{!directory.length&&<p role="status">当前授权清单没有项目工作。</p>}</>:<>
     <div className={css.filters}>
      {view==='projects'?<><Button variant="ghost" size="sm" onClick={()=>{setProject('');setSelected(undefined);setQuery('')}}>所有项目</Button>{!projectMissing&&<strong>{project}</strong>}</>:<label>项目空间 <select value={project} disabled={!!opening} onChange={e=>{setProject(e.currentTarget.value);setSelected(undefined)}}><option value="">全部已授权项目</option>{projectMissing&&<option value={project} disabled>所选项目不可见</option>}{projects.map(id=><option key={id} value={id}>{id}</option>)}</select></label>}
      <Input aria-label="搜索项目工作" placeholder="搜索需求标题" value={query} onChange={e=>setQuery(e.currentTarget.value)}/>
     </div>
     {projectMissing?<p role="status">所选项目当前不在授权清单中。请主动选择其他项目。</p>:visible.length===0?<p role="status">当前授权清单无匹配工作。</p>:<div className={css.workList} style={{marginTop:20}}>{groups.filter(group=>group.rows.length||group.id==='human').map(group=><section key={group.name} aria-label={group.name} className={css.workGroup}><h3 style={{margin:0,fontSize:14}}>{group.name} · {group.rows.length}</h3>{group.rows.length?group.rows.map(({item,presentation})=><article key={item.demandId} className={css.workCard} data-attention-group={group.id}>
      <div style={{display:'grid',gap:6,minWidth:0,overflowWrap:'anywhere'}}><strong>{item.title}</strong><small>项目 {item.projectId} · r{item.revision}</small><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Tag>{statusLabels[item.status]??item.status}</Tag>{presentation&&<Tag tone={presentation.urgent?'warning':'neutral'}>{presentation.label}</Tag>}{item.resumePending&&<Tag tone="info">协作答复待 AI 接续</Tag>}</div>{presentation?.urgent?<small>需进入当前协作查看请求和依据。</small>:item.resumePending?<small>答复已记录；接收尚未确认。</small>:null}</div>
      <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{followAnalysis&&(item.sessionId||followDemandAnalysis)&&<Button size="sm" variant={presentation?.urgent&&item.sessionId&&sessionAvailable(item.sessionId)?'outline':'primary'} disabled={!!opening} onClick={()=>{if(onOpenInvestigation)onOpenInvestigation(item);else setSelected(item)}}>查看需求调查</Button>}{item.sessionId&&sessionAvailable(item.sessionId)?<Button size="sm" variant={presentation?.urgent?'primary':'outline'} disabled={!!opening} onClick={()=>void resume(item)}>{opening===item.demandId?'正在确认授权…':presentation?.action??(item.resumePending?'进入 AI 协作':'继续工作')}</Button>:<small>{item.sessionId?'已绑定会话当前不可用':'尚未绑定执行会话'}</small>}</div>
     </article>):<small>当前筛选范围无此类已知事项。</small>}</section>)}</div>}
    </>}
    {frame.hasMore&&<small>当前展示前 50 项已分配需求，项目筛选仅作用于此清单。</small>}
   </>}
  </div>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
