// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {governanceResult} from '../src/client/governance-result.ts'
import {GovernanceResultCard} from '../src/client/GovernanceToolView.tsx'
import {CollaborationWorkspace} from '../src/client/CollaborationWorkspace.tsx'
import type {AssignedWork,AnalysisSnapshot,WorkListFrame} from '../src/types.ts'
afterEach(cleanup)
const hash='a'.repeat(64)
const reference={kind:'DataOSGovernanceReference',demandId:'d',projectId:'p',sessionId:'s',aggregateRevision:9,agreementRevision:2,agreementHash:hash,verificationRevision:1,componentId:'dashboard',authorized:false}
const verification={revision:1,agreementHash:hash,componentStatus:'PASS',consumptionStatus:'FAIL',diagnostics:{missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'dashboard',status:'PASS'}],hasMoreComponents:false}} as const
const component={id:'dashboard',state:'INVALIDATED',componentType:'BI_DASHBOARD',ownerRole:'BI_OWNER',repairContext:{verificationRevision:1,reason:'Wrong window'}} as const
const raw={reference,verification,component,authorized:false}
const args=JSON.stringify({demandId:'d',referenceJson:JSON.stringify(reference)})
const receipt=()=>governanceResult(args,JSON.stringify(raw))!
const work:AssignedWork={demandId:'d',projectId:'p',sessionId:'s',revision:9,status:'HANDED_OFF',title:'Order'}
const analysis:AnalysisSnapshot={demandId:'d',projectId:'p',sessionId:'s',revision:9,demandStatus:'HANDED_OFF',authorized:false,hasMore:false,intent:null,issues:[],collaboration:[],deliverySnapshot:{demandId:'d',scope:'DEMAND_DELIVERY_SNAPSHOT',aggregateRevision:9,agreementRevision:2,agreementHash:hash,components:[component],hasMore:false,authorized:false},verificationHistory:{demandId:'d',scope:'DEMAND_HISTORY',records:[{...verification,diagnostics:{...verification.diagnostics,componentResults:[...verification.diagnostics.componentResults]}}],hasMore:false,authorized:false}}
const frame:WorkListFrame={status:'available',items:[work],hasMore:false,analysis}
function stream(value:WorkListFrame,signal:AbortSignal){return (async function*(){yield value;await new Promise<void>(r=>{if(signal.aborted)r();else signal.addEventListener('abort',()=>r(),{once:true})})})()}
describe('native governance result projection',()=>{
 it('accepts only exact settled receipt evidence, not a divergent or permissive result',()=>{
  expect(receipt()).toMatchObject({reference,verification,component})
  expect(governanceResult(args,JSON.stringify({...raw,authorized:true}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,reference:{...reference,projectId:'other'}}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,verification:{...verification,revision:2}}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,component:{...component,state:'REHANDED_OFF'}}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,component:{...component,id:'other'}}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,verification:{...verification,diagnostics:{...verification.diagnostics,missingRows:-1}}}))).toBeUndefined()
  expect(governanceResult(args,JSON.stringify({...raw,extraRows:[{secret:'x'}]}))).toBeUndefined()
 })
 it('opens exact evidence from a result, re-reads authoritative snapshot and preserves the native draft',async()=>{
  const follow=vi.fn((_id:string,signal:AbortSignal)=>stream(frame,signal))
  const ui=render(<CollaborationWorkspace sessionId="s" work={work} followAnalysis={follow} insertQuote={vi.fn(()=>true)} returnToWork={vi.fn()}><GovernanceResultCard result={receipt()}/><textarea aria-label="Native draft" defaultValue="keep"/></CollaborationWorkspace>)
  await ui.findByRole('article',{name:'组件 dashboard'})
  const input=ui.getByLabelText('Native draft')
  fireEvent.click(ui.getByRole('button',{name:'专注 AI 执行'}))
  const card=ui.getByRole('region',{name:'治理证据回执'})
  expect(card.textContent).toContain('组件通过 · 消费未通过')
  expect(card.textContent).not.toContain('DataOSGovernanceReference')
  fireEvent.click(ui.getByRole('button',{name:'定位当前治理证据'}))
  await ui.findByText('已定位当前治理证据')
  expect(follow.mock.calls.length).toBeGreaterThanOrEqual(2)
  expect(ui.getByLabelText('AI 协作工作台').getAttribute('data-dataos-collaboration-mode')).toBe('split')
  expect(document.activeElement).toBe(ui.getByRole('article',{name:'组件 dashboard'}))
  expect(ui.getByLabelText('Native draft')).toBe(input)
 })
 it('withdraws object details and actions outside exact work, and refuses an old revision after refresh',async()=>{
  let reads=0
  const revised={...work,revision:10}
  const updated:WorkListFrame={...frame,items:[revised],analysis:{...analysis,revision:10,deliverySnapshot:{...analysis.deliverySnapshot!,aggregateRevision:10,components:[{id:'dashboard',state:'REHANDED_OFF'}]}}}
  const follow=(_id:string,signal:AbortSignal)=>stream(++reads===1?frame:updated,signal)
  const props={sessionId:'s',work,followAnalysis:follow,insertQuote:vi.fn(()=>true),returnToWork:vi.fn()}
  const child=<GovernanceResultCard result={receipt()}/>
  const ui=render(<CollaborationWorkspace {...props}>{child}</CollaborationWorkspace>)
  await ui.findByRole('article',{name:'组件 dashboard'})
  fireEvent.click(ui.getByRole('button',{name:'专注 AI 执行'}))
  fireEvent.click(ui.getByRole('button',{name:'定位当前治理证据'}))
  await ui.findByText('治理证据已变化或不可用，请重新调查。')
  expect(ui.queryByText('已定位当前治理证据')).toBeNull()
  ui.rerender(<CollaborationWorkspace {...props} work={undefined}>{child}</CollaborationWorkspace>)
  expect(ui.queryByRole('button',{name:'定位当前治理证据'})).toBeNull()
  expect(ui.queryByText('Wrong window')).toBeNull()
  ui.rerender(<CollaborationWorkspace {...props}>{child}</CollaborationWorkspace>)
  await ui.findByRole('article',{name:'组件 dashboard'})
  expect(ui.queryByText('治理证据已变化或不可用，请重新调查。')).toBeNull()
  expect(ui.queryByText('已定位当前治理证据')).toBeNull()
 })
})
