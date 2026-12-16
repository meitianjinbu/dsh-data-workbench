// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {CandidateHistory} from '../src/client/CandidateHistory.tsx'
import type {CandidateListResult,PortRequest} from '../src/types.ts'
const h='a'.repeat(64),port:PortRequest={demandId:'d1',portId:'out',releaseHash:h,productRef:{kind:'DataProduct',domainId:'sales',id:'orders',version:'1',contentHash:h}}
const candidate={id:'candidate-1',contentHash:h,candidateHash:h}
const frame:CandidateListResult={status:'available',projectId:'p1',demandId:'d1',baseHash:h,candidates:[candidate],hasMore:false,authorized:false}
afterEach(cleanup)
describe('candidate restoration interaction',()=>{
 it('loads the scoped roster and explicitly restores only after the user chooses',async()=>{
  const load=vi.fn(async()=>frame),onRestore=vi.fn()
  const props={port,baseHash:h,load,onRestore,refreshKey:''}
  const ui=render(<CandidateHistory {...props} blocked/>)
  const button=await screen.findByRole('button',{name:'恢复并审阅'})
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(onRestore).not.toHaveBeenCalled()
  ui.rerender(<CandidateHistory {...props} blocked={false}/>)
  fireEvent.click(button)
  expect(onRestore).toHaveBeenCalledExactlyOnceWith(candidate)
 })
 it('discards a delayed previous-scope response and denies unavailable results',async()=>{
  let complete:(value:CandidateListResult)=>void=()=>{}
  const old=vi.fn((_signal:AbortSignal)=>new Promise<CandidateListResult>(resolve=>{complete=resolve}))
  const next=vi.fn(async():Promise<CandidateListResult>=>({status:'unavailable',authorized:false}))
  const onRestore=vi.fn()
  const ui=render(<CandidateHistory port={port} baseHash={h} load={old} onRestore={onRestore} blocked={false} refreshKey=""/>)
  await waitFor(()=>expect(old).toHaveBeenCalledTimes(1))
  ui.rerender(<CandidateHistory port={{...port,demandId:'d2'}} baseHash={h} load={next} onRestore={onRestore} blocked={false} refreshKey=""/>)
  await screen.findByText('候选清单不可用，请检查授权或重试。')
  expect(old.mock.calls[0]?.[0].aborted).toBe(true)
  await act(async()=>complete(frame))
  expect(screen.queryByRole('button',{name:'恢复并审阅'})).toBeNull()
  expect(screen.queryByText('项目 p1 / 需求 d1')).toBeNull()
 })
})
