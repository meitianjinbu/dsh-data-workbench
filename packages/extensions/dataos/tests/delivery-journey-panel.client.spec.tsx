// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest'
import {cleanup,fireEvent,render,within} from '@testing-library/react'
import {DeliveryJourney} from '../src/client/DeliveryJourney.tsx'
import type {AnalysisSnapshot} from '../src/types.ts'
afterEach(()=>{cleanup();vi.restoreAllMocks()})
const data:AnalysisSnapshot={demandId:'d',projectId:'p',sessionId:null,revision:9,demandStatus:'HANDED_OFF',authorized:false,hasMore:false,intent:null,issues:[],collaboration:[],deliverySnapshot:{demandId:'d',scope:'DEMAND_DELIVERY_SNAPSHOT',aggregateRevision:9,agreementRevision:2,agreementHash:'a'.repeat(64),components:[{id:'dashboard',state:'INVALIDATED'}],hasMore:false,authorized:false},verificationHistory:{demandId:'d',scope:'DEMAND_HISTORY',records:[{revision:1,agreementHash:'a'.repeat(64),componentStatus:'PASS',consumptionStatus:'FAIL'}],hasMore:false,authorized:false}}
describe('primary delivery journey',()=>{
 it('shows exception-focused evidence, lets the user collapse and reopen it',()=>{
  const ui=render(<DeliveryJourney analysis={data}/>)
  expect(ui.getByText('1 待修复')).toBeTruthy()
  expect(ui.getByText('本基线历史未通过')).toBeTruthy()
  expect(ui.getByText('未交付')).toBeTruthy()
  expect(ui.getByText('dashboard')).toBeTruthy()
  const toggle=ui.getByRole('button',{name:'查看交付证据'})
  fireEvent.click(toggle)
  expect(ui.queryByText('dashboard')).toBeNull()
  fireEvent.click(toggle)
  expect(ui.getByText('dashboard')).toBeTruthy()
 })
 it('switches to actual DockKit tabs, closes and reopens evidence without a Session',()=>{
  const ui=render(<DeliveryJourney analysis={data}/>)
  fireEvent.click(ui.getByRole('button',{name:'打开证据对照工作区'}))
  const desk=ui.getByRole('region',{name:'交付证据对照工作区'})
  expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
  expect(ui.getByText('dashboard')).toBeTruthy()
  fireEvent.click(ui.getByRole('button',{name:'打开消费验收'}))
  expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
  expect(ui.getByRole('region',{name:'消费验收记录'})).toBeTruthy()
  fireEvent.click(ui.getByRole('button',{name:'打开消费验收'}))
  expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
  const tab=ui.getByRole('tab',{name:/消费验收/})
  fireEvent.click(tab.querySelector('[data-dockkit-tab-close]')!)
  expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
  fireEvent.click(ui.getByRole('button',{name:'打开消费验收'}))
  expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
  fireEvent.contextMenu(ui.getByRole('tab',{name:/消费验收/}))
  fireEvent.click(ui.getByRole('menuitem',{name:'浮动此证据'}))
  expect(desk.querySelectorAll('[data-dockkit-float]')).toHaveLength(1)
  fireEvent.click(ui.getByRole('button',{name:'停靠证据窗'}))
  expect(desk.querySelectorAll('[data-dockkit-float]')).toHaveLength(0)
  fireEvent.click(ui.getByRole('button',{name:'返回证据摘要'}))
  expect(ui.queryByRole('region',{name:'交付证据对照工作区'})).toBeNull()
  expect(ui.getByText('dashboard')).toBeTruthy()
 })
 it('never restores a prior project or revision body through DockKit layout identity',()=>{
  const ui=render(<DeliveryJourney analysis={data}/>)
  fireEvent.click(ui.getByRole('button',{name:'打开证据对照工作区'}))
  expect(ui.getByText('dashboard')).toBeTruthy()
  const next={...data,projectId:'another-project',demandId:'next',revision:10,deliverySnapshot:{...data.deliverySnapshot!,demandId:'next',aggregateRevision:10,components:[{id:'new-component',state:'INVALIDATED' as const}]},verificationHistory:{...data.verificationHistory!,demandId:'next'}}
  ui.rerender(<DeliveryJourney analysis={next}/>)
  expect(ui.queryByText('dashboard')).toBeNull()
  expect(ui.getByText('new-component')).toBeTruthy()
  expect(ui.getByRole('region',{name:'交付证据对照工作区'}).querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
 })
 it('does not manufacture evidence for an early-phase demand',()=>{
  const {deliverySnapshot,verificationHistory,...early}=data
  const ui=render(<DeliveryJourney analysis={{...early,demandStatus:'ANALYZING'}}/>)
  expect(ui.getByText('尚未基线化')).toBeTruthy()
  expect(ui.queryByRole('button',{name:'查看交付证据'})).toBeNull()
  expect(ui.queryByText('已交付')).toBeNull()
 })
})

it('locates recorded invalidation and verification in both directions without treating component PASS as fulfillment',()=>{
 const detailed:AnalysisSnapshot={...data,deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'INVALIDATED',repairContext:{verificationRevision:1,reason:'Wrong month filter'}}]},verificationHistory:{...data.verificationHistory!,records:[{...data.verificationHistory!.records[0]!,diagnostics:{missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}}]}}
 const ui=render(<DeliveryJourney analysis={detailed}/>)
 expect(ui.getByText('Wrong month filter')).toBeTruthy()
 expect(ui.getByText('缺失行 1')).toBeTruthy()
 expect(ui.getByText('额外行 1')).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:'定位验收轮次 r1'}))
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'验收轮次 r1'}))
 fireEvent.click(ui.getByRole('button',{name:'定位受影响组件 dashboard'}))
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'组件 dashboard'}))
 fireEvent.click(ui.getByRole('button',{name:'打开证据对照工作区'}))
 fireEvent.click(ui.getByRole('button',{name:'定位验收轮次 r1'}))
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'验收轮次 r1'}))
 fireEvent.click(ui.getByRole('button',{name:'定位受影响组件 dashboard'}))
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'组件 dashboard'}))
 expect(ui.getByText('未交付')).toBeTruthy()
})
it('never links an invalidation to a different agreement with the same ordinal or an absent bounded record',()=>{
 const detailed:AnalysisSnapshot={...data,deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'INVALIDATED',repairContext:{verificationRevision:1,reason:'Wrong month filter'}}]},verificationHistory:{...data.verificationHistory!,records:[{...data.verificationHistory!.records[0]!,agreementHash:'b'.repeat(64)}]}}
 const ui=render(<DeliveryJourney analysis={detailed}/>)
 expect(ui.getByText('关联验收不在当前证据摘要')).toBeTruthy()
 expect(ui.queryByRole('button',{name:'定位验收轮次 r1'})).toBeNull()
 expect(ui.queryByRole('button',{name:'定位受影响组件 dashboard'})).toBeNull()
})

it('only offers AI references to observed current-baseline failures and their still-invalidated components',()=>{
 const detailed:AnalysisSnapshot={...data,sessionId:'session',deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'INVALIDATED',repairContext:{verificationRevision:1,reason:'Wrong month filter'}},{id:'other',state:'REHANDED_OFF',repairContext:{verificationRevision:1,reason:'Already fixed'}}]},verificationHistory:{...data.verificationHistory!,records:[{...data.verificationHistory!.records[0]!,diagnostics:{missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}}]}}
 const onQuote=vi.fn()
 const ui=render(<DeliveryJourney analysis={detailed} onQuote={onQuote}/>)
 fireEvent.click(ui.getByRole('button',{name:'引用修复对象 dashboard 到 AI'}))
 expect(onQuote).toHaveBeenCalledWith({kind:'repair',verificationRevision:1,componentId:'dashboard'})
 fireEvent.click(ui.getByRole('button',{name:'引用验收反例 r1 到 AI'}))
 expect(onQuote).toHaveBeenLastCalledWith({kind:'verification',verificationRevision:1})
 expect(ui.queryByRole('button',{name:'引用修复对象 other 到 AI'})).toBeNull()
 ui.rerender(<DeliveryJourney analysis={{...detailed,sessionId:null}} onQuote={onQuote}/>)
 expect(ui.queryByRole('button',{name:'引用修复对象 dashboard 到 AI'})).toBeNull()
})

it('locates the most recent visible same-baseline component check and returns to the exact handoff in both evidence surfaces',()=>{
 const detailed:AnalysisSnapshot={...data,deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'HANDED_OFF'},{id:'other',state:'HANDED_OFF'}]},verificationHistory:{...data.verificationHistory!,hasMore:true,records:[
  {revision:3,agreementHash:'b'.repeat(64),componentStatus:'PASS',consumptionStatus:'PASS',diagnostics:{missingRows:0,unexpectedRows:0,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}},
  {revision:2,agreementHash:'a'.repeat(64),componentStatus:'NOT_PASSED',consumptionStatus:'FAIL',diagnostics:{missingRows:1,unexpectedRows:0,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'FAIL'}],hasMoreComponents:false}},
  {revision:1,agreementHash:'a'.repeat(64),componentStatus:'PASS',consumptionStatus:'PASS',diagnostics:{missingRows:0,unexpectedRows:0,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'},{componentId:'missing',status:'PASS'}],hasMoreComponents:false}},
 ]}}
 const ui=render(<DeliveryJourney analysis={detailed}/>)
 const navigate=()=>ui.getByRole('button',{name:'定位组件 dashboard 最近可见验收检查 r2 · 未通过'})
 const expectedCheck=()=>ui.getByRole('listitem',{name:'验收轮次 r2 · 组件 dashboard'})
 const back=()=>within(expectedCheck()).getByRole('button',{name:'定位组件 dashboard 的交接记录'})
 expect(ui.queryByRole('button',{name:/定位组件 other 最近可见验收检查/})).toBeNull()
 expect(ui.queryByRole('button',{name:/定位组件 dashboard 最近可见验收检查 r3/})).toBeNull()
 const otherBaseline=ui.getByRole('article',{name:'验收轮次 r3'})
 otherBaseline.querySelector('details')!.open=true
 expect(within(otherBaseline).getByRole('listitem',{name:'验收轮次 r3 · 组件 dashboard'})).toBeTruthy()
 expect(within(otherBaseline).queryByRole('button',{name:'定位组件 dashboard 的交接记录'})).toBeNull()
 const older=ui.getByRole('article',{name:'验收轮次 r1'})
 older.querySelector('details')!.open=true
 expect(within(older).getByRole('listitem',{name:'验收轮次 r1 · 组件 missing'})).toBeTruthy()
 expect(within(older).queryByRole('button',{name:'定位组件 missing 的交接记录'})).toBeNull()
 fireEvent.click(navigate())
 expect(expectedCheck().closest('details')?.open).toBe(true)
 expect(document.activeElement).toBe(expectedCheck())
 expect(expectedCheck().textContent).toContain('未通过')
 fireEvent.click(back())
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'组件 dashboard'}))
 expect(ui.getByRole('article',{name:'组件 dashboard'}).textContent).toContain('已交接')
 fireEvent.click(ui.getByRole('button',{name:'打开证据对照工作区'}))
 fireEvent.click(navigate())
 expect(ui.getByRole('region',{name:'交付证据对照工作区'}).querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 expect(expectedCheck().closest('details')?.open).toBe(true)
 expect(document.activeElement).toBe(expectedCheck())
 fireEvent.click(back())
 expect(document.activeElement).toBe(ui.getByRole('article',{name:'组件 dashboard'}))
})

it('does not re-target a check after a version change or when either record no longer belongs to the current demand',()=>{
 const detailed:AnalysisSnapshot={...data,deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'HANDED_OFF'}]},verificationHistory:{...data.verificationHistory!,records:[{...data.verificationHistory!.records[0]!,diagnostics:{missingRows:1,unexpectedRows:0,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}}]}}
 const ui=render(<DeliveryJourney analysis={detailed}/>)
 fireEvent.click(ui.getByRole('button',{name:'定位组件 dashboard 最近可见验收检查 r1 · 通过'}))
 const next={...detailed,revision:10,deliverySnapshot:{...detailed.deliverySnapshot!,aggregateRevision:10}}
 ui.rerender(<DeliveryJourney analysis={next}/>)
 expect(ui.getByRole('listitem',{name:'验收轮次 r1 · 组件 dashboard'}).hasAttribute('data-selected')).toBe(false)
 ui.rerender(<DeliveryJourney analysis={{...next,verificationHistory:{...next.verificationHistory!,demandId:'another-demand'}}}/>)
 expect(ui.queryByRole('button',{name:/定位组件 dashboard 最近可见验收检查/})).toBeNull()
 expect(ui.queryByRole('button',{name:'定位组件 dashboard 的交接记录'})).toBeNull()
})

it('opens the exact evidence group from the journey stage and switches existing DockKit tabs without inventing results',()=>{
 const complete:AnalysisSnapshot={...data,deliverySnapshot:{...data.deliverySnapshot!,components:[{id:'dashboard',state:'HANDED_OFF'}]},verificationHistory:{...data.verificationHistory!,records:[{...data.verificationHistory!.records[0]!,consumptionStatus:'PASS'}]}}
 const ui=render(<DeliveryJourney analysis={complete}/>)
 expect(ui.queryByRole('region',{name:'组件交接状态'})).toBeNull()
 expect(ui.queryByRole('button',{name:/需求分析：/})).toBeNull()
 expect(ui.queryByRole('button',{name:/交付结果：/})).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'消费验收：本基线历史通过，查看证据'}))
 expect(document.activeElement).toBe(ui.getByRole('region',{name:'消费验收记录'}))
 expect(ui.getByText('未交付')).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:'打开证据对照工作区'}))
 fireEvent.click(ui.getByRole('button',{name:'消费验收：本基线历史通过，查看证据'}))
 const desk=ui.getByRole('region',{name:'交付证据对照工作区'})
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 expect(document.activeElement).toBe(ui.getByRole('region',{name:'消费验收记录'}))
 fireEvent.click(ui.getByRole('button',{name:'组件交接：1/1 已交接，查看证据'}))
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 expect(document.activeElement).toBe(ui.getByRole('region',{name:'组件交接状态'}))
 expect(ui.getByText('未交付')).toBeTruthy()
 const {deliverySnapshot,verificationHistory,...early}=complete
 ui.rerender(<DeliveryJourney analysis={{...early,revision:10,demandStatus:'ANALYZING'}}/>)
 expect(ui.queryByRole('button',{name:/组件交接：|消费验收：/})).toBeNull()
 expect(ui.queryByRole('region',{name:'交付证据对照工作区'})).toBeNull()
})
