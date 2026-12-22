/** Actual Web scaffold + loaded DataOS package; synthetic data and explicitly bound test peer only. */
import {mkdir,readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {brandString} from '@deepseek-ai/dsh-brand'
import type {SessionId} from '@deepseek-ai/dsh-session'
import type {ToolCallId} from '@deepseek-ai/dsh-llm'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {expect,it,onTestFinished,vi} from 'vitest'
import {launchWebScaffold,seedSession,watchConsole} from './scaffold.ts'
import {expandOwningTurnProcess,newEnglishPage,saveFailureShot} from './support.ts'
import {createSqliteReviewGateway} from '../../../workbench/requirements/src/sqlite-gateway.mjs'
import {createSqliteDemandStore} from '../../../workbench/requirements/src/sqlite-commands.mjs'
import type {OwnedAssetQuery} from '../../../packages/extensions/dataos/src/types.ts'
import {seedFixtureNativeProducts,authorizeFixtureProductMetadata} from '../../../workbench/requirements/src/fixture-native-products.mjs'
import {nativeDocumentHash} from '../../../workbench/requirements/src/native-contracts.mjs'
import {installDataOSAuthority,type ProfessionalFocusReader,type ProfessionalReviewBridge} from '../../../workbench/requirements/src/dataos-host-plugin.ts'
import {createScopedProfessionalAgent,registerNativeProfessionalTools} from '../../../workbench/requirements/src/dataos-professional-agent.ts'
import {professionalScope} from '../../../packages/extensions/dataos/src/professional-work.ts'
import {readAnalysisFrame,readGovernanceReference} from '../../../workbench/requirements/src/dataos-analysis-reader.ts'
import {governanceReference,resolveGovernanceReference} from '../../../packages/extensions/dataos/src/governance-reference.ts'
import {orderFormalFixture} from './dataos-order-formal-fixture.ts'
import type {} from '@deepseek-ai/dsh-host-webserver'
const manifest=fileURLToPath(new URL('../../../packages/extensions/dataos/package.json',import.meta.url))
const sessionSeed=fileURLToPath(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl',import.meta.url))
const demandId='v5-browser-demand'
const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project','second-project']}
const business={tenantId:'local-fixture',actorId:'local-business',roles:['BUSINESS'],projectIds:['local-project','second-project']}
const orderFormal=orderFormalFixture(bp.tenantId,'v5-order-freshness',true,true)
const professional={tenantId:'local-fixture',actorId:'local-bi-owner',roles:['BI_OWNER'],projectIds:['second-project']}
const developer={tenantId:'local-fixture',actorId:'local-developer',roles:['DATA_DEVELOPER'],projectIds:['second-project']}
const operator={tenantId:'local-fixture',actorId:'local-operator',roles:['DATA_OPS'],projectIds:['second-project']}
const dataOwner={tenantId:'local-fixture',actorId:'local-data-owner',roles:['DATA_OWNER'],projectIds:['second-project'],domainIds:['sales']}
const isRecord=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)

/** Adapt one recorded closed turn, not a fabricated browser data provider. The exact tool
 * receipt is obtained from the real Gateway below. The independent Headless N01 test owns
 * Agent execution evidence; this test owns display, navigation and authorization lifecycle. */
function portHistory(text:string,args:string,result:string,toolName='product_port_resolve'):string{
 const rows=text.trim().split('\n').map(line=>JSON.parse(line))
 const first=rows.find(row=>row.type==='tool/call')
 if(!first)throw Error('Missing fixture tool call')
 const callId=first.data.callId
 let calls=0,results=0
 for(const row of rows){
  if(row.type==='tool/call'&&row.data.callId===callId){row.data.name=toolName;row.data.arguments=args;calls++}
  if(row.type==='assistant/message'){
   for(const block of row.data.message.content)if(block.type==='tool-call'&&block.id===callId){block.name=toolName;block.arguments=args}
   for(const part of row.data.stream??[]){
    if(part.type==='tool-call-chunks'&&part.id===callId){part.name=toolName;part.args=[args];part.dt=[0]}
    if(part.type==='chunk'&&part.chunk?.type==='block-end'&&part.chunk.block?.id===callId){part.chunk.block.name=toolName;part.chunk.block.arguments=args}
   }
  }
  if(row.type==='tool/result')for(const block of row.data.message.content)if(block.type==='tool-result'&&block.toolCallId===callId){block.content=[{type:'text',text:result}];block.isError=false;results++}
 }
 if(calls!==1||results!==1)throw Error('Invalid seed rewrite')
 return rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
}

/** Preserve a recorded native tool turn's event structure, but label all
 * synthetic visible prose as a display fixture. Only the SQLite-backed receipt
 * supplied above is evidence; neither rewritten prompt nor reply is execution. */
function governanceHistory(text:string,args:string,result:string):string{
 const rows=portHistory(text,args,result,'governance_reference_read').trim().split('\n').map(line=>JSON.parse(line))
 const prompt='请查看订单验收的修复证据（展示测试）'
 const reasoning='展示测试：核对已存证的治理回执。'
 const response='已展示只读回执，未执行修复。'
 const replacePrompt=(message:{content?:Array<{type:string;text?:string}>})=>{
  for(const block of message.content??[])if(block.type==='text'&&block.text?.startsWith('Use the bash tool to run exactly:'))block.text=prompt
 }
 for(const row of rows){
  if(row.type==='user/message')replacePrompt(row.data)
  if(row.type==='agent/inbox/spliced')for(const message of row.data.inserted??[])replacePrompt(message)
  if(row.type==='assistant/message'){
   for(const block of row.data.message.content)if(block.type==='reasoning'||block.type==='text')block.text=block.type==='reasoning'?reasoning:response
   for(const part of row.data.stream??[]){
    if(part.type==='reasoning-chunks'||part.type==='text-chunks'){part.texts=[part.type==='reasoning-chunks'?reasoning:response];part.dt=[]}
    if(part.type==='chunk'&&part.chunk?.type==='block-end'&&(part.chunk.block?.type==='reasoning'||part.chunk.block?.type==='text'))part.chunk.block.text=part.chunk.block.type==='reasoning'?reasoning:response
   }
  }
 }
 return rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
}

it('loads real DataOS Web package, resumes assigned work, opens contract, restores candidate and withdraws revoked scope',async()=>{
 const scaffold=await launchWebScaffold({extraInstallAnchors:[manifest],extraOverlayPath:fileURLToPath(new URL('./sidebar-browser.overlay.yml',import.meta.url))})
 onTestFinished(()=>scaffold.close())
 const path=join(scaffold.harnessHome,'dataos-browser.sqlite')
 seedFixtureNativeProducts(path)
 // Keep the same published v1 fixture, and register an unpublished v2 and an
 // inaccessible foreign-domain contract through the native standard registry.
 const registry=createSqliteDemandStore(path)
 const unpublishedProduct={apiVersion:'v1.1.0',kind:'DataProduct',id:'fixture-renewal-product',version:'2.0.0',domain:'sales',description:{purpose:'Candidate renewal metadata'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'fixture-renewal-contract',version:'1.0.0'}]}
 const foreignContract={apiVersion:'v3.2.0',kind:'DataContract',id:'fixture-finance-contract',version:'1.0.0',domain:'finance',description:{purpose:'Synthetic foreign domain metadata'},schema:[{name:'finance',properties:[{name:'finance_id',logicalType:'string'}]}]}
 try{
  registry.registerNativeRevision(dataOwner,{domainId:'sales',document:unpublishedProduct})
  registry.registerNativeRevision({...dataOwner,domainIds:['finance']},{domainId:'finance',document:foreignContract})
 }finally{registry.close()}
 const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp?bp:actor===business?business:null,authorizeProductMetadata:authorizeFixtureProductMetadata,
  // Fixture-only policy callbacks; the Web surface receives persisted evidence, never these grants.
  authorizeBaseline:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'web-baseline-fixture'}),
  authorizeHandoff:({principal,subjectHash,subject})=>{
   const componentId=isRecord(subject)&&isRecord(subject.component)&&typeof subject.component.id==='string'?subject.component.id:''
   const recipient=componentId==='order_metric'||componentId==='order_event_completeness'?developer:componentId==='order_dashboard'?professional:componentId==='order_lag_alert'?operator:componentId==='order_access_dataset'?dataOwner:undefined
   if(!recipient)throw Error('Fixture handoff not recognized')
   return {actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'web-handoff-fixture',developmentContext:orderFormal.developmentContext(componentId),ownerRole:recipient.roles[0]!,recipient:{tenantId:recipient.tenantId,projectId:'second-project',actorId:recipient.actorId,role:recipient.roles[0]!}}
  },
  verifyConsumption:({subjectHash,subject})=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'web-independent-check',keys:['date'],expected:[{date:'2026-12-01',lag:5}],actual:[{date:'2026-12-02',lag:5}],componentResults:[{componentId:'order_metric',status:'PASS'},{componentId:'order_dashboard',status:'PASS'},{componentId:'order_lag_alert',status:'PASS'},...(isRecord(subject)&&subject.demandId==='v5-order-freshness'?[{componentId:'order_event_completeness',status:'PASS'},{componentId:'order_access_dataset',status:'PASS'}]:[])]}),
  assessImpact:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,evidenceRef:'web-order-impact',impacts:[{componentId:'order_dashboard',reason:'时效统计窗口不一致'}]})
 })
 onTestFinished(()=>gateway.close())
 await gateway.submitDemand(business,{demandId,projectId:'local-project',title:'V5 月度续约率需求',commandId:'web-submit',idempotencyKey:'web-submit',intake:{message:'按月分析续约率',sourceRefs:[],attachments:[]}})
 await gateway.advanceDemand(bp,{demandId,next:'ANALYZING',expectedRevision:1,commandId:'web-claim',idempotencyKey:'web-claim'})
 const products=await gateway.discoverDemandProducts(bp,{demandId,query:'renewal'})
 if(!Array.isArray(products)||products.length!==1||!isRecord(products[0]))throw Error('Fixture product missing')
 const p=products[0]
 const request={demandId,productRef:p.productRef,releaseHash:p.releaseHash,portId:'monthly'}
 const resolved=await gateway.resolveDemandProductPort(bp,request)
 if(!isRecord(resolved)||!isRecord(resolved.contract)||!isRecord(resolved.contractRef)||typeof resolved.contractRef.contentHash!=='string')throw Error('Fixture contract missing')
 const baseHash=resolved.contractRef.contentHash
 const edited={...resolved.contract,description:{purpose:'V5 已保存候选 · 续约客户定义'}}
 const candidateHash=nativeDocumentHash(edited)
 const saved=await gateway.saveContractChangeCandidate(bp,{port:request,baseHash,documentJson:JSON.stringify(edited),candidateHash,expectedRevision:2,commandId:'web-candidate',idempotencyKey:'web-candidate'})
 if(!isRecord(saved)||saved.status!=='CANDIDATE')throw Error('Fixture candidate missing')
 const initial=await gateway.getDemand(bp,{demandId})
 const intent=await gateway.saveIntentDraft(bp,{demandId,expectedRevision:initial.revision,commandId:'web-intent',idempotencyKey:'web-intent',intent:{goal:'月度客户续约业务目标',consumptionRequirements:[{scenario:'经营分析'}]}})
 const revised=await gateway.getDemand(bp,{demandId})
 await gateway.reportIssueDraft(bp,{demandId,expectedRevision:revised.revision,commandId:'web-issue',idempotencyKey:'web-issue',issueId:'renewal-grain',question:'客户与合同统计粒度如何对齐？',intentRevision:1,intentHash:intent.contentHash})
 const args=JSON.stringify({demandId,requestJson:JSON.stringify({productRef:request.productRef,releaseHash:request.releaseHash,portId:request.portId})})
 const receipt=JSON.stringify({demandId,result:resolved,authorized:false,dataAccessGranted:false})
 const workspace=await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
 const seededHistory=portHistory(await readFile(sessionSeed,'utf8'),args,receipt)
 const recordedCallId=seededHistory.trim().split('\n').map(line=>JSON.parse(line)).find(row=>row.type==='tool/call'&&row.data.name==='product_port_resolve')?.data.callId
 if(typeof recordedCallId!=='string'||!/^[A-Za-z0-9_-]+$/.test(recordedCallId))throw Error('Invalid seeded port call identity')
 const sessionId=await seedSession(scaffold,seededHistory,'session-c4421b66-252e-44c0-80ed-6e320abeba25')
 await workspace.attachSession(sessionId)
 await scaffold.ctx.sessionController.rename({sessionId,title:'V5 BP investigation'})
 await gateway.bindDemandSession(bp,{demandId,sessionId})
 const expectedWork={demandId,projectId:'local-project',title:'V5 月度续约率需求',sessionId}
 expect(await gateway.listAssignedWork(bp)).toMatchObject({status:'available',items:[expectedWork],hasMore:false})
 // The separate authorized project proves that the shell does not default to renewal.
 await gateway.submitDemand(business,{demandId:'v5-order-freshness',projectId:'second-project',title:'订单实时链路需求',commandId:'web-order-submit',idempotencyKey:'web-order-submit',intake:{message:'订单实时链路时效',sourceRefs:[],attachments:[]}})
 await gateway.advanceDemand(bp,{demandId:'v5-order-freshness',next:'ANALYZING',expectedRevision:1,commandId:'web-order-claim',idempotencyKey:'web-order-claim'})
 const orderDemand=await gateway.getDemand(bp,{demandId:'v5-order-freshness'})
 const orderIntent=await gateway.saveIntentDraft(bp,{demandId:'v5-order-freshness',expectedRevision:orderDemand.revision,commandId:'web-order-intent',idempotencyKey:'web-order-intent',intent:{goal:'监控订单数据到达时效',consumptionRequirements:[{scenario:'实时经营看板'}]}})
 const bothProjects=await gateway.listAssignedWork(bp)
 expect(bothProjects).toMatchObject({status:'available',items:expect.arrayContaining([expect.objectContaining(expectedWork),expect.objectContaining({demandId:'v5-order-freshness',projectId:'second-project'})]),hasMore:false})
 expect(bothProjects.items).toHaveLength(2)
 let misconfiguredBiPolicyCalls=0
 let misconfiguredOwnerPolicyCalls=0
 let focusReader:ProfessionalFocusReader|undefined
 let reviewBridge:ProfessionalReviewBridge|undefined
 // Browser transport fixture: run the actual scoped native executor, but let
 // the test control settlement. N06 separately owns model-selected turns.
 const browserReviews:Array<{requestId:string;question:string;signal:AbortSignal;settle:()=>void}>=[]
 onTestFinished(()=>{for(const review of browserReviews)review.settle()})
 const authority=installDataOSAuthority(scaffold.ctx,{path,authorizeProductMetadata:authorizeFixtureProductMetadata,
  // Test-only carrier grants: no real enterprise platform or production role mapping.
  resolveProfessionalPlatforms:({principal,component})=>principal.actorId===developer.actorId&&principal.tenantId===developer.tenantId&&component.projectId==='second-project'&&component.componentId==='order_metric'&&component.ownerRole==='DATA_DEVELOPER'?
   [{id:'dw-fixture',platform:'DATAWORKS',label:'DataWorks 测试入口',url:'https://workspace.test/dataworks'},
    {id:'flink-fixture',platform:'FLINK',label:'Flink 测试入口',url:'https://workspace.test/flink'}]:
   principal.actorId===operator.actorId&&principal.tenantId===operator.tenantId&&component.projectId==='second-project'&&component.componentId==='order_lag_alert'&&component.ownerRole==='DATA_OPS'?
    [{id:'dw-ops-fixture',platform:'DATAWORKS',label:'DataWorks 运维测试入口',url:'https://workspace.test/operations/dataworks'},
     {id:'flink-ops-fixture',platform:'FLINK',label:'Flink 运维测试入口',url:'https://workspace.test/operations/flink'}]:
   // Intentionally misconfigured policy: the Host must never forward either responsibility role's platform entry.
   component.ownerRole==='BI_OWNER'?(misconfiguredBiPolicyCalls++,[{id:'blocked-bi',platform:'DATAWORKS',label:'错误授权测试入口',url:'https://workspace.test/blocked-bi'}]):
   component.ownerRole==='DATA_OWNER'?(misconfiguredOwnerPolicyCalls++,[{id:'blocked-owner',platform:'DATAWORKS',label:'错误授权测试入口',url:'https://workspace.test/blocked-owner'}]):[]
 },undefined,(principal,item)=>focusReader?.(principal,item),{
  read:(principal,item)=>reviewBridge?.read(principal,item),
  observe:async(context,principal,item,signal)=>reviewBridge?.observe?reviewBridge.observe(context,principal,item,signal):{},
  delegate:async(context,request,signal)=>reviewBridge?reviewBridge.delegate(context,request,signal):{status:'unavailable',authorized:false},
  stop:async(context,request,signal)=>reviewBridge?reviewBridge.stop(context,request,signal):{status:'unavailable',authorized:false}
 })
 const professionalAgentService=createScopedProfessionalAgent(authority,agent=>'id' in agent&&typeof agent.id==='string'&&scaffold.ctx.agents.get(brandString<SessionId>(agent.id))===agent,registerNativeProfessionalTools,async(target,request,signal)=>{
  const agent='id' in target&&typeof target.id==='string'?scaffold.ctx.agents.get(brandString<SessionId>(target.id)):undefined
  if(!agent||agent!==target)throw Error('Missing exact delegated Agent')
  const call=async(name:string,args:object)=>{
   const result=await scaffold.ctx.tools.execute({agent,signal,calls:[{type:'tool-call',id:brandString<ToolCallId>(randomUUID()),name,arguments:JSON.stringify(args)}]})
   const receipt=result.results[0]?.result
   if(receipt?.isError!==false||typeof receipt.value!=='string')throw Error('Native professional fixture receipt unavailable')
   return JSON.parse(receipt.value)
  }
  const read=await call('professional_context_read',{})
  expect(read.reference).toEqual(request.reference)
  const focus=await call('professional_focus_suggest',{referenceJson:JSON.stringify(read.reference),target:'input',obligationId:'order-lag-obligation'})
  expect(focus.authorized).toBe(false)
  await new Promise<void>(settle=>browserReviews.push({requestId:request.requestId,question:request.question,signal,settle}))
  signal.throwIfAborted()
 })
 focusReader=professionalAgentService.lookup
 reviewBridge={read:professionalAgentService.reviewState,observe:professionalAgentService.observe,delegate:professionalAgentService.delegate,stop:professionalAgentService.stop}
 onTestFinished(()=>professionalAgentService.close())
 // Count distinct real Host lease contexts rather than timer ticks. The
 // navigation and main panel must share one passive carrier per roster.
 const assignedReads=vi.spyOn(authority.gateway,'listAssignedWork')
 const professionalReads=vi.spyOn(authority.gateway,'listProfessionalWork')
 onTestFinished(()=>{assignedReads.mockRestore();professionalReads.mockRestore()})
 const assignedLeases=()=>new Set(assignedReads.mock.calls.filter(([context,selector])=>selector===undefined&&authority.principalForContext(context)?.actorId===bp.actorId).map(([context])=>context))
 const recipientLeases=()=>new Set(professionalReads.mock.calls.filter(([context])=>authority.principalForContext(context)?.actorId===professional.actorId).map(([context])=>context))
 type GatewayPeer=Parameters<typeof scaffold.ctx.typertGateway.stream>[0]['peer']
 // Exercise the same real Remote on an admitted peer for out-of-scope requests,
 // rather than fabricating an identity or making the UI offer forbidden choices.
 async function firstOwnedAssetFrame(peer:GatewayPeer,request:OwnedAssetQuery){
  const controller=new AbortController()
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])
  try{
   const stream=await scaffold.ctx.typertGateway.stream({namespace:'dataos',method:'followOwnedAssets',args:{request},peer,signal})
   for await(const frame of stream)return frame
   throw Error('Owned asset Remote returned no frame')
  }finally{controller.abort()}
 }
 let pagePeer:GatewayPeer|undefined
 let muxPeer:GatewayPeer|undefined
 // The isolated E2E deployment owns this random, HttpOnly browser-context
 // marker. It is NOT an enterprise credential or a production auth adapter.
 // Native Token admission is still mandatory: the upgrade hook receives only
 // an admitted Peer. Never grant every owner Peer or trust a wire actor ID.
 const fixtureMarker=randomUUID()
 const professionalMarker=randomUUID()
 const developerMarker=randomUUID()
 const operatorMarker=randomUUID()
 const ownerMarker=randomUUID()
 const ownerBindings=new Map<GatewayPeer,()=>void>()
 let ownerRevoked=false
 const operatorBindings=new Map<GatewayPeer,()=>void>()
 let operatorRevoked=false
 const developerBindings=new Map<GatewayPeer,()=>void>()
 let developerRevoked=false
 const professionalBindings=new Map<GatewayPeer,()=>void>()
 let professionalRevoked=false
 const fixtureCookie='dataos_e2e_context'
 const expiresAt=Date.now()+300_000
 const bindings=new Map<GatewayPeer,()=>void>()
 let fixtureRevoked=false
 const revoke=()=>{
  fixtureRevoked=true
  for(const dispose of bindings.values())dispose()
  bindings.clear()
  for(const dispose of professionalBindings.values())dispose()
  professionalBindings.clear()
  for(const dispose of developerBindings.values())dispose()
  developerBindings.clear()
  for(const dispose of operatorBindings.values())dispose()
  operatorBindings.clear()
  for(const dispose of ownerBindings.values())dispose()
  ownerBindings.clear()
 }
 const off=scaffold.ctx.on('webserver/index-inject',(_table,peer)=>{
  pagePeer=peer
 })
 const offUpgrade=scaffold.ctx.on('webserver/upgrade',async(request,_socket,_head,peer,next)=>{
  if(request.url?.split('?')[0]==='/api/remote.mux'&&peer){
   const matches=(request.headers.cookie??'').split(';').map(part=>part.trim())
    .filter(part=>part.startsWith(fixtureCookie+'='))
   if(!professionalRevoked&&!peer.signal.aborted&&Date.now()<expiresAt&&matches.length===1&&matches[0]===fixtureCookie+'='+professionalMarker){
    if(!professionalBindings.has(peer)){
     professionalBindings.set(peer,authority.bind(peer,professional,expiresAt))
     peer.signal.addEventListener('abort',()=>professionalBindings.delete(peer),{once:true})
    }
   }
   if(!developerRevoked&&!peer.signal.aborted&&Date.now()<expiresAt&&matches.length===1&&matches[0]===fixtureCookie+'='+developerMarker){
    if(!developerBindings.has(peer)){developerBindings.set(peer,authority.bind(peer,developer,expiresAt));peer.signal.addEventListener('abort',()=>developerBindings.delete(peer),{once:true})}
   }
   if(!operatorRevoked&&!peer.signal.aborted&&Date.now()<expiresAt&&matches.length===1&&matches[0]===fixtureCookie+'='+operatorMarker){
    if(!operatorBindings.has(peer)){operatorBindings.set(peer,authority.bind(peer,operator,expiresAt));peer.signal.addEventListener('abort',()=>operatorBindings.delete(peer),{once:true})}
   }
   if(!ownerRevoked&&!peer.signal.aborted&&Date.now()<expiresAt&&matches.length===1&&matches[0]===fixtureCookie+'='+ownerMarker){
    if(!ownerBindings.has(peer)){ownerBindings.set(peer,authority.bind(peer,dataOwner,expiresAt));peer.signal.addEventListener('abort',()=>ownerBindings.delete(peer),{once:true})}
   }
   if(!fixtureRevoked&&!peer.signal.aborted&&Date.now()<expiresAt&&
      matches.length===1&&matches[0]===fixtureCookie+'='+fixtureMarker){
    muxPeer=peer
    if(!bindings.has(peer)){
     bindings.set(peer,authority.bind(peer,bp,expiresAt))
     peer.signal.addEventListener('abort',()=>bindings.delete(peer),{once:true})
    }
   }
  }
  await next()
 })
 onTestFinished(()=>{offUpgrade();off();revoke()})
 const entryId=await scaffold.ctx.loader.create({name:'@deepseek-ai/dsh-dataos'})
 await scaffold.ctx.loader.await()
 expect(scaffold.ctx.loader.resolve(entryId).fiber?.state).toBe(2)
 await expect.poll(()=>scaffold.ctx.clientModules.clientPath('@deepseek-ai/dsh-dataos'),{timeout:10_000}).toBeDefined()
 const browser=await chromium.launch()
 try{
  // A separate authenticated browser is deliberately NOT given the marker.
  // Its native connection must remain outside the fixture's project authority.
  const deniedPage=await newEnglishPage(browser)
  try{
   await deniedPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
   const deniedLauncher=deniedPage.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'我的工作',exact:true})
   await deniedLauncher.waitFor({timeout:30_000})
   await deniedPage.getByRole('main',{name:'DataOS 我的工作'}).waitFor({timeout:30_000})
   expect(await deniedPage.getByRole('navigation',{name:'Global panels'}).count()).toBe(0)
   expect(await deniedPage.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'项目交付'}).count()).toBe(0)
   expect(await deniedPage.getByRole('button',{name:'领域资产',exact:true}).count()).toBe(0)
   await deniedLauncher.click()
   const deniedWork=deniedPage.getByRole('region',{name:'项目工作空间'})
   await deniedWork.waitFor()
   await deniedWork.getByText('项目工作清单不可用。不会从执行会话推断项目归属。',{exact:true}).waitFor({timeout:20_000})
   expect(await deniedWork.getByText('V5 月度续约率需求',{exact:true}).count()).toBe(0)
   expect(muxPeer).toBeUndefined()
  }finally{await deniedPage.close()}
  const page=await newEnglishPage(browser)
  await page.context().addCookies([{name:fixtureCookie,value:fixtureMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
  await page.setViewportSize({width:1440,height:900})
  // Isolated HTTPS fixture: proves the native Browser carrier, not external enterprise SSO or actual platform operations.
  await page.route('https://browser.test/dataos-console',route=>route.fulfill({contentType:'text/html',body:'<h1>DataOS isolated professional console</h1><p>HTTPS test fixture</p>'}))
  const console=watchConsole(page)
  try{
   await page.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
   // The optional plugin must mount its own generated Client Remote. The
   // original #93/#94 red path was a missing namespace, not a slow locator.
   const launcher=page.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'我的工作',exact:true})
   await launcher.waitFor({timeout:30_000})
   expect(console.warnings).toEqual([])
   // The product home mounts without entering a DSH chat or clicking a plugin launcher.
   await page.getByRole('main',{name:'DataOS 我的工作'}).waitFor({timeout:30_000})
   expect(await page.getByRole('navigation',{name:'Global panels'}).count()).toBe(0)
   expect(await page.getByRole('button',{name:'New Session',exact:true}).count()).toBe(0)
   const work=page.getByRole('region',{name:'项目工作空间'})
   await work.getByText('V5 月度续约率需求',{exact:true}).waitFor({timeout:30_000})
   const capture=async(stage:string)=>{
    const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(!dir)return
    await mkdir(dir,{recursive:true})
    await page.screenshot({path:join(dir,stage+'.png')})
   }
   await capture('01-my-work-1440')
   const projectNav=page.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'项目交付',exact:true})
   await projectNav.waitFor({timeout:30_000})
   expect(await page.getByRole('button',{name:'领域资产',exact:true}).count()).toBe(0)
   if(!muxPeer)throw Error('Missing admitted BP fixture peer')
   expect(await firstOwnedAssetFrame(muxPeer,{scope:'domains'})).toEqual({status:'unavailable'})
   expect(assignedLeases().size).toBe(1)
   await projectNav.click({timeout:30_000})
   await page.getByRole('heading',{name:'项目目录',exact:true}).waitFor()
   await work.getByRole('button',{name:'进入项目 local-project',exact:true}).waitFor({timeout:20_000})
   expect(assignedLeases().size).toBe(1)
   expect(await work.getByText('V5 月度续约率需求',{exact:true}).count()).toBe(0)
   await capture('01p-project-directory-1440')
   await work.getByRole('button',{name:'进入项目 second-project',exact:true}).click()
   await work.getByText('订单实时链路需求',{exact:true}).waitFor()
   expect(await work.getByText('V5 月度续约率需求',{exact:true}).count()).toBe(0)
   await capture('01q-order-project-1440')
   await work.getByRole('button',{name:'查看需求调查',exact:true}).click()
   const orderAnalysis=work.getByRole('region',{name:'需求分析工作区'})
   await orderAnalysis.getByText('监控订单数据到达时效',{exact:true}).waitFor({timeout:20_000})
   await orderAnalysis.getByText('尚未启动 AI 执行会话',{exact:true}).waitFor()
   expect(await orderAnalysis.getByRole('button',{name:'进入 AI 协作'}).count()).toBe(0)
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   expect(await work.getByText('月度客户续约业务目标',{exact:true}).count()).toBe(0)
   await capture('01s-unbound-order-investigation-1440')
   // Advance the isolated order demand through actual SQLite commands while its
   // independent work surface is open. Refresh must retrieve the new evidence,
   // not a client-side simulation or an Agent Session.
   const orderCommand=(suffix:string)=>({demandId:'v5-order-freshness',commandId:'web-order-'+suffix,idempotencyKey:'web-order-'+suffix})
   let orderRevision=3
   for(const artifact of orderFormal.documents){
    await gateway.saveDomainArtifact(bp,{...orderCommand('artifact-'+artifact.kind),expectedRevision:orderRevision++,kind:artifact.kind,document:artifact.document})
   }
   await gateway.saveAgreementDraft(bp,{...orderCommand('draft'),expectedRevision:orderRevision++,intentRevision:1,intentHash:orderIntent.contentHash,components:orderFormal.components,formalAgreement:orderFormal.agreement})
   await gateway.advanceDemand(bp,{...orderCommand('review'),expectedRevision:orderRevision++,next:'READY_FOR_REVIEW'})
   const ready=await gateway.prepareAgreementBaseline(bp,{demandId:'v5-order-freshness',draftRevision:1})
   const baseline=await gateway.baselineAgreement(bp,{...orderCommand('baseline'),expectedRevision:orderRevision++,draftRevision:1,subjectHash:ready.subjectHash})
   let verification!:Awaited<ReturnType<typeof gateway.recordConsumptionVerification>>
   const journey=orderAnalysis.getByRole('region',{name:'需求交付链路'})
   // The real recipient has a separate authenticated peer, not a client role switch.
   const recipientPage=await newEnglishPage(browser)
   try{
    await recipientPage.context().addCookies([{name:fixtureCookie,value:professionalMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
    await recipientPage.setViewportSize({width:1440,height:900})
    await recipientPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
    const recipientWork=recipientPage.getByRole('region',{name:'专业交付工作'})
    await recipientWork.getByText('当前没有已分配的交付组件',{exact:true}).waitFor({timeout:30_000})
    await recipientWork.getByText('BI 负责人',{exact:true}).waitFor()
    await recipientPage.locator('[data-dataos-shell="navigation"]').getByText('BI 负责人',{exact:true}).waitFor()
    expect(recipientLeases().size).toBe(1)
    expect(await recipientPage.getByRole('button',{name:'项目交付',exact:true}).count()).toBe(0)
    expect(await recipientPage.getByRole('button',{name:'领域资产',exact:true}).count()).toBe(0)
    expect(await recipientWork.getByRole('region',{name:'组件交付工作区'}).count()).toBe(0)
    const beforeAssignment=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(beforeAssignment)await recipientPage.screenshot({path:join(beforeAssignment,'01z0-recipient-empty-1440.png')})
    // The first assignment arrives on the already-open authorized recipient page.
    await gateway.handoffComponent(bp,{...orderCommand('handoff-metric'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,componentId:'order_metric'})
    await gateway.handoffComponent(bp,{...orderCommand('handoff-dashboard'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,componentId:'order_dashboard'})
    await gateway.handoffComponent(bp,{...orderCommand('handoff-ops'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,componentId:'order_lag_alert'})
    await gateway.handoffComponent(bp,{...orderCommand('handoff-completeness'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,componentId:'order_event_completeness'})
    // Data owner receives an independent domain-responsibility component,
    // through its own authorized browser context and recipient assignment.
    const ownerPage=await newEnglishPage(browser)
    try{
     await ownerPage.context().addCookies([{name:fixtureCookie,value:ownerMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
     await ownerPage.setViewportSize({width:1440,height:900})
     await ownerPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
     const ownerWork=ownerPage.getByRole('region',{name:'专业交付工作'})
     await ownerWork.getByRole('heading',{name:'数据责任工作',exact:true}).waitFor({timeout:30_000})
     await ownerWork.getByText('当前没有已分配的交付组件',{exact:true}).waitFor()
     await ownerPage.locator('[data-dataos-shell="navigation"]').getByText('数据负责人',{exact:true}).waitFor()
     expect(await ownerPage.getByRole('button',{name:'项目交付',exact:true}).count()).toBe(0)
     expect(await ownerWork.getByRole('region',{name:'组件交付工作区'}).count()).toBe(0)
     // Check the native registry independently, then read the same exact
     // versions through the real authenticated browser and Remote.
     const ownerPeer=ownerBindings.keys().next().value
     const ownerLease=ownerPeer&&authority.lease(ownerPeer)
     if(!ownerLease)throw Error('Missing authenticated Data Owner peer lease')
     const inventory=await authority.gateway.listOwnedNativeRevisions(ownerLease.context,{domainId:'sales'})
     expect(inventory).toMatchObject({status:'available',domainId:'sales',hasMore:false,authorized:false,dataAccessGranted:false})
     expect(inventory.items).toHaveLength(3)
     const productItem=inventory.items.find(row=>row.ref.kind==='DataProduct'&&row.ref.version==='1.0.0')
     const candidateItem=inventory.items.find(row=>row.ref.kind==='DataProduct'&&row.ref.version==='2.0.0')
     const contractItem=inventory.items.find(row=>row.ref.kind==='DataContract')
     if(!productItem||!candidateItem||!contractItem)throw Error('Missing domain-owned native revisions')
     expect(productItem).toMatchObject({ref:{id:'fixture-renewal-product'},publication:{status:'PUBLISHED'}})
     expect(candidateItem).toMatchObject({ref:{id:'fixture-renewal-product',contentHash:nativeDocumentHash(unpublishedProduct)},publication:{status:'NOT_PUBLISHED'}})
     expect(contractItem).toMatchObject({ref:{id:'fixture-renewal-contract'},publication:{status:'NOT_APPLICABLE'}})
     expect(await authority.gateway.readOwnedNativeRevision(ownerLease.context,productItem.ref)).toMatchObject({revision:{ref:productItem.ref},publication:productItem.publication,authorized:false,dataAccessGranted:false})
     expect(await authority.gateway.readOwnedNativeRevision(ownerLease.context,contractItem.ref)).toMatchObject({revision:{ref:contractItem.ref},publication:contractItem.publication,authorized:false,dataAccessGranted:false})
     await expect(authority.gateway.listOwnedNativeRevisions(ownerLease.context,{domainId:'finance'})).rejects.toMatchObject({code:'FORBIDDEN'})
     if(!ownerPeer)throw Error('Missing authenticated owner peer')
     expect(await firstOwnedAssetFrame(ownerPeer,{scope:'inventory',domainId:'finance'})).toEqual({status:'unavailable'})
     expect(await firstOwnedAssetFrame(ownerPeer,{scope:'revision',ref:{kind:'DataContract',domainId:'finance',id:foreignContract.id,version:foreignContract.version,contentHash:nativeDocumentHash(foreignContract)}})).toEqual({status:'unavailable'})
     expect(await firstOwnedAssetFrame(ownerPeer,{scope:'revision',ref:{...productItem.ref,contentHash:nativeDocumentHash(unpublishedProduct)}})).toEqual({status:'unavailable'})
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zq-owner-empty-1440.png')})
     await gateway.handoffComponent(bp,{...orderCommand('handoff-owner'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,componentId:'order_access_dataset'})
     verification=await gateway.recordConsumptionVerification(bp,{...orderCommand('verify'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash})
     expect(verification.consumptionStatus).toBe('FAIL')
     const ownerList=ownerWork.getByRole('complementary',{name:'组件工作清单'})
     await ownerList.getByRole('button',{name:/order_access_dataset/u}).waitFor({timeout:30_000})
     expect(await ownerList.locator('button[data-work-item]').count()).toBe(1)
     expect(await ownerList.getByRole('button',{name:/order_metric|order_dashboard|order_lag_alert|order_event_completeness/u}).count()).toBe(0)
     expect(await ownerPage.getByText('V5 月度续约率需求',{exact:true}).count()).toBe(0)
     await ownerList.getByRole('button',{name:/order_access_dataset/u}).click()
     const ownerDesk=ownerWork.getByRole('region',{name:'组件交付工作区'})
     await ownerDesk.getByRole('tab',{name:'责任核查',exact:true}).waitFor()
     const ownerReview=ownerDesk.getByRole('region',{name:'数据责任核查',exact:true})
     await ownerReview.getByText('契约义务 · 未核验',{exact:true}).waitFor()
     await ownerReview.getByText('其他角色义务 · 1',{exact:true}).waitFor()
     expect(await ownerReview.locator('details').evaluate(el=>el instanceof HTMLDetailsElement&&!el.open)).toBe(true)
     expect(await ownerDesk.getByRole('button',{name:/研发输入|运维输入|运行前核查|打开 DataWorks|打开 Flink|错误授权测试入口|确认通过|发布/u}).count()).toBe(0)
     expect(await ownerPage.locator('[data-conversation-scroll]:visible').count()).toBe(0)
     expect(misconfiguredOwnerPolicyCalls).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zr-owner-responsibility-review-1440.png')})
     await ownerReview.getByRole('button',{name:'定位义务：订单访问范围符合经营域授权',exact:true}).click()
     const ownerInput=ownerDesk.getByRole('region',{name:'正式责任核查输入',exact:true})
     const ownerObligation=ownerInput.locator('details[data-obligation-id="order-access-obligation"]')
     await expect.poll(()=>ownerObligation.evaluate(el=>el instanceof HTMLDetailsElement&&el.open&&el.ownerDocument.activeElement===el.querySelector('summary'))).toBe(true)
     await ownerObligation.getByText('fixture:order-access-scope',{exact:true}).waitFor()
     await ownerObligation.getByText('契约要求，不代表已经验证或通过。',{exact:true}).waitFor()
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zs-owner-formal-input-1440.png')})
     await ownerDesk.getByRole('tab',{name:/责任核查输入/u}).locator('[data-dockkit-tab-close]').click()
     await ownerDesk.getByRole('button',{name:'查看交接证据',exact:true}).click()
     await ownerDesk.getByText('交接依据',{exact:true}).waitFor()
     await ownerDesk.getByText('已核对接收人、当前项目成员资格与角色。本记录是交接依据，不是独立验收结论或执行授权。',{exact:true}).waitFor()
     // Domain assets are long-lived ownership metadata, not the project-side
     // artifact desk. Navigate to the catalog even while the assigned deliverable exists.
     const assetNav=ownerPage.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'领域资产',exact:true})
     await assetNav.waitFor({timeout:20_000})
     await assetNav.click()
     const assets=ownerPage.getByRole('main',{name:'DataOS 领域资产'})
     await assets.getByText('资产元数据可见，不代表数据访问、发布或执行授权。',{exact:true}).waitFor()
     const domainSelect=assets.getByRole('combobox',{name:'领域'})
     await expect.poll(()=>domainSelect.inputValue()).toBe('sales')
     expect(await domainSelect.locator('option').allTextContents()).toEqual(['sales'])
     const assetVersions=assets.getByRole('region',{name:'资产版本'})
     const productVersion=assetVersions.getByRole('button',{name:'fixture-renewal-product · 1.0.0',exact:true})
     const candidateVersion=assetVersions.getByRole('button',{name:'fixture-renewal-product · 2.0.0',exact:true})
     const contractVersion=assetVersions.getByRole('button',{name:'fixture-renewal-contract · 1.0.0',exact:true})
     await productVersion.waitFor({timeout:20_000})
     await candidateVersion.waitFor()
     await contractVersion.waitFor()
     expect(await assetVersions.getByRole('button',{name:/fixture-finance-contract/u}).count()).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zu-owner-domain-inventory-1440.png')})
     await productVersion.click()
     const assetDetail=assets.getByRole('region',{name:'资产版本详情'})
     await assetDetail.getByText('已发布',{exact:true}).waitFor()
     await assetDetail.getByRole('heading',{name:'输出端口',exact:true}).waitFor()
     await assetDetail.getByText('monthly',{exact:true}).waitFor()
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zv-owner-published-product-1440.png')})
     await candidateVersion.click()
     await assetDetail.getByText('未发布',{exact:true}).waitFor()
     expect(await assetDetail.getByText('已发布',{exact:true}).count()).toBe(0)
     expect(await assetDetail.getByText('发布证据',{exact:true}).count()).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zw-owner-registered-product-1440.png')})
     await contractVersion.click()
     await assetDetail.getByText('契约文档',{exact:true}).waitFor()
     await assetDetail.getByRole('heading',{name:'契约结构',exact:true}).waitFor()
     await assetDetail.getByText('account_id',{exact:true}).waitFor()
     expect(await assetDetail.getByText('string',{exact:true}).count()).toBeGreaterThan(0)
     expect(await assetDetail.getByText('SELECT COUNT(*) FROM duplicates',{exact:true}).count()).toBe(0)
     expect(await assets.getByRole('button',{name:/发布|执行|授权数据|访问数据|查询数据|打开 DataWorks|打开 Flink/u}).count()).toBe(0)
     expect(await ownerPage.locator('[data-conversation-scroll]:visible').count()).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zx-owner-contract-structure-1440.png')})
     // Withdraw the same peer on the live detail, not after leaving or reloading.
     ownerRevoked=true
     for(const dispose of ownerBindings.values())dispose()
     ownerBindings.clear()
     await expect(authority.gateway.readOwnedNativeRevision(ownerLease.context,productItem.ref)).rejects.toMatchObject({code:'UNAUTHENTICATED'})
     await assets.getByRole('status').filter({hasText:'领域资产权限不可用。'}).waitFor({timeout:20_000})
     await assetNav.waitFor({state:'detached',timeout:20_000})
     expect(await assetDetail.count()).toBe(0)
     expect(await assets.getByText(/fixture-renewal-(product|contract)|account_id/u).count()).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zy-owner-domain-withdrawn-1440.png')})
     await ownerPage.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'我的工作',exact:true}).click()
     await ownerWork.getByText('专业交付权限不可用。',{exact:true}).waitFor({timeout:20_000})
     expect(await ownerDesk.count()).toBe(0)
     expect(await ownerWork.getByText('order_access_dataset',{exact:true}).count()).toBe(0)
     if(beforeAssignment)await ownerPage.screenshot({path:join(beforeAssignment,'01zt-owner-withdrawn-1440.png')})
    }finally{await ownerPage.close()}
    await recipientWork.getByRole('button',{name:/order_dashboard/u}).waitFor({timeout:30_000})
    expect(recipientLeases().size).toBe(1)
    expect(await recipientWork.getByText('order_metric',{exact:true}).count()).toBe(0)
    expect(await recipientPage.getByText('V5 月度续约率需求',{exact:true}).count()).toBe(0)
    expect(await recipientPage.getByRole('button',{name:'项目交付',exact:true}).count()).toBe(0)
    await recipientWork.getByRole('button',{name:/order_dashboard/u}).click()
    const recipientDesk=recipientWork.getByRole('region',{name:'组件交付工作区'})
    await recipientDesk.getByText('已交接',{exact:true}).waitFor()
    const biReview=recipientDesk.getByRole('region',{name:'BI 交付核查',exact:true})
    await biReview.getByRole('button',{name:'定位义务：看板异常时显式展示不可用状态',exact:true}).waitFor()
    if(beforeAssignment)await recipientPage.screenshot({path:join(beforeAssignment,'01z0a-bi-role-review-1440.png')})
    await biReview.getByRole('button',{name:'定位义务：看板异常时显式展示不可用状态',exact:true}).click()
    const biInput=recipientDesk.getByRole('region',{name:'正式交付输入',exact:true})
    const biObligation=biInput.locator('details[data-obligation-id="dashboard-obligation"]')
    await expect.poll(()=>biObligation.evaluate(el=>el.hasAttribute('open')&&el.ownerDocument.activeElement===el.querySelector('summary'))).toBe(true)
    await recipientDesk.getByRole('tab',{name:/交付输入/u}).locator('[data-dockkit-tab-close]').click()
    await recipientDesk.getByRole('button',{name:'查看交接证据',exact:true}).click()
    await recipientDesk.getByRole('tab',{name:/交接证据/u}).waitFor()
    await recipientDesk.getByText('交接依据',{exact:true}).waitFor()
    // A committed governance decision changes the recipient's existing desk.
    // No refresh or simulated UI update; retain the opened evidence tab.
    const beforeInvalidation=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(beforeInvalidation)await recipientPage.screenshot({path:join(beforeInvalidation,'01za-recipient-before-invalidation-1440.png')})
    await gateway.invalidateComponents(bp,{...orderCommand('invalidate'),expectedRevision:orderRevision++,agreementHash:baseline.contentHash,verificationRevision:verification.revision})
    await recipientDesk.getByText('交接已失效 · 需修复并重新验收。以下保留原交接规格供核查。',{exact:true}).waitFor({timeout:25_000})
    await recipientDesk.getByText('交接依据',{exact:true}).waitFor()
    await recipientWork.getByRole('button',{name:'待修复 1',exact:true}).click()
    await recipientDesk.getByText('交接依据',{exact:true}).waitFor()
    expect(await recipientDesk.getByRole('tab',{name:/交接证据/u}).count()).toBe(1)
    await journey.getByText('1 待修复',{exact:true}).waitFor({timeout:20_000})
    await journey.getByText('本基线历史未通过',{exact:true}).waitFor()
    await journey.getByText('未交付',{exact:true}).waitFor()
    await journey.getByText('order_dashboard',{exact:true}).waitFor()
    await journey.getByText('BI 看板 · BI 责任角色',{exact:true}).waitFor()
    expect(await journey.getByText('web-independent-check',{exact:true}).count()).toBe(0)
    expect(await orderAnalysis.getByRole('button',{name:'进入 AI 协作'}).count()).toBe(0)
    expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
    await journey.getByText('时效统计窗口不一致',{exact:true}).waitFor()
    await journey.getByText('缺失行 1',{exact:true}).waitFor()
    await journey.getByText('额外行 1',{exact:true}).waitFor()
    await journey.getByText('字段差异 0',{exact:true}).waitFor()
    expect(await journey.getByText('web-order-impact',{exact:true}).count()).toBe(0)
    await journey.getByRole('button',{name:'定位验收轮次 r'+verification.revision,exact:true}).click()
    await expect.poll(()=>journey.getByRole('article',{name:'验收轮次 r'+verification.revision,exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
    await journey.getByRole('button',{name:'定位受影响组件 order_dashboard',exact:true}).click()
    await expect.poll(()=>journey.getByRole('article',{name:'组件 order_dashboard',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
    await capture('01t-unbound-order-delivery-1440')
    // Also navigate the stored check of an ordinary handed-off component,
    // independently of the dashboard repair. The historical PASS is not a release.
    await journey.getByRole('button',{name:'定位组件 order_metric 最近可见验收检查 r'+verification.revision+' · 通过',exact:true}).click()
    const metricCheck=journey.getByRole('listitem',{name:'验收轮次 r'+verification.revision+' · 组件 order_metric',exact:true})
    await expect.poll(()=>metricCheck.evaluate(el=>el.closest('details')?.open===true&&el.ownerDocument.activeElement===el)).toBe(true)
    await capture('01t2-unbound-order-component-check-1440')
    await metricCheck.getByRole('button',{name:'定位组件 order_metric 的交接记录',exact:true}).click()
    await expect.poll(()=>journey.getByRole('article',{name:'组件 order_metric',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
    await journey.getByRole('button',{name:/消费验收：.*查看证据/u}).click()
    await expect.poll(()=>journey.getByRole('region',{name:'消费验收记录',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
    await journey.getByText('未交付',{exact:true}).waitFor()
    expect(await recipientPage.locator('[data-conversation-scroll]:visible').count()).toBe(0)
    const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(dir)await recipientPage.screenshot({path:join(dir,'01zb-recipient-component-work-1440.png')})
    expect(await recipientDesk.getByRole('button',{name:/打开 (DataWorks|Flink)/u}).count()).toBe(0)
    expect(await recipientDesk.getByRole('button',{name:'打开 错误授权测试入口',exact:true}).count()).toBe(0)
    expect(misconfiguredBiPolicyCalls).toBe(0)
    await recipientDesk.getByRole('tab',{name:/交接证据/u}).locator('[data-dockkit-tab-close]').click()
    await recipientDesk.getByRole('button',{name:'交付关系',exact:true}).click()
    const dependencyCanvas=recipientDesk.getByRole('region',{name:'交付关系画布',exact:true})
    await dependencyCanvas.getByText('交付关系 · 非运行血缘',{exact:true}).waitFor({timeout:20_000})
    expect(await dependencyCanvas.locator('.react-flow__node').count()).toBe(5)
    await expect.poll(async()=>{const box=await dependencyCanvas.boundingBox();return !!box&&box.width>1300}).toBe(true)
    expect(await recipientDesk.getByText('打开交付工具',{exact:true}).count()).toBe(0)
    await dependencyCanvas.locator('.react-flow__node').filter({hasText:'order_metric'}).click()
    await dependencyCanvas.getByText('依赖声明不代表访问权限或运行血缘。',{exact:false}).waitFor()
    expect(await dependencyCanvas.getByRole('button',{name:'定位交付对象',exact:true}).count()).toBe(0)
    if(dir)await recipientPage.screenshot({path:join(dir,'01zj-bi-declared-dependency-1440.png')})
    professionalRevoked=true
    for(const dispose of professionalBindings.values())dispose()
    professionalBindings.clear()
    await recipientWork.getByText('专业交付权限不可用。',{exact:true}).waitFor({timeout:20_000})
    expect(await recipientDesk.count()).toBe(0)
    expect(await recipientWork.getByText('order_dashboard',{exact:true}).count()).toBe(0)
    if(dir)await recipientPage.screenshot({path:join(dir,'01zc-recipient-withdrawn-1440.png')})
   }finally{await recipientPage.close()}
   // A separately authenticated developer receives only the data-development component.
   const developerPage=await newEnglishPage(browser)
   try{
    await developerPage.context().addCookies([{name:fixtureCookie,value:developerMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
    await developerPage.setViewportSize({width:1440,height:900})
    await developerPage.route('https://workspace.test/**',route=>{
     const platform=new URL(route.request().url()).pathname==='/dataworks'?'DataWorks':'Flink'
     return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="zh"><head><style>body{font:15px system-ui;color:#17263b;padding:28px;margin:0;background:#f4f7fb}main{border:1px solid #cbd6e6;border-radius:12px;background:white;padding:24px}h1{font-size:22px;margin:0 0 12px}p{color:#5d6b7e}input{padding:10px;border:1px solid #9eacc0;border-radius:6px;width:280px}</style></head><body><main><h1>${platform} 承载测试夹具</h1><p>此页面仅验证跨源页面交互与标签生命周期，不是企业平台。</p><label>暂存输入 <input aria-label="暂存输入"></label></main></body></html>`})
    })
    // Use the real DSH native tool dispatcher with a live Agent. These calls
    // are deterministic fixture dispatch, not a model-selected turn or SSO.
    const agentPeer={signal:new AbortController().signal}
    const revokeAgentPeer=authority.bind(agentPeer,developer,expiresAt)
    const agentLease=authority.lease(agentPeer)!
    const developerItems=await authority.gateway.listProfessionalWork(agentLease.context)
    const metric=developerItems.status==='available'?developerItems.items.find(item=>item.componentId==='order_metric'):undefined
    const scope=metric&&professionalScope(metric)
    if(!scope)throw Error('Missing exact developer handoff')
    const handle=await scaffold.ctx.agents.create({sessionId:brandString<SessionId>('dataos-professional-fixture'),meta:{cwd:scaffold.workspaceCwd},setup:agentCtx=>scaffold.ctx.agentPresets.mount(agentCtx).then(()=>undefined)})
    onTestFinished(async()=>{professionalAgentService.releaseAgent(handle.agent);revokeAgentPeer();await handle.dispose()})
    const dispatch=async(name:string,args:object)=>{
     const result=await scaffold.ctx.tools.execute({agent:handle.agent,signal:new AbortController().signal,calls:[{type:'tool-call',id:brandString<ToolCallId>(randomUUID()),name,arguments:JSON.stringify(args)}]})
     return result.results[0]?.result
    }
    await handle.agent.whenIdle()
    expect(scaffold.ctx.tools.get('professional_context_read',handle.agent)).toBeUndefined()
    expect(scaffold.ctx.tools.get('professional_context_read')).toBeUndefined()
    expect((await dispatch('professional_context_read',{}))?.isError).toBe(true)
    await professionalAgentService.bindAgent(handle.agent,agentPeer,scope)
    expect(scaffold.ctx.tools.get('professional_context_read',handle.agent)).toBeDefined()
    expect(scaffold.ctx.tools.get('professional_context_read')).toBeUndefined()
    const contextResult=await dispatch('professional_context_read',{})
    expect(contextResult?.isError).toBe(false)
    if(typeof contextResult?.value!=='string')throw Error('Missing native professional read receipt')
    const receipt=JSON.parse(contextResult.value)
    expect(receipt).toMatchObject({reference:{...scope,authorized:false},item:{componentId:'order_metric'},authorized:false})
    expect(receipt.item).not.toHaveProperty('platformTargets')
    await developerPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
    const developerWork=developerPage.getByRole('region',{name:'专业交付工作'})
    await developerWork.getByRole('button',{name:/order_metric/u}).waitFor({timeout:30_000})
    await developerWork.getByRole('button',{name:/order_event_completeness/u}).waitFor({timeout:30_000})
    expect(await developerWork.getByText('order_dashboard',{exact:true}).count()).toBe(0)
    await developerWork.getByRole('button',{name:/order_metric/u}).click()
    const developerDesk=developerWork.getByRole('region',{name:'组件交付工作区'})
    const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
    // Review the package derived and persisted by the actual gateway.
    const developerReview=developerDesk.getByRole('region',{name:'研发核查',exact:true})
    await developerReview.getByRole('button',{name:'定位义务：订单到达时效不超过 5 分钟',exact:true}).waitFor()
    if(dir)await developerPage.screenshot({path:join(dir,'01zd0-developer-role-review-1440.png')})
    await developerWork.getByRole('button',{name:'聚焦工作区',exact:true}).click()
    const suggested=developerDesk.getByRole('button',{name:'AI 建议：定位契约义务',exact:true})
    const delegation=developerDesk.getByRole('region',{name:'AI 委托',exact:true})
    const submitReview=async(question:string)=>{
     await delegation.getByRole('button',{name:'委托 AI 核查',exact:true}).click()
     await delegation.getByLabel('核查问题').fill(question)
     await delegation.getByRole('button',{name:'发送只读委托',exact:true}).click()
     await delegation.getByText('AI 正在核查',{exact:true}).waitFor({timeout:20_000})
     await delegation.getByRole('button',{name:'停止核查',exact:true}).waitFor({timeout:20_000})
    }
    await submitReview('检查当前订单的时效义务')
    await expect.poll(()=>browserReviews.length).toBe(1)
    expect(browserReviews[0]!.question).toBe('检查当前订单的时效义务')
    expect(await suggested.count()).toBe(0)
    if(dir)await developerPage.screenshot({path:join(dir,'01zi2-professional-delegation-running-1440.png')})
    await delegation.getByRole('button',{name:'停止核查',exact:true}).click()
    await delegation.getByText('正在停止核查',{exact:true}).waitFor({timeout:20_000})
    expect(browserReviews[0]!.signal.aborted).toBe(true)
    expect(await delegation.getByRole('button',{name:'委托 AI 核查',exact:true}).isDisabled()).toBe(true)
    browserReviews[0]!.settle()
    await delegation.getByText('核查已停止',{exact:true}).waitFor({timeout:20_000})
    expect(await suggested.count()).toBe(0)
    if(dir)await developerPage.screenshot({path:join(dir,'01zi3-professional-delegation-stopped-1440.png')})
    await submitReview('重新核查订单时效义务')
    await expect.poll(()=>browserReviews.length).toBe(2)
    expect(browserReviews[1]!.requestId).not.toBe(browserReviews[0]!.requestId)
    expect(await suggested.count()).toBe(0)
    browserReviews[1]!.settle()
    await delegation.getByText('AI 已提出核查建议',{exact:true}).waitFor({timeout:20_000})
    await suggested.waitFor()
    if(dir)await developerPage.screenshot({path:join(dir,'01zi4-professional-delegation-advised-1440.png')})
    expect(await developerDesk.getByRole('tab',{name:/研发输入/u}).count()).toBe(0)
    await suggested.click()
    const formalInput=developerDesk.getByRole('region',{name:'正式研发输入',exact:true})
    await formalInput.getByRole('cell',{name:'order_id',exact:true}).waitFor({timeout:20_000})
    const developerObligation=formalInput.locator('details[data-obligation-id="order-lag-obligation"]')
    await expect.poll(()=>developerObligation.evaluate(el=>el.hasAttribute('open')&&el.ownerDocument.activeElement===el.querySelector('summary'))).toBe(true)
    await formalInput.getByText('fixture:order-lag-check',{exact:true}).waitFor()
    if(dir)await developerPage.screenshot({path:join(dir,'01zi-project-formal-input-1440.png')})
    if(dir)await developerPage.screenshot({path:join(dir,'01zi1-professional-ai-focus-1440.png')})
    // Revoke the advisory separately: current assignment and workspace stay intact.
    revokeAgentPeer()
    await suggested.waitFor({state:'detached',timeout:20_000})
    await delegation.waitFor({state:'detached',timeout:20_000})
    expect(scaffold.ctx.tools.get('professional_context_read',handle.agent)).toBeUndefined()
    expect((await dispatch('professional_context_read',{}))?.isError).toBe(true)
    await formalInput.getByRole('cell',{name:'order_id',exact:true}).waitFor()
    await developerDesk.getByRole('tab',{name:/研发输入/u}).locator('[data-dockkit-tab-close]').click()
    await developerDesk.getByRole('button',{name:'打开 DataWorks 测试入口',exact:true}).click()
    const dw=developerDesk.getByRole('region',{name:'DataWorks 测试入口',exact:true})
    const dwFrame=dw.frameLocator('iframe[data-sidebar-browser-frame="iframe"]')
    await dwFrame.getByRole('heading',{name:'DataWorks 承载测试夹具'}).waitFor({timeout:20_000})
    expect(await dw.locator('iframe').getAttribute('sandbox')).toBe('allow-scripts allow-forms')
    // Actual native AppFrame geometry, not CSS text or a simulated panel.
    await expect.poll(()=>developerPage.locator('[data-main-focus="true"]').count()).toBe(1)
    await expect.poll(async()=>{const box=await dw.locator('iframe').boundingBox();return !!box&&box.x<24&&box.y<210&&box.width>1300&&box.height>600&&box.y+box.height<=901}).toBe(true)
    expect(await developerPage.getByRole('navigation',{name:'DataOS 工作台'}).isVisible()).toBe(false)
    await dwFrame.getByRole('textbox',{name:'暂存输入'}).fill('draft stays with this tab')
    await developerDesk.getByRole('button',{name:'打开 DataWorks 测试入口',exact:true}).click()
    expect(await developerDesk.getByRole('tab',{name:/DataWorks · 研发/u}).count()).toBe(1)
    if(dir)await developerPage.screenshot({path:join(dir,'01zd-project-dataworks-1440.png')})
    await developerDesk.getByRole('button',{name:'打开 Flink 测试入口',exact:true}).click()
    const flink=developerDesk.getByRole('region',{name:'Flink 测试入口',exact:true})
    await flink.frameLocator('iframe[data-sidebar-browser-frame="iframe"]').getByRole('heading',{name:'Flink 承载测试夹具'}).waitFor({timeout:20_000})
    if(dir)await developerPage.screenshot({path:join(dir,'01ze-project-flink-1440.png')})
    await developerDesk.getByRole('tab',{name:/DataWorks · 研发/u}).click()
    expect(await dwFrame.getByRole('textbox',{name:'暂存输入'}).inputValue()).toBe('draft stays with this tab')
    // Exit and re-enter without unmounting the retained browser occurrence.
    await developerDesk.getByRole('button',{name:'退出沉浸',exact:true}).click()
    await expect.poll(()=>developerPage.locator('[data-main-focus="true"]').count()).toBe(0)
    await developerPage.getByRole('navigation',{name:'DataOS 工作台'}).waitFor()
    expect(await dwFrame.getByRole('textbox',{name:'暂存输入'}).inputValue()).toBe('draft stays with this tab')
    if(dir)await developerPage.screenshot({path:join(dir,'01zf-project-exit-immersive-1440.png')})
    // A second, independently handed-off metric has no platform grant.
    // Switch through the actual roster; the first native page remains attached,
    // hidden and isolated, then returns with the exact unsaved fixture input.
    await developerWork.getByRole('complementary',{name:'组件工作清单'}).locator('button[data-work-item]').filter({hasText:'order_event_completeness'}).click()
    await developerDesk.getByRole('heading',{name:'order_event_completeness',exact:true}).waitFor()
    expect(await developerDesk.getByRole('button',{name:/打开 (DataWorks|Flink)/u}).count()).toBe(0)
    expect(await developerPage.locator('iframe[data-sidebar-browser-frame="iframe"]').count()).toBe(2)
    expect(await developerPage.locator('iframe[data-sidebar-browser-frame="iframe"]:visible').count()).toBe(0)
    await developerDesk.getByRole('button',{name:'查看交接证据'}).click()
    await developerDesk.getByText('交接依据',{exact:true}).waitFor()
    if(dir)await developerPage.screenshot({path:join(dir,'01zf1-project-second-component-1440.png')})
    await developerWork.getByRole('button',{name:'切换已打开工作区 order_metric',exact:true}).click()
    await developerDesk.getByRole('heading',{name:'order_metric',exact:true}).waitFor()
    expect(await dwFrame.getByRole('textbox',{name:'暂存输入'}).inputValue()).toBe('draft stays with this tab')
    await developerWork.getByRole('button',{name:'关闭工作区 order_event_completeness',exact:true}).click()
    expect(await developerWork.getByRole('button',{name:'关闭工作区 order_event_completeness',exact:true}).count()).toBe(0)
    expect(await dwFrame.getByRole('textbox',{name:'暂存输入'}).inputValue()).toBe('draft stays with this tab')
    if(dir)await developerPage.screenshot({path:join(dir,'01zf2-project-return-component-1440.png')})
    await developerDesk.getByRole('button',{name:'打开 DataWorks 测试入口',exact:true}).click()
    await expect.poll(()=>developerPage.locator('[data-main-focus="true"]').count()).toBe(1)
    await developerDesk.getByRole('button',{name:'交付关系',exact:true}).click()
    const deliveryGraph=developerDesk.getByRole('region',{name:'交付关系画布',exact:true})
    await deliveryGraph.getByText('交付关系 · 非运行血缘',{exact:true}).waitFor({timeout:20_000})
    expect(await deliveryGraph.locator('.react-flow__node').count()).toBe(4)
    await deliveryGraph.locator('.react-flow__node').filter({hasText:'交付基线'}).click()
    await deliveryGraph.getByRole('button',{name:'定位交付对象',exact:true}).waitFor()
    if(dir)await developerPage.screenshot({path:join(dir,'01zg-project-delivery-graph-1440.png')})
    await deliveryGraph.getByRole('button',{name:'定位交付对象',exact:true}).click()
    await developerDesk.getByText('交接依据',{exact:true}).waitFor()
    await developerDesk.getByRole('button',{name:'打开 DataWorks 测试入口',exact:true}).click()
    expect(await dwFrame.getByRole('textbox',{name:'暂存输入'}).inputValue()).toBe('draft stays with this tab')
    // Explicitly close comparison evidence so the professional tool gets full width.
    await developerDesk.getByRole('tab',{name:/交接证据/u}).locator('[data-dockkit-tab-close]').click()
    await developerPage.setViewportSize({width:1280,height:720})
    await expect.poll(async()=>{const box=await dw.locator('iframe').boundingBox();return !!box&&box.x<24&&box.y<210&&box.width>1160&&box.y+box.height<=721}).toBe(true)
    if(dir)await developerPage.screenshot({path:join(dir,'01zh-project-dataworks-1280.png')})
    await developerPage.setViewportSize({width:1440,height:900})
    expect(await developerPage.locator('[data-conversation-scroll]:visible').count()).toBe(0)
    expect(await developerDesk.locator('iframe[data-sidebar-browser-frame="iframe"]').count()).toBe(2)
    // Full grant loss also releases the inactive managed pages, not just the
    // currently visible desk. No prior browser occurrence may survive.
    await developerDesk.getByRole('button',{name:'退出沉浸',exact:true}).click()
    await developerWork.getByRole('complementary',{name:'组件工作清单'}).locator('button[data-work-item]').filter({hasText:'order_event_completeness'}).click()
    await developerDesk.getByRole('heading',{name:'order_event_completeness',exact:true}).waitFor()
    expect(await developerPage.locator('iframe[data-sidebar-browser-frame="iframe"]').count()).toBe(2)
    expect(await developerPage.locator('iframe[data-sidebar-browser-frame="iframe"]:visible').count()).toBe(0)
    developerRevoked=true
    for(const dispose of developerBindings.values())dispose()
    developerBindings.clear()
    await developerWork.getByText('专业交付权限不可用。',{exact:true}).waitFor({timeout:20_000})
    expect(await developerDesk.count()).toBe(0)
    await expect.poll(()=>developerPage.locator('[data-main-focus="true"]').count()).toBe(0)
    expect(await developerPage.locator('iframe[data-sidebar-browser-frame="iframe"]').count()).toBe(0)
   }finally{await developerPage.close()}

   // Operations has its own authenticated recipient and role-specific workspace.
   // The test exercises contract checks and page carriage, not live incidents or MCP execution.
   const operatorPage=await newEnglishPage(browser)
   try{
    await operatorPage.context().addCookies([{name:fixtureCookie,value:operatorMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
    await operatorPage.setViewportSize({width:1440,height:900})
    await operatorPage.route('https://workspace.test/operations/**',route=>{
     const platform=new URL(route.request().url()).pathname.endsWith('/dataworks')?'DataWorks':'Flink'
     return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="zh"><head><style>body{font:15px system-ui;color:#17263b;padding:28px;margin:0;background:#f4f7fb}main{background:white;border:1px solid #cbd6e6;border-radius:12px;padding:24px}h1{font-size:22px;margin:0 0 12px}input{padding:10px;border:1px solid #9eacc0;border-radius:6px;width:280px}</style></head><body><main><h1>${platform} 运维承载测试夹具</h1><p>仅验证运维入口、标签状态及跨源承载；没有真实任务或告警。</p><label>调查暂存 <input aria-label="调查暂存"></label></main></body></html>`})
    })
    await operatorPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
    const opsWork=operatorPage.getByRole('region',{name:'专业交付工作'})
    await opsWork.getByRole('heading',{name:'运维交接',exact:true}).waitFor({timeout:30_000})
    await opsWork.getByRole('button',{name:/order_lag_alert/u}).waitFor()
    expect(await opsWork.getByRole('button',{name:/order_metric|order_dashboard/u}).count()).toBe(0)
    await opsWork.getByRole('button',{name:/order_lag_alert/u}).click()
    const opsDesk=opsWork.getByRole('region',{name:'组件交付工作区'})
    const readiness=opsDesk.getByRole('region',{name:'运行前核查',exact:true})
    await readiness.getByText('重复告警通知不产生重复派单',{exact:true}).waitFor()
    await readiness.getByText('fixture:alert-dedup-check',{exact:true}).waitFor()
    await readiness.getByText('通知内容和接收范围完成独立验收',{exact:true}).waitFor()
    await readiness.getByText('未接入运行观测',{exact:true}).waitFor()
    expect(await opsDesk.getByRole('button',{name:'研发输入',exact:true}).count()).toBe(0)
    expect(await opsDesk.getByRole('button',{name:/执行|恢复确认/u}).count()).toBe(0)
    await opsWork.getByRole('button',{name:'聚焦工作区',exact:true}).click()
    await expect.poll(()=>operatorPage.locator('[data-main-focus="true"]').count()).toBe(1)
    // Focus owns the full frame immediately, not after an empty-track transition.
    const initialBox=await opsDesk.boundingBox()
    expect(!!initialBox&&initialBox.x<24&&initialBox.width>1380).toBe(true)
    expect(await operatorPage.locator('[data-main-focus="true"][data-animating]').count()).toBe(0)
    const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(dir)await operatorPage.screenshot({path:join(dir,'01zk-ops-readiness-1440.png')})
    await readiness.getByRole('button',{name:'定位义务：重复告警通知不产生重复派单',exact:true}).click()
    const opsInput=opsDesk.getByRole('region',{name:'正式运维输入',exact:true})
    const located=opsInput.locator('summary').filter({hasText:'重复告警通知不产生重复派单'})
    await expect.poll(()=>located.evaluate(el=>el===document.activeElement&&el.parentElement instanceof HTMLDetailsElement&&el.parentElement.open)).toBe(true)
    await opsInput.getByText('fixture:alert-dedup-check',{exact:true}).waitFor()
    if(dir)await operatorPage.screenshot({path:join(dir,'01zl-ops-formal-input-1440.png')})
    await opsDesk.getByRole('tab',{name:/运维输入/u}).locator('[data-dockkit-tab-close]').click()
    await opsDesk.getByRole('button',{name:'打开 DataWorks 运维测试入口',exact:true}).click()
    const dw=opsDesk.getByRole('region',{name:'DataWorks 运维测试入口',exact:true})
    const dwFrame=dw.frameLocator('iframe[data-sidebar-browser-frame="iframe"]')
    await dwFrame.getByRole('heading',{name:'DataWorks 运维承载测试夹具'}).waitFor({timeout:20_000})
    await dwFrame.getByRole('textbox',{name:'调查暂存'}).fill('ops draft preserved')
    await expect.poll(async()=>{const box=await dw.locator('iframe').boundingBox();return !!box&&box.x<24&&box.y<210&&box.width>1300&&box.height>600}).toBe(true)
    if(dir)await operatorPage.screenshot({path:join(dir,'01zm-ops-dataworks-1440.png')})
    await opsDesk.getByRole('button',{name:'打开 Flink 运维测试入口',exact:true}).click()
    const flink=opsDesk.getByRole('region',{name:'Flink 运维测试入口',exact:true})
    await flink.frameLocator('iframe[data-sidebar-browser-frame="iframe"]').getByRole('heading',{name:'Flink 运维承载测试夹具'}).waitFor({timeout:20_000})
    expect(await flink.locator('iframe').getAttribute('sandbox')).toBe('allow-scripts allow-forms')
    // Titles remain readable even when the close control appears on the active chip.
    for(const name of [/DataWorks · 运维/u,/Flink · 运维/u]){
      const tab=opsDesk.getByRole('tab',{name})
      expect(await tab.evaluate(el=>{const title=el.querySelector<HTMLElement>('[data-dockkit-tab-title]'),close=el.querySelector<HTMLElement>('[data-dockkit-tab-close]');return !!title&&!!close&&getComputedStyle(title).maskImage==='none'&&title.scrollWidth<=title.clientWidth+1&&title.getBoundingClientRect().right<=close.getBoundingClientRect().left+1})).toBe(true)
    }
    if(dir)await operatorPage.screenshot({path:join(dir,'01zn-ops-flink-1440.png')})
    await opsDesk.getByRole('tab',{name:/DataWorks · 运维/u}).click()
    expect(await dwFrame.getByRole('textbox',{name:'调查暂存'}).inputValue()).toBe('ops draft preserved')
    await opsDesk.getByRole('button',{name:'运行前核查',exact:true}).click()
    await readiness.getByText('未接入运行观测',{exact:true}).waitFor()
    await operatorPage.setViewportSize({width:1280,height:720})
    await expect.poll(async()=>readiness.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
    if(dir)await operatorPage.screenshot({path:join(dir,'01zo-ops-readiness-1280.png')})
    await opsDesk.getByRole('button',{name:'打开 DataWorks 运维测试入口',exact:true}).click()
    expect(await dwFrame.getByRole('textbox',{name:'调查暂存'}).inputValue()).toBe('ops draft preserved')
    operatorRevoked=true
    for(const dispose of operatorBindings.values())dispose()
    operatorBindings.clear()
    await opsWork.getByText('专业交付权限不可用。',{exact:true}).waitFor({timeout:20_000})
    expect(await opsDesk.count()).toBe(0)
    expect(await operatorPage.locator('iframe[data-sidebar-browser-frame="iframe"]').count()).toBe(0)
    await expect.poll(()=>operatorPage.locator('[data-main-focus="true"]').count()).toBe(0)
    if(dir)await operatorPage.screenshot({path:join(dir,'01zp-ops-revoked-1280.png')})
   }finally{await operatorPage.close()}


   await page.setViewportSize({width:1280,height:720})
   await expect.poll(async()=>journey.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
   await capture('01u-unbound-order-delivery-1280')
   await page.setViewportSize({width:1440,height:900})
   const evidenceToggle=journey.getByRole('button',{name:'查看交付证据'})
   await evidenceToggle.click()
   expect(await journey.getByText('order_dashboard',{exact:true}).count()).toBe(0)
   await evidenceToggle.click()
   await journey.getByText('order_dashboard',{exact:true}).waitFor()
   await journey.getByRole('button',{name:'打开证据对照工作区',exact:true}).click()
   const desk=journey.getByRole('region',{name:'交付证据对照工作区'})
   await desk.getByRole('tab',{name:/组件交接/u}).waitFor()
   await desk.getByRole('button',{name:'并排对照',exact:true}).click({timeout:20_000})
   await expect.poll(async()=>desk.locator('[data-dockkit-pane]:visible').count()).toBe(2)
   await desk.getByText('order_dashboard',{exact:true}).waitFor()
   await desk.getByRole('region',{name:'消费验收记录'}).waitFor()
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await desk.getByRole('button',{name:'定位验收轮次 r'+verification.revision,exact:true}).click()
   await expect.poll(()=>desk.getByRole('article',{name:'验收轮次 r'+verification.revision,exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
   await capture('01v-domain-dock-evidence-1440')
   await desk.getByRole('button',{name:'定位受影响组件 order_dashboard',exact:true}).click()
   await expect.poll(()=>desk.getByRole('article',{name:'组件 order_dashboard',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
   await capture('01v2-domain-governance-repair-focus-1440')
   await desk.getByRole('button',{name:'定位组件 order_metric 最近可见验收检查 r'+verification.revision+' · 通过',exact:true}).click()
   const dockMetricCheck=desk.getByRole('listitem',{name:'验收轮次 r'+verification.revision+' · 组件 order_metric',exact:true})
   await expect.poll(()=>dockMetricCheck.evaluate(el=>el.closest('details')?.open===true&&el.ownerDocument.activeElement===el)).toBe(true)
   await capture('01v3-domain-governance-component-check-focus-1440')
   await dockMetricCheck.getByRole('button',{name:'定位组件 order_metric 的交接记录',exact:true}).click()
   await expect.poll(()=>desk.getByRole('article',{name:'组件 order_metric',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
   await journey.getByRole('button',{name:/消费验收：.*查看证据/u}).click()
   await expect.poll(()=>desk.getByRole('region',{name:'消费验收记录',exact:true}).evaluate(el=>el.ownerDocument.activeElement===el)).toBe(true)
   expect(await desk.locator('[data-dockkit-pane]:visible').count()).toBe(2)
   const checkTab=desk.getByRole('tab',{name:/消费验收/u})
   await checkTab.click({button:'right'})
   await page.getByRole('menuitem',{name:'浮动此证据',exact:true}).click()
   await desk.locator('[data-dockkit-float]:visible').waitFor()
   await expect.poll(async()=>{const floating=await desk.locator('[data-dockkit-float]:visible').boundingBox(),body=await desk.boundingBox();return !!floating&&!!body&&floating.x>=body.x-2}).toBe(true)
   await capture('01w-domain-dock-float-1440')
   await desk.getByRole('button',{name:'停靠证据窗',exact:true}).click()
   await expect.poll(async()=>desk.locator('[data-dockkit-float]:visible').count()).toBe(0)
   await desk.getByRole('button',{name:'打开消费验收',exact:true}).click()
   await desk.getByRole('tab',{name:/消费验收/u}).locator('[data-dockkit-tab-close]').click()
   expect(await desk.getByRole('tab',{name:/消费验收/u}).count()).toBe(0)
   await desk.getByRole('button',{name:'打开消费验收',exact:true}).click()
   await desk.getByRole('tab',{name:/消费验收/u}).waitFor()
   await desk.getByRole('button',{name:'打开消费验收',exact:true}).click()
   expect(await desk.getByRole('tab',{name:/消费验收/u}).count()).toBe(1)
   await journey.getByRole('button',{name:'返回证据摘要',exact:true}).click()
   expect(await desk.count()).toBe(0)
   await journey.getByText('order_dashboard',{exact:true}).waitFor()

   await orderAnalysis.getByRole('button',{name:'返回工作清单',exact:true}).click()
   await work.getByText('订单实时链路需求',{exact:true}).waitFor({timeout:20_000})

   // Bind a separate native session after proving the entire unbound domain path.
   // The counterexample belongs to the order demand, never the renewal conversation.
   const orderSession=(await scaffold.ctx.sessionController.create({sessionId:brandString<SessionId>('session-d4421b66-252e-44c0-80ed-6e320abeba25'),cwd:scaffold.workspaceCwd})).sessionId
   await workspace.attachSession(orderSession)
   await scaffold.ctx.sessionController.rename({sessionId:orderSession,title:'订单验收修复协作'})
   await gateway.bindDemandSession(bp,{demandId:'v5-order-freshness',sessionId:orderSession})
   expect(await gateway.listAssignedWork(bp)).toMatchObject({status:'available',items:expect.arrayContaining([expect.objectContaining({demandId:'v5-order-freshness',projectId:'second-project',sessionId:orderSession})])})
   await work.getByRole('button',{name:'刷新工作',exact:true}).click()
   const boundOrder=work.getByRole('article').filter({has:page.getByText('订单实时链路需求',{exact:true})})
   // The native Session remains blank; no historical attention item is required.
   await boundOrder.getByRole('button',{name:'继续工作',exact:true}).waitFor({timeout:20_000})
   await boundOrder.getByRole('button',{name:'查看需求调查',exact:true}).click()
   await orderAnalysis.getByRole('button',{name:'进入 AI 协作',exact:true}).click({timeout:20_000})
   const repairCollaboration=page.getByRole('region',{name:'AI 协作工作台'})
   await repairCollaboration.getByText('订单实时链路需求',{exact:true}).waitFor({timeout:20_000})
   await repairCollaboration.getByRole('button',{name:'引用修复对象 order_dashboard 到 AI',exact:true}).click({timeout:20_000})
   const repairQuote=repairCollaboration.locator('[data-composer-quote] [data-quote-preview-text]')
   await expect.poll(()=>repairQuote.textContent()).toContain('修复对象 · r'+verification.revision)
   await expect.poll(()=>repairQuote.textContent()).toContain('order_dashboard')
   const prep=repairCollaboration.getByRole('region',{name:'AI 委托准备'})
   await prep.waitFor()
   expect(await repairCollaboration.getByText('Into the Unknown',{exact:true}).count()).toBe(0)
   expect(await prep.getByText('执行环境',{exact:true}).count()).toBe(1)
   expect(await repairQuote.textContent()).not.toContain('DataOSGovernanceReference')
   await expect.poll(()=>repairQuote.getByText('order_dashboard · 待修复',{exact:true}).evaluate(el=>!!el.parentElement&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right+1)).toBe(true)
   expect(await repairCollaboration.getAttribute('data-dataos-collaboration-mode')).toBe('split')
   expect(await repairCollaboration.getByText('已将治理证据加入当前 AI 会话草稿；尚未发送。',{exact:true}).count()).toBe(1)
   await capture('01w2-governance-repair-ai-draft-1440')
   await repairCollaboration.getByRole('button',{name:'专注 AI 执行',exact:true}).click()
   await expect.poll(()=>repairQuote.textContent()).toContain('order_dashboard')
   await prep.waitFor()
   expect(await prep.getByText('委托 AI',{exact:true}).isVisible()).toBe(true)
   expect(await repairCollaboration.getByText('Into the Unknown',{exact:true}).count()).toBe(0)
   await capture('01w3-governance-repair-ai-focus-1440')
   await repairCollaboration.getByRole('button',{name:'返回需求工作区',exact:true}).click()
   await orderAnalysis.getByRole('button',{name:'返回工作清单',exact:true}).click()
   await work.getByText('订单实时链路需求',{exact:true}).waitFor({timeout:20_000})

   await work.getByRole('button',{name:'所有项目',exact:true}).click()
   await work.getByRole('button',{name:'进入项目 local-project',exact:true}).click()
   await work.getByText('V5 月度续约率需求',{exact:true}).waitFor()
   expect(await work.getByText('订单实时链路需求',{exact:true}).count()).toBe(0)
   await work.getByRole('button',{name:'查看需求调查',exact:true}).click()
   await work.getByRole('region',{name:'需求分析工作区'}).getByText('月度客户续约业务目标',{exact:true}).waitFor({timeout:20_000})
   await work.getByRole('button',{name:'返回工作清单',exact:true}).click()
   await work.getByText('V5 月度续约率需求',{exact:true}).waitFor({timeout:20_000})
   expect(await work.getByText('订单实时链路需求',{exact:true}).count()).toBe(0)
   await capture('01r-return-project-1440')
   await launcher.click()
   await work.getByText('V5 月度续约率需求',{exact:true}).waitFor({timeout:20_000})
   // Both authorized demands remain independently investigable. Scope the action
   // by the exact intended work card, not by button order or the Agent binding.
   expect(await work.getByRole('button',{name:'查看需求调查',exact:true}).count()).toBe(2)
   const renewalCard=work.getByRole('article').filter({has:page.getByText('V5 月度续约率需求',{exact:true})})
   await renewalCard.getByRole('button',{name:'查看需求调查',exact:true}).click()
   const analysisHome=work.getByRole('region',{name:'需求分析工作区'})
   await analysisHome.getByText('月度客户续约业务目标',{exact:true}).waitFor({timeout:20_000})
   await analysisHome.getByText('客户与合同统计粒度如何对齐？',{exact:true}).waitFor()
   await analysisHome.getByText('Agent 状态不可用',{exact:true}).waitFor()
   await analysisHome.getByText('无待恢复事件',{exact:true}).waitFor()
   expect(await page.locator('[data-dataos-carrier="investigation"]').count()).toBe(1)
   expect(await work.getByRole('button',{name:'查看需求调查',exact:true}).count()).toBe(0)
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await capture('01c-native-demand-analysis-home')
   const resumeAnalysis=analysisHome.getByRole('button',{name:'进入 AI 协作'})
   // At the 1440x900 baseline, the selected investigation's primary action
   // must be usable before scrolling the list or the details.
   await expect.poll(async()=>{const r=await resumeAnalysis.boundingBox(),v=page.viewportSize();return !!r&&!!v&&r.y>=0&&r.y+r.height<=v.height&&r.x>=0&&r.x+r.width<=v.width},{timeout:20_000}).toBe(true)
   await capture('01c2-native-demand-analysis-home-action')
   // Independent project Contract Studio: select the real authorized published port,
   // inspect structured fields, recover an existing candidate and guard dirty exit.
   await analysisHome.getByRole('button',{name:'查看可复用契约',exact:true}).click()
   const projectStudio=work.getByRole('region',{name:'项目契约工作区'})
   await projectStudio.waitFor({timeout:20_000})
   await projectStudio.getByRole('button').filter({hasText:'monthly'}).click()
   const projectContract=projectStudio.getByRole('region',{name:'授权端口契约'})
   await projectContract.waitFor({timeout:20_000})
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await capture('01x-project-contract-studio-1440')
   // Workbench-owned DockKit: explicit comparison has room, and the single
   // contract editor survives tab selection, float and close of other tools.
   await projectStudio.getByRole('button',{name:'隐藏契约目录',exact:true}).click()
   const studioDock=projectStudio.getByRole('region',{name:'契约工具工作区'})
   await expect.poll(async()=>Math.round((await studioDock.boundingBox())?.width??0)).toBeGreaterThan(850)
   await studioDock.getByRole('button',{name:'并排查看关系',exact:true}).click()
   await expect.poll(()=>studioDock.locator('[data-dockkit-pane]:visible').count()).toBe(2)
   const studioRelations=studioDock.getByRole('region',{name:'已发布声明关系'})
   const studioGraph=studioRelations.getByRole('region',{name:'声明关系画布'})
   const studioFieldNode=studioGraph.locator('.react-flow__node').filter({hasText:'renewal / account_id'})
   await studioFieldNode.click()
   await studioGraph.getByRole('button',{name:'阅读选中对象',exact:true}).click()
   await expect.poll(()=>studioGraph.getAttribute('data-dataos-relation-viewport')).toBe('object')
   await expect.poll(async()=>Math.round((await studioFieldNode.boundingBox())?.width??0)).toBeGreaterThan(180)
   await studioGraph.getByRole('button',{name:'定位契约字段',exact:true}).click()
   await projectContract.getByRole('button',{name:'查看目标字段',exact:true}).click()
   await expect.poll(()=>projectContract.getByRole('button',{name:'定位字段 account_id',exact:true}).getAttribute('aria-pressed')).toBe('true')
   await capture('01y-project-contract-field-relations-1440')
   await studioGraph.getByRole('button',{name:'适应画布',exact:true}).click()
   await expect.poll(()=>studioGraph.getAttribute('data-dataos-relation-viewport')).toBe('overview')
   await projectContract.getByRole('button',{name:'版本演进',exact:true}).click()
   await projectContract.getByRole('button',{name:'恢复并审阅',exact:true}).click({timeout:20_000})
   await expect.poll(async()=>nativeDocumentHash(JSON.parse(await projectContract.getByLabel('候选 JSON').inputValue())),{timeout:20_000}).toBe(candidateHash)
   const projectDraft=projectContract.getByLabel('候选 JSON')
   await projectDraft.fill(JSON.stringify({...JSON.parse(await projectDraft.inputValue()),description:{purpose:'unsaved project edit'}}))
   await projectContract.getByText('未保存候选修改',{exact:true}).first().waitFor()
   const unsavedProject=await projectDraft.inputValue()
   await studioDock.getByRole('button',{name:'并排查看证据',exact:true}).click()
   const studioEvidence=studioDock.getByRole('region',{name:'履约验证',exact:true})
   await studioEvidence.getByText('尚无当前候选校验证据',{exact:true}).waitFor()
   expect(await projectDraft.inputValue()).toBe(unsavedProject)
   await capture('01z-project-contract-evidence-dirty-1440')
   await studioDock.getByRole('button',{name:'浮动关系',exact:true}).click()
   const studioFloat=studioDock.locator('[data-dockkit-float]:visible').filter({has:page.getByRole('region',{name:'已发布声明关系'})})
   await studioFloat.waitFor()
   expect(await projectDraft.inputValue()).toBe(unsavedProject)
   await capture('01za-project-contract-float-dirty-1440')
   await studioFloat.locator('[data-dockkit-float-dock]').click()
   await expect.poll(()=>studioDock.locator('[data-dockkit-float]:visible').count()).toBe(0)
   // Focus a different tool, then editor; the draft body must not remount.
   await studioDock.getByRole('button',{name:'契约编辑',exact:true}).click()
   expect(await projectDraft.inputValue()).toBe(unsavedProject)
   await studioDock.getByRole('button',{name:'并排查看关系',exact:true}).click()
   await studioDock.getByRole('tab',{name:/声明关系/u}).locator('[data-dockkit-tab-close]').click()
   expect(await projectDraft.inputValue()).toBe(unsavedProject)
   await studioDock.getByRole('button',{name:'并排查看关系',exact:true}).click()
   await studioRelations.waitFor()
   expect(await projectDraft.inputValue()).toBe(unsavedProject)
   page.once('dialog',dialog=>dialog.dismiss())
   await projectStudio.getByRole('button',{name:'返回需求调查',exact:true}).click()
   expect(await projectDraft.inputValue()).toContain('unsaved project edit')
   page.once('dialog',dialog=>dialog.accept())
   await projectStudio.getByRole('button',{name:'返回需求调查',exact:true}).click()
   await analysisHome.getByText('月度客户续约业务目标',{exact:true}).waitFor()
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await resumeAnalysis.click()
   // This is the actual Session main shell, not a second demo surface.
   const collaboration=page.getByRole('region',{name:'AI 协作工作台'})
   await collaboration.waitFor({timeout:30_000})
   await collaboration.getByText('月度客户续约业务目标',{exact:true}).waitFor({timeout:20_000})
   expect(await collaboration.getAttribute('data-dataos-collaboration-mode')).toBe('domain')
   expect(await collaboration.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   expect(await page.locator('[data-conversation-scroll]').count()).toBe(1)
   await capture('01d-native-demand-analysis-session')
   await collaboration.getByRole('button',{name:'返回需求工作区',exact:true}).click()
   await analysisHome.getByText('月度客户续约业务目标',{exact:true}).waitFor({timeout:20_000})
   expect(await work.getByText('订单实时链路需求',{exact:true}).count()).toBe(0)
   expect(await page.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await capture('01f-ai-return-work-1440')
   await resumeAnalysis.click()
   const analysisTab=collaboration.getByRole('region',{name:'需求分析工作区'})
   await analysisTab.getByText('客户与合同统计粒度如何对齐？',{exact:true}).waitFor({timeout:20_000})
   await analysisTab.getByText('Agent 状态不可用',{exact:true}).waitFor()
   await analysisTab.getByText('无待恢复事件',{exact:true}).waitFor()
   const issueQuote=analysisTab.getByRole('button',{name:'引用此问题到 AI 会话'})
   await issueQuote.click()
   await analysisTab.getByText('已将调查引用加入当前 AI 会话草稿；尚未发送。',{exact:true}).waitFor({timeout:20_000})
   await collaboration.locator('[data-conversation-scroll]').waitFor({state:'visible'})
   expect(await collaboration.getAttribute('data-dataos-collaboration-mode')).toBe('split')
   await collaboration.locator('[data-composer-quote]').waitFor({state:'visible',timeout:20_000})
   const quotePreview=collaboration.locator('[data-composer-quote] [data-quote-preview-text]')
   await expect.poll(()=>quotePreview.textContent()).toContain('问题 · r')
   await expect.poll(()=>quotePreview.textContent()).toContain('客户与合同统计粒度如何对齐？')
   expect(await quotePreview.textContent()).not.toContain('DataOSAnalysisReference')
   await expect.poll(()=>collaboration.locator('[data-dataos-execution-pane] [aria-label^="当前项目 "]').count()).toBe(0)

   const domainPane=collaboration.locator('[data-dataos-domain-pane]')
   const executionPane=collaboration.locator('[data-dataos-execution-pane]')
   await expect.poll(async()=>{const d=await domainPane.boundingBox(),e=await executionPane.boundingBox();return !!d&&!!e&&d.width>e.width&&d.x+d.width<=e.x+2},{timeout:20_000}).toBe(true)
   await capture('01e-native-demand-analysis-quoted')
   const baselineViewport=page.viewportSize()
   try{
    await page.setViewportSize({width:1280,height:900})
    await expect.poll(async()=>{const d=await domainPane.boundingBox(),e=await executionPane.boundingBox();return !!d&&!!e&&d.width>300&&e.width>=315&&e.x+e.width<=1282},{timeout:20_000}).toBe(true)
    await capture('01e2-collaboration-split-1280')
   }finally{if(baselineViewport)await page.setViewportSize(baselineViewport)}
   await collaboration.getByRole('button',{name:'调查工作台',exact:true}).click()
   expect(await collaboration.locator('[data-conversation-scroll]:visible').count()).toBe(0)
   await collaboration.getByRole('button',{name:'专注 AI 执行',exact:true}).click()
   expect(await collaboration.getAttribute('data-dataos-collaboration-mode')).toBe('execution')
   await collaboration.locator('[data-composer-quote]').waitFor({state:'visible',timeout:20_000})
   await expect.poll(()=>collaboration.locator('[data-composer-quote] [data-quote-preview-text]').textContent()).toContain('客户与合同统计粒度如何对齐？')
   await collaboration.getByRole('button',{name:'返回需求工作区',exact:true}).waitFor({state:'visible'})
   await capture('01e3-collaboration-execution-1440')
   // Native settled Turns fold their process by default. Exercise the actual
   // native disclosure path, with the same resident draft and original tools.
   const recordedCall=page.locator('[data-chat-call-id="'+recordedCallId+'"]')
   await recordedCall.waitFor({state:'attached',timeout:30_000})
   await expandOwningTurnProcess(page,recordedCall)
   const investigation=recordedCall.getByRole('region',{name:'数据产品调查结果'})
   await investigation.getByRole('button',{name:'核查质量规则'}).click({timeout:30_000})
   await capture('01b-investigation-1440')
   const contract=page.getByRole('region',{name:'授权端口契约'})
   await contract.getByText('V5 月度续约率需求',{exact:true}).waitFor({timeout:30_000})
   await expect.poll(()=>contract.getByRole('button',{name:'质量规则',exact:true}).getAttribute('aria-pressed'),{timeout:20_000}).toBe('true')
   await capture('01a-direct-quality-1440')
   await contract.getByRole('button',{name:'版本演进',exact:true}).click()
   await contract.getByRole('button',{name:'恢复并审阅',exact:true}).click({timeout:30_000})
   await expect.poll(async()=>{const raw=await contract.getByLabel('候选 JSON').inputValue();return nativeDocumentHash(JSON.parse(raw))},{timeout:20_000}).toBe(candidateHash)
   await contract.getByRole('status').filter({hasText:'已保存项目候选'}).waitFor({timeout:20_000})
   const editor=contract.getByLabel('候选 JSON')
   const original=await editor.inputValue()
   await editor.fill(JSON.stringify({...JSON.parse(original),description:{purpose:'unsaved local edit'}}))
   await contract.getByText('未保存候选修改',{exact:true}).first().waitFor()
   expect(await contract.getByRole('button',{name:'恢复并审阅'}).isDisabled()).toBe(true)
   const unsaved=await editor.inputValue()
   await contract.getByRole('button',{name:'沉浸工作区',exact:true}).click()
   await contract.getByRole('button',{name:'返回 AI 协作',exact:true}).waitFor({timeout:20_000})
   await expect.poll(async()=>Math.round((await contract.boundingBox())?.width??0),{timeout:20_000}).toBeGreaterThan(1000)
   expect(await editor.inputValue()).toBe(unsaved)
   await capture('02c-native-immersive-dirty-1440')
   await contract.getByRole('button',{name:'返回 AI 协作',exact:true}).click()
   await contract.getByRole('button',{name:'沉浸工作区',exact:true}).waitFor({timeout:20_000})
   expect(await editor.inputValue()).toBe(unsaved)
   // Use the shipped DockKit surface and explicit float destination, not DOM-injected panes.
   const float=page.locator('[data-sidebar-right-session]:not([hidden]) [data-dockkit-float]').filter({has:page.getByRole('region',{name:'已发布声明关系'})})
   await contract.getByRole('button',{name:'浮动查看关系',exact:true}).click()
   const floatCanvas=float.getByRole('region',{name:'声明关系画布'})
   await floatCanvas.waitFor({timeout:20_000})
   // A default small float must offer real canvas area and a reachable control,
   // not merely an attached graph under overflowing zero-height flex boxes.
   await expect.poll(async()=>Math.round((await floatCanvas.locator('.react-flow').boundingBox())?.height??0)).toBeGreaterThanOrEqual(280)
   // Check the actual clipped viewport, not just the graph's intrinsic box.
   await expect.poll(()=>floatCanvas.locator('.react-flow').evaluate(el=>{
    const graph=el.getBoundingClientRect(),host=el.closest('[data-dockkit-float]')?.getBoundingClientRect()
    return host?Math.max(0,Math.min(graph.bottom,host.bottom)-Math.max(graph.top,host.top)):0
   }),{timeout:20_000}).toBeGreaterThanOrEqual(80)
   await expect.poll(()=>floatCanvas.getAttribute('data-dataos-relation-direction')).toBe('DOWN')
   await capture('02a-native-float-dirty-1440')
   await floatCanvas.getByRole('button',{name:'适应画布',exact:true}).click()
   expect(await editor.inputValue()).toBe(unsaved)
   const grip=await float.locator('[data-dockkit-float-resize]').boundingBox()
   if(!grip)throw Error('Native float resize handle missing')
   await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2)
   await page.mouse.down();await page.mouse.move(grip.x+grip.width/2+320,grip.y+grip.height/2+300,{steps:12});await page.mouse.up()
   await expect.poll(()=>floatCanvas.getAttribute('data-dataos-relation-direction'),{timeout:20_000}).toBe('RIGHT')
   await floatCanvas.getByRole('button',{name:'适应画布',exact:true}).click()
   await capture('02b-native-float-resized-1440')
   expect(await editor.inputValue()).toBe(unsaved)
   await float.locator('[data-dockkit-float-dock]').click()
   await expect.poll(()=>float.count(),{timeout:20_000}).toBe(0)
   // The tool card reveals the same contract occurrence; the unsaved editor survives.
   await investigation.getByRole('button',{name:'打开契约工作区'}).click()
   await contract.getByRole('button',{name:'查看建议位置'}).waitFor()
   expect(await editor.inputValue()).toBe(unsaved)
   await contract.getByRole('button',{name:'恢复已保存版本'}).click()
   await expect.poll(async()=>nativeDocumentHash(JSON.parse(await editor.inputValue()))).toBe(candidateHash)
   await contract.getByRole('status').filter({hasText:'已保存项目候选'}).waitFor()
   await capture('02-recovered-contract-1440')
   await contract.getByRole('button',{name:'关系与影响',exact:true}).click()
   await contract.getByRole('region',{name:'声明关系画布'}).waitFor({timeout:20_000})
   await capture('03-relations-1440')
   // At ample width the explicit adjacent action must use actual DockKit panes.
   // Fullscreen is the native room policy; no parallel layout store.
   await page.setViewportSize({width:1920,height:1080})
   const column=page.locator('[data-rightbar-col]')
   await contract.getByRole('button',{name:'沉浸工作区',exact:true}).click()
   await contract.getByRole('button',{name:'返回 AI 协作',exact:true}).waitFor({timeout:20_000})
   await contract.getByRole('button',{name:'浮动查看关系',exact:true}).click()
   await float.getByRole('region',{name:'声明关系画布'}).waitFor({timeout:20_000})
   // Closing only the relation occurrence leaves the contract draft untouched.
   await float.locator('[data-dockkit-float-close]').click()
   await expect.poll(()=>float.count(),{timeout:20_000}).toBe(0)
   await contract.getByRole('button',{name:'并排查看关系',exact:true}).click()
   await expect.poll(()=>column.locator('[data-dockkit-pane][data-dockkit-column="1"]:visible').count(),{timeout:20_000}).toBeGreaterThan(0)
   const adjacent=column.locator('[data-dockkit-pane][data-dockkit-column="1"]').getByRole('region',{name:'已发布声明关系'})
   await adjacent.waitFor({timeout:20_000})
   await expect.poll(()=>contract.getByRole('button',{name:'结构与语义',exact:true}).getAttribute('aria-pressed'),{timeout:20_000}).toBe('true')
   expect(await contract.getByRole('region',{name:'声明关系画布'}).count()).toBe(0)
   await capture('03a-native-adjacent-1920')
   const actualGraph=adjacent.getByRole('region',{name:'声明关系画布'})
   await expect.poll(()=>actualGraph.locator('.react-flow__node').count(),{timeout:20_000}).toBe(5)
   await actualGraph.locator('.react-flow__node').filter({hasText:'renewal / account_id'}).click()
   await actualGraph.getByRole('button',{name:'仅当前声明路径'}).click()
   await expect.poll(()=>actualGraph.locator('.react-flow__node').count(),{timeout:20_000}).toBe(4)
   await actualGraph.getByRole('button',{name:'定位契约字段'}).click()
   const fieldSuggestion=contract.getByRole('button',{name:'查看目标字段'})
   await fieldSuggestion.waitFor({timeout:20_000});await fieldSuggestion.click()
   await expect.poll(()=>contract.getByRole('button',{name:'定位字段 account_id'}).getAttribute('aria-pressed'),{timeout:20_000}).toBe('true')
   await capture('03c-native-path-field-focus-1920')
   await actualGraph.getByRole('button',{name:'显示全部声明'}).click()
   await expect.poll(()=>actualGraph.locator('.react-flow__node').count(),{timeout:20_000}).toBe(5)
   // Manual external platform launch uses the shipped Browser plugin and its sandbox.
   await contract.getByRole('button',{name:'打开专业平台',exact:true}).click()
   await contract.getByRole('button',{name:'Flink',exact:true}).click()
   await contract.getByLabel('Flink 控制台地址').fill('https://browser.test/dataos-console')
   await contract.getByRole('button',{name:'在原生浏览器中打开',exact:true}).click()
   const browserFrame=column.locator('[data-sidebar-browser-frame]:visible')
   await browserFrame.waitFor({timeout:20_000})
   expect(await browserFrame.getAttribute('sandbox')).toBe('allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox')
   await browserFrame.contentFrame().getByRole('heading',{name:'DataOS isolated professional console'}).waitFor({timeout:20_000})
   await capture('03b-native-browser-1920')
   await column.locator('[data-sidebar-right-mode="push"]').click()
   await investigation.getByRole('button',{name:'打开契约工作区'}).click()
   await contract.waitFor({timeout:20_000})
   for(const [width,height] of [[1366,768],[1920,1080]] as const){
    await page.setViewportSize({width,height})
    await capture('04-relations-'+width)
   }
   // Independent, real SQLite-backed receipt fixture. A closed native history
   // tests the registered tool rendering slot; it is not a claim that the LLM
   // executed this call. The exact receipt is cross-checked by the real scoped
   // reader immediately after native Session binding, before any browser opens.
   const receiptDemand='v5-order-governance-receipt'
   const receiptFormal=orderFormalFixture(bp.tenantId,receiptDemand)
   const receiptCommand=(suffix:string)=>({demandId:receiptDemand,commandId:'receipt-'+suffix,idempotencyKey:'receipt-'+suffix})
   await gateway.submitDemand(business,{...receiptCommand('submit'),projectId:'second-project',title:'订单治理证据回执',intake:{message:'订单时效治理回执',sourceRefs:[],attachments:[]}})
   await gateway.advanceDemand(bp,{...receiptCommand('claim'),expectedRevision:1,next:'ANALYZING'})
   const receiptIntent=await gateway.saveIntentDraft(bp,{...receiptCommand('intent'),expectedRevision:2,intent:{goal:'监控订单数据到达时效',consumptionRequirements:[{scenario:'实时经营看板'}]}})
   let receiptRevision=3
   for(const artifact of receiptFormal.documents)await gateway.saveDomainArtifact(bp,{...receiptCommand('artifact-'+artifact.kind),expectedRevision:receiptRevision++,kind:artifact.kind,document:artifact.document})
   await gateway.saveAgreementDraft(bp,{...receiptCommand('draft'),expectedRevision:receiptRevision++,intentRevision:1,intentHash:receiptIntent.contentHash,components:receiptFormal.components,formalAgreement:receiptFormal.agreement})
   await gateway.advanceDemand(bp,{...receiptCommand('review'),expectedRevision:receiptRevision++,next:'READY_FOR_REVIEW'})
   const receiptReady=await gateway.prepareAgreementBaseline(bp,{demandId:receiptDemand,draftRevision:1})
   const receiptBaseline=await gateway.baselineAgreement(bp,{...receiptCommand('baseline'),expectedRevision:receiptRevision++,draftRevision:1,subjectHash:receiptReady.subjectHash})
   for(const componentId of ['order_metric','order_dashboard','order_lag_alert'])await gateway.handoffComponent(bp,{...receiptCommand('handoff-'+componentId),expectedRevision:receiptRevision++,agreementHash:receiptBaseline.contentHash,componentId})
   const receiptCheck=await gateway.recordConsumptionVerification(bp,{...receiptCommand('verify'),expectedRevision:receiptRevision++,agreementHash:receiptBaseline.contentHash})
   await gateway.invalidateComponents(bp,{...receiptCommand('invalidate'),expectedRevision:receiptRevision++,agreementHash:receiptBaseline.contentHash,verificationRevision:receiptCheck.revision})
   const receiptSignal=new AbortController().signal
   const actual=await readAnalysisFrame(gateway,bp,{projectId:'second-project',demandId:receiptDemand},receiptSignal)
   if(actual.status!=='available'||!actual.analysis||!actual.items[0]||actual.items[0].sessionId!==null)throw Error('Missing unbound receipt evidence')
   const plannedSession='session-e4421b66-252e-44c0-80ed-6e320abeba25'
   const projectedWork={...actual.items[0],sessionId:plannedSession}
   const projectedAnalysis={...actual.analysis,sessionId:plannedSession}
   const ref=governanceReference(projectedWork,projectedAnalysis,plannedSession,{kind:'repair',verificationRevision:receiptCheck.revision,componentId:'order_dashboard'})
   if(!ref)throw Error('Missing exact fixture reference')
   const projectedReceipt=resolveGovernanceReference(projectedWork,projectedAnalysis,ref)
   if(!projectedReceipt)throw Error('Missing persisted fixture receipt')
   const receiptHistory=governanceHistory(await readFile(fileURLToPath(new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl',import.meta.url)),'utf8'),JSON.stringify({demandId:receiptDemand,referenceJson:JSON.stringify(ref)}),JSON.stringify(projectedReceipt))
   const receiptCallId=receiptHistory.trim().split('\n').map(line=>JSON.parse(line)).find(row=>row.type==='tool/call'&&row.data.name==='governance_reference_read')?.data.callId
   if(typeof receiptCallId!=='string'||!/^[A-Za-z0-9_-]+$/.test(receiptCallId))throw Error('Invalid receipt call identity')
   const receiptSession=await seedSession(scaffold,receiptHistory,plannedSession)
   await workspace.attachSession(receiptSession)
   await scaffold.ctx.sessionController.rename({sessionId:receiptSession,title:'治理证据回执测试'})
   await gateway.bindDemandSession(bp,{demandId:receiptDemand,sessionId:receiptSession})
   expect(await readGovernanceReference(gateway,bp,ref,receiptSession,receiptSignal)).toEqual(projectedReceipt)
   const savedMux=muxPeer,savedPage=pagePeer
   const receiptPage=await newEnglishPage(browser)
   try{
    await receiptPage.context().addCookies([{name:fixtureCookie,value:fixtureMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
    await receiptPage.setViewportSize({width:1440,height:900})
    await receiptPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
    const receiptRoster=receiptPage.getByRole('region',{name:'项目工作空间'})
    const receiptWork=receiptRoster.getByRole('article').filter({has:receiptPage.getByText('订单治理证据回执',{exact:true})})
    await receiptWork.getByRole('button',{name:'查看需求调查',exact:true}).click({timeout:30_000})
    await receiptRoster.getByRole('button',{name:'进入 AI 协作',exact:true}).click({timeout:20_000})
    const receiptCollaboration=receiptPage.getByRole('region',{name:'AI 协作工作台'})
    await receiptCollaboration.getByRole('button',{name:'专注 AI 执行',exact:true}).click()
    const call=receiptPage.locator('[data-chat-call-id="'+receiptCallId+'"]')
    await call.waitFor({state:'attached',timeout:30_000})
    await expandOwningTurnProcess(receiptPage,call)
    const receiptCard=call.getByRole('region',{name:'治理证据回执'})
    await receiptCard.getByRole('button',{name:'定位当前治理证据'}).waitFor({timeout:20_000})
    await receiptCard.scrollIntoViewIfNeeded()
    expect(await receiptCard.getByText('组件通过 · 消费未通过',{exact:true}).count()).toBe(1)
    expect(await receiptCard.textContent()).not.toContain('DataOSGovernanceReference')
    const evidenceDir=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(evidenceDir)await receiptPage.screenshot({path:join(evidenceDir,'06-governance-native-receipt-1440.png')})
    await receiptCard.getByRole('button',{name:'定位当前治理证据'}).click()
    await receiptCollaboration.getByText('已定位当前治理证据',{exact:true}).waitFor({timeout:20_000})
    expect(await receiptCollaboration.getAttribute('data-dataos-collaboration-mode')).toBe('split')
    const located=receiptCollaboration.getByRole('article',{name:'组件 order_dashboard',exact:true})
    await expect.poll(()=>located.evaluate(el=>el===el.ownerDocument.activeElement)).toBe(true)
    if(evidenceDir)await receiptPage.screenshot({path:join(evidenceDir,'06a-governance-receipt-focus-1440.png')})
   }finally{await receiptPage.context().close();muxPeer=savedMux;pagePeer=savedPage}
   expect(muxPeer).toBeDefined()
   if(!muxPeer)throw Error('No authenticated fixture mux peer')
   expect(authority.lease(muxPeer)).toBeDefined()
   revoke()
   expect(authority.lease(muxPeer)).toBeUndefined()
   await expect.poll(()=>page.getByRole('region',{name:'授权端口契约'}).count(),{timeout:20_000}).toBe(0)
   expect(console.pageErrors).toEqual([])
   expect(console.warnings).toEqual([])
  }catch(error){
   await saveFailureShot(page,'dataos-project-work')
   const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
   if(dir){
    try{await mkdir(dir,{recursive:true});await page.screenshot({path:join(dir,'failure.png'),fullPage:true,timeout:5000})}catch(_captureFailed){/* retain original error */}
   }
   const panels=await page.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button').all().then(async buttons=>Promise.all(buttons.map(button=>button.getAttribute('aria-label',{timeout:1000})))).catch(()=>[])
   // Failure-only probes leave the normal browser journey and authority unchanged.
   const peer=muxPeer
   const diagnostics:Record<string,string|boolean>={pagePeerSeen:pagePeer!==undefined,muxPeerSeen:peer!==undefined,samePeer:peer!==undefined&&peer===pagePeer,pagePeerLive:pagePeer!==undefined&&!pagePeer.signal.aborted,muxPeerLive:peer!==undefined&&!peer.signal.aborted}
   if(peer&&!peer.signal.aborted){
    diagnostics.leaseAvailable=authority.lease(peer)!==undefined
    const controller=new AbortController()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(3000)])
    try{
     const stream=await scaffold.ctx.typertGateway.stream({namespace:'dataos',method:'followAssignedWork',args:{request:{scope:'assigned'}},peer,signal})
     diagnostics.remoteFrame='no-frame'
     for await(const frame of stream){
      diagnostics.remoteFrame='invalid-or-unavailable'
      if(isRecord(frame)&&frame.status==='available'&&Array.isArray(frame.items)){
       diagnostics.remoteFrame='available'
       diagnostics.expectedWorkPresent=frame.items.some(item=>isRecord(item)&&item.demandId===demandId&&item.projectId===expectedWork.projectId&&item.sessionId===sessionId&&item.title===expectedWork.title)
      }
      break
     }
    }catch(probeError){
     diagnostics.remoteFrame='error'
     if(isRecord(probeError)&&typeof probeError.code==='string')diagnostics.remoteErrorCode=probeError.code
    }finally{controller.abort()}
   }
   throw Error('DataOS Web journey failed; roster diagnostics='+JSON.stringify(diagnostics)+'; native panel labels='+JSON.stringify(panels)+'; boot warnings='+JSON.stringify(console.warnings)+'; page errors='+JSON.stringify(console.pageErrors),{cause:error})
  }
 }finally{await browser.close()}
},180_000)

it('loads the business work surface through the native Remote, commits a scoped answer and withdraws revoked questions',async()=>{
 const scaffold=await launchWebScaffold({extraInstallAnchors:[manifest],extraOverlayPath:fileURLToPath(new URL('./sidebar-browser.overlay.yml',import.meta.url))})
 onTestFinished(()=>scaffold.close())
 const path=join(scaffold.harnessHome,'dataos-business.sqlite')
 const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp?bp:actor===business?business:null,authorizeProductMetadata:authorizeFixtureProductMetadata})
 onTestFinished(()=>gateway.close())
 const id='v5-business-demand'
 await gateway.submitDemand(business,{demandId:id,projectId:'local-project',title:'月度客户续约需求',commandId:'business-submit',idempotencyKey:'business-submit',intake:{message:'按月分析续约率',sourceRefs:[],attachments:[]}})
 await gateway.advanceDemand(bp,{demandId:id,next:'ANALYZING',expectedRevision:1,commandId:'business-claim',idempotencyKey:'business-claim'})
 let intent=await gateway.saveIntentDraft(bp,{demandId:id,expectedRevision:2,commandId:'business-intent',idempotencyKey:'business-intent',intent:{goal:'月度续约',consumptionRequirements:[{scenario:'经营分析'}]}})
 const ask=async(issueId:string,question:string,targetRole:'BUSINESS'|'DATA_BP')=>{
  const before=await gateway.getDemand(bp,{demandId:id})
  await gateway.reportIssueDraft(bp,{demandId:id,expectedRevision:before.revision,commandId:'issue-'+issueId,idempotencyKey:'issue-'+issueId,issueId,question,intentRevision:intent.revision,intentHash:intent.contentHash})
  return gateway.requestIssueCollaboration(bp,{demandId:id,expectedRevision:before.revision+1,commandId:'request-'+issueId,idempotencyKey:'request-'+issueId,issueId,requestId:issueId,targetRole,reason:'必须确认业务消费范围'})
 }
 const firstQuestion='续约客户按销售 CRM 客户还是财务结算主体统计？'
 const secondQuestion='跨月续约计入哪个经营月份？'
 const workspace=await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
 const sessionId=await seedSession(scaffold,await readFile(sessionSeed,'utf8'),'session-b4421b66-252e-44c0-80ed-6e320abeba25')
 await workspace.attachSession(sessionId)
 await gateway.bindDemandSession(bp,{demandId:id,sessionId})
 const authority=installDataOSAuthority(scaffold.ctx,{path,authorizeProductMetadata:authorizeFixtureProductMetadata})
 const businessReads=vi.spyOn(authority.gateway,'listBusinessQuestions')
 onTestFinished(()=>{businessReads.mockRestore()})
 const businessLeases=()=>new Set(businessReads.mock.calls.filter(([context])=>authority.principalForContext(context)?.actorId===business.actorId).map(([context])=>context))
 type GatewayPeer=Parameters<typeof scaffold.ctx.typertGateway.stream>[0]['peer']
 const marker=randomUUID(),bpMarker=randomUUID(),cookie='dataos_business_e2e',expiresAt=Date.now()+300_000
 const bindings=new Map<GatewayPeer,()=>void>()
 let bpWorkPeer:GatewayPeer|undefined
 let revoked=false
 const revoke=()=>{revoked=true;for(const dispose of bindings.values())dispose();bindings.clear()}
 const offUpgrade=scaffold.ctx.on('webserver/upgrade',async(request,_socket,_head,peer,next)=>{
  if(request.url?.split('?')[0]==='/api/remote.mux'&&peer&&!revoked&&!peer.signal.aborted&&Date.now()<expiresAt){
   const matches=(request.headers.cookie??'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(cookie+'='))
   const identity=matches.length===1&&matches[0]===cookie+'='+marker?business:matches.length===1&&matches[0]===cookie+'='+bpMarker?bp:undefined
   if(identity&&!bindings.has(peer)){
    bindings.set(peer,authority.bind(peer,identity,expiresAt))
    if(identity===bp)bpWorkPeer=peer
    peer.signal.addEventListener('abort',()=>bindings.delete(peer),{once:true})
   }
  }
  await next()
 })
 onTestFinished(()=>{offUpgrade();revoke()})
 const entryId=await scaffold.ctx.loader.create({name:'@deepseek-ai/dsh-dataos'})
 await scaffold.ctx.loader.await()
 expect(scaffold.ctx.loader.resolve(entryId).fiber?.state).toBe(2)
 const browser=await chromium.launch()
 try{
  const page=await newEnglishPage(browser)
  await page.context().addCookies([{name:cookie,value:marker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
  await page.setViewportSize({width:1440,height:900})
  const console=watchConsole(page)
  const capture=async(stage:string)=>{
   const dir=process.env.DATAOS_WEB_EVIDENCE_DIR
   if(dir){await mkdir(dir,{recursive:true});await page.screenshot({path:join(dir,stage+'.png'),animations:'disabled'})}
  }
  try{
   await page.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
   const launcher=page.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'我的工作',exact:true})
   await launcher.waitFor({timeout:30_000})
   await page.getByRole('main',{name:'DataOS 我的工作'}).waitFor({timeout:30_000})
   await launcher.click()
   const inbox=page.getByRole('region',{name:'业务待确认工作'})
   await inbox.getByText('当前没有需要你确认的问题',{exact:true}).waitFor({timeout:30_000})
   await page.locator('[data-dataos-shell="navigation"]').getByText('业务协作',{exact:true}).waitFor()
   expect(businessLeases().size).toBe(1)
   await capture('05-business-inbox-empty-1440')
   await ask('q1',firstQuestion,'BUSINESS')
   await ask('q2',secondQuestion,'BUSINESS')
   await ask('technical','专业证据不能展示给业务角色','DATA_BP')
   await inbox.getByText(firstQuestion,{exact:true}).waitFor({timeout:25_000})
   await inbox.getByText(secondQuestion,{exact:true}).waitFor({timeout:25_000})
   expect(await inbox.getByText(secondQuestion,{exact:true}).count()).toBe(1)
   expect(await page.getByRole('region',{name:'项目工作空间'}).count()).toBe(0)
   expect(await page.getByText('专业证据不能展示给业务角色',{exact:true}).count()).toBe(0)
   expect(await page.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'项目交付'}).count()).toBe(0)
   expect(await page.getByRole('navigation',{name:'Global panels'}).count()).toBe(0)
   await capture('05-business-inbox-1440')
   const first=inbox.locator('article').filter({hasText:firstQuestion})
   await first.getByRole('button',{name:'回答问题'}).click()
   await first.getByRole('textbox',{name:'你的答复'}).fill('按销售 CRM 客户统计')
   // Another committed BP question arrives while the business user is typing.
   // The exact existing question is unchanged; preserve its draft, not a cached roster.
   const arrivingQuestion='是否包含试用转正式的客户？'
   await ask('q-late',arrivingQuestion,'BUSINESS')
   await inbox.getByText(arrivingQuestion,{exact:true}).waitFor({timeout:25_000})
   expect(await first.getByRole('textbox',{name:'你的答复'}).inputValue()).toBe('按销售 CRM 客户统计')
   expect(businessLeases().size).toBe(1)
   await capture('05a1-business-arrival-resident-draft-1440')
   // BP is already observing My Work when the other actor commits an answer.
   const bpPage=await newEnglishPage(browser)
   const sessionWatch=new AbortController()
   try{
    await bpPage.context().addCookies([{name:cookie,value:bpMarker,url:new URL(scaffold.baseUrl).origin,httpOnly:true,sameSite:'Strict'}])
    await bpPage.setViewportSize({width:1440,height:900})
    await bpPage.goto(scaffold.authenticatedUrl,{waitUntil:'load'})
    const bpLauncher=bpPage.getByRole('navigation',{name:'DataOS 工作台'}).getByRole('button',{name:'我的工作',exact:true})
    await bpLauncher.waitFor({timeout:30_000});await bpLauncher.click()
    const roster=bpPage.getByRole('region',{name:'项目工作空间'})
    await roster.getByRole('button',{name:'查看需求调查',exact:true}).waitFor({timeout:30_000})
    expect(await roster.getByText('协作答复待 AI 接续',{exact:true}).count()).toBe(0)
    // Observe the same binding through the actual native Session Remote, not a
    // second synthetic roster. This subscription stays open across both commits.
    if(!bpWorkPeer)throw Error('Missing authenticated BP Remote peer')
    const sessionSignal=AbortSignal.any([sessionWatch.signal,AbortSignal.timeout(75_000)])
    const sessionStream=await scaffold.ctx.typertGateway.stream({namespace:'dataos',method:'followAssignedWork',args:{request:{scope:'session',sessionId}},peer:bpWorkPeer,signal:sessionSignal})
    const sessionUpdates=sessionStream[Symbol.asyncIterator]()
    const initialSessionFrame=(await sessionUpdates.next()).value
    expect(initialSessionFrame).toMatchObject({status:'available',items:[{demandId:id,projectId:'local-project',sessionId}],hasMore:false})
    expect(initialSessionFrame).not.toHaveProperty('analysis')
    expect(initialSessionFrame).not.toHaveProperty('items.0.resumePending')
    const submit=first.getByRole('button',{name:'提交答复'})
    await expect.poll(async()=>{const r=await submit.boundingBox(),v=page.viewportSize();return !!r&&!!v&&r.y>=0&&r.y+r.height<=v.height&&r.x>=0&&r.x+r.width<=v.width}).toBe(true)
    await capture('05a-business-answer-1440')
    await submit.click()
    await inbox.getByText('答复已提交，等待 AI 继续处理',{exact:true}).waitFor({timeout:20_000})
    await expect.poll(()=>businessLeases().size,{timeout:20_000}).toBe(2)
    await expect.poll(()=>inbox.getByText(firstQuestion,{exact:true}).count()).toBe(0)
    expect((await gateway.getCollaboration(business,{requestId:'q1'})).status).toBe('ANSWERED')
    expect((await gateway.loadDemandState(bp,{demandId:id})).issues).toEqual(expect.arrayContaining([expect.objectContaining({id:'q1',status:'INVESTIGATING'})]))
    const events=await gateway.pendingResumeEvents(bp,{demandId:id})
    expect(events).toHaveLength(1)
    expect(await page.getByText('存在待恢复事件',{exact:true}).count()).toBe(0)
    expect(await page.getByText('协作答复待 AI 接续',{exact:true}).count()).toBe(0)
    expect(await gateway.listAssignedWork(bp)).toMatchObject({items:[{demandId:id,sessionId,resumePending:true}]})
    await expect(gateway.listAssignedWork({...bp,projectIds:[]})).rejects.toMatchObject({code:'UNAUTHENTICATED'})
    // Native status remains independent. No click or reload is needed for the durable handoff to appear.
    const handoff=roster.getByRole('region',{name:'待 AI 接续'})
    const [sessionPending]=await Promise.all([
     sessionUpdates.next(),
     handoff.getByText('协作答复待 AI 接续',{exact:true}).waitFor({timeout:25_000}),
    ])
    expect(sessionPending.value).toMatchObject({status:'available',items:[{demandId:id,sessionId,resumePending:true}]})
    const evidence=process.env.DATAOS_WEB_EVIDENCE_DIR
    if(evidence)await bpPage.screenshot({path:join(evidence,'05ab-bp-handoff-queue-1440.png'),animations:'disabled'})
    await handoff.getByRole('button',{name:'查看需求调查',exact:true}).click({timeout:30_000})
    const investigation=roster.getByRole('region',{name:'需求分析工作区'})
    await investigation.getByText('存在待恢复事件',{exact:true}).waitFor({timeout:20_000})
    await investigation.getByText('Agent 状态不可用',{exact:true}).waitFor()
    await investigation.getByRole('button',{name:'定位问题：'+secondQuestion,exact:true}).click()
    await expect.poll(()=>investigation.getByRole('article',{name:secondQuestion,exact:true}).evaluate(el=>el===el.ownerDocument.activeElement)).toBe(true)
    if(evidence)await bpPage.screenshot({path:join(evidence,'05aa-bp-pending-resume-1440.png'),animations:'disabled'})
    // Fixture acknowledges receipt on the exact binding; this is NOT evidence of AI completion.
    await gateway.acknowledgeResume(bp,{demandId:id,eventId:events[0]!.eventId,sessionId})
    expect((await gateway.listAssignedWork(bp)).items[0]).not.toHaveProperty('resumePending')
    const [sessionReceived]=await Promise.all([
     sessionUpdates.next(),
     investigation.getByText('无待恢复事件',{exact:true}).waitFor({timeout:25_000}),
    ])
    expect(sessionReceived.value).toMatchObject({status:'available',items:[{demandId:id,sessionId,revision:(await gateway.getDemand(bp,{demandId:id})).revision}]})
    expect(sessionReceived.value).not.toHaveProperty('items.0.resumePending')
    sessionWatch.abort();await sessionUpdates.return?.()
    expect(await investigation.getByText('协作答复待 AI 接续',{exact:true}).count()).toBe(0)
    expect(await investigation.getByText('Agent 状态不可用',{exact:true}).count()).toBe(1)
    expect(await investigation.getByText(secondQuestion+' · 待答复',{exact:true}).count()).toBe(1)
    if(evidence)await bpPage.screenshot({path:join(evidence,'05ac-bp-receipt-cleared-in-investigation-1440.png'),animations:'disabled'})
    await investigation.getByRole('button',{name:'返回工作清单',exact:true}).click()
    await roster.getByRole('button',{name:'查看需求调查',exact:true}).waitFor({timeout:25_000})
    await expect.poll(()=>roster.getByText('协作答复待 AI 接续',{exact:true}).count(),{timeout:25_000}).toBe(0)
   }finally{sessionWatch.abort();await bpPage.context().close()}
   await inbox.getByText(secondQuestion,{exact:true}).waitFor()
   const second=inbox.locator('article').filter({hasText:secondQuestion})
   await second.getByRole('button',{name:'回答问题'}).click()
   await second.getByRole('textbox',{name:'你的答复'}).fill('按签署月份')
   const stale=await gateway.getCollaboration(business,{requestId:'q2'})
   const revised=await gateway.getDemand(bp,{demandId:id})
   intent=await gateway.saveIntentDraft(bp,{demandId:id,expectedRevision:revised.revision,commandId:'business-intent-2',idempotencyKey:'business-intent-2',intent:{goal:'修订续约范围',consumptionRequirements:[{scenario:'经营分析'}]}})
   // The exact stale command must still be refused by the trusted gateway before or
   // after the live UI withdraws it. Do not race a click against the observation timer.
   await expect(gateway.answerBusinessQuestion(business,{requestId:'q2',subjectRevision:stale.subjectRevision,subjectHash:stale.subjectHash,answer:'按签署月份',commandId:'stale-ui-answer',idempotencyKey:'stale-ui-answer'})).rejects.toMatchObject({code:'STALE_CONFIRMATION'})
   expect((await gateway.getCollaboration(business,{requestId:'q2'})).status).toBe('OPEN')
   const finalQuestion='新口径是否排除已取消合同？'
   await ask('q3',finalQuestion,'BUSINESS')
   await inbox.getByText(finalQuestion,{exact:true}).waitFor({timeout:25_000})
   await inbox.getByText('问题已变化或移出清单，原草稿已撤回。',{exact:true}).waitFor({timeout:25_000})
   expect(await inbox.getByRole('textbox',{name:'你的答复'}).count()).toBe(0)
   expect(await inbox.getByText(arrivingQuestion,{exact:true}).count()).toBe(0)
   await capture('05a2-business-stale-draft-withdrawn-1440')
   expect(await inbox.getByText(secondQuestion,{exact:true}).count()).toBe(0)
   await page.setViewportSize({width:960,height:720})
   await inbox.getByRole('button',{name:'回答问题'}).click()
   await inbox.getByRole('textbox',{name:'你的答复'}).fill('待撤回草稿')
   await capture('05b-business-narrow-960')
   expect(bindings.size).toBeGreaterThan(0)
   revoke()
   await inbox.getByText('业务待确认清单不可用，请刷新或检查项目权限',{exact:true}).waitFor({timeout:20_000})
   expect(await inbox.getByText(finalQuestion,{exact:true}).count()).toBe(0)
   expect(await inbox.getByRole('textbox',{name:'你的答复'}).count()).toBe(0)
   expect(await page.getByRole('region',{name:'项目工作空间'}).count()).toBe(0)
   await capture('05c-business-withdrawn-960')
   expect(console.pageErrors).toEqual([])
   expect(console.warnings).toEqual([])
  }catch(error){await saveFailureShot(page,'dataos-business-work');throw error}
 }finally{await browser.close()}
},120_000)
