// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react'
import {BusinessQuestionPanel,useBusinessQuestions} from '../src/client/BusinessQuestionPanel.tsx'
import type {BusinessQuestionFrame,BusinessAnswerRequest,BusinessAnswerResult} from '../src/types.ts'
import type {BusinessQuestionFollower} from '../src/client/authorized-work-stream.ts'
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
