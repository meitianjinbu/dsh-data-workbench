// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest'
import {act,cleanup,fireEvent,render} from '@testing-library/react'
import {DemandAnalysisPanel} from '../src/client/DemandAnalysisPanel.tsx'
import type {WorkListFrame} from '../src/types.ts'
afterEach(cleanup)
const work={demandId:'d',projectId:'p',sessionId:'s',revision:4,status:'ANALYZING',title:'Renewal'}
const frame={status:'available',items:[work],hasMore:false,analysis:{demandId:'d',projectId:'p',sessionId:'s',revision:4,intent:{goal:'Monthly review',revision:1,scenarios:['Dashboard']},issues:[{id:'scope',question:'Which grain?',status:'OPEN',stale:false,evidence:[{evidenceId:'e',sourceId:'contracts',revision:1,outcome:'FAIL'}],hasMoreEvidence:false}],collaboration:[{id:'q',question:'Which scope?',status:'OPEN',stale:false,issueIds:['scope']}],hasMore:false,authorized:false}} satisfies WorkListFrame
describe('demand investigation view',()=>{
 it('renders only current bound evidence, removes it on carrier loss and keeps the original collaboration path',async()=>{
  let lost:()=>void=()=>{}
  const follow=async function*(_id:string,signal:AbortSignal,onCarrierLost:()=>void){lost=onCarrierLost;yield frame;await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})}
  const resume=vi.fn()
  const ui=render(<DemandAnalysisPanel work={work} follow={follow} onClose={vi.fn()} onResume={resume}/>)
  await ui.findByText('Monthly review')
  expect(ui.getByText('Which grain?')).toBeTruthy()
  expect(ui.getByText('Which scope? · 待答复')).toBeTruthy()
  expect(ui.getByText('待调查')).toBeTruthy()
  expect(ui.getByText('待处理问题 1')).toBeTruthy()
  expect(ui.getByText('待答复 1')).toBeTruthy()
  expect(ui.getByRole('button',{name:'返回原生协作会话'}).closest('header')).not.toBeNull()
  fireEvent.click(ui.getByRole('button',{name:'返回原生协作会话'}))
  expect(resume).toHaveBeenCalledTimes(1)
  await act(async()=>lost())
  expect(ui.queryByText('Monthly review')).toBeNull()
  expect(ui.queryByRole('button',{name:'返回原生协作会话'})).toBeNull()
 })
})

it('reauthorizes an exact selected issue before inserting a draft reference; refuses changed evidence',async()=>{
 let reads=0
 const follow=async function*(_id:string,signal:AbortSignal){
  reads++
  const value=reads===3?{...frame,items:[{...work,revision:5}],analysis:{...frame.analysis,revision:5}}:frame
  yield value satisfies WorkListFrame
  await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})
 }
 const insert=vi.fn((_text:string)=>true)
 const ui=render(<DemandAnalysisPanel work={work} follow={follow} onClose={vi.fn()} insertQuote={insert}/>)
 await ui.findByText('Monthly review')
 fireEvent.click(ui.getByRole('button',{name:'引用此问题到 AI 会话'}))
 await ui.findByText('已将调查引用加入当前 AI 会话草稿；尚未发送。')
 expect(JSON.parse(insert.mock.calls[0]![0] as string)).toMatchObject({kind:'DataOSAnalysisReference',issueId:'scope',aggregateRevision:4,authorized:false})
 fireEvent.click(ui.getByRole('button',{name:'引用需求到 AI 会话'}))
 await ui.findByText('调查已变化或授权不可用，未引用。请刷新后重试。')
 expect(insert).toHaveBeenCalledTimes(1)
})

it('reads an exact unbound demand domain and does not expose session actions',async()=>{
 const unbound={...work,sessionId:null}
 const domainFrame={...frame,items:[unbound],analysis:{...frame.analysis,sessionId:null}} satisfies WorkListFrame
 const follow=vi.fn(async function*(){yield frame})
 const followDemand=vi.fn(async function*(scope:{projectId:string;demandId:string},signal:AbortSignal){
  expect(scope).toEqual({projectId:'p',demandId:'d'})
  yield domainFrame
  await new Promise<void>(r=>signal.addEventListener('abort',()=>r(),{once:true}))
 })
 const ui=render(<DemandAnalysisPanel work={unbound} follow={follow} followDemand={followDemand} onClose={vi.fn()} onResume={vi.fn()} insertQuote={vi.fn()} primary/>)
 await ui.findByText('Monthly review')
 expect(ui.getByText('尚未启动 AI 执行会话')).toBeTruthy()
 expect(ui.queryByRole('button',{name:'进入 AI 协作'})).toBeNull()
 expect(ui.queryByRole('button',{name:'引用需求到 AI 会话'})).toBeNull()
 expect(follow).not.toHaveBeenCalled()
})

it('opens a project-scoped contract carrier independently of Session, and withdraws it with the parent lease',async()=>{
 const hash='a'.repeat(64),unbound={...work,sessionId:null}
 const catalog={status:'available',demandId:'d',projectId:'p',items:[{name:'Renewal product',port:{demandId:'d',portId:'monthly',releaseHash:hash,productRef:{kind:'DataProduct',domainId:'domain',id:'renewal',version:'1',contentHash:hash}},contractRef:{kind:'DataContract',id:'contract',version:'1',contentHash:hash}}],hasMore:false,authorized:false} as const
 const value={...frame,items:[unbound],analysis:{...frame.analysis,sessionId:null,contractCatalog:{...catalog,items:[...catalog.items]}}} satisfies WorkListFrame
 let lost=()=>{}
 const followDemand=async function*(_scope:unknown,signal:AbortSignal,onCarrierLost:()=>void){lost=onCarrierLost;yield value;await new Promise<void>(r=>signal.addEventListener('abort',()=>r(),{once:true}))}
 const ui=render(<DemandAnalysisPanel primary work={unbound} follow={async function*(){yield frame}} followDemand={followDemand} onClose={()=>{}} renderContracts={(c,close)=><section aria-label="project contract"><p>{c.projectId}/{c.demandId}</p><button onClick={close}>Return</button></section>}/>)
 await ui.findByRole('button',{name:'查看可复用契约'})
 fireEvent.click(ui.getByRole('button',{name:'查看可复用契约'}))
 expect(ui.getByRole('region',{name:'project contract'})).toBeTruthy()
 expect(ui.queryByText('Monthly review')).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'Return'}))
 await ui.findByText('Monthly review')
 fireEvent.click(ui.getByRole('button',{name:'查看可复用契约'}))
 await act(async()=>lost())
 expect(ui.queryByRole('region',{name:'project contract'})).toBeNull()
})
