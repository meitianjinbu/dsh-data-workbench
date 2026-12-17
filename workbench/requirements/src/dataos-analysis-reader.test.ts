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
