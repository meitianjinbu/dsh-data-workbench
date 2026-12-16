import {describe,expect,it} from 'vitest'
import {sameWorkBinding,verifyAssignedWork,verifySessionWork,matchesWorkDemand} from '../src/client/assigned-work.ts'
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
