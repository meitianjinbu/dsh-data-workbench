import {describe,expect,it} from 'vitest'
import {workbenchAudience,projectDirectory,workInProject,workTarget,resolveWorkTarget,exactFocusWork} from '../src/client/workbench-projection.ts'
import {executionAttention,resumableExecutionRows,workAttentionGroup} from '../src/client/execution-attention.ts'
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
 it('allows an explicitly bound blank Session to resume without surfacing idle blank Sessions as attention items',()=>{
  const native=[
   {id:'s1',displayTitle:'blank bound',blank:true,running:false,updatedAt:4},
   {id:'s2',displayTitle:'recent',blank:false,running:false,updatedAt:3},
   {id:'archived',displayTitle:'archived',blank:false,running:true,updatedAt:2},
   {id:'unbound',displayTitle:'blank unbound',blank:true,running:false,updatedAt:1},
  ]
  const archived=new Set(['archived'])
  const eligible=resumableExecutionRows(native,archived)
  expect(eligible.map(item=>item.id)).toEqual(['s1','s2','unbound'])
  expect(executionAttention(native,new Map(),archived).map(item=>item.id)).toEqual(['s2'])
  // Availability is not visibility or authority: the domain roster still owns entry.
  expect(resolveWorkTarget(frame,{...workTarget(row),sessionId:'unbound'})).toBeUndefined()
  expect(resolveWorkTarget(frame,workTarget(row))?.sessionId).toBe('s1')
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

it('separates native human decisions, failures and durable AI handoffs without treating queue presence as execution',()=>{
 const pending:AssignedWork={...row,resumePending:true}
 const decision={label:'待操作审批',action:'查看审批',urgent:true}
 const failure={label:'执行异常未读',action:'查看执行异常',urgent:true}
 const running={label:'AI 执行中',action:'查看执行进展',urgent:false}
 expect(workAttentionGroup(pending,decision)).toBe('human')
 expect(workAttentionGroup(pending,failure)).toBe('human')
 expect(workAttentionGroup(pending,running)).toBe('handoff')
 expect(workAttentionGroup(pending,undefined)).toBe('handoff')
 expect(workAttentionGroup(other,running)).toBe('other')
 expect(workAttentionGroup(other,undefined)).toBe('other')
})
