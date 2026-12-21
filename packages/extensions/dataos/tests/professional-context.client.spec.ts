import {expect,it} from 'vitest'
import type {ProfessionalWorkItem} from '../src/types.ts'
import {decodeBoundDevelopmentInput,projectProfessionalRelations,projectOperationsReadiness,projectProfessionalReview,projectProfessionalQueue} from '../src/client/professional-context.ts'
const item:ProfessionalWorkItem={projectId:'p1',demandId:'d1',title:'订单到达时效',aggregateRevision:8,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'metric',componentType:'METRIC',workScope:'DATA',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'HANDED_OFF',specificationJson:'{"type":"METRIC","semanticRef":"sem","grain":"day","calculation":"lag","exceptions":"null"}',developmentInputJson:null,dependencyIds:['source','source'],authorized:false}
const ref=(kind:string,id:string)=>({kind,id,revision:1})
const handoffId=JSON.stringify([item.demandId,item.agreementHash,item.componentId])
const input={id:'development:'+handoffId,tenantId:'t1',revision:1,demandId:item.demandId,agreementRef:ref('Agreement','ag'),handoffId,intentRef:ref('BusinessIntent','i'),semanticRef:ref('SemanticSpecification','s'),proposalRef:ref('SolutionProposal','p'),bindings:[{entityRef:ref('Entity','order'),assetRef:ref('Asset','orders'),businessKeys:['order_id'],grain:['order'],fieldMappings:[{semanticField:'orderId',physicalField:'order_id'}],temporalRule:'event time',assessment:'SUITABLE',evidenceRefs:[ref('Evidence','e')]}],obligations:[{id:'o1',subjectRef:ref('METRIC','metric'),assertion:'时效不超过 5 分钟',methodRef:'query-lag',expected:{maxMinutes:5},requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_DEVELOPER'}],deferredIssueIds:['issue1'],evidenceRefs:[ref('Evidence','e')],decisionRefs:[ref('Decision','d')],componentId:'metric',componentRevision:1,target:'DATA',specification:JSON.parse(item.specificationJson),dependencyIds:item.dependencyIds}
it('projects only a bound development package, preserving formal obligation, mapping and reference data',()=>{
 const v=decodeBoundDevelopmentInput({...item,developmentInputJson:JSON.stringify(input)})
 expect(v?.bindings[0]?.fieldMappings[0]?.physicalField).toBe('order_id')
 expect(v?.obligations[0]?.expected).toEqual({maxMinutes:5})
 expect(v?.agreementRef.id).toBe('ag')
 for(const changed of [{demandId:'foreign'},{componentId:'foreign'},{handoffId:'other'},{dependencyIds:[]},{bindings:[{assetRef:ref('Asset','x')}]},{obligations:[{assertion:'fake'}]}])expect(decodeBoundDevelopmentInput({...item,developmentInputJson:JSON.stringify({...input,...changed})})).toBeUndefined()
})
it('uses exact handoff context and only declared dependencies; dependency references never become navigation grants',()=>{
 const graph=projectProfessionalRelations(item)
 expect(graph.nodes.map(n=>n.kind)).toEqual(['demand','baseline','component','dependency'])
 expect(graph.edges).toHaveLength(3)
 expect(graph.nodes.find(n=>n.kind==='dependency')?.pointer).toBeUndefined()
 expect(graph.edges.some(e=>e.relation==='DEPENDS_ON')).toBe(true)
 expect(graph.nodes.find(n=>n.kind==='component')?.pointer).toBe('spec')
 const withInput=projectProfessionalRelations({...item,developmentInputJson:JSON.stringify(input)})
 expect(withInput.nodes.find(n=>n.kind==='developmentInput')?.pointer).toBe('input')
 expect(withInput.nodes.every(n=>!n.label.includes('foreign'))).toBe(true)
})
it('cannot expose an input from a superseded baseline or a different delivery target in the graph',()=>{
 const json=JSON.stringify(input)
 const previous={...item,agreementHash:'c'.repeat(64),developmentInputJson:json}
 const differentTarget={...item,workScope:'BI' as const,developmentInputJson:json}
 for(const current of [previous,differentTarget]){
  expect(decodeBoundDevelopmentInput(current)).toBeUndefined()
  expect(projectProfessionalRelations(current).nodes.some(n=>n.kind==='developmentInput'||n.pointer==='input')).toBe(false)
 }
})
it('projects operation obligations by phase without treating an authorized handoff or evidence reference as verification',()=>{
 const operation={...input.obligations[0],id:'operate',requiredBefore:'OPERATE',ownerRole:'DATA_OPS'}
 const ops={...item,ownerRole:'DATA_OPS',developmentInputJson:JSON.stringify({...input,obligations:[input.obligations[0],operation]})}
 expect(projectOperationsReadiness(ops)).toMatchObject({status:'requirements-unverified',handoffState:'HANDED_OFF',inputRevision:1,required:[operation],prerequisites:[input.obligations[0]]})
 expect(projectOperationsReadiness({...ops,state:'INVALIDATED'})).toMatchObject({status:'requirements-unverified',handoffState:'INVALIDATED'})
 expect(projectOperationsReadiness({...ops,developmentInputJson:JSON.stringify(input)})).toMatchObject({status:'no-declared-operate-obligation',required:[]})
 expect(projectOperationsReadiness({...ops,agreementHash:'c'.repeat(64)})).toEqual({status:'input-unavailable',handoffState:'HANDED_OFF'})
 expect(projectOperationsReadiness({...ops,ownerRole:'DATA_DEVELOPER'})).toBeUndefined()
 expect(projectProfessionalRelations(ops).nodes.find(n=>n.kind==='developmentInput')?.label).toBe('运维输入 · r1')
})

it('prioritizes exact role obligations by criticality and phase without implying that other role obligations passed',()=>{
 const own=input.obligations[0]!
 const early={...own,id:'early',assertion:'基线前核查',requiredBefore:'BASELINE',critical:false}
 const critical={...own,id:'critical',assertion:'交接前关键核查',requiredBefore:'HANDOFF'}
 const other={...own,id:'independent',assertion:'独立核查',ownerRole:'DATA_BP'}
 const withInput={...item,developmentInputJson:JSON.stringify({...input,obligations:[early,own,other,critical]})}
 const review=projectProfessionalReview(withInput)
 expect(review).toMatchObject({title:'研发核查',status:'declared',own:[critical,own,early],other:[other],inputRevision:1})
 expect(projectProfessionalReview({...withInput,ownerRole:'BI_OWNER'})).toMatchObject({title:'BI 交付核查',status:'declared',own:[],other:expect.arrayContaining([other])})
 expect(projectProfessionalReview({...withInput,ownerRole:'DATA_OWNER'})).toMatchObject({title:'数据责任核查',own:[]})
 expect(projectProfessionalReview({...withInput,ownerRole:'DATA_OPS'})).toBeUndefined()
 expect(projectProfessionalReview({...withInput,agreementHash:'c'.repeat(64)})).toEqual({title:'研发核查',status:'input-unavailable'})
 const duplicate={...withInput,developmentInputJson:JSON.stringify({...input,obligations:[own,own]})}
 expect(decodeBoundDevelopmentInput(duplicate)).toBeUndefined()
 expect(projectProfessionalReview(duplicate)).toEqual({title:'研发核查',status:'input-unavailable'})
})
it('prioritizes only declared invalidation, preserves server order of the other work and never broadens a role roster',()=>{
 const healthy={...item,componentId:'healthy',demandId:'healthy-demand',ownerRole:'BI_OWNER',state:'HANDED_OFF' as const}
 const invalid={...item,componentId:'repair',projectId:'repair-project',state:'INVALIDATED' as const}
 const repaired={...item,componentId:'rehanded',state:'REHANDED_OFF' as const}
 const roster=[healthy,repaired,invalid]
 expect(projectProfessionalQueue(roster,'',false)).toEqual([invalid,healthy,repaired])
 expect(projectProfessionalQueue(roster,'',true)).toEqual([invalid])
 expect(projectProfessionalQueue(roster,'BI 负责人',false)).toEqual([healthy])
 expect(projectProfessionalQueue(roster,'repair-project',false)).toEqual([invalid])
 expect(projectProfessionalQueue(roster,'foreign-project',false)).toEqual([])
 expect(roster).toEqual([healthy,repaired,invalid])
})
