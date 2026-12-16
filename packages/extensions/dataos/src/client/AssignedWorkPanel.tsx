import {Fragment,useEffect,useMemo,useRef,useState} from 'react'
import {Button,Input,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {AssignedWork,WorkListFrame} from '../types.ts'
import {orderAssignedWork,sameWorkBinding,verifyAssignedWork} from './assigned-work.ts'
import type {AttentionPresentation} from './execution-attention.ts'
import {DemandAnalysisPanel} from './DemandAnalysisPanel.tsx'
import type {FollowSessionWork} from './WorkScope.tsx'
import type {WorkFollower} from './authorized-work-stream.ts'
export type FollowAssignedWork=WorkFollower
const statusLabels:Record<string,string>={SUBMITTED:'已提交',ANALYZING:'需求分析',READY_FOR_REVIEW:'待审阅',FULFILLED:'已交付',BASELINED:'已基线化'}
export function AssignedWorkPanel({follow,sessionAvailable,openSession,attention,attentionOrder,followAnalysis}:{
 follow:FollowAssignedWork;sessionAvailable:(id:string)=>boolean;openSession:(id:string)=>void;attention:(id:string)=>AttentionPresentation|undefined;attentionOrder:readonly string[];followAnalysis?:FollowSessionWork
}){
 const [frame,setFrame]=useState<WorkListFrame>()
 const [refresh,setRefresh]=useState(0)
 const [project,setProject]=useState('')
 const [query,setQuery]=useState('')
 const [error,setError]=useState('')
 const [opening,setOpening]=useState<string>()
 const [selected,setSelected]=useState<AssignedWork>()
 const live=useRef<Extract<WorkListFrame,{status:'available'}>|undefined>(undefined)
 const openingController=useRef<AbortController|undefined>(undefined)
 useEffect(()=>{
  const controller=new AbortController()
  live.current=undefined;setFrame(undefined);setError('')
  void(async()=>{
   try{
    for await(const value of follow(controller.signal,()=>{
     if(controller.signal.aborted)return
     live.current=undefined;openingController.current?.abort();setFrame(undefined)
    })){
     if(controller.signal.aborted)return
     const verified=verifyAssignedWork(value)
     live.current=verified
     setFrame(verified??{status:'unavailable'})
     if(!verified){openingController.current?.abort();return}
    }
   }catch{/* unavailable below */}
   if(!controller.signal.aborted){live.current=undefined;openingController.current?.abort();setFrame({status:'unavailable'})}
  })()
  return()=>{controller.abort();openingController.current?.abort();live.current=undefined}
 },[follow,refresh])
 const projects=useMemo(()=>frame?.status==='available'?[...new Set(frame.items.map(item=>item.projectId))].sort():[],[frame])
 const projectMissing=project!==''&&!projects.includes(project)
 const visible=frame?.status==='available'?orderAssignedWork(frame.items.filter(item=>(!project||item.projectId===project)&&(!query.trim()||[item.title,item.demandId,item.projectId].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))),attentionOrder):[]
 const selectedWork=selected&&visible.find(row=>sameWorkBinding(row,selected))
 const presented=visible.map(item=>({item,presentation:item.sessionId&&sessionAvailable(item.sessionId)?attention(item.sessionId):undefined}))
 const urgent=presented.filter(row=>row.presentation?.urgent===true),other=presented.filter(row=>row.presentation?.urgent!==true)
 async function resume(item:AssignedWork){
  if(openingController.current||!item.sessionId||!sessionAvailable(item.sessionId)||!live.current?.items.some(row=>sameWorkBinding(row,item)))return
  const controller=new AbortController()
  openingController.current=controller;setOpening(item.demandId);setError('')
  try{
   let authorized=false
   for await(const value of follow(controller.signal,()=>controller.abort())){
    const verified=verifyAssignedWork(value)
    authorized=!!verified?.items.some(row=>sameWorkBinding(row,item))
    break
   }
   if(controller.signal.aborted)return
   if(!authorized||!live.current?.items.some(row=>sameWorkBinding(row,item))||!sessionAvailable(item.sessionId)){
    setError('工作归属或会话已变化，请刷新后重试。');setRefresh(v=>v+1);return
   }
   openSession(item.sessionId)
  }catch{if(!controller.signal.aborted)setError('无法确认当前工作授权，请刷新后重试。')}
  finally{controller.abort();if(openingController.current===controller){openingController.current=undefined;setOpening(undefined)}}
 }
 return <section aria-label="项目工作空间" style={{display:'grid',gap:12}}>
  <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><div><h2 style={{margin:0,fontSize:18}}>项目工作</h2><small>当前分配给你的需求 · 数据 BP 视角</small></div><Button size="sm" variant="outline" disabled={!!opening} onClick={()=>{live.current=undefined;setFrame(undefined);setRefresh(v=>v+1)}}>刷新工作</Button></header>
  {!frame?<p role="status">正在读取授权项目工作…</p>:frame.status==='unavailable'?<p role="status">项目工作清单不可用。不会从执行会话推断项目归属。</p>:<>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><label>项目空间 <select value={project} disabled={!!opening} onChange={e=>setProject(e.currentTarget.value)}><option value="">全部已授权项目</option>{projectMissing&&<option value={project} disabled>{project}（当前清单不可见）</option>}{projects.map(id=><option key={id} value={id}>{id}</option>)}</select></label><Input aria-label="搜索项目工作" placeholder="搜索需求标题" value={query} onChange={e=>setQuery(e.currentTarget.value)}/></div>
   {projectMissing?<p role="status">所选项目当前不在授权清单中。请主动选择其他项目。</p>:visible.length===0?<p role="status">当前授权清单无匹配工作。</p>:<div style={{display:'grid',gap:16}}>{([{name:'需要人工处理',rows:urgent},{name:'其他项目工作',rows:other}] as const).map(group=><section key={group.name} aria-label={group.name} style={{display:'grid',gap:6}}><h3 style={{margin:'4px 0',fontSize:14}}>{group.name} · {group.rows.length}</h3>{group.rows.length?group.rows.map(({item,presentation})=><Fragment key={item.demandId}><article style={{display:'flex',gap:12,justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',padding:'12px 0',borderBottom:'1px solid var(--dsw-alias-border-l2)'}}>
    <div style={{display:'grid',gap:5,minWidth:0,overflowWrap:'anywhere'}}><strong>{item.title}</strong><small>项目 {item.projectId} / 需求 {item.demandId} · r{item.revision}</small><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Tag>{statusLabels[item.status]??item.status}</Tag>{presentation&&<Tag tone={presentation.urgent?'warning':'neutral'}>{presentation.label}</Tag>}</div>{presentation?.urgent&&<small>需进入原生会话查看当前请求及依据；此处不直接审批。</small>}</div>
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{followAnalysis&&item.sessionId&&sessionAvailable(item.sessionId)&&<Button size="sm" variant="outline" disabled={!!opening} aria-expanded={!!selectedWork&&sameWorkBinding(item,selectedWork)} onClick={()=>setSelected(previous=>previous&&sameWorkBinding(previous,item)?undefined:item)}>{selectedWork&&sameWorkBinding(item,selectedWork)?'收起需求调查':'查看需求调查'}</Button>}{item.sessionId&&sessionAvailable(item.sessionId)?<Button size="sm" variant="primary" disabled={!!opening} onClick={()=>void resume(item)}>{opening===item.demandId?'正在确认授权…':presentation?.action??'继续工作'}</Button>:<small>{item.sessionId?'已绑定会话当前不可用':'尚未绑定执行会话'}</small>}</div>
   </article>{selectedWork&&sameWorkBinding(item,selectedWork)&&followAnalysis&&<DemandAnalysisPanel key={JSON.stringify([selectedWork.projectId,selectedWork.demandId,selectedWork.sessionId])} work={selectedWork} follow={followAnalysis} onClose={()=>setSelected(undefined)} {...(selectedWork.sessionId&&sessionAvailable(selectedWork.sessionId)?{onResume:()=>void resume(selectedWork),resumeBusy:!!opening}:{})}/>}</Fragment>):<small>当前筛选范围无此类已知事项。</small>}</section>)}</div>}
   {frame.hasMore&&<small>当前展示前 50 项已分配需求，项目筛选仅作用于此清单。</small>}
  </>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
