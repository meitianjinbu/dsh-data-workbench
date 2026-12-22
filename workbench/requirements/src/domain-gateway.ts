/** Store-independent requirement domain contract. Host-only; not a Remote API.
 * Implementations must enforce identity, transaction, revision and idempotency
 * semantics; the interface is not itself an authorization or conformance proof. */
import type {ResumeEvent} from './resume-dispatch.mjs'
import type {NativeRevisionRef,prepareNativeRevision} from './native-contracts.mjs'
import type {CandidateListResult,ProfessionalHandoffScope,ProfessionalContextReference,ProfessionalFocusSuggestion,ProfessionalWorkFrame,WorkListFrame,WorkSelector,BusinessQuestion,BusinessQuestionFrame,BusinessAnswerResult} from '../../../packages/extensions/dataos/src/types.ts'

/** Untrusted request payloads are validated by the gateway and domain store.
 * Host identity is supplied separately; declarations do not confer authority. */
export interface DemandRecord {tenantId:string;demandId:string;projectId:string|null;bpId:string|null;revision:number;status:string}
export interface SessionBinding {demandId:string;sessionId:string;projectId:string|null}
export interface RevisionRecord {revision:number;contentHash:string}
export interface IntentDraft extends RevisionRecord {demandId:string;goal:string;authorized:false;status:'DRAFT';consumptionRequirements:Array<{scenario:string}>}
export interface ComponentRecord {id:string;type:string;action:string;workScope:string;specification:unknown}
export interface AgreementDraft extends RevisionRecord {demandId:string;intentRevision:number;intentHash:string;components:ComponentRecord[];packages:unknown[];nativeContracts?:unknown;formalAgreement?:Record<string,unknown>;productChangeSet?:unknown;authorized:false;status:'DRAFT'}
export interface AgreementBaseline extends Omit<AgreementDraft,'authorized'|'status'> {authorized:true;status:'BASELINED';subjectHash:string;authorizationId:string}
export interface IssueEvidence {evidenceId:string;sourceId:string;revision:number;method:string;locator:string;rule?:string;outcome:'PASS'|'FAIL';contentHash:string}
export interface IssueRecord {id:string;status:string;revision:number;evidence:IssueEvidence[]}
/** Current question projection for the authenticated business recipient. */
export type {BusinessQuestion}
export type BusinessQuestionList = Extract<BusinessQuestionFrame,{status:'available'}>
export type BusinessQuestionAnswer = Extract<BusinessAnswerResult,{status:'ANSWERED'}>
/** Trusted internal route from a committed record; never returned over Remote. */
export interface BusinessAnswerScope {tenantId:string;projectId:string;demandId:string}
export interface BusinessQuestionCommit {answer:BusinessQuestionAnswer;scope:BusinessAnswerScope}
export interface CollaborationRecord {id:string;issueIds:string[];status:string;question:string;subjectRevision:number;subjectHash:string}
export interface DemandState {demand:DemandRecord;intent:IntentDraft|null;issues:IssueRecord[];collaboration:CollaborationRecord[];authorized:false}
export interface VerificationRecord {revision:number;componentStatus:'PASS'|'NOT_PASSED';consumptionStatus:'PASS'|'FAIL';agreementHash:string;authorized:false}
/** Trusted advisory journal. No mutation/acceptance capability or raw question. */
export interface ProfessionalReviewReservation {reference:ProfessionalContextReference;requestId:string;questionHash:string;sessionId:string;executionId:string}
export type ProfessionalReviewOutcome='ADVISED'|'NO_ADVICE'|'STOPPED'|'UNKNOWN'
export type ProfessionalReviewSettlement=Omit<ProfessionalReviewReservation,'questionHash'>&({outcome:'ADVISED';focus:ProfessionalFocusSuggestion}|{outcome:Exclude<ProfessionalReviewOutcome,'ADVISED'>;focus?:never})
export type ProfessionalReviewJournalEntry={requestId:string;status:'ADVISED';focus:ProfessionalFocusSuggestion}|{requestId:string;status:Exclude<ProfessionalReviewOutcome,'ADVISED'>;focus?:never}
/** Domain-owned metadata; publication evidence is separate from document registration and grants no data-plane access. */
export type OwnedNativePublication={status:'NOT_APPLICABLE'|'NOT_PUBLISHED'}|{status:'PUBLISHED';releaseHash:string}
export interface OwnedNativeInventory {status:'available';domainId:string;items:Array<{ref:NativeRevisionRef;name:string;publication:OwnedNativePublication}>;hasMore:boolean;authorized:false;dataAccessGranted:false}
export interface OwnedNativeRevision {revision:ReturnType<typeof prepareNativeRevision>;publication:OwnedNativePublication;authorized:false;dataAccessGranted:false}
type Read<T=unknown>=(context:unknown,request:unknown)=>Promise<T>
export interface DomainReviewGateway {
 /** Domain grant only; no project filter or consumption permission. */
 listOwnedNativeRevisions?:(context:unknown,request:{domainId:string;limit?:number})=>Promise<OwnedNativeInventory>
 readOwnedNativeRevision?:(context:unknown,reference:NativeRevisionRef)=>Promise<OwnedNativeRevision>
 discoverDemandProducts:Read
 resolveDemandProductPort:Read
 saveContractChangeCandidate:Read
 listContractChangeCandidates:Read<Extract<CandidateListResult,{status:'available'}>>
 listProfessionalWork?:(context:unknown,observeEmpty?:boolean)=>Promise<ProfessionalWorkFrame>
 readProfessionalWork?:(context:unknown,scope:ProfessionalHandoffScope)=>Promise<ProfessionalWorkFrame>
 reserveProfessionalReview?:(context:unknown,request:ProfessionalReviewReservation)=>Promise<'reserved'|'duplicate'>
 settleProfessionalReview?:(context:unknown,request:ProfessionalReviewSettlement)=>Promise<boolean>
 readProfessionalReview?:(context:unknown,reference:ProfessionalContextReference)=>Promise<ProfessionalReviewJournalEntry|null>
 listAssignedWork:(context:unknown,selector?:WorkSelector)=>Promise<Extract<WorkListFrame,{status:'available'}>>
 getContractChangeCandidate:Read
 discoverNativeProducts:Read
 resolvePublishedPort:Read
 submitDemand:Read
 advanceDemand:Read
 getDemand:Read<DemandRecord>
 bindDemandSession:Read<SessionBinding>
 getDemandSession:Read<SessionBinding|null>
 discoverPendingResumeDemands:(context:unknown,request?:{limit?:number}|unknown)=>Promise<string[]>
 pendingResumeEvents:Read<Array<ResumeEvent & {aggregateRevision:number}>>
 acknowledgeResume:Read<{eventId:string;sessionId:string;acknowledged:true}>
 getAgreementBaseline:Read<AgreementBaseline>
 getAgreementDraft:Read<AgreementDraft>
 loadDemandState:Read<DemandState>
 getInitialIntake:Read
 fulfillDemand:Read
 getFulfillment:Read
 getComponentState:Read
 rehandoffComponent:Read
 invalidateComponents:Read
 listComponentInvalidations:Read<unknown[]>
 recordConsumptionVerification:(context:unknown,request:unknown,signal?:AbortSignal)=>Promise<VerificationRecord>
 listConsumptionVerifications:Read<VerificationRecord[]>
 handoffComponent:Read
 listComponentHandoffs:Read<unknown[]>
 saveDomainArtifact:Read
 getDomainArtifact:Read
 saveAgreementDraft:Read<AgreementDraft>
 prepareAgreementBaseline:Read<{subject:unknown;subjectHash:string;authorized:false}>
 baselineAgreement:Read<AgreementBaseline>
 saveIntentDraft:Read<IntentDraft>
 getIntentDraft:Read<IntentDraft>
 reportIssueDraft:Read
 recordIssueReview:Read
 getIssueReview:Read
 saveIssueObligations:Read
 prepareIssueDecision:Read<{subject:unknown;subjectHash:string;authorized:false}>
 inspectIssueResolution:Read
 inspectReviewedResolution:Read
 resolveReviewedIssue:Read
 advanceIssue:Read
 listIssueDrafts:Read<unknown[]>
 verifyIssueEvidence:(context:unknown,request:unknown,signal?:AbortSignal)=>Promise<unknown>
 listIssueEvidence:Read<IssueEvidence[]>
 requestIssueCollaboration:Read<CollaborationRecord>
 openAnalysisReview:Read
 listBusinessQuestions:(context:unknown)=>Promise<BusinessQuestionList>
 answerBusinessQuestion:Read<BusinessQuestionAnswer>
 commitBusinessQuestionAnswer?:Read<BusinessQuestionCommit>
 getCollaboration:Read<CollaborationRecord>
 answerCollaboration:Read
 close():void|Promise<void>
}

/** Narrow capabilities used by the native Host, rather than a generic database API. */
export type PortGateway=Pick<DomainReviewGateway,'resolveDemandProductPort'>
export type DemandEvidenceGateway=Partial<Pick<DomainReviewGateway,'listConsumptionVerifications'|'getDemand'|'getAgreementBaseline'|'getComponentState'>>
export type PortEvidenceGateway=PortGateway & DemandEvidenceGateway
export type HostReviewGateway=Pick<DomainReviewGateway,'resolveDemandProductPort'|'getDemand'|'getAgreementBaseline'|'getComponentState'|'listConsumptionVerifications'|'listAssignedWork'|'listContractChangeCandidates'|'getContractChangeCandidate'|'saveContractChangeCandidate'|'loadDemandState'|'close'> & Partial<Pick<DomainReviewGateway,'listBusinessQuestions'|'answerBusinessQuestion'|'commitBusinessQuestionAnswer'|'pendingResumeEvents'|'discoverDemandProducts'|'listProfessionalWork'|'listOwnedNativeRevisions'|'readOwnedNativeRevision'>>
