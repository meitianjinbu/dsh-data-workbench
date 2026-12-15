/** Real shipped headless-profile Loader probe for the Workbench diagnostics plugin. */
import type {} from '@deepseek-ai/dsh-tools'
import {writeFile,readFile} from 'node:fs/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import {createSqliteReviewGateway} from '../../../../../workbench/requirements/src/sqlite-gateway.mjs'
import {createCollaborationResumeHost} from '../../../../../workbench/requirements/src/resume-dispatch.mjs'
import {createNativeResumeReceiver} from '../../../../../workbench/requirements/src/native-resume-receiver.mjs'
import {createHash} from 'node:crypto'
import { runFixtureTurn } from '@deepseek-ai/dsh-loader-smoke'
import { bootProductionProfile } from '../../../../../packages/test-support/loader-smoke/tests/fixtures/production-profile.ts'

const [basePatch, subjectPatch, phase] = process.argv.slice(2)
if (basePatch === undefined || subjectPatch === undefined) {
  throw new Error('Expected <base-patch> <subject-patch>')
}
const ctx = await bootProductionProfile({
  binName: 'workbench-requirements-profile-probe',
  profile: 'headless',
  overlayPaths: [basePatch, subjectPatch],
})
try {
  if(phase){
    // Fail on the missing registered capability, rather than a missing module.
    const tools=ctx.tools.getAll().map(t=>t.name)
    if(!tools.includes('requirement_context_analyze'))throw new Error('Local persisted analysis tool not mounted')
    const local=(ctx as unknown as {workbenchLocal?:{
      submit(request:unknown):Promise<unknown>
      getAgreementDraft(request:unknown):Promise<unknown>
      claim(request:unknown):Promise<unknown>
      bindDemandSession(request:unknown):Promise<unknown>
      recoverLiveSessions():Promise<unknown>
      getCollaboration(request:unknown):Promise<unknown>
      answerCollaboration(request:unknown):Promise<unknown>
      mode:string
    }}).workbenchLocal
    if(!local||local.mode!=='LOCAL_FIXTURE')throw new Error('Trusted local fixture service not mounted')
    if(['bp-native-propose','bp-native-approve','bp-native-continue','bp-native-reopen'].includes(phase)){
      const demandId='local-demand',proposalId='new-account-proposal'
      const config=JSON.parse(await readFile(subjectPatch,'utf8'))
      const path=config.flatMap((x:any)=>x.insert??[]).find((x:any)=>x.id==='workbench-local-fixture')?.config?.databasePath
      if(typeof path!=='string')throw Error('Missing fixture database path')
      const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
      const owner={tenantId:'local-fixture',actorId:'local-owner',roles:['DATA_OWNER'],projectIds:['local-project'],domainIds:['sales']}
      // Trusted test host, not a model tool. Separate actors and subject-bound proofs.
      const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp||actor===owner?actor:null,
        authorizeNativeProposalReview:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,authorizationId:'fixture-bp-review'}),
        authorizeNativeProposalApproval:({principal,subjectHash,reviewHash}:any)=>({actorId:principal.actorId,subjectHash,reviewHash,humanConfirmed:true,authorizationId:'fixture-owner-approval'})})
      const missing=async(fn:()=>Promise<unknown>)=>{
        try{await fn()}catch(error){if((error as {code?:string}).code==='NOT_FOUND')return 'NOT_FOUND';throw error}
        throw Error('Expected NOT_FOUND')
      }
      const emit=(record:object)=>process.stdout.write('WORKBENCH_NATIVE_PROPOSAL '+phase+' '+JSON.stringify(record)+'\\n')
      const ref={demandId,proposalId}
      try{
        if(tools.some(n=>['reviewNativeProposal','approveNativeProposal','native_proposal_review','native_proposal_approve','registerNativeRevision','publishNativeRelease'].includes(n)))throw Error('Human authority exposed to Agent')
        if(phase==='bp-native-propose'){
          await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
          const calls:string[]=[]
          const turn=await runFixtureTurn(ctx,{task:'Investigate the empty product registry and save an unregistered ODCS/ODPS proposal. Stop for human review.',onEvent(_id,event){
            if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
          }})
          if(!turn.output||calls.at(-1)!=='native_proposal_save')throw Error('Proposal turn incomplete: '+JSON.stringify(calls))
          const proposal=JSON.parse(turn.output)
          const saved=await gateway.getNativeProposal(bp,ref)
          if(JSON.stringify(saved.proposal)!==JSON.stringify(proposal)||saved.review!==null||saved.approval!==null)throw Error('Proposal persistence or human boundary mismatch')
          const beforeRegistration=await missing(()=>gateway.getNativeRevision(owner,{ref:proposal.subject.product.ref}))
          const beforeApproval=await missing(()=>gateway.getAgreementDraft(bp,{demandId,revision:1}))
          emit({calls,proposal,beforeRegistration,beforeApproval})
        }else if(phase==='bp-native-approve'){
          const {proposal}=await gateway.getNativeProposal(bp,ref)
          const command=async(id:string)=>({...ref,commandId:id,idempotencyKey:id,subjectHash:proposal.subjectHash,expectedRevision:(await gateway.loadDemandState(bp,{demandId})).demand.revision})
          const review=await gateway.reviewNativeProposal(bp,await command('new-product-bp-review'))
          const approval=await gateway.approveNativeProposal(owner,{...await command('new-product-owner-approval'),reviewHash:review.reviewHash})
          const registered=await gateway.getNativeRevision(owner,{ref:approval.productRef})
          if(JSON.stringify(registered.ref)!==JSON.stringify(approval.productRef))throw Error('Registered reference mismatch')
          const noRelease=await missing(()=>gateway.getNativeRelease(owner,{productRef:approval.productRef}))
          emit({proposal,review,approval,noRelease})
        }else if(phase==='bp-native-continue'){
          const calls:string[]=[]
          const turn=await runFixtureTurn(ctx,{task:'Read the persisted human registration decision and prepare a provisional delivery Agreement using the exact approved references.',onEvent(_id,event){
            if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
          }})
          if(!turn.output||calls.at(-1)!=='agreement_save_draft')throw Error('Agreement turn incomplete: '+JSON.stringify(calls))
          const draft=JSON.parse(turn.output)
          const persisted=await local.getAgreementDraft({demandId,revision:draft.revision})
          emit({calls,draft,persisted})
        }else{
          const {proposal,approval}=await gateway.getNativeProposal(bp,ref)
          const draft=await local.getAgreementDraft({demandId,revision:1})
          emit({proposal,approval,draft})
        }
      }finally{gateway.close()}
    }else if(phase==='bp-source-investigate'||phase==='bp-source-reopen'){
      const demandId='local-demand'
      if(phase==='bp-source-investigate'){
        await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
        const calls:string[]=[]
        const turn=await runFixtureTurn(ctx,{task:'Read and independently verify the exact original chat quotation for local-demand.',onEvent(_id,event){
          if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
        }})
        if(!turn.output||calls.at(-1)!=='demand_load_state')throw Error('Source investigation incomplete: '+JSON.stringify(calls))
        await local.bindDemandSession({demandId,sessionId:turn.sessionId})
        const state=JSON.parse(turn.output)
        const projected=state.issues?.find((issue:any)=>issue.id==='source-quote')?.evidence
        const config=JSON.parse(await readFile(subjectPatch,'utf8'))
        const path=config.flatMap((x:any)=>x.insert??[]).find((x:any)=>x.id==='workbench-local-fixture')?.config?.databasePath
        if(typeof path!=='string')throw Error('Missing fixture database path')
        const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
        const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp?bp:null})
        try{
          const evidence=await gateway.listIssueEvidence(bp,{demandId,issueId:'source-quote'})
          if(!Array.isArray(projected)||projected.length!==1||evidence.length!==1||projected[0].contentHash!==evidence[0].contentHash||projected[0].evidenceId!==evidence[0].evidenceId||projected[0].outcome!==evidence[0].outcome)throw Error('Agent projection does not match persisted source evidence')
          process.stdout.write('WORKBENCH_SOURCE_INVESTIGATION '+JSON.stringify({calls,evidence,sessionId:turn.sessionId})+'\n')
        }finally{gateway.close()}
      }else{
        const config=JSON.parse(await readFile(subjectPatch,'utf8'))
        const path=config.flatMap((x:any)=>x.insert??[]).find((x:any)=>x.id==='workbench-local-fixture')?.config?.databasePath
        const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
        const gateway=createSqliteReviewGateway({path,authenticate:()=>bp})
        try{const evidence=await gateway.listIssueEvidence(bp,{demandId,issueId:'source-quote'});process.stdout.write('WORKBENCH_SOURCE_REOPEN '+JSON.stringify({evidence})+'\n')}finally{gateway.close()}
      }
    }else if(phase==='bp-product-reuse'){
      const demandId='local-demand'
      if(!tools.includes('product_discover')||!tools.includes('product_port_resolve'))throw Error('Product metadata tools unavailable')
      if(tools.some(name=>['publishNativeRelease','publishReservedNativeRelease','registerNativeRevision','baselineAgreement'].includes(name)))throw Error('Host authority exposed to model')
      await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
      const calls:string[]=[]
      const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand and assess whether a published CRM renewal data product can satisfy the monthly Sales review. Save a provisional proposal only.',onEvent(_id,event){
        if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
      }})
      if(!turn.output||calls.at(-1)!=='agreement_save_draft')throw Error('Product reuse turn incomplete: '+JSON.stringify(calls))
      const draft=JSON.parse(turn.output)
      const persisted=await local.getAgreementDraft({demandId,revision:draft.revision})
      await local.bindDemandSession({demandId,sessionId:turn.sessionId})
      process.stdout.write('WORKBENCH_PRODUCT_REUSE '+JSON.stringify({calls,draft,persisted,sessionId:turn.sessionId,usage:turn.usage})+'\n')
    }else if(phase==='bp-product-reopen'){
      const draft=await local.getAgreementDraft({demandId:'local-demand',revision:1})
      process.stdout.write('WORKBENCH_PRODUCT_REOPEN '+JSON.stringify({draft})+'\n')
    }else if(phase==='bp-investigate'){
      const demandId='local-demand'
      await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
      const preflight=async(name:string,args:object)=>{
        const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('preflight-'+name),name,arguments:JSON.stringify(args)}],signal:new AbortController().signal})).results[0]?.result
        if(result?.isError||typeof result?.value!=='string')throw Error('Investigation preflight '+name+': '+JSON.stringify(result))
        return JSON.parse(result.value)
      }
      const intake=await preflight('demand_load_intake',{demandId})
      if(intake.message!==(process.env.WORKBENCH_EXPLICIT_SCOPE==='1'?'销售团队按CRM客户统计每月续约客户数，不需要财务金额。':'按月分析续约率，供 BI 使用'))throw Error('Unexpected intake: '+JSON.stringify(intake))
      const profile=await preflight('data_profile',{demandId,sourceId:'contract-history',sourceRevision:1})
      if(profile.profile?.rowCount!==4||profile.profile?.latestActiveContracts!==2||profile.authorized!==false)throw Error('Unexpected profile: '+JSON.stringify(profile))
      const calls:string[]=[]
      const events:unknown[]=[]
      const startedAt=performance.now()
      const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand using the professional investigation skill. Stop at necessary human collaboration.',onEvent(_id,event){
        if(event.type!=='assistant/message')events.push(event)
        if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
      }})
      const elapsedMs=performance.now()-startedAt
      if(calls.at(-1)!==(process.env.WORKBENCH_FORMAL_AGENT==='1'?'agreement_save_draft':process.env.WORKBENCH_EXPLICIT_SCOPE==='1'?'demand_load_state':'collaboration_request')||!turn.output)throw Error('Investigation did not complete: '+JSON.stringify({calls,output:turn.output,events:events.slice(-12)}))
      await local.bindDemandSession({demandId,sessionId:turn.sessionId})
      const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('verify-investigation'),name:'demand_load_state',arguments:JSON.stringify({demandId})}],signal:new AbortController().signal})).results[0]?.result
      if(result?.isError||typeof result?.value!=='string')throw Error('Cannot verify investigation')
      const state=JSON.parse(result.value)
      const binding=await local.getDemandSession({demandId}) as {sessionId:string}
      if(binding?.sessionId!==turn.sessionId)throw Error('Investigation session binding mismatch')
      process.stdout.write('WORKBENCH_INVESTIGATION '+JSON.stringify({calls,state,sessionId:turn.sessionId,binding,usage:turn.usage,elapsedMs,toolTrace:events,finalOutput:turn.output})+'\n')
    }else if(phase==='bp-formal-reopen'){
      const demandId='local-demand'
      const draft=await local.getAgreementDraft({demandId,revision:1}) as {formalAgreement?:Record<string,unknown>;authorized?:boolean}
      if(!draft.formalAgreement||draft.authorized!==false)throw Error('Formal candidate missing on reopen')
      const artifacts=[]
      for(const field of ['intentRef','semanticRef','assessmentRef','proposalRef']){
        const ref=draft.formalAgreement[field]
        if(!ref||typeof ref!=='object')throw Error('Missing formal reference: '+field)
        const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('reopen-'+field),name:'domain_artifact_get',arguments:JSON.stringify({demandId,...ref})}],signal:new AbortController().signal})).results[0]?.result
        if(result?.isError||typeof result?.value!=='string')throw Error('Artifact reopen failed: '+field)
        artifacts.push(JSON.parse(result.value))
      }
      process.stdout.write('WORKBENCH_FORMAL_REOPEN '+JSON.stringify({draft,artifacts})+'\n')
    }else if(phase==='bp-formal-deliver'||phase==='bp-delivery-reopen'||phase==='bp-consumption-feedback'||phase==='bp-fulfillment-reopen'){
      // Test-only trusted human host; never expose these authorizers as agent tools.
      const config=JSON.parse(await readFile(subjectPatch,'utf8'))
      const path=config.flatMap((x:any)=>x.insert??[]).find((x:any)=>x.id==='workbench-local-fixture')?.config?.databasePath
      if(typeof path!=='string')throw Error('Missing fixture database path')
      const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
      let repaired=false
      const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp?bp:null,
        authorizeResolution:({principal,subjectHash,decisionId,reviewHash}:any)=>({actorId:principal.actorId,subjectHash,decisionId,reviewHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-resolution'}),
        authorizeBaseline:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'fixture-baseline'}),
        authorizeHandoff:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-handoff',ownerRole:'DATA_OWNER',developmentContext:{bindings:[],deferredIssueIds:[],evidenceRefs:[{kind:'Evidence',id:'grain-corrected',revision:1}]}}),
        // Independent fixture oracle: one active CRM account, not two active contracts.
        // A structurally passing component can still produce the wrong business count.
        verifyConsumption:({subjectHash,subject}:any)=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:repaired?'fixture:account-consumption:2':'fixture:account-consumption:1',keys:['month'],expected:[{month:'2026-11',renewalCustomers:1}],actual:[{month:'2026-11',renewalCustomers:repaired?1:2}],componentResults:subject.baseline.components.map((x:any)=>({componentId:x.id,status:'PASS'}))}),
        assessImpact:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,evidenceRef:'fixture:grain-impact:1',impacts:[{componentId:'dataset',reason:'Contract count differs from distinct CRM account count'}]}),
        authorizeRepair:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-repair',implementationRef:'fixture:distinct-accounts:2'}),
        authorizeFulfillment:({principal,subjectHash}:any)=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-fulfillment'})
      })
      const demandId='local-demand',issueId='grain'
      try{
        if(phase==='bp-formal-deliver'){
          const state=await gateway.loadDemandState(bp,{demandId})
          let revision=state.demand.revision
          const command=(key:string,extra:object={})=>({demandId,issueId,commandId:key,idempotencyKey:key,expectedRevision:revision,...extra})
          const draft=await gateway.getAgreementDraft(bp,{demandId,revision:1})
          if(draft.authorized!==false||state.issues[0]?.status!=='INVESTIGATING')throw Error('Unexpected candidate state')
          await gateway.advanceIssue(bp,command('formal-verify',{expectedIssueRevision:state.issues[0].revision,next:'VERIFYING',reason:'Review independent rule results'}));revision++
          const evidence=await gateway.listIssueEvidence(bp,{demandId,issueId})
          const failed=evidence.find((x:any)=>x.evidenceId==='grain-check'),passed=evidence.find((x:any)=>x.evidenceId==='grain-corrected')
          if(failed?.outcome!=='FAIL'||passed?.outcome!=='PASS')throw Error('Missing actual counterevidence')
          await gateway.saveIssueObligations(bp,command('formal-obligation',{obligations:[{id:'account-grain',sourceId:passed.sourceId,sourceRevision:passed.revision,method:passed.method,rule:passed.rule}]}));revision++
          const subject=await gateway.prepareIssueDecision(bp,{demandId,issueId})
          const decisionId='formal-grain-review'
          const review=await gateway.recordIssueReview(bp,command(decisionId,{decisionId,subjectHash:subject.subjectHash,choice:'ACCEPT',reason:'Reject raw physical rows; select independently verified active account grain',counterevidenceDispositions:[{rejectedEvidenceId:failed.evidenceId,rejectedEvidenceHash:failed.contentHash,replacementEvidenceId:passed.evidenceId,replacementEvidenceHash:passed.contentHash,reason:'Physical rows overcount CRM accounts'}]}));revision++
          const issue=await gateway.resolveReviewedIssue(bp,command('formal-resolve',{decisionId}));revision++
          const next=await gateway.saveAgreementDraft(bp,command('formal-draft-reviewed',{intentRevision:draft.intentRevision,intentHash:draft.intentHash,components:draft.components,nativeContracts:draft.nativeContracts,formalAgreement:{...draft.formalAgreement,revision:2,decisionRefs:[{kind:'Decision',id:decisionId,revision:1}]}}));revision++
          await gateway.advanceDemand(bp,command('formal-ready',{next:'READY_FOR_REVIEW'}));revision++
          const preflight=await gateway.prepareAgreementBaseline(bp,{demandId,draftRevision:next.revision})
          const baseline=await gateway.baselineAgreement(bp,command('formal-baseline',{draftRevision:next.revision,subjectHash:preflight.subjectHash}));revision++
          const handoff=await gateway.handoffComponent(bp,command('formal-handoff',{componentId:'dataset',agreementHash:baseline.contentHash}))
          process.stdout.write('WORKBENCH_FORMAL_DELIVERY '+JSON.stringify({issue,review,baseline,handoff})+'\n')
        }else if(phase==='bp-consumption-feedback'){
          const baseline=await gateway.getAgreementBaseline(bp,{demandId})
          let revision=(await gateway.getDemand(bp,{demandId})).revision
          const command=(key:string,extra:object={})=>({demandId,agreementHash:baseline.contentHash,commandId:key,idempotencyKey:key,expectedRevision:revision,...extra})
          const expectFailure=async(code:string,fn:()=>Promise<unknown>)=>{
            try{await fn()}catch(error){if((error as {code?:string}).code===code)return;throw error}
            throw Error('Expected rejection: '+code)
          }
          const failed=await gateway.recordConsumptionVerification(bp,command('consumption-first'));revision++
          if(failed.consumptionStatus!=='FAIL'||failed.componentStatus!=='PASS')throw Error('Business counterexample not detected')
          await expectFailure('VERIFICATION_FAILED',()=>gateway.fulfillDemand(bp,command('fulfill-too-early',{verificationRevision:failed.revision})))
          const invalidations=await gateway.invalidateComponents(bp,command('invalidate-grain',{verificationRevision:failed.revision}));revision++
          await expectFailure('COMPONENT_REPAIR_REQUIRED',()=>gateway.recordConsumptionVerification(bp,command('verify-before-repair')))
          const repair=await gateway.rehandoffComponent(bp,command('repair-grain',{componentId:'dataset',verificationRevision:failed.revision}));revision++
          repaired=true
          const passed=await gateway.recordConsumptionVerification(bp,command('consumption-corrected'));revision++
          await expectFailure('STALE_CONFIRMATION',()=>gateway.fulfillDemand(bp,command('fulfill-stale',{verificationRevision:failed.revision})))
          const fulfillment=await gateway.fulfillDemand(bp,command('fulfill-corrected',{verificationRevision:passed.revision}))
          process.stdout.write('WORKBENCH_CONSUMPTION_FEEDBACK '+JSON.stringify({baseline,failed,invalidations,repair,passed,fulfillment})+'\n')
        }else if(phase==='bp-fulfillment-reopen'){
          const baseline=await gateway.getAgreementBaseline(bp,{demandId})
          const verifications=await gateway.listConsumptionVerifications(bp,{demandId})
          const invalidations=await gateway.listComponentInvalidations(bp,{demandId})
          const fulfillment=await gateway.getFulfillment(bp,{demandId})
          const status=(await gateway.getDemand(bp,{demandId})).status
          process.stdout.write('WORKBENCH_FULFILLMENT_REOPEN '+JSON.stringify({baseline,verifications,invalidations,fulfillment,status})+'\n')
        }else{
          const baseline=await gateway.getAgreementBaseline(bp,{demandId})
          const handoffs=await gateway.listComponentHandoffs(bp,{demandId})
          const review=await gateway.getIssueReview(bp,{demandId,decisionId:'formal-grain-review'})
          process.stdout.write('WORKBENCH_DELIVERY_REOPEN '+JSON.stringify({baseline,handoff:handoffs[0],review})+'\n')
        }
      }finally{gateway.close()}
    }else if(phase==='bp-verify-answer'){
      const before=await local.getAgreementDraft({demandId:'local-demand',revision:1})
      const after=await local.getAgreementDraft({demandId:'local-demand',revision:2})
      process.stdout.write('WORKBENCH_PERSISTED_AGREEMENTS '+JSON.stringify({before,after})+'\n')
    }else if(phase==='bp-drafts'||phase==='bp-reopen'||phase==='bp-agent'||phase==='bp-collab'||phase==='bp-wait'){
      const demandId='local-demand'
      const invoke=async(name:string,args:object)=>{
        const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('bp-'+name),name,arguments:JSON.stringify(args)}],signal:new AbortController().signal})).results[0]?.result
        if(result?.isError||typeof result?.value!=='string')throw Error('BP tool failed: '+name)
        return JSON.parse(result.value)
      }
      if(!tools.includes('intent_save_draft')||!tools.includes('agreement_save_draft')||tools.includes('verification_execute'))throw Error('Unexpected BP capabilities')
      if(phase==='bp-drafts'){
        await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
        const intent=await invoke('intent_save_draft',{demandId,requestJson:JSON.stringify({commandId:'intent',idempotencyKey:'intent',expectedRevision:2,intent:{goal:'Monthly renewal',consumptionRequirements:[{scenario:'BI review'}]}})})
        const draft=await invoke('agreement_save_draft',{demandId,requestJson:JSON.stringify({commandId:'draft',idempotencyKey:'draft',expectedRevision:3,intentRevision:intent.revision,intentHash:intent.contentHash,components:[{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{month:'required'}}]})})
        if(draft.authorized!==false)throw Error('Draft unexpectedly authorized')
      }
      if(phase==='bp-drafts'&&process.env.WORKBENCH_NATIVE_CONTRACT==='1'){
        const component={id:'dataset',revision:1,type:'DATASET',action:'CREATE',workScope:'DATA',consumptionRefs:['monthly'],gapRefs:['missing-data'],specification:{type:'DATASET',grain:'one account per month',schemaRef:'fixture:account:1',sourceBindings:'fixture:contracts:1',calculation:'distinct active account',quality:'unique account and month',access:'project scoped',freshness:'15 minutes'},dependsOn:[],ownerRef:'fixture:owner',obligationIds:['verify-count'],lifecycle:'CONTINUOUS',exitCondition:'owner retires product'}
        const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'fixture-contract',version:'1.0.0'}
        const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'fixture-product',version:'1.0.0',outputPorts:[{name:'accounts',id:'accounts-port',contractId:contract.id}]}
        const canonical=(x:unknown):string=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical((x as Record<string,unknown>)[k])).join(',')+'}':JSON.stringify(x)
        const hash=(x:unknown)=>createHash('sha256').update(canonical(x)).digest('hex')
        const nativeContracts={version:1,product,contracts:[contract],bindings:[{componentId:component.id,componentRevision:1,portId:'accounts-port',productId:product.id,productVersion:product.version,productHash:hash(product),contractId:contract.id,contractVersion:contract.version,contractHash:hash(contract)}]}
        const state=await invoke('demand_load_state',{demandId})
        const draft=await invoke('agreement_save_draft',{demandId,requestJson:JSON.stringify({commandId:'native-draft',idempotencyKey:'native-draft',expectedRevision:state.demand.revision,intentRevision:state.intent.revision,intentHash:state.intent.contentHash,components:[component],nativeContracts,authorized:true})})
        if(draft.authorized!==false||!draft.nativeContracts||hash(draft.nativeContracts)!==hash(nativeContracts)||hash(draft.components)!==hash([component]))throw Error('Native contract or typed component lost at tool boundary')
        const persisted=await local.getAgreementDraft({demandId,revision:draft.revision})
        if(hash(persisted)!==hash(draft))throw Error('Native contract draft persistence mismatch')
        process.stdout.write('WORKBENCH_NATIVE_CONTRACT '+JSON.stringify({draft,persisted})+'\n')
      }
      if(phase==='bp-agent'||phase==='bp-collab'||phase==='bp-wait'){
        await local.claim({demandId,expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
        const calls:string[]=[]
        const turn=await runFixtureTurn(ctx,{task:'Prepare a provisional delivery agreement for local-demand.',onEvent(_id,event){
          if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
        }})
        let rejected=false
        try{await local.bindDemandSession({demandId,sessionId:'nonexistent-session'})}
        catch(error){if(String(error).includes('LIVE_SESSION_REQUIRED'))rejected=true;else throw error}
        if(!rejected)throw Error('Nonexistent session binding accepted')
        await local.bindDemandSession({demandId,sessionId:turn.sessionId})
        const recovery=await local.recoverLiveSessions()
        if(JSON.stringify(recovery)!==JSON.stringify({discovered:0,acknowledged:0,failedDemandIds:[]}))throw Error('Unexpected pending events')
        if(JSON.stringify(calls)!==JSON.stringify(['demand_load_state','intent_save_draft','agreement_save_draft']))throw Error('Unexpected BP agent tool sequence')
        process.stdout.write('WORKBENCH_BP_AGENT '+JSON.stringify({calls,output:JSON.parse(turn.output)})+'\n')
        if(phase==='bp-collab'||phase==='bp-wait'){
          const state=await invoke('demand_load_state',{demandId})
          await invoke('issue_report',{demandId,requestJson:JSON.stringify({commandId:'issue',idempotencyKey:'issue',expectedRevision:state.demand.revision,issueId:'scope',question:'Which scope?',intentRevision:state.intent.revision,intentHash:state.intent.contentHash})})
          const q=await invoke('collaboration_request',{demandId,requestJson:JSON.stringify({commandId:'request',idempotencyKey:'request',expectedRevision:state.demand.revision+1,issueId:'scope',requestId:'scope-review',targetRole:'BUSINESS',reason:'Business scope choice'})})
          // A separate BUSINESS profile process performs the answer.
          await writeFile(process.env.WORKBENCH_COLLAB_READY!,JSON.stringify({requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash}),{mode:0o600})
          if(phase==='bp-wait'){
            const agent=ctx.agents.list().find(a=>a.session.id===turn.sessionId)
            if(!agent||await ctx.sessions.flush(agent.session)!==true)throw Error('Session not durable')
            const waiting=await invoke('demand_load_state',{demandId})
            if(waiting.issues[0]?.status!=='WAITING_DECISION'||waiting.collaboration[0]?.status!=='OPEN')throw Error('Waiting state not persisted')
            process.stdout.write('WORKBENCH_WAITING '+JSON.stringify({sessionId:turn.sessionId})+'\n')
          }else{
          let denied=false
          try{await local.getCollaboration({requestId:q.id})}
          catch(error){if((error as {code?:string}).code==='FORBIDDEN')denied=true;else throw error}
          if(!denied)throw Error('BP unexpectedly accessed recipient-only endpoint')
          const readAnswer=async()=>{
            const current=await invoke('demand_load_state',{demandId})
            return current.collaboration.find((item:{id:string})=>item.id===q.id)
          }
          const deadline=Date.now()+60000
          while(Date.now()<deadline){
            if((await readAnswer())?.status==='ANSWERED')break
            await new Promise(resolve=>setTimeout(resolve,100))
          }
          const answered=await readAnswer()
          if(answered?.status!=='ANSWERED')throw Error('Business answer timeout')
          const first=await local.recoverLiveSessions()
          const replay=await local.recoverLiveSessions()
          const agent=ctx.agents.list().find(a=>a.session.id===turn.sessionId)
          if(!agent)throw Error('Missing BP agent')
          const inserted=agent.session.snapshotEvents().filter(e=>e.type==='agent/inbox/spliced').flatMap(e=>e.data.inserted).filter(m=>m.id.startsWith('workbench-resume:'))
          const history=await agent.session.readEvents()
          const saved=history.filter(e=>e.type==='assistant/message').flatMap(e=>e.data.message.content).filter(b=>b.type==='tool-call'&&b.name==='agreement_save_draft').map(b=>JSON.parse(JSON.parse(b.arguments).requestJson))
          if(!saved.some(r=>r.commandId==='draft-after-answer'&&r.components[0].specification.scope==='Sales'))throw Error('Agent did not apply business answer')
          const latest=await invoke('demand_load_state',{demandId})
          process.stdout.write('WORKBENCH_SAME_STORE '+JSON.stringify({first,replay,count:inserted.length,status:latest.issues[0]?.status,revision:latest.demand.revision})+'\n')
          }
        }

      }
      const state=await invoke('demand_load_state',{demandId})
      process.stdout.write('WORKBENCH_BP_PROBE '+JSON.stringify({phase,state})+'\n')
    }else if(phase==='bp-resume-answer'){
      const demandId='local-demand'
      const binding=await local.getDemandSession({demandId}) as {sessionId:string}
      if(!binding?.sessionId)throw Error('Missing persisted demand binding')
      // Loader settlement precedes asynchronous native session publication.
      // Subscribe first, then recheck, and never inject a synthetic user turn.
      const agent=await new Promise<ReturnType<typeof ctx.agents.list>[number]>((resolve,reject)=>{
        const timer=setTimeout(()=>{dispose();reject(Error('Bound native session publication timeout'))},15000)
        const check=()=>{
          const candidate=ctx.agents.list().find(a=>a.session.id===binding.sessionId)
          if(candidate){clearTimeout(timer);dispose();resolve(candidate)}
        }
        const dispose=ctx.on('agent/created',check)
        check()
      })
      await agent.whenIdle()
      await local.bindDemandSession({demandId,sessionId:binding.sessionId})
      const first=await local.recoverLiveSessions()
      const replay=await local.recoverLiveSessions()
      const after=await local.getAgreementDraft({demandId,revision:2})
      process.stdout.write('WORKBENCH_RESTART_RECOVERY '+JSON.stringify({sessionId:agent.session.id,first,replay,after})+'\n')
    }else if(phase==='business-answer'){
      if(tools.includes('intent_save_draft'))throw Error('Business professional tool exposed')
      const request=JSON.parse(await readFile(process.env.WORKBENCH_COLLAB_READY!,'utf8'))
      const question=await local.getCollaboration({requestId:request.requestId}) as {status:string}
      if(question.status!=='OPEN')throw Error('Expected open collaboration')
      await local.answerCollaboration({...request,answer:'Sales',commandId:'answer',idempotencyKey:'answer'})
      process.stdout.write('WORKBENCH_BUSINESS_ANSWERED\n')
    }else if(phase==='agent'||phase==='agent-resume'||phase==='native-receiver'){
      if(phase==='agent'||phase==='native-receiver')await local.submit({demandId:'agent-demand',title:'续约率', projectId:'local-project',commandId:'agent-command',idempotencyKey:'agent-key',intake:{message:'分析财务与销售续约率差异',sourceRefs:[],attachments:[]}})
      let inbox=false
      let completed=false
      const calls:Array<{name:string;demandId?:string}>=[]
      const turn=await runFixtureTurn(ctx,{task:phase==='agent-resume'?'Reanalyze persisted demand agent-demand. Use the requirement analysis tool and report its result.':'Analyze persisted demand agent-demand. Use the requirement analysis tool and report its result.',onEvent(_id,event){
        if(event.type==='agent/inbox/spliced')inbox=true
        if(event.type==='assistant/message'){
          for(const block of event.data.message.content){
            if(block.type==='tool-call'){
              let demandId:string|undefined
              try{demandId=JSON.parse(block.arguments).demandId}catch{}
              calls.push({name:block.name,demandId})
            }
          }
        }
        // Match the durable terminal event, not a final-text success marker.
        if(event.type==='turn/end'){
          completed=event.data.reason.kind==='completed'
        }
      }})
      if(!calls.some(call=>call.name==='requirement_context_analyze'))throw new Error('Agent did not call requirement_context_analyze')
      const output=JSON.parse(turn.output)
      const agent=ctx.agents.list().find(a=>a.session.id===turn.sessionId)
      if(!agent)throw new Error('Completed Agent session missing')
      if(phase==='native-receiver'){
        const receiver=createNativeResumeReceiver({agents:ctx.agents,sessions:ctx.sessions,resumeOptions:async()=>{throw Error('live agent expected')},retainHandle:()=>{throw Error('unexpected resume')}})
        const business={tenantId:'fixture',actorId:'business',roles:['BUSINESS'],projectIds:['p']}
        const bp={...business,actorId:'bp',roles:['DATA_BP']}
        const gateway=createSqliteReviewGateway({path:'collaboration-fixture.db',authenticate:actor=>actor===business||actor===bp?actor:null})
        let eventId:string
        try{
          const demandId='agent-demand'
          await gateway.submitDemand(business,{demandId,projectId:'p',title:'Renewal',commandId:'s',idempotencyKey:'s',intake:{message:'Monthly renewal',sourceRefs:[],attachments:[]}})
          await gateway.advanceDemand(bp,{demandId,expectedRevision:1,next:'ANALYZING',commandId:'c',idempotencyKey:'c'})
          await gateway.bindDemandSession(bp,{demandId,sessionId:turn.sessionId})
          const intent=await gateway.saveIntentDraft(bp,{demandId,expectedRevision:2,commandId:'i',idempotencyKey:'i',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Dashboard'}]}})
          await gateway.reportIssueDraft(bp,{demandId,expectedRevision:3,commandId:'q',idempotencyKey:'q',issueId:'scope',question:'Which scope?',intentRevision:1,intentHash:intent.contentHash})
          const q=await gateway.requestIssueCollaboration(bp,{demandId,expectedRevision:4,commandId:'r',idempotencyKey:'r',issueId:'scope',requestId:'review',targetRole:'BUSINESS',reason:'Business choice'})
          const host=createCollaborationResumeHost({gateway,deliver:receiver,bpContext:bp})
          const before=await host.start()
          const answered=await host.answer(business,{requestId:q.id,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Sales',commandId:'a',idempotencyKey:'a'})
          const first=answered.recovery
          const replay=await host.start()
          await host.close()
          const inserted=agent.session.snapshotEvents().filter(e=>e.type==='agent/inbox/spliced').flatMap(e=>e.data.inserted).filter(m=>m.id.startsWith('workbench-resume:'))
          if(inserted.length!==1)throw Error('Expected one recovery event')
          eventId=inserted[0].id.slice('workbench-resume:'.length)
          const state=await gateway.loadDemandState(bp,{demandId})
          process.stdout.write('WORKBENCH_COLLABORATION '+JSON.stringify({before,first,replay,status:state.issues[0]?.status})+'\n')
        }finally{gateway.close()}
        const count=agent.session.snapshotEvents().filter(e=>e.type==='agent/inbox/spliced'&&e.data.inserted.some(m=>m.id==='workbench-resume:'+eventId)).length
        if(count!==1)throw Error('Native resume delivery was not deduplicated')
        process.stdout.write('WORKBENCH_NATIVE_RECEIVER '+JSON.stringify({count})+'\n')
      }
      const history=await agent.session.readEvents()
      await writeFile('workbench-history-'+phase+'.json',JSON.stringify(history),{mode:0o600})
      process.stdout.write('WORKBENCH_AGENT_PROBE '+JSON.stringify({sessionId:turn.sessionId,inbox,calls,completed,usage:turn.usage,output})+'\n')
    }else{
    if(phase==='submit')await local.submit({demandId:'local-demand',title:'续约率', projectId:'local-project',commandId:'local-command',idempotencyKey:'local-key',intake:{message:process.env.WORKBENCH_EXPLICIT_SCOPE==='1'?'销售团队按CRM客户统计每月续约客户数，不需要财务金额。':'按月分析续约率，供 BI 使用',sourceRefs:[],attachments:process.env.WORKBENCH_SOURCE_PROVENANCE==='1'?[(await import('../../../../../workbench/requirements/src/fixture-source-material.mjs')).fixtureSourceRef]:[]}})
    const response=await ctx.tools.execute({
     calls:[{type:'tool-call',id:brandString<ToolCallId>('local-'+phase),name:'requirement_context_analyze',arguments:JSON.stringify({demandId:'local-demand'})}],
     signal:new AbortController().signal
    })
    const result=response.results[0]?.result
    if(result?.isError||typeof result?.value!=='string')throw new Error('Local analysis failed')
    const output=JSON.parse(result.value)
    process.stdout.write('WORKBENCH_LOCAL_PROBE '+JSON.stringify({phase,fixture:true,authorized:output.authorized,message:output.intake.message,demandId:output.demandId,evidence:output.evidence,readiness:output.readiness})+'\n')
    }
  }else{
  const entry = [...ctx.loader.entries()].find(candidate => candidate.options.id === 'workbench-requirement-diagnostics')
  if (entry?.fiber === undefined) throw new Error('Workbench Loader entry is missing')
  await entry.fiber.await()
  if (!ctx.tools.getAll().some(tool => tool.name === 'requirement_plan_diagnostics')) {
    throw new Error('Workbench tool was not registered on the shipped profile')
  }
  const response = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: brandString<ToolCallId>('workbench-profile-smoke'),
      name: 'requirement_plan_diagnostics',
      arguments: JSON.stringify({
        planJson: JSON.stringify({ components: [], consumptionIds: [], gapIds: [], obligationIds: [] }),
      }),
    }],
    signal: new AbortController().signal,
  })
  const result = response.results[0]?.result
  if (result?.isError || typeof result?.value !== 'string') {
    throw new Error('Workbench diagnostic tool dispatch failed')
  }
  const output = JSON.parse(result.value) as { kind: string; errors: string[]; canCommit: boolean }
  if (output.kind !== 'NON_AUTHORITATIVE_DIAGNOSTIC'
    || !output.errors.includes('EMPTY_PLAN') || output.canCommit !== false) {
    throw new Error('Workbench diagnostic returned an unsafe or incorrect result')
  }
  process.stdout.write('WORKBENCH_PROFILE_PROBE ' + JSON.stringify({
    loaderActive: true, toolRegistered: true, output, canCommit: false,
  }) + '\n')
  }
} finally {
  await ctx.fiber.dispose()
}
