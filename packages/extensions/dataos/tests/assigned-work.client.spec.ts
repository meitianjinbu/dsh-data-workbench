import {describe,expect,it} from 'vitest'
import {orderAssignedWork,sameWorkBinding,verifyAssignedWork,verifySessionWork,matchesWorkDemand} from '../src/client/assigned-work.ts'
const item={demandId:'d1',projectId:'p1',title:'Renewal',status:'ANALYZING',revision:2,sessionId:'s1'}
const frame={status:'available',items:[item],hasMore:false}
describe('assigned work projection',()=>{
 it('keeps real domain identity apart from execution and strips other payloads',()=>{
  expect(verifyAssignedWork({...frame,items:[{...item,secret:'x'}]})).toEqual(frame)
  expect(verifyAssignedWork({...frame,items:[{...item,sessionId:null}]})).toBeDefined()
 })
 it('rejects invalid scope, duplicated demands and shared session aliases',()=>{
  for(const items of [[{...item,projectId:''}],[item,item],[item,{...item,demandId:'d2'}],[{...item,revision:0}]])expect(verifyAssignedWork({...frame,items})).toBeUndefined()
 })
 it('only resumes the exact authorized binding, never a null or swapped session',()=>{
  expect(sameWorkBinding(item,{...item,revision:3})).toBe(true)
  expect(sameWorkBinding(item,{...item,projectId:'p2'})).toBe(false)
  expect(sameWorkBinding(item,{...item,sessionId:'s2'})).toBe(false)
  expect(sameWorkBinding({...item,sessionId:null},{...item,sessionId:null})).toBe(false)
 })
})

describe('current session context',()=>{
 it('accepts only one exact bound work, never a truncated or other session roster',()=>{
  expect(verifySessionWork(frame,'s1')).toEqual(item)
  expect(verifySessionWork(frame,'s2')).toBeUndefined()
  expect(verifySessionWork({...frame,hasMore:true},'s1')).toBeUndefined()
  expect(verifySessionWork({...frame,items:[]},'s1')).toBeUndefined()
 })
 it('does not quote an object belonging to another demand or unknown scope',()=>{
  expect(matchesWorkDemand(item,'s1','d1')).toBe(true)
  expect(matchesWorkDemand(item,'s1','d2')).toBe(false)
  expect(matchesWorkDemand(item,'s2','d1')).toBe(false)
  expect(matchesWorkDemand(undefined,'s1','d1')).toBe(false)
 })
})

describe('authorized project work attention order',()=>{
 it('orders only assigned rows by their native execution attention, retaining unbound work',()=>{
  const decision={...item,demandId:'d2',sessionId:'s2',projectId:'p2'}
  const running={...item,demandId:'d3',sessionId:'s3'}
  const unbound={...item,demandId:'d4',sessionId:null}
  const unavailable={...item,demandId:'d5',sessionId:'s5'}
  const input=[unbound,item,unavailable,running,decision]
  expect(orderAssignedWork(input,['s2','s3','s1','not-assigned'])).toEqual([decision,running,item,unbound,unavailable])
  expect(input).toEqual([unbound,item,unavailable,running,decision])
  expect(orderAssignedWork(input.filter(row=>row.projectId==='p1'),['s2','s3','s1'])).toEqual([running,item,unbound,unavailable])
 })
 it('preserves the authorized roster order if execution attention is unavailable',()=>{
  const unbound={...item,demandId:'d2',sessionId:null}
  const input=[unbound,item]
  expect(orderAssignedWork(input,[])).toEqual(input)
 })
})

it('validates unbound domain snapshots but rejects invented execution state',()=>{
 const unbound={...item,sessionId:null}
 const analysis={demandId:item.demandId,projectId:item.projectId,sessionId:null,revision:item.revision,intent:null,issues:[],collaboration:[],hasMore:false,authorized:false}
 const value={...frame,items:[unbound],analysis}
 expect(verifyAssignedWork(value)?.analysis).toEqual(analysis)
 expect(verifyAssignedWork({...value,analysis:{...analysis,sessionId:'s1'}})).toBeUndefined()
 expect(verifyAssignedWork({...value,analysis:{...analysis,execution:{agent:'idle',resume:'empty'}}})).toBeUndefined()
 expect(verifyAssignedWork({...value,analysis:{...analysis,projectId:'foreign'}})).toBeUndefined()
})

it('only accepts a positive durable handoff signal on an exact bound work item',()=>{
 const pending={...item,resumePending:true}
 expect(verifyAssignedWork({...frame,items:[pending]})?.items[0]).toEqual(pending)
 for(const row of [{...pending,resumePending:false},{...pending,resumePending:'true'},{...pending,sessionId:null}]){
  expect(verifyAssignedWork({...frame,items:[row as never]})).toBeUndefined()
 }
 expect(verifyAssignedWork(frame)?.items[0]).not.toHaveProperty('resumePending')
})
