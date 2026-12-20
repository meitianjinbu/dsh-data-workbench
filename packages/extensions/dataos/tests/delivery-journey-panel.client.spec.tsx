// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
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
