import {useEffect,useState} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {CandidateListResult,CandidateSummary,PortRequest} from '../types.ts'
import {verifyCandidateList} from './candidate-list.ts'
export function CandidateHistory({port,baseHash,load,blocked,onRestore,refreshKey}:{
 port:PortRequest;baseHash:string;load:(signal:AbortSignal)=>Promise<CandidateListResult>;blocked:boolean;onRestore:(candidate:CandidateSummary)=>void;refreshKey:string
}){
 const [retry,setRetry]=useState(0)
 const [state,setState]=useState<CandidateListResult>()
 useEffect(()=>{
  const controller=new AbortController()
  setState(undefined)
  void load(controller.signal).then(result=>{
   if(!controller.signal.aborted)setState(verifyCandidateList(result,port,baseHash)??{status:'unavailable',authorized:false})
  },()=>{if(!controller.signal.aborted)setState({status:'unavailable',authorized:false})})
  return()=>controller.abort()
 },[load,port.demandId,port.portId,port.releaseHash,port.productRef.contentHash,baseHash,retry,refreshKey])
 return <section aria-label="项目候选恢复" style={{display:'grid',gap:8,borderTop:'1px solid var(--dsw-alias-border-l2)',padding:'12px 0'}}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><strong>已保存项目候选</strong><Button size="sm" variant="ghost" onClick={()=>{setState(undefined);setRetry(v=>v+1)}}>刷新</Button></div>
  <small>仅当前需求、发布基线和端口。恢复不会发布资产。</small>
  {!state?<p role="status">正在读取授权候选…</p>:state.status==='unavailable'?<p role="status">候选清单不可用，请检查授权或重试。</p>:<>
   <div style={{overflowWrap:'anywhere'}}><small>项目 {state.projectId} / 需求 {state.demandId}</small></div>
   {state.candidates.length===0?<p role="status">当前基线没有已保存候选。</p>:state.candidates.map((candidate,i)=><article key={candidate.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',padding:'6px 0'}}>
    <div style={{display:'grid',gap:3,overflowWrap:'anywhere',minWidth:0}}><strong>候选 {i+1} · {candidate.id.slice(0,8)}</strong><small>内容指纹 {candidate.contentHash.slice(0,12)}</small><div><Tag>未发布</Tag></div></div>
    <Button size="sm" variant="outline" disabled={blocked} onClick={()=>onRestore(candidate)}>恢复并审阅</Button>
   </article>)}
   {state.hasMore&&<small>仅展示最近 20 条；更早候选可通过精确 ID 查询。</small>}
   {blocked&&<small>当前工作尚未处于可恢复状态，请先保留或处理现有草稿及命令。</small>}
  </>}
 </section>
}
