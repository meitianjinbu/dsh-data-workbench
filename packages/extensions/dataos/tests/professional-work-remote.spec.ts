import {describe,expect,it,vi} from 'vitest'
import DataOSRemote from '../src/index.ts'
import type {BusinessQuestionFrame,ProfessionalWorkFrame,ProfessionalWorkItem,WorkListFrame,WorkListRequest,WorkSelector} from '../src/types.ts'

// Exercise the Remote method with a test-owned invocation and trusted lease.
// The browser journey separately exercises the real Cordis and Typert transport.
const clock=vi.hoisted(()=>({wait:vi.fn()}))
vi.mock('node:timers/promises',()=>({setTimeout:clock.wait}))
const item:ProfessionalWorkItem={projectId:'p',demandId:'d',title:'Delivery',aggregateRevision:6,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'c',componentType:'DATASET',workScope:'DATA',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'HANDED_OFF',specificationJson:'{}',developmentInputJson:null,dependencyIds:[],authorized:false}
const original:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
const changed:ProfessionalWorkFrame={status:'available',items:[{...item,aggregateRevision:7,state:'INVALIDATED'}],hasMore:false}

function start(read:()=>Promise<ProfessionalWorkFrame>){
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController()
 const context={}
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:()=>({context,signal:lease.signal}),listProfessionalWork:read}}}
 const stream:AsyncIterable<ProfessionalWorkFrame>=Reflect.apply(DataOSRemote.prototype.followProfessionalWork,receiver,[{scope:'professional'},caller.signal])
 return {iterator:stream[Symbol.asyncIterator](),caller,lease}
}

describe('professional recipient observed work',()=>{
 it('observes changed committed frames, skips unchanged frames and terminates on lease withdrawal',async()=>{
  clock.wait.mockReset().mockResolvedValue(undefined)
  const read=vi.fn(async()=>changed).mockResolvedValueOnce(original).mockResolvedValueOnce({...original})
  const {iterator,caller,lease}=start(read)
  let next:Promise<IteratorResult<ProfessionalWorkFrame>>|undefined
  try{
   expect((await iterator.next()).value).toEqual(original)
   next=iterator.next()
   await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(3),{timeout:500})
   expect((await next).value).toEqual(changed)
   expect(clock.wait).toHaveBeenCalledTimes(2)
   lease.abort()
   expect((await iterator.next()).value).toEqual({status:'unavailable'})
   expect((await iterator.next()).done).toBe(true)
   expect(read).toHaveBeenCalledTimes(3)
  }finally{caller.abort();await next;await iterator.return?.()}
 })
 it('does not emit a read that resolves after authorization ends',async()=>{
  clock.wait.mockReset().mockResolvedValue(undefined)
  let complete!: (value:ProfessionalWorkFrame)=>void
  const read=vi.fn(async():Promise<ProfessionalWorkFrame>=>original).mockImplementationOnce(()=>new Promise<ProfessionalWorkFrame>(resolve=>{complete=resolve}))
  const {iterator,caller,lease}=start(read)
  try{
   const pending=iterator.next()
   await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(1))
   lease.abort()
   complete(changed)
   expect((await pending).value).toEqual({status:'unavailable'})
   expect((await iterator.next()).done).toBe(true)
   expect(clock.wait).not.toHaveBeenCalled()
  }finally{caller.abort();await iterator.return?.()}
 })
})

it.each([
 {request:{scope:'session',sessionId:'s'} as WorkListRequest,selector:'s'},
 {request:{scope:'demand',projectId:'p',demandId:'d'} as WorkListRequest,selector:{projectId:'p',demandId:'d'}},
])('keeps exact assigned metadata scoped to $request.scope and stops on caller cancellation',async({request,selector})=>{
 clock.wait.mockReset().mockResolvedValue(undefined)
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController(),context={}
 const first:WorkListFrame={status:'available',items:[{projectId:'p',demandId:'d',sessionId:'s',title:'Delivery',revision:6,status:'ANALYZING'}],hasMore:false}
 const second:WorkListFrame={...first,items:[{...first.items[0]!,resumePending:true}]}
 const list=vi.fn(async(_context:object,_signal:AbortSignal,_selector:WorkSelector|undefined):Promise<WorkListFrame>=>second).mockResolvedValueOnce(first)
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:()=>({context,signal:lease.signal}),listAssignedWork:list}}}
 const stream:AsyncIterable<WorkListFrame>=Reflect.apply(DataOSRemote.prototype.followAssignedWork,receiver,[request,caller.signal])
 const iterator=stream[Symbol.asyncIterator]()
 try{
  expect((await iterator.next()).value).toEqual(first)
  expect((await iterator.next()).value).toEqual(second)
  expect(list.mock.calls.map(call=>[call[0],call[2]])).toEqual([[context,selector],[context,selector]])
  caller.abort()
  expect((await iterator.next()).done).toBe(true)
  expect(list).toHaveBeenCalledTimes(2)
 }finally{caller.abort();await iterator.return?.()}
})

it('observes the first business question from an authorized empty inbox and stops on withdrawal',async()=>{
 clock.wait.mockReset().mockResolvedValue(undefined)
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController(),context={}
 const empty:BusinessQuestionFrame={status:'available',items:[],hasMore:false}
 const open:BusinessQuestionFrame={status:'available',items:[{requestId:'q',projectId:'p',demandId:'d',title:'Delivery',question:'Which scope?',subjectRevision:1,subjectHash:'h'}],hasMore:false}
 const read=vi.fn(async():Promise<BusinessQuestionFrame>=>open).mockResolvedValueOnce(empty).mockResolvedValueOnce({...empty})
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:()=>({context,signal:lease.signal}),listBusinessQuestions:read,answerBusinessQuestion:vi.fn()}}}
 const stream:AsyncIterable<BusinessQuestionFrame>=Reflect.apply(DataOSRemote.prototype.followBusinessQuestions,receiver,[{scope:'business'},caller.signal])
 const iterator=stream[Symbol.asyncIterator]()
 let next:Promise<IteratorResult<BusinessQuestionFrame>>|undefined
 try{
  expect((await iterator.next()).value).toEqual(empty)
  next=iterator.next()
  await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(3),{timeout:500})
  expect((await next).value).toEqual(open)
  lease.abort()
  expect((await iterator.next()).value).toEqual({status:'unavailable'})
  expect((await iterator.next()).done).toBe(true)
  expect(read).toHaveBeenCalledTimes(3)
 }finally{caller.abort();await next;await iterator.return?.()}
})

it('observes an eligible empty professional inbox until the first real component arrives',async()=>{
 clock.wait.mockReset().mockResolvedValue(undefined)
 const empty:ProfessionalWorkFrame={status:'available',items:[],hasMore:false,eligibleRoles:['DATA_DEVELOPER']}
 const read=vi.fn(async():Promise<ProfessionalWorkFrame>=>original).mockResolvedValueOnce(empty).mockResolvedValueOnce({...empty})
 const {iterator,caller,lease}=start(read)
 let next:Promise<IteratorResult<ProfessionalWorkFrame>>|undefined
 try{
  expect((await iterator.next()).value).toEqual(empty)
  next=iterator.next()
  await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(3),{timeout:500})
  expect((await next).value).toEqual(original)
  lease.abort()
  expect((await iterator.next()).value).toEqual({status:'unavailable'})
  expect((await iterator.next()).done).toBe(true)
 }finally{caller.abort();await next;await iterator.return?.()}
})

it('authorizes only a typed professional delegation via the current invocation lease and drops late receipts',async()=>{
 const {professionalReference}=await import('../src/professional-work.ts')
 const request={reference:professionalReference(item)!,requestId:'review-1',question:'Review evidence'}
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController(),context={}
 const unavailable={status:'unavailable',authorized:false}
 const accepted={status:'accepted',authorized:false,requestId:request.requestId}
 const delegate=vi.fn(async()=>accepted)
 const acquire=vi.fn(()=>({context,signal:lease.signal}))
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:acquire,delegateProfessionalReview:delegate}}}
 const invoke=(value:unknown)=>Reflect.apply(DataOSRemote.prototype.delegateProfessionalReview,receiver,[value,caller.signal])
 expect(await invoke({...request,agentId:'browser-selected'})).toEqual(unavailable)
 expect(delegate).not.toHaveBeenCalled()
 expect(await invoke(request)).toEqual(accepted)
 expect(delegate).toHaveBeenCalledWith(context,request,expect.any(AbortSignal))
 delegate.mockResolvedValueOnce({...accepted,requestId:'different'})
 expect(await invoke(request)).toEqual(unavailable)
 let complete!:(value:typeof accepted)=>void
 delegate.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
 const pending=invoke(request)
 lease.abort()
 complete(accepted)
 expect(await pending).toEqual(unavailable)
 acquire.mockReturnValueOnce(undefined as never)
 expect(await invoke(request)).toEqual(unavailable)
 expect(delegate).toHaveBeenCalledTimes(3)
})

it('accepts only the exact stop request over the current invocation lease and suppresses revoked replies',async()=>{
 const {professionalReference}=await import('../src/professional-work.ts')
 const request={reference:professionalReference(item)!,requestId:'review-1'}
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController(),context={}
 const unavailable={status:'unavailable',authorized:false},accepted={status:'accepted',authorized:false,requestId:request.requestId}
 const stop=vi.fn(async()=>accepted)
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:()=>({context,signal:lease.signal}),stopProfessionalReview:stop}}}
 const invoke=(value:unknown)=>Reflect.apply(DataOSRemote.prototype.stopProfessionalReview,receiver,[value,caller.signal])
 expect(await invoke({...request,sessionId:'foreign'})).toEqual(unavailable)
 expect(stop).not.toHaveBeenCalled()
 expect(await invoke(request)).toEqual(accepted)
 expect(stop).toHaveBeenCalledWith(context,request,expect.any(AbortSignal))
 let complete!:(value:typeof accepted)=>void
 stop.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
 const pending=invoke(request)
 lease.abort()
 complete(accepted)
 expect(await pending).toEqual(unavailable)
})
