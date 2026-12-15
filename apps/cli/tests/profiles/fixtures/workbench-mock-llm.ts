import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  type ToolCallId,
  LlmAdapter,
  type ReasoningEffortId,
  type GenerateOptions,
  type LlmResolvedModelInfo,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-tools'
import {nativeDocumentHash} from '../../../../../workbench/requirements/src/native-contracts.mjs'

const HIGH = brandString<ReasoningEffortId>('high')
const OFF = brandString<ReasoningEffortId>('off')
/** Workbench-only deterministic transport fixture; not a model quality evaluation. */
class WorkbenchMockAdapter extends LlmAdapter {
  private bpRevision = 0
  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return {
      provider,
      id: model,
      name: model,
      reasoning: {
        efforts: [
          { id: OFF, name: 'Off' },
          { id: HIGH, name: 'High' },
        ],
        defaultEffort: HIGH,
      },
    }
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (process.env.DSH_CLI_MOCK_FAILURE === '1') {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'SERVER', message: 'CLI mock provider failed' } } }
      return
    }
    const last = options.messages.at(-1)
    if(last?.role==='user'&&last.source?.kind==='dsh-session-title-llm'){
      const title='Requirement investigation'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text:title}
      yield {type:'block-end',index:0,block:{type:'text',text:title}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    const toolResult = last?.role === 'tool' ? last : undefined
    if(process.env.WORKBENCH_BP_AGENT==='1'){
      const result=toolResult?.content.filter(b=>b.type==='text').map(b=>b.text).join('')
      const value=result?JSON.parse(result):null
      let name:string|undefined
      let args:object={}
      const demandId='local-demand'
      const changeAction=process.env.WORKBENCH_PRODUCT_CHANGE
      if(process.env.WORKBENCH_NATIVE_PROPOSAL){
        const continuing=process.env.WORKBENCH_NATIVE_PROPOSAL==='continue'
        const sequence=continuing?['demand_load_state','native_proposal_get','agreement_save_draft']:['demand_load_intake','demand_load_state','intent_save_draft','product_discover','native_proposal_save']
        const step=toolResult?sequence.findIndex(n=>'bp-'+n===toolResult.toolCallId)+1:0
        if(toolResult&&(step===0||toolResult.isError))throw Error('Unexpected native proposal result: '+result)
        const prior=(n:string)=>{
          const m=options.messages.findLast(m=>m.role==='tool'&&m.toolCallId==='bp-'+n)
          if(!m||m.role!=='tool'||m.isError)throw Error('Missing native proposal result: '+n)
          return JSON.parse(m.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
        }
        const command=(id:string,expectedRevision:number,fields:object)=>({demandId,requestJson:JSON.stringify({commandId:id,idempotencyKey:id,expectedRevision,...fields})})
        name=sequence[step]
        if(name==='demand_load_intake'||name==='demand_load_state')args={demandId}
        if(name==='intent_save_draft')args=command('new-product-intent',value.demand.revision,{intent:{goal:'Monthly distinct active CRM renewal accounts',consumptionRequirements:[{scenario:'Monthly Sales review'}]}})
        if(name==='product_discover')args={demandId,requestJson:JSON.stringify({query:'renewal'})}
        if(name==='native_proposal_save'){
          if(!Array.isArray(value.result)||value.result.length!==0||value.authorized!==false)throw Error('Expected empty product registry')
          const intent=prior('intent_save_draft')
          const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'new-account-contract',version:'1.0.0',domain:'sales',description:{purpose:'Monthly distinct active CRM renewal accounts'},schema:[{name:'accounts',dataGranularityDescription:'One CRM account per month',properties:[{name:'account_id',logicalType:'string'},{name:'month',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]}
          const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'new-account-product',version:'1.0.0',domain:'sales',description:{purpose:'Monthly CRM renewal account analysis'},team:{name:'sales-data'},outputPorts:[{name:'accounts',id:'accounts-port',contractId:contract.id,version:contract.version}]}
          args=command('new-product-proposal',prior('demand_load_state').demand.revision+1,{proposalId:'new-account-proposal',domainId:'sales',intentRevision:intent.revision,intentHash:intent.contentHash,product,contracts:[contract]})
        }
        if(name==='native_proposal_get')args={demandId,requestJson:JSON.stringify({proposalId:'new-account-proposal'})}
        if(name==='agreement_save_draft'){
          const {proposal,review,approval}=value
          if(!review||approval?.status!=='REGISTERED'||approval.authorized!==false||approval.subjectHash!==proposal.subjectHash||approval.reviewHash!==review.reviewHash)throw Error('Human registration required')
          const state=prior('demand_load_state')
          const component={id:'new-account-delivery',revision:1,type:'DATASET',action:'CREATE',workScope:'DATA',consumptionRefs:['monthly'],gapRefs:['missing-product'],specification:{type:'DATASET',grain:'One CRM account per month',schemaRef:approval.contractRefs[0].id+':'+approval.contractRefs[0].version,sourceBindings:'contract-history:1',calculation:'Distinct active CRM renewal accounts',quality:'Unique account and month',access:'Project scoped',freshness:'15 minutes'},dependsOn:[],ownerRef:'fixture:owner',obligationIds:['verify-count'],lifecycle:'CONTINUOUS',exitCondition:'owner retires product'}
          const productChangeSet={version:1,changes:[{action:'CREATE',baseProductRef:null,baseReleaseHash:null,targetProductRef:approval.productRef,bindings:[{componentId:component.id,componentRevision:1,portId:'accounts-port',consumptionRefs:component.consumptionRefs}]}]}
          args=command('new-product-agreement',state.demand.revision,{intentRevision:state.intent.revision,intentHash:state.intent.contentHash,components:[component],productChangeSet})
        }
        if(!name&&!continuing&&(value?.status!=='PROPOSED'||value.authorized!==false))throw Error('Expected provisional proposal')
      }else if(process.env.WORKBENCH_SOURCE_PROVENANCE==='1'){
        const sequence=['demand_load_intake','source_fragment_read','intent_save_draft','issue_report','verification_execute','demand_load_state']
        const step=toolResult?sequence.findIndex(n=>'bp-'+n===toolResult.toolCallId)+1:0
        if(toolResult&&(step===0||toolResult.isError))throw Error('Unexpected provenance result: '+result)
        const prior=(n:string)=>{
          const message=options.messages.findLast(m=>m.role==='tool'&&m.toolCallId==='bp-'+n)
          if(!message||message.role!=='tool'||message.isError)throw Error('Missing provenance result: '+n)
          return JSON.parse(message.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
        }
        const command=(id:string,expectedRevision:number,fields:object)=>({demandId,requestJson:JSON.stringify({commandId:id,idempotencyKey:id,expectedRevision,...fields})})
        name=sequence[step]
        if(name==='demand_load_intake'||name==='demand_load_state')args={demandId}
        if(name==='source_fragment_read'){
          const ref=value.attachments[0]
          args={demandId,requestJson:JSON.stringify({sourceId:ref.id,version:ref.version,start:0,end:11})}
        }
        if(name==='intent_save_draft')args=command('source-intent',2,{intent:{goal:'Monthly renewal review',consumptionRequirements:[{scenario:'Sales review'}]}})
        if(name==='issue_report')args=command('source-issue',3,{issueId:'source-quote',question:'What does the original chat say?',intentRevision:value.revision,intentHash:value.contentHash})
        if(name==='verification_execute'){
          const fragment=prior('source_fragment_read')
          args=command('source-evidence',4,{issueId:'source-quote',evidenceId:'source-evidence',candidate:{sourceId:fragment.sourceId,revision:Number(fragment.version),locator:fragment.locator,assurance:fragment.assurance,rule:JSON.stringify({type:'INTAKE_EXACT_QUOTE',version:fragment.version,contentHash:fragment.contentHash,quote:fragment.text})}})
        }
      }else if(changeAction==='CREATE'||changeAction==='EXTEND'){
        const extend=changeAction==='EXTEND'
        const sequence=['demand_load_state','intent_save_draft','product_discover',...(extend?['product_port_resolve']:[]),'product_candidate_discover','agreement_save_draft']
        const step=toolResult?sequence.findIndex(n=>'bp-'+n===toolResult.toolCallId)+1:0
        if(toolResult&&(step===0||toolResult.isError))throw Error('Unexpected product change result: '+result)
        const prior=(name:string)=>{
          const message=options.messages.findLast(m=>m.role==='tool'&&m.toolCallId==='bp-'+name)
          if(!message||message.role!=='tool'||message.isError)throw Error('Missing product change result: '+name)
          return JSON.parse(message.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
        }
        const command=(id:string,expectedRevision:number,fields:object)=>({demandId,requestJson:JSON.stringify({commandId:id,idempotencyKey:id,expectedRevision,...fields})})
        const next=sequence[step]
        if(next==='demand_load_state'){name=next;args={demandId}}
        if(next==='intent_save_draft'){
          name=next;args=command('product-intent',value.demand.revision,{intent:{goal:extend?'Daily distinct CRM renewal accounts excluding cancelled contracts':'Monthly finance signed renewal amount including linked reversals',consumptionRequirements:[{scenario:extend?'Daily Sales review':'Monthly Finance review'}]}})
        }
        if(next==='product_discover'){name=next;args={demandId,requestJson:JSON.stringify({query:extend?'renewal':'finance'})}}
        if(next==='product_port_resolve'){
          if(value.authorized!==false||value.dataAccessGranted!==false||value.result?.length!==1)throw Error('Expected one published CRM product')
          const p=value.result[0]
          name=next;args={demandId,requestJson:JSON.stringify({productRef:p.productRef,releaseHash:p.releaseHash,portId:p.outputPorts[0].portId})}
        }
        if(next==='product_candidate_discover'){
          if(extend){
            if(value.result?.contract?.schema?.[0]?.dataGranularityDescription!=='One CRM account per month')throw Error('Expected monthly source requiring daily extension')
          }else if(!Array.isArray(value.result)||value.result.length!==0)throw Error('Expected no matching released finance product')
          name=next;args={demandId,requestJson:JSON.stringify({query:extend?'Daily CRM':'finance'})}
        }
        if(next==='agreement_save_draft'){
          if(value.authorized!==false||value.dataAccessGranted!==false||value.result?.length!==1)throw Error('Expected one delegated candidate')
          const p=value.result[0],port=p.outputPorts[0],intent=prior('intent_save_draft')
          if(p.action!==changeAction||p.status!=='CANDIDATE'||p.authorized!==false||p.dataAccessGranted!==false)throw Error('Candidate not provisional')
          if(extend){
            const base=prior('product_port_resolve').result
            if(JSON.stringify(p.baseProductRef)!==JSON.stringify(base.productRef)||p.baseReleaseHash!==base.releaseHash)throw Error('Candidate base changed')
          }else if(p.baseProductRef!==null||p.baseReleaseHash!==null)throw Error('CREATE cannot reference a base')
          const component={id:'product-delivery',revision:1,type:'DATASET',action:changeAction,workScope:'DATA',consumptionRefs:['review'],gapRefs:['product-gap'],specification:{type:'DATASET',grain:extend?'One CRM account per day':'One finance account per month',schemaRef:port.contractRef.id+':'+port.contractRef.version,sourceBindings:extend?'contract-history:1':'finance-ledger:1',calculation:extend?'Distinct renewed CRM accounts excluding cancelled contracts':'Signed renewal amount including linked reversals',quality:'No duplicate account and period',access:'Authorized sales domain',freshness:'15 minutes'},dependsOn:[],ownerRef:'fixture:owner',obligationIds:['verify-product'],lifecycle:'CONTINUOUS',exitCondition:'owner retires product'}
          const productChangeSet={version:1,changes:[{action:changeAction,baseProductRef:p.baseProductRef,baseReleaseHash:p.baseReleaseHash,targetProductRef:p.productRef,bindings:[{componentId:component.id,componentRevision:1,portId:port.portId,consumptionRefs:component.consumptionRefs}]}]}
          name=next;args=command('product-draft',prior('demand_load_state').demand.revision+1,{intentRevision:intent.revision,intentHash:intent.contentHash,components:[component],productChangeSet})
        }
        if(!next&&(value.authorized!==false||value.packages?.length!==1||value.productChangeSet?.changes?.[0]?.action!==changeAction))throw Error('Invalid product change draft')
      }else if(process.env.WORKBENCH_PRODUCT_REUSE==='1'){
        const sequence=['demand_load_state','intent_save_draft','product_discover','product_port_resolve','agreement_save_draft']
        const step=toolResult?sequence.findIndex(n=>'bp-'+n===toolResult.toolCallId)+1:0
        if(toolResult&&(step===0||toolResult.isError))throw Error('Unexpected product reuse tool result: '+result)
        const prior=(name:string)=>{
          const message=options.messages.findLast(m=>m.role==='tool'&&m.toolCallId==='bp-'+name)
          if(!message||message.role!=='tool'||message.isError)throw Error('Missing product result: '+name)
          return JSON.parse(message.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
        }
        const command=(id:string,expectedRevision:number,fields:object)=>({demandId,requestJson:JSON.stringify({commandId:id,idempotencyKey:id,expectedRevision,...fields})})
        if(step===0){name='demand_load_state';args={demandId}}
        if(step===1){
          name='intent_save_draft';args=command('product-intent',value.demand.revision,{intent:{goal:'Monthly distinct CRM renewal customer count, exclude cancelled contracts',consumptionRequirements:[{scenario:'Monthly Sales review'}]}})
        }
        if(step===2){
          name='product_discover';args={demandId,requestJson:JSON.stringify({query:'renewal'})}
        }
        if(step===3){
          if(value.authorized!==false||value.dataAccessGranted!==false||!Array.isArray(value.result)||value.result.length!==1)throw Error('Expected one authorized metadata candidate')
          const p=value.result[0]
          name='product_port_resolve';args={demandId,requestJson:JSON.stringify({productRef:p.productRef,releaseHash:p.releaseHash,portId:p.outputPorts[0].portId})}
        }
        if(step===4){
          const p=value.result
          if(value.authorized!==false||value.dataAccessGranted!==false||p?.contract?.schema?.[0]?.dataGranularityDescription!=='One CRM account per month'||!p.contract.description?.purpose?.includes('exclude cancelled contracts'))throw Error('Product does not match fixture intent')
          const intent=prior('intent_save_draft')
          const component={id:'reuse-renewal',revision:1,type:'METRIC',action:'REUSE',workScope:'NONE',consumptionRefs:['monthly'],gapRefs:[],specification:{type:'METRIC',semanticRef:p.contractRef.id,grain:'CRM account per month',calculation:'distinct renewed CRM accounts',exceptions:'exclude cancelled contracts'},dependsOn:[],ownerRef:'fixture:owner',obligationIds:['verify-count'],lifecycle:'CONTINUOUS',exitCondition:'owner retires product'}
          const productChangeSet={version:1,changes:[{action:'REUSE',baseProductRef:p.productRef,baseReleaseHash:p.releaseHash,targetProductRef:p.productRef,bindings:[{componentId:component.id,componentRevision:1,portId:p.portId,consumptionRefs:component.consumptionRefs}]}]}
          name='agreement_save_draft';args=command('product-draft',prior('demand_load_state').demand.revision+1,{intentRevision:intent.revision,intentHash:intent.contentHash,components:[component],productChangeSet})
        }
        if(step===5&&(value.authorized!==false||value.packages?.length!==0||value.productChangeSet?.changes?.[0]?.action!=='REUSE'))throw Error('Invalid reuse draft')
      }else if(process.env.WORKBENCH_INVESTIGATION==='1'){
        const explicit=process.env.WORKBENCH_EXPLICIT_SCOPE==='1'
        const formal=explicit&&process.env.WORKBENCH_FORMAL_AGENT==='1'
        const sequence=['demand_load_intake','demand_load_state','intent_save_draft','semantic_resolve','catalog_search','data_profile','issue_report','verification_execute','issue_advance','data_trial','verification_execute:corrected',...(explicit?['demand_load_state:final',...(formal?['domain_artifact_save:intent','domain_artifact_save:semantic','domain_artifact_save:assessment','domain_artifact_save:proposal','domain_artifact_get','agreement_save_draft']:[])]:['issue_report:scope','collaboration_request'])]
        const step=toolResult?sequence.findIndex(n=>'bp-'+n===toolResult.toolCallId)+1:0
        if(toolResult&&(step===0||toolResult.isError))throw Error('Unexpected investigation tool result: '+result)
        const prior=(name:string)=>{
          const message=options.messages.findLast(m=>m.role==='tool'&&m.toolCallId==='bp-'+name)
          if(!message||message.role!=='tool'||message.isError)throw Error('Missing investigation result: '+name)
          return JSON.parse(message.content.filter(b=>b.type==='text').map(b=>b.text).join(''))
        }
        const command=(id:string,expectedRevision:number,fields:object)=>({demandId,requestJson:JSON.stringify({commandId:id,idempotencyKey:id,expectedRevision,...fields})})
        if(step===0){name='demand_load_intake';args={demandId}}
        if(step===1){
          if(typeof value?.message!=='string'||!value.message.trim())throw Error('Missing original intake')
          name='demand_load_state';args={demandId}
        }
        if(step===2){
          name='intent_save_draft';args=command('investigation-intent',value.demand.revision,{intent:{goal:explicit?'Monthly CRM renewal customer count for Sales; no finance amounts':'Monthly renewal',consumptionRequirements:[{scenario:'BI review'}]}})
        }
        if(step===3){
          name='semantic_resolve';args={demandId,query:'renewal'}
        }
        if(step===4){
          const candidates=value?.candidates
          if(!Array.isArray(candidates)||candidates.length!==2||candidates.some(c=>c.assurance!=='RETRIEVED_NOT_VERIFIED'))throw Error('Expected conflicting provisional semantic candidates')
          name='catalog_search';args={demandId,query:'contract history'}
        }
        if(step===5){
          const source=value?.candidates?.find((c:{sourceId:string})=>c.sourceId==='contract-history')
          if(!source)throw Error('Missing contract source')
          name='data_profile';args={demandId,sourceId:source.sourceId,sourceRevision:source.revision}
        }
        if(step===6){
          if(value?.profile?.rowCount!==4||value.profile.distinctContracts!==3||value.profile.latestActiveContracts!==2||value.authorized!==false)throw Error('Unexpected contract profile')
          const intent=prior('intent_save_draft')
          const question='Can physical contract rows be counted without revision and cancellation filtering?'
          name='issue_report';args=command('investigation-issue',prior('demand_load_state').demand.revision+1,{issueId:'grain',question,intentRevision:intent.revision,intentHash:intent.contentHash})
        }
        if(step===7){
          if(value?.issueId!=='grain'&&value?.id!=='grain')throw Error('Issue not persisted')
          const candidate=prior('catalog_search').candidates.find((c:{sourceId:string})=>c.sourceId==='contract-history')
          name='verification_execute';args=command('investigation-evidence',prior('demand_load_state').demand.revision+2,{issueId:'grain',evidenceId:'grain-check',candidate:{...candidate,rule:'RAW_ROWS'}})
        }
        if(step===8){
          if(value?.outcome!=='FAIL'||value.assurance!=='INDEPENDENT_CHECK'||value.authorized!==false)throw Error('Expected persisted negative evidence')
          name='issue_advance';args=command('investigation-grain-investigate',prior('demand_load_state').demand.revision+3,{issueId:'grain',expectedIssueRevision:1,next:'INVESTIGATING',reason:'Reject raw row count; investigate latest contract revision and cancellation filtering'})
        }
        if(step===9){
          if(value?.status!=='INVESTIGATING')throw Error('Technical issue must remain under investigation')
          name='data_trial';args={demandId,sourceId:'contract-history',sourceRevision:1,rule:explicit?'LATEST_ACTIVE_ACCOUNTS':'LATEST_ACTIVE_CONTRACTS'}
        }
        if(step===10){
          if(value?.trial?.count!==(explicit?1:2)||value.authorized!==false||value.trial.assurance!=='SYNTHETIC_TRIAL_NOT_INDEPENDENT_VERIFICATION')throw Error('Unexpected alternative trial result')
          const candidate=prior('catalog_search').candidates.find((c:{sourceId:string})=>c.sourceId==='contract-history')
          name='verification_execute';args=command('investigation-corrected',prior('demand_load_state').demand.revision+4,{issueId:'grain',evidenceId:'grain-corrected',candidate:{...candidate,rule:explicit?'LATEST_ACTIVE_ACCOUNTS':'LATEST_ACTIVE_CONTRACTS'}})
        }
        if(step===11){
          if(value?.outcome!=='PASS'||value.rule!==(explicit?'LATEST_ACTIVE_ACCOUNTS':'LATEST_ACTIVE_CONTRACTS')||value.authorized!==false)throw Error('Expected rule-bound corrected evidence')
          if(explicit){name='demand_load_state';args={demandId}}else{
          const intent=prior('intent_save_draft')
          const candidates=prior('semantic_resolve').candidates
          const question='Which business goal applies: '+candidates.map((c:{summary:string})=>c.summary).join(' or ')+'?'
          name='issue_report';args=command('investigation-scope',prior('demand_load_state').demand.revision+5,{issueId:'scope',question,intentRevision:intent.revision,intentHash:intent.contentHash})
          }
        }
        if(step===12&&explicit){if(value?.collaboration?.length!==0||!value.issues?.some((i:{id:string,status:string})=>i.id==='grain'&&i.status==='INVESTIGATING'))throw Error('Explicit scope must not create business wait')}
        if(formal&&step>=12&&step<=17){
          const state=prior('demand_load_state:final')
          const intent=prior('intent_save_draft')
          const evidence=prior('verification_execute:corrected')
          const common={tenantId:state.demand.tenantId,demandId,revision:1}
          const ref=(kind:string,id:string)=>({kind,id,revision:1})
          const savedRef=(suffix:string)=>{const x=prior('domain_artifact_save:'+suffix);if(x.authorized!==false||!x.document?.id)throw Error('Missing persisted candidate');return {kind:x.kind,id:x.document.id,revision:x.document.revision}}
          const evidenceRef=ref('Evidence',evidence.evidenceId)
          const consumption={id:'monthly',usageCaseRef:'sales-monthly',consumer:'Sales',businessAction:'review monthly CRM renewal accounts',expectedOutcome:'count distinct active CRM accounts per month',preferredForms:['TABLE','BI'],lifecycle:'CONTINUOUS',serviceExpectations:[],sourceRefs:[]}
          const av=(v:unknown)=>({value:v,origin:'USER_STATED',sourceRefs:[]})
          const component={id:'dataset',revision:1,type:'DATASET',action:'CREATE',workScope:'DATA',consumptionRefs:[consumption.id],gapRefs:['missing-data'],specification:{type:'DATASET',grain:'one account per month',schemaRef:'fixture:account:1',sourceBindings:'fixture:contracts:1',calculation:'distinct active account after latest revision and cancellation filter',quality:'unique account and month',access:'project scoped',freshness:'15 minutes'},dependsOn:[],ownerRef:'fixture:owner',obligationIds:['verify-count'],lifecycle:'CONTINUOUS',exitCondition:'owner retires product'}
          const save=(suffix:string,kind:string,document:object)=>{name='domain_artifact_save';args=command('formal-'+suffix,state.demand.revision+step-12,{kind,document})}
          if(step===12)save('intent','BusinessIntent',{...common,id:'formal-intent',goal:av(intent.goal),problem:{value:null,origin:'UNKNOWN',sourceRefs:[]},value:{value:null,origin:'UNKNOWN',sourceRefs:[]},usageCases:[{id:consumption.usageCaseRef,consumer:consumption.consumer,scenario:'Monthly CRM renewal',action:consumption.businessAction,expectedOutcome:consumption.expectedOutcome}],rules:[],constraints:[],serviceExpectations:[],consumptionRequirements:[consumption]})
          if(step===13)save('semantic','SemanticSpecification',{...common,id:'formal-semantic',entities:[],grain:['CRM account','month'],relationships:[],dimensions:[],metrics:[],invariants:['latest active contract revision','distinct CRM account']})
          if(step===14)save('assessment','CapabilityAssessment',{...common,id:'formal-assessment',required:['account-month count'],candidates:[],bindings:[],gaps:['missing-data'],claimRefs:[],evidenceRefs:[evidenceRef],route:'R0',capabilityGaps:[]})
          if(step===15)save('proposal','SolutionProposal',{...common,id:'formal-proposal',route:'R0',intentRef:savedRef('intent'),semanticRef:savedRef('semantic'),assessmentRef:savedRef('assessment'),scope:['CRM account-month count'],exclusions:['finance amounts'],dependencies:[],risks:['grain issue requires professional decision'],issueIds:['grain'],evidenceRefs:[evidenceRef],status:'CANDIDATE',components:[component]})
          if(step===16){name='domain_artifact_get';args={demandId,...savedRef('proposal')}}
          if(step===17){
            if(value?.kind!=='SolutionProposal'||value.authorized!==false||value.contentHash!==prior('domain_artifact_save:proposal').contentHash)throw Error('Proposal readback mismatch')
            const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'fixture-contract',version:'1.0.0'}
            const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'fixture-product',version:'1.0.0',outputPorts:[{name:'accounts',id:'accounts-port',contractId:contract.id}]}
            const nativeContracts={version:1,product,contracts:[contract],bindings:[{componentId:component.id,componentRevision:1,portId:'accounts-port',productId:product.id,productVersion:product.version,productHash:nativeDocumentHash(product),contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract)}]}
            const obligation={id:'verify-count',subjectRef:ref('DeliveryComponent',component.id),assertion:'count distinct active CRM accounts per month',methodRef:'fixture:account-count',expected:1,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_BP'}
            const formalAgreement={...common,id:'formal-agreement',intentRef:savedRef('intent'),semanticRef:savedRef('semantic'),assessmentRef:savedRef('assessment'),proposalRef:savedRef('proposal'),obligations:[obligation],decisionRefs:[],status:'CANDIDATE',components:[component],consumptionRequirements:[consumption],endToEndObligationIds:[obligation.id]}
            name='agreement_save_draft';args=command('formal-draft',state.demand.revision+4,{intentRevision:intent.revision,intentHash:intent.contentHash,components:[component],nativeContracts,formalAgreement})
          }
        }
        if(step===12&&!explicit){
          if(value?.id!=='scope'&&value?.issueId!=='scope')throw Error('Missing business issue')
          name='collaboration_request';args=command('investigation-request',prior('demand_load_state').demand.revision+6,{issueId:'scope',requestId:'scope-review',targetRole:'BUSINESS',reason:'Conflicting semantic candidates require business goal choice'})
        }
        if(step===13&&!explicit&&value?.status!=='OPEN')throw Error('Expected durable human wait: '+result)
      }else if(!value){name='demand_load_state';args={demandId}}
      else if(value.demand&&value.issues?.some((issue:{status:string})=>issue.status==='INVESTIGATING')){
        const answer=value.collaboration.find((q:{status:string})=>q.status==='ANSWERED')?.response?.answer
        if(typeof answer!=='string'||!answer)throw Error('Missing authoritative business answer')
        name='agreement_save_draft'
        args={demandId,requestJson:JSON.stringify({commandId:'draft-after-answer',idempotencyKey:'draft-after-answer',expectedRevision:value.demand.revision,intentRevision:value.intent.revision,intentHash:value.intent.contentHash,components:[{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{month:'required',scope:answer}}]})}
      }
      else if(value.demand){
        name='intent_save_draft'
        this.bpRevision=value.demand.revision
        args={demandId,requestJson:JSON.stringify({commandId:'intent',idempotencyKey:'intent',expectedRevision:value.demand.revision,intent:{goal:'Monthly renewal',consumptionRequirements:[{scenario:'BI review'}]}})}
      }else if(value.contentHash&&value.goal){
        name='agreement_save_draft'
        args={demandId,requestJson:JSON.stringify({commandId:'draft',idempotencyKey:'draft',expectedRevision:this.bpRevision+1,intentRevision:value.revision,intentHash:value.contentHash,components:[{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{month:'required'}}]})}
      }
      if(name){
        const artifactSuffix=name==='domain_artifact_save'?':'+(JSON.parse((args as {requestJson:string}).requestJson).commandId as string).slice('formal-'.length):''
        const id=brandString<ToolCallId>('bp-'+name+artifactSuffix+(name==='issue_report'&&JSON.stringify(args).includes('investigation-scope')?':scope':name==='verification_execute'&&JSON.stringify(args).includes('investigation-corrected')?':corrected':name==='demand_load_state'&&process.env.WORKBENCH_EXPLICIT_SCOPE==='1'&&options.messages.some(m=>m.role==='tool'&&m.toolCallId==='bp-verification_execute:corrected')?':final':''))
        const argumentsDelta=JSON.stringify(args)
        yield {type:'block-start',index:0,blockType:'tool-call'}
        yield {type:'tool-call-delta',index:0,id,name,argumentsDelta}
        yield {type:'block-end',index:0,block:{type:'tool-call',id,name,arguments:argumentsDelta}}
        yield {type:'usage',usage:{inputTokens:11,outputTokens:3}}
        yield {type:'finish',reason:{kind:'tool-calls'}}
        return
      }
      if(!value||value.authorized!==false||(!Array.isArray(value.packages)&&!value.demand&&!(process.env.WORKBENCH_NATIVE_PROPOSAL==='propose'&&value.status==='PROPOSED')&&!(process.env.WORKBENCH_INVESTIGATION==='1'&&value.status==='OPEN')))throw Error('Unexpected BP draft result')
    }
    if (toolResult === undefined) {
      const reasoning = 'Inspecting the task before the tool call.'
      const args = JSON.stringify({ demandId: 'agent-demand' })
      yield { type: 'block-start', index: 0, blockType: 'reasoning' }
      yield { type: 'reasoning-delta', index: 0, text: reasoning }
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: reasoning } }
      yield { type: 'block-start', index: 1, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 1, id: brandString<ToolCallId>('cli-smoke-call'), name: 'requirement_context_analyze', argumentsDelta: args }
      yield { type: 'block-end', index: 1, block: { type: 'tool-call', id: brandString<ToolCallId>('cli-smoke-call'), name: 'requirement_context_analyze', arguments: args } }
      yield { type: 'usage', usage: { inputTokens: 11, outputTokens: 3, cacheReadTokens: 2 } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
      return
    }

    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START==='1')throw new Error('Crash fixture missed interruption boundary')
    const toolText = toolResult.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('')
    const reply = toolText.trim()
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: reply }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
    yield { type: 'usage', usage: { inputTokens: 7, outputTokens: 5, reasoningTokens: 1 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

export const name = 'workbench-mock-llm'
export const inject = ['llm', 'tools', 'sessions']

/** Register the keyless `workbench-mock` adapter and select `off` effort for the step after a tool call. */
export function apply(ctx: Context): void {
  ctx.llm.registerAdapter(['workbench-mock'], new WorkbenchMockAdapter())
  ctx.on('session/event',(session,event)=>{
    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START!=='1'||event.type!=='tool/call')return
    void (async()=>{
      await ctx.sessions.flush(session)
      const history=await session.readEvents()
      const {writeFile}=await import('node:fs/promises')
      await writeFile('workbench-crash-prefix.json',JSON.stringify(history),{mode:0o600})
      process.kill(process.pid,'SIGKILL')
    })().catch(error=>{console.error(error);process.exit(91)})
  })
  ctx.on('tools/execute', async (exec, next) => {
    if(process.env.WORKBENCH_CRASH_AFTER_TOOL_START==='1')await new Promise<never>(()=>{})
    const result = await next()
    const current = exec.agent === undefined ? undefined : exec.agent.model.current()
    if (exec.agent !== undefined && current !== undefined) {
      exec.agent.model.select({ provider: current.provider, model: current.model, reasoningEffort: OFF })
    }
    return result
  })
}
