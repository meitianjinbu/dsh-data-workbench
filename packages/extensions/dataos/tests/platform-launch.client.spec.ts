import {expect,it} from 'vitest'
import {verifyPlatformLaunch} from '../src/client/platform-launch.ts'
import type {ProfessionalWorkFollower} from '../src/client/authorized-work-stream.ts'
import type {ProfessionalWorkFrame,ProfessionalWorkItem,ProfessionalPlatformTarget} from '../src/types.ts'

const target:ProfessionalPlatformTarget={id:'dw',platform:'DATAWORKS',label:'DataWorks 开发',url:'https://dw.test/project'}
const item:ProfessionalWorkItem={projectId:'project',demandId:'d1',title:'订单交付',aggregateRevision:8,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'orders',componentType:'DATASET',workScope:'DEVELOPMENT',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'HANDED_OFF',specificationJson:'{}',developmentInputJson:null,dependencyIds:[],authorized:false,platformTargets:[target]}
const frame=(...items:ProfessionalWorkItem[]):ProfessionalWorkFrame=>({status:'available',items,hasMore:false})
function follower(value:ProfessionalWorkFrame){
 let reads=0,closed=0
 const follow:ProfessionalWorkFollower=async function*(){
  reads++
  try{yield value}finally{closed++}
 }
 return {follow,counts:()=>[reads,closed]}
}
it('opens an independent observation and disposes it after matching the exact current grant',async()=>{
 const source=follower(frame(item))
 expect(await verifyPlatformLaunch(source.follow,item,target,new AbortController().signal)).toBe(true)
 expect(source.counts()).toEqual([1,1])
})
it('does not reuse a stale roster, accept another component grant or infer a changed URL',async()=>{
 for(const value of [
  {status:'unavailable'} as const,
  frame({...item,aggregateRevision:9}),
  frame({...item,componentId:'other'}),
  frame({...item,subjectHash:'c'.repeat(64)}),
  frame({...item,platformTargets:[{...target,url:'https://dw.test/new'}]}),
  frame({...item,platformTargets:undefined}),
  frame(item,item),
 ]){
  const source=follower(value)
  expect(await verifyPlatformLaunch(source.follow,item,target,new AbortController().signal)).toBe(false)
  expect(source.counts()).toEqual([1,1])
 }
 const source=follower(frame(item))
 expect(await verifyPlatformLaunch(source.follow,{...item,ownerRole:'DATA_OWNER'},target,new AbortController().signal)).toBe(false)
 expect(source.counts()).toEqual([0,0])
})
it('denies late frames after cancellation or carrier loss, including during stream disposal',async()=>{
 const controller=new AbortController()
 const lost:ProfessionalWorkFollower=async function*(_signal,onCarrierLost){
  onCarrierLost();yield frame(item)
 }
 expect(await verifyPlatformLaunch(lost,item,target,controller.signal)).toBe(false)
 const cancelled:ProfessionalWorkFollower=async function*(){
  controller.abort();yield frame(item)
 }
 expect(await verifyPlatformLaunch(cancelled,item,target,controller.signal)).toBe(false)
 const late:ProfessionalWorkFollower=async function*(_signal,onCarrierLost){
  try{yield frame(item)}finally{onCarrierLost()}
 }
 expect(await verifyPlatformLaunch(late,item,target,new AbortController().signal)).toBe(false)
})
