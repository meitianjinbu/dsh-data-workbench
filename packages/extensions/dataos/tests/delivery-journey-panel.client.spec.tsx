// @vitest-environment jsdom
import {afterEach,describe,it,expect} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {DeliveryJourney} from '../src/client/DeliveryJourney.tsx'
import type {AnalysisSnapshot} from '../src/types.ts'
afterEach(cleanup)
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
 it('does not manufacture evidence for an early-phase demand',()=>{
  const {deliverySnapshot,verificationHistory,...early}=data
  const ui=render(<DeliveryJourney analysis={{...early,demandStatus:'ANALYZING'}}/>)
  expect(ui.getByText('尚未基线化')).toBeTruthy()
  expect(ui.queryByRole('button',{name:'查看交付证据'})).toBeNull()
  expect(ui.queryByText('已交付')).toBeNull()
 })
})
