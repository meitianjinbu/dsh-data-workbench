import { describe, it, expect } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { createRequirementAnalysisPlugin } from '../../../workbench/requirements/src/analysis-tool.ts'

describe('Workbench professional analysis uses actual DSH tool registry',()=>{
 it('model cannot supply principal or forge catalog evidence; retrieved facts remain provisional',async()=>{
  const ctx=new Context()
  const seen: string[]=[]
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   const toolPlugin=createRequirementAnalysisPlugin({
    connector:{
     async search({kind}: {kind:string}){
      seen.push(kind)
      if(kind==='HISTORY')return [{id:'old-requirement',kind,revision:1,summary:'历史续约规则',locator:'req/old#rule',status:'ACTIVE',access:'ALLOW'}]
      if(kind==='ASSET')return [{id:'forbidden',kind,revision:1,summary:'客户敏感数据',locator:'private',status:'ACTIVE',access:'DENY'}]
      if(kind==='LINEAGE')return [{id:'edge',kind,revision:2,summary:'合同Flink聚合血缘',locator:'lineage/edge',status:'ACTIVE',access:'ALLOW'}]
      return []
     }
    },
    resolvePrincipal:()=>({tenantId:'t1',actorId:'authenticated-business',roles:['BUSINESS']})
   })
   const fiber=ctx.plugin(toolPlugin)
   await fiber
   expect(ctx.tools.getAll().map(t=>t.name)).toContain('requirement_context_analyze')
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('analysis-1'),
      name:'requirement_context_analyze',arguments:JSON.stringify({
       demandId:'d1',
       intakeJson:JSON.stringify({message:'按月分析续约率',sourceRefs:[{id:'msg',version:'1',locator:'chat/1'}],attachments:[]}),
       principal:{tenantId:'evil',roles:['DATA_BP']}
      })}],
    signal:new AbortController().signal
   })
   const body=result.results[0]?.result
   expect(body?.isError).toBe(false)
   if(body?.isError || typeof body?.value!=='string')throw new Error('unexpected tool result')
   const output=JSON.parse(body.value) as {tenantId:string;authorized:boolean;evidence:Array<{sourceId:string}>}
   expect(output.tenantId).toBe('t1')
   expect(output.authorized).toBe(false)
   expect(output.evidence.map(x=>x.sourceId)).not.toContain('forbidden')
   expect(seen).toEqual(['HISTORY','ASSET','SEMANTIC','LINEAGE','EXPERIENCE'])
   await fiber.dispose()
   expect(ctx.tools.getAll().map(t=>t.name)).not.toContain('requirement_context_analyze')
  }finally{await ctx.fiber.dispose()}
 })
 it('fails closed when trusted principal resolution is unavailable',async()=>{
  const ctx=new Context()
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){return []}},resolvePrincipal:()=>null}))
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('analysis-noauth'),name:'requirement_context_analyze',
    arguments:JSON.stringify({demandId:'d',intakeJson:JSON.stringify({message:'Need KPI',sourceRefs:[],attachments:[]})})}],
    signal:new AbortController().signal
   })
   expect(result.results[0]?.result.isError).toBe(true)
  }finally{await ctx.fiber.dispose()}
 })
})

describe('persisted requirement analysis entry',()=>{
 it('uses stored intake, rejects unowned demand and never trusts model replacement',async()=>{
  const ctx=new Context()
  const queries:string[]=[]
  const principal={tenantId:'t1',actorId:'business',roles:['BUSINESS'],projectIds:['p-1']}
  let currentPrincipal=principal
  const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
  const gateway=createSqliteReviewGateway({path:':memory:',authenticate:(actor)=>actor})
  try{
   await gateway.submitDemand(principal,{
    projectId:'p-1',demandId:'stored',title:'续约率',commandId:'c1',idempotencyKey:'k1',
    intake:{message:'原始需求：按月分析续约率',sourceRefs:[],attachments:[]}
   })
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({
    connector:{async search({query}){queries.push(query);return []}},
    resolvePrincipal:()=>currentPrincipal,
    loadInitialIntake:(actor,demandId)=>gateway.getInitialIntake(actor,{demandId})
   }))
   const invoke=async(demandId:string,includeReplacement=true)=>ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('stored-'+demandId),
     name:'requirement_context_analyze',arguments:JSON.stringify({demandId,...(includeReplacement?{intakeJson:JSON.stringify({message:'model replacement',sourceRefs:[],attachments:[]})}:{})})}],
    signal:new AbortController().signal
   })
   const result=await invoke('stored')
   expect(result.results[0]?.result.isError).toBe(false)
   expect(queries).toEqual(Array(5).fill('原始需求：按月分析续约率'))
   expect((await invoke('missing')).results[0]?.result.isError).toBe(true)
   expect(queries).toHaveLength(5)
   expect((await invoke('stored',false)).results[0]?.result.isError).toBe(false)
   expect(queries).toHaveLength(10)
   currentPrincipal={...principal,actorId:'unrelated'}
   expect((await invoke('stored',false)).results[0]?.result.isError).toBe(true)
   currentPrincipal={...principal,tenantId:'t2'}
   expect((await invoke('stored',false)).results[0]?.result.isError).toBe(true)
   expect(queries).toHaveLength(10)
  }finally{await ctx.fiber.dispose();gateway.close()}
 })
})

describe('persisted analysis input budget',()=>{
 it('rejects oversized stored intake before any connector call',async()=>{
  const ctx=new Context()
  let calls=0
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({
    connector:{async search(){calls++;return []}},
    resolvePrincipal:()=>({tenantId:'t1',actorId:'b',roles:['BUSINESS']}),
    loadInitialIntake:()=>({message:'a'.repeat(131073),sourceRefs:[],attachments:[]})
   }))
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('oversized-stored'),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'d1'})}],
    signal:new AbortController().signal
   })
   expect(result.results[0]?.result.isError).toBe(true)
   expect(calls).toBe(0)
  }finally{await ctx.fiber.dispose()}
 })
})

describe('DSH cancellation contract',()=>{
 it('preserves native ABORTED classification when a running analysis connector cancels',async()=>{
  const ctx=new Context()
  const controller=new AbortController()
  const seen:string[]=[]
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({
    connector:{async search({kind,signal}){
     seen.push(kind)
     expect(signal).toBeDefined()
     controller.abort({kind:'user'})
     return []
    }},
    resolvePrincipal:()=>({tenantId:'t1',actorId:'b',roles:['BUSINESS']}),
    loadInitialIntake:()=>({message:'Need KPI',sourceRefs:[],attachments:[]})
   }))
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('cancelled-analysis'),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'d1'})}],
    signal:controller.signal
   })
   const outcome=result.results[0]?.result
   expect(outcome?.isError).toBe(true)
   if(!outcome?.isError)throw new Error('Expected cancelled tool result')
   expect(outcome.error.info).toMatchObject({name:'AbortError',code:'ABORTED'})
   expect(seen).toEqual(['HISTORY'])
  }finally{await ctx.fiber.dispose()}
 })
})

describe('analysis native deadline contract',()=>{
 it('uses DSH timeout policy and waits for connector cleanup before returning TOOL_TIMEOUT',async()=>{
  const ctx=new Context()
  const controller=new AbortController()
  const seen:string[]=[]
  let cleaned=false
  let watchdog:ReturnType<typeof setTimeout>|undefined
  try{
   const timeoutPolicy=await import('../../../packages/guard/timeout-policy/src/index.ts')
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(timeoutPolicy)
   await ctx.plugin(createRequirementAnalysisPlugin({
    timeoutMs:30,
    connector:{async search({kind,signal}){
     seen.push(kind)
     await new Promise<void>((resolve,reject)=>{
      if(!signal){reject(new Error('missing signal'));return}
      const cancelled=()=>{
       signal.removeEventListener('abort',cancelled)
       // The connector owns cleanup and only settles afterwards.
       queueMicrotask(()=>{cleaned=true;reject(signal.reason)})
      }
      if(signal.aborted)cancelled()
      else signal.addEventListener('abort',cancelled,{once:true})
     })
     return []
    }},
    resolvePrincipal:()=>({tenantId:'t1',actorId:'b',roles:['BUSINESS']}),
    loadInitialIntake:()=>({message:'Need KPI',sourceRefs:[],attachments:[]})
   }))
   // Bound the RED case too: a missing native deadline must not hang CI.
   watchdog=setTimeout(()=>controller.abort({kind:'user'}),500)
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('analysis-deadline'),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'d1'})}],
    signal:controller.signal
   })
   const outcome=result.results[0]?.result
   expect(outcome?.isError).toBe(true)
   if(!outcome?.isError)throw new Error('Expected timeout')
   expect(outcome.error.info).toMatchObject({name:'ToolTimeoutError',code:'TOOL_TIMEOUT'})
   expect(controller.signal.aborted).toBe(false)
   expect(cleaned).toBe(true)
   expect(seen).toEqual(['HISTORY'])
  }finally{
   if(watchdog)clearTimeout(watchdog)
   controller.abort()
   await ctx.fiber.dispose()
  }
 })
})

describe('analysis host budget configuration',()=>{
 const deps={connector:{async search(){return []}},resolvePrincipal:()=>null}
 it('rejects invalid deadlines at composition time',()=>{
  for(const timeoutMs of [0,-1,1.5,NaN,Infinity,300001]){
   expect(()=>createRequirementAnalysisPlugin({...deps,timeoutMs})).toThrow('INVALID_ANALYSIS_TIMEOUT')
  }
 })
 it('registers default and inclusive valid bounds through the native registry',async()=>{
  const ctx=new Context()
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   for(const [configured,expected] of [[undefined,30000],[1,1],[300000,300000]] as const){
    const fiber=ctx.plugin(createRequirementAnalysisPlugin({...deps,timeoutMs:configured}))
    await fiber
    const definition=ctx.tools.getAll().find(t=>t.name==='requirement_context_analyze')
    expect(definition?.timeoutMs).toBe(expected)
    await fiber.dispose()
   }
  }finally{await ctx.fiber.dispose()}
 })
})

describe('trusted execution context end to end',()=>{
 it('passes a detached immutable authenticated principal for every source ACL decision',async()=>{
  const ctx=new Context()
  const principal={tenantId:'t1',actorId:'alice',roles:['BUSINESS']}
  const observed:unknown[]=[]
  const controller=new AbortController()
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({
    resolvePrincipal:()=>principal,
    loadInitialIntake:()=>({message:'Need KPI',sourceRefs:[],attachments:[]}),
    connector:{async search(input){
     const actor=input.principal
     observed.push(actor ? {tenantId:actor.tenantId,actorId:actor.actorId,roles:[...actor.roles],
       detached:actor!==principal,frozen:Object.isFrozen(actor)&&Object.isFrozen(actor.roles)} : null)
     if(observed.length===1){principal.actorId='mutated';principal.roles.push('DATA_BP')}
     return []
    }}
   }))
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('actor-scope'),name:'requirement_context_analyze',
      arguments:JSON.stringify({demandId:'d1',principal:{tenantId:'evil',actorId:'mallory',roles:['DATA_BP']}})}],
    signal:controller.signal
   })
   expect(result.results[0]?.result.isError).toBe(false)
   expect(observed).toEqual(Array.from({length:5},()=>({tenantId:'t1',actorId:'alice',roles:['BUSINESS'],detached:true,frozen:true})))
  }finally{await ctx.fiber.dispose()}
 })
 it('forwards cancellation to the intake loader and waits for cleanup without starting retrieval',async()=>{
  const ctx=new Context()
  const controller=new AbortController()
  let received:AbortSignal|undefined
  let cleaned=false
  let searches=0
  try{
   await ctx.plugin(PersistedSessionDataService)
   await ctx.plugin(SessionProjectionRegistry)
   await ctx.plugin(SystemPrompt)
   await ctx.plugin(ToolRuntime)
   await ctx.plugin(NativeToolRegistry)
   await ctx.plugin(createRequirementAnalysisPlugin({
    resolvePrincipal:()=>({tenantId:'t1',actorId:'alice',roles:['BUSINESS']}),
    async loadInitialIntake(_actor,_demandId,signal){
     received=signal
     controller.abort({kind:'user'})
     if(signal?.aborted){await Promise.resolve();cleaned=true;throw signal.reason}
     return {message:'Need KPI',sourceRefs:[],attachments:[]}
    },
    connector:{async search(){searches++;return []}}
   }))
   const result=await ctx.tools.execute({
    calls:[{type:'tool-call',id:brandString<ToolCallId>('intake-cancel'),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'d1'})}],
    signal:controller.signal
   })
   const outcome=result.results[0]?.result
   expect(outcome?.isError).toBe(true)
   if(!outcome?.isError)throw new Error('Expected cancelled intake')
   expect(outcome.error.info).toMatchObject({name:'AbortError',code:'ABORTED'})
   expect(received?.aborted).toBe(true)
   expect(cleaned).toBe(true)
   expect(searches).toBe(0)
  }finally{await ctx.fiber.dispose()}
 })
})

it('preserves detached immutable project grants in trusted identity snapshots',async()=>{
 const {authenticatedPrincipal}=await import('../../../workbench/requirements/src/analysis.mjs')
 const source={tenantId:'t1',actorId:'alice',roles:['BUSINESS'],projectIds:['p1']}
 const snapshot=authenticatedPrincipal(source)
 source.projectIds.push('p2')
 expect(snapshot.projectIds).toEqual(['p1'])
 expect(Object.isFrozen(snapshot.projectIds)).toBe(true)
 expect(()=>authenticatedPrincipal({...source,projectIds:['']})).toThrow()
})

it('native state tool reads current SQLite state and rejects revoked project scope',async()=>{
 const ctx=new Context()
 const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:actor=>actor})
 const principal={tenantId:'t1',actorId:'b',roles:['BUSINESS'],projectIds:['p1']}
 let current=principal
 try{
 await gateway.submitDemand(principal,{demandId:'d1',projectId:'p1',title:'Renewal',commandId:'c1',idempotencyKey:'k1',intake:{message:'Renewal',sourceRefs:[],attachments:[]}})
 await ctx.plugin(PersistedSessionDataService)
 await ctx.plugin(SessionProjectionRegistry)
 await ctx.plugin(SystemPrompt)
 await ctx.plugin(ToolRuntime)
 await ctx.plugin(NativeToolRegistry)
 await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){throw Error('unexpected search')}},resolvePrincipal:()=>current,loadDemandState:(actor,demandId)=>gateway.getDemand(actor,{demandId})}))
 const invoke=()=>ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('state'),name:'demand_load_state',arguments:JSON.stringify({demandId:'d1',principal:{tenantId:'evil'}})}],signal:new AbortController().signal})
 const result=(await invoke()).results[0]?.result
 expect(result?.isError).toBe(false)
 if(result?.isError||typeof result?.value!=='string')throw Error('unexpected result')
 expect(JSON.parse(result.value)).toMatchObject({tenantId:'t1',demandId:'d1',revision:1,status:'DRAFT'})
 current={...principal,projectIds:[]}
 expect((await invoke()).results[0]?.result.isError).toBe(true)
 }finally{await ctx.fiber.dispose();gateway.close()}
})

it('native professional searches choose one source kind and filter unauthorized candidates',async()=>{
 const ctx=new Context()
 const seen:string[]=[]
 let allowed=true
 try{
 await ctx.plugin(PersistedSessionDataService)
 await ctx.plugin(SessionProjectionRegistry)
 await ctx.plugin(SystemPrompt)
 await ctx.plugin(ToolRuntime)
 await ctx.plugin(NativeToolRegistry)
 await ctx.plugin(createRequirementAnalysisPlugin({
 resolvePrincipal:()=>({tenantId:'t1',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']}),
 loadDemandState:()=>allowed?{demandId:'d1'}:null,
 connector:{async search({kind}){seen.push(kind);const k=kind as 'ASSET'|'SEMANTIC';return [{id:'good',kind:k,revision:1,locator:'catalog:1',summary:'candidate',status:'ACTIVE',access:'ALLOW'},{id:'secret',kind:k,revision:1,locator:'private',summary:'secret',status:'ACTIVE',access:'DENY'}]}}
 }))
 const invoke=(name:string)=>ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('search-'+name),name,arguments:JSON.stringify({demandId:'d1',query:'renewal'})}],signal:new AbortController().signal})
 const result=(await invoke('catalog_search')).results[0]?.result
 if(result?.isError||typeof result?.value!=='string')throw Error('unexpected result')
 expect(JSON.parse(result.value)).toMatchObject({authorized:false,candidates:[{sourceId:'good',assurance:'RETRIEVED_NOT_VERIFIED'}]})
 expect(seen).toEqual(['ASSET'])
 expect((await invoke('semantic_resolve')).results[0]?.result.isError).toBe(false)
 expect(seen).toEqual(['ASSET','SEMANTIC'])
 allowed=false
 expect((await invoke('catalog_search')).results[0]?.result.isError).toBe(true)
 expect(seen).toHaveLength(2)
 }finally{await ctx.fiber.dispose()}
})

it('native issue and verification tools persist through SQLite gateway without model authority',async()=>{
 const ctx=new Context()
 const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
 const business={tenantId:'t1',actorId:'b',roles:['BUSINESS'],projectIds:['p1']}
 const bp={...business,actorId:'bp',roles:['DATA_BP']}
 let current=bp
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:actor=>actor,verifier:async()=>({access:'ALLOW',sourceId:'contracts',revision:1,independent:true,method:'fixture sample',locator:'fixture:1',outcome:'FAIL'})})
 try{
 await gateway.submitDemand(business,{demandId:'d1',projectId:'p1',title:'Renewal',commandId:'c1',idempotencyKey:'c1',intake:{message:'Renewal',sourceRefs:[],attachments:[]}})
 await gateway.advanceDemand(bp,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c2',idempotencyKey:'c2'})
 const intent=await gateway.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
 await ctx.plugin(PersistedSessionDataService)
 await ctx.plugin(SessionProjectionRegistry)
 await ctx.plugin(SystemPrompt)
 await ctx.plugin(ToolRuntime)
 await ctx.plugin(NativeToolRegistry)
 await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){return []}},resolvePrincipal:()=>current,reportIssue:(actor,request)=>gateway.reportIssueDraft(actor,request),verifyIssue:(actor,request,signal)=>gateway.verifyIssueEvidence(actor,request,signal)}))
 const invoke=(name:string,request:unknown)=>ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('write-'+name),name,arguments:JSON.stringify({demandId:'d1',requestJson:JSON.stringify(request)})}],signal:new AbortController().signal})
 const issue={commandId:'q1',idempotencyKey:'q1',expectedRevision:3,issueId:'q1',question:'Correct table?',intentRevision:1,intentHash:intent.contentHash,authorized:true,demandId:'evil'}
 expect((await invoke('issue_report',issue)).results[0]?.result.isError).toBe(false)
 expect(await gateway.listIssueDrafts(bp,{demandId:'d1'})).toMatchObject([{id:'q1',authorized:false,status:'OPEN'}])
 const request={commandId:'e1',idempotencyKey:'e1',expectedRevision:4,issueId:'q1',evidenceId:'e1',candidate:{sourceId:'contracts',revision:1,locator:'catalog:1',assurance:'RETRIEVED_NOT_VERIFIED'},outcome:'PASS'}
 expect((await invoke('verification_execute',request)).results[0]?.result.isError).toBe(false)
 expect(await gateway.listIssueEvidence(bp,{demandId:'d1',issueId:'q1'})).toMatchObject([{outcome:'FAIL',authorized:false}])
 current=business
 expect((await invoke('issue_report',issue)).results[0]?.result.isError).toBe(true)
 }finally{await ctx.fiber.dispose();gateway.close()}
})

it('native draft tools persist provisional intent and agreement, ignoring model authority',async()=>{
 const ctx=new Context()
 const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
 const business={tenantId:'t1',actorId:'b',roles:['BUSINESS'],projectIds:['p1']}
 const bp={...business,actorId:'bp',roles:['DATA_BP']}
 let current=bp
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:actor=>actor})
 try{
 await gateway.submitDemand(business,{demandId:'d1',projectId:'p1',title:'Export',commandId:'c1',idempotencyKey:'c1',intake:{message:'Export customers',sourceRefs:[],attachments:[]}})
 await gateway.advanceDemand(bp,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c2',idempotencyKey:'c2'})
 await ctx.plugin(PersistedSessionDataService)
 await ctx.plugin(SessionProjectionRegistry)
 await ctx.plugin(SystemPrompt)
 await ctx.plugin(ToolRuntime)
 await ctx.plugin(NativeToolRegistry)
 const {createNativeGatewayAdapter}=await import('../../../workbench/requirements/src/native-gateway-adapter.ts')
 const adapter=createNativeGatewayAdapter(gateway,actor=>actor.actorId===current.actorId?current:null)
 expect(Object.keys(adapter).sort()).toEqual(['advanceIssue','discoverDemandProductCandidates','discoverDemandProducts','resolveDemandProductPort','getDomainArtifact','loadDemandState','loadInitialIntake','readDemandSourceFragment','saveNativeProposal','getNativeProposal','reportIssue','requestCollaboration','saveAgreementDraft','saveDomainArtifact','saveIntentDraft','verifyIssue'].sort())
 await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){return []}},resolvePrincipal:()=>current,...adapter}))
 const invoke=async(name:string,request:unknown)=>(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('draft-'+name),name,arguments:JSON.stringify({demandId:'d1',requestJson:JSON.stringify(request)})}],signal:new AbortController().signal})).results[0]?.result
 const first=await invoke('intent_save_draft',{commandId:'i1',idempotencyKey:'i1',expectedRevision:2,demandId:'evil',authorized:true,intent:{goal:'Export',consumptionRequirements:[{scenario:'Review'}]}})
 if(first?.isError||typeof first?.value!=='string')throw Error('intent failed')
 const intent=JSON.parse(first.value)
 expect(intent).toMatchObject({revision:1,authorized:false})
 const request={commandId:'a1',idempotencyKey:'a1',expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,authorized:true,components:[{id:'export',type:'DATA_EXPORT',action:'CREATE',workScope:'ONE_TIME',specification:{format:'CSV'}}]}
 const second=await invoke('agreement_save_draft',request)
 if(second?.isError||typeof second?.value!=='string')throw Error('agreement failed')
 expect(JSON.parse(second.value)).toMatchObject({authorized:false,packages:[{kind:'NON_DEVELOPMENT_WORK',authorized:false}]})
 expect(await gateway.getDemand(bp,{demandId:'d1'})).toMatchObject({revision:4,status:'ANALYZING'})
 const semantic={id:'semantic-1',tenantId:'t1',demandId:'d1',revision:1,entities:[],grain:['customer'],relationships:[],dimensions:[],metrics:[],invariants:[]}
 const artifactCommand={commandId:'artifact1',idempotencyKey:'artifact1',expectedRevision:4,kind:'SemanticSpecification',document:semantic,authorized:true}
 const artifact=await invoke('domain_artifact_save',artifactCommand)
 if(artifact?.isError||typeof artifact?.value!=='string')throw Error('artifact save failed')
 const saved=JSON.parse(artifact.value)
 expect(saved).toMatchObject({document:semantic,authorized:false})
 const getArtifact=async()=>(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('artifact-get'),name:'domain_artifact_get',arguments:JSON.stringify({demandId:'d1',kind:'SemanticSpecification',id:'semantic-1',revision:1})}],signal:new AbortController().signal})).results[0]?.result
 const read=await getArtifact()
 if(read?.isError||typeof read?.value!=='string')throw Error('artifact read failed')
 expect(JSON.parse(read.value)).toEqual(saved)
 current=business
 expect((await getArtifact())?.isError).toBe(true)
 expect((await invoke('domain_artifact_save',artifactCommand))?.isError).toBe(true)
 expect((await invoke('agreement_save_draft',request))?.isError).toBe(true)
 }finally{await ctx.fiber.dispose();gateway.close()}
})

it('native gateway adapter denies missing host context and cancellation before dispatch',async()=>{
 const {createNativeGatewayAdapter}=await import('../../../workbench/requirements/src/native-gateway-adapter.ts')
 const actor={tenantId:'t1',actorId:'bp',roles:['DATA_BP']}
 let calls=0
 const gateway={async saveIntentDraft(){calls++;return {}}}
 const denied=createNativeGatewayAdapter(gateway,()=>null)
 await expect(denied.saveIntentDraft(actor,{},new AbortController().signal)).rejects.toThrow('FORBIDDEN')
 const controller=new AbortController()
 const cancelled=createNativeGatewayAdapter(gateway,()=>{controller.abort();return {}})
 await expect(cancelled.saveIntentDraft(actor,{},controller.signal)).rejects.toThrow()
 expect(calls).toBe(0)
})

it('native source fragment tool reads through assigned demand gateway, ignores model quote and refuses other BP',async()=>{
 const ctx=new Context()
 const {createHash}=await import('node:crypto')
 const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
 const {createNativeGatewayAdapter}=await import('../../../workbench/requirements/src/native-gateway-adapter.ts')
 const business={tenantId:'t1',actorId:'b',roles:['BUSINESS'],projectIds:['p1']}
 const bp={...business,actorId:'bp',roles:['DATA_BP']}
 let current=bp
 const bytes=Buffer.from('CRM account scope')
 const ref={id:'chat',version:'1',locator:'fixture:chat',kind:'CHAT',contentHash:createHash('sha256').update(bytes).digest('hex')}
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:actor=>actor,loadSourceMaterial:async({principal,demandId,ref})=>({access:'ALLOW',tenantId:principal.tenantId,demandId,sourceId:ref.id,version:ref.version,locator:ref.locator,mediaType:'text/plain',bytes})})
 try{
  await gateway.submitDemand(business,{demandId:'d1',projectId:'p1',title:'Renewal',commandId:'s',idempotencyKey:'s',intake:{message:'Renewal',sourceRefs:[],attachments:[ref]}})
  await gateway.advanceDemand(bp,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c',idempotencyKey:'c'})
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){return []}},resolvePrincipal:()=>current,...createNativeGatewayAdapter(gateway,()=>current)}))
  const invoke=async()=>(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('source-read'),name:'source_fragment_read',arguments:JSON.stringify({demandId:'d1',requestJson:JSON.stringify({sourceId:'chat',version:'1',start:0,end:11,quote:'fake',authorized:true,demandId:'other'})})}],signal:new AbortController().signal})).results[0]?.result
  const result=await invoke()
  if(result?.isError||typeof result?.value!=='string')throw Error('source read failed')
  expect(JSON.parse(result.value)).toMatchObject({demandId:'d1',text:'CRM account',locator:'utf16:0:11',assurance:'RETRIEVED_NOT_VERIFIED',authorized:false})
  current={...bp,actorId:'other'}
  expect((await invoke())?.isError).toBe(true)
 }finally{await ctx.fiber.dispose();gateway.close()}
})

it('native proposal tools cannot approve or register a product; trusted host reviews exact candidate',async()=>{
 const ctx=new Context()
 const {createSqliteReviewGateway}=await import('../../../workbench/requirements/src/sqlite-gateway.mjs')
 const {createNativeGatewayAdapter}=await import('../../../workbench/requirements/src/native-gateway-adapter.ts')
 const business={tenantId:'t1',actorId:'b',roles:['BUSINESS'],projectIds:['p1']}
 const bp={...business,actorId:'bp',roles:['DATA_BP']}
 const owner={...business,actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']}
 const gateway=createSqliteReviewGateway({path:':memory:',authenticate:actor=>actor,
  authorizeNativeProposalReview:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,authorizationId:'bp-review'}),
  authorizeNativeProposalApproval:({principal,subjectHash,reviewHash})=>({actorId:principal.actorId,subjectHash,reviewHash,humanConfirmed:true,authorizationId:'owner-approval'})})
 let current=bp
 try{
  await gateway.submitDemand(business,{demandId:'d1',projectId:'p1',title:'New product',commandId:'s',idempotencyKey:'s',intake:{message:'Monthly accounts',sourceRefs:[],attachments:[]}})
  await gateway.advanceDemand(bp,{demandId:'d1',next:'ANALYZING',expectedRevision:1,commandId:'c',idempotencyKey:'c'})
  const intent=await gateway.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i',idempotencyKey:'i',intent:{goal:'Monthly accounts',consumptionRequirements:[{scenario:'Review'}]}})
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(createRequirementAnalysisPlugin({connector:{async search(){return []}},resolvePrincipal:()=>current,...createNativeGatewayAdapter(gateway,()=>current)}))
  const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'accounts',version:'1.0.0',domain:'sales',description:{purpose:'Monthly accounts'}}
  const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-accounts',version:'1.0.0',domain:'sales',description:{purpose:'Monthly accounts'},team:{name:'sales'},outputPorts:[{id:'monthly',name:'monthly',contractId:'accounts',version:'1.0.0'}]}
  const call=async(name:string,request:unknown)=>(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('proposal-'+name),name,arguments:JSON.stringify({demandId:'d1',requestJson:JSON.stringify(request)})}],signal:new AbortController().signal})).results[0]?.result
  const result=await call('native_proposal_save',{proposalId:'new',commandId:'p',idempotencyKey:'p',expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,domainId:'sales',product,contracts:[contract],authorized:true,demandId:'evil'})
  if(result?.isError||typeof result?.value!=='string')throw Error('proposal failed: '+JSON.stringify(result))
  const proposal=JSON.parse(result.value)
  expect(proposal).toMatchObject({status:'PROPOSED',authorized:false,subject:{demandId:'d1'}})
  await expect(gateway.getNativeRevision(owner,{ref:proposal.subject.product.ref})).rejects.toThrow('NOT_FOUND')
  expect(ctx.tools.getAll().map(t=>t.name)).not.toContain('approveNativeProposal')
  expect(ctx.tools.getAll().map(t=>t.name)).not.toContain('reviewNativeProposal')
  expect(ctx.tools.getAll().map(t=>t.name)).not.toContain('registerNativeRevision')
  const review=await gateway.reviewNativeProposal(bp,{demandId:'d1',proposalId:'new',subjectHash:proposal.subjectHash,expectedRevision:4,commandId:'r',idempotencyKey:'r'})
  await gateway.approveNativeProposal(owner,{demandId:'d1',proposalId:'new',subjectHash:proposal.subjectHash,reviewHash:review.reviewHash,expectedRevision:5,commandId:'a',idempotencyKey:'a'})
  const read=await call('native_proposal_get',{proposalId:'new'})
  if(read?.isError||typeof read?.value!=='string')throw Error('proposal read failed')
  expect(JSON.parse(read.value)).toMatchObject({approval:{status:'REGISTERED',authorized:false,productRef:proposal.subject.product.ref}})
  current=business
  expect((await call('native_proposal_get',{proposalId:'new'}))?.isError).toBe(true)
 }finally{await ctx.fiber.dispose();gateway.close()}
})
