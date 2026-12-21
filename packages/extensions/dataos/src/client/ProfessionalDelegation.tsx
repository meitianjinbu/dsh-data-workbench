import {useEffect,useRef,useState} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ProfessionalReviewRequest,ProfessionalReviewResult,ProfessionalReviewState} from '../types.ts'
import {decodeProfessionalReviewResult} from '../professional-work.ts'
import css from './Workbench.module.css'

export type SubmitProfessionalReview=(request:ProfessionalReviewRequest,signal:AbortSignal)=>Promise<ProfessionalReviewResult>

/** The parent keys this composer by the exact authorized reference. Nothing
 * here controls a native Session or grants a platform/operation capability. */
export function ProfessionalDelegation({review,submit}:{review:ProfessionalReviewState;submit:SubmitProfessionalReview}){
 const [expanded,setExpanded]=useState(false),[question,setQuestion]=useState('')
 const [notice,setNotice]=useState<'sending'|'accepted'|'busy'|'unavailable'|undefined>()
 const request=useRef<{id:string;question:string}|undefined>(undefined)
 const pending=useRef<AbortController|undefined>(undefined)
 useEffect(()=>()=>pending.current?.abort(),[])
 useEffect(()=>{
  if(notice==='accepted'&&review.requestId===request.current?.id&&review.status!=='RUNNING'){
   request.current=undefined;setNotice(undefined)
  }
 },[notice,review.requestId,review.status])
 const waiting=notice==='accepted'&&review.requestId!==request.current?.id
 const busy=notice==='sending'||waiting||review.status==='RUNNING'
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
 const status=waiting||review.status==='RUNNING'?'AI 正在核查':review.status==='ADVISED'?'AI 已提出核查建议':review.status==='NO_ADVICE'?'本次未形成有效核查建议':undefined
 return <section className={css.professionalDelegation} aria-label="AI 委托">
  <div><Button size="sm" variant="outline" onClick={()=>setExpanded(v=>!v)} disabled={busy}>{expanded?'收起委托':'委托 AI 核查'}</Button>{status&&<small role="status">{status}</small>}
  {notice==='busy'&&review.status!=='RUNNING'&&<small role="status">已有核查任务，请稍后再试。</small>}
  {notice==='unavailable'&&<small role="status">委托暂不可用，请重试；未确认接收。</small>}</div>
  {expanded&&<form onSubmit={event=>{event.preventDefault();void send()}}>
   <label>核查问题<textarea value={question} maxLength={1000} rows={2} placeholder="例如：哪些契约义务需要优先核查？" onChange={event=>{setQuestion(event.target.value);setNotice(undefined)}} disabled={busy}/></label>
   <Button size="sm" variant="primary" type="submit" disabled={busy||!question.trim()}>发送只读委托</Button>
  </form>}
 </section>
}
