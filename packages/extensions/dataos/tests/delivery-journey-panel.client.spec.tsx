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
