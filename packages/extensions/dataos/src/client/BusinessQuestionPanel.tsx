import {useEffect,useRef,useState,useCallback} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {BusinessQuestion,BusinessAnswerRequest,BusinessAnswerResult} from '../types.ts'
import {BUSINESS_ANSWER_LIMIT,decodeBusinessQuestions,decodeBusinessAnswer,sameBusinessQuestion} from '../business-questions.ts'
import type {BusinessQuestionFollower} from './authorized-work-stream.ts'

interface QuestionLease {question:BusinessQuestion;sequence:number;controller:AbortController}
interface InboxSnapshot {rows:ReadonlyMap<string,QuestionLease>;hasMore:boolean}
type InboxState={status:'loading'}|{status:'unavailable'}|{status:'available';snapshot:InboxSnapshot}
export type SubmitBusinessAnswer=(request:BusinessAnswerRequest,signal:AbortSignal)=>Promise<BusinessAnswerResult>

/** Retain only exact unchanged question leases within the authorized carrier.
 * A removed or revised question, or carrier loss, cancels its draft and actions. */
export function useBusinessQuestions(follow:BusinessQuestionFollower){
 const [state,setState]=useState<InboxState>({status:'loading'})
 const [seen,setSeen]=useState(false)
 const [revision,setRevision]=useState(0)
 const sequence=useRef(0),live=useRef<InboxSnapshot|undefined>(undefined),stream=useRef<AbortController|undefined>(undefined)
 const clear=useCallback(()=>{
  const previous=live.current;live.current=undefined
  for(const lease of previous?.rows.values()??[])lease.controller.abort()
 },[])
 const refresh=useCallback(()=>{
  stream.current?.abort();clear();setState({status:'loading'});setRevision(value=>value+1)
 },[clear])
 useEffect(()=>{
  const controller=new AbortController()
  stream.current=controller;clear();setState({status:'loading'})
  const withdraw=()=>{if(!controller.signal.aborted){clear();setState({status:'loading'})}}
  void(async()=>{
   try{
    for await(const frame of follow(controller.signal,withdraw)){
     if(controller.signal.aborted)return
     const value=decodeBusinessQuestions(frame)
     if(!value){clear();setState({status:'unavailable'});return}
     const previous=live.current
     const rows=new Map<string,QuestionLease>()
     for(const question of value.items){
      const old=previous?.rows.get(question.requestId)
      rows.set(question.requestId,old&&!old.controller.signal.aborted&&sameBusinessQuestion(old.question,question)
       ?old:{question,sequence:++sequence.current,controller:new AbortController()})
     }
     const snapshot={rows,hasMore:value.hasMore}
     live.current=snapshot
     for(const old of previous?.rows.values()??[])if(rows.get(old.question.requestId)!==old)old.controller.abort()
     setSeen(true);setState({status:'available',snapshot})
    }
   }catch(_error){/* unavailable below */}
   if(!controller.signal.aborted){clear();setState({status:'unavailable'})}
  })()
  return()=>{controller.abort();if(stream.current===controller){stream.current=undefined;clear()}}
 },[follow,revision,clear])
 const current=useCallback((lease:QuestionLease)=>!lease.controller.signal.aborted&&live.current?.rows.get(lease.question.requestId)===lease,[])
 return {state,seen,refresh,current}
}
type Inbox=ReturnType<typeof useBusinessQuestions>

function AnswerComposer({lease,current,submit,onAttempt,onConfirmed,onClose}:{lease:QuestionLease;current:Inbox['current'];submit:SubmitBusinessAnswer;onAttempt:()=>void;onConfirmed:()=>void;onClose:()=>void}){
 const {question}=lease
 const [draft,setDraft]=useState(''),[attempt,setAttempt]=useState<BusinessAnswerRequest>(),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false)
 const active=useRef<AbortController|undefined>(undefined)
 useEffect(()=>()=>active.current?.abort(),[])
 async function send(){
  if(active.current||!current(lease)||!draft.trim())return
  const controller=new AbortController();active.current=controller
  const signal=AbortSignal.any([controller.signal,lease.controller.signal])
  const id=attempt?.commandId??crypto.randomUUID()
  const command=attempt??{requestId:question.requestId,subjectRevision:question.subjectRevision,subjectHash:question.subjectHash,answer:draft.trim(),commandId:id,idempotencyKey:id}
  setAttempt(command);setUncertain(false);setBusy(true);onAttempt()
  try{
   const result=await submit(command,signal)
   if(signal.aborted||!current(lease))return
   if(decodeBusinessAnswer(result,command)){onConfirmed();return}
   setUncertain(true)
  }catch(_error){if(!signal.aborted&&current(lease))setUncertain(true)}
  finally{if(active.current===controller){active.current=undefined;if(!signal.aborted)setBusy(false)}}
 }
 return <form aria-label="业务答复" onSubmit={event=>{event.preventDefault();void send()}} style={{display:'grid',gap:8,padding:'12px 0 0'}}>
  <label style={{display:'grid',gap:6}}>你的答复<textarea aria-label="你的答复" autoFocus rows={3} maxLength={BUSINESS_ANSWER_LIMIT} value={draft} disabled={!!attempt} onChange={event=>setDraft(event.currentTarget.value)} placeholder="明确业务口径或使用范围" style={{width:'100%',minWidth:0,boxSizing:'border-box',resize:'vertical',font:'inherit',color:'inherit',background:'transparent',border:'1px solid var(--dsw-alias-border-default,currentColor)',padding:10,borderRadius:8}}/></label>
  {uncertain&&<p role="alert" style={{margin:0}}>未确认提交结果，可原样重试或刷新</p>}
  <div style={{display:'flex',justifyContent:'flex-end',gap:8,flexWrap:'wrap'}}>
   <Button type="button" variant="ghost" disabled={busy||!!attempt} onClick={onClose}>取消</Button>
   <Button type="submit" variant="primary" disabled={busy||!draft.trim()}>{busy?'提交中…':attempt?'原样重试':'提交答复'}</Button>
  </div>
 </form>
}

/** Business users see only indispensable questions and the answer action. */
export function BusinessQuestionPanel({inbox,submit}:{inbox:Inbox;submit:SubmitBusinessAnswer}){
 const [selected,setSelected]=useState<{requestId:string;sequence:number;attempted:boolean}>()
 const [notice,setNotice]=useState(false)
 const {state}=inbox
 const snapshot=state.status==='available'?state.snapshot:undefined
 const items=snapshot?[...snapshot.rows.values()]:[]
 const active=selected&&snapshot?.rows.get(selected.requestId)
 const selectedLease=active?.sequence===selected?.sequence?active:undefined
 const selectionLost=!!snapshot&&!!selected&&!selectedLease
 return <section aria-label="业务待确认工作" style={{display:'grid',gap:12}}>
  <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
   <div style={{display:'flex',alignItems:'center',gap:8}}><h2 style={{margin:0,fontSize:18}}>待我确认</h2>{snapshot&&<Tag tone={items.length?'warning':'neutral'}>{items.length}{snapshot.hasMore?'+':''}</Tag>}</div>
   <Button size="sm" variant="outline" onClick={()=>{setSelected(undefined);setNotice(false);inbox.refresh()}}>刷新问题</Button>
  </header>
  {notice&&state.status!=='unavailable'&&<p role="status" style={{margin:0}}>答复已提交，等待 AI 继续处理</p>}
  {selectionLost&&<p role="status" style={{margin:0}}>{selected?.attempted?'问题已变化或移出清单，本次提交结果未确认。':'问题已变化或移出清单，原草稿已撤回。'}</p>}
  {state.status==='loading'?<p role="status">正在读取你的待确认问题…</p>:state.status==='unavailable'?<p role="status">业务待确认清单不可用，请刷新或检查项目权限</p>:!items.length?<p role="status">当前没有需要你确认的问题</p>:items.map(lease=>{
   const item=lease.question
   const expanded=selectedLease===lease
   return <article key={item.requestId} style={{display:'grid',gap:8,padding:'14px 0',borderBottom:'1px solid var(--dsw-alias-border-l2,currentColor)',minWidth:0,overflowWrap:'anywhere'}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><span>{item.title} <small>· 项目 {item.projectId}</small></span><Tag tone="warning">待确认</Tag></div>
    <p style={{fontSize:16,margin:0}}>{item.question}</p>
    {expanded?<AnswerComposer key={lease.sequence} lease={lease} current={inbox.current} submit={submit} onAttempt={()=>setSelected(previous=>previous?.sequence===lease.sequence?{...previous,attempted:true}:previous)} onClose={()=>setSelected(undefined)} onConfirmed={()=>{setSelected(undefined);setNotice(true);inbox.refresh()}}/>:<div><Button size="sm" variant="primary" disabled={!!selectedLease&&selected?.attempted===true} onClick={()=>{if(!inbox.current(lease))return;setNotice(false);setSelected({requestId:item.requestId,sequence:lease.sequence,attempted:false})}}>回答问题</Button></div>}
   </article>
  })}
  {snapshot?.hasMore&&<small>当前展示前 50 个待确认问题，答复后可继续处理</small>}
 </section>
}
