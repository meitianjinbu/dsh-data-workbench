import {useEffect,useRef,useState} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ProfessionalReviewRequest,ProfessionalReviewStopRequest,ProfessionalReviewResult,ProfessionalReviewState} from '../types.ts'
import {decodeProfessionalReviewResult} from '../professional-work.ts'
import css from './Workbench.module.css'

export type StopProfessionalReview=(request:ProfessionalReviewStopRequest,signal:AbortSignal)=>Promise<ProfessionalReviewResult>
export type SubmitProfessionalReview=(request:ProfessionalReviewRequest,signal:AbortSignal)=>Promise<ProfessionalReviewResult>

/** The parent keys this composer by the exact authorized reference. Nothing
 * here controls a native Session or grants a platform/operation capability. */
export function ProfessionalDelegation({review,submit,stop}:{review:ProfessionalReviewState;submit:SubmitProfessionalReview;stop?:StopProfessionalReview}){
 const [expanded,setExpanded]=useState(false),[question,setQuestion]=useState('')
 const [notice,setNotice]=useState<'sending'|'accepted'|'busy'|'unavailable'|undefined>()
 const [stopState,setStopState]=useState<{requestId:string;status:'sending'|'accepted'|'unavailable'}|undefined>()
 const stopNotice=review.requestId===stopState?.requestId?stopState?.status:undefined
 const request=useRef<{id:string;question:string}|undefined>(undefined)
 const pending=useRef<AbortController|undefined>(undefined)
 useEffect(()=>()=>pending.current?.abort(),[])
 useEffect(()=>{
  if((notice==='accepted'||review.status==='UNKNOWN')&&review.requestId===request.current?.id&&review.status!=='RUNNING'&&review.status!=='STOPPING'){
   request.current=undefined;setNotice(undefined)
  }
 },[notice,review.requestId,review.status])
 const waiting=notice==='accepted'&&review.requestId!==request.current?.id
 const busy=notice==='sending'||waiting||review.status==='RUNNING'||review.status==='STOPPING'||stopNotice==='sending'
 async function send(){
  if(busy||pending.current||!question.trim()||question.length>1000)return
  const text=question.trim()
  const id=request.current?.question===text?request.current.id:crypto.randomUUID()
  request.current={id,question:text}
  const controller=new AbortController();pending.current=controller;setNotice('sending')
  try{
   const raw=await submit({reference:review.reference,requestId:id,question:text},controller.signal)
   if(controller.signal.aborted)return
   const result=decodeProfessionalReviewResult(raw,id)
   setNotice(result?.status??'unavailable')
   if(result?.status==='accepted')setExpanded(false)
  }catch{if(!controller.signal.aborted)setNotice('unavailable')}
  finally{if(pending.current===controller)pending.current=undefined}
 }
 async function stopCurrent(){
  if(!stop||!review.requestId||review.status!=='RUNNING'||pending.current||stopNotice==='accepted')return
  const id=review.requestId,controller=new AbortController()
  pending.current=controller;setStopState({requestId:id,status:'sending'})
  try{
   const raw=await stop({reference:review.reference,requestId:id},controller.signal)
   if(!controller.signal.aborted)setStopState({requestId:id,status:decodeProfessionalReviewResult(raw,id)?.status==='accepted'?'accepted':'unavailable'})
  }catch(error){if(!controller.signal.aborted)setStopState({requestId:id,status:'unavailable'})}
  finally{if(pending.current===controller)pending.current=undefined}
 }
 const status=review.status==='STOPPING'?'正在停止核查':review.status==='STOPPED'?'核查已停止':waiting||review.status==='RUNNING'?'AI 正在核查':review.status==='ADVISED'?'AI 已提出核查建议':review.status==='NO_ADVICE'?'本次未形成有效核查建议':review.status==='UNKNOWN'?'上次核查结果未确认 · 可重新委托':undefined
 return <section className={css.professionalDelegation} aria-label="AI 委托">
  <div><Button size="sm" variant="outline" onClick={()=>setExpanded(v=>!v)} disabled={busy}>{expanded?'收起委托':'委托 AI 核查'}</Button>{status&&<small role="status">{status}</small>}
  {stop&&review.status==='RUNNING'&&<Button size="sm" variant="outline" onClick={()=>void stopCurrent()} disabled={stopNotice==='sending'||stopNotice==='accepted'}>停止核查</Button>}
  {stopNotice==='accepted'&&review.status==='RUNNING'&&<small role="status">已请求停止，等待核查结束。</small>}
  {stopNotice==='unavailable'&&review.status==='RUNNING'&&<small role="status">未确认停止请求，请重试。</small>}
  {notice==='busy'&&review.status!=='RUNNING'&&<small role="status">已有核查任务，请稍后再试。</small>}
  {notice==='unavailable'&&<small role="status">委托暂不可用，请重试；未确认接收。</small>}</div>
  {expanded&&<form onSubmit={event=>{event.preventDefault();void send()}}>
   <label>核查问题<textarea value={question} maxLength={1000} rows={2} placeholder="例如：哪些契约义务需要优先核查？" onChange={event=>{setQuestion(event.target.value);setNotice(undefined)}} disabled={busy}/></label>
   <Button size="sm" variant="primary" type="submit" disabled={busy||!question.trim()}>发送只读委托</Button>
  </form>}
 </section>
}
