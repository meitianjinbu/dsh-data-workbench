/** Explicit Host-only composition. The deployment supplies actual live Agent
 * instances and an ACL-enforcing connector. No implicit grants or wire registration. */
import type {DataOSAuthority,AuthorityLease} from './dataos-authority.ts'
import {readGovernanceReference} from './dataos-analysis-reader.ts'
import {decodeGovernanceReference} from '../../../packages/extensions/dataos/src/governance-reference.ts'
import type {DomainReviewGateway,DemandEvidenceGateway} from './domain-gateway.ts'
import {createRequirementAnalysisPlugin,type AnalysisConnector,type AnalysisPluginDependencies,type TrustedPrincipal} from './analysis-tool.ts'
type Gateway=Pick<DomainReviewGateway,'resolveDemandProductPort'|'discoverDemandProducts'|'listAssignedWork'|'loadDemandState'|'getInitialIntake'|'saveIntentDraft'|'saveAgreementDraft'|'saveDomainArtifact'|'getDomainArtifact'|'reportIssueDraft'|'advanceIssue'|'requestIssueCollaboration'|'verifyIssueEvidence'>&DemandEvidenceGateway
type Peer=Parameters<DataOSAuthority['lease']>[0]
interface Grant {agent:object;peer:Peer;sessionId:string;pinned:AuthorityLease;revoked:AbortController}
interface Invocation {grant:Grant;lease:AuthorityLease;principal:TrustedPrincipal;demandId:string;projectId:string}
function sessionOf(agent:unknown):string|undefined{
 if(!agent||typeof agent!=='object'||!('session' in agent)||!agent.session||typeof agent.session!=='object'||!('id' in agent.session)||typeof agent.session.id!=='string'||!agent.session.id.trim())return undefined
 return agent.session.id
}
const deny=():never=>{throw Error('FORBIDDEN')}
export function createScopedAgentAnalysis<G extends Gateway>(authority:DataOSAuthority<G>,connector:AnalysisConnector,isLiveAgent:(agent:object)=>boolean){
 if(typeof isLiveAgent!=='function'||typeof connector?.search!=='function')throw Error('DATAOS_AGENT_POLICY_REQUIRED')
 const grants=new WeakMap<object,Grant>(),invocations=new WeakMap<AbortSignal,Invocation>()
 const gateway=authority.gateway
 function check(grant:Grant){
  if(grants.get(grant.agent)!==grant||grant.revoked.signal.aborted||grant.pinned.signal.aborted||!isLiveAgent(grant.agent)||sessionOf(grant.agent)!==grant.sessionId)deny()
 }
 async function exactWork(grant:Grant,lease:AuthorityLease,demandId:string){
  check(grant);lease.signal.throwIfAborted()
  const roster=await gateway.listAssignedWork(lease.context,grant.sessionId)
  check(grant);lease.signal.throwIfAborted()
  const row=roster.items[0]
  if(roster.status!=='available'||roster.hasMore||roster.items.length!==1||!row||row.sessionId!==grant.sessionId||row.demandId!==demandId||!row.projectId)return deny()
  return row
 }
 function bindAgent(agent:object,peer:Peer):()=>void{
  const sessionId=sessionOf(agent),pinned=authority.lease(peer)
  if(!sessionId||!pinned||!isLiveAgent(agent))return deny()
  const principal=authority.principalForContext(pinned.context)
  if(!principal?.roles.includes('DATA_BP'))return deny()
  grants.get(agent)?.revoked.abort()
  const grant={agent,peer,sessionId,pinned,revoked:new AbortController()}
  grants.set(agent,grant)
  return ()=>{grant.revoked.abort();if(grants.get(agent)===grant)grants.delete(agent)}
 }
 async function resolveExecution({agent,signal,demandId}:{agent?:unknown;signal:AbortSignal;demandId:string}){
  signal.throwIfAborted()
  if(!agent||typeof agent!=='object')return null
  const grant=grants.get(agent)
  if(!grant)return null
  check(grant)
  const lifetime=AbortSignal.any([signal,grant.pinned.signal,grant.revoked.signal])
  const lease=authority.lease(grant.peer,lifetime)
  if(!lease)return null
  const principal=authority.principalForContext(lease.context)
  if(!principal?.roles.includes('DATA_BP'))return null
  const work=await exactWork(grant,lease,demandId)
  if(!principal.projectIds?.includes(work.projectId))return null
  const scoped=Object.freeze({tenantId:principal.tenantId,actorId:principal.actorId,roles:Object.freeze(['DATA_BP']),projectIds:Object.freeze([work.projectId])})
  invocations.set(lease.signal,{grant,lease,principal:scoped,demandId,projectId:work.projectId})
  return {principal:scoped,signal:lease.signal}
 }
 async function invocation(principal:TrustedPrincipal,demandId:unknown,signal:AbortSignal|undefined){
  if(!signal)return deny()
  signal.throwIfAborted()
  const call=invocations.get(signal)
  if(!call||call.demandId!==demandId||principal.tenantId!==call.principal.tenantId||principal.actorId!==call.principal.actorId||principal.roles.length!==1||principal.roles[0]!=='DATA_BP'||principal.projectIds?.length!==1||principal.projectIds[0]!==call.projectId)return deny()
  const work=await exactWork(call.grant,call.lease,call.demandId)
  if(work.projectId!==call.projectId)return deny()
  return call
 }
 const read=(method:'loadDemandState'|'getInitialIntake')=>async(principal:TrustedPrincipal,demandId:string,signal:AbortSignal)=>{
  const call=await invocation(principal,demandId,signal)
  const result=await gateway[method](call.lease.context,{demandId})
  await invocation(principal,demandId,signal)
  return result
 }
 type Method='discoverDemandProducts'|'resolveDemandProductPort'|'getDomainArtifact'|'saveIntentDraft'|'saveAgreementDraft'|'saveDomainArtifact'|'reportIssueDraft'|'advanceIssue'|'requestIssueCollaboration'|'verifyIssueEvidence'
 const command=(method:Method,readOnly=false)=>async(principal:TrustedPrincipal,request:Record<string,unknown>,signal:AbortSignal)=>{
  const call=await invocation(principal,request.demandId,signal)
  const result=method==='verifyIssueEvidence'?await gateway.verifyIssueEvidence(call.lease.context,request,signal):await gateway[method](call.lease.context,request)
  // Never misreport an already committed write as rolled back on late cancellation.
  if(readOnly)await invocation(principal,request.demandId,signal)
  return result
 }
 const dependencies:AnalysisPluginDependencies={
  resolvePrincipal:()=>null,resolveExecution,
  connector:{async search(input){
   const call=await invocation(input.principal,input.demandId,input.signal)
   if(input.tenantId!==call.principal.tenantId)return deny()
   const result=await connector.search({...input,principal:call.principal,signal:call.lease.signal})
   await invocation(input.principal,input.demandId,input.signal)
   return result
  }},
  loadDemandState:read('loadDemandState'),loadInitialIntake:read('getInitialIntake'),
  async readGovernanceReference(principal,demandId,value,signal){
   const call=await invocation(principal,demandId,signal)
   const reference=decodeGovernanceReference(value)
   if(!reference||reference.demandId!==demandId||reference.projectId!==call.projectId||reference.sessionId!==call.grant.sessionId)return deny()
   const result=await readGovernanceReference(gateway,call.lease.context,reference,call.grant.sessionId,signal)
   await invocation(principal,demandId,signal)
   if(!result)throw Error('REFERENCE_UNAVAILABLE')
   return result
  },
  discoverDemandProducts:command('discoverDemandProducts',true),resolveDemandProductPort:command('resolveDemandProductPort',true),getDomainArtifact:command('getDomainArtifact',true),
  saveIntentDraft:command('saveIntentDraft'),saveAgreementDraft:command('saveAgreementDraft'),saveDomainArtifact:command('saveDomainArtifact'),reportIssue:command('reportIssueDraft'),advanceIssue:command('advanceIssue'),requestCollaboration:command('requestIssueCollaboration'),verifyIssue:command('verifyIssueEvidence'),
 }
 return {bindAgent,dependencies,plugin:createRequirementAnalysisPlugin(dependencies)}
}
