import {describe,it,expect,vi} from 'vitest'
import {readAnalysisFrame} from './dataos-analysis-reader.ts'
const work={demandId:'d',projectId:'p',sessionId:'s',revision:4,status:'ANALYZING',title:'Renewal'}
const raw={demand:{demandId:'d',projectId:'p',revision:4},intent:{goal:'Monthly review',revision:1,consumptionRequirements:[{scenario:'Dashboard'}]},issues:[{id:'scope',question:'Which grain?',status:'OPEN',stale:false,evidence:[{evidenceId:'e',sourceId:'contracts',revision:1,outcome:'FAIL',locator:'private-locator'}]}],collaboration:[{id:'q',question:'Which scope?',status:'OPEN',stale:false,issueIds:['scope'],response:'private-response'}],authorized:false}
const signal=new AbortController().signal
describe('authorized demand investigation projection',()=>{
 it('requires exact session binding, reads only bounded safe evidence, rechecks work',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const frame=await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)
  expect(frame.status).toBe('available')
  expect(frame).toMatchObject({analysis:{demandId:'d',projectId:'p',sessionId:'s',revision:4,issues:[{evidence:[{outcome:'FAIL'}]}]}})
  expect(JSON.stringify(frame)).not.toContain('private-')
  expect(listAssignedWork).toHaveBeenCalledTimes(2)
  expect(loadDemandState).toHaveBeenCalledWith({}, {demandId:'d'})
 })
 it('projects durable queue independently from the scoped native execution snapshot',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const pendingResumeEvents=vi.fn(async()=>[{demandId:'d',sessionId:'s',eventId:'e'}])
  const inspect=vi.fn(async()=> 'idle' as const)
  const gateway={listAssignedWork,loadDemandState:loadDemandState as never,pendingResumeEvents:pendingResumeEvents as never}
  const frame=await readAnalysisFrame(gateway,{},'s',signal,{inspect})
  expect(frame).toMatchObject({analysis:{execution:{agent:'idle',resume:'pending'}}})
  expect(pendingResumeEvents).toHaveBeenCalledWith({}, {demandId:'d',limit:1})
  expect(inspect).toHaveBeenCalledWith({},work,signal)
  expect(JSON.stringify(frame)).not.toContain('eventId')
  pendingResumeEvents.mockResolvedValueOnce([{demandId:'d',sessionId:'foreign',eventId:'e'}])
  expect(await readAnalysisFrame(gateway,{},'s',signal)).toMatchObject({analysis:{execution:{agent:'unavailable',resume:'unavailable'}}})
  pendingResumeEvents.mockResolvedValueOnce([])
  expect(await readAnalysisFrame(gateway,{},'s',signal)).toMatchObject({analysis:{execution:{agent:'unavailable',resume:'empty'}}})
  expect(await readAnalysisFrame(gateway,{},'other',signal,{inspect})).toEqual({status:'unavailable'})
  expect(inspect).toHaveBeenCalledTimes(1)
 })
 it('withdraws the entire snapshot if work changes while inspecting execution',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const inspect=vi.fn(async()=>{listAssignedWork.mockResolvedValueOnce({status:'available',items:[],hasMore:false});return 'running' as const})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal,{inspect})).toEqual({status:'unavailable'})
 })
 it('denies foreign session, changed revision and revoked roster',async()=>{
  const loadDemandState=vi.fn(async()=>raw)
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'other',signal)).toEqual({status:'unavailable'})
  expect(loadDemandState).not.toHaveBeenCalled()
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[work],hasMore:false}).mockResolvedValueOnce({status:'available',items:[{...work,revision:5}],hasMore:false})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)).toEqual({status:'unavailable'})
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[work],hasMore:false}).mockResolvedValueOnce({status:'available',items:[],hasMore:false})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)).toEqual({status:'unavailable'})
 })
})

describe('domain-first investigation',()=>{
 const selector={demandId:'d',projectId:'p'}
 const unattached={...work,sessionId:null}
 it('allows authorized demand inspection before an Agent Session exists',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[unattached],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const inspect=vi.fn(async()=> 'idle' as const)
  const pendingResumeEvents=vi.fn(async()=>[])
  const frame=await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never,pendingResumeEvents:pendingResumeEvents as never},{},selector,signal,{inspect})
  expect(frame).toMatchObject({status:'available',items:[unattached],analysis:{demandId:'d',projectId:'p',sessionId:null,revision:4}})
  expect((frame as any).analysis.execution).toBeUndefined()
  expect(listAssignedWork).toHaveBeenNthCalledWith(1,{},selector)
  expect(listAssignedWork).toHaveBeenNthCalledWith(2,{},selector)
  expect(inspect).not.toHaveBeenCalled()
  expect(pendingResumeEvents).not.toHaveBeenCalled()
 })
 it('denies wrong project/demand before accessing state; rejects changed binding or lease after read',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[unattached],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const gateway={listAssignedWork,loadDemandState:loadDemandState as never}
  expect(await readAnalysisFrame(gateway,{}, {...selector,projectId:'foreign'},signal)).toEqual({status:'unavailable'})
  expect(await readAnalysisFrame(gateway,{}, {...selector,demandId:'foreign'},signal)).toEqual({status:'unavailable'})
  expect(loadDemandState).not.toHaveBeenCalled()
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[unattached],hasMore:false}).mockResolvedValueOnce({status:'available',items:[{...unattached,sessionId:'new-session'}] as never,hasMore:false})
  expect(await readAnalysisFrame(gateway,{},selector,signal)).toEqual({status:'unavailable'})
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[unattached],hasMore:false}).mockResolvedValueOnce({status:'available',items:[],hasMore:false})
  expect(await readAnalysisFrame(gateway,{},selector,signal)).toEqual({status:'unavailable'})
 })
})
