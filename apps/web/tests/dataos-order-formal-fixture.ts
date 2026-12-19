/** Schema-valid synthetic domain fixture. The native gateway, not this helper,
 * persists the artifacts, confirms the baseline, binds the recipient and
 * derives the actual DevelopmentInputPackage. No real platform access claim. */
export function orderFormalFixture(tenantId:string,demandId:string){
 const ref=(kind:string,id:string)=>({kind,id,revision:1})
 const common={tenantId,demandId,revision:1}
 const attributed=(value:string)=>({value,origin:'USER_STATED',sourceRefs:[]})
 const intentRef=ref('BusinessIntent','order-intent'),semanticRef=ref('SemanticSpecification','order-semantic'),assessmentRef=ref('CapabilityAssessment','order-assessment'),proposalRef=ref('SolutionProposal','order-proposal')
 const consumption={id:'order-consumption',usageCaseRef:'order-live',consumer:'经营团队',businessAction:'追踪订单到达时效',expectedOutcome:'实时经营看板展示订单延迟并通知值班组',preferredForms:['BI','PUSH'],lifecycle:'CONTINUOUS',serviceExpectations:[],sourceRefs:[ref('SourceMaterial','intake')]}
 const obligation={id:'order-lag-obligation',subjectRef:ref('DeliveryComponent','order_metric'),assertion:'订单到达时效不超过 5 分钟',methodRef:'fixture:order-lag-check',expected:{maxMinutes:5},requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_DEVELOPER'}
 const dashboardObligation={id:'dashboard-obligation',subjectRef:ref('DeliveryComponent','order_dashboard'),assertion:'看板异常时显式展示不可用状态',methodRef:'fixture:dashboard-check',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'BI_OWNER'}
 const notificationPrerequisite={id:'alert-routing-obligation',subjectRef:ref('DeliveryComponent','order_lag_alert'),assertion:'通知内容和接收范围完成独立验收',methodRef:'fixture:alert-routing-check',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_BP'}
 const operationObligation={id:'alert-operate-obligation',subjectRef:ref('DeliveryComponent','order_lag_alert'),assertion:'重复告警通知不产生重复派单',methodRef:'fixture:alert-dedup-check',expected:{maxDuplicateTickets:0},requiredBefore:'OPERATE',critical:true,ownerRole:'DATA_OPS'}
 const components=[
  {id:'order_metric',revision:1,type:'METRIC',action:'CREATE',workScope:'DATA',consumptionRefs:[consumption.id],gapRefs:['order-lag-gap'],specification:{type:'METRIC',semanticRef:'order-semantic / order-lag',grain:'订单 / 分钟',calculation:'消费到达时间减去订单事件时间',exceptions:'缺少事件时间记录为不可计算'},dependsOn:[],ownerRef:'DATA_DEVELOPER',obligationIds:[obligation.id],lifecycle:'CONTINUOUS',exitCondition:'独立验收通过'},
  {id:'order_dashboard',revision:1,type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',consumptionRefs:[consumption.id],gapRefs:['dashboard-gap'],specification:{type:'BI_DASHBOARD',semanticRefs:'order_metric',layout:'实时订单看板',filters:'统计时间和业务域',drilldown:'订单号',refresh:'分钟级',access:'按经营域授权',failureDisplay:'异常时显示不可用'},dependsOn:['order_metric'],ownerRef:'BI_OWNER',obligationIds:[dashboardObligation.id],lifecycle:'CONTINUOUS',exitCondition:'独立验收通过'},
  {id:'order_lag_alert',revision:1,type:'PUSH_SERVICE',action:'CONFIGURE',workScope:'FULFILLMENT',consumptionRefs:[consumption.id],gapRefs:['alert-gap'],specification:{type:'PUSH_SERVICE',trigger:'订单到达延迟超出契约阈值',recipient:'订单链路值班组',message:'业务影响、订单链路及告警来源',deduplication:'同一告警关联键仅一次派单',retry:'通知失败进入重试队列',compensation:'通知失败须保留证据并升级人工处理'},dependsOn:['order_metric'],ownerRef:'DATA_OPS',obligationIds:[notificationPrerequisite.id,operationObligation.id],lifecycle:'CONTINUOUS',exitCondition:'运行前义务完成独立核验'}
 ]
 // Explicitly synthetic source binding consumed by the fixture's trusted
 // handoff policy. No independent observation or source-access grant is claimed.
 const sourceBinding={entityRef:ref('Entity','fixture-order'),assetRef:ref('DataAsset','fixture-order-arrivals'),businessKeys:['order_id'],grain:['order'],fieldMappings:[{semanticField:'订单编号',physicalField:'order_id'},{semanticField:'事件时间',physicalField:'event_time'},{semanticField:'到达时间',physicalField:'arrival_time',transform:'来源时间统一为 UTC'}],temporalRule:'按订单事件时间；缺失值不参与计算',assessment:'CONDITIONAL',evidenceRefs:[]}
 const documents=[
  {kind:'BusinessIntent',document:{...common,id:intentRef.id,goal:attributed('监控订单数据到达时效'),problem:attributed('实时经营看板时效不一致'),value:attributed('及时发现数据延迟'),usageCases:[{id:'order-live',consumer:consumption.consumer,scenario:'实时经营看板',action:consumption.businessAction,expectedOutcome:consumption.expectedOutcome}],rules:[],constraints:[],serviceExpectations:[],consumptionRequirements:[consumption]}},
  {kind:'SemanticSpecification',document:{...common,id:semanticRef.id,entities:[],grain:['order','minute'],relationships:[],dimensions:[],metrics:[{id:'order-lag',expression:'arrival_time - event_time',unit:'minute',population:'订单事件',timeRule:'按事件时间',exceptions:[{condition:'缺少事件时间',action:'不可计算'}]}],invariants:[]}},
  {kind:'CapabilityAssessment',document:{...common,id:assessmentRef.id,required:[],candidates:[],bindings:[sourceBinding],gaps:[],claimRefs:[],evidenceRefs:[],route:'R0',capabilityGaps:[]}},
  {kind:'SolutionProposal',document:{...common,id:proposalRef.id,route:'R0',intentRef,semanticRef,assessmentRef,scope:['订单到达时效'],exclusions:[],dependencies:[],risks:[],issueIds:[],evidenceRefs:[],status:'CANDIDATE',components}}
 ]
 const agreement={...common,id:'order-agreement',intentRef,semanticRef,assessmentRef,proposalRef,obligations:[obligation,dashboardObligation,notificationPrerequisite,operationObligation],decisionRefs:[],status:'CANDIDATE',components,consumptionRequirements:[consumption],endToEndObligationIds:[obligation.id,dashboardObligation.id,notificationPrerequisite.id,operationObligation.id]}
 const developmentContext=(componentId:string)=>({bindings:componentId==='order_metric'?[sourceBinding]:[],deferredIssueIds:[],evidenceRefs:[]})
 return {components,documents,agreement,developmentContext}
}
