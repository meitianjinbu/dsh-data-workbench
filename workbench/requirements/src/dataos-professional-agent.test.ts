import {expect,it,vi} from 'vitest'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {createDataOSAuthority} from './dataos-authority.ts'
import {createScopedProfessionalAgent,registerNativeProfessionalTools} from './dataos-professional-agent.ts'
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
