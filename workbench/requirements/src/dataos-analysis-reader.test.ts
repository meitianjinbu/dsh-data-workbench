import {describe,it,expect,vi} from 'vitest'
import {readAnalysisFrame,readGovernanceReference} from './dataos-analysis-reader.ts'
import {decodeContractCatalog} from '../../../packages/extensions/dataos/src/contract-catalog.ts'
const work={demandId:'d',projectId:'p',sessionId:'s',revision:4,status:'ANALYZING',title:'Renewal'}
const raw={demand:{demandId:'d',projectId:'p',revision:4},intent:{goal:'Monthly review',revision:1,consumptionRequirements:[{scenario:'Dashboard'}]},issues:[{id:'scope',question:'Which grain?',status:'OPEN',stale:false,evidence:[{evidenceId:'e',sourceId:'contracts',revision:1,outcome:'FAIL',locator:'private-locator'}]}],collaboration:[{id:'q',question:'Which scope?',status:'OPEN',stale:false,issueIds:['scope'],response:'private-response'}],authorized:false}
const signal=new AbortController().signal
describe('authorized demand investigation projection',()=>{
 it('requires exact session binding, reads only bounded safe evidence, rechecks work',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const frame=await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)
  expect(frame.status).toBe('available')
  expect(frame).toMatchObject({analysis:{demandId:'d',projectId:'p',sessionId:'s',revision:4,issues:[{evidence:[{outcome:'FAIL'}]}]}})
  expect(JSON.stringify(frame)).not.toContain('private-')
  expect(listAssignedWork).toHaveBeenCalledTimes(2)
  expect(loadDemandState).toHaveBeenCalledWith({}, {demandId:'d'})
 })
 it('projects durable queue independently from the scoped native execution snapshot',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const pendingResumeEvents=vi.fn(async()=>[{demandId:'d',sessionId:'s',eventId:'e'}])
  const inspect=vi.fn(async()=> 'idle' as const)
  const gateway={listAssignedWork,loadDemandState:loadDemandState as never,pendingResumeEvents:pendingResumeEvents as never}
  const frame=await readAnalysisFrame(gateway,{},'s',signal,{inspect})
  expect(frame).toMatchObject({analysis:{execution:{agent:'idle',resume:'pending'}}})
  expect(pendingResumeEvents).toHaveBeenCalledWith({}, {demandId:'d',limit:1})
  expect(inspect).toHaveBeenCalledWith({},work,signal)
  expect(JSON.stringify(frame)).not.toContain('eventId')
  pendingResumeEvents.mockResolvedValueOnce([{demandId:'d',sessionId:'foreign',eventId:'e'}])
  expect(await readAnalysisFrame(gateway,{},'s',signal)).toMatchObject({analysis:{execution:{agent:'unavailable',resume:'unavailable'}}})
  pendingResumeEvents.mockResolvedValueOnce([])
  expect(await readAnalysisFrame(gateway,{},'s',signal)).toMatchObject({analysis:{execution:{agent:'unavailable',resume:'empty'}}})
  expect(await readAnalysisFrame(gateway,{},'other',signal,{inspect})).toEqual({status:'unavailable'})
  expect(inspect).toHaveBeenCalledTimes(1)
 })
 it('withdraws the entire snapshot if work changes while inspecting execution',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const inspect=vi.fn(async()=>{listAssignedWork.mockResolvedValueOnce({status:'available',items:[],hasMore:false});return 'running' as const})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal,{inspect})).toEqual({status:'unavailable'})
 })
 it('denies foreign session, changed revision and revoked roster',async()=>{
  const loadDemandState=vi.fn(async()=>raw)
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false}))
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'other',signal)).toEqual({status:'unavailable'})
  expect(loadDemandState).not.toHaveBeenCalled()
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[work],hasMore:false}).mockResolvedValueOnce({status:'available',items:[{...work,revision:5}],hasMore:false})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)).toEqual({status:'unavailable'})
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[work],hasMore:false}).mockResolvedValueOnce({status:'available',items:[],hasMore:false})
  expect(await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never},{},'s',signal)).toEqual({status:'unavailable'})
 })
})

describe('domain-first investigation',()=>{
 const selector={demandId:'d',projectId:'p'}
 const unattached={...work,sessionId:null}
 it('allows authorized demand inspection before an Agent Session exists',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[unattached],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const inspect=vi.fn(async()=> 'idle' as const)
  const pendingResumeEvents=vi.fn(async()=>[])
  const frame=await readAnalysisFrame({listAssignedWork,loadDemandState:loadDemandState as never,pendingResumeEvents:pendingResumeEvents as never},{},selector,signal,{inspect})
  expect(frame).toMatchObject({status:'available',items:[unattached],analysis:{demandId:'d',projectId:'p',sessionId:null,revision:4}})
  expect((frame as any).analysis.execution).toBeUndefined()
  expect(listAssignedWork).toHaveBeenNthCalledWith(1,{},selector)
  expect(listAssignedWork).toHaveBeenNthCalledWith(2,{},selector)
  expect(inspect).not.toHaveBeenCalled()
  expect(pendingResumeEvents).not.toHaveBeenCalled()
 })
 it('denies wrong project/demand before accessing state; rejects changed binding or lease after read',async()=>{
  const listAssignedWork=vi.fn(async()=>({status:'available' as const,items:[unattached],hasMore:false}))
  const loadDemandState=vi.fn(async()=>raw)
  const gateway={listAssignedWork,loadDemandState:loadDemandState as never}
  expect(await readAnalysisFrame(gateway,{}, {...selector,projectId:'foreign'},signal)).toEqual({status:'unavailable'})
  expect(await readAnalysisFrame(gateway,{}, {...selector,demandId:'foreign'},signal)).toEqual({status:'unavailable'})
  expect(loadDemandState).not.toHaveBeenCalled()
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[unattached],hasMore:false}).mockResolvedValueOnce({status:'available',items:[{...unattached,sessionId:'new-session'}] as never,hasMore:false})
  expect(await readAnalysisFrame(gateway,{},selector,signal)).toEqual({status:'unavailable'})
  listAssignedWork.mockResolvedValueOnce({status:'available',items:[unattached],hasMore:false}).mockResolvedValueOnce({status:'available',items:[],hasMore:false})
  expect(await readAnalysisFrame(gateway,{},selector,signal)).toEqual({status:'unavailable'})
 })
})

it('reads real baseline, handoff and failed consumption evidence in the independently navigable demand; does not read across tenant or project',async()=>{
 const {createSqliteReviewGateway}=await import('./sqlite-gateway.mjs')
 const owner={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
 const business={tenantId:'t',actorId:'biz',roles:['BUSINESS'],projectIds:['p']}
 const gateway=createSqliteReviewGateway({
  path:':memory:',authenticate:actor=>actor,
  authorizeBaseline:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'fixture-baseline'}),
  authorizeHandoff:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-handoff',ownerRole:'BI_OWNER'}),
  verifyConsumption:({subjectHash})=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture-independent',keys:['month'],expected:[{month:'2026-01',rate:0.8}],actual:[{month:'2026-02',rate:0.8}],componentResults:[{componentId:'metric',status:'PASS'},{componentId:'bi',status:'PASS'}]}),
  assessImpact:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,evidenceRef:'fixture-impact',impacts:[{componentId:'bi',reason:'Wrong month filter'}]})
 })
 const command=(suffix:string)=>({demandId:'delivery',commandId:suffix,idempotencyKey:suffix})
 const scope={demandId:'delivery',projectId:'p'}
 try{
  await gateway.submitDemand(business,{...command('submit'),projectId:'p',title:'月度交付',intake:{message:'按月交付',sourceRefs:[],attachments:[]}})
  await gateway.advanceDemand(owner,{...command('claim'),expectedRevision:1,next:'ANALYZING'})
  const intent=await gateway.saveIntentDraft(owner,{...command('intent'),expectedRevision:2,intent:{goal:'按月交付',consumptionRequirements:[{scenario:'Dashboard'}]}})
  await gateway.saveAgreementDraft(owner,{...command('draft'),expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components:[{id:'metric',type:'METRIC',action:'REUSE',workScope:'NONE',specification:{name:'Renewal'}},{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{name:'Monthly renewal'}}]})
  await gateway.advanceDemand(owner,{...command('review'),expectedRevision:4,next:'READY_FOR_REVIEW'})
  const ready=await gateway.prepareAgreementBaseline(owner,{demandId:'delivery',draftRevision:1})
  const baseline=await gateway.baselineAgreement(owner,{...command('baseline'),expectedRevision:5,draftRevision:1,subjectHash:ready.subjectHash})
  const before=await readAnalysisFrame(gateway,owner,scope,signal)
  expect(before).toMatchObject({analysis:{sessionId:null,demandStatus:'BASELINED',deliverySnapshot:{agreementHash:baseline.contentHash,components:[{id:'metric',state:'NOT_HANDED_OFF'},{id:'bi',state:'NOT_HANDED_OFF'}]},verificationHistory:{records:[]}}})
  await gateway.handoffComponent(owner,{...command('handoff-bi'),expectedRevision:6,agreementHash:baseline.contentHash,componentId:'bi'})
  await gateway.handoffComponent(owner,{...command('handoff-metric'),expectedRevision:7,agreementHash:baseline.contentHash,componentId:'metric'})
  const check=await gateway.recordConsumptionVerification(owner,{...command('verify'),expectedRevision:8,agreementHash:baseline.contentHash})
  expect(check.consumptionStatus).toBe('FAIL')
  await gateway.invalidateComponents(owner,{...command('invalidate'),expectedRevision:9,agreementHash:baseline.contentHash,verificationRevision:check.revision})
  const after=await readAnalysisFrame(gateway,owner,scope,signal)
  expect(after).toMatchObject({analysis:{revision:10,sessionId:null,demandStatus:'HANDED_OFF',deliverySnapshot:{aggregateRevision:10,agreementHash:baseline.contentHash,components:[{id:'bi',state:'INVALIDATED',componentType:'BI_DASHBOARD',ownerRole:'BI_OWNER'},{id:'metric',state:'HANDED_OFF',componentType:'METRIC',ownerRole:'BI_OWNER'}]},verificationHistory:{records:[{revision:check.revision,agreementHash:baseline.contentHash,componentStatus:'PASS',consumptionStatus:'FAIL'}]}}})
  expect(after).toMatchObject({analysis:{deliverySnapshot:{components:[{id:'bi',repairContext:{verificationRevision:check.revision,reason:'Wrong month filter'}},{id:'metric'}]},verificationHistory:{records:[{diagnostics:{missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'metric',status:'PASS'},{componentId:'bi',status:'PASS'}],hasMoreComponents:false}}]}}})
  expect(JSON.stringify(after)).not.toContain('2026-02')
  expect(JSON.stringify(after)).not.toContain('fixture-impact')
  expect(JSON.stringify(after)).not.toContain('fixture-independent')
  expect(JSON.stringify(after)).not.toContain('fixture-baseline')
  expect(await readAnalysisFrame(gateway,{...owner,tenantId:'other'},scope,signal)).toEqual({status:'unavailable'})
  expect(await readAnalysisFrame(gateway,{...owner,projectIds:[]},scope,signal)).toEqual({status:'unavailable'})
  await gateway.bindDemandSession(owner,{demandId:'delivery',sessionId:'governance-session'})
  const reference={kind:'DataOSGovernanceReference',demandId:'delivery',projectId:'p',sessionId:'governance-session',aggregateRevision:10,agreementRevision:baseline.revision,agreementHash:baseline.contentHash,verificationRevision:check.revision,componentId:'bi',authorized:false}
  const result=await readGovernanceReference(gateway,owner,reference,'governance-session',signal)
  expect(result).toMatchObject({reference,component:{id:'bi',state:'INVALIDATED'},verification:{componentStatus:'PASS',consumptionStatus:'FAIL',diagnostics:{missingRows:1,unexpectedRows:1}},authorized:false})
  expect(JSON.stringify(result)).not.toContain('2026-02')
  for(const forged of [{...reference,componentId:'metric'},{...reference,projectId:'other'},{...reference,sessionId:'other'},{...reference,aggregateRevision:9},{...reference,agreementHash:'b'.repeat(64)},{...reference,authorized:true}])
   expect(await readGovernanceReference(gateway,owner,forged,'governance-session',signal)).toBeUndefined()
  expect(await readGovernanceReference(gateway,{...owner,tenantId:'other'},reference,'governance-session',signal)).toBeUndefined()
  expect(await readGovernanceReference(gateway,{...owner,projectIds:[]},reference,'governance-session',signal)).toBeUndefined()

 }finally{await gateway.close()}
})

describe('project contract catalog',()=>{
const work={demandId:'d',projectId:'p',title:'Demand',sessionId:null,revision:1,status:'ANALYZING'}
const hash='a'.repeat(64)
const product={productRef:{kind:'DataProduct',domainId:'domain',id:'renewal',version:'1.0.0',contentHash:hash},name:'Renewal',releaseHash:hash,outputPorts:[{portId:'monthly',contractRef:{kind:'DataContract',id:'renewal-contract',version:'1.0.0',contentHash:hash}}],authorized:false,dataAccessGranted:false,privateField:'secret'}
const signal=new AbortController().signal
 it('discovers only after exact work authorization and strips private metadata',async()=>{
  const discoverDemandProducts=vi.fn(async()=>[product])
  const gateway={listAssignedWork:vi.fn(async()=>({status:'available' as const,items:[work],hasMore:false})),loadDemandState:vi.fn(async()=>({demand:work,authorized:false,intent:null,issues:[],collaboration:[]})) as never,discoverDemandProducts}
  expect(await readAnalysisFrame(gateway,{}, {projectId:'foreign',demandId:'d'},signal)).toEqual({status:'unavailable'})
  expect(discoverDemandProducts).not.toHaveBeenCalled()
  const frame=await readAnalysisFrame(gateway,{}, {projectId:'p',demandId:'d'},signal)
  expect(discoverDemandProducts).toHaveBeenCalledWith({}, {demandId:'d',limit:21})
  expect(frame).toMatchObject({analysis:{contractCatalog:{status:'available',items:[{name:'Renewal',port:{demandId:'d',portId:'monthly',releaseHash:hash}}],hasMore:false,authorized:false}}})
  expect(JSON.stringify(frame)).not.toContain('secret')
 })
 it('rejects a forged scope or authority and duplicate port identity',()=>{
  const item={name:'Renewal',port:{productRef:product.productRef,releaseHash:hash,demandId:'d',portId:'monthly'},contractRef:product.outputPorts[0]!.contractRef}
  const catalog={status:'available',demandId:'d',projectId:'p',items:[item],hasMore:false,authorized:false}
  expect(decodeContractCatalog(catalog,work)).toEqual(catalog)
  expect(decodeContractCatalog({...catalog,projectId:'other'},work)).toBeUndefined()
  expect(decodeContractCatalog({...catalog,authorized:true},work)).toBeUndefined()
  expect(decodeContractCatalog({...catalog,items:[item,item]},work)).toBeUndefined()
  expect(decodeContractCatalog({...catalog,items:[{...item,port:{...item.port,demandId:'other'}}]},work)).toBeUndefined()
 })
})
