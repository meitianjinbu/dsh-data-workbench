import {describe,expect,it} from 'vitest'
import {sameWorkBinding,verifyAssignedWork} from '../src/client/assigned-work.ts'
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
