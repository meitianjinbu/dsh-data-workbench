/** Real shipped headless-profile Loader probe for the Workbench diagnostics plugin. */
import type {} from '@deepseek-ai/dsh-tools'
import {writeFile,readFile} from 'node:fs/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import {createSqliteReviewGateway} from '../../../../../workbench/requirements/src/sqlite-gateway.mjs'
import {installDataOSAuthority} from '../../../../../workbench/requirements/src/dataos-host-plugin.ts'
import type {Agent} from '@deepseek-ai/dsh-agent'
import {createDataOSRuntimePlugin} from '../../../../../workbench/requirements/src/dataos-runtime-plugin.ts'
import {createProfessionalPlatformPolicy,type ProfessionalPlatformGrant} from '../../../../../workbench/requirements/src/dataos-platform-policy.ts'
import {installDataOSScopedExecution} from '../../../../../workbench/requirements/src/dataos-scoped-execution.ts'
import {createDataOSAuthority} from '../../../../../workbench/requirements/src/dataos-authority.ts'
import {createScopedAgentAnalysis} from '../../../../../workbench/requirements/src/dataos-scoped-agent-analysis.ts'
import {seedFixtureNativeProducts,authorizeFixtureProductMetadata} from '../../../../../workbench/requirements/src/fixture-native-products.mjs'
import {readAnalysisFrame} from '../../../../../workbench/requirements/src/dataos-analysis-reader.ts'
import {readPortFrame} from '../../../../../workbench/requirements/src/dataos-port-reader.ts'
import {validatePortCandidate} from '../../../../../workbench/requirements/src/dataos-candidate.ts'
import {orderFormalFixture} from '../../../../../workbench/requirements/tests/fixtures/order-formal.ts'
import {professionalScope,professionalReference} from '../../../../../packages/extensions/dataos/src/professional-work.ts'
import {nativeDocumentHash} from '../../../../../workbench/requirements/src/native-contracts.mjs'
import type {PortRequest,SaveCandidateRequest} from '../../../../../packages/extensions/dataos/src/types.ts'
const record=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value)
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
/** Test-only host-side handoff after the real Agent investigation.
 * No publication or production identity implied; exercise the same gateway, validator
 * used by the product, not a synthetic contract implementation. */
async function candidateProbe(draft:unknown,mode:'save'|'reopen',sessionId?:string){
  if(!record(draft)||!record(draft.productChangeSet)||!Array.isArray(draft.productChangeSet.changes))throw Error('Missing native product plan')
  const change=draft.productChangeSet.changes[0]
  if(!record(change)||!Array.isArray(change.bindings)||!record(change.bindings[0]))throw Error('Missing native port binding')
  const demandId='local-demand'
  const args={demandId,requestJson:JSON.stringify({productRef:change.baseProductRef,releaseHash:change.baseReleaseHash,portId:change.bindings[0].portId})}
  const signal=new AbortController().signal
  const resolved=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('candidate-'+mode+'-resolve'),name:'product_port_resolve',arguments:JSON.stringify(args)}],signal})).results[0]?.result
  if(resolved?.isError||typeof resolved?.value!=='string')throw Error('Candidate tool result unavailable')
  const envelope:unknown=JSON.parse(resolved.value)
  const requested:unknown=JSON.parse(args.requestJson)
  if(!record(envelope)||envelope.demandId!==demandId||envelope.authorized!==false||envelope.dataAccessGranted!==false||!record(envelope.result)||!record(requested))throw Error('Invalid tool receipt')
  const result=envelope.result
  const ref=result.productRef,contractRef=result.contractRef
  if(!record(ref)||ref.kind!=='DataProduct'||typeof ref.domainId!=='string'||typeof ref.id!=='string'||typeof ref.version!=='string'||typeof ref.contentHash!=='string'||!record(contractRef)||typeof contractRef.id!=='string'||typeof contractRef.version!=='string'||typeof contractRef.contentHash!=='string'||typeof result.portId!=='string'||typeof result.releaseHash!=='string'||result.authorized!==false||result.dataAccessGranted!==false||result.portId!==requested.portId||result.releaseHash!==requested.releaseHash||nativeDocumentHash(ref)!==nativeDocumentHash(requested.productRef)||nativeDocumentHash(result.contract)!==contractRef.contentHash)throw Error('Exact tool reference rejected')
  const port:PortRequest={demandId,portId:result.portId,releaseHash:result.releaseHash,productRef:{kind:'DataProduct',domainId:ref.domainId,id:ref.id,version:ref.version,contentHash:ref.contentHash}}
  const reference={portId:port.portId,productId:ref.id,productVersion:ref.version,contractId:contractRef.id,contractVersion:contractRef.version,baseHash:contractRef.contentHash}
  const config=JSON.parse(await readFile(subjectPatch!,'utf8'))
  const path=config.flatMap((x:any)=>x.insert??[]).find((x:any)=>x.id==='workbench-local-fixture')?.config?.databasePath
  if(typeof path!=='string')throw Error('Missing fixture database path')
  const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
  const denied={...bp,projectIds:['other-project']}
  const gateway=createSqliteReviewGateway({path,authenticate:actor=>actor===bp?bp:actor===denied?denied:null,authorizeProductMetadata:authorizeFixtureProductMetadata})
  try{
    const roster=await gateway.listAssignedWork(bp)
    const work=roster.items.find(item=>item.demandId===demandId)
    if(!work?.sessionId||work.projectId!=='local-project'||(sessionId!==undefined&&sessionId!==work.sessionId))throw Error('Exact persisted session binding unavailable')
    const frame=await readPortFrame(gateway,bp,port,signal)
    if(frame.status!=='available')throw Error('Authorized port unavailable')
    const view:unknown=JSON.parse(frame.viewJson)
    if(!record(view)||!record(view.contract)||!record(view.contractRef)||view.contractRef.contentHash!==reference.baseHash||nativeDocumentHash(view.contract)!==reference.baseHash)throw Error('Port projection mismatch')
    const request={port,baseHash:reference.baseHash}
    const edited={...view.contract,description:{...(record(view.contract.description)?view.contract.description:{}),purpose:'Verified fixture candidate for monthly CRM renewal review'}}
    const documentJson=JSON.stringify(edited)
    if(mode==='save'){
      const validation=await validatePortCandidate(gateway,bp,{...request,documentJson},signal)
      const demand=await gateway.getDemand(bp,{demandId})
      if(validation.status!=='valid'||validation.baseHash!==reference.baseHash)throw Error('Candidate validation failed')
      const command:SaveCandidateRequest={port,baseHash:reference.baseHash,documentJson,candidateHash:validation.candidateHash,expectedRevision:demand.revision,commandId:'v5-fixture-contract-candidate',idempotencyKey:'v5-fixture-contract-candidate'}
      const receipt=await gateway.saveContractChangeCandidate(bp,command)
      if(!record(receipt)||receipt.status!=='CANDIDATE'||receipt.authorized!==false||typeof receipt.id!=='string'||typeof receipt.contentHash!=='string'||typeof receipt.candidateHash!=='string'||typeof receipt.aggregateRevision!=='number'||receipt.candidateHash!==command.candidateHash||receipt.aggregateRevision!==command.expectedRevision+1||!/^[a-f0-9]{64}$/.test(receipt.contentHash))throw Error('Candidate receipt mismatch')
    }
    const list=await gateway.listContractChangeCandidates(bp,request)
    const item=list?.candidates[0]
    if(list.status!=='available'||list.demandId!==demandId||list.baseHash!==reference.baseHash||list.projectId!==work.projectId||list.candidates.length!==1||!item)throw Error('Authorized candidate discovery mismatch')
    const saved=await gateway.getContractChangeCandidate(bp,{demandId,id:item.id})
    if(!record(saved)||saved.contentHash!==item.contentHash)throw Error('Candidate receipt not recovered')
    const restored=saved.document
    if(!record(restored)||restored.id!==item.id||restored.demandId!==demandId||restored.projectId!==work.projectId||restored.authorized!==false||!record(restored.base)||!record(restored.base.contractRef)||restored.base.contractRef.contentHash!==reference.baseHash||nativeDocumentHash(restored)!==item.contentHash||nativeDocumentHash(restored.document)!==item.candidateHash||nativeDocumentHash(restored.document)!==nativeDocumentHash(edited))throw Error('Candidate content not recovered')
    let rejected=false
    try{await gateway.listContractChangeCandidates(denied,request)}catch{rejected=true}
    if(!rejected||(await gateway.listAssignedWork(denied)).items.length)throw Error('Cross-project disclosure')
    process.stdout.write('WORKBENCH_V5_CANDIDATE '+JSON.stringify({mode,sessionId:work.sessionId,projectId:work.projectId,demandId,reference,candidate:item,restored:true,denied:rejected,authorized:false})+'\n')
  }finally{gateway.close()}
}

try {
  if(phase==='professional-agent-review'){
    const path=process.env.WORKBENCH_SCOPED_DB
    if(!path)throw Error('Missing professional fixture database')
    const demandId='professional-order-demand',projectId='local-project',tenantId='local-fixture'
    const bp={tenantId,actorId:'bp',roles:['DATA_BP'],projectIds:[projectId]}
    const business={tenantId,actorId:'business',roles:['BUSINESS'],projectIds:[projectId]}
    const developer={tenantId,actorId:'developer',roles:['DATA_DEVELOPER'],projectIds:[projectId]}
    const order=orderFormalFixture(tenantId,demandId,true)
    let bpPolicyCalls=0,platformGrant:ProfessionalPlatformGrant|undefined
    await ctx.plugin(createDataOSRuntimePlugin({
      host:{path,authorizeProductMetadata:authorizeFixtureProductMetadata,
       resolveProfessionalPlatforms:createProfessionalPlatformPolicy({origins:{DATAWORKS:['https://dataworks.workspace.test'],FLINK:['https://flink.workspace.test']},source:{read:()=>platformGrant}}),
       authorizeBaseline:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'professional-fixture-baseline'}),
       authorizeHandoff:({principal,subjectHash,subject})=>{
        const componentId=record(subject)&&record(subject.component)?subject.component.id:undefined
        if(componentId!=='order_metric'&&componentId!=='order_event_completeness')throw Error('Unexpected handoff')
        return {actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'professional-fixture-handoff',ownerRole:'DATA_DEVELOPER',recipient:{tenantId,projectId,actorId:developer.actorId,role:'DATA_DEVELOPER'},developmentContext:order.developmentContext(componentId)}
       }},
      connector:{async search(){return []}},authorizeAgent:()=>{bpPolicyCalls++;return null},enableProfessionalAgents:true,enableProfessionalDelegation:true,
    }))
    const runtime=ctx.dataosRuntime,authority=runtime.authority,gateway=authority.gateway
    const peer=()=>({signal:new AbortController().signal})
    const businessPeer=peer(),bpPeer=peer(),agentPeer=peer(),userPeer=peer()
    for(const [p,principal] of [[businessPeer,business],[bpPeer,bp],[userPeer,developer]] as const)authority.bind(p,principal,Date.now()+120000)
    const revokeAgent=authority.bind(agentPeer,developer,Date.now()+120000)
    const b=authority.lease(businessPeer)!,p=authority.lease(bpPeer)!,u=authority.lease(userPeer)!
    const command=(id:string)=>({demandId,commandId:id,idempotencyKey:id})
    await gateway.submitDemand(b.context,{...command('submit'),projectId,title:'订单实时链路需求',intake:{message:'订单实时链路时效',sourceRefs:[],attachments:[]}})
    await gateway.advanceDemand(p.context,{...command('claim'),expectedRevision:1,next:'ANALYZING'})
    const intent=await gateway.saveIntentDraft(p.context,{...command('intent'),expectedRevision:2,intent:{goal:'监控订单数据到达时效',consumptionRequirements:[{scenario:'实时经营看板'}]}})
    let revision=3
    for(const artifact of order.documents)await gateway.saveDomainArtifact(p.context,{...command('artifact-'+artifact.kind),expectedRevision:revision++,kind:artifact.kind,document:artifact.document})
    await gateway.saveAgreementDraft(p.context,{...command('draft'),expectedRevision:revision++,intentRevision:1,intentHash:intent.contentHash,components:order.components,formalAgreement:order.agreement})
    await gateway.advanceDemand(p.context,{...command('review'),expectedRevision:revision++,next:'READY_FOR_REVIEW'})
    const ready=await gateway.prepareAgreementBaseline(p.context,{demandId,draftRevision:1})
    const baseline=await gateway.baselineAgreement(p.context,{...command('baseline'),expectedRevision:revision++,draftRevision:1,subjectHash:ready.subjectHash})
    for(const componentId of ['order_metric','order_event_completeness'])await gateway.handoffComponent(p.context,{...command('handoff-'+componentId),expectedRevision:revision++,agreementHash:baseline.contentHash,componentId})
    const before=await gateway.listProfessionalWork(u.context)
    if(before.status!=='available'||before.items.length!==2)throw Error('Missing recipient work')
    const metric=before.items.find(item=>item.componentId==='order_metric')
    const other=before.items.find(item=>item.componentId==='order_event_completeness')
    const scope=metric&&professionalScope(metric),otherScope=other&&professionalScope(other)
    if(!scope||!otherScope)throw Error('Missing exact scope')
    // Resolve a current deployment grant from the actual SQLite recipient scope.
    // The fixture URLs demonstrate the Host boundary, not enterprise login.
    const targets:ProfessionalPlatformGrant['targets']=[{id:'fixture-dw',platform:'DATAWORKS',label:'DataWorks 研发',url:'https://dataworks.workspace.test/orders'}, {id:'fixture-flink',platform:'FLINK',label:'Flink 研发',url:'https://flink.workspace.test/orders'}]
    platformGrant={tenantId,actorId:developer.actorId,scope,expiresAt:Date.now()+120000,targets}
    const platformFrame=await ctx.dataosAuthority.listProfessionalWork!(u.context,u.signal)
    if(platformFrame.status!=='available'||nativeDocumentHash(platformFrame.items.find(item=>item.componentId==='order_metric')?.platformTargets)!==nativeDocumentHash(targets)||
       platformFrame.items.find(item=>item.componentId==='order_event_completeness')?.platformTargets)throw Error('Platform binding did not preserve exact handoff isolation')
    const deadline=Date.now()+15000
    let agent=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')
    while(!agent&&Date.now()<deadline){await new Promise(r=>setTimeout(r,50));agent=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')}
    if(!agent||!runtime.bindProfessionalAgent)throw Error('Missing dedicated native Agent')
    await agent.whenIdle()
    const readName='professional_context_read',focusName='professional_focus_suggest'
    const names=()=>ctx.tools.getAll(agent).map(t=>t.name)
    const absentBefore=!names().includes(readName)&&!names().includes(focusName)&&!ctx.tools.get(readName)
    if(!absentBefore)throw Error('Unbound professional tools exposed')
    await runtime.bindProfessionalAgent(agent,agentPeer,scope)
    const scopedCatalog=names().includes(readName)&&names().includes(focusName)&&!ctx.tools.get(readName)
    if(!scopedCatalog)throw Error('Professional tools not scoped')
    const reference=professionalReference(metric!)
    if(!reference)throw Error('Missing current professional reference')
    const readHost=()=>ctx.dataosAuthority.listProfessionalWork!(u.context,u.signal)
    const reviewStart=agent.session.seq
    const request={reference,requestId:'professional-fixture-delegation',question:'查看当前订单研发交接，建议定位到需核查的契约义务。'}
    const beforeDelegation=await readHost()
    if(beforeDelegation.status!=='available'||beforeDelegation.items.find(item=>item.componentId==='order_metric')?.review?.status!=='READY'||beforeDelegation.items.find(item=>item.componentId==='order_event_completeness')?.review)throw Error('Wrong delegation eligibility')
    const calls:string[]=[]
    let output='',inputTokens=0
    const dispose=ctx.on('session/event',(session,event)=>{
      if(session!==agent?.session||event.type!=='assistant/message')return
      for(const block of event.data.message.content){
       if(block.type==='tool-call')calls.push(block.name)
       else if(block.type==='text')output+=block.text
      }
      inputTokens+=event.data.usage?.inputTokens??0
    })
    const delegate=ctx.dataosAuthority.delegateProfessionalReview!
    try{
     const denied=await delegate(p.context,request,p.signal)
     if(denied.status!=='unavailable')throw Error('BP peer accepted professional delegation')
     const accepted=await delegate(u.context,request,u.signal)
     const repeated=await delegate(u.context,request,u.signal)
     if(accepted.status!=='accepted'||repeated.status!=='accepted')throw Error('Authorized delegation rejected')
     await agent.whenIdle()
    }finally{dispose()}
    const journal=await agent.session.readEvents(reviewStart)
    const auditLinked=journal.some(event=>event.type==='user/message'&&event.data.content.some(block=>block.type==='text'&&block.text.includes(request.requestId)&&block.text.includes(request.reference.subjectHash)&&block.text.includes(request.question)))&&journal.filter(event=>event.type==='turn/end'&&event.data.reason.kind==='completed').length===1
    if(!auditLinked)throw Error('Delegated native Session is missing exact review identity or completed turn')
    const focus=JSON.parse(output)
    if(focus.target!=='input'||focus.obligationId!=='order-lag-obligation'||focus.reference.componentId!=='order_metric'||focus.authorized!==false)throw Error('Native focus receipt mismatch')
    let advised=await readHost()
    const settleDeadline=Date.now()+10000
    while(advised.status==='available'&&advised.items.find(item=>item.componentId==='order_metric')?.review?.status==='RUNNING'&&Date.now()<settleDeadline){
      await new Promise(resolve=>setTimeout(resolve,25));advised=await readHost()
    }
    if(advised.status!=='available'||advised.items.find(item=>item.componentId==='order_metric')?.review?.status!=='ADVISED'||nativeDocumentHash(advised.items.find(item=>item.componentId==='order_metric')?.focusSuggestion)!==nativeDocumentHash(focus)||advised.items.find(item=>item.componentId==='order_event_completeness')?.focusSuggestion)throw Error('Host advisory escaped scope or did not settle')
    const reopened=createSqliteReviewGateway({path,authenticate:context=>context===u.context?developer:null,authorizeProductMetadata:authorizeFixtureProductMetadata})
    let persistedReview=false
    try{
     const recovered=await reopened.readProfessionalReview(u.context,reference)
     persistedReview=recovered?.status==='ADVISED'&&recovered.requestId===request.requestId&&nativeDocumentHash(recovered.focus)===nativeDocumentHash(focus)
     if(!persistedReview)throw Error('Reopened SQLite review journal is missing the committed native advisory')
    }finally{reopened.close()}
    const policyBefore=bpPolicyCalls
    const bpDenied=(await runtime.refreshAgent(agent)).status==='denied'&&bpPolicyCalls===policyBefore
    let reassignmentDenied=false
    try{await runtime.bindProfessionalAgent(agent,agentPeer,otherScope)}catch{reassignmentDenied=true}
    if(!bpDenied||!reassignmentDenied)throw Error('Dedicated Agent context was reused')
    // Rebinding the same exact assignment after a native turn is permitted.
    await runtime.bindProfessionalAgent(agent,agentPeer,scope)
    if((await delegate(u.context,request,u.signal)).status!=='unavailable')throw Error('Rebound Agent accepted a previously submitted review ID')
    const replay=(await ctx.tools.execute({agent,signal:new AbortController().signal,calls:[{type:'tool-call',id:brandString<ToolCallId>('professional-fixture-withdraw'),name:focusName,arguments:JSON.stringify({referenceJson:JSON.stringify(focus.reference),target:'input',obligationId:'order-lag-obligation'})}]})).results[0]?.result
    if(replay?.isError!==false)throw Error('Same-scope advisory did not recover')
    const reattached=await readHost()
    if(reattached.status!=='available'||!reattached.items.find(item=>item.componentId==='order_metric')?.focusSuggestion||
       !reattached.items.find(item=>item.componentId==='order_metric')?.platformTargets)throw Error('Missing advisory or platform before grant withdrawal')
    platformGrant=undefined
    const platformWithdrawal=await readHost()
    if(platformWithdrawal.status!=='available'||platformWithdrawal.items.some(item=>item.platformTargets)||
       !platformWithdrawal.items.find(item=>item.componentId==='order_metric')?.focusSuggestion)throw Error('Independent platform withdrawal did not preserve advisory')
    revokeAgent()
    const after=await readHost()
    const withdrawn=!names().includes(readName)&&!names().includes(focusName)&&after.status==='available'&&after.items.every(item=>!item.focusSuggestion)
    if(!withdrawn||nativeDocumentHash(after)!==nativeDocumentHash(before))throw Error('Revocation changed durable handoff')
    await runtime.releaseAgent(agent)
    process.stdout.write('WORKBENCH_PROFESSIONAL_AGENT '+JSON.stringify({calls,focus,sessionId:agent.id,usage:{inputTokens},delegated:true,auditLinked,persistedReview,platformBindingChecked:true,absentBefore,scopedCatalog,bpDenied,reassignmentDenied,withdrawn,unchanged:true})+'\n')
  }else if(phase==='scoped-cold-prepare'||phase==='scoped-cold-answer'||phase==='scoped-cold-restore'||phase==='scoped-cold-replay'){
    const path=process.env.WORKBENCH_SCOPED_DB,readyPath=process.env.WORKBENCH_COLLAB_READY
    if(!path||!readyPath)throw Error('Missing cold restore fixture paths')
    const preparing=phase==='scoped-cold-prepare',answering=phase==='scoped-cold-answer',replaying=phase==='scoped-cold-replay'
    const saved=preparing?undefined:JSON.parse(await readFile(readyPath,'utf8')) as {sessionId:string;request:{requestId:string;subjectRevision:number;subjectHash:string}}
    if(preparing)seedFixtureNativeProducts(path)
    const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
    const demandId='local-demand'
    const policySignal=new AbortController()
    let selected:Agent|undefined,allowRestore=replaying,allowAgent=replaying
    let preflights=0,actualResumes=0
    const grant=()=>({principal:bp,demandId,expiresAt:Date.now()+120000,signal:policySignal.signal})
    await ctx.plugin(createDataOSRuntimePlugin({
      host:{path,authorizeProductMetadata:authorizeFixtureProductMetadata},connector:{async search(){return []}},
      authorizeRestore:({demandId:requested,signal})=>{
        signal.throwIfAborted();preflights++
        return allowRestore&&requested===demandId?grant():null
      },
      authorizeAgent:({agent,source,signal})=>{
        signal.throwIfAborted()
        if(preparing&&agent===selected&&source==='refresh')return grant()
        if(saved&&agent.session.id===saved.sessionId&&source==='resume'){
          actualResumes++
          return allowAgent?grant():null
        }
        return null
      },
    }))
    const runtime=ctx.dataosRuntime,authority=runtime.authority,gateway=authority.gateway
    const businessPeer={signal:new AbortController().signal},bpPeer={signal:new AbortController().signal}
    authority.bind(businessPeer,{tenantId:'local-fixture',actorId:'local-business',roles:['BUSINESS'],projectIds:['local-project']},Date.now()+120000)
    authority.bind(bpPeer,bp,Date.now()+120000)
    const b=authority.lease(businessPeer)!,p=authority.lease(bpPeer)!
    const pending=()=>gateway.pendingResumeEvents(p.context,{demandId})
    try{
      if(preparing){
        await gateway.submitDemand(b.context,{demandId,projectId:'local-project',title:'Monthly renewal',commandId:'submit',idempotencyKey:'submit',intake:{message:'按月分析续约率，供 BI 使用',sourceRefs:[],attachments:[]}})
        await gateway.advanceDemand(p.context,{demandId,next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
        const agent=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')
        if(!agent)throw Error('Missing cold restore fixture Agent')
        selected=agent
        await gateway.bindDemandSession(p.context,{demandId,sessionId:agent.session.id})
        const authorized=await runtime.refreshAgent(agent)
        if(authorized.status!=='granted')throw Error('Initial managed authorization denied')
        await authorized.initial
        const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand and request the unresolved business scope. Do not assume the answer.'})
        const questions=await gateway.listBusinessQuestions(b.context)
        const q=questions.items[0]
        if(turn.sessionId!==agent.session.id||questions.items.length!==1||q?.requestId!=='scoped-review')throw Error('Missing durable collaboration')
        if(await ctx.sessions.flush(agent.session)!==true)throw Error('Initial session not durable')
        await writeFile(readyPath,JSON.stringify({sessionId:agent.session.id,request:{requestId:q.requestId,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash}}))
        await runtime.releaseAgent(agent)
        process.stdout.write('WORKBENCH_COLD_PREPARE '+JSON.stringify({sessionId:agent.session.id,pending:(await pending()).length})+'\n')
      }else{
        if(!saved||ctx.agents.list().length!==0)throw Error('Cold process must not launch an implicit root Agent')
        if(answering){
          const answer=await ctx.dataosAuthority.answerBusinessQuestion!(b.context,{...saved.request,answer:'Use Sales CRM accounts; exclude Finance billing entities.',commandId:'scoped-answer',idempotencyKey:'scoped-answer'},b.signal)
          if(answer.status!=='ANSWERED'||(await pending()).length!==1||ctx.agents.list().length!==0)throw Error('Answer did not remain pending in cold process')
          process.stdout.write('WORKBENCH_COLD_ANSWER '+JSON.stringify({answer,pending:1,agents:0})+'\n')
        }else{
          let deniedBeforeLoad=false,deniedPublication=false
          if(!replaying){
            const denied=await runtime.restoreDemand(demandId)
            deniedBeforeLoad=denied.status==='denied'&&actualResumes===0&&ctx.agents.list().length===0&&(await pending()).length===1
            allowRestore=true
            try{await runtime.restoreDemand(demandId)}catch(error){
              deniedPublication=String(error).includes('DATAOS_RESTORE_GRANT_DENIED')&&actualResumes===1
            }
            if(!deniedBeforeLoad||!deniedPublication||ctx.agents.list().length!==0||(await pending()).length!==1)throw Error('Denied cold restoration did not preserve pending work')
            allowAgent=true
          }
          const restored=await runtime.restoreDemand(demandId)
          if(restored.status!=='restored')throw Error('Native cold restore failed: '+restored.status)
          try{
            const recovered=await restored.initial
            const agent=restored.agent
            const draft=await gateway.getAgreementDraft(p.context,{demandId,revision:1})
            const history=await agent.session.readEvents()
            const resumeMarkers=history.filter(event=>event.type==='user/message'&&event.data.id?.startsWith('workbench-resume:')).length
            const calls=history.filter(event=>event.type==='assistant/message').flatMap(event=>event.data.message.content).filter(block=>block.type==='tool-call').map(block=>block.name)
            const pendingAfter=(await pending()).length
            if(agent.session.id!==saved.sessionId||pendingAfter!==0||resumeMarkers!==1)throw Error('Cold restore failed exact session or idempotency')
            process.stdout.write('WORKBENCH_COLD_RESTORED '+JSON.stringify({sessionId:agent.session.id,recovered,draft,deniedBeforeLoad,deniedPublication,preflights,actualResumes,pendingAfter,resumeMarkers,calls,replaying})+'\n')
          }finally{await restored.close()}
        }
      }
    }finally{policySignal.abort()}
  }else if(phase==='scoped-agent-auto-active'||phase==='scoped-agent-auto-revoked'||phase==='scoped-agent-auto-managed'){
    const path=process.env.WORKBENCH_SCOPED_DB
    if(!path)throw Error('Missing scoped fixture path')
    seedFixtureNativeProducts(path)
    const mode=phase==='scoped-agent-auto-managed'?'managed':phase==='scoped-agent-auto-revoked'?'revoked':'active'
    const options={path,authorizeProductMetadata:authorizeFixtureProductMetadata}
    const policySignal=new AbortController()
    let selectedAgent:Agent|undefined,managedPolicyChecked=false
    const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
    if(mode==='managed'){
      await ctx.plugin(createDataOSRuntimePlugin({host:options,connector:{async search(){return []}},authorizeAgent:({agent,signal})=>{
        signal.throwIfAborted()
        if(agent!==selectedAgent)return null
        managedPolicyChecked=true
        return {principal:bp,demandId:'local-demand',expiresAt:Date.now()+120000,signal:policySignal.signal}
      }}))
    }
    const runtime=mode==='managed'?ctx.dataosRuntime:undefined
    if(mode==='managed'&&!runtime)throw Error('Managed runtime plugin not mounted')
    const authority=runtime?.authority??installDataOSAuthority(ctx,options)
    const gateway=authority.gateway
    const businessPeer={signal:new AbortController().signal},bpPeer={signal:new AbortController().signal}
    authority.bind(businessPeer,{tenantId:'local-fixture',actorId:'local-business',roles:['BUSINESS'],projectIds:['local-project']},Date.now()+120000)
    authority.bind(bpPeer,bp,Date.now()+120000)
    const b=authority.lease(businessPeer)!,p=authority.lease(bpPeer)!
    const demandId='local-demand'
    const execution=runtime?undefined:await installDataOSScopedExecution(ctx,authority,{async search(){return []}})
    await gateway.submitDemand(b.context,{demandId,projectId:'local-project',title:'Monthly renewal',commandId:'submit',idempotencyKey:'submit',intake:{message:'按月分析续约率，供 BI 使用',sourceRefs:[],attachments:[]}})
    await gateway.advanceDemand(p.context,{demandId,next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
    const deadline=Date.now()+15000
    let agent=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')
    while(!agent&&Date.now()<deadline){await new Promise(r=>setTimeout(r,50));agent=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')}
    if(!agent)throw Error('Missing live scoped fixture Agent')
    await agent.whenIdle()
    await gateway.bindDemandSession(p.context,{demandId,sessionId:agent.session.id})
    const liveAgent=agent
    selectedAgent=liveAgent
    const bind=async()=>{
      if(runtime){
        const grant=await runtime.refreshAgent(liveAgent)
        if(grant.status!=='granted')throw Error('Managed BP grant denied')
        return {initial:grant.initial,close:()=>runtime.releaseAgent(liveAgent)}
      }
      return execution!.bindAgent(liveAgent,bpPeer,demandId)
    }
    const browser=new AbortController(),browserPeer={signal:browser.signal}
    authority.bind(browserPeer,bp,Date.now()+120000)
    const browserLease=authority.lease(browserPeer)!
    let binding=await bind()
    try{
      const initial=await binding.initial
      if(initial.status!=='settled'||initial.acknowledged!==0)throw Error('Unexpected startup state')
      const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand, identify the unresolved business scope and request the business choice. Do not assume the answer.'})
      const before=await gateway.listBusinessQuestions(b.context)
      const q=before.items[0]
      if(turn.sessionId!==agent.session.id||before.items.length!==1||q?.requestId!=='scoped-review')throw Error('Missing current business request')
      if(mode==='revoked')await binding.close()
      if(mode==='managed')browser.abort()
      const command={requestId:q.requestId,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Use Sales CRM accounts; exclude Finance billing entities.',commandId:'scoped-answer',idempotencyKey:'scoped-answer'}
      // Actual Host Remote authority entry; no direct gateway answer/manual wake.
      const answer=await ctx.dataosAuthority.answerBusinessQuestion!(b.context,command,b.signal)
      if(answer.status!=='ANSWERED')throw Error('Missing business receipt')
      let pendingWithoutGrant:number|undefined
      const pending=()=>gateway.pendingResumeEvents(p.context,{demandId})
      if(mode==='revoked'){
        pendingWithoutGrant=(await pending()).length
        if(pendingWithoutGrant!==1)throw Error('Missing pending item without Agent grant')
        binding=await bind()
        const recovered=await binding.initial
        if(recovered.status!=='settled'||recovered.acknowledged!==1)throw Error('Startup did not recover committed answer')
      }else{
        const until=Date.now()+20000
        while((await pending()).length&&Date.now()<until)await new Promise(r=>setTimeout(r,40))
      }
      const pendingAfter=(await pending()).length
      if(pendingAfter!==0)throw Error('Automatic resume did not durably acknowledge event')
      const draft=await gateway.getAgreementDraft(p.context,{demandId,revision:1})
      const history=await agent.session.readEvents()
      const resumeMarkers=history.filter(event=>event.type==='user/message'&&event.data.id?.startsWith('workbench-resume:')).length
      const calls=history.filter(event=>event.type==='assistant/message').flatMap(event=>event.data.message.content).filter(block=>block.type==='tool-call').map(block=>block.name)
      const after=await gateway.listBusinessQuestions(b.context)
      process.stdout.write('WORKBENCH_SCOPED_AUTO '+JSON.stringify({mode,answer,pendingWithoutGrant,pendingAfter,draft,resumeMarkers,calls,before,after,sessionId:agent.session.id,browserDisconnected:browserLease.signal.aborted,managedPolicyChecked})+'\n')
    }finally{browser.abort();policySignal.abort();await binding.close()}
  }else if(phase==='scoped-agent-product-reuse'||phase==='scoped-agent-collaboration'){
    // Explicit trusted test composition; no legacy LOCAL_FIXTURE principal or
    // browser-provided actor/session fields. Use the actual root Agent object.
    const path=process.env.WORKBENCH_SCOPED_DB
    if(typeof path!=='string')throw Error('Missing scoped fixture path')
    seedFixtureNativeProducts(path)
    const bp={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
    const business={tenantId:'local-fixture',actorId:'local-business',roles:['BUSINESS'],projectIds:['local-project']}
    const bpContext={},businessContext={}
    const authority=createDataOSAuthority(auth=>createSqliteReviewGateway({path,authenticate:context=>context===bpContext?bp:context===businessContext?business:auth(context),authorizeProductMetadata:authorizeFixtureProductMetadata}))
    const gateway=authority.gateway
    const demandId='local-demand'
    const peer={signal:new AbortController().signal}
    const scoped=createScopedAgentAnalysis(authority,{async search(){return []}},candidate=>ctx.agents.list().some(a=>a===candidate))
    try{
      if(ctx.tools.getAll().some(t=>t.name==='demand_load_state'))throw Error('Legacy analysis unexpectedly mounted')
      await ctx.plugin(scoped.plugin)
      await gateway.submitDemand(businessContext,{demandId,projectId:'local-project',title:phase==='scoped-agent-collaboration'?'Monthly renewal':'Monthly CRM renewal',commandId:'submit',idempotencyKey:'submit',intake:{message:phase==='scoped-agent-collaboration'?'按月分析续约率，供 BI 使用':'销售团队按CRM客户统计每月续约客户数，不需要财务金额。',sourceRefs:[],attachments:[]}})
      await gateway.advanceDemand(bpContext,{demandId,next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
      const deadline=Date.now()+15000
      let candidate=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')
      while(!candidate&&Date.now()<deadline){await new Promise(r=>setTimeout(r,50));candidate=ctx.agents.list().find(a=>a.session.header.origin!=='subagent')}
      if(!candidate)throw Error('Missing live scoped fixture Agent')
      const agent=candidate
      await agent.whenIdle()
      await gateway.bindDemandSession(bpContext,{demandId,sessionId:agent.session.id})
      authority.bind(peer,bp,Date.now()+120000)
      const release=scoped.bindAgent(agent,peer)
      const invokeUnbound=async()=>{
        const r=(await ctx.tools.execute({calls:[{type:'tool-call',id:brandString<ToolCallId>('unbound-scope-probe'),name:'demand_load_state',arguments:JSON.stringify({demandId})}],signal:new AbortController().signal})).results[0]?.result
        return r?.isError===true
      }
      const deniedUnbound=await invokeUnbound()
      if(!deniedUnbound)throw Error('Direct tool call without actual Agent accepted')
      if(phase==='scoped-agent-collaboration'){
        const bpLease=authority.lease(peer)
        if(!bpLease)throw Error('Missing recovery authorization')
        const calls:string[]=[]
        const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand, identify the unresolved business scope and request the business choice. Do not assume the answer.',onEvent(_id,event){
          if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
        }})
        const businessBefore=await gateway.listBusinessQuestions(businessContext)
        const q=businessBefore.items[0]
        if(turn.sessionId!==agent.session.id||businessBefore.hasMore||businessBefore.items.length!==1||q?.requestId!=='scoped-review')throw Error('Missing bound business request')
        const before=await readAnalysisFrame(gateway,bpLease.context,turn.sessionId,bpLease.signal)
        const receiver=createNativeResumeReceiver({agents:ctx.agents,sessions:ctx.sessions,resumeOptions:async()=>{throw Error('Explicit live grant required')},retainHandle:()=>{throw Error('Unexpected resume')}})
        const host=createCollaborationResumeHost({gateway:{...gateway,answerCollaboration:gateway.answerBusinessQuestion},bpContext:bpLease.context,deliver:async(event,{signal})=>{
          // Reuse the same exact work/Agent authorization; never adopt a
          // different session or infer a grant from a persisted outbox row.
          if(event.sessionId!==agent.session.id)throw Error('SESSION_BINDING_CONFLICT')
          const execution=await scoped.dependencies.resolveExecution!({agent,signal:signal??bpLease.signal,demandId:event.demandId})
          if(!execution)throw Error('FORBIDDEN')
          const result=await receiver(event,{context:bpLease.context,signal:execution.signal})
          execution.signal.throwIfAborted()
          return result
        }})
        try{
          const input={requestId:q.requestId,subjectRevision:q.subjectRevision,subjectHash:q.subjectHash,answer:'Use Sales CRM accounts; exclude Finance billing entities.',commandId:'scoped-answer',idempotencyKey:'scoped-answer'}
          const denied=async(context:unknown,request:unknown,code:string)=>{
            try{await gateway.answerBusinessQuestion(context,request)}catch(error){return (error as {code?:string}).code===code||(error as Error).message===code}
            return false
          }
          const deniedRole=await denied(bpContext,input,'FORBIDDEN')
          const deniedStale=await denied(businessContext,{...input,subjectHash:'stale'},'STALE_CONFIRMATION')
          if(!deniedRole||!deniedStale)throw Error('Invalid business answer admitted')
          // Answer commits even if the BP Agent loses its grant before delivery.
          release()
          const answer=await host.answer(businessContext,input)
          const businessAfter=await gateway.listBusinessQuestions(businessContext)
          const pending=await gateway.pendingResumeEvents(bpLease.context,{demandId})
          const answered=await readAnalysisFrame(gateway,bpLease.context,turn.sessionId,bpLease.signal)
          if(pending.length!==1)throw Error('Expected pending durable answer event')
          const rebind=scoped.bindAgent(agent,peer)
          try{
            const recovery=await host.start()
            const replay=await host.start()
            const draft=await gateway.getAgreementDraft(bpLease.context,{demandId,revision:1})
            const after=await readAnalysisFrame(gateway,bpLease.context,turn.sessionId,bpLease.signal)
            const history=await agent.session.readEvents()
            const resumeMarkers=history.filter(event=>event.type==='user/message'&&event.data.id==='workbench-resume:'+pending[0]!.eventId).length
            const afterCalls=history.filter(event=>event.type==='assistant/message').flatMap(event=>event.data.message.content).filter(block=>block.type==='tool-call').map(block=>block.name)
            if((await gateway.pendingResumeEvents(bpLease.context,{demandId})).length!==0)throw Error('Resume receipt missing')
            process.stdout.write('WORKBENCH_SCOPED_COLLABORATION '+JSON.stringify({calls,afterCalls,before,answered,after,answer,businessBefore,businessAfter,recovery,replay,draft,resumeMarkers,deniedRole,deniedStale,sessionId:turn.sessionId})+'\n')
          }finally{rebind()}
        }finally{await host.close()}
      }else{
      const calls:string[]=[]
      const turn=await runFixtureTurn(ctx,{task:'Investigate local-demand, assess published CRM renewal data product, and save a provisional reuse proposal only.',onEvent(_id,event){
        if(event.type==='assistant/message')for(const block of event.data.message.content)if(block.type==='tool-call')calls.push(block.name)
      }})
      const draft=JSON.parse(turn.output)
      const persisted=await gateway.getAgreementDraft(bpContext,{demandId,revision:draft.revision})
      if(nativeDocumentHash(draft)!==nativeDocumentHash(persisted)||turn.sessionId!==agent.session.id||draft.authorized!==false)throw Error('Scoped Agent candidate mismatch')
      const live=await scoped.dependencies.resolveExecution!({agent,signal:new AbortController().signal,demandId})
      if(!live)throw Error('Missing current scope')
      authority.invalidate()
      if(!live.signal.aborted)throw Error('Agent lease survived policy invalidation')
      let deniedRevoked=false
      try{await scoped.dependencies.resolveExecution!({agent,signal:new AbortController().signal,demandId})}catch{deniedRevoked=true}
      if(!deniedRevoked)throw Error('Revoked Agent grant accepted')
      release()
      process.stdout.write('WORKBENCH_SCOPED_AGENT '+JSON.stringify({calls,draft,persisted,sessionId:turn.sessionId,deniedUnbound,deniedRevoked,authorized:false})+'\n')
      }
    }finally{authority.close();gateway.close()}
  }else if(phase){
    // Fail on the missing registered capability, rather than a missing module.
    const tools=ctx.tools.getAll().map(t=>t.name)
    if(!tools.includes('requirement_context_analyze'))throw new Error('Local persisted analysis tool not mounted')
    const local=(ctx as unknown as {workbenchLocal?:{
      submit(request:unknown):Promise<unknown>
      getAgreementDraft(request:unknown):Promise<unknown>
      claim(request:unknown):Promise<unknown>
      bindDemandSession(request:unknown):Promise<unknown>
      getDemandSession(request:unknown):Promise<unknown>
      recoverLiveSessions():Promise<unknown>
      getCollaboration(request:unknown):Promise<unknown>
      answerCollaboration(request:unknown):Promise<unknown>
      mode:string
    }}).workbenchLocal
    if(!local||local.mode!=='LOCAL_FIXTURE')throw new Error('Trusted local fixture service not mounted')
    if(phase==='bp-product-reuse'){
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
      if(process.env.WORKBENCH_V5_CANDIDATE==='1')await candidateProbe(draft,'save',turn.sessionId)
      process.stdout.write('WORKBENCH_PRODUCT_REUSE '+JSON.stringify({calls,draft,persisted,sessionId:turn.sessionId,usage:turn.usage})+'\n')
    }else if(phase==='bp-product-reopen'){
      const draft=await local.getAgreementDraft({demandId:'local-demand',revision:1})
      if(process.env.WORKBENCH_V5_CANDIDATE==='1')await candidateProbe(draft,'reopen')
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
          const saved=history.filter(e=>e.type==='assistant/message').flatMap(e=>e.data.message.content).flatMap(b=>b.type==='tool-call'&&b.name==='agreement_save_draft'?[JSON.parse(JSON.parse(b.arguments).requestJson)]:[])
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
        const dispose=ctx.on('agent/created',()=>{check();return undefined})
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
              calls.push({name:block.name,...(demandId===undefined?{}:{demandId})})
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
          const firstInserted=inserted[0]
          if(inserted.length!==1||!firstInserted)throw Error('Expected one recovery event')
          eventId=firstInserted.id.slice('workbench-resume:'.length)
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
    if(phase==='submit')await local.submit({demandId:'local-demand',title:'续约率', projectId:'local-project',commandId:'local-command',idempotencyKey:'local-key',intake:{message:process.env.WORKBENCH_EXPLICIT_SCOPE==='1'?'销售团队按CRM客户统计每月续约客户数，不需要财务金额。':'按月分析续约率，供 BI 使用',sourceRefs:[],attachments:[]}})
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
