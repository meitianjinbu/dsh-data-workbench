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
  expect(ui.getByText('Which scope? · OPEN')).toBeTruthy()
  fireEvent.click(ui.getByRole('button',{name:'返回原生协作会话'}))
  expect(resume).toHaveBeenCalledTimes(1)
  await act(async()=>lost())
  expect(ui.queryByText('Monthly review')).toBeNull()
  expect(ui.queryByRole('button',{name:'返回原生协作会话'})).toBeNull()
 })
})
