import {describe,expect,it} from 'vitest'
import {workbenchAudience,projectDirectory,workInProject,workTarget,resolveWorkTarget,exactFocusWork} from '../src/client/workbench-projection.ts'
import type {AssignedWork,WorkListFrame} from '../src/types.ts'
const row:AssignedWork={projectId:'sales',demandId:'renewal',sessionId:'s1',title:'续约率',revision:2,status:'ANALYZING'}
const other:AssignedWork={...row,projectId:'logistics',sessionId:'s2',demandId:'orders',title:'订单实时链路'}
const frame:WorkListFrame={status:'available',items:[row,other],hasMore:false}
describe('DataOS workbench projection: UX-D03/04 and AUD-A01/02/04',()=>{
 it('does not infer a BP role from the absence of business questions or an unscoped native session',()=>{
  expect(workbenchAudience('loading',false,frame)).toBe('checking')
  expect(workbenchAudience('unavailable',false,undefined)).toBe('checking')
  expect(workbenchAudience('unavailable',false,{status:'unavailable'})).toBe('unavailable')
  expect(workbenchAudience('unavailable',false,frame)).toBe('bp')
 })
 it('prioritizes the business-only surface and does not fall back to technical work after withdrawal',()=>{
  expect(workbenchAudience('available',true,frame)).toBe('business')
  expect(workbenchAudience('loading',true,frame)).toBe('business')
  expect(workbenchAudience('unavailable',true,frame)).toBe('business')
 })
 it('restores only the exact project, demand and Session from a freshly authorized frame',()=>{
  const target=workTarget(row)
  expect(target).toEqual({projectId:'sales',demandId:'renewal',sessionId:'s1'})
  expect(resolveWorkTarget(frame,target)).toEqual(row)
  expect(resolveWorkTarget({status:'available',items:[{...row,revision:3,title:'更新需求'}],hasMore:false},target)?.revision).toBe(3)
  expect(resolveWorkTarget(frame,{...target!,projectId:'logistics'})).toBeUndefined()
  expect(resolveWorkTarget(frame,{...target!,sessionId:'s2'})).toBeUndefined()
  expect(resolveWorkTarget({status:'unavailable'},target)).toBeUndefined()
  expect(resolveWorkTarget({status:'available',items:[other],hasMore:false},target)).toBeUndefined()
  const unbound={...row,sessionId:null}
  const domainTarget=workTarget(unbound)
  expect(domainTarget).toEqual({projectId:'sales',demandId:'renewal',sessionId:null})
  expect(exactFocusWork({status:'available',items:[unbound],hasMore:false},domainTarget)).toEqual(unbound)
  expect(exactFocusWork({status:'available',items:[row],hasMore:false},domainTarget)).toBeUndefined()
  expect(exactFocusWork(frame,target)).toBeUndefined()
  expect(exactFocusWork({status:'available',items:[row],hasMore:true},target)).toBeUndefined()
  expect(exactFocusWork({status:'available',items:[row],hasMore:false},target)).toEqual(row)
  expect(exactFocusWork({status:'available',items:[other],hasMore:false},target)).toBeUndefined()
 })
 it('groups actual authorized project references, never selects a default project',()=>{
  expect(projectDirectory(frame)).toEqual([{projectId:'logistics',workCount:1},{projectId:'sales',workCount:1}])
  expect(projectDirectory(undefined)).toEqual([])
  expect(projectDirectory({status:'unavailable'})).toEqual([])
  expect(workInProject(frame,'')).toEqual([])
  expect(workInProject(frame,'sales')).toEqual([row])
  expect(workInProject(frame,'logistics')).toEqual([other])
  expect(workInProject(frame,'other')).toEqual([])
 })
})
