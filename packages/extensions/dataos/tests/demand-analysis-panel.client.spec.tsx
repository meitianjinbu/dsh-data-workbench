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
 const insert=vi.fn((_text:string,_summary?:import('@deepseek-ai/dsh-client-ui-primitives/client').QuoteSummary)=>true)
 const ui=render(<DemandAnalysisPanel work={work} follow={follow} onClose={vi.fn()} insertQuote={insert}/>)
 await ui.findByText('Monthly review')
 fireEvent.click(ui.getByRole('button',{name:'引用此问题到 AI 会话'}))
 await ui.findByText('已将调查引用加入当前 AI 会话草稿；尚未发送。')
 expect(JSON.parse(insert.mock.calls[0]![0] as string)).toMatchObject({kind:'DataOSAnalysisReference',issueId:'scope',aggregateRevision:4,authorized:false})
 expect(insert.mock.calls[0]![0]).not.toContain('Which grain?')
 expect(insert.mock.calls[0]![1]).toEqual({label:'问题 · r4',title:'Renewal',detail:'项目 p · 调查版本 r4',body:'Which grain?'})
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


it('keeps counterevidence and its version visible as decision context; links collaboration to the exact issue without granting actions',async()=>{
 const value:WorkListFrame={...frame,analysis:{...frame.analysis,issues:[
  {id:'resolved',question:'Previous question?',status:'RESOLVED',stale:true,evidence:[{evidenceId:'e0',sourceId:'old',revision:1,outcome:'PASS'}],hasMoreEvidence:false},
  ...frame.analysis.issues,
  {id:'other',question:'Other question?',status:'OPEN',stale:false,evidence:[],hasMoreEvidence:false}
 ]}}
 const follow=async function*(_id:string,signal:AbortSignal){yield value;await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})}
 const ui=render(<DemandAnalysisPanel work={work} follow={follow} onClose={vi.fn()} insertQuote={vi.fn()} primary/>)
 await ui.findByRole('article',{name:'Which grain?'})
 const target=ui.getByRole('article',{name:'Which grain?'})
 const historical=ui.getByRole('article',{name:'Previous question?'})
 expect(target.textContent).toContain('反例 1')
 expect(target.textContent).toContain('contracts')
 expect(target.textContent).toContain('r1')
 expect(historical.textContent).toContain('已失效')
 expect(historical.querySelector('button')).toBeNull()
 expect(ui.getByRole('region',{name:'待解决问题与证据'}).querySelector('article')).toBe(target)
 fireEvent.click(ui.getByRole('button',{name:'定位问题：Which grain?'}))
 expect(document.activeElement).toBe(target)
})

it('keeps open decisions ahead of historical requests and uses a concise issue locator',async()=>{
 const value:WorkListFrame={...frame,analysis:{...frame.analysis,collaboration:[
  {id:'old',question:'Earlier answer',status:'ANSWERED',stale:false,issueIds:['scope']},
  ...frame.analysis.collaboration,
  {id:'stale',question:'Obsolete answer',status:'OPEN',stale:true,issueIds:['scope']}
 ]}}
 const follow=async function*(_id:string,signal:AbortSignal){yield value;await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})}
 const ui=render(<DemandAnalysisPanel work={work} follow={follow} onClose={vi.fn()} primary/>)
 await ui.findByText('Which scope? · 待答复')
 const cards=ui.getByRole('region',{name:'协作请求'}).querySelectorAll('article')
 expect(cards[0]?.textContent).toContain('Which scope? · 待答复')
 expect(cards[0]?.querySelector('button')?.textContent).toBe('定位关联问题')
 expect(cards[1]?.textContent).toContain('Earlier answer · 已答复')
 expect(cards[2]?.textContent).toContain('Obsolete answer · 已失效')
})

it('revalidates a governance repair target and passes only versioned identifiers to the native draft',async()=>{
 const hash='a'.repeat(64)
 const assigned={...work,status:'HANDED_OFF',revision:9}
 const value:WorkListFrame={...frame,items:[assigned],analysis:{...frame.analysis,demandStatus:'HANDED_OFF',revision:9,
  deliverySnapshot:{demandId:'d',scope:'DEMAND_DELIVERY_SNAPSHOT',aggregateRevision:9,agreementRevision:2,agreementHash:hash,components:[{id:'dashboard',state:'INVALIDATED',repairContext:{verificationRevision:1,reason:'Private repair detail'}}],hasMore:false,authorized:false},
  verificationHistory:{demandId:'d',scope:'DEMAND_HISTORY',records:[{revision:1,agreementHash:hash,componentStatus:'PASS',consumptionStatus:'FAIL',diagnostics:{missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}}],hasMore:false,authorized:false}}}
 let reads=0
 const follow=async function*(_id:string,signal:AbortSignal){
  reads++
  yield reads===3?{...value,analysis:{...value.analysis!,deliverySnapshot:{...value.analysis!.deliverySnapshot!,components:[{id:'dashboard',state:'REHANDED_OFF' as const}]}}}:value
  await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})
 }
 const insert=vi.fn((_text:string,_summary:import('@deepseek-ai/dsh-client-ui-primitives/client').QuoteSummary)=>true)
 const ui=render(<DemandAnalysisPanel work={assigned} follow={follow} onClose={vi.fn()} insertQuote={insert} primary/>)
 fireEvent.click(await ui.findByRole('button',{name:'引用修复对象 dashboard 到 AI'}))
 await ui.findByText('已将治理证据加入当前 AI 会话草稿；尚未发送。')
 expect(JSON.parse(insert.mock.calls[0]![0])).toEqual({kind:'DataOSGovernanceReference',demandId:'d',projectId:'p',sessionId:'s',aggregateRevision:9,agreementRevision:2,agreementHash:hash,verificationRevision:1,componentId:'dashboard',authorized:false})
 expect(insert.mock.calls[0]![0]).not.toContain('Private repair detail')
 expect(insert.mock.calls[0]![1]).toMatchObject({label:'修复对象 · r1',title:'dashboard',body:'dashboard · 待修复'})
 fireEvent.click(ui.getByRole('button',{name:'引用验收反例 r1 到 AI'}))
 await ui.findByText('调查已变化或授权不可用，未引用。请刷新后重试。')
 expect(insert).toHaveBeenCalledTimes(1)
})

it('refreshes on receipt-only changes but not unrelated roster replacement',async()=>{
 const pendingWork={...work,resumePending:true as const}
 let observed:WorkListFrame={...frame,items:[pendingWork],analysis:{...frame.analysis,execution:{agent:'unavailable',resume:'pending'}}}
 const follow=vi.fn(async function*(_sessionId:string,signal:AbortSignal){
  yield observed
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 })
 const onClose=vi.fn()
 const ui=render(<DemandAnalysisPanel work={pendingWork} follow={follow} onClose={onClose}/>)
 await ui.findByText('协作答复待 AI 接续')
 ui.rerender(<DemandAnalysisPanel work={{...pendingWork}} follow={follow} onClose={onClose}/>)
 expect(follow).toHaveBeenCalledTimes(1)
 expect(ui.getByText('存在待恢复事件')).toBeTruthy()
 observed={...frame,analysis:{...frame.analysis,execution:{agent:'unavailable',resume:'empty'}}}
 ui.rerender(<DemandAnalysisPanel work={work} follow={follow} onClose={onClose}/>)
 await ui.findByText('无待恢复事件')
 expect(follow).toHaveBeenCalledTimes(2)
 expect(ui.queryByText('协作答复待 AI 接续')).toBeNull()
 expect(ui.getByText('Agent 状态不可用')).toBeTruthy()
 expect(ui.getByText('待答复 1')).toBeTruthy()
})

it('keeps an authorized contract editor mounted across receipt-only updates, then refreshes investigation',async()=>{
 const pendingWork={...work,resumePending:true as const}
 const catalog={status:'available',demandId:'d',projectId:'p',items:[],hasMore:false,authorized:false} as const
 let observed:WorkListFrame={...frame,items:[pendingWork],analysis:{...frame.analysis,contractCatalog:{...catalog,items:[]},execution:{agent:'unavailable',resume:'pending'}}}
 const follow=vi.fn(async function*(_sessionId:string,signal:AbortSignal){
  yield observed
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 })
 const props={primary:true,follow,onClose:vi.fn(),renderContracts:(_catalog:unknown,close:()=>void)=><section aria-label="project contract"><input aria-label="unsaved draft"/><button onClick={close}>Return</button></section>}
 const ui=render(<DemandAnalysisPanel {...props} work={pendingWork}/>)
 await ui.findByText('协作答复待 AI 接续')
 fireEvent.click(ui.getByRole('button',{name:'查看可复用契约'}))
 const editor=ui.getByRole('textbox',{name:'unsaved draft'})
 if(!(editor instanceof HTMLInputElement))throw new Error('Expected contract input')
 fireEvent.change(editor,{target:{value:'keep draft'}})
 observed={...frame,analysis:{...frame.analysis,contractCatalog:{...catalog,items:[]},execution:{agent:'unavailable',resume:'empty'}}}
 ui.rerender(<DemandAnalysisPanel {...props} work={work}/>)
 expect(ui.getByRole('textbox',{name:'unsaved draft'})).toBe(editor)
 expect(editor.value).toBe('keep draft')
 expect(follow).toHaveBeenCalledTimes(1)
 fireEvent.click(ui.getByRole('button',{name:'Return'}))
 await ui.findByText('无待恢复事件')
 expect(follow).toHaveBeenCalledTimes(2)
 expect(ui.queryByText('协作答复待 AI 接续')).toBeNull()
})
