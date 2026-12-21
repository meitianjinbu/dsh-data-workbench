import {expect,it,vi} from 'vitest'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {createDataOSAuthority} from './dataos-authority.ts'
import {createScopedProfessionalAgent,registerNativeProfessionalTools} from './dataos-professional-agent.ts'
import {professionalReference} from '../../../packages/extensions/dataos/src/professional-work.ts'
import type {ProfessionalWorkFrame,ProfessionalWorkItem} from '../../../packages/extensions/dataos/src/types.ts'
const principal={tenantId:'tenant',actorId:'recipient',roles:['DATA_DEVELOPER'],projectIds:['p']}
const item:ProfessionalWorkItem={projectId:'p',demandId:'d',componentId:'c',title:'delivery',componentType:'METRIC',workScope:'DATA',action:'CREATE',ownerRole:'DATA_DEVELOPER',aggregateRevision:7,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),state:'HANDED_OFF',specificationJson:'{"type":"METRIC"}',developmentInputJson:null,dependencyIds:[],authorized:false}
const scope={projectId:item.projectId,demandId:item.demandId,componentId:item.componentId,agreementHash:item.agreementHash,subjectHash:item.subjectHash,ownerRole:'DATA_DEVELOPER' as const}
it('binds only a live exact Agent and professional recipient, suggests only a current read-only focus and revokes it',async()=>{
 let frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 const read=vi.fn(async()=>frame)
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>{throw Error('no BP access')},readProfessionalWork:async(context:unknown,_selector:unknown)=>auth(context)?read():{status:'unavailable'} as const}))
 const peer={signal:new AbortController().signal},agent={session:{id:'professional-s'}},other={session:{id:'professional-s'}}
 const active=new Set<object>([agent,other])
 const service=createScopedProfessionalAgent(authority,a=>active.has(a))
 const call={agent,signal:new AbortController().signal}
 try{
  await expect(service.read(call)).rejects.toThrow('FORBIDDEN')
  authority.bind(peer,{...principal,roles:['DATA_BP']},Date.now()+60000)
  await expect(service.bindAgent(agent,peer,scope)).rejects.toThrow('FORBIDDEN')
  authority.bind(peer,principal,Date.now()+60000)
  await expect(service.bindAgent(agent,peer,{...scope,componentId:'foreign'})).rejects.toThrow('FORBIDDEN')
  const dispose=await service.bindAgent(agent,peer,scope)
  await expect(service.read({...call,agent:other})).rejects.toThrow('FORBIDDEN')
  const result=await service.read(call)
  expect(result.item).toEqual(item)
  expect(result.reference).toMatchObject({...scope,aggregateRevision:7,state:'HANDED_OFF',authorized:false})
  await expect(service.suggest(call,result.reference,'platform')).rejects.toThrow()
  await expect(service.suggest(call,result.reference,'operate')).rejects.toThrow()
  await expect(service.suggest(call,result.reference,'input','unknown')).rejects.toThrow()
  const suggestion=await service.suggest(call,result.reference,'evidence')
  expect(suggestion).toMatchObject({target:'evidence',reference:result.reference,authorized:false})
  expect(service.lookup(principal,item)).toEqual(suggestion)
  expect(service.lookup({...principal,actorId:'other'},item)).toBeUndefined()
  expect(service.lookup({...principal,tenantId:'other'},item)).toBeUndefined()
  const newer={...item,aggregateRevision:8,state:'INVALIDATED' as const}
  frame={status:'available',items:[newer],hasMore:false}
  expect(service.lookup(principal,newer)).toBeUndefined()
  await expect(service.suggest(call,result.reference,'evidence')).rejects.toThrow()
  const current=await service.read(call)
  expect(current.reference.state).toBe('INVALIDATED')
  await service.suggest(call,current.reference,'spec')
  authority.invalidate()
  expect(service.lookup(principal,newer)).toBeUndefined()
  await expect(service.read(call)).rejects.toThrow()
  dispose()
 }finally{service.close();authority.close()}
})
it('rejects a late read when grant is revoked before the gateway settles',async()=>{
 let release=()=>{}
 let block=false
 const pending=new Promise<void>(resolve=>{release=resolve})
 const authority=createDataOSAuthority(()=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async()=>{if(block)await pending;return {status:'available',items:[item],hasMore:false} as ProfessionalWorkFrame}}))
 const peer={signal:new AbortController().signal},agent={session:{id:'s'}}
 authority.bind(peer,principal,Date.now()+60000)
 const service=createScopedProfessionalAgent(authority,a=>a===agent)
 try{
  await service.bindAgent(agent,peer,scope)
  block=true
  const active=service.read({agent,signal:new AbortController().signal})
  authority.invalidate();release()
  await expect(active).rejects.toThrow()
  expect(service.lookup(principal,item)).toBeUndefined()
 }finally{release();service.close();authority.close()}
})

it('registers professional tools on the exact Agent only, withdraws on rebind/revoke, and rolls back failed registration',async()=>{
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async(context:unknown)=>auth(context)?{status:'available',items:[item],hasMore:false} as ProfessionalWorkFrame:{status:'unavailable'} as const}))
 const peer={signal:new AbortController().signal},agent={session:{id:'s'}},other={session:{id:'s'}}
 const active=new Map<object,readonly string[]>()
 const detach=vi.fn()
 let fail=false
 const service=createScopedProfessionalAgent(authority,a=>a===agent||a===other,(target,tools)=>{
  if(fail)throw Error('REGISTER_FAILED')
  active.set(target,tools.map(t=>t.name))
  return ()=>{detach(target);active.delete(target)}
 })
 authority.bind(peer,principal,Date.now()+60000)
 try{
  expect(active.size).toBe(0)
  await expect(service.bindAgent(agent,peer,{...scope,componentId:'missing'})).rejects.toThrow()
  expect(active.size).toBe(0)
  const release=await service.bindAgent(agent,peer,scope)
  expect(active.get(agent)).toEqual(['professional_context_read','professional_focus_suggest'])
  expect(active.has(other)).toBe(false)
  const second=await service.bindAgent(agent,peer,scope)
  expect(detach).toHaveBeenCalledTimes(1)
  release() // an obsolete disposer cannot remove the replacement
  expect(active.has(agent)).toBe(true)
  expect(detach).toHaveBeenCalledTimes(1)
  fail=true
  await expect(service.bindAgent(agent,peer,scope)).rejects.toThrow('REGISTER_FAILED')
  expect(active.size).toBe(0)
  await expect(service.read({agent,signal:new AbortController().signal})).rejects.toThrow()
  second()
  fail=false
  await service.bindAgent(agent,peer,scope)
  authority.invalidate()
  expect(active.size).toBe(0)
  expect(detach).toHaveBeenCalledTimes(3)
 }finally{service.close();authority.close()}
})

it('pins a live Agent to its first recipient and component even after explicit release',async()=>{
 let currentItem=item
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async(context:unknown)=>auth(context)?{status:'available',items:[currentItem],hasMore:false} as ProfessionalWorkFrame:{status:'unavailable'} as const}))
 const peer={signal:new AbortController().signal},otherPeer={signal:new AbortController().signal},agent={session:{id:'dedicated'}},fresh={session:{id:'fresh'}}
 const service=createScopedProfessionalAgent(authority,a=>a===agent||a===fresh)
 authority.bind(peer,principal,Date.now()+60000)
 authority.bind(otherPeer,{...principal,actorId:'new-recipient'},Date.now()+60000)
 try{
  const release=await service.bindAgent(agent,peer,scope)
  release()
  await expect(service.bindAgent(agent,otherPeer,scope)).rejects.toThrow('FORBIDDEN')
  currentItem={...item,componentId:'c2'}
  await expect(service.bindAgent(agent,peer,{...scope,componentId:'c2'})).rejects.toThrow('FORBIDDEN')
  await expect(service.bindAgent(fresh,peer,{...scope,componentId:'c2'})).resolves.toBeTypeOf('function')
  currentItem=item
  await expect(service.bindAgent(agent,peer,scope)).resolves.toBeTypeOf('function')
 }finally{service.close();authority.close()}
})

it('native registration rejects used or busy sessions on first binding and rolls back a partial mount',()=>{
 const disposed:string[]=[]
 const register=vi.fn((tool:{name:string})=>{
  if(tool.name==='second')throw Error('MOUNT_FAILED')
  return ()=>{disposed.push(tool.name)}
 })
 const agent={status:'idle',session:{inheritedEventCount:0,deriveMessages:()=>[] as unknown[]},inbox:{nextTurn:[],nextStep:[]},ctx:{tools:{register}}}
 const definitions=['first','second'].map(name=>defineTool({name,description:'registration fixture',parameters:{},output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},execute:async()=>name}))
 const used={...agent,session:{...agent.session,deriveMessages:()=>[{role:'assistant'}]}}
 const withPending={...agent,inbox:{nextTurn:[{}],nextStep:[]}}
 for(const target of [used,withPending,{...agent,status:'running'},{...agent,session:{...agent.session,inheritedEventCount:1}}]){
  expect(()=>registerNativeProfessionalTools(target,definitions,true)).toThrow('FORBIDDEN')
 }
 expect(register).not.toHaveBeenCalled()
 expect(()=>registerNativeProfessionalTools(agent,definitions,true)).toThrow('MOUNT_FAILED')
 expect(disposed).toEqual(['first'])
 const remove=registerNativeProfessionalTools(used,definitions.slice(0,1),false)
 remove();remove()
 expect(disposed).toEqual(['first','first'])
})

it('delegates only to one live exact authorized Agent and coalesces a repeated request without reusing stale context',async()=>{
 let frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async(context:unknown)=>auth(context)?frame:{status:'unavailable'} as const}))
 const agentPeer={signal:new AbortController().signal},userPeer={signal:new AbortController().signal},wrongPeer={signal:new AbortController().signal},agent={session:{id:'dedicated'}}
 for(const p of [agentPeer,userPeer])authority.bind(p,principal,Date.now()+60000)
 authority.bind(wrongPeer,{...principal,actorId:'other-recipient'},Date.now()+60000)
 const user=authority.lease(userPeer)!,wrong=authority.lease(wrongPeer)!
 let finish=()=>{}
 const pending=new Promise<void>(resolve=>{finish=resolve})
 const dispatch=vi.fn(()=>pending)
 const service=createScopedProfessionalAgent(authority,a=>a===agent,undefined,dispatch)
 const reference=professionalReference(item)!
 const request={reference,requestId:'review-1',question:'检查契约义务'}
 try{
  expect(await service.delegate(user.context,request,user.signal)).toEqual({status:'unavailable',authorized:false})
  await service.bindAgent(agent,agentPeer,scope)
  expect(await service.delegate(wrong.context,request,wrong.signal)).toEqual({status:'unavailable',authorized:false})
  expect(await service.delegate(user.context,{...request,reference:{...reference,aggregateRevision:6}},user.signal)).toEqual({status:'unavailable',authorized:false})
  expect(await service.delegate(user.context,request,user.signal)).toEqual({status:'accepted',requestId:'review-1',authorized:false})
  expect(await service.delegate(user.context,request,user.signal)).toEqual({status:'accepted',requestId:'review-1',authorized:false})
  expect(await service.delegate(user.context,{...request,requestId:'review-2'},user.signal)).toEqual({status:'busy',authorized:false})
  expect(dispatch).toHaveBeenCalledTimes(1)
  expect(service.reviewState(principal,item)).toMatchObject({status:'RUNNING',requestId:'review-1'})
  const suggestion=await service.suggest({agent,signal:new AbortController().signal},reference,'evidence')
  expect(suggestion.target).toBe('evidence')
  expect(service.lookup(principal,item)).toBeUndefined() // No intermediate suggestion before turn completion.
  finish()
  await vi.waitFor(()=>expect(service.reviewState(principal,item)).toMatchObject({status:'ADVISED',requestId:'review-1'}))
  expect(service.lookup(principal,item)).toEqual(suggestion)
  // A same-assignment rebind must not erase the request replay barrier.
  await service.bindAgent(agent,agentPeer,scope)
  expect(await service.delegate(user.context,request,user.signal)).toMatchObject({status:'unavailable'})
  expect(dispatch).toHaveBeenCalledTimes(1)
  const changed={...item,aggregateRevision:8}
  frame={status:'available',items:[changed],hasMore:false}
  expect(service.reviewState(principal,changed)).toMatchObject({status:'READY'})
  expect(service.lookup(principal,changed)).toBeUndefined()
  authority.invalidate()
  expect(service.reviewState(principal,changed)).toBeUndefined()
 }finally{finish();service.close();authority.close()}
})

it('restricts the dedicated native delegation to two tools and cancels the turn on grant withdrawal',async()=>{
 const guard=vi.fn(),restrict=vi.fn(),followup=vi.fn(),cancel=vi.fn()
 let idle!:()=>void
 const agent={status:'idle',session:{seq:0,readEvents:async()=>[]},inbox:{nextTurn:[],nextStep:[]},ctx:{tools:{guard,restrict}},followup,cancel,whenIdle:()=>new Promise<void>(resolve=>{idle=resolve})}
 const lifetime=new AbortController()
 const {dispatchNativeProfessionalReview}=await import('./dataos-professional-agent.ts')
 const request={reference:professionalReference(item)!,question:'Check metric evidence',requestId:'review-1'}
 const pending=dispatchNativeProfessionalReview(agent,request,lifetime.signal)
 expect(restrict).toHaveBeenCalledWith({allow:[]})
 const check=guard.mock.calls[0]![0]
 expect(check({agent,name:'professional_context_read'})).toBeUndefined()
 expect(check({agent,name:'professional_focus_suggest'})).toBeUndefined()
 expect(check({agent,name:'shell'})).toBeTruthy()
 expect(check({agent:{},name:'professional_context_read'})).toBeTruthy()
 expect(JSON.stringify(followup.mock.calls[0])).toContain(request.question)
 lifetime.abort()
 expect(cancel).toHaveBeenCalledWith({kind:'hook',reason:'DataOS professional review grant revoked'})
 idle()
 await expect(pending).rejects.toThrow()
})

it('stops only the exact recipient review and waits for native quiescence before accepting another task',async()=>{
 let frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async(context:unknown)=>auth(context)?frame:{status:'unavailable'} as const}))
 const agentPeer={signal:new AbortController().signal},userPeer={signal:new AbortController().signal},wrongPeer={signal:new AbortController().signal},agent={session:{id:'dedicated'}}
 for(const p of [agentPeer,userPeer])authority.bind(p,principal,Date.now()+60000)
 authority.bind(wrongPeer,{...principal,actorId:'other-recipient'},Date.now()+60000)
 const user=authority.lease(userPeer)!,wrong=authority.lease(wrongPeer)!
 let finish=()=>{}
 const dispatch=vi.fn((_agent:object,_request:unknown,_signal:AbortSignal)=>new Promise<void>(resolve=>{finish=resolve}))
 const service=createScopedProfessionalAgent(authority,a=>a===agent,undefined,dispatch)
 const reference=professionalReference(item)!,control={reference,requestId:'review-stop'}
 const request={...control,question:'核查交付证据'}
 try{
  await service.bindAgent(agent,agentPeer,scope)
  await service.delegate(user.context,request,user.signal)
  await service.suggest({agent,signal:new AbortController().signal},reference,'evidence')
  expect(await service.stop(wrong.context,control,wrong.signal)).toMatchObject({status:'unavailable'})
  expect(await service.stop(user.context,{...control,requestId:'wrong'},user.signal)).toMatchObject({status:'unavailable'})
  expect(await service.stop(user.context,control,user.signal)).toMatchObject({status:'accepted'})
  expect(dispatch.mock.calls[0]![2].aborted).toBe(true)
  expect(service.reviewState(principal,item)).toMatchObject({status:'STOPPING'})
  expect(service.lookup(principal,item)).toBeUndefined()
  await expect(service.suggest({agent,signal:new AbortController().signal},reference,'evidence')).rejects.toThrow()
  expect(await service.delegate(user.context,{...request,requestId:'next'},user.signal)).toMatchObject({status:'busy'})
  finish()
  await vi.waitFor(()=>expect(service.reviewState(principal,item)).toMatchObject({status:'STOPPED'}))
  expect(await service.stop(user.context,control,user.signal)).toMatchObject({status:'accepted'})
  expect(await service.delegate(user.context,{...request,requestId:'next'},user.signal)).toMatchObject({status:'accepted'})
  const changed={...item,aggregateRevision:8}
  frame={status:'available',items:[changed],hasMore:false}
  expect(service.reviewState(principal,changed)).toBeUndefined()
  expect(dispatch.mock.calls[1]![2].aborted).toBe(true)
  finish()
  await vi.waitFor(()=>expect(service.reviewState(principal,changed)).toMatchObject({status:'READY'}))
  expect(service.lookup(principal,changed)).toBeUndefined()
 }finally{finish();service.close();authority.close()}
})

it('requires one completed native turn rather than treating idle after a failed model call as success',async()=>{
 const {dispatchNativeProfessionalReview}=await import('./dataos-professional-agent.ts')
 const request={reference:professionalReference(item)!,question:'Check metric evidence',requestId:'review-completion'}
 const native=(reason:string)=>({status:'idle',session:{seq:12,readEvents:vi.fn(async()=>[{type:'turn/start',data:{turn:3}},{type:'turn/end',data:{turn:3,reason:{kind:reason}}}])},inbox:{nextTurn:[],nextStep:[]},ctx:{tools:{guard:vi.fn(),restrict:vi.fn()}},followup:vi.fn(),cancel:vi.fn(),whenIdle:async()=>{}})
 const failed=native('error')
 await expect(dispatchNativeProfessionalReview(failed,request,new AbortController().signal)).rejects.toThrow('PROFESSIONAL_REVIEW_INCOMPLETE')
 const passed=native('completed')
 await expect(dispatchNativeProfessionalReview(passed,request,new AbortController().signal)).resolves.toBeUndefined()
 expect(passed.session.readEvents).toHaveBeenCalledWith(12)
 expect(JSON.stringify(passed.followup.mock.calls)).toContain(request.requestId)
 expect(JSON.stringify(passed.followup.mock.calls)).toContain(request.reference.subjectHash)
})

it('withholds all candidate focus when the native turn fails after a successful tool receipt',async()=>{
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async()=>null,readProfessionalWork:async(context:unknown):Promise<ProfessionalWorkFrame>=>auth(context)?{status:'available',items:[item],hasMore:false}:{status:'unavailable'}}))
 const peer={signal:new AbortController().signal},agent={session:{id:'review-failed'}},other={session:{id:'duplicate-grant'}}
 authority.bind(peer,principal,Date.now()+60000)
 const lease=authority.lease(peer)!
 let fail=()=>{}
 const service=createScopedProfessionalAgent(authority,a=>a===agent||a===other,undefined,()=>new Promise<void>((_,reject)=>{fail=()=>reject(Error('model failed'))}))
 const request={reference:professionalReference(item)!,requestId:'failed-review',question:'核查'}
 try{
  await service.bindAgent(agent,peer,scope)
  await service.delegate(lease.context,request,lease.signal)
  await service.suggest({agent,signal:lease.signal},request.reference,'spec')
  expect(service.lookup(principal,item)).toBeUndefined()
  await service.bindAgent(other,peer,scope)
  expect(service.reviewState(principal,item)).toBeUndefined()
  expect(service.lookup(principal,item)).toBeUndefined()
  expect(await service.delegate(lease.context,{...request,requestId:'ambiguous'},lease.signal)).toMatchObject({status:'unavailable'})
  service.releaseAgent(other)
  fail()
  await vi.waitFor(()=>expect(service.reviewState(principal,item)).toMatchObject({status:'NO_ADVICE'}))
  expect(service.lookup(principal,item)).toBeUndefined()
 }finally{fail();service.close();authority.close()}
})

it('uses a persistent reservation before native dispatch and restores only committed advice or an unknown outcome under a new verified Agent',async()=>{
 const reference=professionalReference(item)!
 const reservations=new Set<string>()
 let saved:import('./domain-gateway.ts').ProfessionalReviewJournalEntry|null=null
 const reserve=vi.fn(async(_context:unknown,r:{requestId:string})=>{
  if(reservations.has(r.requestId))return 'duplicate' as const
  reservations.add(r.requestId);saved={requestId:r.requestId,status:'UNKNOWN'}
  return 'reserved' as const
 })
 const settle=vi.fn(async(_context:unknown,r:import('./domain-gateway.ts').ProfessionalReviewSettlement)=>{
  if(saved?.requestId!==r.requestId)return false
  saved=r.outcome==='ADVISED'?{requestId:r.requestId,status:'ADVISED',focus:r.focus}:{requestId:r.requestId,status:r.outcome};return true
 })
 const authority=createDataOSAuthority(auth=>({
  resolveDemandProductPort:async()=>null,
  readProfessionalWork:async(context:unknown):Promise<ProfessionalWorkFrame>=>auth(context)?{status:'available',items:[item],hasMore:false}:{status:'unavailable'},
  reserveProfessionalReview:reserve,settleProfessionalReview:settle,readProfessionalReview:async()=>saved
 }))
 const userPeer={signal:new AbortController().signal},agentPeer={signal:new AbortController().signal},first={session:{id:'s1'}},fresh={session:{id:'s2'}}
 for(const peer of [userPeer,agentPeer])authority.bind(peer,principal,Date.now()+60000)
 const user=authority.lease(userPeer)!
 let complete=()=>{}
 const dispatch=vi.fn((_agent:object,_request:unknown,_signal:AbortSignal)=>new Promise<void>(resolve=>{complete=resolve}))
 const firstService=createScopedProfessionalAgent(authority,a=>a===first,undefined,dispatch)
 const restored=createScopedProfessionalAgent(authority,a=>a===fresh,undefined,dispatch)
 const original={reference,requestId:'durable-original',question:'核查'}
 try{
  await firstService.bindAgent(first,agentPeer,scope)
  expect(await firstService.delegate(user.context,original,user.signal)).toMatchObject({status:'accepted'})
  expect(reserve).toHaveBeenCalledBefore(dispatch)
  expect(await firstService.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'RUNNING',requestId:original.requestId}})
  firstService.close();complete()
  expect(await restored.observe(user.context,principal,item,user.signal)).toEqual({})
  await restored.bindAgent(fresh,agentPeer,scope)
  expect(await restored.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'UNKNOWN',requestId:original.requestId}})
  expect(await restored.delegate(user.context,original,user.signal)).toMatchObject({status:'unavailable'})
  expect(dispatch).toHaveBeenCalledTimes(1)
  const next={...original,requestId:'durable-next'}
  expect(await restored.delegate(user.context,next,user.signal)).toMatchObject({status:'accepted'})
  await restored.suggest({agent:fresh,signal:user.signal},reference,'evidence')
  expect((await restored.observe(user.context,principal,item,user.signal)).focus).toBeUndefined()
  complete()
  await vi.waitFor(async()=>expect(await restored.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'ADVISED',requestId:next.requestId},focus:{target:'evidence'}}))
  expect(settle).toHaveBeenCalledWith(expect.any(Object),expect.objectContaining({requestId:next.requestId,outcome:'ADVISED',sessionId:'s2',executionId:expect.any(String)}))
  restored.releaseAgent(fresh)
  expect(await restored.observe(user.context,principal,item,user.signal)).toEqual({})
  await restored.bindAgent(fresh,agentPeer,scope)
  expect(await restored.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'ADVISED',requestId:next.requestId},focus:{target:'evidence'}})
 }finally{complete();firstService.close();restored.close();authority.close()}
})

it('keeps admission singular while the journal commits and never dispatches a reserved request after transport withdrawal',async()=>{
 const reference=professionalReference(item)!,request={reference,requestId:'admit',question:'核查'}
 let entered!:()=>void,commit!:()=>void
 const ready=new Promise<void>(resolve=>{entered=resolve})
 const pending=new Promise<void>(resolve=>{commit=resolve})
 let record:import('./domain-gateway.ts').ProfessionalReviewJournalEntry|null=null
 const reserve=vi.fn(async(_context:unknown,r:import('./domain-gateway.ts').ProfessionalReviewReservation)=>{
  entered();await pending;record={requestId:r.requestId,status:'UNKNOWN'};return 'reserved' as const
 })
 const authority=createDataOSAuthority(auth=>({
  resolveDemandProductPort:async()=>null,
  readProfessionalWork:async(context:unknown):Promise<ProfessionalWorkFrame>=>auth(context)?{status:'available',items:[item],hasMore:false}:{status:'unavailable'},
  reserveProfessionalReview:reserve,settleProfessionalReview:async()=>false,readProfessionalReview:async()=>record
 }))
 const actorPeer={signal:new AbortController().signal},agentPeer={signal:new AbortController().signal},agent={session:{id:'admit-agent'}}
 for(const peer of [actorPeer,agentPeer])authority.bind(peer,principal,Date.now()+60000)
 const user=authority.lease(actorPeer)!,caller=new AbortController()
 const dispatch=vi.fn(async()=>{})
 const service=createScopedProfessionalAgent(authority,a=>a===agent,undefined,dispatch)
 let inFlight:Promise<unknown>|undefined
 try{
  await service.bindAgent(agent,agentPeer,scope)
  inFlight=service.delegate(user.context,request,caller.signal)
  await ready
  expect(await service.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'READY'}})
  expect(await service.delegate(user.context,{...request,requestId:'second'},user.signal)).toMatchObject({status:'busy'})
  caller.abort();commit()
  expect(await inFlight).toMatchObject({status:'unavailable'})
  expect(dispatch).not.toHaveBeenCalled()
  expect(reserve).toHaveBeenCalledTimes(1)
  expect(await service.observe(user.context,principal,item,user.signal)).toMatchObject({review:{status:'UNKNOWN',requestId:request.requestId}})
 }finally{commit();await inFlight;service.close();authority.close()}
})
