import {describe,expect,it} from 'vitest'
import {executionAttention,attentionPresentation,type ExecutionStatus} from '../src/client/execution-attention.ts'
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

describe('native interaction attention presentation',()=>{
 it('distinguishes native question, plan review and approval for the exact session',()=>{
  for(const [kind,label,action] of [
   ['question','待补充信息','回答问题'],
   ['plan-review','待审阅方案','审阅方案'],
   ['approval','待操作审批','查看审批']
  ] as const){
   const status=fact({pendingInteraction:{kind,sessionId:'a',key:'request-1'}})
   expect(attentionPresentation('a','decision',status)).toEqual({label,action,urgent:true})
  }
 })
 it('never offers a specific decision action for stale, foreign or unknown requests',()=>{
  for(const value of [{kind:'approval',sessionId:'b',key:'request-1'},{kind:'approval',sessionId:'a',key:''},{kind:'other',sessionId:'a',key:'request-1'},{kind:'approval',sessionId:'a',key:'request-1',answerable:false},undefined]){
   expect(attentionPresentation('a','decision',fact({pendingInteraction:value}))).toEqual({label:'待人工处理',action:'进入会话处理',urgent:true})
  }
  expect(attentionPresentation('a','recent',fact({pendingInteraction:{kind:'approval',sessionId:'a',key:'r'}}))).toEqual({label:'最近会话',action:'继续工作',urgent:false})
 })
})
