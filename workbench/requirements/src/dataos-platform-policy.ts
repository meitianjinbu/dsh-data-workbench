/** Deployment-owned binding of approved platform entries to an exact handoff. */
import type {ProfessionalHandoffScope,ProfessionalPlatformTarget} from '../../../packages/extensions/dataos/src/types.ts'
import {canUseProfessionalPlatformRole,decodeProfessionalScope,decodeProfessionalPlatformTargets} from '../../../packages/extensions/dataos/src/professional-work.ts'
import type {ProfessionalPlatformPolicy} from './dataos-host-plugin.ts'

export interface ProfessionalPlatformGrant {
 readonly tenantId:string
 readonly actorId:string
 readonly scope:ProfessionalHandoffScope
 readonly expiresAt:number
 readonly targets:readonly ProfessionalPlatformTarget[]
}
interface PlatformPolicyOptions {
 /** Canonical HTTPS origins, separately configured per platform. Empty disables the platform. */
 readonly origins:Readonly<Record<ProfessionalPlatformTarget['platform'],readonly string[]>>
 /** Trusted deployment reads a current grant on each Host observation. A missing
  * or malformed grant denies launch. No Remote or model caller supplies this reader. */
 readonly source:{read(input:Parameters<ProfessionalPlatformPolicy>[0]):unknown}
}
function approvedOrigins(values:readonly string[]):Set<string>{
 const result=new Set<string>()
 for(const value of values){
  const url=URL.parse(value)
  if(!url||url.protocol!=='https:'||(value!==url.origin&&value!==url.origin+'/'))throw Error('DATAOS_PLATFORM_ORIGIN_INVALID')
  result.add(url.origin)
 }
 return result
}
const record=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v)

/** Adapt a deployment grant source to the existing Host policy seam. An entry
 * is presentation only; platform SSO, ACL, actions and navigations are not authorized
 * by this resolver. Source exceptions are contained by the owning Host policy call. */
export function createProfessionalPlatformPolicy(options:PlatformPolicyOptions):ProfessionalPlatformPolicy{
 const origins={DATAWORKS:approvedOrigins(options.origins.DATAWORKS),FLINK:approvedOrigins(options.origins.FLINK)}
 return input=>{
  const {principal,component}=input
  const {tenantId,actorId}=principal
  const {projectId,demandId,componentId,agreementHash,subjectHash,ownerRole}=component
  if(!canUseProfessionalPlatformRole(ownerRole)||!principal.roles.includes(ownerRole)||!principal.projectIds?.includes(projectId))return
  const grant=options.source.read(input)
  if(!record(grant)||Object.keys(grant).length!==5||grant.tenantId!==tenantId||grant.actorId!==actorId||
     typeof grant.expiresAt!=='number'||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=Date.now())return
  const scope=decodeProfessionalScope(grant.scope)
  if(!scope||scope.projectId!==projectId||scope.demandId!==demandId||scope.componentId!==componentId||
     scope.agreementHash!==agreementHash||scope.subjectHash!==subjectHash||scope.ownerRole!==ownerRole)return
  const targets=decodeProfessionalPlatformTargets(grant.targets)
  if(!targets?.length||!targets.every(target=>origins[target.platform].has(new URL(target.url).origin)))return
  return targets
 }
}
