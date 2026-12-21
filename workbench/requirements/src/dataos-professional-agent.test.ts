import {expect,it,vi} from 'vitest'
import {createDataOSAuthority} from './dataos-authority.ts'
import {createScopedProfessionalAgent} from './dataos-professional-agent.ts'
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
