import {describe,expect,it} from 'vitest'
import {executionAttention,type ExecutionStatus} from '../src/client/execution-attention.ts'
const row=(id:string,running=false,blank=false,updatedAt=1)=>({id,displayTitle:id,running,blank,updatedAt})
const fact=(patch:Partial<ExecutionStatus>={}):ExecutionStatus=>({running:undefined,completionUnread:false,completionFailed:false,...patch})
describe('native execution attention',()=>{
 it('prioritizes pending interaction, unread failures, running, then unread and recent',()=>{
  const rows=[row('recent'),row('unread'),row('active',true),row('failure'),row('decision',true)]
  const status=new Map([['decision',fact({pendingInteraction:{key:'request'}})],['failure',fact({completionUnread:true,completionFailed:true})],['unread',fact({completionUnread:true})]])
  expect(executionAttention(rows,status,new Set()).map(r=>[r.id,r.attention])).toEqual([['decision','decision'],['failure','failed'],['active','running'],['unread','unread'],['recent','recent']])
 })
 it('does not surface archived, blank idle, or noncatalog status entries',()=>{
  const rows=[row('archived',true),row('blank',false,true),row('known',true)]
  const status=new Map([['unknown',fact({pendingInteraction:{}})],['known',fact({running:false})]])
  expect(executionAttention(rows,status,new Set(['archived'])).map(r=>[r.id,r.attention])).toEqual([['known','recent']])
 })
 it('does not turn a previously acknowledged failure into a new attention request',()=>{
  expect(executionAttention([row('a')],new Map([['a',fact({completionFailed:true})]]),new Set())[0]?.attention).toBe('recent')
 })
})
