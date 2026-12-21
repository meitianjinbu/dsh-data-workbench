/** A read-only client projection of the immutable recipient handoff. No new
 * grants, dependencies, contract fulfillment or observed lineage are inferred. */
import type {ProfessionalWorkItem} from '../types.ts'
import {professionalWorkKey,professionalInputTitle} from '../professional-work.ts'
import type {RelationNode,RelationEdge} from './relation-projection.ts'
import type {RelationGraph} from './declared-graph-slice.ts'
import {decodeBoundDevelopmentInput} from '../professional-input.ts'
export {decodeBoundDevelopmentInput} from '../professional-input.ts'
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

const professionalRoleLabels:Record<string,string>={DATA_OPS:'数据运维',DATA_DEVELOPER:'数据开发',DATA_BP:'数据 BP',BI_OWNER:'BI 负责人',DATA_OWNER:'数据负责人',BUSINESS:'业务'}
/** Display responsibility without inferring any new grant.
 * @param role - the role from the current handoff or formal obligation.
 * @returns the localized role label. */
export function professionalRole(role:string):string{return Object.hasOwn(professionalRoleLabels,role)?professionalRoleLabels[role]!:role}

const reviewTitles:Record<string,string>={DATA_DEVELOPER:'研发核查',BI_OWNER:'BI 交付核查',DATA_OWNER:'数据责任核查'}
const phaseRank:Record<string,number>={BASELINE:0,HANDOFF:1,ACCEPTANCE:2,OPERATE:3}
/** Own obligations are those declared for the current recipient's exact role.
 * Other roles remain context, not assigned actions or completed checks.
 * @param item - the exact authorized immutable recipient handoff.
 * @returns its read-only role review, or no review for a different role. */
export function projectProfessionalReview(item:ProfessionalWorkItem){
 if(!Object.hasOwn(reviewTitles,item.ownerRole))return
 const title=reviewTitles[item.ownerRole]!
 const input=decodeBoundDevelopmentInput(item)
 if(!input)return {title,status:'input-unavailable' as const}
 const ordered=[...input.obligations].sort((a,b)=>Number(b.critical)-Number(a.critical)||(phaseRank[a.requiredBefore]??4)-(phaseRank[b.requiredBefore]??4))
 return {title,status:'declared' as const,inputRevision:input.revision,
  own:ordered.filter(o=>o.ownerRole===item.ownerRole),other:ordered.filter(o=>o.ownerRole!==item.ownerRole)}
}

/** Invalidation is the only prioritized state; retain the provided order of
 * all other work. Searching/filtering never changes authorized membership.
 * @param items - bounded current authorized recipient items.
 * @param query - text matched only against those items.
 * @param repairOnly - show only invalidated handoffs.
 * @returns the filtered, stable prioritized work queue. */
export function projectProfessionalQueue(items:readonly ProfessionalWorkItem[],query:string,repairOnly:boolean):ProfessionalWorkItem[]{
 const term=query.trim().toLocaleLowerCase()
 return items.filter(item=>(!repairOnly||item.state==='INVALIDATED')&&
  [item.projectId,item.demandId,item.componentId,item.title,item.ownerRole,professionalRole(item.ownerRole)].some(value=>value.toLocaleLowerCase().includes(term)))
  .sort((a,b)=>Number(b.state==='INVALIDATED')-Number(a.state==='INVALIDATED'))
}
