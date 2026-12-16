// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react'
import {AssignedWorkPanel} from '../src/client/AssignedWorkPanel.tsx'
import type {WorkListFrame} from '../src/types.ts'
afterEach(cleanup)
describe('project attention preserves explicit scope',()=>{
 it('never broadens a selected project after an authorized roster changes',async()=>{
  const a={demandId:'a',projectId:'p1',title:'First work',status:'ANALYZING',revision:2,sessionId:'s1'}
  const b={...a,demandId:'b',projectId:'p2',title:'Other work',sessionId:'s2'}
  let release:()=>void=()=>{}
  const update=new Promise<void>(resolve=>{release=resolve})
  const follow=async function*(signal:AbortSignal){
   yield {status:'available',items:[a,b],hasMore:false} satisfies WorkListFrame
   await update
   if(signal.aborted)return
   yield {status:'available',items:[b],hasMore:false} satisfies WorkListFrame
   await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
  }
  const open=vi.fn()
  const ui=render(<AssignedWorkPanel follow={follow} sessionAvailable={()=>true} openSession={open} attention={()=>undefined} attentionOrder={[]}/>)
  await ui.findByText('First work')
  fireEvent.change(ui.getByRole('combobox'),{target:{value:'p1'}})
  expect(ui.queryByText('Other work')).toBeNull()
  await act(async()=>{release();await update})
  await ui.findByText('所选项目当前不在授权清单中。请主动选择其他项目。')
  expect((ui.getByRole('combobox') as HTMLSelectElement).value).toBe('p1')
  expect(ui.queryByText('Other work')).toBeNull()
  expect(open).not.toHaveBeenCalled()
  fireEvent.change(ui.getByRole('combobox'),{target:{value:''}})
  await waitFor(()=>expect(ui.getByText('Other work')).toBeTruthy())
 })
})
