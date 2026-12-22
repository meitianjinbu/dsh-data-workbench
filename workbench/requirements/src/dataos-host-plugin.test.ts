import {describe,expect,it,vi} from 'vitest'
import type {Context} from '@deepseek-ai/cordis'
import type {DataOSRemoteAuthority,ProfessionalWorkItem} from '../../../packages/extensions/dataos/src/types.ts'
import {professionalReference,professionalFocus} from '../../../packages/extensions/dataos/src/professional-work.ts'
import {installDataOSAuthorityWithGateway} from './dataos-host-plugin.ts'
import {createProfessionalPlatformPolicy} from './dataos-platform-policy.ts'
import type {ProfessionalPlatformGrant} from './dataos-platform-policy.ts'
import type {HostReviewGateway} from './domain-gateway.ts'
import type {AnalysisPrincipal} from './analysis.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'

describe('trusted native Host gateway composition',()=>{
 it('uses only the supplied gateway, rechecks opaque identity, and revokes before close',async()=>{
  let exposed:DataOSRemoteAuthority|undefined,dispose:(()=>void|Promise<void>)|undefined
  // Narrow composition seam; the real Cordis/Web lifetime is covered by the existing E2E.
  const emitted=vi.fn()
  const ctx={
   emit:emitted,
   effect(activate:()=>()=>void|Promise<void>){dispose=activate()},
   provide(name:string,value:unknown){if(name==='dataosAuthority')exposed=value as DataOSRemoteAuthority}
  } as unknown as Context
  let authenticate:(context:unknown)=>AnalysisPrincipal|null=()=>null
  let leasedContext:object|undefined
  const denied=async()=>{throw Error('FORBIDDEN')}
  const close=vi.fn(async()=>{expect(authenticate(leasedContext)).toBeNull()})
  const question={requestId:'q',demandId:'d',projectId:'p',title:'Renewal',question:'Which customers?',subjectRevision:3,subjectHash:'hash'}
  const read=vi.fn(async()=>({status:'available' as const,items:[{...question,response:'private'}],hasMore:false}))
  const answer=vi.fn(async()=>({requestId:'q',status:'ANSWERED' as const,authorized:false as const,response:'private'}))
  const scope={tenantId:'t',projectId:'p',demandId:'d'}
  const commit=vi.fn(async()=>({answer:await answer(),scope}))
  const command={requestId:'q',subjectRevision:3,subjectHash:'hash',answer:'Sales',commandId:'c',idempotencyKey:'c'}
  const assigned=vi.fn(async(context:unknown,_selector?:import('../../../packages/extensions/dataos/src/types.ts').WorkSelector)=>{
   if(!authenticate(context))throw Error('FORBIDDEN')
   return {status:'available' as const,items:[],hasMore:false}
  })
  const gateway:HostReviewGateway={
   resolveDemandProductPort:denied,loadDemandState:denied,getDemand:denied,getAgreementBaseline:denied,getComponentState:denied,listConsumptionVerifications:denied,
   listContractChangeCandidates:denied,getContractChangeCandidate:denied,saveContractChangeCandidate:denied,
   listAssignedWork:assigned,
   listBusinessQuestions:read,answerBusinessQuestion:answer,commitBusinessQuestionAnswer:commit,close,
  }
  const create=vi.fn((resolver:typeof authenticate)=>{authenticate=resolver;return gateway})
  const authority=installDataOSAuthorityWithGateway(ctx,{createGateway:create})
  expect(create).toHaveBeenCalledTimes(1)
  expect(authority.gateway).toBe(gateway)
  if(!exposed||!dispose)throw Error('missing composition')
  expect(await exposed.listAssignedWork?.({},new AbortController().signal)).toEqual({status:'unavailable'})
  const peer={signal:new AbortController().signal}
  authority.bind(peer,{tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']},Date.now()+60000)
  const lease=authority.lease(peer)
  if(!lease)throw Error('missing lease')
  leasedContext=lease.context
  expect(await exposed.listAssignedWork?.(lease.context,lease.signal)).toEqual({status:'available',items:[],hasMore:false})
  const exact={projectId:'p',demandId:'d'}
  expect(await exposed.listAssignedWork?.(lease.context,lease.signal,exact)).toEqual({status:'available',items:[],hasMore:false})
  expect(assigned).toHaveBeenLastCalledWith(lease.context,exact)
  expect(await exposed.listAssignedWork?.(lease.context,lease.signal,'s')).toEqual({status:'available',items:[],hasMore:false})
  expect(assigned).toHaveBeenLastCalledWith(lease.context,'s')
  expect(await exposed.listBusinessQuestions?.(lease.context,lease.signal)).toEqual({status:'unavailable'})
  expect(await exposed.answerBusinessQuestion?.(lease.context,command,lease.signal)).toEqual({status:'unavailable',authorized:false})
  expect(read).not.toHaveBeenCalled();expect(answer).not.toHaveBeenCalled()
  const revoke=authority.bind(peer,{tenantId:'t',actorId:'biz',roles:['BUSINESS'],projectIds:['p']},Date.now()+60000)
  const businessLease=authority.lease(peer)!
  leasedContext=businessLease.context
  expect(await exposed.listBusinessQuestions?.(businessLease.context,businessLease.signal)).toEqual({status:'available',items:[question],hasMore:false})
  expect(await exposed.answerBusinessQuestion?.(businessLease.context,command,businessLease.signal)).toEqual({requestId:'q',status:'ANSWERED',authorized:false})
  expect(commit).toHaveBeenCalledWith(businessLease.context,command)
  expect(emitted).toHaveBeenCalledWith('dataos/business-answer-committed',scope)
  expect(emitted).toHaveBeenCalledTimes(1)
  commit.mockImplementationOnce(async()=>({answer:await answer(),scope:{...scope,projectId:'foreign'}}))
  expect(await exposed.answerBusinessQuestion?.(businessLease.context,command,businessLease.signal)).toEqual({status:'unavailable',authorized:false})
  expect(emitted).toHaveBeenCalledTimes(1)
  commit.mockImplementationOnce(async()=>{const result=await answer();revoke();return {answer:result,scope}})
  expect(await exposed.answerBusinessQuestion?.(businessLease.context,command,businessLease.signal)).toEqual({status:'unavailable',authorized:false})
  expect(emitted).toHaveBeenCalledTimes(2)
  expect(await exposed.listBusinessQuestions?.(businessLease.context,businessLease.signal)).toEqual({status:'unavailable'})
  expect(await exposed.answerBusinessQuestion?.(businessLease.context,command,businessLease.signal)).toEqual({status:'unavailable',authorized:false})
  expect(answer).toHaveBeenCalledTimes(3)
  expect(commit).toHaveBeenCalledTimes(3)
  expect(emitted).toHaveBeenCalledTimes(2)
  await dispose()
  expect(lease.signal.aborted).toBe(true);expect(close).toHaveBeenCalledTimes(1)
  expect(await exposed.listAssignedWork?.(lease.context,lease.signal)).toEqual({status:'unavailable'})
 })
 it('validates role-only empty observation against the current trusted principal without invoking platform grants',async()=>{
  let exposed:DataOSRemoteAuthority|undefined,dispose:(()=>void|Promise<void>)|undefined
  const ctx={effect(activate:()=>()=>void|Promise<void>){dispose=activate()},provide(name:string,value:unknown){if(name==='dataosAuthority')exposed=value as DataOSRemoteAuthority}} as unknown as Context
  const denied=async()=>{throw Error('FORBIDDEN')}
  const empty={status:'available' as const,items:[] as [],hasMore:false as const,eligibleRoles:['DATA_DEVELOPER' as const]}
  const list=vi.fn<NonNullable<HostReviewGateway['listProfessionalWork']>>(async()=>empty)
  const policy=vi.fn(()=>[])
  const gateway:HostReviewGateway={resolveDemandProductPort:denied,loadDemandState:denied,getDemand:denied,getAgreementBaseline:denied,getComponentState:denied,listConsumptionVerifications:denied,listContractChangeCandidates:denied,getContractChangeCandidate:denied,saveContractChangeCandidate:denied,listAssignedWork:denied,listProfessionalWork:list,close:()=>{}}
  const authority=installDataOSAuthorityWithGateway(ctx,{createGateway:()=>gateway,resolveProfessionalPlatforms:policy})
  if(!exposed||!dispose)throw Error('missing composition')
  const peer={signal:new AbortController().signal}
  expect(await exposed.listProfessionalWork?.({},peer.signal)).toEqual({status:'unavailable'})
  expect(list).not.toHaveBeenCalled()
  for(const roles of [['BUSINESS'],['DATA_BP','DATA_DEVELOPER'],['BI_OWNER'],['DATA_DEVELOPER']] as const){
   authority.bind(peer,{tenantId:'t',actorId:'professional',roles:[...roles],projectIds:['p']},Date.now()+60_000)
   const lease=authority.lease(peer)!
   expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual(roles.length===1&&roles[0]==='DATA_DEVELOPER'?empty:{status:'unavailable'})
   expect(list).toHaveBeenLastCalledWith(lease.context,true)
  }
  const revoke=authority.bind(peer,{tenantId:'t',actorId:'professional',roles:['DATA_DEVELOPER'],projectIds:[]},Date.now()+60_000)
  const lease=authority.lease(peer)!
  expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual({status:'unavailable'})
  revoke()
  expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual({status:'unavailable'})
  expect(policy).not.toHaveBeenCalled()
  await dispose()
 })
 it('only decorates a current authorized professional item with valid read-only focus',async()=>{
  let exposed:DataOSRemoteAuthority|undefined,dispose:(()=>void|Promise<void>)|undefined
  const ctx={effect(activate:()=>()=>void|Promise<void>){dispose=activate()},provide(name:string,value:unknown){if(name==='dataosAuthority')exposed=value as DataOSRemoteAuthority}} as unknown as Context
  const denied=async()=>{throw Error('FORBIDDEN')}
  const item:ProfessionalWorkItem={projectId:'p',demandId:'d',componentId:'c',title:'delivery',componentType:'DASHBOARD',workScope:'BI',action:'CREATE',ownerRole:'BI_OWNER',aggregateRevision:7,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),state:'HANDED_OFF',specificationJson:'{"type":"DASHBOARD"}',developmentInputJson:null,dependencyIds:[],authorized:false}
  const valid=professionalFocus(item,professionalReference(item),'evidence')!
  const reader=vi.fn(()=>valid as unknown)
  const policy=vi.fn(()=>[])
  const gateway:HostReviewGateway={resolveDemandProductPort:denied,loadDemandState:denied,getDemand:denied,getAgreementBaseline:denied,getComponentState:denied,listConsumptionVerifications:denied,listContractChangeCandidates:denied,getContractChangeCandidate:denied,saveContractChangeCandidate:denied,listAssignedWork:denied,listProfessionalWork:async()=>({status:'available',items:[item],hasMore:false}),close:()=>{}}
  const authority=installDataOSAuthorityWithGateway(ctx,{createGateway:()=>gateway,resolveProfessionalPlatforms:policy,readProfessionalFocus:reader})
  if(!exposed||!dispose)throw Error('missing composition')
  const peer={signal:new AbortController().signal},principal={tenantId:'t',actorId:'recipient',roles:['BI_OWNER'],projectIds:['p']}
  authority.bind(peer,principal,Date.now()+60000)
  const lease=authority.lease(peer)!
  const base={status:'available',items:[item],hasMore:false}
  expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual({...base,items:[{...item,focusSuggestion:valid}]})
  expect(reader).toHaveBeenCalledWith(principal,item)
  for(const malformed of [{...valid,target:'platform'},{...valid,reference:{...valid.reference,aggregateRevision:6}},{...valid,authorized:true}]){
   reader.mockReturnValueOnce(malformed)
   expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual(base)
  }
  expect(policy).not.toHaveBeenCalled()
  authority.invalidate()
  expect(await exposed.listProfessionalWork?.(lease.context,lease.signal)).toEqual({status:'unavailable'})
  expect(reader).toHaveBeenCalledTimes(4)
  await dispose()
 })
 it('fails before allocating a gateway for invalid editor origin and propagates factory failure',()=>{
  const create=vi.fn(()=>{throw Error('STORE_UNAVAILABLE')})
  const ctx={} as Context
  expect(()=>installDataOSAuthorityWithGateway(ctx,{editorUrl:'http://unsafe.test',createGateway:create})).toThrow('DATAOS_EDITOR_URL_INVALID')
  expect(create).not.toHaveBeenCalled()
  expect(()=>installDataOSAuthorityWithGateway(ctx,{createGateway:create})).toThrow('STORE_UNAVAILABLE')
  expect(create).toHaveBeenCalledTimes(1)
 })
})


describe('checked enterprise platform launch policy',()=>{
 const principal={tenantId:'tenant',actorId:'dev',roles:['DATA_DEVELOPER'],projectIds:['project']}
 const scope={projectId:'project',demandId:'demand',componentId:'orders',agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),ownerRole:'DATA_DEVELOPER' as const}
 const hostInput={principal,component:{...scope,state:'HANDED_OFF' as const}}
 const grants=():ProfessionalPlatformGrant=>({
  tenantId:principal.tenantId,actorId:principal.actorId,scope,expiresAt:Date.now()+60000,
  targets:[{id:'dw',platform:'DATAWORKS',label:'研发工作台',url:'https://dw.test/projects/orders'}, {id:'flink',platform:'FLINK',label:'实时计算',url:'https://flink.test/jobs/orders'}]
 })
 const origins={DATAWORKS:['https://dw.test'],FLINK:['https://flink.test']}

 it('exposes only live, exact tenant/recipient/component bindings and re-reads the deployment grant for every observation',()=>{
  const grant=grants()
  const read=vi.fn(()=>grant as ProfessionalPlatformGrant|undefined)
  const policy=createProfessionalPlatformPolicy({origins,source:{read}})
  expect(policy(hostInput)).toEqual(grant.targets)
  expect(read).toHaveBeenCalledWith(hostInput)
  // Repair may keep the same immutable subject and independently granted platform.
  expect(policy({...hostInput,component:{...scope,state:'INVALIDATED'}})).toEqual(grant.targets)
  for(const input of [
   {...hostInput,principal:{...principal,tenantId:'foreign'}},
   {...hostInput,principal:{...principal,actorId:'other'}},
   {...hostInput,principal:{...principal,projectIds:[]}},
   {...hostInput,principal:{...principal,roles:['BI_OWNER']}},
   {...hostInput,principal:{...principal,roles:['DATA_OPS']},component:{...hostInput.component,ownerRole:'DATA_OPS'}},
   {...hostInput,principal:{...principal,projectIds:['other']},component:{...hostInput.component,projectId:'other'}},
   {...hostInput,component:{...hostInput.component,demandId:'other'}},
   {...hostInput,component:{...hostInput.component,componentId:'other'}},
   {...hostInput,component:{...hostInput.component,subjectHash:'c'.repeat(64)}},
   {...hostInput,component:{...hostInput.component,agreementHash:'c'.repeat(64)}},
  ])expect(policy(input)).toBeUndefined()
  read.mockReturnValueOnce({...grant,expiresAt:Date.now()-1})
  expect(policy(hostInput)).toBeUndefined()
  read.mockReturnValueOnce(undefined)
  expect(policy(hostInput)).toBeUndefined()
  expect(policy(hostInput)).toEqual(grant.targets)
 })
 it('rejects malformed grants, wrong platform origins, suffix lookalikes and URL credentials rather than returning a partial grant',()=>{
  const grant=grants()
  const read=vi.fn<()=>unknown>(()=>grant)
  const policy=createProfessionalPlatformPolicy({origins,source:{read}})
  for(const malformed of [
   {...grant,tenantId:'other'},
   {...grant,actorId:'other'},
   {...grant,secret:'unexpected'},
   {...grant,scope:{...scope,subjectHash:'invalid'}},
   {...grant,expiresAt:Number.POSITIVE_INFINITY},
   {...grant,targets:[grant.targets[0],{...grant.targets[1],url:'https://dw.test/not-flink'}]},
   {...grant,targets:[{...grant.targets[0],url:'https://dw.test.evil.test/orders'}]},
   {...grant,targets:[{...grant.targets[0],url:'https://user:pass@dw.test/orders'}]},
   {...grant,targets:[{...grant.targets[0],url:'https://dw.test/orders?token=secret'}]},
   {...grant,targets:[{...grant.targets[0],url:'https://dw.test/orders#token'}]},
   {...grant,targets:[grant.targets[0],grant.targets[0]]},
   {...grant,targets:[]},
  ]){
   read.mockReturnValueOnce(malformed)
   expect(policy(hostInput)).toBeUndefined()
  }
  expect(policy(hostInput)).toEqual(grant.targets)
 })
 it('does not let the grant source accidentally rewrite the authorized component before matching it',()=>{
  const actual={principal,component:{...hostInput.component}}
  const policy=createProfessionalPlatformPolicy({origins,source:{read(input){
   input.component.componentId='other'
   return {...grants(),scope:{...scope,componentId:'other'}}
  }}})
  expect(policy(actual)).toBeUndefined()
  const opsScope={...scope,ownerRole:'DATA_OPS' as const}
  const opsGrant={...grants(),scope:opsScope}
  const ops=createProfessionalPlatformPolicy({origins,source:{read:()=>opsGrant}})
  expect(ops({principal:{...principal,roles:['DATA_OPS']},component:{...opsScope,state:'REHANDED_OFF'}})).toEqual(opsGrant.targets)
 })
 it('validates startup origin configuration and does not use a subsequently edited origin list',()=>{
  const read=()=>grants()
  for(const bad of ['http://dw.test','https://dw.test/path','https://dw.test/?secret','https://user@dw.test','not a URL']){
   expect(()=>createProfessionalPlatformPolicy({origins:{...origins,DATAWORKS:[bad]},source:{read}})).toThrow('DATAOS_PLATFORM_ORIGIN_INVALID')
  }
  const mutable={DATAWORKS:['https://dw.test'],FLINK:['https://flink.test']}
  const evil={...grants(),targets:[{...grants().targets[0]!,url:'https://evil.test/orders'}]}
  const policy=createProfessionalPlatformPolicy({origins:mutable,source:{read:()=>evil}})
  mutable.DATAWORKS.push('https://evil.test')
  expect(policy(hostInput)).toBeUndefined()
 })
})

describe('owned asset catalog Host boundary',()=>{
 it('requires live domain ownership, returns exact read-only metadata and withholds foreign or revoked records',async()=>{
  let exposed:DataOSRemoteAuthority|undefined,dispose:(()=>void|Promise<void>)|undefined
  const ctx=Object.assign({} as Context,{effect(activate:()=>()=>void|Promise<void>){dispose=activate()},provide(name:string,value:DataOSRemoteAuthority){if(name==='dataosAuthority')exposed=value}})
  const denied=async()=>{throw Error('FORBIDDEN')}
  const document={kind:'DataProduct',apiVersion:'v1.1.0',id:'renewal',version:'1',domain:'sales',description:{purpose:'Renewal analysis',secret:'no'},outputPorts:[{id:'monthly',name:'Monthly',url:'private-endpoint'}],servers:[{password:'secret'}]}
  const ref={kind:'DataProduct' as const,domainId:'sales',id:'renewal',version:'1',contentHash:nativeDocumentHash(document)}
  const publication={status:'PUBLISHED' as const,releaseHash:'a'.repeat(64)}
  const item={ref,name:'Renewal',publication}
  const inventory={status:'available' as const,domainId:'sales',items:[item],hasMore:false,authorized:false as const,dataAccessGranted:false as const}
  const revision={revision:{ref,document,status:'CANDIDATE' as const,authorized:false as const},publication,authorized:false as const,dataAccessGranted:false as const}
  const list=vi.fn<NonNullable<HostReviewGateway['listOwnedNativeRevisions']>>(async()=>inventory)
  const read=vi.fn<NonNullable<HostReviewGateway['readOwnedNativeRevision']>>(async()=>revision)
  const gateway:HostReviewGateway={resolveDemandProductPort:denied,loadDemandState:denied,getDemand:denied,getAgreementBaseline:denied,getComponentState:denied,listConsumptionVerifications:denied,listContractChangeCandidates:denied,getContractChangeCandidate:denied,saveContractChangeCandidate:denied,listAssignedWork:denied,listOwnedNativeRevisions:list,readOwnedNativeRevision:read,close:()=>{}}
  const authority=installDataOSAuthorityWithGateway(ctx,{createGateway:()=>gateway})
  if(!exposed||!dispose)throw Error('missing composition')
  const peer={signal:new AbortController().signal}
  try{
   authority.bind(peer,{tenantId:'tenant',actorId:'bp',roles:['DATA_BP'],projectIds:['project'],domainIds:['sales']},Date.now()+60_000)
   const bp=authority.lease(peer)!
   expect(await exposed.readOwnedAssets?.(bp.context,{scope:'domains'},bp.signal)).toEqual({status:'unavailable'})
   expect(await exposed.readOwnedAssets?.(bp.context,{scope:'revision',ref},bp.signal)).toEqual({status:'unavailable'})
   expect(read).not.toHaveBeenCalled()
   const revoke=authority.bind(peer,{tenantId:'tenant',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales','sales']},Date.now()+60_000)
   const lease=authority.lease(peer)!
   const base={status:'available',hasMore:false,authorized:false,dataAccessGranted:false}
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'domains'},lease.signal)).toEqual({...base,scope:'domains',domains:['sales']})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'inventory',domainId:'sales'},lease.signal)).toEqual({...base,scope:'inventory',domainId:'sales',items:[item]})
   expect(list).toHaveBeenCalledWith(lease.context,{domainId:'sales',limit:50})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'inventory',domainId:'finance'},lease.signal)).toEqual({status:'unavailable'})
   expect(list).toHaveBeenCalledTimes(1)
   list.mockResolvedValueOnce({...inventory,items:[{...item,ref:{...ref,domainId:'finance'}}]})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'inventory',domainId:'sales'},lease.signal)).toEqual({status:'unavailable'})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'revision',ref},lease.signal)).toEqual({...base,scope:'revision',ref,name:'renewal',publication,apiVersion:'v1.1.0',purpose:'Renewal analysis',ports:[{id:'monthly',name:'Monthly',direction:'output'}],schemas:[]})
   read.mockResolvedValueOnce({...revision,revision:{...revision.revision,document:{...document,description:{purpose:'tampered'}}}})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'revision',ref},lease.signal)).toEqual({status:'unavailable'})
   read.mockImplementationOnce(async()=>{revoke();return revision})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'revision',ref},lease.signal)).toEqual({status:'unavailable'})
   expect(await exposed.readOwnedAssets?.(lease.context,{scope:'domains'},lease.signal)).toEqual({status:'unavailable'})
  }finally{await dispose()}
 })
})
