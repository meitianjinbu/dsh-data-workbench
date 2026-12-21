// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react'
import {AssignedWorkPanel} from '../src/client/AssignedWorkPanel.tsx'
import type {WorkListFrame} from '../src/types.ts'
afterEach(cleanup)
describe('project attention preserves explicit scope',()=>{
 it('separates verified urgent actions without inventing a decision for an unavailable session',async()=>{
  const first={demandId:'a',projectId:'p1',title:'Needs review',status:'ANALYZING',revision:2,sessionId:'s1'}
  const other={...first,demandId:'b',title:'Background work',sessionId:'s2'}
  const absent={...first,demandId:'c',title:'Unavailable session',sessionId:'s3'}
  const follow=async function*(signal:AbortSignal){yield {status:'available',items:[first,other,absent],hasMore:false} satisfies WorkListFrame;await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})}
  const ui=render(<AssignedWorkPanel follow={follow} sessionAvailable={id=>id!=='s3'} openSession={vi.fn()} attention={id=>id==='s2'?{label:'AI 执行中',action:'查看执行进展',urgent:false}:{label:'待审阅方案',action:'审阅方案',urgent:true}} attentionOrder={['s1','s2','s3']}/>)
  await ui.findByText('Needs review')
  const urgent=ui.getByRole('region',{name:'需要人工处理'})
  expect(urgent.textContent).toContain('Needs review');expect(urgent.textContent).not.toContain('Unavailable session')
  expect(ui.getByRole('region',{name:'其他项目工作'}).textContent).toContain('Background work')
  expect(ui.getByRole('region',{name:'其他项目工作'}).textContent).toContain('Unavailable session')
  expect(ui.getAllByRole('button',{name:'审阅方案'})).toHaveLength(1)
 })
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

it('uses shared display metadata but never reuses it for the independent Session-entry authorization',async()=>{
 const row={demandId:'a',projectId:'p1',title:'Work with a revoked entry',status:'ANALYZING',revision:2,sessionId:'s1'}
 const display=vi.fn(async function*(signal:AbortSignal){
  yield {status:'available',items:[row],hasMore:false} satisfies WorkListFrame
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 })
 const reauthorize=vi.fn(async function*(){yield {status:'unavailable'} satisfies WorkListFrame})
 const open=vi.fn()
 const ui=render(<AssignedWorkPanel follow={reauthorize} observe={display} sessionAvailable={()=>true} openSession={open} attention={()=>undefined} attentionOrder={[]}/>)
 await ui.findByText(row.title)
 expect(display).toHaveBeenCalledTimes(1);expect(reauthorize).not.toHaveBeenCalled()
 fireEvent.click(ui.getByRole('button',{name:'继续工作'}))
 await waitFor(()=>expect(reauthorize).toHaveBeenCalledTimes(1))
 expect(open).not.toHaveBeenCalled()
})

it('cancels an in-flight fresh Session check if the displayed binding is withdrawn and then restored',async()=>{
 const row={demandId:'a',projectId:'p1',title:'Transient binding',status:'ANALYZING',revision:2,sessionId:'s1'}
 const frame:WorkListFrame={status:'available',items:[row],hasMore:false}
 let change=()=>{},confirm=()=>{}
 const changeGate=new Promise<void>(resolve=>{change=resolve}),confirmation=new Promise<void>(resolve=>{confirm=resolve})
 const display=async function*(signal:AbortSignal):AsyncIterable<WorkListFrame>{
  yield frame;await changeGate
  if(signal.aborted)return
  yield {status:'available',items:[],hasMore:false};yield frame
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 }
 const reauthorize=vi.fn(async function*(signal:AbortSignal){await confirmation;if(!signal.aborted)yield frame})
 const open=vi.fn()
 const ui=render(<AssignedWorkPanel follow={reauthorize} observe={display} sessionAvailable={()=>true} openSession={open} attention={()=>undefined} attentionOrder={[]}/>)
 await ui.findByText(row.title)
 fireEvent.click(ui.getByRole('button',{name:'继续工作'}))
 await waitFor(()=>expect(reauthorize).toHaveBeenCalledTimes(1))
 await act(async()=>{change();await changeGate})
 expect(reauthorize.mock.calls[0]?.[0].aborted).toBe(true)
 await act(async()=>{confirm();await confirmation})
 expect(open).not.toHaveBeenCalled()
 expect(ui.getByText(row.title)).toBeTruthy()
})
