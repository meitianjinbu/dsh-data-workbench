import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'

export interface PortRequest {
  demandId: string
  portId: string
  releaseHash: string
  productRef: { kind: 'DataProduct'; domainId: string; id: string; version: string; contentHash: string }
}
export type PortFrame = { status: 'available'; viewJson: string } | { status: 'unavailable' }

/** Candidate validation binds an exact published baseline, never write authority. */
export interface CandidateRequest {
  port: PortRequest
  baseHash: string
  documentJson: string
}
export type CandidateResult =
  | { status: 'valid'; baseHash: string; candidateHash: string; authorized: false }
  | { status: 'invalid'; code: string; issues: { path: string; keyword: string }[]; authorized: false }
  | { status: 'unavailable'; authorized: false }

export interface SaveCandidateRequest extends CandidateRequest {
  candidateHash: string
  expectedRevision: number
  commandId: string
  idempotencyKey: string
}
export type SaveCandidateResult =
  | { status: 'CANDIDATE'; id: string; contentHash: string; candidateHash: string; aggregateRevision: number; authorized: false }
  | { status: 'unavailable'; authorized: false }
export type CandidateRevisionResult = { status: 'available'; revision: number } | { status: 'unavailable' }

export interface CandidateRecoveryRequest { port: PortRequest; id: string; baseHash: string }
export type CandidateRecoveryResult = { status: 'available'; documentJson: string; contentHash: string } | { status: 'unavailable' }

export interface CandidateListRequest { port:PortRequest; baseHash:string }
export interface CandidateSummary { id:string; contentHash:string; candidateHash:string }
export type CandidateListResult =
  | { status:'available';projectId:string;demandId:string;baseHash:string;candidates:CandidateSummary[];hasMore:boolean;authorized:false }
  | { status:'unavailable';authorized:false }

/** Assigned demand is a domain work reference, not a DSH session. */
export interface AssignedWork {demandId:string;projectId:string;title:string;status:string;revision:number;sessionId:string|null;/** Positive, durable, unacknowledged resume event on this binding; absence is not an Agent state. */resumePending?:true}
export interface DemandScope {projectId:string;demandId:string}
export type WorkSelector=string|DemandScope
export type WorkListRequest = {scope:'assigned'}|{scope:'session'|'analysis';sessionId:string}|({scope:'demand'|'demand-analysis'}&DemandScope)
export type WorkListFrame = {status:'available';items:AssignedWork[];hasMore:boolean;analysis?:AnalysisSnapshot}|{status:'unavailable'}

/** Recipient-only question, not an approval or a professional investigation projection. */
export interface BusinessQuestion {requestId:string;demandId:string;projectId:string;title:string;question:string;subjectRevision:number;subjectHash:string}
export type BusinessQuestionFrame = {status:'available';items:BusinessQuestion[];hasMore:boolean}|{status:'unavailable'}
export interface BusinessQuestionListRequest {scope:'business'}
export interface BusinessAnswerRequest {requestId:string;subjectRevision:number;subjectHash:string;answer:string;commandId:string;idempotencyKey:string}
export type BusinessAnswerResult = {status:'ANSWERED';requestId:string;authorized:false}|{status:'unavailable';authorized:false}

/** Deployment-approved launch entry only; platform ACL and operation approval are separate. */
export interface ProfessionalPlatformTarget {id:string;platform:'DATAWORKS'|'FLINK';label:string;url:string}

/** Exact recipient projection; the handoff is read-only, not execution permission. */
export type ProfessionalHandoffState='HANDED_OFF'|'INVALIDATED'|'REHANDED_OFF'
export interface ProfessionalWorkItem {
 projectId:string;demandId:string;title:string;aggregateRevision:number;agreementHash:string;subjectHash:string
 componentId:string;componentType:string;workScope:string;action:string;ownerRole:string
 state:ProfessionalHandoffState
 specificationJson:string;developmentInputJson:string|null;dependencyIds:string[];authorized:false
 platformTargets?:ProfessionalPlatformTarget[]
 focusSuggestion?:ProfessionalFocusSuggestion
 review?:ProfessionalReviewState
}
export type ProfessionalInboxRole='BI_OWNER'|'DATA_DEVELOPER'|'DATA_OPS'|'DATA_OWNER'
/** Immutable identity of a single handoff; never a recipient or authorization token. */
export interface ProfessionalHandoffScope {
 projectId:string;demandId:string;componentId:string;agreementHash:string;subjectHash:string;ownerRole:ProfessionalInboxRole
}
export interface ProfessionalContextReference extends ProfessionalHandoffScope {
 kind:'DataOSProfessionalReference';aggregateRevision:number;state:ProfessionalHandoffState;authorized:false
}
export interface ProfessionalFocusSuggestion {
 kind:'DataOSProfessionalFocus';reference:ProfessionalContextReference;target:'spec'|'input'|'evidence'|'relations'|'operate';obligationId?:string;authorized:false
}
/** Ephemeral advisory delegation; never execution or acceptance authority. */
export interface ProfessionalReviewRequest {reference:ProfessionalContextReference;requestId:string;question:string}
export interface ProfessionalReviewStopRequest {reference:ProfessionalContextReference;requestId:string}
export type ProfessionalReviewResult={status:'accepted';requestId:string;authorized:false}|{status:'busy'|'unavailable';authorized:false}
export interface ProfessionalReviewState {reference:ProfessionalContextReference;status:'READY'|'RUNNING'|'STOPPING'|'STOPPED'|'ADVISED'|'NO_ADVICE'|'UNKNOWN';requestId?:string;authorized:false}
export type ProfessionalWorkFrame={status:'available';items:ProfessionalWorkItem[];hasMore:boolean;eligibleRoles?:never}|{status:'available';items:[];hasMore:false;eligibleRoles:ProfessionalInboxRole[]}|{status:'unavailable'}
export interface ProfessionalWorkRequest {scope:'professional'}

/** Domain-owned metadata only; no publication action or data-plane permission. */
export interface OwnedAssetRef {kind:'DataProduct'|'DataContract';domainId:string;id:string;version:string;contentHash:string}
export type OwnedAssetPublication={status:'NOT_APPLICABLE'|'NOT_PUBLISHED'}|{status:'PUBLISHED';releaseHash:string}
export type OwnedAssetQuery={scope:'domains'}|{scope:'inventory';domainId:string}|{scope:'revision';ref:OwnedAssetRef}
export interface OwnedAssetItem {ref:OwnedAssetRef;name:string;publication:OwnedAssetPublication}
type OwnedAssetAvailable={status:'available';authorized:false;dataAccessGranted:false;hasMore:boolean}
export type OwnedAssetFrame={status:'unavailable'}|OwnedAssetAvailable&(
 {scope:'domains';domains:string[]}
 |{scope:'inventory';domainId:string;items:OwnedAssetItem[]}
 |{scope:'revision';ref:OwnedAssetRef;name:string;publication:OwnedAssetPublication;apiVersion:string;purpose?:string;ports:{id:string;name:string;direction:'input'|'output'}[];schemas:{name:string;fields:{name:string;logicalType:string}[];hasMore:boolean}[]}
)

/** Host composition only; credentials never cross the wire. */
export interface DataOSRemoteAuthority {
  lease(peer: PeerScope): { context: object; signal: AbortSignal } | undefined
  readOwnedAssets?(context:object,request:OwnedAssetQuery,signal:AbortSignal):Promise<OwnedAssetFrame>
  listProfessionalWork?(context:object,signal:AbortSignal):Promise<ProfessionalWorkFrame>
  delegateProfessionalReview?(context:object,request:ProfessionalReviewRequest,signal:AbortSignal):Promise<ProfessionalReviewResult>
  stopProfessionalReview?(context:object,request:ProfessionalReviewStopRequest,signal:AbortSignal):Promise<ProfessionalReviewResult>
  listAssignedWork?(context:object,signal:AbortSignal,selector?:WorkSelector):Promise<WorkListFrame>
  listBusinessQuestions?(context:object,signal:AbortSignal):Promise<BusinessQuestionFrame>
  answerBusinessQuestion?(context:object,request:BusinessAnswerRequest,signal:AbortSignal):Promise<BusinessAnswerResult>
  readAnalysis?(context:object,signal:AbortSignal,selector:WorkSelector):Promise<WorkListFrame>
  listCandidates?(context:object,request:CandidateListRequest,signal:AbortSignal):Promise<CandidateListResult>
  recoverCandidate(context: object, request: CandidateRecoveryRequest, signal: AbortSignal): Promise<CandidateRecoveryResult>
  candidateRevision(context: object, request: PortRequest, signal: AbortSignal): Promise<CandidateRevisionResult>
  saveCandidate(context: object, request: SaveCandidateRequest, signal: AbortSignal): Promise<SaveCandidateResult>
  validateCandidate(context: object, request: CandidateRequest, signal: AbortSignal): Promise<CandidateResult>
  readPort(context: object, request: PortRequest, signal: AbortSignal): Promise<PortFrame>
}

/** Bounded diagnostic projection for the assigned BP; no row keys, values or
 * evidence locators cross the wire. The three counts are observed differences. */
export interface VerificationDiagnostics {
 missingRows:number
 unexpectedRows:number
 valueMismatches:number
 componentResults:{componentId:string;status:'PASS'|'FAIL'}[]
 hasMoreComponents:boolean
}
/** Bounded historical demand-level summaries, not current port or release proof. */
export interface DemandVerificationSummary {
 revision:number
 agreementHash:string
 componentStatus:'PASS'|'NOT_PASSED'
 consumptionStatus:'PASS'|'FAIL'
 diagnostics?:VerificationDiagnostics
}
export interface DemandVerificationHistory {
 demandId:string
 scope:'DEMAND_HISTORY'
 records:DemandVerificationSummary[]
 hasMore:boolean
 authorized:false
}

/** Read-only demand snapshot, distinct from port-specific fulfillment and authorization. */
export interface DeliveryComponentSummary {
 id:string
 componentType?:string
 ownerRole?:string
 state:'NOT_HANDED_OFF'|'HANDED_OFF'|'INVALIDATED'|'REHANDED_OFF'
 repairContext?:{verificationRevision:number;reason:string}
}
export interface DemandDeliverySnapshot {
 demandId:string
 aggregateRevision:number
 agreementHash:string
 agreementRevision:number
 scope:'DEMAND_DELIVERY_SNAPSHOT'
 components:DeliveryComponentSummary[]
 hasMore:boolean
 authorized:false
}

/** Assigned-BP, demand-level read snapshot; not an approval or live issue subscription. */
/** Independent observations at the time an authorized analysis snapshot is read.
 * An empty queue does not certify completion, and an idle Agent is not an approval. */
export interface ExecutionSnapshot {
 agent:'running'|'idle'|'not-authorized'|'unavailable'
 resume:'pending'|'empty'|'unavailable'
}
export interface ContractCatalogItem {name:string;port:PortRequest;contractRef:{kind:'DataContract';id:string;version:string;contentHash:string}}
export type ContractCatalog = {projectId:string;demandId:string;authorized:false}&({status:'available';items:ContractCatalogItem[];hasMore:boolean}|{status:'unavailable'})
export interface AnalysisSnapshot {
 contractCatalog?:ContractCatalog
 execution?:ExecutionSnapshot
 demandStatus?:string
 deliverySnapshot?:DemandDeliverySnapshot
 verificationHistory?:DemandVerificationHistory
 demandId:string
 projectId:string
 sessionId:string|null
 revision:number
 intent:{goal:string;scenarios:string[];revision:number}|null
 issues:{id:string;question:string;status:string;stale:boolean;evidence:{evidenceId:string;sourceId:string;revision:number;outcome:'PASS'|'FAIL'}[];hasMoreEvidence:boolean}[]
 collaboration:{id:string;question:string;status:string;stale:boolean;issueIds:string[]}[]
 hasMore:boolean
 authorized:false
}
