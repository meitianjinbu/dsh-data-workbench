/** A read-only client projection of the immutable recipient handoff. No new
 * grants, dependencies, contract fulfillment or observed lineage are inferred. */
import type {ProfessionalWorkItem} from '../types.ts'
import {professionalWorkKey,professionalInputTitle} from '../professional-work.ts'
import type {RelationNode,RelationEdge} from './relation-projection.ts'
import type {RelationGraph} from './declared-graph-slice.ts'
type RecordValue=Record<string,unknown>
const object=(v:unknown):v is RecordValue=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>0
const list=<T>(v:unknown,check:(v:unknown)=>v is T):v is T[]=>Array.isArray(v)&&v.every(check)
type VersionRef={kind:string;id:string;revision:number}
const ref=(v:unknown):v is VersionRef=>object(v)&&text(v.kind)&&text(v.id)&&positive(v.revision)
const kindRef=(v:unknown,kind:string):v is VersionRef=>ref(v)&&v.kind===kind
type Mapping={semanticField:string;physicalField:string;transform?:string}
const mapping=(v:unknown):v is Mapping=>object(v)&&text(v.semanticField)&&text(v.physicalField)&&(!Object.hasOwn(v,'transform')||text(v.transform))
type SourceBinding={entityRef:VersionRef;assetRef:VersionRef;businessKeys:string[];grain:string[];fieldMappings:Mapping[];temporalRule:string;assessment:string;evidenceRefs:VersionRef[]}
const binding=(v:unknown):v is SourceBinding=>object(v)&&ref(v.entityRef)&&ref(v.assetRef)&&list(v.businessKeys,text)&&list(v.grain,text)&&list(v.fieldMappings,mapping)&&text(v.temporalRule)&&typeof v.assessment==='string'&&['SUITABLE','CONDITIONAL','UNSUITABLE','UNKNOWN'].includes(v.assessment)&&list(v.evidenceRefs,ref)
type Obligation={id:string;subjectRef:VersionRef;assertion:string;methodRef:string;expected:unknown;requiredBefore:string;critical:boolean;ownerRole:string}
const obligation=(v:unknown):v is Obligation=>object(v)&&text(v.id)&&ref(v.subjectRef)&&text(v.assertion)&&text(v.methodRef)&&Object.hasOwn(v,'expected')&&typeof v.requiredBefore==='string'&&['BASELINE','HANDOFF','ACCEPTANCE','OPERATE'].includes(v.requiredBefore)&&typeof v.critical==='boolean'&&text(v.ownerRole)
interface DevelopmentInputView{
 id:string;revision:number;componentRevision:number;target:string
 agreementRef:VersionRef;intentRef:VersionRef;semanticRef:VersionRef;proposalRef:VersionRef
 bindings:SourceBinding[];obligations:Obligation[];deferredIssueIds:string[];evidenceRefs:VersionRef[];decisionRefs:VersionRef[];dependencyIds:string[];raw:RecordValue
}
/** Validate displayed fields and binding to the exact immutable handoff.
 * The canonical schema and authorization remain server responsibilities. */
export function decodeBoundDevelopmentInput(item:ProfessionalWorkItem):DevelopmentInputView|undefined{
 if(item.developmentInputJson===null)return
 let v:unknown
 try{v=JSON.parse(item.developmentInputJson)}catch{return}
 const handoffId=JSON.stringify([item.demandId,item.agreementHash,item.componentId])
 if(!object(v)||v.id!=='development:'+handoffId||v.handoffId!==handoffId||v.demandId!==item.demandId||v.componentId!==item.componentId||v.target!==item.workScope||!text(v.tenantId)||!positive(v.revision)||!positive(v.componentRevision)||
   !kindRef(v.agreementRef,'Agreement')||!kindRef(v.intentRef,'BusinessIntent')||!kindRef(v.semanticRef,'SemanticSpecification')||!kindRef(v.proposalRef,'SolutionProposal')||
   !list(v.bindings,binding)||!list(v.obligations,obligation)||!list(v.deferredIssueIds,text)||!list(v.evidenceRefs,ref)||!list(v.decisionRefs,ref)||!list(v.dependencyIds,text)||!object(v.specification)||v.specification.type!==item.componentType||
   v.dependencyIds.length!==item.dependencyIds.length||!v.dependencyIds.every((id,i)=>id===item.dependencyIds[i]))return
 return {id:v.id,revision:v.revision,componentRevision:v.componentRevision,target:item.workScope,agreementRef:v.agreementRef,intentRef:v.intentRef,semanticRef:v.semanticRef,proposalRef:v.proposalRef,bindings:v.bindings,obligations:v.obligations,deferredIssueIds:v.deferredIssueIds,evidenceRefs:v.evidenceRefs,decisionRefs:v.decisionRefs,dependencyIds:v.dependencyIds,raw:v}
}
/** Relation graph scopes even node ids to this exact handoff. Dependency IDs
 * are already declared in its projection, never a grant to another component. */
export function projectProfessionalRelations(item:ProfessionalWorkItem):RelationGraph{
 const scope=professionalWorkKey(item),key=(kind:string,id:string)=>JSON.stringify([scope,kind,id])
 const demand=key('demand',item.demandId),baseline=key('baseline',item.agreementHash),component=key('component',item.componentId)
 const nodes:RelationNode[]=[{id:demand,kind:'demand',label:item.title},{id:baseline,kind:'baseline',label:item.agreementHash.slice(0,12)+'…',pointer:'evidence'},{id:component,kind:'component',label:item.componentId,pointer:'spec'}]
 const edges:RelationEdge[]=[]
 const link=(source:string,target:string,relation:RelationEdge['relation'])=>edges.push({id:JSON.stringify([source,target,relation]),source,target,relation,evidence:'DECLARED'})
 link(demand,baseline,'SCOPES');link(baseline,component,'HANDS_OFF')
 for(const dep of new Set(item.dependencyIds)){
  if(dep===item.componentId)continue
  const id=key('dependency',dep);nodes.push({id,kind:'dependency',label:dep});link(component,id,'DEPENDS_ON')
 }
 const input=decodeBoundDevelopmentInput(item)
 if(input){const id=key('developmentInput',input.id);nodes.push({id,kind:'developmentInput',label:professionalInputTitle(item.ownerRole)+' · r'+input.revision,pointer:'input'});link(component,id,'HAS_INPUT')}
 return {nodes,edges}
}

/** FR-05 has no observed runtime/incident receipt in this immutable handoff.
 * Project declared obligations only; this view has no successful/readiness state. */
export function projectOperationsReadiness(item:ProfessionalWorkItem){
 if(item.ownerRole!=='DATA_OPS')return
 const handoffState=item.state
 const input=decodeBoundDevelopmentInput(item)
 if(!input)return {status:'input-unavailable' as const,handoffState}
 const required=input.obligations.filter(o=>o.requiredBefore==='OPERATE')
 return {
  status:required.length?'requirements-unverified' as const:'no-declared-operate-obligation' as const,
  handoffState,inputRevision:input.revision,componentRevision:input.componentRevision,
  required,prerequisites:input.obligations.filter(o=>o.requiredBefore!=='OPERATE'),
  deferredIssueIds:input.deferredIssueIds,evidenceRefs:input.evidenceRefs,dependencyIds:input.dependencyIds,
 }
}
