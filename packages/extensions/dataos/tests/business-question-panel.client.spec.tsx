// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react'
import {BusinessQuestionPanel,useBusinessQuestions} from '../src/client/BusinessQuestionPanel.tsx'
import type {BusinessQuestionFrame,BusinessAnswerRequest,BusinessAnswerResult} from '../src/types.ts'
import type {BusinessQuestionFollower} from '../src/client/authorized-work-stream.ts'
import {shareAuthorizedRoster} from '../src/client/shared-session-work.ts'
import {decodeBusinessQuestions} from '../src/business-questions.ts'
afterEach(cleanup)
const question={requestId:'q',demandId:'d',projectId:'p',title:'续约率',question:'本月续约客户按哪个范围统计？',subjectRevision:3,subjectHash:'hash'}
const frame:BusinessQuestionFrame={status:'available',items:[question],hasMore:false}
function waitAbort(signal:AbortSignal){return new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})}
function Harness({follow,submit}:{follow:BusinessQuestionFollower;submit:(request:BusinessAnswerRequest,signal:AbortSignal)=>Promise<BusinessAnswerResult>}){
 const inbox=useBusinessQuestions(follow)
 return <BusinessQuestionPanel inbox={inbox} submit={submit}/>
}
describe('business work surface',()=>{
 it('submits only the current question and refreshes after a confirmed minimal receipt',async()=>{
  let answered=false
  const follow:BusinessQuestionFollower=async function*(signal){yield answered?{status:'available',items:[],hasMore:false}:frame;await waitAbort(signal)}
  const submit=vi.fn(async(input:BusinessAnswerRequest):Promise<BusinessAnswerResult>=>{answered=true;return {status:'ANSWERED',requestId:input.requestId,authorized:false}})
  const ui=render(<Harness follow={follow} submit={submit}/>)
  await ui.findByText(question.question)
  fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
  fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'销售 CRM 客户'}})
  fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
  await ui.findByText('当前没有需要你确认的问题')
  expect(submit).toHaveBeenCalledTimes(1)
  expect(submit.mock.calls[0]?.[0]).toMatchObject({requestId:'q',subjectRevision:3,subjectHash:'hash',answer:'销售 CRM 客户',commandId:expect.any(String),idempotencyKey:expect.any(String)})
  expect(ui.getByText('答复已提交，等待 AI 继续处理')).toBeTruthy()
  expect(ui.queryByText(question.question)).toBeNull()
 })
 it('retains an identical command for an uncertain result and never shows false success',async()=>{
  const follow:BusinessQuestionFollower=async function*(signal){yield frame;await waitAbort(signal)}
  const submit=vi.fn(async(_input:BusinessAnswerRequest):Promise<BusinessAnswerResult>=>({status:'unavailable',authorized:false}))
  const ui=render(<Harness follow={follow} submit={submit}/>)
  await ui.findByText(question.question);fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
  fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'Sales'}})
  fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
  await ui.findByText('未确认提交结果，可原样重试或刷新')
  expect(ui.queryByText('答复已提交，等待 AI 继续处理')).toBeNull()
  fireEvent.click(ui.getByRole('button',{name:'原样重试'}))
  await waitFor(()=>expect(submit).toHaveBeenCalledTimes(2))
  expect(submit.mock.calls[0]?.[0]).toEqual(submit.mock.calls[1]?.[0])
 })
 it('withdraws pending questions and drafts on carrier loss, ignores late receipts',async()=>{
  let lose=()=>{},finish:(value:BusinessAnswerResult)=>void=()=>{}
  const pending=new Promise<BusinessAnswerResult>(resolve=>{finish=resolve})
  const follow:BusinessQuestionFollower=async function*(signal,onCarrierLost){lose=onCarrierLost;yield frame;await waitAbort(signal)}
  const submit=vi.fn((_input:BusinessAnswerRequest,_signal:AbortSignal)=>pending)
  const ui=render(<Harness follow={follow} submit={submit}/>)
  await ui.findByText(question.question);fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
  fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'Private draft'}})
  fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
  await waitFor(()=>expect(submit).toHaveBeenCalledTimes(1))
  await act(async()=>{lose();finish({status:'ANSWERED',requestId:'q',authorized:false});await pending})
  expect(submit.mock.calls[0]?.[1].aborted).toBe(true)
  expect(ui.queryByText(question.question)).toBeNull()
  expect(ui.queryByRole('textbox',{name:'你的答复'})).toBeNull()
  expect(ui.queryByText('答复已提交，等待 AI 继续处理')).toBeNull()
 })
})

const second={...question,requestId:'q2',question:'使用哪个月份？'}
const more:BusinessQuestionFrame={status:'available',items:[question,second],hasMore:false}
function liveInbox(initial:BusinessQuestionFrame){
 let current=initial
 let send:((frame:BusinessQuestionFrame)=>void)|undefined
 const follow:BusinessQuestionFollower=async function*(signal){
  yield current
  while(!signal.aborted){
   const next=await new Promise<BusinessQuestionFrame|undefined>(resolve=>{
    const abort=()=>{send=undefined;resolve(undefined)}
    signal.addEventListener('abort',abort,{once:true})
    send=frame=>{signal.removeEventListener('abort',abort);send=undefined;resolve(frame)}
    if(signal.aborted){signal.removeEventListener('abort',abort);abort()}
   })
   if(!next)return
   yield next
  }
 }
 return {follow,async publish(frame:BusinessQuestionFrame){current=frame;if(!send)throw Error('No active question follower');await act(async()=>send?.(frame))}}
}

it('retains an unsent draft on unrelated arrivals; replaces only the changed question',async()=>{
 const live=liveInbox(frame),submit=vi.fn(async():Promise<BusinessAnswerResult>=>({status:'unavailable',authorized:false}))
 const ui=render(<Harness follow={live.follow} submit={submit}/>)
 await ui.findByText(question.question);fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
 const editor=ui.getByRole('textbox',{name:'你的答复'})
 if(!(editor instanceof HTMLTextAreaElement))throw Error('Expected answer editor')
 fireEvent.change(editor,{target:{value:'保留的原草稿'}})
 await live.publish(more)
 await ui.findByText(second.question)
 expect(ui.getByRole('textbox',{name:'你的答复'})).toBe(editor)
 expect(editor.value).toBe('保留的原草稿')
 const revised={...question,question:'修订后的统计范围？',subjectRevision:4,subjectHash:'new-hash'}
 await live.publish({status:'available',items:[revised,second],hasMore:false})
 await ui.findByText(revised.question)
 expect(ui.queryByRole('textbox',{name:'你的答复'})).toBeNull()
 expect(ui.queryByText(question.question)).toBeNull()
 expect(submit).not.toHaveBeenCalled()
 fireEvent.click(ui.getAllByRole('button',{name:'回答问题'})[0]!)
 const replacement=ui.getByRole('textbox',{name:'你的答复'})
 if(!(replacement instanceof HTMLTextAreaElement))throw Error('Expected replacement textarea')
 expect(replacement.value).toBe('')
})

it('retains the exact uncertain retry across unrelated updates and aborts it when its question disappears',async()=>{
 const live=liveInbox(frame)
 let finish:(value:BusinessAnswerResult)=>void=()=>{}
 const pending=new Promise<BusinessAnswerResult>(resolve=>{finish=resolve})
 const submit=vi.fn(async(_input:BusinessAnswerRequest,_signal:AbortSignal):Promise<BusinessAnswerResult>=>({status:'unavailable',authorized:false})).mockImplementationOnce(async()=>({status:'unavailable',authorized:false})).mockImplementationOnce(()=>pending)
 const ui=render(<Harness follow={live.follow} submit={submit}/>)
 await ui.findByText(question.question);fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
 fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'原样重试'}})
 fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
 await ui.findByText('未确认提交结果，可原样重试或刷新')
 await live.publish(more)
 fireEvent.click(ui.getByRole('button',{name:'原样重试'}))
 await waitFor(()=>expect(submit).toHaveBeenCalledTimes(2))
 expect(submit.mock.calls[1]?.[0]).toEqual(submit.mock.calls[0]?.[0])
 expect(submit.mock.calls[1]?.[1].aborted).toBe(false)
 await live.publish({status:'available',items:[second],hasMore:false})
 expect(submit.mock.calls[1]?.[1].aborted).toBe(true)
 await act(async()=>{finish({status:'ANSWERED',requestId:'q',authorized:false});await pending})
 expect(ui.queryByRole('textbox',{name:'你的答复'})).toBeNull()
 expect(ui.queryByText('答复已提交，等待 AI 继续处理')).toBeNull()
 expect(ui.getByText('问题已变化或移出清单，本次提交结果未确认。')).toBeTruthy()
 // The same request appearing again is a new authorizing observation, not a
 // way to restore the withdrawn editor or reuse its command.
 await live.publish(more)
 expect(ui.queryByRole('textbox',{name:'你的答复'})).toBeNull()
 expect(submit).toHaveBeenCalledTimes(2)
})

it('keeps an in-flight response valid across unrelated arrivals and confirms only its exact receipt',async()=>{
 const live=liveInbox(frame)
 let finish:(value:BusinessAnswerResult)=>void=()=>{}
 const pending=new Promise<BusinessAnswerResult>(resolve=>{finish=resolve})
 const submit=vi.fn((_input:BusinessAnswerRequest,_signal:AbortSignal)=>pending)
 const ui=render(<Harness follow={live.follow} submit={submit}/>)
 await ui.findByText(question.question);fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
 fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'Sales'}})
 fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
 await waitFor(()=>expect(submit).toHaveBeenCalledTimes(1))
 await live.publish(more)
 expect(submit.mock.calls[0]?.[1].aborted).toBe(false)
 await act(async()=>{finish({status:'ANSWERED',requestId:'q',authorized:false});await pending})
 await ui.findByText('答复已提交，等待 AI 继续处理')
})

it('shares the navigation observation, invalidates an in-flight answer on coordinated refresh and sees the fresh inbox',async()=>{
 let current=frame,finish:(value:BusinessAnswerResult)=>void=()=>{}
 const pending=new Promise<BusinessAnswerResult>(resolve=>{finish=resolve})
 const open=vi.fn(async function*(signal:AbortSignal){yield current;await waitAbort(signal)})
 const shared=shareAuthorizedRoster<BusinessQuestionFrame>(open,decodeBusinessQuestions,{status:'unavailable'})
 const submit=vi.fn((_input:BusinessAnswerRequest,_signal:AbortSignal)=>pending)
 function Navigation(){
  const inbox=useBusinessQuestions(shared)
  return <div><output aria-label="导航问题数">{inbox.state.status==='available'?inbox.state.snapshot.rows.size:inbox.state.status}</output><button onClick={inbox.refresh}>刷新授权</button></div>
 }
 const ui=render(<><Navigation/><Harness follow={shared} submit={submit}/></>)
 await ui.findByText(question.question)
 expect(open).toHaveBeenCalledTimes(1)
 expect(ui.getByLabelText('导航问题数').textContent).toBe('1')
 fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
 fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'Private draft'}})
 fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
 await waitFor(()=>expect(submit).toHaveBeenCalledTimes(1))
 current={status:'available',items:[],hasMore:false}
 fireEvent.click(ui.getByRole('button',{name:'刷新授权'}))
 expect(submit.mock.calls[0]?.[1].aborted).toBe(true)
 await ui.findByText('当前没有需要你确认的问题')
 expect(open).toHaveBeenCalledTimes(2)
 expect(ui.getByLabelText('导航问题数').textContent).toBe('0')
 await act(async()=>{finish({status:'ANSWERED',requestId:'q',authorized:false});await pending})
 expect(ui.queryByText('答复已提交，等待 AI 继续处理')).toBeNull()
 expect(ui.queryByText(question.question)).toBeNull()
})

it('does not revive the old answer lease when a question disappears and returns within one React batch',async()=>{
 let release=()=>{},finish:(value:BusinessAnswerResult)=>void=()=>{}
 const change=new Promise<void>(resolve=>{release=resolve})
 const pending=new Promise<BusinessAnswerResult>(resolve=>{finish=resolve})
 const follow=shareAuthorizedRoster<BusinessQuestionFrame>(async function*(signal:AbortSignal):AsyncIterable<BusinessQuestionFrame>{
  yield frame
  await change
  if(signal.aborted)return
  yield {status:'available',items:[],hasMore:false}
  yield frame
  await waitAbort(signal)
 },decodeBusinessQuestions,{status:'unavailable'})
 const submit=vi.fn((_input:BusinessAnswerRequest,_signal:AbortSignal)=>pending)
 const ui=render(<Harness follow={follow} submit={submit}/>)
 await ui.findByText(question.question)
 fireEvent.click(ui.getByRole('button',{name:'回答问题'}))
 fireEvent.change(ui.getByRole('textbox',{name:'你的答复'}),{target:{value:'Old authorized draft'}})
 fireEvent.click(ui.getByRole('button',{name:'提交答复'}))
 await waitFor(()=>expect(submit).toHaveBeenCalledTimes(1))
 await act(async()=>{release();await change})
 expect(submit.mock.calls[0]?.[1].aborted).toBe(true)
 expect(ui.queryByRole('textbox',{name:'你的答复'})).toBeNull()
 expect(ui.getByText(question.question)).toBeTruthy()
 await act(async()=>{finish({status:'ANSWERED',requestId:'q',authorized:false});await pending})
 expect(ui.queryByText('答复已提交，等待 AI 继续处理')).toBeNull()
})
